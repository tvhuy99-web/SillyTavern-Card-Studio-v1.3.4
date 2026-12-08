import { useSessionView } from './session-view.js';
import { awaitAbortable } from '../../../../m4/core/async/cancellation.js';
import { isTurnMemory, planChunkSummary, resolveSummaryRecords, summaryRangesForState, captureMemorySettings } from '../history-policy.js';

export function useSmartContext(dependencies) {
    const stateView = useSessionView(dependencies.sessionStore);
    const { messages, longTermSummaries, setSessionData, card, summaryQueue, isSummarizing, sessionId } = stateView;
    const runtime = dependencies.__stsRuntimeState;
    const revision = runtime.getSessionRevision();
    const readState = () => dependencies.sessionStore.getState();
    const sameHistory = (start, snapshot) => snapshot.every((message, offset) => {
        const current = readState().messages[start + offset];
        return current && current.id === message.id && current.role === message.role && current.content === message.content && current.is_hidden === message.is_hidden;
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
            const recent = resolveSummaryRecords(state).filter(r => !r.invalidated && (r.kind === 'unknown' || r.end < plan.start))
                .sort((a,b)=>(a.start??-1)-(b.start??-1)||a.index-b.index).slice(-5).map(r=>r.summary).join('\n---\n') || '(Chưa có bối cảnh trước đó)';
            const prompt = (settings.summarization_prompt || '').replace('{{recent_summaries}}', recent);
            const summary = await awaitAbortable(() => dependencies.generateSummary(history, state.card?.name || 'Character', prompt, controller.signal), controller.signal);
            if (!ownsTask()) return;
            if (!planStillCurrent() || !sameHistory(plan.start, history) || !sameSummaries(prior, ranges)) {
                setSessionData({ summaryQueue: [] });
                return;
            }
            if (!summary?.trim()) throw Error('API không trả về nội dung tóm tắt.');
            const updated = [...prior, summary];
            setSessionData({ longTermSummaries: updated, summaryRanges: [...ranges, plan.range], summaryQueue: [] });
            dependencies.dispatchSystemLog('script-success', 'system', 'Đã lưu tóm tắt #' + updated.length + ' vào bộ nhớ dài hạn.');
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
        if (!isCurrent() || readState().isSummarizing || readState().isLoading || !Number.isSafeInteger(index) || index < 0) return;
        const state = readState(), settings = getSettings();
        const records = resolveSummaryRecords(state);
        const record = records[index];
        // A per-turn extraction is not a generated chunk. Unknown historical
        // ranges likewise cannot safely be regenerated.
        if (!record || record.kind !== 'chunk' || isTurnMemory(settings)) return;
        const history = state.messages.slice(record.start, record.end+1).map(message => ({...message}));
        const prior = [...state.longTermSummaries], ranges = summaryRangesForState(state);
        const capture = captureMemorySettings(settings);
        const controller = startTask();
        try {
            setSessionData({isSummarizing:true});
            dependencies.dispatchSystemLog('log', 'system', 'Đang tạo lại tóm tắt #' + (index+1) + ' (Dựa trên dữ liệu gốc)...');
            const recent = records.filter(r=>!r.invalidated && (r.kind==='unknown' ? r.index<index : r.end<record.start))
                .sort((a,b)=>(a.start??-1)-(b.start??-1)||a.index-b.index).slice(-5).map(r=>r.summary).join('\n---\n') || '(Chưa có bối cảnh trước đó)';
            const prompt = (settings.summarization_prompt || '').replace('{{recent_summaries}}', recent);
            const summary = await awaitAbortable(() => dependencies.generateSummary(history, state.card?.name || 'Character', prompt, controller.signal), controller.signal);
            const now = captureMemorySettings(getSettings());
            if (isCurrent() && now.mode===capture.mode && now.epoch===capture.epoch && sameHistory(record.start, history) && sameSummaries(prior, ranges) && summary?.trim()) {
                const updated = [...prior]; updated[index] = summary;
                setSessionData({ longTermSummaries: updated, summaryRanges: ranges });
                dependencies.dispatchSystemLog('script-success', 'system', 'Đã cập nhật lại nội dung tóm tắt #' + (index+1) + '.');
            }
        } catch (error) {
            if (isCurrent() && !controller.signal.aborted) dependencies.dispatchSystemLog('error', 'system', 'Lỗi tạo lại tóm tắt: ' + (error instanceof Error ? error.message : String(error)));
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
