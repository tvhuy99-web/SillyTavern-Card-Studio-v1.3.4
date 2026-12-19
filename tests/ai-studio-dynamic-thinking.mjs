import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createAiStudioModelCatalog, aiStudioThinkingOptions, normalizeAiStudioThinkingLevels } from '../src/providers/aistudio/model-catalog.js';
import { resolveAiStudioThinking, updateAiStudioThinkingSetting } from '../src/providers/common/provider-registry.js';

const options=[{value:'high',label:'High'},{value:'extra high',label:'Extra High'},{value:'future experimental',label:'Future Experimental'}];
const calls=[];
const cache=new Map();
const storage={getItem:k=>cache.get(k),setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)};
const host={localStorage:storage,Capacitor:{getPlatform:()=> 'android',nativePromise:async (plugin,method,{model})=>{
  assert.equal(plugin,'AIStudioText');assert.equal(method,'listThinkingLevels');calls.push(model);
  return {model,status:model==='no-thinking'?'unavailable':'detected',options:model==='no-thinking'?[]:model==='gemini-x'?options:[{value:'low',label:'Low'}]};
}}};
const catalog=createAiStudioModelCatalog(host);
assert.equal(catalog.readThinking('gemini-x'),null);
assert.deepEqual(await Promise.all([catalog.loadThinking('gemini-x'),catalog.loadThinking('gemini-x')]),[options,options]);
assert.deepEqual(calls,['gemini-x']);
assert.deepEqual(aiStudioThinkingOptions(catalog.readThinking('gemini-x')).map(o=>o.value),['default','high','extra high','future experimental']);
assert.deepEqual(await catalog.loadThinking('gemini-y'),[{value:'low',label:'Low'}]);
assert.deepEqual(await catalog.loadThinking('no-thinking'),[]);
assert.deepEqual(aiStudioThinkingOptions(catalog.readThinking('no-thinking')),[]);
assert.deepEqual(await catalog.loadThinking('gemini-x'),options);
assert.deepEqual(calls,['gemini-x','gemini-y','no-thinking']);
await catalog.loadThinking('gemini-x',{force:true});assert.equal(calls.at(-1),'gemini-x');
assert.deepEqual(normalizeAiStudioThinkingLevels({options:[{value:'EXTRA_HIGH',label:'Extra High'},...options]}),[options[1],options[0],options[2]]);
catalog.clear();assert.equal(catalog.readThinking('gemini-x'),null);

let settings={aistudio_model:'gemini-x',aistudio_thinking:'high',aistudio_tool_model:'gemini-y',aistudio_tool_thinking:'low'};
settings=updateAiStudioThinkingSetting(settings,'aistudio_thinking','extra high');
settings=updateAiStudioThinkingSetting(settings,'aistudio_model','gemini-y');
assert.equal(resolveAiStudioThinking(settings),'default');
settings=updateAiStudioThinkingSetting(settings,'aistudio_thinking','low');
settings=updateAiStudioThinkingSetting(settings,'aistudio_model','gemini-x');
assert.equal(resolveAiStudioThinking(settings),'extra high');
assert.equal(resolveAiStudioThinking(settings,'gemini-y'),'low');
assert.equal(resolveAiStudioThinking(settings,'gemini-z'),'default');
assert.equal(resolveAiStudioThinking(settings,undefined,true),'low');
let inherited={aistudio_model:'gemini-x',aistudio_tool_model:'',aistudio_thinking:'high',aistudio_tool_thinking:'extra high'};
inherited=updateAiStudioThinkingSetting(inherited,'aistudio_model','gemini-y');
assert.equal(resolveAiStudioThinking(inherited,undefined,true),'default');
inherited=updateAiStudioThinkingSetting(inherited,'aistudio_model','gemini-x');
assert.equal(resolveAiStudioThinking(inherited,undefined,true),'extra high');

// Run the same WebView expressions used by native discovery, selection and verification.
const java=fs.readFileSync(new URL('../android-native/AiStudioThinkingPageScripts.java',import.meta.url),'utf8');
const decode=s=>s.replaceAll('\\\\','\\');
const helper=decode(java.match(/THINKING_HELPERS_JS = """([\s\S]*?)""";/)[1]);
function script(name,level=''){
  const parts=java.match(new RegExp('THINKING_'+name+'_JS = """([\\s\\S]*?)""" \\+ THINKING_HELPERS_JS \\+ """([\\s\\S]*?)""";'));
  assert.ok(parts,name);
  return (decode(parts[1])+helper+decode(parts[2])).replace('__STS_LEVEL__',JSON.stringify(level));
}
let opened=false,selected='High',clicks=[];
function node(text,attrs={},visible=()=>true,click=()=>{}){
  return {isConnected:true,tagName:'BUTTON',innerText:text,textContent:text,
    getAttribute:key=>attrs[key]??null,hasAttribute:key=>Object.hasOwn(attrs,key),getClientRects:()=>visible()?[{}]:[],
    querySelector:()=>null,matches:()=>true,click};
}
const trigger=node('Thinking level: High',{'aria-label':'Thinking level','aria-controls':'panel'},()=>true,()=>{opened=true;});
trigger.getAttribute=key=>key==='aria-expanded'?String(opened):key==='aria-controls'?'panel':key==='aria-label'?'Thinking level':null;
const entries=['High','Extra High','Future Experimental','Disabled'].map(text=>node(text,text==='Disabled'?{'aria-disabled':'true'}:{},()=>opened,()=>{
  clicks.push(text);selected=text;trigger.innerText='Thinking level: '+selected;trigger.textContent=trigger.innerText;opened=false;
}));
const unrelated=node('Extra High',{},()=>true,()=>{throw Error('unrelated menu clicked')});
const panel=node('',{},()=>opened);panel.querySelectorAll=()=>entries;
const doc={querySelectorAll:selector=>selector.includes('mat-option')?[unrelated,...entries]:[trigger],
  getElementById:id=>id==='panel'?panel:null};
const context=vm.createContext({document:doc,window:{},JSON});
const evaluate=(name,level)=>JSON.parse(vm.runInContext(script(name,level),context));
assert.equal(evaluate('OPEN').ok,true);
assert.deepEqual(evaluate('OPTIONS').options,options);
assert.equal(evaluate('SELECT','extra high').ok,true);
assert.deepEqual(clicks,['Extra High']);
assert.equal(evaluate('VERIFY','extra high').ok,true);
assert.equal(evaluate('VERIFY','high').ok,false,'High cannot match Extra High');
evaluate('OPEN');assert.equal(evaluate('SELECT','unknown level').reason,'not-supported');
assert.equal(evaluate('SELECT','future experimental').ok,true);
assert.equal(evaluate('VERIFY','future experimental').ok,true);
assert.deepEqual(clicks,['Extra High','Future Experimental']);
console.log('Per-model thinking catalog, cached levels, per-role choices, future labels and exact WebView matching PASS');
