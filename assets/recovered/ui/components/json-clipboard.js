// File and clipboard export share the same JSON payloads. Only a deliberate
// menu click writes to the user's clipboard; no clipboard reads are needed.
export function serializePresetJson(preset) {
  const payload=JSON.parse(JSON.stringify(preset));
  delete payload.prompt_order;
  Object.keys(payload).forEach(key=>{
    if(payload[key]===null||payload[key]===undefined||
      (Array.isArray(payload[key])&&payload[key].length===0&&['stopping_strings','custom_stopping_strings'].includes(key)))delete payload[key];
  });
  return JSON.stringify(payload,null,2);
}
export function serializeLorebookJson(activeBook) {
  const payload=activeBook.kind==='standalone'?activeBook.record.book:
    {name:activeBook.name,entries:activeBook.entries};
  return JSON.stringify(payload,null,2);
}
export async function copyJsonToClipboard(buildJson,showToast,host=globalThis) {
  try {
    const text=buildJson();
    if(typeof text!=='string'||!text.trim())throw Error('Không có nội dung JSON.');
    let copied=false;
    try{
      if(typeof host.navigator?.clipboard?.writeText==='function'){
        await host.navigator.clipboard.writeText(text);
        copied=true;
      }
    }catch(error){}
    if(!copied){
      const document=host.document;
      if(!document?.body||typeof document.execCommand!=='function')throw Error('Không thể ghi vào bộ nhớ tạm.');
      const previous=document.activeElement;
      const field=document.createElement('textarea');
      field.value=text;field.readOnly=true;field.style.cssText='position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(field);
      try{field.focus();field.select();field.setSelectionRange(0,text.length);copied=document.execCommand('copy')===true;}
      finally{field.remove();previous?.focus?.();}
    }
    if(!copied)throw Error('Không thể ghi vào bộ nhớ tạm.');
    showToast('Đã sao chép JSON vào bộ nhớ tạm.','success');
    return true;
  }catch(error){showToast(error instanceof Error?error.message:String(error),'error');return false;}
}
export function renderJsonExportMenuItem({jsxRuntime,disabled,onClick}){
  return jsxRuntime.jsx('button',{type:'button',role:'menuitem',disabled,onClick,
    className:'w-full text-left px-4 py-2.5 text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed',children:'Xuất JSON'});
}
