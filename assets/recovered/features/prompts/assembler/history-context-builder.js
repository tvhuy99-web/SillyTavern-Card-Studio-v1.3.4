import { partitionMemoryHistory } from '../../chat/history-policy.js';
import { extractStoryContent } from '../../../../m4/features/prompts/story-content.js';

const HISTORY_SLICE_MS = 5;
const storyByMessage = new WeakMap();
const nowMs = () => globalThis.performance?.now?.() ?? Date.now();

function historyStory(message, source) {
  // Only reuse the deterministic step after all prompt scripts have run.
  const cached = storyByMessage.get(message);
  if (cached && cached.source === source) return cached.story;
  const story = extractStoryContent(source);
  storyByMessage.set(message, { source, story });
  return story;
}

function yieldMacrotask() {
  return new Promise(resolve => setTimeout(resolve, 0));
}

function findCurrentPageStartIndex(historyMessages, summarizedModelTurns) {
  if (summarizedModelTurns <= 0) {
    return 0;
  }
  let countedTurns = 0;
  for (let index = 0; index < historyMessages.length; index += 1) {
    if (index === 0 || historyMessages[index].role === 'model') {
      countedTurns += 1;
      if (countedTurns === summarizedModelTurns) {
        return index + 1;
      }
    }
  }
  return historyMessages.length;
}

function selectLastTurnSource(message, summaries, summaryRanges) {
  if (message.role !== 'model') return selectMessageSourceContent(message, true);
  if (typeof message.fullRawContent === 'string') return message.fullRawContent;
  const source = selectMessageSourceContent(message, true);
  // Older app versions removed the summary before storing raw content.
  // Recover the saved direct-extraction summary when its link is still valid.
  // Its original position/whitespace cannot be reconstructed.
  const { mode, tag: recordedTag, completed } = message.memoryCapture || {};
  const tag = typeof recordedTag === 'string' ? recordedTag.trim() : '';
  const index = message.turnSummaryIndex;
  if (completed && mode === 'turn' && typeof tag === 'string' && tag && !/[<>\/\r\n]/u.test(tag)
      && typeof message.turnSummary === 'string' && message.turnSummary
      && Number.isSafeInteger(index) && summaries[index] === message.turnSummary
      && summaryRanges?.[index]?.source !== 'batch' && !source.includes('<' + tag + '>')) {
    return source + '\n\n<' + tag + '>\n' + message.turnSummary + '\n</' + tag + '>';
  }
  return source;
}

function selectMessageSourceContent(message, preferOriginalRaw = false) {
  if (preferOriginalRaw && message.originalRawContent) {
    return message.originalRawContent;
  }
  if (message.content && message.content.trim()) {
    return message.content;
  }
  return message.originalRawContent || '';
}

// One formatter for regular prompt history and summary diagnostics. Full raw
// responses are handled separately by selectLastTurnSource.
export function buildHistoryMessageFormatter({
  historyMessages, userName, characterName, userPersonaDescription, card, preset,
  disableInteractiveMode, expandMacros, deps,
}) {
  const useOfficialPromptRegex = deps.getRegexEngineMode() === 'official-local' && !disableInteractiveMode;
  const regexMacros = {
    user: userName,
    char: characterName,
    bot: characterName,
    first_mes: card.first_mes || '',
    persona: userPersonaDescription,
    persona_description: userPersonaDescription,
  };
  const promptRegexCache = new WeakMap();
  const fullTurnRegexCache = new WeakMap();
  // Match indexOf semantics even if a caller repeats the same object.
  const indices = new Map();
  if (useOfficialPromptRegex) {
    for (let index = historyMessages.length - 1; index >= 0; index--) {
      indices.set(historyMessages[index], index);
    }
  }

  const applyPromptRegex = (message, sourceText, preserveInteractiveHtml = false) => {
    if (!useOfficialPromptRegex) {
      return sourceText;
    }
    const messageIndex = indices.get(message);
    const depth = messageIndex >= 0
      ? Math.max(0, historyMessages.length - 1 - messageIndex)
      : undefined;
    const cache = preserveInteractiveHtml ? fullTurnRegexCache : promptRegexCache;
    const cachedResult = cache.get(message);
    if (cachedResult && cachedResult.source === sourceText && cachedResult.depth === depth) {
      return cachedResult.value;
    }
    const placement = message.role === 'user' ? [1] : [2];
    const processed = deps.processRegex(
      sourceText,
      card.extensions?.regex_scripts || [],
      placement,
      {
        engineMode: 'official-local',
        isMarkdown: false,
        isPrompt: true,
        depth,
        ...deps.extractRegexScripts(undefined, preset),
        macros: regexMacros,
        historyMessage: message,
        preserveInteractiveHtml,
      },
    ).displayContent;
    cache.set(message, { source: sourceText, depth, value: processed });
    return processed;
  };

  const formatStoryMessage = message => {
    const source = selectMessageSourceContent(message, useOfficialPromptRegex || Boolean(disableInteractiveMode));
    const regexProcessedContent = applyPromptRegex(message, source);
    const storyContent = historyStory(message, regexProcessedContent);
    const expandedContent = expandMacros(storyContent);
    return expandedContent;
  };
  return { formatStoryMessage, applyPromptRegex };
}

export async function buildHistoryContext({
  historyMessages,
  longTermSummaries,
  summaryChunkSize,
  turnHistoryKeep,
  summaryRanges,
  contextMode,
  userName,
  characterName,
  userPersonaDescription,
  card,
  preset,
  disableInteractiveMode,
  expandMacros,
  deps,
}) {
  const turnMode = summaryChunkSize === 0;
  const turnMemory = Array.isArray(summaryRanges) || turnMode
    ? partitionMemoryHistory({messages:historyMessages, longTermSummaries, summaryRanges}, {memory_mode:turnMode ? 'turn' : 'chunk', turn_history_keep:turnHistoryKeep})
    : null;
  const promptSummaries = turnMemory ? turnMemory.summaries : longTermSummaries;

  const pageStartIndex = findCurrentPageStartIndex(
    historyMessages,
    longTermSummaries.length * summaryChunkSize,
  );
  const currentPageMessages = turnMode
    ? turnMemory.recentMessages
    : turnMemory ? turnMemory.messages : historyMessages.slice(pageStartIndex);

  const { formatStoryMessage, applyPromptRegex } = buildHistoryMessageFormatter({
    historyMessages, userName, characterName, userPersonaDescription, card, preset,
    disableInteractiveMode, expandMacros, deps,
  });

  let sliceStart = nowMs();
  const formatHistoryMessages = async messages => {
    const lines = [];
    for (let messageIndex = 0; messageIndex < messages.length; messageIndex += 1) {
      const message = messages[messageIndex];
      if (contextMode === 'ai_only' && message.role !== 'model' && message.role !== 'system') continue;
      const expandedContent = formatStoryMessage(message);
      if (expandedContent.trim()) {
        const name = message.role === 'user' ? userName : message.role === 'system' ? 'System' : characterName;
        lines.push(`${name}: ${expandedContent}`);
      }
      if (nowMs() - sliceStart >= HISTORY_SLICE_MS && messageIndex + 1 < messages.length) {
        await yieldMacrotask();
        sliceStart = nowMs();
      }
    }
    return lines;
  };
  const longTermMemorySections = [];
  if (turnMode) {
    for (const entry of turnMemory.orderedMemory) {
      if (Object.hasOwn(entry, 'summary')) longTermMemorySections.push(entry.summary);
      else {
        const lines = await formatHistoryMessages(entry.messages);
        if (lines.length) longTermMemorySections.push(lines.join('\n'));
      }
      if (nowMs() - sliceStart >= HISTORY_SLICE_MS) {
        await yieldMacrotask();
        sliceStart = nowMs();
      }
    }
  } else longTermMemorySections.push(...promptSummaries);
  const longTermSummaryText = longTermMemorySections.length
    ? longTermMemorySections.join('\n\n---\n\n')
    : 'Đây là khởi đầu của cuộc trò chuyện.';
  const currentPageLines = await formatHistoryMessages(currentPageMessages);

  if (currentPageLines.length === 0) {
    currentPageLines.push(
      contextMode === 'ai_only'
        ? 'Bắt đầu phần tự thuật mới.'
        : 'Bắt đầu trang hội thoại mới.',
    );
  }
  const currentPageHistoryText = currentPageLines.join('\n');

  const lastTurnLines = [];
  let lastModelIndex = -1;
  for (let index = historyMessages.length - 1; index >= 0; index -= 1) {
    if (historyMessages[index].role === 'model') {
      lastModelIndex = index;
      break;
    }
  }

  if (lastModelIndex !== -1) {
    let turnStartIndex = lastModelIndex;
    for (let index = lastModelIndex - 1; index >= 0; index -= 1) {
      const role = historyMessages[index].role;
      if (role === 'user') {
        turnStartIndex = index;
        if (index > 0 && historyMessages[index - 1].role === 'model') {
          break;
        }
      } else if (role === 'model') {
        break;
      }
    }

    historyMessages.slice(turnStartIndex, lastModelIndex + 1).forEach(message => {
      // The archival raw response is independent of summary extraction and display.
      // Legacy messages fall back to the best source still stored in the session.
      const rawContent = selectLastTurnSource(message, longTermSummaries, summaryRanges);
      const processedContent = applyPromptRegex(message, rawContent, true);
      const expandedContent = message.role === "model" ? processedContent : expandMacros(processedContent);
      if (expandedContent.trim()) {
        const speakerName = message.role === 'user' ? userName : characterName;
        lastTurnLines.push(`${speakerName}: ${expandedContent}`);
      }
    });
  } else {
    lastTurnLines.push('Chưa có lượt nào gần đây.');
  }
  const lastTurnText = lastTurnLines.join('\n');

  return {
    promptSummaries,
    longTermMemorySections,
    longTermSummaryText,
    currentPageLines,
    currentPageHistoryText,
    lastTurnLines,
    lastTurnText,
  };
}
