const clone = value => typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value));
export const summaryChunkSize = (settings = {}, state) => {
  const stored = state?.summaryChunkSize;
  if (state?.longTermSummaries?.length && Number.isSafeInteger(stored) && stored >= 1 && stored <= 100) return stored;
  return Math.max(1, Math.min(100, Math.floor(Number(settings.summarization_chunk_size) || 10)));
};

export const isTurnMemory = settings => settings?.memory_mode === 'turn';

export function configuredSummaryChunkSize(settings = {}) {
  return Math.max(1, Math.min(100, Math.floor(Number(settings.summarization_chunk_size) || 10)));
}

export function captureMemorySettings(settings = {}) {
  return { mode: settings.memory_mode === 'turn' ? 'turn' : 'chunk', epoch: String(settings.memory_epoch || ''), tag: settings.turn_summary_tag ?? 'Tóm tắt ngắn', completed: false };
}

export function memoryTurnWindows(messages = []) {
  const turns = [];
  let start = 0;
  for (let end = 0; end < messages.length; end++) {
    if (messages[end]?.role !== 'model') continue;
    turns.push({ start, end });
    start = end + 1;
  }
  return turns;
}

export function makeSummaryRange(messages, kind, start, end) {
  const startId = messages[start]?.id, endId = messages[end]?.id;
  const messageIds = messages.slice(start, end+1).map(message=>message.id);
  return startId != null && endId != null && messages[end]?.role === 'model' && messageIds.every(id=>id!=null) && new Set(messageIds).size===messageIds.length
    ? { kind, startId, endId, messageIds } : { kind: 'unknown' };
}

export function resolveSummaryRecords(state = {}) {
  const messages = state.messages || [], summaries = state.longTermSummaries || [];
  const turns = memoryTurnWindows(messages);
  const idPositions = new Map();
  for (let messageIndex = 0; messageIndex < messages.length; messageIndex++) {
    const id = messages[messageIndex]?.id;
    if (id != null) idPositions.set(id, idPositions.has(id) ? -1 : messageIndex);
  }
  const windowStarts = new Set(turns.map(turn => turn.start));
  const windowEnds = new Set(turns.map(turn => turn.end));
  const turnAtEnd = new Map(turns.map(turn => [turn.end, turn]));
  const links = new Map();
  for (const turn of turns) {
    const message = messages[turn.end], summaryIndex = message.turnSummaryIndex;
    if (Number.isSafeInteger(summaryIndex) && summaryIndex >= 0 && summaryIndex < summaries.length && typeof message.turnSummary === 'string'
        && message.turnSummary && summaries[summaryIndex] === message.turnSummary) {
      links.set(summaryIndex, links.has(summaryIndex) ? null : turn);
    }
  }
  const explicit = Array.isArray(state.summaryRanges);
  const oldSize = state.summaryChunkSize;
  const legacySizeKnown = Number.isSafeInteger(oldSize) && oldSize >= 1 && oldSize <= 100;
  const firstLink = links.size ? Math.min(...links.keys()) : summaries.length;
  const records = summaries.map((summary, index) => {
    let range = explicit ? state.summaryRanges[index] : null;
    if (!range && links.has(index)) {
      const turn = links.get(index);
      if (turn) range = makeSummaryRange(messages, 'turn', turn.start, turn.end);
    }
    // Infer only the old contiguous chunk prefix. Mixed legacy records after
    // a turn link have no reliable original range and must not hide history.
    if (!range && !explicit && !links.has(index) && legacySizeKnown && index < firstLink) {
      const first = turns[index * oldSize], last = turns[(index + 1) * oldSize - 1];
      const overlapsTurn = first && last && [...links.values()].some(turn => turn && turn.end >= first.start && turn.end <= last.end);
      if (first && last && !overlapsTurn) range = makeSummaryRange(messages, 'chunk', first.start, last.end);
    }
    if (!range || !['turn', 'chunk'].includes(range.kind)) {
      return { index, summary, kind: 'unknown', ...(range?.invalidated ? { invalidated: true } : {}) };
    }
    const start = idPositions.get(range.startId), end = idPositions.get(range.endId);
    if (start == null || end == null || start < 0 || end < start || !windowStarts.has(start) || !windowEnds.has(end)
        || (Array.isArray(range.messageIds) && (range.messageIds.length!==end-start+1 || range.messageIds.some((id,offset)=>messages[start+offset]?.id!==id)))
        || (range.kind === 'turn' && (turnAtEnd.get(end)?.start !== start || links.get(index)?.end !== end))) {
      return { index, summary, kind: 'unknown', ...(explicit ? {invalidated:true} : {}) };
    }
    return { index, summary, kind: range.kind, start, end, ...makeSummaryRange(messages,range.kind,start,end), ...(range.kind === 'turn' && range.source === 'batch' ? {source:'batch'} : {}) };
  });
  // Corrupt, duplicated or overlapping ranges cannot prove coverage.
  const known = records.filter(record => record.kind !== 'unknown').sort((left,right) => left.start-right.start || left.end-right.end);
  const ambiguous = new Set();
  let furthest = null;
  for (const record of known) {
    if (furthest && record.start <= furthest.end) { ambiguous.add(furthest.index); ambiguous.add(record.index); }
    if (!furthest || record.end > furthest.end) furthest = record;
  }
  return records.map(record => ambiguous.has(record.index) ? { index: record.index, summary: record.summary, kind: 'unknown', ...(explicit ? {invalidated:true} : {}) } : record);
}

export function summaryRangesForState(state) {
  return resolveSummaryRecords(state).map(record => record.kind === 'unknown'
    ? { kind: 'unknown', ...(record.invalidated ? { invalidated: true } : {}) }
    : { kind: record.kind, startId: record.startId, endId: record.endId, messageIds:record.messageIds, ...(record.source === 'batch' ? {source:'batch'} : {}) });
}

export function partitionMemoryHistory(state, settings = {}) {
  const messages = state.messages || [], turns = memoryTurnWindows(messages);
  const records = resolveSummaryRecords(state);
  const keep = normalizeTurnHistoryKeep(settings.turn_history_keep);
  const firstRecent = settings.memory_mode === 'turn' ? (turns[Math.max(0, turns.length - keep)]?.start ?? 0) : messages.length;
  const archivedIndices = new Set();
  const covered = new Set();
  const active = [];
  for (const record of records) {
    if (record.kind === 'unknown') {
      // Retain uncertain legacy text, but never use it to discard raw turns.
      if (!record.invalidated) { active.push(record); archivedIndices.add(record.index); }
      continue;
    }
    if (record.end >= firstRecent) continue;
    archivedIndices.add(record.index);
    active.push(record);
    for (let messageIndex = record.start; messageIndex <= record.end; messageIndex++) covered.add(messageIndex);
  }
  active.sort((left,right) => (left.start ?? -1) - (right.start ?? -1) || left.index-right.index);
  // Preserve the old partition for callers that need to know which messages
  // have verified summary coverage. For turn-mode prompts, keep a separate
  // chronological memory stream and a strictly recent conversation window.
  const orderedMemory = [];
  if (settings.memory_mode === 'turn') {
    const byStart = new Map(active.filter(record => record.kind !== 'unknown').map(record => [record.start, record]));
    for (const record of active) if (record.kind === 'unknown') orderedMemory.push({summary:record.summary});
    for (const turn of turns) {
      if (turn.start >= firstRecent) break;
      const record = byStart.get(turn.start);
      if (record) {
        // System instructions survive summary coverage.
        const systemMessages = messages.slice(record.start, record.end+1).filter(message => message.role === 'system');
        if (systemMessages.length) orderedMemory.push({messages:systemMessages});
        orderedMemory.push({summary:record.summary});
      } else if (!covered.has(turn.end)) {
        orderedMemory.push({messages:messages.slice(turn.start,turn.end+1)});
      }
    }
  }
  return { messages: messages.filter((message,messageIndex) => message.role === 'system' || !covered.has(messageIndex)),
    summaries: active.map(record => record.summary), archivedIndices, orderedMemory,
    recentMessages: settings.memory_mode === 'turn' ? messages.slice(firstRecent) : null };
}

export function planChunkSummary(state, settings = {}) {
  const messages = state.messages || [], turns = memoryTurnWindows(messages), records = resolveSummaryRecords(state);
  const capture = captureMemorySettings(settings), size = configuredSummaryChunkSize(settings);
  if (capture.mode !== 'chunk') return { count: 0, range: null };
  const covered = new Set();
  for (const record of records) if (record.kind !== 'unknown') for (let messageIndex=record.start; messageIndex<=record.end; messageIndex++) covered.add(messageIndex);
  const allowLegacy = !capture.epoch && !records.some(record => record.kind !== 'chunk' && !(record.kind === 'turn' && record.source === 'batch'))
    && !messages.some(message => message.memoryCapture?.mode === 'turn');
  let first = turns.length;
  while (first > 0) {
    const turn = turns[first-1], marker = messages[turn.end].memoryCapture;
    if (covered.has(turn.end)) break;
    if (marker ? marker.mode !== 'chunk' || String(marker.epoch || '') !== capture.epoch || marker.completed !== true : !allowLegacy) break;
    first--;
  }
  const count = turns.length-first;
  if (count < size) return { count, range: null };
  const start = turns[first].start, end = turns[first+size-1].end;
  const range = makeSummaryRange(messages, 'chunk', start, end);
  if (range.kind === 'unknown') return { count, range: null };
  return { count, range, start, end: end+1, firstTurn: first+1, lastTurn: first+size,
    key: JSON.stringify([capture.epoch, size, range.startId, range.endId]) };
}

export function invalidateMemoryRanges(state, index, nextMessages) {
  const records = resolveSummaryRecords(state);
  const kept = records.filter(record => record.kind === 'unknown' || record.end < index);
  const remap = new Map(kept.map((record,nextIndex) => [record.index,nextIndex]));
  const retainedIds = new Set((state.messages || []).slice(0,index).map(message=>message.id));
  return {
    longTermSummaries: kept.map(record=>record.summary),
    summaryRanges: kept.map(record => record.kind === 'unknown' ? { kind:'unknown', invalidated:true }
      : { kind:record.kind, startId:record.startId, endId:record.endId, messageIds:record.messageIds, ...(record.source === 'batch' ? {source:'batch'} : {}) }),
    summaryQueue: [],
    messages: nextMessages.map(message => {
      if (!Object.hasOwn(message,'turnSummaryIndex') && !Object.hasOwn(message,'turnSummary')) return message;
      if (retainedIds.has(message.id) && remap.has(message.turnSummaryIndex) && kept[remap.get(message.turnSummaryIndex)]?.kind === 'turn') {
        const newIndex = remap.get(message.turnSummaryIndex);
        return newIndex === message.turnSummaryIndex ? message : { ...message, turnSummaryIndex:newIndex };
      }
      const {turnSummaryIndex,turnSummary,...rest}=message;
      return rest;
    })
  };
}


// The legacy chunk arithmetic must never be used to prune per-turn history.
export const summaryHistoryChunkSize = (settings, state) =>
  isTurnMemory(settings) ? 0 : summaryChunkSize(settings, state);

export function extractTurnSummary(raw, tag = 'Tóm tắt ngắn') {
  const text = String(raw ?? '');
  const name = String(tag ?? '').trim();
  if (!name || /[<>\/\r\n]/u.test(name)) return { content: text, summary: '' };
  const opening = '<' + name + '>', closing = '</' + name + '>';
  let cursor = 0, content = '', summaries = [];
  while (cursor < text.length) {
    const start = text.indexOf(opening, cursor);
    if (start < 0) { content += text.slice(cursor); break; }
    const end = text.indexOf(closing, start + opening.length);
    if (end < 0) { content += text.slice(cursor); break; }
    content += text.slice(cursor, start);
    const summary = text.slice(start + opening.length, end).trim();
    if (summary) summaries.push(summary);
    cursor = end + closing.length;
  }
  return { content: content.trim(), summary: summaries.join('\n\n') };
}

export function hasTurnSummary(message, summaries) {
  return message?.role === 'model' && Number.isSafeInteger(message.turnSummaryIndex)
    && message.turnSummaryIndex >= 0 && typeof message.turnSummary === 'string'
    && !!message.turnSummary && summaries[message.turnSummaryIndex] === message.turnSummary;
}

export function buildTurnSummaryPatch(state, messageId, summary) {
  const target = state.messages.find(message => message.id === messageId && message.role === 'model');
  if (!target || !summary) return null;
  const longTermSummaries = [...(state.longTermSummaries || [])];
  const records = resolveSummaryRecords(state);
  const linked = records[target.turnSummaryIndex];
  const index = linked?.kind === 'turn' && linked.endId === target.id ? linked.index : longTermSummaries.length;
  const summaryRanges = summaryRangesForState(state);
  const targetIndex = state.messages.indexOf(target);
  const turn = memoryTurnWindows(state.messages).find(turn => turn.end === targetIndex);
  if (!turn) return null;
  summaryRanges[index] = makeSummaryRange(state.messages, 'turn', turn.start, turn.end);
  longTermSummaries[index] = summary;
  return {
    longTermSummaries,
    summaryRanges,
    messages: state.messages.map(message => message === target ? { ...message, turnSummary: summary, turnSummaryIndex: index } : message),
  };
}

// A count of verified individual turn memories, not old aggregate chunks.
export function normalizeSummaryContextTurns(value) {
  if (value == null || String(value).trim() === '') return 10;
  const count = Number(value);
  return Number.isFinite(count) ? Math.max(0, Math.min(100, Math.floor(count))) : 10;
}

export function selectRecentTurnSummaries(state, beforeIndex, value) {
  const count = normalizeSummaryContextTurns(value);
  if (!count) return [];
  const numbers = new Map(memoryTurnWindows(state.messages || []).map((turn,turnIndex)=>[turn.end,turnIndex+1]));
  return resolveSummaryRecords(state)
    .filter(record=>record.kind==='turn' && record.end<beforeIndex && typeof record.summary==='string' && record.summary.trim())
    .sort((left,right)=>left.end-right.end)
    .slice(-count)
    .map(record=>({id:numbers.get(record.end),summary:record.summary}));
}

export function appendBatchTurnSummaries(state, plan, summaries) {
  const turns=memoryTurnWindows(state.messages).filter(turn=>turn.start>=plan.start && turn.end<plan.end);
  if (!turns.length || turns[0].start!==plan.start || turns.at(-1).end+1!==plan.end ||
      turns.length!==plan.lastTurn-plan.firstTurn+1 || !Array.isArray(summaries) ||
      summaries.length!==turns.length || summaries.some(summary=>typeof summary!=='string'||!summary.trim())) {
    throw Error('Kết quả tóm tắt không khớp với phạm vi gói.');
  }
  const longTermSummaries=[...(state.longTermSummaries||[])];
  const summaryRanges=summaryRangesForState(state);
  const covered=new Set(resolveSummaryRecords(state).filter(record=>record.kind!=='unknown').flatMap(record=>record.messageIds));
  const allIds=new Map();
  for (const message of state.messages) allIds.set(message.id,(allIds.get(message.id)||0)+1);
  const links=new Map();
  for (const [turnIndex,turn] of turns.entries()) {
    const range=makeSummaryRange(state.messages,'turn',turn.start,turn.end);
    if (range.kind!=='turn' || range.messageIds.some(id=>covered.has(id)||allIds.get(id)!==1))
      throw Error('Phạm vi lượt bị trùng hoặc đã có tóm tắt.');
    const summary=summaries[turnIndex].trim();
    links.set(turn.end,{turnSummary:summary,turnSummaryIndex:longTermSummaries.length});
    longTermSummaries.push(summary);
    summaryRanges.push({...range,source:'batch'});
  }
  // One state update commits every record and its message link, or none.
  return {longTermSummaries,summaryRanges,messages:state.messages.map((message,messageIndex)=>links.has(messageIndex)?{...message,...links.get(messageIndex)}:message)};
}

export function normalizeTurnHistoryKeep(value) {
  if (value == null || String(value).trim() === '') return 10;
  const count = Number(value);
  return Number.isFinite(count) ? Math.max(1, Math.min(100, Math.floor(count))) : 10;
}

// Keep the configured recent full turns and every turn without a recorded
// summary. Never discard system messages or an unsummarized greeting.
export function partitionTurnMemory(messages, summaries, keepTurns = 10) {
  let remaining = normalizeTurnHistoryKeep(keepTurns);
  let firstRecentModel = 0;
  for (let index = messages.length - 1; index >= 0; index--) {
    if (messages[index].role === 'model' && --remaining === 0) {
      firstRecentModel = index;
      break;
    }
  }
  const result = [];
  const archivedIndices = new Set();
  const linkedCounts = new Map();
  for (const message of messages) {
    if (hasTurnSummary(message, summaries)) {
      linkedCounts.set(message.turnSummaryIndex, (linkedCounts.get(message.turnSummaryIndex) || 0) + 1);
    }
  }
  let pending = [];
  for (let index = 0; index < messages.length; index++) {
    const message = messages[index];
    pending.push(message);
    if (message.role !== 'model') continue;
    if (index < firstRecentModel && hasTurnSummary(message, summaries)
        && linkedCounts.get(message.turnSummaryIndex) === 1) {
      archivedIndices.add(message.turnSummaryIndex);
      result.push(...pending.filter(item => item.role === 'system'));
    } else result.push(...pending);
    pending = [];
  }
  return {
    messages: [...result, ...pending],
    summaries: summaries.filter((_summary, index) => archivedIndices.has(index)),
    archivedIndices,
  };
}

export function selectTurnMemoryHistory(messages, summaries, keepTurns = 10) {
  return partitionTurnMemory(messages, summaries, keepTurns).messages;
}

const latest = (messages, field) => {
  for (let index = messages.length - 1; index >= 0; index--) {
    if (messages[index][field] != null) return clone(messages[index][field]);
  }
  return undefined;
};

export function buildRewindPatch(state, index, { initialVariables, initialRpg, buildLorebook, countTurns, settings }) {
  const messages = state.messages.slice(0, index);
  const variables = latest(messages, 'contextState') ?? initialVariables(state.card);
  const lastStateBlock = [...messages].reverse().find(message => message.interactiveHtml)?.interactiveHtml || '';
  const rpg = latest(messages, 'rpgState') ?? initialRpg;
  const worldInfoRuntime = latest(messages, 'worldInfoRuntime') ?? {};
  const worldInfoState = latest(messages, 'worldInfoState') ?? Object.fromEntries((state.card?.char_book?.entries || []).filter(entry => entry.uid != null).map(entry => [entry.uid, entry.enabled !== false]));
  const memoryPatch = invalidateMemoryRanges(state, index, messages);
  const patch = { messages, variables, lastStateBlock, worldInfoRuntime, worldInfoState, ...memoryPatch };
  if (rpg != null && state.card) {
    patch.card = { ...state.card, rpg_data:clone(rpg) };
    patch.generatedLorebookEntries = buildLorebook(patch.card.rpg_data);
  }
  return patch;
}

export function invalidateHistorySummaries(state, index, settings, countTurns, nextMessages = state.messages) {
  return invalidateMemoryRanges(state, index, nextMessages);
}

export function firstChangedHistoryIndex(previous, next) {
  for (let index=0;index<previous.length;index++) {
    const previousMessage=previous[index], nextMessage=next[index];
    if (!nextMessage || previousMessage.id!==nextMessage.id || previousMessage.role!==nextMessage.role || previousMessage.content!==nextMessage.content || previousMessage.is_hidden!==nextMessage.is_hidden) return index;
  }
  return -1;
}
