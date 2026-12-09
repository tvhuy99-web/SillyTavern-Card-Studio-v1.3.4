export async function testGeminiWebFixture(check) {
  const frame=document.createElement('iframe');
  // Keep it rendered: the native script deliberately ignores invisible controls.
  frame.style.cssText='position:fixed;top:0;left:0;width:480px;height:560px;background:white';
  document.body.appendChild(frame);
  try{
    const win=frame.contentWindow,doc=frame.contentDocument;
    doc.body.innerHTML='<nav><button id="temp" aria-label="Temporary chat" aria-pressed="false">Temporary chat</button></nav><main><div id="modes"><button id="chat" role="tab" aria-selected="true">Trò chuyện</button><button id="task" role="tab" aria-selected="false">Công việc</button></div><button id="switch" data-test-id="bard-mode-menu-button" aria-label="Select model">Select model</button><div id="menu" role="menu" hidden></div><textarea></textarea><button id="send" data-test-id="send-button">Send</button></main>';
    const $=id=>doc.getElementById(id);
    let mode='chat',chosen='gemini-fast',sends=0,clicks=0;
    $('temp').onclick=()=>$('temp').setAttribute('aria-pressed','true');
    for(const value of ['chat','task'])$(value).onclick=()=>{mode=value;chosen=value==='task'?'gemini-task-pro':'gemini-fast';for(const key of ['chat','task'])$(key).setAttribute('aria-selected',String(value===key));};
    $('switch').onclick=()=>{
      const menu=$('menu');menu.hidden=false;$('switch').setAttribute('aria-expanded','true');
      const list=mode==='task'?[['gemini-task-pro','Task Pro'],['gemini-task-fast','Task Fast']]:[['gemini-fast','Fast'],['gemini-pro','Pro']];
      menu.replaceChildren(...list.map(([id,name])=>{
        const button=doc.createElement('button');button.setAttribute('role','menuitemradio');button.setAttribute('aria-checked',String(chosen===id));
        // Description and icon must not become part of the canonical slug.
        button.innerHTML='<span class="picker-primary-text">'+name+'</span><br><span class="picker-secondary-text">Long description</span><mat-icon>'+ (chosen===id?'check':'')+'</mat-icon>';
        button.onclick=()=>{clicks++;chosen=id;menu.hidden=true;$('switch').setAttribute('aria-expanded','false');};return button;
      }));
    };
    doc.addEventListener('keydown',event=>{if(event.key==='Escape'){$('menu').hidden=true;$('switch').setAttribute('aria-expanded','false');}});
    $('send').onclick=()=>{sends++;};
    const code=await (await fetch('/__tests/gemini-web-install.js')).text();
    win.Function('location',code)({origin:'https://gemini.google.com',pathname:'/app'});
    const api=win.__stsGeminiWeb;
    check(!!api,'Gemini Web exact page script installed in fixture');
    check(!api.probe().temporary,'temporary-chat launch control is not proof of active temporary mode');
    check(!api.prepare('id','NEVER SEND','chat','auto','default').ok,'block input before temporary chat is confirmed');
    check(api.startTemporary().ok&&api.probe().temporary,'temporary mode verified after click');
    check(api.probe().mode==='chat','read website Chat mode');
    check(api.open('model').ok,'open Chat model picker');
    check(api.options('model').map(row=>row.id).join(',')==='gemini-fast,gemini-pro','Chat catalog exact primary labels');
    check(api.choose('model','gemini-pro').ok&&clicks===1,'select requested model once');
    check(!api.verify('model','gemini-pro').ok,'closed generic button is not sufficient selection proof');
    check(api.open('model').ok&&api.verify('model','gemini-pro').ok,'reopen menu and verify actual selected marker');
    api.close();
    check(api.prepare('id','fixture text','chat','gemini-pro','default').ok,'verified model permits preparing input');
    $('temp').setAttribute('aria-pressed','false');
    check(!api.send('id').ok&&sends===0,'temporary mode loss blocks sending');
    $('temp').setAttribute('aria-pressed','true');
    check(api.chooseMode('task').ok&&api.probe().mode==='task','switch actual website Task mode');
    check(api.open('model').ok,'open Task model picker');
    check(api.options('model').map(row=>row.id).join(',')==='gemini-task-pro,gemini-task-fast','Task catalog does not reuse Chat rows');
    check(!api.choose('model','gemini-pro').ok,'cannot choose Chat-only model in Task mode');
    check(api.verify('model','gemini-task-pro').ok,'selected Task model verified');
    api.close();
    check(!api.prepare('id2','fixture text','chat','gemini-pro','default').ok,'wrong website mode blocks input');
    check(api.prepare('id2','fixture text','task','gemini-task-pro','default').ok,'prepare verified Task request');
    check(api.send('id2').ok&&sends===1,'exactly one send after temporary/mode/model proof');
    check(!api.send('id2').ok&&sends===1,'no duplicate submission');
    // Detached innerText is textContent; the real extractor must preserve
    // semantic boundaries rather than passing this collapsed snapshot through.
    const response=doc.createElement('model-response');
    response.style.display='block';
    response.innerHTML='<div class="markdown"><div><p>Anh bước vào phòng.</p><p>Cô quay đầu nhìn <strong>anh</strong>.</p></div><p>Dòng một<br>Dòng hai<br><br>Dòng bốn.</p><h2>Tiêu đề</h2><ul><li>Mục một</li><li>Mục hai</li></ul><ol start="3"><li>Ba</li><li>Bốn</li></ol><blockquote><p>Lời thoại.</p><p>Lời khác.</p></blockquote><p>Đoạn có <code>x()</code>.</p><div class="code-block-header">Copy code</div><pre><code class="language-js">if (x) {\n  run();\n}</code></pre><p>&lt;content&gt;Nội dung&lt;/content&gt;</p><table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table><model-thoughts>SECRET_THOUGHT</model-thoughts><button>Copy</button><span hidden>HIDDEN_UI</span></div><button aria-label="Copy">Copy</button>';
    doc.querySelector('main').append(response);
    api.state.sawBusy=true;
    const expected=['Anh bước vào phòng.','Cô quay đầu nhìn **anh**.','Dòng một\nDòng hai\n\nDòng bốn.','## Tiêu đề','- Mục một\n- Mục hai','3. Ba\n4. Bốn','> Lời thoại.\n>\n> Lời khác.','Đoạn có '+String.fromCharCode(96)+'x()'+String.fromCharCode(96)+'.',String.fromCharCode(96).repeat(3)+'js\nif (x) {\n  run();\n}\n'+String.fromCharCode(96).repeat(3),'<content>Nội dung</content>','| A | B |\n| --- | --- |\n| 1 | 2 |'].join('\n\n');
    const extracted=api.poll('id2');
    check(extracted.text===expected,'Gemini Web DOM fallback preserves paragraphs, explicit breaks, headings, lists, quotes, code, literal tags and table');
    check(!/SECRET_THOUGHT|HIDDEN_UI|Copy code/.test(extracted.text),'Gemini Web DOM fallback excludes controls, hidden UI and separate thoughts');
    check(extracted.responseSource==='dom'&&extracted.lineBreaks>20&&extracted.paragraphBreaks>=10,'Gemini Web diagnostic records source and newline counts without text');
    const markdown=response.querySelector('.markdown');
    check(markdown.cloneNode(true).innerText!==extracted.text,'Gemini Web regression uses a genuinely detached DOM clone');
    // The original network text is authoritative at completion: never
    // reformat its story tags, whitespace or fenced code.
    const original='<content>\nFirst line.\n\nSecond line.\n</content>\n<Tóm tắt ngắn>Summary</Tóm tắt ngắn>';
    api.state.raw=original;api.state.networkDone=true;
    const network=api.poll('id2');
    check(network.text===original&&network.responseSource==='network'&&network.networkDone,'Gemini Web preserves original network response byte-for-byte');
    api.state.raw='';api.state.networkDone=false;
    markdown.innerHTML='<p>Đoạn <span>một</span> tiếp.</p><p>Đoạn hai.</p><p>Đoạn ba.</p>';
    const finalDom=api.poll('id2');
    check(finalDom.text==='Đoạn một tiếp.\n\nĐoạn hai.\n\nĐoạn ba.','Gemini Web preserves inline spacing and three separate paragraph boundaries');
    check(finalDom.done&&finalDom.domDone,'Gemini Web structured fallback retains completion detection');

  }finally{frame.remove();}
}
