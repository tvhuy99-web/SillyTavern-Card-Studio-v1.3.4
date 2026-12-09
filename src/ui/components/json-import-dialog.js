import { createDialogFocusHook } from './dialog-focus.js';

export function createPastedJsonFile(name, content) {
  const cleanName = name.trim();
  if (!cleanName || cleanName.length > 250 || /[<>:"/\\|?*\u0000-\u001f]/.test(cleanName)) throw Error('Tên không hợp lệ.');
  if (!content.trim()) throw Error('Nội dung JSON không được để trống.');
  const fileName = /\.json$/i.test(cleanName) ? cleanName : cleanName + '.json';
  return { name: cleanName, file: new File([content], fileName, {type:'application/json'}) };
}

export function createJsonImportDialog(getDependencies) {
  const { react } = getDependencies();
  const { useDialogFocus } = createDialogFocusHook({react});
  return function JsonImportDialog({onImport,onClose,showToast}) {
    const {jsxRuntime} = getDependencies();
    const [name,setName] = react.useState('');
    const [content,setContent] = react.useState('');
    const [busy,setBusy] = react.useState(false);
    const pending = react.useRef(false);
    const dialogRef = react.useRef(null);
    const nameRef = react.useRef(null);
    const close = () => { if (!pending.current) onClose(); };
    useDialogFocus(true,close,dialogRef,nameRef);
    const confirm = async event => {
      event.preventDefault();
      if (pending.current) return;
      pending.current = true;
      setBusy(true);
      try {
        const input = createPastedJsonFile(name,content);
        await onImport(input.file,input.name);
        onClose();
        showToast('Đã nhập JSON.','success');
      } catch (error) {
        showToast(error instanceof Error ? error.message : String(error),'error');
      } finally {
        pending.current = false;
        setBusy(false);
      }
    };
    const inputClass = 'w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500';
    return jsxRuntime.jsx('div',{
      className:'fixed inset-0 z-[200] bg-black/70 flex items-center justify-center p-4',
      children:jsxRuntime.jsxs('form',{
        ref:dialogRef,role:'dialog','aria-modal':'true','aria-label':'Nhập JSON',
        onSubmit:confirm,
        className:'w-full max-w-lg max-h-[90dvh] overflow-auto bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-4 space-y-3',
        children:[
          jsxRuntime.jsx('input',{ref:nameRef,type:'text','aria-label':'Tên',placeholder:'Tên',value:name,onChange:event=>setName(event.target.value),disabled:busy,required:true,className:inputClass}),
          jsxRuntime.jsx('textarea',{'aria-label':'Nội dung JSON',placeholder:'Nội dung JSON',rows:12,value:content,onChange:event=>setContent(event.target.value),disabled:busy,required:true,spellCheck:false,className:inputClass+' font-mono resize-y'}),
          jsxRuntime.jsxs('div',{className:'flex justify-end gap-2',children:[
            jsxRuntime.jsx('button',{type:'button',disabled:busy,onClick:close,className:'px-4 py-2 rounded-lg bg-slate-700 text-slate-200 text-sm font-semibold disabled:opacity-40',children:'Hủy'}),
            jsxRuntime.jsx('button',{type:'submit',disabled:busy||!name.trim()||!content.trim(),className:'px-4 py-2 rounded-lg bg-sky-600 text-white text-sm font-semibold disabled:opacity-40',children:'OK'})
          ]})
        ]
      })
    });
  };
}
