import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildHistoryContext } from '../src/features/prompts/assembler/history-context-builder.js';
import { createMacroProcessing } from '../src/features/prompts/macro-processing.js';
import { createRegexProcessing } from '../src/features/chat/regex-processing.js';

const { expandBasicMacros, extractRegexScripts } = createMacroProcessing();
const { processRegex } = createRegexProcessing();
const script = { findRegex: 'Story', replaceString: 'Recent', placement:[2], maxDepth:0 };
const card = { name:'{{user}}', extensions:{ regex_scripts:[script] } };
const model = {role:'model', content:'Story {{user}} <details><summary>📋</summary>12%</details>'};
const messages = [{role:'user', content:'Hi'},model];
const ctx = {card,messages,userName:'An',now:new Date('2026-01-02T03:04:05Z')};
const expandMacros = s => expandBasicMacros(s,ctx);
const build = (overrides={}) => buildHistoryContext({
  historyMessages:messages, card, userName:ctx.userName, characterName:'Bot', preset:{},
  longTermSummaries:[], summaryRanges:[], summaryChunkSize:12, expandMacros,
  deps:{getRegexEngineMode:()=> 'official-local',processRegex,extractRegexScripts}, ...overrides,
});
assert.equal(expandMacros('普通 📋 | 12% |'), '普通 📋 | 12% |');
assert.equal(expandMacros('{{ ChAr }} <user> {{last_user_message}} {{isotime}} {{future}}'), 'An An Hi 03:04:05 {{future}}');
const initial = await build();
assert.equal(initial.currentPageHistoryText,'An: Hi\nBot: Recent An');
assert.deepEqual(await build(), initial);
messages.push({role:'user', content:'Next'});
assert.equal((await build()).currentPageHistoryText,'An: Hi\nBot: Story An\nAn: Next');
assert.equal(expandMacros('{{lastusermessage}}'),'Next');
messages.pop();
script.replaceString = 'Changed';
ctx.userName = 'Bình';
assert.equal((await build()).currentPageLines.at(-1),'Bot: Changed Bình');
model.originalRawContent = 'Raw {{user}}';
assert.equal((await build()).currentPageLines.at(-1),'Bot: Raw Bình');
model.originalRawContent = 'Edited {{isotime}}';
ctx.now = new Date('2026-01-02T12:34:56Z');
assert.equal((await build()).currentPageLines.at(-1),'Bot: Edited 12:34:56');
assert.equal((await build({contextMode:'ai_only'})).currentPageLines.length,1);
const long = Array.from({length:1000},(_,i)=>({role:'user',content:'x'.repeat(300)+i}));
const full = await build({historyMessages:long});
assert.equal(full.currentPageLines.length,1000);
assert.equal(full.currentPageLines.at(-1),'Bình: '+'x'.repeat(300)+'999');

// A cheap page needs no timer. A busy page should yield on elapsed time.
const savedClock = Object.getOwnPropertyDescriptor(globalThis, 'performance');
const savedTimer = globalThis.setTimeout;
try {
  let elapsed = 0, yields = 0;
  Object.defineProperty(globalThis, 'performance', {configurable:true, value:{now:()=>elapsed}});
  globalThis.setTimeout = callback => { yields++; queueMicrotask(callback); };
  const historyMessages = long.slice(0,10);
  const fast = await build({historyMessages});
  assert.equal(yields,0);
  const busy = await build({historyMessages,expandMacros:text=>{elapsed+=3;return expandMacros(text);}});
  assert.deepEqual(busy,fast);
  assert.equal(yields,4);
} finally {
  globalThis.setTimeout = savedTimer;
  if (savedClock) Object.defineProperty(globalThis,'performance',savedClock);
  else delete globalThis.performance;
}

for (const name of ['AiStudioGenerationController','GeminiWebTextPlugin']) {
  const java = readFileSync(new URL('../android-native/'+name+'.java',import.meta.url),'utf8');
  const limit = Number(java.match(/int (?:PROMPT_)?CHUNK_SIZE = ([\d_]+);/)[1].replaceAll('_',''));
  assert.equal(limit,20000);
  assert.match(java,/Math.min\(offset \+ (?:PROMPT_)?CHUNK_SIZE,/);
  assert.match(java,/Character\.isHighSurrogate\(.*charAt\(end - 1\)\)\) end--;/);
  assert.match(java,/optInt\("length", -1\) != next/);
  for (const input of ['😀','a'.repeat(19999)+'😀中文\n"\\','b'.repeat(300000),'📋'.repeat(250000)]) {
    let received = '', count = 0;
    while (received.length < input.length) {
      let end = Math.min(received.length+limit,input.length);
      if (end<input.length && /[\uD800-\uDBFF]/.test(input[end-1])) end--;
      const chunk = input.slice(received.length,end);
      assert.ok(chunk.length && chunk.isWellFormed());
      received += JSON.parse(JSON.stringify(chunk));
      count++;
    }
    assert.equal(received,input);
    if (input.length===300000) assert.equal(count,15);
  }
}
console.log('History reuse, depth, mutable inputs, ordered macros and both WebView transfer boundaries PASS');
