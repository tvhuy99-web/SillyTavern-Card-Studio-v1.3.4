import { getNativePromiseBridge, awaitNativeDeadline, acquireNativeListener, releaseNativeListener } from '../../../recovered/platform/android/native-bridge.js';

const PLUGIN='GeminiWebText';
const CACHE='sts_gemini_web_model_list_v2';
export const GEMINI_WEB_MODES=Object.freeze([{value:'chat',label:'Trò chuyện (Gemini Web)'},{value:'task',label:'Công việc / Nhiệm vụ (Gemini Web)'}]);
export const normalizeGeminiWebMode=mode=>mode==='task'?'task':'chat';
const modeLabel=mode=>mode==='task'?'Công việc':'Trò chuyện';
export function getGeminiWebDiagnostics(host=globalThis,requestId=''){
  return awaitNativeDeadline(()=>native(host)('getDiagnostics',{requestId}),{timeoutMs:5000});
}
export function clearGeminiWebDiagnostics(host=globalThis){
  return awaitNativeDeadline(()=>native(host)('clearDiagnostics'),{timeoutMs:5000});
}
export function formatGeminiWebDiagnostics(result){
  const rows=Array.isArray(result?.entries)?result.entries:[];
  return rows.map(row=>JSON.stringify(row)).join('\n');
}
async function reportGeminiWebDiagnostics(host,requestId){
  if(!host.window?.dispatchEvent||typeof host.CustomEvent!=='function')return;
  try{
    const result=await getGeminiWebDiagnostics(host,requestId);
    for(const row of result?.entries||[]){
      const message='[Gemini Web]['+row.stage+']['+row.requestId+'] '+JSON.stringify(row);
      host.window.dispatchEvent(new host.CustomEvent('sillytavern:system-log',{detail:{source:'gemini-web',level:row.stage==='FAILED'?'error':'state',message}}));
    }
  }catch{}
}
export const DEFAULT_GEMINI_WEB_MODEL=Object.freeze({id:'auto',name:'Theo mô hình hiện tại của trang Gemini'});
export const DEFAULT_GEMINI_WEB_THINKING=Object.freeze({value:'default',label:'Theo trang Gemini'});
export const GEMINI_WEB_THINKING_LEVELS=Object.freeze([
  DEFAULT_GEMINI_WEB_THINKING,{value:'low',label:'Thấp'},{value:'medium',label:'Trung bình'},
  {value:'high',label:'Cao'},{value:'standard',label:'Tiêu chuẩn'},{value:'extended',label:'Mở rộng'}
]);
const THINKING_LABEL_MAP=Object.freeze({low:'Thấp',medium:'Trung bình',high:'Cao',standard:'Tiêu chuẩn',extended:'Mở rộng'});
export function normalizeGeminiWebThinkingLevels(payload){
  let levels=payload?.thinkingLevels??payload;
  if(typeof levels==='string')try{levels=JSON.parse(levels);}catch{levels=[];}
  if(!Array.isArray(levels))return [];
  const map=new Map();
  for(const item of levels){
    const value=String(item?.id??item?.value??'').trim().toLowerCase();
    if(!Object.hasOwn(THINKING_LABEL_MAP,value))continue;
    const label=String(item?.name??item?.label??THINKING_LABEL_MAP[value]).trim().slice(0,80)||THINKING_LABEL_MAP[value];
    if(!map.has(value))map.set(value,{value,label});
  }
  return [...map.values()];
}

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
export function createGeminiWebCatalog(host=globalThis,{storage=host.localStorage,timeoutMs=130000}={}) {
  if(!catalogState.has(host))catalogState.set(host,{pending:null,revision:0});
  const state=catalogState.get(host);
  return Object.freeze({
    read(mode='chat'){try{return normalizeGeminiWebCatalog({models:JSON.parse(storage?.getItem(CACHE+'_'+normalizeGeminiWebMode(mode))||'[]')});}catch{return [];}},
    readThinking(mode='chat'){try{const raw=storage?.getItem(CACHE+'_thinking_'+normalizeGeminiWebMode(mode));if(raw==null)return null;return normalizeGeminiWebThinkingLevels(JSON.parse(raw));}catch{return null;}},
    clear(mode){state.revision++;for(const key of mode?[normalizeGeminiWebMode(mode)]:['chat','task']){storage?.removeItem(CACHE+'_'+key);storage?.removeItem(CACHE+'_thinking_'+key);}},
    load(mode='chat'){
      mode=normalizeGeminiWebMode(mode);
      if(state.pending){
        if(state.pending.mode===mode)return state.pending.promise;
        return Promise.reject(Error('Đang tải danh sách của chế độ web khác.'));
      }
      const revision=state.revision,requestId=makeId();
      const pending=(async()=>{
        try{
          const response=await awaitNativeDeadline(()=>native(host)('listModels',{webMode:mode,requestId}),{timeoutMs,message:'GEMINI_WEB_MODEL_TIMEOUT: Không đọc được menu model.'});
          if(response?.webMode!==mode||(mode==='chat'&&response?.temporary!==true))throw Error('Gemini Web chưa xác nhận chế độ '+modeLabel(mode)+(mode==='chat'?' và cuộc trò chuyện tạm thời':'')+'. Cần APK mới.');
          const models=normalizeGeminiWebCatalog(response);
          if(!models.length)throw Error('Gemini Web không tìm thấy model khả dụng ở chế độ '+modeLabel(mode)+'. Xem nhật ký.');
          if(state.revision!==revision)throw Error('Danh sách Gemini Web đã bị xóa trong lúc tải.');
          storage?.setItem(CACHE+'_'+mode,JSON.stringify(models));
          const hasThinkingField=Array.isArray(response?.thinkingLevels)||typeof response?.thinkingLevels==='string';
          const thinkingLevels=hasThinkingField?normalizeGeminiWebThinkingLevels(response):null;
          if(thinkingLevels!==null)storage?.setItem(CACHE+'_thinking_'+mode,JSON.stringify(thinkingLevels));
          return {models,thinkingLevels,response,mode};
        }finally{await reportGeminiWebDiagnostics(host,requestId);}
      })();
      const entry={mode,promise:pending};state.pending=entry;
      const release=()=>{if(state.pending===entry)state.pending=null;};pending.then(release,release);
      return pending;
    },
  });
}
function makeId(){return 'gemini-web-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);}
export function createGeminiWebTextProvider({host=globalThis,requestTimeoutMs=810000,listenerTimeoutMs=10000,cleanupTimeoutMs=2000}={}) {
  async function run({prompt,model='auto',thinkingLevel='default',webMode='chat',signal,requestId}) {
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
        return call('generate',{requestId,prompt:String(prompt??''),model:model||'auto',thinkingLevel:thinkingLevel||'default',webMode:normalizeGeminiWebMode(webMode)});
      },{signal,timeoutMs:requestTimeoutMs,message:'GEMINI_WEB_NATIVE_TIMEOUT: Android không trả kết quả.'});
      if(signal?.aborted)throw new DOMException('Stopped','AbortError');
      const text=String(result?.text??'');
      if(!text.trim())throw Error('Gemini Web trả về nội dung trống.');
      const reasoning=typeof result?.reasoning==='string'&&result.reasoning.trim()?result.reasoning:'';
      return {text,reasoning};
    }catch(error){if(error?.code==='NATIVE_BRIDGE_TIMEOUT')cancel();throw error;}
    finally{signal?.removeEventListener('abort',cancel);await reportGeminiWebDiagnostics(host,requestId);}
  }
  async function generate(options){
    const result=await run({...options,requestId:makeId()});
    return result.reasoning?{response:{text:result.text},reasoning:result.reasoning}:{response:{text:result.text}};
  }
  async function* stream(options){
    const requestId=makeId(),outer=options.signal;
    if(outer?.aborted)throw new DOMException('Stopped','AbortError');
    const plugin=getNativePromiseBridge(host)?.Plugins?.[PLUGIN];
    if(!plugin?.addListener){
      const result=await run({...options,requestId});
      yield result.reasoning?{text:result.text,replaceText:true,reasoning:result.reasoning,replaceReasoning:true}:{text:result.text,replaceText:true};
      return;
    }
    const controller=new AbortController(),signal=controller.signal;
    let pending=null,pendingReasoning=null,wake=null,done=false,error=null,final='',finalReasoning='',last='',lastReasoning='';
    const wakeUp=()=>{const callback=wake;wake=null;callback?.();};
    const abort=()=>{controller.abort();wakeUp();};
    outer?.addEventListener('abort',abort,{once:true});
    if(outer?.aborted)abort();
    let listener,job;
    try{
      listener=await acquireNativeListener(plugin,'textProgress',event=>{
        if(!signal.aborted&&event?.requestId===requestId&&event.replace===true){
          pending=String(event.text??'');
          pendingReasoning=typeof event.reasoning==='string'?event.reasoning:null;
          wakeUp();
        }
      },{signal,timeoutMs:listenerTimeoutMs,cleanupTimeoutMs});
      job=run({...options,requestId,signal}).then(res=>{final=res.text;finalReasoning=res.reasoning;done=true;wakeUp();},failure=>{error=failure;done=true;wakeUp();});
      while(true){
        if(signal.aborted)throw new DOMException('Stopped','AbortError');
        if(pending!==null){
          const text=pending,thought=pendingReasoning;
          pending=null;pendingReasoning=null;
          if((text||thought)&&(text!==last||(thought!==null&&thought!==lastReasoning))){
            last=text;
            if(thought!==null)lastReasoning=thought;
            yield thought!==null?{text,replaceText:true,reasoning:thought,replaceReasoning:true}:{text,replaceText:true};
          }
          continue;
        }
        if(done)break;
        await new Promise(resolve=>{wake=resolve;});
      }
      if(error)throw error;
      if(final!==last||(finalReasoning&&finalReasoning!==lastReasoning)){
        yield finalReasoning?{text:final,replaceText:true,reasoning:finalReasoning,replaceReasoning:true}:{text:final,replaceText:true};
      }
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
