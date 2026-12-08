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
  for (let i = 0; i < messages.length; i++) {
    const id = messages[i]?.id;
    if (id != null) idPositions.set(id, idPositions.has(id) ? -1 : i);
  }
  const windowStarts = new Set(turns.map(t => t.start));
  const windowEnds = new Set(turns.map(t => t.end));
  const turnAtEnd = new Map(turns.map(t => [t.end, t]));
  const links = new Map();
  for (const t of turns) {
    const m = messages[t.end], i = m.turnSummaryIndex;
    if (Number.isSafeInteger(i) && i >= 0 && i < summaries.length && typeof m.turnSummary === 'string'
        && m.turnSummary && summaries[i] === m.turnSummary) {
      links.set(i, links.has(i) ? null : t);
    }
  }
  const explicit = Array.isArray(state.summaryRanges);
  const oldSize = state.summaryChunkSize;
  const legacySizeKnown = Number.isSafeInteger(oldSize) && oldSize >= 1 && oldSize <= 100;
  const firstLink = links.size ? Math.min(...links.keys()) : summaries.length;
  const records = summaries.map((summary, index) => {
    let range = explicit ? state.summaryRanges[index] : null;
    if (!range && links.has(index)) {
      const t = links.get(index);
      if (t) range = makeSummaryRange(messages, 'turn', t.start, t.end);
    }
    // Infer only the old contiguous chunk prefix. Mixed legacy records after
    // a turn link have no reliable original range and must not hide history.
    if (!range && !explicit && !links.has(index) && legacySizeKnown && index < firstLink) {
      const first = turns[index * oldSize], last = turns[(index + 1) * oldSize - 1];
      const overlapsTurn = first && last && [...links.values()].some(t => t && t.end >= first.start && t.end <= last.end);
      if (first && last && !overlapsTurn) range = makeSummaryRange(messages, 'chunk', first.start, last.end);
    }
    if (!range || !['turn', 'chunk'].includes(range.kind)) {
      return { index, summary, kind: 'unknown', ...(range?.invalidated ? { invalidated: true } : {}) };
    }
    const start = idPositions.get(range.startId), end = idPositions.get(range.endId);
    if (start == null || end == null || start < 0 || end < start || !windowStarts.has(start) || !windowEnds.has(end)
        || (Array.isArray(range.messageIds) && (range.messageIds.length!==end-start+1 || range.messageIds.some((id,i)=>messages[start+i]?.id!==id)))
        || (range.kind === 'turn' && (turnAtEnd.get(end)?.start !== start || links.get(index)?.end !== end))) {
      return { index, summary, kind: 'unknown', ...(explicit ? {invalidated:true} : {}) };
    }
    return { index, summary, kind: range.kind, start, end, ...makeSummaryRange(messages,range.kind,start,end), ...(range.kind === 'turn' && range.source === 'batch' ? {source:'batch'} : {}) };
  });
  // Corrupt, duplicated or overlapping ranges cannot prove coverage.
  const known = records.filter(r => r.kind !== 'unknown').sort((a,b) => a.start-b.start || a.end-b.end);
  const ambiguous = new Set();
  let furthest = null;
  for (const r of known) {
    if (furthest && r.start <= furthest.end) { ambiguous.add(furthest.index); ambiguous.add(r.index); }
    if (!furthest || r.end > furthest.end) furthest = r;
  }
  return records.map(r => ambiguous.has(r.index) ? { index: r.index, summary: r.summary, kind: 'unknown', ...(explicit ? {invalidated:true} : {}) } : r);
}

export function summaryRangesForState(state) {
  return resolveSummaryRecords(state).map(r => r.kind === 'unknown'
    ? { kind: 'unknown', ...(r.invalidated ? { invalidated: true } : {}) }
    : { kind: r.kind, startId: r.startId, endId: r.endId, messageIds:r.messageIds, ...(r.source === 'batch' ? {source:'batch'} : {}) });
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
    for (let i = record.start; i <= record.end; i++) covered.add(i);
  }
  active.sort((a,b) => (a.start ?? -1) - (b.start ?? -1) || a.index-b.index);
  return { messages: messages.filter((m,i) => m.role === 'system' || !covered.has(i)),
    summaries: active.map(r => r.summary), archivedIndices };
}

export function planChunkSummary(state, settings = {}) {
  const messages = state.messages || [], turns = memoryTurnWindows(messages), records = resolveSummaryRecords(state);
  const capture = captureMemorySettings(settings), size = configuredSummaryChunkSize(settings);
  if (capture.mode !== 'chunk') return { count: 0, range: null };
  const covered = new Set();
  for (const r of records) if (r.kind !== 'unknown') for (let i=r.start; i<=r.end; i++) covered.add(i);
  const allowLegacy = !capture.epoch && !records.some(r => r.kind !== 'chunk' && !(r.kind === 'turn' && r.source === 'batch'))
    && !messages.some(m => m.memoryCapture?.mode === 'turn');
  let first = turns.length;
  while (first > 0) {
    const t = turns[first-1], marker = messages[t.end].memoryCapture;
    if (covered.has(t.end)) break;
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
  const kept = records.filter(r => r.kind === 'unknown' || r.end < index);
  const remap = new Map(kept.map((r,i) => [r.index,i]));
  const retainedIds = new Set((state.messages || []).slice(0,index).map(m=>m.id));
  return {
    longTermSummaries: kept.map(r=>r.summary),
    summaryRanges: kept.map(r => r.kind === 'unknown' ? { kind:'unknown', invalidated:true }
      : { kind:r.kind, startId:r.startId, endId:r.endId, messageIds:r.messageIds, ...(r.source === 'batch' ? {source:'batch'} : {}) }),
    summaryQueue: [],
    messages: nextMessages.map(m => {
      if (!Object.hasOwn(m,'turnSummaryIndex') && !Object.hasOwn(m,'turnSummary')) return m;
      if (retainedIds.has(m.id) && remap.has(m.turnSummaryIndex) && kept[remap.get(m.turnSummaryIndex)]?.kind === 'turn') {
        const newIndex = remap.get(m.turnSummaryIndex);
        return newIndex === m.turnSummaryIndex ? m : { ...m, turnSummaryIndex:newIndex };
      }
      const {turnSummaryIndex,turnSummary,...rest}=m;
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
  const turn = memoryTurnWindows(state.messages).find(t => t.end === targetIndex);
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
  const numbers = new Map(memoryTurnWindows(state.messages || []).map((turn,i)=>[turn.end,i+1]));
  return resolveSummaryRecords(state)
    .filter(record=>record.kind==='turn' && record.end<beforeIndex && typeof record.summary==='string' && record.summary.trim())
    .sort((a,b)=>a.end-b.end)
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
  const covered=new Set(resolveSummaryRecords(state).filter(r=>r.kind!=='unknown').flatMap(r=>r.messageIds));
  const allIds=new Map();
  for (const message of state.messages) allIds.set(message.id,(allIds.get(message.id)||0)+1);
  const links=new Map();
  for (const [i,turn] of turns.entries()) {
    const range=makeSummaryRange(state.messages,'turn',turn.start,turn.end);
    if (range.kind!=='turn' || range.messageIds.some(id=>covered.has(id)||allIds.get(id)!==1))
      throw Error('Phạm vi lượt bị trùng hoặc đã có tóm tắt.');
    const summary=summaries[i].trim();
    links.set(turn.end,{turnSummary:summary,turnSummaryIndex:longTermSummaries.length});
    longTermSummaries.push(summary);
    summaryRanges.push({...range,source:'batch'});
  }
  // One state update commits every record and its message link, or none.
  return {longTermSummaries,summaryRanges,messages:state.messages.map((message,i)=>links.has(i)?{...message,...links.get(i)}:message)};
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
