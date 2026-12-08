import assert from 'node:assert/strict';
import { createSummaryGeneration, DEFAULT_BATCH_SUMMARY_PROMPT, buildBatchSummaryPrompt, parseBatchSummaryResponse } from '../src/features/chat/summary-generation.js';
import { memoryTurnWindows, buildTurnSummaryPatch, appendBatchTurnSummaries, planChunkSummary, resolveSummaryRecords, selectRecentTurnSummaries, normalizeSummaryContextTurns, invalidateHistorySummaries, partitionMemoryHistory, summaryRangesForState } from '../src/features/chat/history-policy.js';
import { useSmartContext } from '../src/features/chat/hooks/use-smart-context.js';
import { createFeatureDefaults } from '../src/features/state/default-feature-settings.js';
import { extractStoryContent } from '../src/features/prompts/story-content.js';

const fact = text => '• 时间：未明确\n• 地点：未明确\n• 发生的事件：'+text;
const block = (id,text,tag='Tóm tắt ngắn') => '<turn id="'+id+'">\n<'+tag+'>\n'+fact(text)+'\n</'+tag+'>\n</turn>';
const history = Array.from({length:30},(_,i)=>[{id:'u'+(i+1),role:'user',content:'user '+(i+1)},{id:'a'+(i+1),role:'model',content:'<content>answer '+(i+1)+'</content>'}]).flat();
const cfg={memory_mode:'chunk',summarization_chunk_size:5,context_depth:5};
const initial={messages:history,longTermSummaries:[],summaryRanges:[],summaryQueue:[],sessionId:'s',card:{name:'Nora'},isSummarizing:false};
let state=initial;
for (const id of [1,2,3,4,5,7,8,9,11,12,13,14]) state={...state,...buildTurnSummaryPatch(state,'a'+id,fact('turn '+id))};
// A verified old aggregate is retained, but does not count as one turn of context.
const legacyStart=history.findIndex(m=>m.id==='u15'),legacyEnd=history.findIndex(m=>m.id==='a16');
state={...state,longTermSummaries:[...state.longTermSummaries,'legacy aggregate'],summaryRanges:[...state.summaryRanges,{kind:'chunk',startId:'u15',endId:'a16',messageIds:history.slice(legacyStart,legacyEnd+1).map(m=>m.id)}]};
state={...state,...buildTurnSummaryPatch(state,'a25',fact('future secret'))};
const before=history.findIndex(m=>m.id==='u17');
assert.equal(normalizeSummaryContextTurns(undefined),10);
assert.equal(normalizeSummaryContextTurns(0),0);
assert.equal(normalizeSummaryContextTurns(-10),0);
assert.equal(normalizeSummaryContextTurns(101),100);
assert.equal(createFeatureDefaults().smartContextDefaults.summary_context_turns,10);
assert.equal(createFeatureDefaults().smartContextDefaults.summarization_prompt,DEFAULT_BATCH_SUMMARY_PROMPT);
assert.deepEqual(selectRecentTurnSummaries(state,before,5).map(x=>x.id),[9,11,12,13,14]);
assert.deepEqual(selectRecentTurnSummaries(state,before,10).map(x=>x.id),[3,4,5,7,8,9,11,12,13,14]);
assert.deepEqual(selectRecentTurnSummaries(state,before,0),[]);
assert.ok(!selectRecentTurnSummaries(state,before,100).some(x=>x.summary.includes('legacy aggregate')||x.summary.includes('future secret')));
const target=history.slice(before,before+10);
const options={firstTurn:17,tag:'Tóm tắt ngắn',recent:selectRecentTurnSummaries(state,before,5)};
const prompt=buildBatchSummaryPrompt(target,'Nora','',options,extractStoryContent);
assert.match(prompt,/100至200字/);
assert.match(prompt,/不得使用后续轮次/);
assert.match(prompt,/17, 18, 19, 20, 21/);
assert.ok(prompt.includes('answer 17') && prompt.includes('user 17'));
assert.ok(!prompt.includes('<content>') && !prompt.includes('future secret') && !prompt.includes('legacy aggregate'));
const custom=buildBatchSummaryPrompt(target,'Nora','Custom {{recent_summaries}}', {...options,recent:[{id:14,summary:'literal {{chat_history_slice}} $&'}]},extractStoryContent);
assert.ok(custom.startsWith('Custom '));
assert.ok(custom.includes('literal {{chat_history_slice}} $&'));
assert.ok(custom.includes('answer 17'));
assert.ok(custom.includes('最终输出协议'));
const explicit='a+b';
assert.deepEqual(parseBatchSummaryResponse(block(17,'valid',explicit),[17],explicit),[fact('valid')]);
const valid=Array.from({length:5},(_,i)=>block(17+i,'event '+(17+i))).join('\n');
assert.equal(parseBatchSummaryResponse(valid,[17,18,19,20,21]).length,5);
for (const invalid of [
  block(17,'only one'),
  block(18,'wrong first')+block(17,'out of order'),
  block(17,'one')+block(17,'duplicate')+block(19,'three')+block(20,'four')+block(21,'five'),
  valid+block(22,'extra'),
  'Here is your summary\n'+valid,
  valid.replace('• 地点：未明确\n',''),
  valid.replace('</Tóm tắt ngắn>',''),
  valid.replace('event 17','...'),
  valid.replace('event 17','<turn id="99">wrong</turn>'),
]) assert.throws(()=>parseBatchSummaryResponse(invalid,[17,18,19,20,21]));
assert.throws(()=>parseBatchSummaryResponse('',[17]));
let calls=[];
for (const source of ['aistudio','proxy','gemini']) {
 const {generateSummary}=createSummaryGeneration({
    getConnectionSettings:()=>({source}),getProxyForTools:()=>source==='proxy',extractStoryContent,
    __stsAiStudioToolText:async p=>{calls.push([source,p]);return valid},
    generateProxyToolText:async p=>{calls.push([source,p]);return valid},
    generateGeminiToolText:async (_model,p)=>{calls.push([source,p]);return {text:valid}}
 });
 assert.equal(await generateSummary(target,'Nora','',undefined,options),valid);
}
assert.equal(calls.length,3);
assert.ok(calls.every(([,p])=>p===prompt));

// Exercise a genuine old session without capture markers over multiple new batches.
let live={...initial,messages:history.slice(0,20),longTermSummaries:[],summaryRanges:null};
const settings={...cfg,summarization_chunk_size:2,summary_context_turns:5};
let settingsNow=settings;
let invocation=0, bad=false, lastOptions;
const store=selector=>selector(live);store.getState=()=>live;
live.setSessionData=patch=>{live={...live,...patch};};
const hook=()=>useSmartContext({sessionStore:store,react:{useCallback:f=>f},__stsRuntimeState:{getSessionRevision:()=>1},getSmartContextSettings:()=>settingsNow,dispatchSystemLog(){},generateSummary:async(h,n,t,s,o)=>{
  invocation++;lastOptions=o;
  const count=o.legacyGroup?1:memoryTurnWindows(h).length;
  if(bad)return block(o.firstTurn,'partial');
  return Array.from({length:count},(_,i)=>block(o.firstTurn+i,'call '+invocation+' turn '+(o.firstTurn+i),o.tag)).join('\n');
}});
await hook().triggerSummarization();
assert.equal(live.longTermSummaries.length,2);
assert.equal(planChunkSummary(live,settings).firstTurn,3);
await hook().triggerSummarization();
assert.equal(live.longTermSummaries.length,4);
assert.equal(planChunkSummary(live,settings).firstTurn,5);
assert.deepEqual(lastOptions.recent.map(x=>x.id),[1,2]);
const beforeFailure=JSON.stringify([live.longTermSummaries,live.summaryRanges,live.messages]);
bad=true;await hook().triggerSummarization();
assert.equal(live.summaryQueue[0].status,'failed');
assert.equal(JSON.stringify([live.longTermSummaries,live.summaryRanges,live.messages]),beforeFailure,'partial response cannot commit a subset');
bad=false;await hook().handleRetryFailedTask();
assert.equal(live.longTermSummaries.length,6);
assert.equal(invocation,4,'one provider call per batch including retry');
assert.deepEqual(lastOptions.recent.map(x=>x.id),[1,2,3,4]);
assert.ok(resolveSummaryRecords(live).every(r=>r.kind==='turn'&&r.source==='batch'));
assert.deepEqual(partitionMemoryHistory(live,settings).messages.map(m=>m.id),history.slice(12,20).map(m=>m.id));
const rewind=invalidateHistorySummaries(live,6,settings,()=>0,live.messages.slice(0,6));
assert.equal(rewind.longTermSummaries.length,3);
assert.ok(rewind.summaryRanges.every(r=>r.source==='batch'));
assert.equal(rewind.messages.at(-1).turnSummaryIndex,2);
const loaded=JSON.parse(JSON.stringify({...live,setSessionData:undefined}));
assert.deepEqual(summaryRangesForState(loaded),live.summaryRanges);
const original=live.longTermSummaries.slice();
await hook().handleRegenerateSummary(2);
assert.deepEqual(lastOptions.recent.map(x=>x.id),[1,2]);
assert.equal(lastOptions.firstTurn,3);
assert.equal(live.longTermSummaries.length,original.length);
assert.equal(live.longTermSummaries[1],original[1]);
assert.equal(live.longTermSummaries[3],original[3]);
assert.equal(live.messages.find(m=>m.id==='a3').turnSummary,live.longTermSummaries[2]);

// Explicit regeneration of an old aggregate keeps its original single record.
live={...initial,messages:history.slice(0,8),longTermSummaries:['old'],summaryChunkSize:2,summaryRanges:null,setSessionData:patch=>{live={...live,...patch};}};
await hook().handleRegenerateSummary(0);
assert.equal(lastOptions.legacyGroup,true);
assert.equal(live.longTermSummaries.length,1);
assert.equal(resolveSummaryRecords(live)[0].kind,'chunk');
assert.equal(resolveSummaryRecords(live)[0].endId,'a2');
assert.equal(planChunkSummary(live,settings).firstTurn,3);
const plan=planChunkSummary(live,settings);
assert.throws(()=>appendBatchTurnSummaries(live,plan,['partial']));
assert.equal(live.longTermSummaries.length,1);
console.log('Unified batch turns: protocol, atomic failure, rolling context, legacy compatibility, provider routes and regeneration PASS');
