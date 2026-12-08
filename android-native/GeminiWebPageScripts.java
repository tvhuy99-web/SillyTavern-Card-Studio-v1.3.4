package com.tvhuy99.cardstudio;

/** Gemini's ordinary web UI, scoped to the exact Gemini origin. */
final class GeminiWebPageScripts {
    private GeminiWebPageScripts() {}
    static final String INSTALL = """
        (() => {
          "use strict";
          if (location.origin !== "https://gemini.google.com" || window.__stsGeminiWeb?.version === 1) return;
          const all=(selector,root=document)=>Array.from(root.querySelectorAll(selector));
          const visible=el=>!!(el&&el.isConnected&&el.getClientRects().length&&getComputedStyle(el).visibility!=="hidden");
          const first=selectors=>selectors.map(s=>all(s).find(visible)).find(Boolean)||null;
          const text=el=>String(el?.innerText||el?.textContent||el?.getAttribute("aria-label")||"").trim();
          const fold=s=>String(s||"").normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").replace(/đ/g,"d").toLowerCase().replace(/\\s+/g," ").trim();
          const slug=s=>{const key=fold(s).replace(/^gemini[-\\s]+/,"").replace(/[^a-z0-9._-]+/g,"-").replace(/^-+|-+$/g,"").slice(0,110);return key?"gemini-"+key:"";};
          const effort=s=>({"thap nhanh chong va hieu qua":"low","trung binh do sau can bang":"medium","cao cuc ky ky luong":"high",low:"low",thap:"low",medium:"medium","trung binh":"medium",high:"high",cao:"high",standard:"standard","tieu chuan":"standard",extended:"extended","mo rong":"extended","extended thinking":"extended","suy nghi mo rong":"extended"})[fold(s)]||"";
          const label=el=>{
            if(!el)return "";
            const primary=el.querySelector(".picker-primary-text,[data-test-id='primary-text'],.item-label,.label");
            if(primary&&text(primary))return text(primary).split("\\n")[0].trim();
            const copy=el.cloneNode(true);
            all("mat-icon,svg,[aria-hidden='true'],.picker-secondary-text,.google-symbols,.material-symbols-outlined",copy).forEach(n=>n.remove());
            return text(copy).split("\\n").find(s=>s.trim())?.trim()||el.getAttribute("aria-label")||"";
          };
          const enabled=el=>visible(el)&&!el.closest("[disabled],[aria-disabled='true']")&&!el.querySelector("[data-mat-icon-name='lock'],mat-icon[fonticon='lock']")&&!all("mat-icon,.google-symbols",el).some(n=>fold(text(n))==="lock")&&!/^(upgrade|nang cap)\\b/.test(fold(label(el)));
          const editor=()=>first(["rich-textarea .ql-editor[contenteditable='true']",".ql-editor[contenteditable='true']","[contenteditable='true'][role='textbox']","textarea"]);
          const stop=()=>first(["button[data-test-id='stop-button']","button.send-button.stop","button[aria-label*='Stop']","button[aria-label*='stop']","button[aria-label*='Dừng']","button[aria-label*='dừng']"]);
          const responses=()=>{
            for(const selector of ["model-response","[data-message-author-role='model']",".model-response-text"]){
              const items=all(selector).filter(visible);if(items.length)return items;
            }return [];
          };
          const busy=()=>!!(stop()||responses().some(n=>n.getAttribute("aria-busy")==="true"||n.querySelector("[aria-busy='true']")));
          const switcher=kind=>{
            const known=kind==="model"?["bard-mode-switcher button","[data-test-id='bard-mode-menu-button']",".input-area-switch","button[aria-label*='model']","button[aria-label*='mô hình']"]:["[value='thinking_level']","[data-test-id='thinking-level']","button[data-test-id*='thinking']","button[aria-label*='Thinking level']","button[aria-label*='Mức độ suy nghĩ']"];
            return first(known)||all("button,[role='combobox'],[role='button'],mat-expansion-panel-header").find(el=>visible(el)&&(kind==="model"?/^(select|choose|change|switch|chon|doi).*(model|mo hinh)/.test(fold(el.getAttribute("aria-label"))):/^(thinking level|muc do suy nghi|muc suy nghi|cap do tu duy)/.test(fold(label(el)))))||null;
          };
          const activeKey=kind=>{
            if(kind==="model")return slug(label(switcher("model")));
            const control=switcher("thinking");
            const secondary=switcher("model")?.querySelector(".picker-secondary-text,[data-test-id='secondary-text']");
            return effort(control?.getAttribute("value"))||effort(label(control).replace(/^(Thinking level|Mức độ suy nghĩ|Mức suy nghĩ)\\s*:?\\s*/i,""))||effort(text(secondary));
          };
          let picker=null;
          const menuNodes=()=>{
            const panels=all("gem-menu,.cdk-overlay-pane,.mat-mdc-menu-panel,[role='menu'],[role='listbox']").filter(visible);
            const control=picker?.control?.getAttribute("aria-controls"),controlled=control&&document.getElementById(control);
            if(visible(controlled))panels.push(controlled);
            const selector="gem-menu-item,button,[role='menuitem'],[role='menuitemradio'],[role='menuitemcheckbox'],[role='option'],[role='radio'],mat-expansion-panel-header";
            return [...new Set(panels.length?panels.flatMap(p=>all(selector,p)):all("gem-menu-item,[role='menuitem'],[role='menuitemradio'],[role='option']"))].filter(visible);
          };
          const isThinkingHeader=el=>el.getAttribute("value")==="thinking_level"||/^(thinking level|muc do suy nghi|muc suy nghi|cap do tu duy)/.test(fold(label(el)));
          const keyOf=(el,kind)=>kind==="thinking"?(effort(el.getAttribute("value"))||effort(label(el))):slug(label(el));
          const selected=el=>el.getAttribute("aria-selected")==="true"||el.getAttribute("aria-checked")==="true"||el.checked===true||el.classList.contains("selected")||!!el.querySelector("[data-mat-icon-name='check'],mat-icon[fonticon='check'],[aria-label='Selected'],[aria-label='Đã chọn']");
          const items=kind=>{
            const nodes=menuNodes().filter(el=>{
              if(!enabled(el))return false;
              const key=keyOf(el,kind),title=fold(label(el));
              if(kind==='model'&&el.matches('button')&&!el.matches('[role=menuitem],[role=menuitemradio],[role=option]')&&!el.closest('gem-menu-item')&&!el.querySelector('.picker-primary-text,[data-test-id=primary-text]'))return false;
              return !!key&&(kind==="thinking"||(!effort(label(el))&&!isThinkingHeader(el)&&!/^(auto model selection|tu dong chon|chon mo hinh thong minh|close|dong|back|quay lai)$/.test(title)));
            });
            return nodes.filter(el=>!nodes.some(other=>other!==el&&other.contains(el)&&keyOf(other,kind)===keyOf(el,kind)));
          };
          const close=()=>{
            document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",code:"Escape",bubbles:true}));
            first([".cdk-overlay-backdrop"])?.click();picker=null;
          };
          const api={
            version:1,state:null,
            probe(){return {ready:!!editor(),busy:busy(),responses:responses().length,path:location.pathname};},
            open(kind){
              if(busy())return {ok:false};
              close();
              let control=switcher(kind);
              if(!control&&kind==="thinking")control=switcher("model");
              if(!enabled(control))return {ok:false};
              picker={kind,control};
              if(control.getAttribute("aria-expanded")!=="true")control.click();
              return {ok:true};
            },
            options(kind){
              if(picker?.kind!==kind)return [];
              if(kind==="thinking"&&!items(kind).length){
                const nested=menuNodes().find(el=>enabled(el)&&isThinkingHeader(el));
                if(nested&&nested!==picker.control){picker.control=nested;if(nested.getAttribute("aria-expanded")!=="true")nested.click();}
              }
              return items(kind).map(el=>({id:keyOf(el,kind),name:label(el).slice(0,120),selected:selected(el)}));
            },
            verify(kind,key){return {ok:activeKey(kind)===key||(picker?.kind===kind&&items(kind).some(el=>keyOf(el,kind)===key&&selected(el))),active:activeKey(kind)};},
            choose(kind,key){
              if(busy()||picker?.kind!==kind)return {ok:false};
              const found=items(kind).filter(el=>keyOf(el,kind)===key);
              if(found.length!==1)return {ok:false};
              if(!selected(found[0]))found[0].click();
              return {ok:true};
            },
            close,
            prepare(id,prompt){
              if(busy()||responses().length||location.pathname.replace(/\\/$/,"")!=="/app")return {ok:false,reason:"NOT_FRESH"};
              const input=editor();if(!input)return {ok:false,reason:"NO_EDITOR"};
              api.state={id,submitted:false,cancelled:false,complete:false,raw:"",networkDone:false,error:"",claimed:false,sawBusy:false};
              input.focus();
              if(input.tagName==="TEXTAREA"||input.tagName==="INPUT"){
                const proto=input.tagName==="TEXTAREA"?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
                Object.getOwnPropertyDescriptor(proto,"value").set.call(input,prompt);
              }else input.replaceChildren(...String(prompt).split("\\n").map(line=>{const p=document.createElement("p");p.textContent=line;if(!line)p.appendChild(document.createElement("br"));return p;}));
              input.dispatchEvent(new InputEvent("input",{bubbles:true,inputType:"insertText",data:prompt}));
              input.dispatchEvent(new Event("change",{bubbles:true}));
              return {ok:true};
            },
            send(id){
              const s=api.state;if(!s||s.id!==id||s.submitted||s.cancelled||busy())return {ok:false};
              const button=first(["button[data-test-id='send-button']","button.send-button",".send-button-container button","button[aria-label='Send message']","button[aria-label='Send']","button[aria-label='Gửi tin nhắn']","button[aria-label='Gửi']"]);
              if(!enabled(button))return {ok:false};
              s.submitted=true;button.click();return {ok:true};
            },
            poll(id){
              const s=api.state;if(!s||s.id!==id)return {id:"",error:"REQUEST_LOST"};
              const list=responses(),last=list.at(-1),generating=busy();
              s.sawBusy=s.sawBusy||generating;
              let rendered="";
              if(last){
                const node=last.querySelector("message-content,.model-response-text,.markdown")||last;
                const copy=node.cloneNode(true);
                all("button,mat-icon,svg,.response-footer,source-footnote,.thoughts-container,model-thoughts,[data-test-id='thoughts'],.code-block-header",copy).forEach(el=>el.remove());
                rendered=text(copy);
              }
              const actions=!!last&&all("button[data-test-id*='copy'],button[aria-label*='Copy'],button[aria-label*='Sao chép'],button[data-test-id='thumb-up-button'],button[aria-label*='Good response'],button[aria-label*='Câu trả lời hay']",last).some(visible);
              const networkComplete=s.networkDone&&!!s.raw;
              const domComplete=!!(rendered&&s.sawBusy&&actions&&!generating);
              return {id,text:networkComplete?s.raw:domComplete?rendered:s.raw||rendered,busy:generating,done:networkComplete||domComplete,error:s.error,cancelled:s.cancelled};
            },
            complete(id){if(api.state?.id===id)api.state.complete=true;},
            cancel(id){const s=api.state;if(s?.id!==id)return false;s.cancelled=true;stop()?.click();try{s.xhr?.abort();}catch{}return true;}
          };
          // Observe only this page's own response to the just-submitted request.
          // No requests are synthesized, and no cookies, headers or auth tokens are read.
          const claim=url=>{
            const s=api.state;if(!s||!s.submitted||s.claimed||s.cancelled||s.complete)return null;
            try{const parsed=new URL(String(url),location.href);if(parsed.origin!==location.origin||!parsed.pathname.endsWith("/StreamGenerate"))return null;}catch{return null;}
            s.claimed=true;return s;
          };
          const parse=raw=>{
            let answer="";
            for(const line of String(raw||"").split("\\n")){
              if(!line.trim().startsWith("[["))continue;
              try{
                const frames=JSON.parse(line);
                for(const frame of frames){
                  if(frame?.[0]!=="wrb.fr"||typeof frame[2]!=="string")continue;
                  const candidate=JSON.parse(frame[2])?.[4]?.[0]?.[1]?.[0];
                  if(typeof candidate==="string"&&candidate.trim())answer=candidate;
                }
              }catch{}
            }return answer;
          };
          const update=(s,raw)=>{if(s&&!s.cancelled&&!s.complete){const answer=parse(raw);if(answer){s.raw=answer;return true;}}return false;};
          const xhrOpen=XMLHttpRequest.prototype.open,xhrSend=XMLHttpRequest.prototype.send;
          const urls=new WeakMap();
          XMLHttpRequest.prototype.open=function(method,url){urls.set(this,url);return xhrOpen.apply(this,arguments);};
          XMLHttpRequest.prototype.send=function(){
            const xhr=this,s=claim(urls.get(xhr));
            if(s){
              s.xhr=xhr;
              xhr.addEventListener("progress",()=>{try{update(s,xhr.responseText);}catch{}});
              xhr.addEventListener("load",()=>{if(s.cancelled||s.complete)return;if(xhr.status>=200&&xhr.status<300){try{s.networkDone=update(s,xhr.responseText);}catch{}}else s.error="HTTP "+xhr.status;});
              for(const event of ["error","abort","timeout"])xhr.addEventListener(event,()=>{if(!s.cancelled&&!s.complete)s.error=event.toUpperCase();});
            }
            return xhrSend.apply(this,arguments);
          };
          if(typeof window.fetch==="function"){
            const original=window.fetch;
            window.fetch=function(input,init){
              const s=claim(typeof input==="string"||input instanceof URL?input:input?.url),result=original.apply(this,arguments);
              if(s)result.then(response=>{
                if(!response.ok){s.error="HTTP "+response.status;return;}
                return response.clone().text().then(raw=>{s.networkDone=update(s,raw);});
              }).catch(()=>{if(!s.cancelled&&!s.complete)s.error="FETCH_ERROR";});
              return result;
            };
          }
          window.__stsGeminiWeb=api;
        })();
        """;
}
