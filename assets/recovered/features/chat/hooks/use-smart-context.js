import { useSessionView } from './session-view.js';
import { awaitAbortable } from '../../../../m4/core/async/cancellation.js';
import { isTurnMemory, planChunkSummary, resolveSummaryRecords, summaryRangesForState, captureMemorySettings, selectRecentTurnSummaries, appendBatchTurnSummaries, memoryTurnWindows } from '../history-policy.js';
import { parseBatchSummaryResponse, summaryOutputTag, summaryOriginalContent } from '../summary-generation.js';

export function useSmartContext(dependencies) {
    const stateView = useSessionView(dependencies.sessionStore);
    const { messages, longTermSummaries, setSessionData, card, summaryQueue, isSummarizing, sessionId } = stateView;
    const runtime = dependencies.__stsRuntimeState;
    const revision = runtime.getSessionRevision();
    const readState = () => dependencies.sessionStore.getState();
    const sameHistory = (start, snapshot) => snapshot.every((message, offset) => {
        const current = readState().messages[start + offset];
        return current && current.id === message.id && current.role === message.role && current.content === message.content && summaryOriginalContent(current) === summaryOriginalContent(message) && current.is_hidden === message.is_hidden;
    });
    const sameSummaries = (snapshot, ranges) => {
        const current = readState();
        return current.longTermSummaries.length === snapshot.length
          && snapshot.every((summary, index) => current.longTermSummaries[index] === summary)
          && JSON.stringify(summaryRangesForState(current)) === JSON.stringify(ranges);
    };
    const startTask = () => { const controller = new AbortController(); runtime.add?.(controller, {source:'summary'}); return controller; };
    const finishTask = controller => runtime.remove?.(controller, {source:'summary'});
    const isCurrent = () => runtime.getSessionRevision() === revision && readState().sessionId === sessionId;
    const getSettings = () => dependencies.getSmartContextSettings();
    const activePlan = planChunkSummary(stateView, getSettings());
    const activeQueue = (summaryQueue || []).filter(task => task.planKey && task.planKey === activePlan.key);
    const triggerSummarization = dependencies.react.useCallback(async (retry = false) => {
        if (!isCurrent() || isSummarizing || readState().isSummarizing || readState().isLoading) return;
        const state = readState(), settings = getSettings();
        const plan = planChunkSummary(state, settings);
        if (!plan.range) return;
        const failedTask = state.summaryQueue?.find(task => task.status === 'failed' && task.planKey === plan.key);
        if (failedTask && retry !== true) return;
        if (retry === true && !failedTask) return;
        const id = failedTask?.id || 'summary-' + Date.now() + '-' + Math.random().toString(36).slice(2, 9);
        const timestamp = failedTask?.timestamp || Date.now();
        const history = state.messages.slice(plan.start, plan.end).map(message => ({...message}));
        const prior = [...state.longTermSummaries];
        const ranges = summaryRangesForState(state);
        const controller = startTask();
        const ownsTask = () => isCurrent() && readState().summaryQueue?.[0]?.id === id;
        const planStillCurrent = () => planChunkSummary(readState(), getSettings()).key === plan.key;
        try {
            setSessionData({ isSummarizing: true, summaryQueue: [{ id, status: 'processing', timestamp, planKey:plan.key }] });
            dependencies.dispatchSystemLog('log', 'system', 'Smart Context: Đang tóm tắt lượt ' + plan.firstTurn + ' đến ' + plan.lastTurn + '...');
            const tag=summaryOutputTag(settings.turn_summary_tag);
            const recent=selectRecentTurnSummaries(state,plan.start,settings.summary_context_turns);
            const options={firstTurn:plan.firstTurn,tag,recent};
            const response = await awaitAbortable(() => dependencies.generateSummary(history, state.card?.name || 'Character', settings.summarization_prompt, controller.signal, options), controller.signal);
            if (!ownsTask()) return;
            if (!planStillCurrent() || !sameHistory(plan.start, history) || !sameSummaries(prior, ranges)) {
                setSessionData({ summaryQueue: [] });
                return;
            }
            const ids=Array.from({length:plan.lastTurn-plan.firstTurn+1},(_,offset)=>plan.firstTurn+offset);
            const summaries=parseBatchSummaryResponse(response,ids,tag);
            const patch=appendBatchTurnSummaries(readState(),plan,summaries);
            setSessionData({ ...patch, summaryQueue: [] });
            dependencies.dispatchSystemLog('script-success', 'system', 'Đã lưu '+summaries.length+' bản tóm tắt từng lượt vào bộ nhớ dài hạn.');
        } catch (error) {
            if (!ownsTask()) return;
            if (!planStillCurrent()) { setSessionData({summaryQueue: []}); return; }
            const message = controller.signal.aborted ? 'Đã hủy tóm tắt.' : error instanceof Error ? error.message : String(error);
            setSessionData({ summaryQueue: [{ id, status: 'failed', timestamp, planKey:plan.key, error: message }] });
            dependencies.dispatchSystemLog('error', 'system', 'Lỗi tóm tắt dữ liệu: ' + message);
        } finally {
            finishTask(controller);
            if (isCurrent()) setSessionData({ isSummarizing: false });
        }
    }, [messages, longTermSummaries, stateView.summaryRanges, card, setSessionData, isSummarizing, summaryQueue, sessionId, revision]);
    const retryFailedTask = dependencies.react.useCallback(async () => {
        if (isCurrent() && !isTurnMemory(getSettings())) await triggerSummarization(true);
    }, [summaryQueue, triggerSummarization, sessionId, revision]);
    const regenerateSummary = dependencies.react.useCallback(async index => {
        if (!isCurrent() || readState().isSummarizing || readState().isLoading) return;
        const state = readState(), settings = getSettings();
        const records = resolveSummaryRecords(state);
        const missingId = index && typeof index === 'object' ? index.messageId : null;
        const missing = missingId != null;
        let record;
        if (missing) {
            // A missing turn targets its stable model message ID, not a shifting
            // summary index. Both the greeting and dialogue turns use this path.
            if (!isTurnMemory(settings) || state.messages.filter(message => message.id === missingId).length !== 1) return;
            const turn = memoryTurnWindows(state.messages).find(window => state.messages[window.end].id === missingId);
            if (!turn || records.some(item => item.kind !== 'unknown' && item.start <= turn.end && item.end >= turn.start)) return;
            const model = state.messages[turn.end];
            if (!summaryOriginalContent(model).trim() || model.memoryCapture?.completed === false) return;
            record = {...turn, kind:'turn'};
        } else {
            // A saved summary uses the same regeneration prompt in both modes.
            if (!Number.isSafeInteger(index) || index < 0) return;
            record = records[index];
            if (!record || record.kind === 'unknown') return;
        }
        const history = state.messages.slice(record.start, record.end+1).map(message => ({...message}));
        const prior = [...state.longTermSummaries], ranges = summaryRangesForState(state);
        const capture = captureMemorySettings(settings);
        const controller = startTask();
        try {
            setSessionData({isSummarizing:true});
            dependencies.dispatchSystemLog('log', 'system', missing ? 'Đang bổ sung tóm tắt lượt chưa có bản ghi...' : 'Đang tạo lại tóm tắt #' + (index+1) + ' (Dựa trên dữ liệu gốc)...');
            const tag=summaryOutputTag(settings.turn_summary_tag);
            const firstTurn=memoryTurnWindows(state.messages).findIndex(turn=>turn.start===record.start)+1;
            const options={firstTurn,tag,recent:selectRecentTurnSummaries(state,record.start,settings.summary_context_turns),legacyGroup:record.kind==='chunk',rawTarget:true};
            const targetHistory = history.map(message => ({...message,content:summaryOriginalContent(message)}));
            const response = await awaitAbortable(() => dependencies.generateSummary(targetHistory, state.card?.name || 'Character', settings.summarization_prompt, controller.signal, options), controller.signal);
            const now = captureMemorySettings(getSettings());
            if (isCurrent() && now.mode===capture.mode && now.epoch===capture.epoch && sameHistory(record.start, history) && sameSummaries(prior, ranges)) {
                const [summary]=parseBatchSummaryResponse(response,[firstTurn],tag);
                if (missing) {
                    const patch = appendBatchTurnSummaries(readState(), {start:record.start,end:record.end+1,firstTurn,lastTurn:firstTurn}, [summary]);
                    setSessionData(patch);
                } else {
                    const updated = [...prior]; updated[index] = summary;
                    const messages=record.kind==='turn'?readState().messages.map((message,messageIndex)=>messageIndex===record.end?{...message,turnSummary:summary,turnSummaryIndex:index}:message):readState().messages;
                    // A manually generated summary is no longer the exact tag
                    // extracted from an original AI response.
                    const updatedRanges = ranges.map((range,rangeIndex) => rangeIndex===index && range.kind==='turn' ? {...range,source:'batch'} : range);
                    setSessionData({ longTermSummaries: updated, summaryRanges: updatedRanges, messages });
                }
                dependencies.dispatchSystemLog('script-success', 'system', 'Đã cập nhật tóm tắt lượt ' + firstTurn + '.');
            }
        } catch (error) {
            if (isCurrent() && !controller.signal.aborted) {
                dependencies.dispatchSystemLog('error', 'system', 'Lỗi tạo lại tóm tắt: ' + (error instanceof Error ? error.message : String(error)));
                throw error;
            }
        } finally {
            finishTask(controller);
            if (isCurrent()) setSessionData({isSummarizing:false});
        }
    }, [messages, longTermSummaries, stateView.summaryRanges, card, setSessionData, sessionId, revision]);
    return {
        isSummarizing,
        triggerSummarization,
        triggerSmartContext: triggerSummarization,
        handleRegenerateSummary: regenerateSummary,
        handleRetryFailedTask: retryFailedTask,
        queueLength: activeQueue.length,
        summaryQueue: activeQueue
    };
}
