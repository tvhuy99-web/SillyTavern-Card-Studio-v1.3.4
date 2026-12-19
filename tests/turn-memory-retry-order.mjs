import assert from 'node:assert/strict';
import { buildTurnSummaryPatch, resolveSummaryRecords } from '../src/features/chat/history-policy.js';
import { useSmartContext } from '../src/features/chat/hooks/use-smart-context.js';
import { buildConversationHistoryPreview } from '../src/features/prompts/prompt-service.js';
import { buildBatchSummaryPrompt } from '../src/features/chat/summary-generation.js';
import { extractStoryContent } from '../src/features/prompts/story-content.js';
import { buildHistoryContext } from '../src/features/prompts/assembler/history-context-builder.js';
import { createSummaryLogPanel } from '../src/diagnostics/ui/summary-log-panel.js';

const fact = text => '• 时间：未明确\n• 地点：未明确\n• 发生的事件：'+text;
const block = (id,text,tag) => '<turn id="'+id+'">\n<'+tag+'>\n'+fact(text)+'\n</'+tag+'>\n</turn>';
let state = {sessionId:'s',card:{name:'AI'},messages:[{id:'a1',role:'model',content:'Opening greeting'}],longTermSummaries:[],summaryRanges:[],summaryQueue:[],isSummarizing:false};
for(let i=2;i<=12;i++){
  state.messages.push({id:'u'+i,role:'user',content:'Input '+i},{id:'a'+i,role:'model',content:'Response '+i,fullRawContent:'Response '+i+' [raw status]'});
  if(i!==4) Object.assign(state,buildTurnSummaryPatch(state,'a'+i,'Summary '+i));
}
state.messages.push({id:'pending',role:'user',content:'Pending'});
let settings = {memory_mode:'turn',memory_epoch:'a',turn_history_keep:5,turn_summary_tag:'Summary',summary_context_turns:10,summarization_prompt:'shared summary template {{chat_history_slice}}'};
const build = () => buildHistoryContext({historyMessages:state.messages,longTermSummaries:state.longTermSummaries,summaryRanges:state.summaryRanges,summaryChunkSize:0,turnHistoryKeep:5,contextMode:'standard',userName:'User',characterName:'AI',card:{},preset:{},expandMacros:t=>t,deps:{getRegexEngineMode:()=> 'legacy'}});
let prompt=await build();
assert.deepEqual(prompt.longTermMemorySections,['AI: Opening greeting','Summary 2','Summary 3','User: Input 4\nAI: Response 4','Summary 5','Summary 6','Summary 7']);
assert.deepEqual(prompt.currentPageLines,Array.from({length:5},(_,i)=>['User: Input '+(i+8),'AI: Response '+(i+8)]).flat().concat('User: Pending'));
assert.ok(prompt.lastTurnText.includes('[raw status]'));
assert.ok(!prompt.currentPageHistoryText.includes('Opening greeting') && !prompt.currentPageHistoryText.includes('Response 4'));

state.setSessionData = patch => {state={...state,...patch};};
const store = selector=>selector(state); store.getState=()=>state;
let requests=[], fail=false, deferred, log=[];
const hook = () => useSmartContext({sessionStore:store,react:{useCallback:fn=>fn},__stsRuntimeState:{getSessionRevision:()=>1},getSmartContextSettings:()=>settings,dispatchSystemLog:(...args)=>log.push(args),generateSummary:async(history,name,template,signal,options)=>{
  requests.push({history,name,template,options});
  assert.equal(template,settings.summarization_prompt);
  if (deferred) return deferred;
  if (fail) return 'invalid response';
  return block(options.firstTurn,'Retried '+options.firstTurn,options.tag);
}});

const jsx=(type,props,key)=>({type,props,key});
const SummaryLogPanel=createSummaryLogPanel(()=>({react:{useState:init=>[init,()=>{}]},jsxRuntime:{jsx,jsxs:jsx},CopyButton:'copy',getSmartContextSettings:()=>settings}));
const nodes=(node,type)=>Array.isArray(node)?node.flatMap(n=>nodes(n,type)):node&&typeof node==='object'?[...(node.type===type?[node]:[]),...nodes(node.props?.children,type)]:[];
const render=()=>SummaryLogPanel({messages:state.messages,stats:{memoryMode:'turn',summaryRanges:state.summaryRanges,getHistoryPreview:()=>buildConversationHistoryPreview(state,{getRegexEngineMode:()=> 'legacy'})},longTermSummaries:state.longTermSummaries,onRegenerate:hook().handleRegenerateSummary});
const row=(number)=>nodes(render(),'details').find(d=>nodes(d,'summary')[0].props.children.startsWith('Lượt '+number+' ·'));
const retry=async number=>{
  const button=nodes(row(number),'button')[0];
  assert.equal(button.props.children,'Thử lại (Regenerate)');
  await button.props.onClick();
};
assert.equal(nodes(row(1),'summary')[0].props.children,'Lượt 1 · Chưa được tóm tắt');
assert.equal(nodes(row(4),'summary')[0].props.children,'Lượt 4 · Chưa được tóm tắt');
assert.ok(nodes(row(4),'summary')[0].props.className.includes('text-red-400'));
const rowText = number => nodes(row(number),'p')[0].props.children;
assert.equal(rowText(1),'Opening greeting');
assert.equal(rowText(4),'Response 4');
const missingTurn = state.messages.find(message => message.id==='a4');
const savedContent = missingTurn.content;
const fullResponse = '<thinking>Private thought</thinking>\n<content>Response 4</content>\n<status_block>State 42%</status_block>\n[CHOICE: Continue]';
missingTurn.fullRawContent = fullResponse;
missingTurn.originalRawContent = fullResponse;
missingTurn.content = '<content>Response 4</content>[CHOICE: Continue]';
assert.equal(rowText(4),'Response 4');
assert.equal((await build()).longTermMemorySections[3], 'User: Input 4\nAI: '+rowText(4));
// Official prompt-only Regex and macros must also affect the diagnostic preview.
const official = {getRegexEngineMode:()=> 'official-local'};
state.card.extensions = {regex_scripts:[{findRegex:'Response 4',replaceString:'{{char}} edited',placement:[2],promptOnly:true}]};
const preview = buildConversationHistoryPreview(state,official);
assert.equal(preview(state.messages.indexOf(missingTurn)),'AI edited');
delete state.card.extensions;
missingTurn.content = '';
missingTurn.originalRawContent = '<content>Legacy original response</content>';
assert.equal(rowText(4),'Legacy original response');
missingTurn.content = savedContent;
delete missingTurn.originalRawContent;
await retry(4);
assert.ok(!nodes(row(4),'summary')[0].props.children.includes('Chưa được tóm tắt'));
assert.equal(rowText(4),fact('Retried 4'));
assert.deepEqual(requests.at(-1).history.map(m=>m.id),['u4','a4']);
assert.equal(requests.at(-1).options.firstTurn,4);
assert.deepEqual(requests.at(-1).options.recent.map(r=>r.id),[2,3]);
assert.equal(state.messages.find(m=>m.id==='a4').turnSummary,fact('Retried 4'));
assert.equal(state.messages.find(m=>m.id==='a4').fullRawContent,fullResponse);
assert.equal(requests.at(-1).history[1].content,fullResponse);
assert.equal(requests.at(-1).options.rawTarget,true);
const retryPrompt = buildBatchSummaryPrompt(requests.at(-1).history,'AI',settings.summarization_prompt,requests.at(-1).options,extractStoryContent);
assert.ok(retryPrompt.includes(JSON.stringify(fullResponse)), 'AI retry request must contain the unfiltered original, including status and choices');
assert.equal(resolveSummaryRecords(state).at(-1).source,'batch');
prompt=await build();
assert.deepEqual(prompt.longTermMemorySections,['AI: Opening greeting','Summary 2','Summary 3',fact('Retried 4'),'Summary 5','Summary 6','Summary 7']);
assert.equal(state.longTermSummaries.length,11);
await retry(1);
assert.ok(!nodes(row(1),'summary')[0].props.children.includes('Chưa được tóm tắt'));
assert.deepEqual(requests.at(-1).history.map(m=>m.id),['a1']);
assert.deepEqual(requests.at(-1).options.recent,[]);
assert.equal((await build()).longTermMemorySections[0],fact('Retried 1'));
// A saved but wrong summary may be regenerated without duplicating its record.
const before=state.longTermSummaries.length;
await retry(3);
assert.deepEqual(requests.at(-1).history.map(m=>m.id),['u3','a3']);
assert.equal(state.longTermSummaries.length,before);
assert.equal(state.messages.find(m=>m.id==='a3').turnSummary,fact('Retried 3'));
assert.equal((await build()).longTermMemorySections[2],fact('Retried 3'));
// Invalid output must leave the prior summary and links intact.
const snapshot=JSON.stringify([state.messages,state.longTermSummaries,state.summaryRanges]);
const savedIndex=state.messages.find(m=>m.id==='a3').turnSummaryIndex;
fail=true;
await assert.rejects(hook().handleRegenerateSummary(savedIndex));
assert.equal(JSON.stringify([state.messages,state.longTermSummaries,state.summaryRanges]),snapshot);
assert.equal(state.isSummarizing,false);
assert.ok(log.some(args=>args[0]==='error'));
fail=false;
// A mode switch invalidates the in-flight retry, even if its result is valid.
let release;
deferred=new Promise(resolve=>{release=resolve;});
const running=hook().handleRegenerateSummary(savedIndex);
await Promise.resolve();
settings={...settings,memory_mode:'chunk',memory_epoch:'b'};
release(block(3,'obsolete','Summary'));
await running;
assert.equal(JSON.stringify([state.messages,state.longTermSummaries,state.summaryRanges]),snapshot);
assert.equal(state.isSummarizing,false);
// Both modes use the same configured template and provider function.
deferred=null; await hook().handleRegenerateSummary(savedIndex);
assert.equal(requests.at(-1).template,'shared summary template {{chat_history_slice}}');
console.log('Turn memory chronological gaps and greeting; retry missing and saved records; shared prompt, UI actions and stale/error safety PASS');
