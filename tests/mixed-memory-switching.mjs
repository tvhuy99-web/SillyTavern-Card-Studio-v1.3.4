import assert from 'node:assert/strict';
import { captureMemorySettings, planChunkSummary, resolveSummaryRecords, partitionMemoryHistory, buildTurnSummaryPatch, invalidateHistorySummaries, summaryRangesForState } from '../src/features/chat/history-policy.js';
import { processAIResponse } from '../src/features/chat/response-processor.js';
import { useSmartContext } from '../src/features/chat/hooks/use-smart-context.js';
import { buildHistoryContext } from '../src/features/prompts/assembler/history-context-builder.js';
import { createSessionSnapshot, normalizeLoadedSession } from '../src/app/persistence/session-state.js';
import { createSmartContextSettings } from '../src/ui/settings/sections/smart-context-settings.js';

const fact = text => '• 时间：未明确\n• 地点：未明确\n• 发生的事件：'+text;
const block = (id,text,tag='Tóm tắt ngắn') => '<turn id="'+id+'">\n<'+tag+'>\n'+fact(text)+'\n</'+tag+'>\n</turn>';
const cfg = (memory_mode, memory_epoch, size=6) => ({memory_mode,memory_epoch,summarization_chunk_size:size,context_depth:size,turn_history_keep:1,summarization_prompt:'{{recent_summaries}}'});
const messages = [];
let state = {sessionId:'mixed',card:{name:'Character'},preset:{name:'Preset'},messages,longTermSummaries:[],summaryRanges:[],summaryQueue:[],isSummarizing:false};
let settings = cfg('turn','first');
let revision = 1, requests = [], deferred = null, fail = false;
const setSessionData = patch => {state={...state,...patch};};
state.setSessionData=setSessionData;
const store = selector => selector(state);
store.getState=()=>state;
const deps={sessionStore:store,react:{useCallback:fn=>fn},__stsRuntimeState:{getSessionRevision:()=>revision,add(){},remove(){}},getSmartContextSettings:()=>settings,dispatchSystemLog(){},generateSummary:async (history,name,prompt,signal,options)=>{
  requests.push({ids:history.map(m=>m.id),prompt,options});
  if(fail)throw Error('test failure');
  if(deferred)return deferred.promise;
  const count=options.legacyGroup?1:history.filter(m=>m.role==='model').length;
  return Array.from({length:count},(_,i)=>block(options.firstTurn+i,'batch '+requests.length+' turn '+(options.firstTurn+i),options.tag)).join('\n');
}};
const hook=()=>useSmartContext(deps);
const ids=items=>items.map(m=>m.id);
const raw=async(n,summary,forced=false)=>{
  const id='a'+n;
  const marker=captureMemorySettings(settings);
  setSessionData({messages:[...state.messages,{id:'u'+n,role:'user',content:'user '+n},{id,role:'model',content:'...',memoryCapture:marker}]});
  const content='answer '+n+(summary?' <Tóm tắt ngắn>'+summary+'</Tóm tắt ngắn>':'');
  await processAIResponse({messageId:id,content,forced},{
    getState:()=>state,getSessionRevision:()=>revision,getSmartContextSettings:()=>settings,
    processOutput:async value=>{setSessionData({messages:state.messages.map(m=>m.id===id?{...m,content:value}:m)});return true;},
    setSessionData,logSystemMessage(){},logResponse(){},playSound(){},nextSequence:()=>n,
  });
};
for(let i=1;i<=5;i++)await raw(i,'turn '+i);
assert.equal(state.longTermSummaries.length,5);
assert.ok(resolveSummaryRecords(state).every(r=>r.kind==='turn'));
settings=cfg('chunk','second');
assert.equal(planChunkSummary(state,settings).count,0);
assert.equal(partitionMemoryHistory(state,settings).summaries.length,5);
for(let i=6;i<=8;i++)await raw(i);
assert.equal(planChunkSummary(state,settings).count,3);
await hook().triggerSummarization();
assert.equal(requests.length,0);
settings=cfg('turn','third');
assert.equal(state.longTermSummaries.length,5);
assert.ok(!state.messages.find(m=>m.id==='a8').turnSummary);
await raw(9,'turn 9');
settings=cfg('chunk','fourth');
for(let i=10;i<=15;i++)await raw(i);
await hook().triggerSummarization();
assert.deepEqual(requests[0].ids,Array.from({length:6},(_,i)=>['u'+(10+i),'a'+(10+i)]).flat());
assert.ok(requests[0].options.recent.some(item=>item.summary==='turn 5'));
assert.deepEqual(requests[0].options.recent.map(item=>item.id),[1,2,3,4,5,9]);
assert.deepEqual(state.longTermSummaries,['turn 1','turn 2','turn 3','turn 4','turn 5','turn 9',...Array.from({length:6},(_,i)=>fact('batch 1 turn '+(10+i)))]);
assert.ok(resolveSummaryRecords(state).every(r=>r.kind==='turn'));
assert.ok(resolveSummaryRecords(state).slice(6).every(r=>r.source==='batch'));
assert.deepEqual(state.messages.filter(m=>m.turnSummaryIndex>=6).map(m=>m.turnSummary),state.longTermSummaries.slice(6));
assert.deepEqual(ids(partitionMemoryHistory(state,settings).messages),['u6','a6','u7','a7','u8','a8']);
const saved=JSON.parse(JSON.stringify(createSessionSnapshot(state)));
const record=normalizeLoadedSession(saved).record;
assert.deepEqual(record.summaryRanges,state.summaryRanges);
setSessionData({messages:record.chatHistory,longTermSummaries:record.longTermSummaries,summaryRanges:record.summaryRanges});
settings=cfg('chunk','fourth',2);
await hook().handleRegenerateSummary(6);
assert.deepEqual(requests[1].ids,['u10','a10'],'regenerate only the original individual turn, regardless of current chunk size');
assert.deepEqual(requests[1].options.recent.map(item=>item.id),[1,2,3,4,5,9]);
assert.equal(state.longTermSummaries[6],fact('batch 2 turn 10'));
assert.equal(state.longTermSummaries[7],fact('batch 1 turn 11'));
assert.equal(state.messages.find(m=>m.id==='a10').turnSummary,state.longTermSummaries[6]);
settings=cfg('turn','fifth');
await raw(16,'turn 16');
const partition=partitionMemoryHistory(state,settings);
assert.ok(partition.summaries.includes(fact('batch 2 turn 10')));
assert.ok(!partition.summaries.includes('turn 16'));
assert.deepEqual(ids(partition.messages),['u6','a6','u7','a7','u8','a8','u16','a16']);
const prompt=await buildHistoryContext({historyMessages:state.messages,longTermSummaries:state.longTermSummaries,summaryRanges:state.summaryRanges,summaryChunkSize:0,turnHistoryKeep:1,contextMode:'standard',userName:'User',characterName:'AI',card:{},expandMacros:value=>value,deps:{getRegexEngineMode:()=> 'legacy'}});
assert.ok(prompt.longTermSummaryText.includes('batch 2 turn 10'));
assert.ok(!prompt.currentPageLines.includes('AI: answer 7'));
assert.ok(prompt.longTermSummaryText.includes('AI: answer 7'));
assert.ok(prompt.longTermSummaryText.indexOf('turn 5') < prompt.longTermSummaryText.indexOf('AI: answer 7'));
assert.ok(prompt.longTermSummaryText.indexOf('AI: answer 7') < prompt.longTermSummaryText.indexOf('turn 9'));
assert.ok(!prompt.currentPageLines.includes('AI: answer 10'));
const afterEdit=invalidateHistorySummaries(state,10,settings,()=>0,state.messages.slice(0,10));
assert.deepEqual(afterEdit.longTermSummaries,['turn 1','turn 2','turn 3','turn 4','turn 5']);
assert.equal(afterEdit.summaryRanges.length,5);
assert.deepEqual(resolveSummaryRecords({...state,...afterEdit}).map(r=>r.kind),['turn','turn','turn','turn','turn']);
settings=cfg('chunk','sixth',2);
await raw(17);await raw(18);
fail=true;await hook().triggerSummarization();
assert.equal(hook().summaryQueue[0].status,'failed');
const before=state.longTermSummaries.slice();
fail=false;await hook().handleRetryFailedTask();
assert.equal(state.longTermSummaries.length,before.length+2);
assert.deepEqual(requests.at(-1).ids,['u17','a17','u18','a18']);
await raw(19);await raw(20);
let release;
deferred={promise:new Promise(resolve=>{release=resolve;})};
const running=hook().triggerSummarization();
await Promise.resolve();await Promise.resolve();
settings=cfg('turn','seventh');
release('stale');
await running;
assert.equal(state.longTermSummaries.length,before.length+2);
assert.equal(state.isSummarizing,false);
settings=cfg('chunk','eighth',2);
assert.equal(planChunkSummary(state,settings).count,0,'abandoned work is not automatically restored');
deferred=null;
await raw(21);await raw(22);
const next=planChunkSummary(state,settings);
assert.deepEqual(ids(state.messages.slice(next.start,next.end)),['u21','a21','u22','a22']);
const incomplete={...state,messages:[...state.messages,{id:'pending',role:'model',content:'...',memoryCapture:captureMemorySettings(settings)}]};
assert.equal(planChunkSummary(incomplete,settings).count,0);
const legacy={messages:[{id:'g',role:'model',content:'g'},{id:'u',role:'user',content:'u'},{id:'a',role:'model',content:'a'}],longTermSummaries:['old'],summaryChunkSize:1};
assert.equal(resolveSummaryRecords(legacy)[0].endId,'g');
const uncertain={...legacy,summaryChunkSize:null};
assert.equal(resolveSummaryRecords(uncertain)[0].kind,'unknown');
assert.equal(partitionMemoryHistory(uncertain,settings).messages.length,3);
assert.deepEqual(partitionMemoryHistory(uncertain,settings).summaries,['old']);
const oldEdited=invalidateHistorySummaries(uncertain,0,settings,()=>0,[]);
assert.deepEqual(oldEdited.longTermSummaries,['old'],'unverifiable older text is retained, not silently erased');
assert.deepEqual(partitionMemoryHistory({...uncertain,...oldEdited},settings).summaries,[]);
let uiSettings=cfg('chunk','initial'), currentUiState=uiSettings;
const jsx=(type,props)=>({type,props});
const SmartContextSettings=createSmartContextSettings(()=>({
 settingsStorage:{setItem:(_key,value)=>{uiSettings=JSON.parse(value);}},
 smartContextStorageKey:'memory',SearchableSelect:'select',smartContextDefaults:uiSettings,
 react:{useState:()=>[currentUiState,value=>{currentUiState=value;}],useEffect:fn=>fn()},
 useToast:()=>({showToast(){}}),TextArea:'textarea',NumberInput:'number',getSmartContextSettings:()=>uiSettings,
 jsxRuntime:{jsx,jsxs:jsx},
}));
const switchMode=mode=>SmartContextSettings().props.children[1].props.onChange({target:{value:mode}});
switchMode('turn');const epoch=uiSettings.memory_epoch;switchMode('chunk');
assert.notEqual(uiSettings.memory_epoch,epoch);
assert.equal(uiSettings.summarization_chunk_size,6);
const findControl=(node,label)=>{if(!node)return null;if(Array.isArray(node))return node.map(item=>findControl(item,label)).find(Boolean);if(typeof node!=='object')return null;return node.props?.label===label?node:findControl(node.props?.children,label);};
const contextInput=findControl(SmartContextSettings(),'Số lượt tóm tắt tham khảo');
assert.equal(contextInput.props.value,10);
contextInput.props.onChange(5);
assert.equal(uiSettings.summary_context_turns,5);
const zeroInput=findControl(SmartContextSettings(),'Số lượt tóm tắt tham khảo');zeroInput.props.onChange(0);
assert.equal(uiSettings.summary_context_turns,0);
// A generation that started in turn mode still owns its extracted tag even
// if the global mode or tag is changed before its response arrives.
const priorCount=state.longTermSummaries.length;
const inFlightId='in-flight';
const captured=captureMemorySettings(cfg('turn','old-mode'));
setSessionData({messages:[...state.messages,{id:'u-in-flight',role:'user',content:'input'},{id:inFlightId,role:'model',content:'...',memoryCapture:captured}]});
settings={...cfg('chunk','new-mode'),turn_summary_tag:'new-tag'};
await processAIResponse({messageId:inFlightId,content:'answer <Tóm tắt ngắn>original extraction</Tóm tắt ngắn>'},{
  getState:()=>state,getSessionRevision:()=>revision,getSmartContextSettings:()=>settings,
  processOutput:async value=>{setSessionData({messages:state.messages.map(m=>m.id===inFlightId?{...m,content:value}:m)});return true;},
  setSessionData,logSystemMessage(){},logResponse(){},playSound(){},nextSequence:()=>23,
});
assert.equal(state.longTermSummaries.length,priorCount+1);
assert.equal(state.longTermSummaries.at(-1),'original extraction');
assert.equal(state.messages.at(-1).memoryCapture.epoch,'old-mode');
assert.equal(resolveSummaryRecords(state).at(-1).endId,inFlightId);
assert.equal(planChunkSummary(state,settings).count,0);
console.log('Mixed memory: mode epochs, ranges, gap handling, prompt, persistence, retry and regeneration PASS');
