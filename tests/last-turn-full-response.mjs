import assert from 'node:assert/strict';
import { processAIResponse } from '../src/features/chat/response-processor.js';
import { useResponsePipeline } from '../src/features/chat/hooks/use-response-pipeline.js';
import { createRegexProcessing } from '../src/features/chat/regex-processing.js';
import { createMacroProcessing } from '../src/features/prompts/macro-processing.js';
import { buildHistoryContext } from '../src/features/prompts/assembler/history-context-builder.js';
import { renderStructuredPromptSections } from '../src/features/prompts/assembler/base-section-builder.js';
import { compactModelMessages } from '../src/features/chat/turn-policy.js';
import { normalizeLoadedSession } from '../src/app/persistence/session-state.js';

const raw = [
  '<!--state: 18%-->', '~~~time~~~', '<content>Story</content>',
  '<Tóm tắt ngắn>Facts</Tóm tắt ngắn>',
  '[CHOICE: "Continue"]', '<status_block><character>Available</character></status_block>',
  '<details><summary>📋 Status</summary>', '| Character | HP |', '| --- | --- |', '| A | 18% |', '</details>',
  '# Literal heading', 'Literal $& {{prompt}} <user> <%= 2 + 2 %>',
].join('\n');
const {processRegex}=createRegexProcessing({readCardRuntimeEngineMode:()=> 'official-local'});
const {extractRegexScripts,expandBasicMacros}=createMacroProcessing();
const card={name:'Bot',extensions:{regex_scripts:[]}};
const settings={memory_mode:'turn',turn_summary_tag:'Tóm tắt ngắn'};
let state={sessionId:'s',card,preset:{},visualState:{},variables:{},longTermSummaries:[],messages:[
  {id:'u',role:'user',content:'Start'},{id:'a',role:'model',content:raw},
]};
const updateMessage=(id,patch)=>{state={...state,messages:state.messages.map(m=>m.id===id?{...m,...patch}:m)};};
const setSessionData=patch=>{state={...state,...patch};};
const store=select=>select({...state,updateMessage,setVariables(){},setQuickReplies(){}});
store.getState=()=>state;
const pipeline=useResponsePipeline({
  sessionStore:store,react:{useCallback:fn=>fn},__stsRuntimeState:{getSessionRevision:()=>1},
  executeUpdateVariableBlock:async (content,variables)=>({cleanedText:content,updatedVariables:variables}),
  processRegex,extractRegexScripts,
});
await processAIResponse({content:raw,messageId:'a'},{
  getState:()=>state,getSessionRevision:()=>1,getSmartContextSettings:()=>settings,
  processOutput:pipeline.processAIResponse,setSessionData,logSystemMessage(){},logResponse(){},playSound(){},nextSequence:()=>1
});
const saved=state.messages[1];
assert.equal(saved.fullRawContent,raw,'archive the exact provider response before summary extraction');
assert.ok(!saved.originalRawContent.includes('<Tóm tắt ngắn>'),'display/history input remains summary-free');
assert.deepEqual(state.longTermSummaries,['Facts']);
assert.ok(saved.interactiveHtml.includes('18%'),'display extraction still prepares the panel');

const build=(messages=state.messages,overrides={})=>buildHistoryContext({
  historyMessages:messages,longTermSummaries:state.longTermSummaries,summaryRanges:state.summaryRanges,
  summaryChunkSize:0,turnHistoryKeep:2,card,preset:{},userName:'An',characterName:'Bot',
  expandMacros:text=>expandBasicMacros(text,{card,userName:'An',messages,userInput:'next'}),
  deps:{getRegexEngineMode:()=> 'official-local',processRegex,extractRegexScripts},...overrides,
});
const ctx=await build();
assert.equal(ctx.lastTurnText,'An: Start\nBot: '+raw);
assert.equal(ctx.currentPageHistoryText,'An: Start\nBot: Story');
const rendered=await renderStructuredPromptSections({
  baseSections:[{content:'Previous:\n{{last_turn}}\nEnd'}],card,userName:'An',currentUserInput:'next',
  ...ctx,worldInfoBeforeText:'',worldInfoAfterText:'',allWorldInfoText:'',smartStateBlock:'',
  logicStore:'',mythicDatabase:'',rpgHybridTable:'',mythicInstructionBlock:'',visualState:'',
  allDefinitions:'',initialChatVariables:{},initialGlobalVariables:{},externalLorebooks:[],
  expandMacros:text=>expandBasicMacros(text,{card,userName:'An',userInput:'next'}),
  deps:{expandRandomMacros:text=>text},
});
assert.equal(rendered.structuredPrompt[0].content,'Previous:\n'+ctx.lastTurnText+'\nEnd','raw text is not reinterpreted as EJS, macro, or replace pattern');
const compacted=compactModelMessages(state.messages,{keepLatest:false}).messages;
assert.equal(compacted[1].fullRawContent,raw);
const reloaded=normalizeLoadedSession({chatHistory:JSON.parse(JSON.stringify(compacted)),visualState:{}}).record.chatHistory;
assert.equal((await build(reloaded)).lastTurnText,ctx.lastTurnText);
assert.equal((await build(state.messages,{disableInteractiveMode:true})).lastTurnText,ctx.lastTurnText);

const legacy={...saved};delete legacy.fullRawContent;
const old=await build([state.messages[0],legacy]);
assert.ok(old.lastTurnText.includes('<details>')&&old.lastTurnText.includes('<status_block>'));
assert.ok(old.lastTurnText.includes('<Tóm tắt ngắn>\nFacts\n</Tóm tắt ngắn>'),'recover legacy summary when linked');
card.extensions.regex_scripts=[{findRegex:'Story',replaceString:'Changed',placement:[2],promptOnly:true}];
const scripted=await build();
assert.equal(scripted.lastTurnText,ctx.lastTurnText.replace('Story','Changed'),'author prompt regex still applies');
assert.equal(scripted.currentPageHistoryText,'An: Start\nBot: Changed');
assert.equal(saved.fullRawContent,raw,'regex cannot mutate archived provider text');
console.log('Full last turn, display separation, summary extraction, prompt-only regex, persistence and literal substitution PASS');
