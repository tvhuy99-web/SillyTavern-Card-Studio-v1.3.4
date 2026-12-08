import { getNativePromiseBridge, awaitNativeDeadline, acquireNativeListener, releaseNativeListener } from '../../../recovered/platform/android/native-bridge.js';

const PLUGIN='GeminiWebText';
const CACHE='sts_gemini_web_model_list';
export const DEFAULT_GEMINI_WEB_MODEL=Object.freeze({id:'auto',name:'Theo mô hình hiện tại của trang Gemini'});
export const GEMINI_WEB_THINKING_LEVELS=Object.freeze([
  {value:'default',label:'Theo trang Gemini'},{value:'low',label:'Thấp'},{value:'medium',label:'Trung bình'},
  {value:'high',label:'Cao'},{value:'standard',label:'Tiêu chuẩn'},{value:'extended',label:'Mở rộng'}
]);

function native(host=globalThis) {
  const cap=getNativePromiseBridge(host);
  if(!cap)throw Error('Gemini Web chỉ hoạt động trong APK Android có hỗ trợ GeminiWebText.');
  return (method,args={})=>cap.nativePromise(PLUGIN,method,args);
}
export function openGeminiWebSession(host=globalThis) {
  return awaitNativeDeadline(()=>native(host)('openSession'),{timeoutMs:15000});
}
export function setGeminiWebVisibility(visible,host=globalThis) {
  return awaitNativeDeadline(()=>native(host)('setVisibility',{visible:!!visible}),{timeoutMs:15000});
}
export function getGeminiWebVisibility(host=globalThis) {
  return awaitNativeDeadline(()=>native(host)('getVisibility'),{timeoutMs:5000});
}
export function normalizeGeminiWebCatalog(payload) {
  let models=payload?.models;
  if(typeof models==='string')try{models=JSON.parse(models);}catch{models=[];}
  if(!Array.isArray(models))return [];
  const map=new Map(),duplicates=new Set();
  for(const m of models){
    const id=String(m?.id||''),name=String(m?.name||'').trim().slice(0,120);
    if(!/^gemini-[a-z0-9._-]{1,120}$/.test(id)||!name)continue;
    if(map.has(id))duplicates.add(id);
    map.set(id,{id,name});
  }
  for(const id of duplicates)map.delete(id);
  return [...map.values()];
}
const catalogState=new WeakMap();
export function createGeminiWebCatalog(host=globalThis,{storage=host.localStorage,timeoutMs=50000}={}) {
  if(!catalogState.has(host))catalogState.set(host,{pending:null,revision:0});
  const state=catalogState.get(host);
  return Object.freeze({
    read(){try{return normalizeGeminiWebCatalog({models:JSON.parse(storage?.getItem(CACHE)||'[]')});}catch{return [];}},
    clear(){state.revision++;storage?.removeItem(CACHE);},
    load(){
      if(state.pending)return state.pending;
      const revision=state.revision;
      const pending=(async()=>{
        const response=await awaitNativeDeadline(()=>native(host)('listModels'),{timeoutMs,message:'GEMINI_WEB_MODEL_TIMEOUT: Không đọc được menu model.'});
        const models=normalizeGeminiWebCatalog(response);
        if(!models.length)throw Error('Gemini Web không tìm thấy model khả dụng. Hãy mở trang và đăng nhập trước.');
        if(state.revision!==revision)throw Error('Danh sách Gemini Web đã bị xóa trong lúc tải.');
        storage?.setItem(CACHE,JSON.stringify(models));
        return {models,response};
      })();
      state.pending=pending;
      const release=()=>{if(state.pending===pending)state.pending=null;};pending.then(release,release);
      return pending;
    },
  });
}
function makeId(){return 'gemini-web-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);}
export function createGeminiWebTextProvider({host=globalThis,requestTimeoutMs=810000,listenerTimeoutMs=10000,cleanupTimeoutMs=2000}={}) {
  async function run({prompt,model='auto',thinkingLevel='default',signal,requestId}) {
    if(signal?.aborted)throw new DOMException('Stopped','AbortError');
    const call=native(host);
    let submitted=false,cancelled=false;
    const cancel=()=>{
      if(!submitted||cancelled)return;
      cancelled=true;try{Promise.resolve(call('cancel',{requestId})).catch(()=>{});}catch{}
    };
    signal?.addEventListener('abort',cancel,{once:true});
    try{
      const result=await awaitNativeDeadline(()=>{
        submitted=true;
        return call('generate',{requestId,prompt:String(prompt??''),model:model||'auto',thinkingLevel:thinkingLevel||'default'});
      },{signal,timeoutMs:requestTimeoutMs,message:'GEMINI_WEB_NATIVE_TIMEOUT: Android không trả kết quả.'});
      if(signal?.aborted)throw new DOMException('Stopped','AbortError');
      const text=String(result?.text??'');
      if(!text.trim())throw Error('Gemini Web trả về nội dung trống.');
      return text;
    }catch(error){if(error?.code==='NATIVE_BRIDGE_TIMEOUT')cancel();throw error;}
    finally{signal?.removeEventListener('abort',cancel);}
  }
  async function generate(options){return {response:{text:await run({...options,requestId:makeId()})}};}
  async function* stream(options){
    const requestId=makeId(),outer=options.signal;
    if(outer?.aborted)throw new DOMException('Stopped','AbortError');
    const plugin=getNativePromiseBridge(host)?.Plugins?.[PLUGIN];
    if(!plugin?.addListener){yield {text:await run({...options,requestId}),replaceText:true};return;}
    const controller=new AbortController(),signal=controller.signal;
    let pending=null,wake=null,done=false,error=null,final='',last='';
    const wakeUp=()=>{const callback=wake;wake=null;callback?.();};
    const abort=()=>{controller.abort();wakeUp();};
    outer?.addEventListener('abort',abort,{once:true});
    if(outer?.aborted)abort();
    let listener,job;
    try{
      listener=await acquireNativeListener(plugin,'textProgress',event=>{
        if(!signal.aborted&&event?.requestId===requestId&&event.replace===true){pending=String(event.text??'');wakeUp();}
      },{signal,timeoutMs:listenerTimeoutMs,cleanupTimeoutMs});
      job=run({...options,requestId,signal}).then(text=>{final=text;done=true;wakeUp();},failure=>{error=failure;done=true;wakeUp();});
      while(true){
        if(signal.aborted)throw new DOMException('Stopped','AbortError');
        if(pending!==null){const text=pending;pending=null;if(text!==last){last=text;yield {text,replaceText:true};}continue;}
        if(done)break;
        await new Promise(resolve=>{wake=resolve;});
      }
      if(error)throw error;
      if(final!==last)yield {text:final,replaceText:true};
    }finally{
      outer?.removeEventListener('abort',abort);
      if(!done)abort();
      if(job)await job;
      const removal=releaseNativeListener(listener,{timeoutMs:cleanupTimeoutMs});
      if(!signal.aborted)await removal;
    }
  }
  return Object.freeze({generate,stream});
}
