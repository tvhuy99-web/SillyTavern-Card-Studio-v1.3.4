package com.tvhuy99.cardstudio;

final class AiStudioPageScripts {
    static final String INSTALL_JS = """
        (function() {
          if (window.__STS_AI_TEXT_V2__?.version === 4) return "ready";
          const S = {
            version: 4, submitted: false, clicked: false, lastSubmitAt: 0,
            walk() {
              const out=[], todo=[document.documentElement], seen=new Set();
              let shadows=0, frames=0;
              while (todo.length && out.length < 3500) {
                const root=todo.shift();
                if (!root || seen.has(root)) continue;
                seen.add(root);
                if (root.nodeType===1) out.push(root);
                if (root.shadowRoot) {shadows++;todo.push(root.shadowRoot);}
                if (root.tagName==="IFRAME") {
                  try {if(root.contentDocument?.documentElement) {frames++;todo.push(root.contentDocument.documentElement);}} catch(e) {}
                }
                if (root.children) for(const ch of root.children) todo.push(ch);
              }
              return {elements:out, shadows, frames};
            },
            info(e) {
              return [
                e.getAttribute?.("aria-label")||"",
                e.getAttribute?.("title")||"",
                e.getAttribute?.("data-testid")||"",
                e.getAttribute?.("data-tooltip")||"",
                e.getAttribute?.("name")||"",
                e.querySelector?.("mat-icon")?.textContent||"",
                e.querySelector?.("[class*='icon']")?.textContent||"",
                (e.textContent||"").slice(0,55)
              ].join(" ").toLowerCase();
            },
            visible(e) {
              try {const r=e.getBoundingClientRect();return r.width>0&&r.height>0;} catch(e) {return false;}
            },
            editors(els) {
              return els.filter(e=>e.matches?.("textarea,input[type='text'],[contenteditable='true'],[role='textbox'],.ProseMirror,[data-placeholder]"));
            },
            buttons(els) {
              return els.filter(e=>e.matches?.("button,[role='button'],input[type='submit']"));
            },
            // Read only the answer of the current model turn. Never open thought,
            // tool, citation, or account panels. Use the official copy-Markdown
            // action at completion; it can preserve tags lost in rendered HTML.
            answerExclusions: 'ms-thought-chunk,ms-thinking-content,.thought-container,.thought-panel,.thinking-summary,.thought-summary,[data-testid*="thinking-summary"],[data-testid*="thought-summary"],ms-agent-activity-steps,ms-function-call-chunk,ms-function-response-chunk,ms-grounding-sources,ms-chat-turn-options,.actions-container,.turn-footer,pre,code',
            isAnswerNode(node) {
              return !node.closest?.(this.answerExclusions);
            },
            panels(container) {
              if(!container?.querySelectorAll||!container.ownerDocument)return [];
              const scope=container.querySelector?.('.turn-content')||container;
              return Array.from(scope.querySelectorAll('details,mat-expansion-panel,ms-xml-tag,ms-cmark-xml-tag,[data-tag-name],[aria-expanded][aria-controls]')).filter(node=>{
                if(!this.isAnswerNode(node))return false;
                // Only expandable content inside Markdown / text chunks, not toolbar buttons.
                return !!node.closest?.('ms-cmark-node,.cmark-node,ms-text-chunk,.markdown,.response-content,markdown-renderer') ||
                  node.matches?.('ms-xml-tag,ms-cmark-xml-tag,[data-tag-name],details');
              }).filter(node=>!node.matches?.('[aria-expanded][aria-controls]')||!node.closest?.('details,mat-expansion-panel,ms-xml-tag,ms-cmark-xml-tag,[data-tag-name]'));
            },
            panelInfo(node) {
              const header=node.querySelector?.('summary,mat-expansion-panel-header,[data-tag-header],[aria-expanded]');
              const control=node.matches?.('[aria-expanded]')?node:header;
              const label=String(header?.querySelector?.('mat-panel-title,.mat-expansion-panel-header-title,[data-tag-name]')?.textContent||header?.textContent||node.getAttribute?.('aria-label')||'').trim();
              const explicit=label.match(/^<([\\p{L}_][\\p{L}\\p{N}_.: -]{0,100})>$/u)?.[1]||'';
              const name=String(node.getAttribute?.('data-tag-name')||explicit);
              const valid=/^[\\p{L}_][\\p{L}\\p{N}_.: -]{0,100}$/u.test(name);
              const closed=node.tagName==='DETAILS'?!node.open:control?.getAttribute?.('aria-expanded')==='false';
              let body=node.querySelector?.('[data-tag-body],.mat-expansion-panel-body,.mat-expansion-panel-content,.xml-tag-content,[data-testid="tag-content"]');
              if(!body&&node.tagName==='DETAILS')body=node;
              if(!body&&control?.getAttribute?.('aria-controls')) {
                const candidate=node.ownerDocument?.getElementById(control.getAttribute('aria-controls'));
                if(candidate&&node.contains(candidate))body=candidate;
              }
              return {node,header,control,body,name:valid?name:'',closed};
            },
            structuredText(container, panels) {
              const byNode=new Map(panels.map(panel=>[panel.node,panel]));
              const visit=node=>{
                if(node.nodeType===3)return node.nodeValue||'';
                if(node.nodeType!==1||!this.isAnswerNode(node)&&!node.matches?.('pre,code'))return '';
                if(node.matches?.('button,mat-icon,svg,summary,mat-expansion-panel-header,script,style,template,[data-tag-header]'))return '';
                const panel=byNode.get(node);
                if(panel){
                  if(!panel.name||!panel.body||panel.closed)return '';
                  const body=Array.from(panel.body.childNodes||[],visit).join('').trim();
                  if(!body)return '';
                  return '\\n<'+panel.name+'>\\n'+body+'\\n</'+panel.name+'>\\n';
                }
                if(node.tagName==='BR')return '\\n';
                if(node.matches?.('pre,code'))return String(node.textContent||'');
                const value=Array.from(node.childNodes||[],visit).join('');
                return /^(P|DIV|SECTION|ARTICLE|LI|H[1-6]|MS-CMARK-NODE|MS-TEXT-CHUNK)$/.test(node.tagName)?'\\n'+value+'\\n':value;
              };
              return Array.from(container.childNodes||[],visit).join('').trim();
            },
            markdownMenuItem(node) {
              const label=[node.getAttribute?.('aria-label'),node.getAttribute?.('title'),node.innerText||node.textContent].filter(Boolean).join(' ').toLowerCase();
              return !!node.querySelector?.('.copy-markdown-button,[data-icon="markdown_copy"],[fonticon="markdown_copy"]') ||
                /(?:copy(?: as)? markdown|sao chép (?:dưới dạng )?markdown)/i.test(label);
            },
            // Intercept only the explicit copy action, never read or overwrite
            // the device clipboard. Restore both methods before returning.
            copyMarkdownAction(button,doc) {
              const restore=[], existing=new Set(doc.querySelectorAll('textarea'));
              let captured='', pending=null;
              const accept=value=>{if(typeof value==='string'&&value.trim())captured=value;};
              const patch=(target,key,value)=>{
                if(!target||typeof target[key]!=='function')return;
                const descriptor=Object.getOwnPropertyDescriptor(target,key);
                Object.defineProperty(target,key,{configurable:true,writable:true,value});
                restore.push(()=>{if(descriptor)Object.defineProperty(target,key,descriptor);else delete target[key];});
              };
              try{
                const clipboard=doc.defaultView?.navigator?.clipboard;
                patch(clipboard,'writeText',value=>{accept(value);return Promise.resolve();});
                patch(clipboard,'write',items=>{
                  pending=Promise.all(Array.from(items||[],async item=>item.types?.includes('text/plain')?await (await item.getType('text/plain')).text():'')).then(values=>{accept(values.find(Boolean)||'');return captured;});
                  return pending.then(()=>{});
                });
                const original=doc.execCommand;
                patch(doc,'execCommand',(command,...args)=>{
                  if(String(command).toLowerCase()!=='copy')return original.call(doc,command,...args);
                  const candidates=Array.from(doc.querySelectorAll('textarea')).filter(field=>!existing.has(field)&&field.selectionStart===0&&field.selectionEnd===field.value.length&&field.value.length);
                  if(candidates.length===1){accept(candidates[0].value);return true;}
                  return false;
                });
                if(!restore.length)return {text:'',reason:'copy-hook-unavailable'};
                button.click();
                return {text:captured,pending,reason:captured?'copied':pending?'pending-copy':'copy-did-not-return-text'};
              }catch(error){return {text:'',reason:'copy-action-failed'};}
              finally{for(const undo of restore.reverse()){try{undo();}catch(error){}}}
            },
            finalResponse(output) {
              const container=this.responseRoot;
              const turn=container?.closest?.('ms-chat-turn')||container;
              if(!turn?.ownerDocument)return {finalStatus:'ready',finalSource:'dom',text:output.text};
              const doc=turn.ownerDocument, now=Date.now();
              if(this.finalState?.turn!==turn)this.finalState={turn,stage:'start',since:now,opened:new WeakSet(),openedCount:0,reason:'not-attempted'};
              const state=this.finalState;
              const ready=(text,source)=>({finalStatus:'ready',finalSource:source,text,copyReason:state.reason,openedBlocks:state.openedCount});
              const waiting=()=>({finalStatus:'pending',finalSource:'dom',copyReason:state.reason,openedBlocks:state.openedCount});
              const fallback=reason=>{state.stage='fallback';state.since=now;state.reason=reason;};
              const capture=button=>{
                const result=this.copyMarkdownAction(button,doc);
                state.reason=result.reason;
                if(result.text){state.stage='raw';state.raw=result.text;}
                else if(result.pending){state.stage='async';state.since=now;result.pending.then(text=>{if(text&&this.finalState===state){state.raw=text;state.stage='raw';}},()=>{});}
                else fallback(result.reason);
              };
              const menus=()=>Array.from(doc.querySelectorAll('[role="menu"],.mat-mdc-menu-panel')).filter(node=>this.visible(node));
              if(state.stage==='start'){
                const direct=Array.from(turn.querySelectorAll('ms-chat-turn-options button,[data-testid="copy-markdown"]')).filter(node=>this.markdownMenuItem(node));
                if(direct.length===1)capture(direct[0]);
                else {
                  const triggers=Array.from(turn.querySelectorAll('ms-chat-turn-options button.mat-mdc-menu-trigger,ms-chat-turn-options button[aria-haspopup="menu"],button[aria-label="Open options"],button[aria-label="Mở tùy chọn"]'));
                  if(triggers.length!==1||menus().length)fallback('copy-menu-missing-or-ambiguous');
                  else {state.trigger=triggers[0];state.trigger.click();state.stage='menu';state.since=now;state.reason='menu-open';return waiting();}
                }
              }
              if(state.stage==='menu'){
                const controlled=doc.getElementById(state.trigger.getAttribute('aria-controls')||'');
                const available=menus().filter(menu=>!controlled||menu===controlled||controlled.contains(menu));
                const items=[...new Set(available.flatMap(menu=>Array.from(menu.querySelectorAll('[role="menuitem"],button')).filter(node=>this.visible(node)&&this.markdownMenuItem(node))))];
                const targets=items.filter(node=>!items.some(other=>other!==node&&node.contains(other)));
                if(targets.length===1)capture(targets[0]);
                else if(now-state.since<2400)return waiting();
                else {if(state.trigger.getAttribute('aria-expanded')==='true')state.trigger.click();fallback('copy-markdown-menu-not-found');}
              }
              if(state.stage==='async'){if(now-state.since<2400)return waiting();fallback('copy-markdown-timeout');}
              if(state.stage==='raw')return ready(state.raw,'copy-markdown');
              const panels=this.panels(container).map(node=>this.panelInfo(node));
              if(!panels.length)return ready(output.text,'dom');
              for(const panel of panels){
                if(!panel.closed||!panel.name||state.opened.has(panel.node))continue;
                state.opened.add(panel.node);state.openedCount++;
                if(panel.node.tagName==='DETAILS')panel.node.open=true;
                else panel.control?.click?.();
              }
              const unresolved=panels.filter(panel=>!panel.name||panel.closed||!panel.body||!String(panel.body.textContent||'').trim()).length;
              if(!unresolved){
                const scope=container.querySelector?.('.turn-content')||container;
                const text=this.structuredText(scope,panels);
                if(text)return ready(text,'expanded-dom');
              }
              if(now-state.since<6500)return waiting();
              return {finalStatus:'failed',finalSource:'dom',copyReason:state.reason,openedBlocks:state.openedCount,unresolvedBlocks:Math.max(1,unresolved)};
            },
            // Extract directly from AI Studio model turns, independently of
            // walk()'s 3500-element limit. AI Studio uses Angular components
            // ms-chat-turn / ms-cmark-node for assistant replies.
            output(_ignored) {
              const roots=[document], visited=new Set();
              let seenFrames=0, seenShadows=0, crossOriginFrames=0;
              for(let pos=0;pos<roots.length && pos<60;pos++){
                const root=roots[pos];
                if(!root||visited.has(root))continue;
                visited.add(root);
                try {
                  for(const frame of root.querySelectorAll('iframe')) {
                    try {
                      if(frame.contentDocument) {roots.push(frame.contentDocument);seenFrames++;}
                      else crossOriginFrames++;
                    }catch(e){crossOriginFrames++;}
                  }
                  // Open shadow roots only; never evade closed-root boundaries.
                  const hosts=root.querySelectorAll('*');
                  let limit=0;
                  for(const host of hosts){
                    if(host.shadowRoot){seenShadows++;roots.push(host.shadowRoot);}
                    if(++limit>=18000)break;
                  }
                }catch(e){}
              }
              const unique=roots.filter(r=>r && visited.has(r));
              const selectors=[
                'ms-chat-turn .chat-turn-container.model',
                'ms-chat-turn .chat-turn-container[class*="model"]',
                '.chat-turn-container.model',
                'ms-chat-turn .model-response',
                '[data-role="model"]',
                '[data-message-role="model"]',
                '[data-testid*="model-output"]',
                '[data-testid*="response"]'
              ];
              let modelTurns=0, cmarkNodes=0, rawNodes=0, fallbackNodes=0;
              let answer='', method='none', count=0;
              this.responseRoot=null;
              for(const root of unique){
                try{
                  modelTurns+=root.querySelectorAll('ms-chat-turn').length;
                  cmarkNodes+=root.querySelectorAll('ms-cmark-node').length;
                  rawNodes+=root.querySelectorAll('.chat-turn-container.model').length;
                  for(const selector of selectors){
                    const containers=Array.from(root.querySelectorAll(selector));
                    if(!containers.length)continue;
                    count+=containers.length;
                    const container=containers[containers.length-1];
                    const textNodes=container.querySelectorAll(
                      'ms-cmark-node.cmark-node,ms-cmark-node,[class*="cmark-node"],'+
                      'markdown-renderer,.markdown,.response-content'
                    );
                    const candidates=Array.from(textNodes).filter(node=>this.isAnswerNode(node));
                    const output=candidates.filter(node=>!candidates.some(other=>other!==node&&other.contains?.(node)))
                      .map(node=>String(node.innerText||node.textContent||'').trim()).filter(Boolean);
                    const value=(output.length?output.join('\\n'):String(container.innerText||container.textContent||'')).trim();
                    if(value && !answer){
                      answer=value;method=selector;this.responseRoot=container;
                    }
                  }
                  if(!answer){
                    // Some AI Studio versions render cmark nodes without the
                    // .model container class. Only accept model-associated turns.
                    const globalCmark=root.querySelectorAll('ms-cmark-node');
                    for(const node of globalCmark){
                      const turn=node.closest('ms-chat-turn');
                      if(!turn||!this.isAnswerNode(node))continue;
                      const cls=String(turn.className||'')+' '+String(turn.querySelector('.chat-turn-container')?.className||'');
                      if(!/model/i.test(cls))continue;
                      const value=String(node.innerText||node.textContent||'').trim();
                      if(value){answer=value;method='ms-cmark-node/model-turn';fallbackNodes++;this.responseRoot=turn.querySelector('.chat-turn-container')||turn;}
                    }
                  }
                }catch(e){}
              }
              // Only the thinking summary visibly rendered in the current
              // model turn can be read. Hidden chain-of-thought is never read.
              let thinkingSummary='';
              const thinkingSelectors=[
                'ms-thinking-content','[data-testid*="thinking-summary"]',
                '[data-testid*="thought-summary"]','[aria-label*="Thinking summary"]',
                '[class*="thinking-summary"]','[class*="thought-summary"]',
                'details[open][class*="think"]','details[open][class*="thought"]'
              ].join(',');
              for(const root of unique) {
                try {
                  const nodes=root.querySelectorAll(thinkingSelectors);
                  for(const node of nodes) {
                    if(!node.getClientRects().length)continue;
                    const turn=node.closest('ms-chat-turn');
                    if(turn) {
                      const cls=String(turn.className||'')+' '+
                        String(turn.querySelector('.chat-turn-container')?.className||'');
                      if(!/model/i.test(cls))continue;
                    }
                    const value=String(node.innerText||'').trim();
                    if(value.length<40||value===answer||answer.includes(value))continue;
                    thinkingSummary=value.slice(0,18000);
                  }
                }catch(e){}
              }
              return {text:answer,thinkingSummary,count:Math.max(count,fallbackNodes),
                method,modelTurns,cmarkNodes,rawNodes,
                shadowRoots:seenShadows,iframeRoots:seenFrames,crossOriginFrames,collapsedBlocks:this.panels(this.responseRoot).length};
            },
            stopGeneration() {
              if(!this.clicked)return {ok:false,reason:"not-submitted"};
              const controls=this.buttons(this.walk().elements).filter(e=>{
                if(!this.visible(e)||e.disabled||e.getAttribute?.("aria-disabled")==="true")return false;
                const labels=[e.getAttribute?.("aria-label"),e.getAttribute?.("title"),e.getAttribute?.("data-tooltip"),(e.textContent||"")];
                return labels.some(value=>/^(stop|stop generating|stop response|stop generation|dừng tạo phản hồi|dừng)$/i.test(String(value||"").trim()));
              });
              if(controls.length!==1)return {ok:false,reason:"ambiguous-or-missing-stop"};
              try{controls[0].click();return {ok:true};}catch(e){return {ok:false,reason:"click-failed"};}
            },
            snapshot(prefetched) {
              const a=this.walk(), ed=this.editors(a.elements), btn=this.buttons(a.elements), out=prefetched||this.output();
              const stop=btn.some(e=>this.visible(e)&&!e.disabled&&/(stop generating|stop response|stop|cancel)/i.test(this.info(e)));
              const loading=a.elements.filter(e=>this.visible(e)&&e.matches?.(
                '[role="progressbar"],[aria-busy="true"],mat-spinner,.mat-mdc-progress-spinner'
              )).length;
              const isGenerating=stop||loading>0;
              const login=/(accounts.google.com|signin|login)/i.test(location.hostname+location.pathname);
              return {
                path:location.pathname.slice(0,150), ready:document.readyState,
                editors:ed.length, visibleEditors:ed.filter(e=>this.visible(e)).length,
                buttons:btn.length, responseNodes:out.count, outputChars:out.text.length,
                modelTurns:out.modelTurns, cmarkNodes:out.cmarkNodes,
                rawModelNodes:out.rawNodes, responseMethod:out.method,
                responseIframes:out.iframeRoots, responseShadows:out.shadowRoots,
                collapsedBlocks:out.collapsedBlocks||0,
                inaccessibleFrames:out.crossOriginFrames,
                shadows:a.shadows, frames:a.frames, scanned:a.elements.length,
                busy:isGenerating, stopVisible:stop, loadingIndicators:loading,
                authGate:login, clicked:this.clicked,
                elapsedSinceClickMs:this.lastSubmitAt?Date.now()-this.lastSubmitAt:-1
              };
            },
            prepare(text) {
              const a=this.walk();
              const ed=this.editors(a.elements).filter(e=>this.visible(e)&&!e.disabled);
              const ranked=ed.map(e=>{
                const name=this.info(e);
                const score=/(prompt|message|type|chat|enter|nhập)/i.test(name)?12:0;
                return {e,score:score+(e.tagName==="TEXTAREA"?6:0)+(e.isContentEditable?4:0)};
              }).sort((x,y)=>y.score-x.score);
              if(!ranked.length)return {ok:false,error:"EDITOR_NOT_FOUND",snapshot:this.snapshot()};
              const el=ranked[0].e;
              const previous=this.output(a).text;
              try{
                el.focus();
                if(el.tagName==="TEXTAREA"||el.tagName==="INPUT"){
                  const proto=el.tagName==="TEXTAREA"?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
                  const setter=Object.getOwnPropertyDescriptor(proto,"value")?.set;
                  if(setter)setter.call(el,text);else el.value=text;
                } else {
                  if(el.isContentEditable) {el.textContent=text;}
                  else {el.setAttribute("data-unsupported-editor","true");return {ok:false,error:"EDITOR_TYPE_UNSUPPORTED",snapshot:this.snapshot()};}
                }
                el.dispatchEvent(new InputEvent("input",{bubbles:true,inputType:"insertText",data:null}));
                el.dispatchEvent(new Event("change",{bubbles:true}));
                this.submitted=false;this.clicked=false;this.lastSubmitAt=0;this.finalState=null;
                return {ok:true,before:previous,editorTag:el.tagName,editorEditable:el.isContentEditable,snapshot:this.snapshot()};
              }catch(e){return{ok:false,error:"EDITOR_INPUT_ERROR",errorName:String(e.name||"Error"),snapshot:this.snapshot()};}
            },
            submit() {
              const a=this.walk(), all=this.buttons(a.elements).filter(e=>this.visible(e)&&!e.disabled);
              const scored=all.map(e=>{
                const s=this.info(e);
                let score=0;
                if(/(^|[^a-z])(run|send|generate|submit|gửi|chạy)([^a-z]|$)/i.test(s))score+=20;
                if(/play_arrow|arrow_upward|send|run_prompt|sparkle/i.test(s))score+=15;
                if(/chat|prompt|model/i.test(s))score+=2;
                if(/stop|cancel|share|copy|save|delete|edit|settings|history/i.test(s))score-=50;
                return {e,score};
              }).filter(x=>x.score>=15).sort((x,y)=>y.score-x.score);
              if(!scored.length)return {ok:false,error:"SEND_BUTTON_NOT_FOUND",snapshot:this.snapshot()};
              try{
                const button=scored[0].e;
                button.click();
                this.submitted=true;this.clicked=true;this.lastSubmitAt=Date.now();
                return {ok:true,score:scored[0].score,candidates:scored.length,snapshot:this.snapshot()};
              }catch(e){return {ok:false,error:"SEND_CLICK_FAILED",snapshot:this.snapshot()};}
            },
            read(finalize=false) {
              const output=this.output();
              const snap=this.snapshot(output);
              if(snap.busy)this.finalState=null;
              const final=finalize&&!snap.busy?this.finalResponse(output):{};
              return {text:output.text,thinkingSummary:output.thinkingSummary||"",...snap,...final};
            }
          };
          window.__STS_AI_TEXT_V2__=S;
          return "installed";
        })()
        """;

    static final String THINKING_OPEN_JS = """
        JSON.stringify((function(){
          try{
            for(var el of document.querySelectorAll('button,[role="combobox"],mat-select,[role="button"],label,[aria-label]')){
              var name=[el.getAttribute('aria-label')||'',el.getAttribute('title')||'',
                (el.textContent||'').trim().slice(0,85)].join(' ').toLowerCase();
              if((name.includes('thinking level')||name.includes('thinking mode')||
                  name.includes('thinking budget')||name.includes('reasoning effort')||
                  name.includes('mức suy nghĩ'))
                &&el.getClientRects().length){
                var b=el.matches('button,[role="combobox"],mat-select,[role="button"]')?el:
                  (el.querySelector('button,[role="combobox"],mat-select,[role="button"]')||el);
                b.click();return {ok:true,label:name.slice(0,90)};
              }
            }
            return {ok:false,reason:'thinking-control-not-visible'};
          }catch(e){return {ok:false,reason:String(e.name||'exception')};}
        })())
        """;

    static final String THINKING_SELECT_JS = """
        JSON.stringify((function(level){
          try{
            var names={minimal:['minimal','tối thiểu'],low:['low','thấp'],
              medium:['medium','trung bình'],high:['high','cao']}[level];
            if(!names)return {ok:false};
            for(var el of document.querySelectorAll('[role="option"],mat-option,[role="menuitem"],[role="menuitemradio"],[role="radio"],button')){
              if(!el.getClientRects().length)continue;
              var text=(el.getAttribute('aria-label')||el.textContent||'').trim().toLowerCase();
              if(names.some(n=>text===n||text.startsWith(n+' ')||text.startsWith(n+'('))){
                el.click();return {ok:true,choice:text.slice(0,90)};
              }
            }
            return {ok:false};
          }catch(e){return {ok:false};}
        })(__STS_LEVEL__))
        """;

    static final String THINKING_VERIFY_JS = """
        JSON.stringify((function(level){
          try{
            const words={minimal:['minimal','tối thiểu'],low:['low','thấp'],
              medium:['medium','trung bình'],high:['high','cao']}[level]||[];
            let candidates=0;
            for(const el of document.querySelectorAll('[role="option"],[role="radio"],[role="menuitemradio"],[aria-selected],[aria-checked],button,[role="combobox"],mat-select')){
              if(!el.getClientRects().length)continue;
              const name=[el.getAttribute('aria-label')||'',el.getAttribute('title')||'',
                (el.textContent||'').slice(0,120)].join(' ').trim().toLowerCase();
              if(!words.some(w=>name===w||name.startsWith(w+' ')||name.endsWith(' '+w)||
                  (name.includes('thinking')&&name.includes(w))))continue;
              candidates++;
              if(el.getAttribute('aria-selected')==='true'||el.getAttribute('aria-checked')==='true'||
                  el.getAttribute('aria-pressed')==='true'||el.getAttribute('data-state')==='checked')
                return {ok:true,evidence:'selected-control',candidates:candidates};
              if((el.matches('[role="combobox"],mat-select')||name.includes('thinking level')||
                  name.includes('thinking mode'))&&words.some(w=>name.includes(w)))
                return {ok:true,evidence:'thinking-summary',candidates:candidates};
            }
            return {ok:false,reason:'no-selected-state',candidates:candidates};
          }catch(e){return {ok:false,reason:String(e.name||'exception')};}
        })(__STS_LEVEL__))
        """;

    static final String NEW_CHAT_READINESS_JS = """
        JSON.stringify((function(){
          try{
            var h=location.hostname;
            var p=location.pathname;
            var n=document.querySelectorAll('textarea,[contenteditable="true"],[role="textbox"]');
            var turns=document.querySelectorAll('ms-chat-turn .chat-turn-container.model,.chat-turn-container.model').length;
            return {
              ok:h==='aistudio.google.com'&&(p.indexOf('/prompts/new_chat')===0||/^\\/u\\/\\d+\\/prompts\\/new_chat/.test(p))&&n.length>0&&turns===0,
              host:h,path:p,editors:n.length,oldModelTurns:turns,ready:document.readyState
            };
          }catch(e){return {ok:false,errorName:String(e.name)}}
        })())
        """;

    static final String RUN_SETTINGS_EXPAND_JS = """
        JSON.stringify((function(){
          for(const b of document.querySelectorAll('button,[role=button],[aria-expanded]')){
            const s=((b.getAttribute('aria-label')||'')+' '+(b.textContent||'')).toLowerCase();
            if(/run settings|advanced settings|generation settings/.test(s)&&b.getClientRects().length){
              b.click();return {ok:true};
            }
          }
          return {ok:false};
        })())
        """;
}
