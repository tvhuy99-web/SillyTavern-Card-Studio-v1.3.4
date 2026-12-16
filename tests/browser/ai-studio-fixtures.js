export async function testAiStudioFixture(check){
  const frame=document.createElement('iframe');
  frame.style.cssText='position:fixed;top:0;left:0;width:480px;height:560px;background:white';
  document.body.appendChild(frame);
  try{
    const doc=frame.contentDocument,win=frame.contentWindow;
    doc.body.innerHTML='<ms-chat-turn style="display:block"><div class="chat-turn-container model"><div class="turn-content"><ms-cmark-node style="display:block"><p>Story.</p><details data-tag-name="status"><summary>status</summary><p>HP: 45</p><details data-tag-name="inner"><summary>inner</summary><p>Nested data.</p></details></details></ms-cmark-node></div><ms-chat-turn-options></ms-chat-turn-options></div></ms-chat-turn><details id="outside"><summary>Other</summary>Outside.</details>';
    const code=await (await fetch('/__tests/ai-studio-install.js')).text();
    win.Function(code)();
    const api=win.__STS_AI_TEXT_V2__;
    // Large real-DOM fixture: verify work counts, not flaky wall-clock speed.
    const originalQuery=doc.querySelectorAll.bind(doc);
    let allQueries=0,containsChecks=0;
    doc.querySelectorAll=selector=>{if(selector==='*')allQueries++;return originalQuery(selector);};
    const originalContains=win.Node.prototype.contains;
    win.Node.prototype.contains=function(node){containsChecks++;return originalContains.call(this,node);};
    const content=doc.querySelector('.turn-content');
    const extra=doc.createElement('section');
    extra.innerHTML=Array.from({length:1000},(_,index)=>'<ms-cmark-node><p>Paragraph '+index+'</p></ms-cmark-node>').join('');
    content.append(extra);
    const preview=api.read();
    const repeated=api.read();
    check(preview.text.includes('Paragraph 999')&&preview.scanMode==='direct','AI Studio long answer uses direct scoped extraction');
    check(allQueries===0&&containsChecks===0,'AI Studio normal polling avoids full DOM scan and all-pairs contains');
    check(repeated.textUnchanged&&!Object.hasOwn(repeated,'text')&&repeated.thinkingUnchanged,'AI Studio unchanged snapshots do not resend answer text');
    extra.remove();doc.querySelectorAll=originalQuery;win.Node.prototype.contains=originalContains;
    api.lastReadText=undefined;api.lastReadThinking=undefined;
    const first=api.output();
    check(first.collapsedBlocks===2,'AI Studio detects nested collapsed answer blocks');
    check(!first.text.includes('HP: 45'),'AI Studio initial rendered text omits collapsed data');
    const expanded=api.finalResponse(first);
    check(expanded.finalSource==='collapsed-dom'&&!doc.querySelector('details[open]'),'AI Studio reads nested bodies without opening any widgets');
    check(expanded.finalStatus==='ready'&&expanded.text.includes('<status>')&&expanded.text.includes('HP: 45')&&expanded.text.includes('<inner>')&&expanded.text.includes('</inner>')&&expanded.text.includes('</status>'),'AI Studio recovers nested tagged answer data');
    check(!doc.getElementById('outside').open,'AI Studio never expands outside current answer');
    const section=doc.querySelector('.turn-content');
    section.innerHTML='<ms-cmark-node><p>Long answer</p></ms-cmark-node>';
    const sample=api.read();
    const verified=api.read(true,sample.readId);
    check(verified.finalStatus==='ready'&&verified.textUnchanged&&!Object.hasOwn(verified,'text'),'AI Studio final verification reuses acknowledged text');
    check(api.read(true,sample.readId).text.includes('Long answer'),'AI Studio retries a lost WebView result');
    section.innerHTML='<ms-cmark-node>Intro'+Array.from({length:13},(_,i)=>'<details data-tag-name="tag"><summary>tag</summary>Item '+i+'</details>').join('')+'</ms-cmark-node>';
    api.finalState=null;
    const mutations=new win.MutationObserver(()=>{});
    mutations.observe(section,{attributes:true,childList:true,subtree:true});
    const batch=api.finalResponse(api.output());
    check(batch.finalStatus==='ready'&&batch.text.includes('Item 12')&&batch.text.match(/<tag>/g).length===13,'AI Studio keeps all tag bodies in one pass');
    check(mutations.takeRecords().length===0&&!section.querySelector('details[open]'),'AI Studio extraction leaves the page unchanged');
    mutations.disconnect();
    const original='Story.\n<status>\nHP: 45\n</status>';
    const clipboard=win.navigator.clipboard;
    if(clipboard){
      const own=Object.getOwnPropertyDescriptor(clipboard,'writeText');
      const button=doc.createElement('button');button.textContent='Copy markdown';
      button.onclick=()=>clipboard.writeText(original);
      doc.querySelector('ms-chat-turn-options').append(button);
      api.finalState=null;
      const raw=api.finalResponse(api.output());
      check(raw.finalSource==='copy-markdown'&&raw.text===original,'AI Studio captures explicit Markdown copy without writing actual clipboard');
      check(Object.getOwnPropertyDescriptor(clipboard,'writeText')?.value===own?.value,'AI Studio restores clipboard function');
    }
    doc.querySelector('ms-chat-turn-options').replaceChildren();
    for(const title of ['📋 当前状态','📋 Trạng thái hiện tại']){
      section.innerHTML='<ms-cmark-node>Intro<details><summary>'+title+'</summary><table><tr><th>A</th><th>B</th><th>C</th><th>D</th><th>E</th></tr><tr><td>Test</td><td>Đang chạy</td><td>12% · (+2%)</td><td>Không</td><td>中文</td></tr></table></details></ms-cmark-node>';
      api.finalState=null;
      const panel=api.finalResponse(api.output());
      check(panel.finalStatus==='ready'&&panel.text.includes('<summary>'+title+'</summary>')&&panel.text.includes('| A | B | C | D | E |\n| --- | --- | --- | --- | --- |\n| Test | Đang chạy | 12% · (+2%) | Không | 中文 |')&&!section.querySelector('details').open,'AI Studio preserves closed details, Unicode summary and five table columns: '+title);
    }
    doc.querySelector('.turn-content').innerHTML='<ms-cmark-node><details><summary></summary><p>Unknown content</p></details></ms-cmark-node>';
    api.finalState=null;
    api.finalResponse(api.output());
    api.finalState.since=Date.now()-7000;
    check(api.finalResponse(api.output()).finalStatus==='failed','AI Studio refuses to silently complete unknown collapsed block');
  }finally{frame.remove();}
}
