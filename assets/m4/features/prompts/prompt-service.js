import { buildHistoryMessageFormatter } from '../../../recovered/features/prompts/assembler/history-context-builder.js';
import { createMacroProcessing } from '../../../recovered/features/prompts/macro-processing.js';
import { createRegexProcessing } from '../../../recovered/features/chat/regex-processing.js';
import { modelContextContent } from '../chat/turn-policy.js';
import { summaryHistoryChunkSize, summaryRangesForState } from '../../../recovered/features/chat/history-policy.js';
import {
  assemblePrompt,
  buildBaseSections,
  createPromptAssembler,
} from './prompt-assembler.js';

const modelContextCache = new WeakMap();

function cachedModelContextContent(message) {
  if (!message || typeof message !== 'object' || message.role !== 'model') return message?.content;
  const content = String(message.content ?? '');
  const cached = modelContextCache.get(message);
  if (cached?.source === content) return cached.value;
  const value = modelContextContent(message);
  modelContextCache.set(message, { source: content, value });
  return value;
}

function prepareHistoryMessages(messages) {
  return messages.map(message => {
    if (message?.role !== 'model') return message;
    const content = cachedModelContextContent(message);
    return content === String(message.content ?? '') ? message : { ...message, content };
  });
}

const historyMacros = createMacroProcessing({});

// Preview normal history using the current session settings and the same
// formatter used to send history. Indexes refer to the original message list.
export function buildConversationHistoryPreview(state, dependencies = {}) {
  const historyMessages = prepareHistoryMessages(state.messages || []);
  const card = state.card || {}, preset = state.preset || {};
  const userName = state.persona?.name || 'User';
  const userPersonaDescription = state.persona?.description || '';
  const characterName = historyMacros.resolveCharacterName(card);
  const userInput = historyMessages.filter(message => message.role === 'user').at(-1)?.content || '';
  const getRegexEngineMode = dependencies.getRegexEngineMode || (() => 'official-local');
  const regex = dependencies.processRegex || createRegexProcessing({ readCardRuntimeEngineMode: getRegexEngineMode }).processRegex;
  const deps = { getRegexEngineMode, processRegex: regex, extractRegexScripts: dependencies.extractRegexScripts || historyMacros.extractRegexScripts };
  const expandMacros = text => historyMacros.expandBasicMacros(text, {
    card, userName, userPersonaDescription, userInput, messages: historyMessages,
    systemPrompt: historyMacros.resolvePromptOverride(card.system_prompt, preset.system_prompt),
    postHistoryInstructions: historyMacros.resolvePromptOverride(card.post_history_instructions, preset.post_history_instructions),
  });
  const { formatStoryMessage } = buildHistoryMessageFormatter({
    historyMessages, userName, characterName, userPersonaDescription, card, preset,
    disableInteractiveMode: state.visualState?.disableInteractiveMode, expandMacros, deps,
  });
  return index => historyMessages[index] ? formatStoryMessage(historyMessages[index]) : '';
}

function nowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

async function yieldToBrowser() {
  await new Promise(resolve => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 0);
  });
}

export async function buildConversationPrompt(input, deps = {}) {
  const state = input.state;
  const generatedEntries = input.generatedEntries ?? state.generatedLorebookEntries ?? [];
  const lorebooks = [
    ...(deps.lorebooks || []),
    { name: 'Session Generated', book: { entries: generatedEntries } },
  ];
  const needsDefaultAssembler = !deps.buildBaseSections || !deps.buildPromptCore;
  const assembler = needsDefaultAssembler
    ? createPromptAssembler(deps.assemblerDeps || deps)
    : null;
  const resolveBaseSections = deps.buildBaseSections
    || (assembler ? assembler.buildBaseSections : buildBaseSections);
  const runPromptCore = deps.buildPromptCore
    || (assembler ? assembler.assemblePrompt : assemblePrompt);

  const started = nowMs();
  const { baseSections } = resolveBaseSections(state.card, state.preset, 0, state.persona);
  const summarySettings = deps.getSummarySettings?.() || { summarization_chunk_size: deps.getSummaryChunkSize?.() || 12 };
  const chunkSize = summaryHistoryChunkSize(summarySettings, state);
  const sourceMessages = input.messages || [...(state.messages || []), input.userMessage].filter(Boolean);
  const messages = prepareHistoryMessages(sourceMessages);

  const preparedAt = nowMs();

  await yieldToBrowser();
  const coreStarted = nowMs();
  const result = await runPromptCore(
    baseSections,
    messages,
    state.authorNote,
    state.card,
    state.longTermSummaries,
    chunkSize,
    state.variables,
    state.lastStateBlock,
    lorebooks,
    state.preset.context_mode || 'standard',
    state.persona?.name || 'User',
    state.worldInfoState,
    input.activeEntries,
    state.worldInfoPlacement,
    state.preset,
    state.visualState?.disableInteractiveMode,
    state.persona?.description || '',
    { turnHistoryKeep: summarySettings.turn_history_keep, summaryRanges: summaryRangesForState(state) },
  );
  const finishedAt = nowMs();
  deps.onTiming?.({
    prepareMs: Math.max(0, preparedAt - started),
    coreMs: Math.max(0, finishedAt - coreStarted),
    totalMs: Math.max(0, finishedAt - started),
    messageCount: messages.length,
    characterCount: messages.reduce((sum, message) => sum + String(message?.content || '').length, 0),
  });
  return result;
}
