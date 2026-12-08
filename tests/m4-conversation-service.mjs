import assert from 'node:assert/strict';
import { createConversationService } from '../src/features/chat/conversation-service.js';

const controllers = new Set();
const calls = { prompt: 0, processed: [], sound: [], errors: [], logs: [], globalWrites: [], live: [], clears: [], updates: 0 };
let messageCounter = 0;
const state = {
  card: { name: 'Card' },
  preset: { stream_response: false },
  messages: [],
  variables: { hp: 10 },
  worldInfoRuntime: { old: true },
  worldInfoState: {},
  generatedLorebookEntries: [],
  isArenaMode: false,
  arenaModelId: null,
};

const deps = {
  getState: () => state,
  setError: value => calls.errors.push(value),
  setLoading: value => { state.loading = value; },
  startTurn: () => { calls.started = (calls.started || 0) + 1; },
  addAbortController: value => controllers.add(value),
  removeAbortController: value => controllers.delete(value),
  addMessage: message => state.messages.push(message),
  updateMessage: (id, patch) => {
    calls.updates += 1;
    Object.assign(state.messages.find(item => item.id === id), patch);
  },
  setMessages: messages => { state.messages = messages; },
  setSessionData: patch => Object.assign(state, patch),
  replaceGlobalVariables: value => { calls.globalWrites.push(value); return value; },
  turnPolicy: {
    beginTurn({ content, sequence }) {
      return {
        sequence,
        variables: { hp: 10 },
        rpgState: { level: 1 },
        worldInfoRuntime: state.worldInfoRuntime,
        worldInfoState: state.worldInfoState,
        userMessage: { id: 'user-' + sequence, role: 'user', content },
      };
    },
    buildContext(messages, content, forcedContent) {
      return {
        scanInput: [messages.length, content, forcedContent || ''].join(':'),
        promptHistory: messages.slice(-3),
      };
    },
    createArenaState() {
      return {
        enabled: true,
        modelA: { content: '', status: 'pending', completed: false },
        modelB: { content: '', status: 'pending', completed: false },
        selected: null,
      };
    },
    isAbortLike(error, signal) {
      return signal?.aborted || error?.name === 'AbortError';
    },
    compactModelMessages(messages) {
      return { messages, changed: false };
    },
  },
  nextSequence: messages => messages.filter(message => message.role === 'user').length + 1,
  yieldToBrowser: async () => { calls.yields = (calls.yields || 0) + 1; },
  preprocessInput: value => {
    calls.preprocessSawLoading = state.loading;
    return value.trim();
  },
  async scanWorldInfo() {
    return {
      activeEntries: [{ uid: 'lore-1' }],
      updatedRuntimeState: { scanned: true },
      smartScanLog: { fullPrompt: 'scan', rawResponse: '[]', latency: 1 },
      selectionData: { prompt: 'select', selectedItems: [] },
    };
  },
  logSmartScan: () => { calls.smartScan = (calls.smartScan || 0) + 1; },
  logSelection: () => { calls.selection = (calls.selection || 0) + 1; },
  async buildPrompt() {
    calls.prompt += 1;
    return {
      fullPrompt: 'PROMPT',
      rpgSnapshot: { snapshot: true },
      structuredPrompt: ['PROMPT'],
      updatedVariables: { hp: 11, promptPersisted: true },
      updatedGlobalVariables: { campaign: 'persisted' },
    };
  },
  logPrompt: () => { calls.promptLog = (calls.promptLog || 0) + 1; },
  createPlaceholderMessage(role) {
    messageCounter += 1;
    return { id: 'model-' + messageCounter, role, content: '...' };
  },
  getConnectionSettings: () => ({ source: 'gemini', gemini_model: 'main' }),
  getProxyProfiles: () => [],
  arenaState: {
    describePair() {
      return {
        main: { model: 'main', provider: 'gemini', profileId: null },
        challenger: { model: 'challenger', provider: 'openrouter', profileId: null },
      };
    },
    resolveProxyConfig: () => undefined,
    withContent(arena, slot, content) {
      return { ...arena, [slot]: { ...arena[slot], content } };
    },
    withResult(arena, slot, content, signal) {
      return {
        ...arena,
        [slot]: {
          ...arena[slot],
          content,
          status: signal.aborted ? 'stopped' : content ? 'success' : 'error',
        },
      };
    },
    withError(arena, slot, error) {
      return {
        ...arena,
        [slot]: { ...arena[slot], content: String(error), status: 'error' },
      };
    },
    complete(arena, slot) {
      return { ...arena, [slot]: { ...arena[slot], completed: true } };
    },
  },
  generationGateway: {
    async generateOnce() {
      return { response: { text: 'AI' }, reasoning: 'WHY' };
    },
    async *stream({ source }) {
      const prefix = source === 'openrouter' ? 'B' : 'A';
      yield { text: prefix + '1' };
      yield { text: prefix + '2' };
    },
  },
  liveStream: {
    publish(messageId, slot, content, reasoning) {
      calls.live.push({ messageId, slot, content, reasoning });
    },
    clear(messageId, slot) {
      calls.clears.push({ messageId, slot });
    },
  },
  async processAIResponse(content, id, forced) {
    calls.processed.push({ content, id, forced });
  },
  playSound: kind => calls.sound.push(kind),
  logSystemMessage: (...args) => calls.logs.push(args),
  runtimeSize: () => controllers.size,
};

const conversation = createConversationService(deps);

assert.equal(await conversation.send(' hello '), true);
assert.equal(calls.preprocessSawLoading, true, 'busy state must be set before preprocessing');
assert.equal(calls.yields, 1, 'send must yield once so the busy state can paint');
assert.equal(state.messages.length, 2);
assert.equal(state.messages[0].content, 'hello');
assert.equal(state.messages[1].content, 'AI');
assert.equal(state.messages[1].reasoning_content, 'WHY');
assert.deepEqual(state.messages[1].activeLorebookUids, ['lore-1']);
assert.equal(calls.prompt, 1);
assert.deepEqual(state.variables, { hp: 11, promptPersisted: true });
assert.deepEqual(calls.globalWrites, [{ campaign: 'persisted' }]);
assert.equal(calls.processed.at(-1).forced, false);
assert.equal(controllers.size, 0);
assert.equal(state.loading, false);

let beforeTurnSawLoading = false;
assert.equal(await conversation.send('prepared input', {
  beforeTurn: async ({ signal }) => {
    beforeTurnSawLoading = state.loading;
    assert.equal(signal.aborted, false);
  },
}), true);
assert.equal(beforeTurnSawLoading, true, 'retry preparation must run under the visible busy state');
assert.equal(calls.yields, 2, 'each send must yield before heavy preparation');
assert.equal(state.messages.at(-1).content, 'AI');
assert.equal(state.loading, false);
assert.equal(calls.prompt, 2);

assert.equal(await conversation.send('forced input', { forcedContent: 'FORCED' }), true);
assert.equal(calls.prompt, 2);
assert.equal(calls.processed.at(-1).content, 'FORCED');
assert.equal(calls.processed.at(-1).forced, true);

state.preset.stream_response = true;
const updatesBeforeStream = calls.updates;
const liveBeforeStream = calls.live.length;
assert.equal(await conversation.send('streaming input'), true);
const streamingMessage = state.messages.at(-1);
assert.equal(streamingMessage.content, 'A1A2');
assert.equal(
  calls.updates - updatesBeforeStream,
  1,
  'normal streaming must commit to global messages only once at the end',
);
assert.deepEqual(
  calls.live.slice(liveBeforeStream).map(item => item.content),
  ['A1', 'A1A2'],
);
assert.deepEqual(calls.clears.at(-1), { messageId: streamingMessage.id, slot: 'main' });
assert.equal(calls.processed.at(-1).content, 'A1A2');
state.preset.stream_response = false;

state.isArenaMode = true;
state.arenaModelId = 'challenger';
assert.equal(await conversation.send('arena input'), true);
const arenaMessage = state.messages.at(-1);
assert.equal(arenaMessage.arena.modelA.content, 'A1A2');
assert.equal(arenaMessage.arena.modelB.content, 'B1B2');
assert.equal(arenaMessage.arena.modelA.completed, true);
assert.equal(arenaMessage.arena.modelB.completed, true);
assert.equal(arenaMessage.arena.modelA.status, 'success');
assert.equal(arenaMessage.arena.modelB.status, 'success');
assert.ok(calls.live.some(item => item.messageId === arenaMessage.id && item.slot === 'modelA' && item.content === 'A1A2'));
assert.ok(calls.live.some(item => item.messageId === arenaMessage.id && item.slot === 'modelB' && item.content === 'B1B2'));
assert.ok(calls.clears.some(item => item.messageId === arenaMessage.id && item.slot === 'modelA'));
assert.ok(calls.clears.some(item => item.messageId === arenaMessage.id && item.slot === 'modelB'));
assert.deepEqual(calls.sound, ['ai']);
assert.equal(controllers.size, 0);
assert.equal(state.loading, false);

state.isArenaMode = false;
state.arenaModelId = null;
const originalScan = deps.scanWorldInfo;
deps.scanWorldInfo = async () => { throw new Error('unexpected scan failure'); };
assert.equal(await conversation.send('scan failure fallback'), true);
assert.ok(calls.logs.some(args => String(args[2]).includes('[World Info] Scan failed unexpectedly')));
deps.scanWorldInfo = originalScan;

state.messages = [];
state.preset = { stream_response: true };
state.isArenaMode = false;
state.arenaModelId = null;
state.loading = false;
const originalGateway = deps.generationGateway;
deps.generationGateway = {
  async generateOnce() {
    return { response: { text: 'unused' } };
  },
  async *stream() {
    yield { text: 'FIRST' };
    await new Promise(() => {});
  },
};
const watchdogConversation = createConversationService({
  ...deps,
  streamFirstChunkTimeoutMs: 50,
  streamIdleTimeoutMs: 20,
  streamGapWarningMs: 5,
});
const errorsBeforeWatchdog = calls.errors.length;
const logsBeforeWatchdog = calls.logs.length;
assert.equal(await watchdogConversation.send('watchdog input'), false);
assert.equal(state.messages.at(-1).content, 'FIRST');
assert.equal(state.loading, false, 'stream timeout must unlock the UI');
assert.equal(controllers.size, 0, 'stream timeout must release its abort controller');
assert.ok(
  calls.errors.slice(errorsBeforeWatchdog).some(value =>
    String(value).includes('không nhận dữ liệu mới')),
  'stream timeout must surface a useful error',
);
assert.ok(
  calls.logs.slice(logsBeforeWatchdog).some(args =>
    String(args[2]).includes('[STREAM]') && String(args[2]).includes('timeout')),
  'stream timeout must be diagnosable from exported logs',
);
// Check the real watchdog path without waiting ten minutes. Only the
// AI Studio watchdog timers are accelerated; the other providers keep
// their existing values.
const scheduledTimeouts = [];
const nativeSetTimeout = globalThis.setTimeout;
try {
  globalThis.setTimeout = (callback, delay, ...args) => {
    scheduledTimeouts.push(delay);
    return nativeSetTimeout(callback, (delay === 600000 || delay === 620000) ? 1 : delay, ...args);
  };
  const aiStudioWatchdog = createConversationService({
    ...deps,
    getConnectionSettings: () => ({ source: 'aistudio', aistudio_model: 'gemini-4-neon' }),
  });
  const errorsBeforeAiStudio = calls.errors.length;
  assert.equal(await aiStudioWatchdog.send('AI Studio watchdog input'), false);
  assert.deepEqual(scheduledTimeouts, [620000, 600000]);
  assert.equal(state.messages.at(-1).content, 'FIRST');
  assert.ok(calls.errors.slice(errorsBeforeAiStudio).some(value =>
    String(value).includes('Luồng aistudio:gemini-4-neon không nhận dữ liệu mới trong 600 giây.')));
  assert.equal(state.loading, false);
  assert.equal(controllers.size, 0);

  // A stall before the first event uses the separate 620-second budget.
  scheduledTimeouts.length = 0;
  const firstChunkWatchdog = createConversationService({
    ...deps,
    getConnectionSettings: () => ({ source: 'aistudio', aistudio_model: 'gemini-4-neon' }),
    generationGateway: { async *stream() { await new Promise(() => {}); } },
  });
  const errorsBeforeFirstChunk = calls.errors.length;
  assert.equal(await firstChunkWatchdog.send('AI Studio first chunk watchdog input'), false);
  assert.deepEqual(scheduledTimeouts, [620000]);
  assert.ok(calls.errors.slice(errorsBeforeFirstChunk).some(value =>
    String(value).includes('Luồng aistudio:gemini-4-neon không nhận được dữ liệu đầu tiên trong 620 giây.')));
  assert.equal(state.loading, false);
  assert.equal(controllers.size, 0);

  deps.generationGateway = originalGateway;
  scheduledTimeouts.length = 0;
  assert.equal(await createConversationService(deps).send('Gemini watchdog control'), true);
  assert.deepEqual(scheduledTimeouts, [120000, 30000, 30000]);
} finally {
  globalThis.setTimeout = nativeSetTimeout;
  deps.generationGateway = originalGateway;
}

console.log('M4 conversation service tests: OK');
