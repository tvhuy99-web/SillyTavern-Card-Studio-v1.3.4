import { getNativePromiseBridge, getAndroidPlugin, ANDROID_PLUGINS, awaitNativeDeadline } from '../../../recovered/platform/android/native-bridge.js';
const CACHE = 'sts_ai_studio_model_list';
const THINKING_CACHE = 'sts_ai_studio_thinking_levels_v1';
const THINKING_TTL = 6 * 60 * 60 * 1000;
const SHORT_TTL = 5 * 60 * 1000;
export const DEFAULT_AI_STUDIO_THINKING = Object.freeze({value:'default',label:'Mặc định theo trang web (AI Studio)'});

export function normalizeAiStudioThinkingLevels(payload) {
  let options = payload?.options;
  if (typeof options === 'string') {
    try { options = JSON.parse(options); } catch { options = []; }
  }
  if (!Array.isArray(options)) return [];
  const unique = new Map();
  for (const item of options.slice(0,100)) {
    const value = String(item?.value || '').normalize('NFKC').toLowerCase().replace(/[-_]+/g,' ').trim().replace(/\s+/g,' ');
    const label = String(item?.label || '').trim();
    if (value && value !== 'default' && value.length <= 100 && label && label.length <= 100 && !unique.has(value))
      unique.set(value,{value,label});
  }
  return [...unique.values()];
}
export function aiStudioModelKey(model) {
  const id=String(model||'default').trim().replace(/^models\//,'');
  return !id || id==='web_default' ? 'default' : id;
}
export function aiStudioThinkingOptions(levels) {
  return Array.isArray(levels)&&levels.length ? [DEFAULT_AI_STUDIO_THINKING,...levels] : [];
}
function readThinkingCache(storage) {
  try { return new Map(JSON.parse(storage.getItem(THINKING_CACHE)||'[]')); }
  catch { return new Map(); }
}
async function requestThinking(host, model) {
  const cap=getNativePromiseBridge(host);
  if (typeof cap?.nativePromise==='function') return cap.nativePromise('AIStudioText','listThinkingLevels',{model});
  const plugin=getAndroidPlugin(ANDROID_PLUGINS.aiStudio,host);
  if (typeof plugin?.listThinkingLevels==='function') return plugin.listThinkingLevels({model});
  throw Error('AI_STUDIO_BRIDGE_MISSING: Cần APK Android hỗ trợ đọc mức suy nghĩ.');
}
export function normalizeAiStudioModelCatalog(payload) {
  let models = payload?.models;
  if (typeof models === 'string') {
    try { models = JSON.parse(models); } catch { models = []; }
  }
  if (!Array.isArray(models)) return [];
  return [...new Map(models.filter(item =>
    item && typeof item.id === 'string' &&
    /^gemini-[a-z0-9][a-z0-9._-]{2,110}$/i.test(item.id) &&
    !/(embedding|transcribe|tts|live|imagen|image|computer-use)/i.test(item.id)
  ).map(item => [item.id, {
    id: item.id, name: String(item.name || item.id).slice(0, 120),
  }])).values()].sort((firstModel, secondModel) => firstModel.id.localeCompare(secondModel.id));
}
async function requestModels(host) {
  const cap = getNativePromiseBridge(host);
  if (typeof cap?.nativePromise === 'function') {
    return cap.nativePromise('AIStudioText', 'listModels', {});
  }
  const plugin = getAndroidPlugin(ANDROID_PLUGINS.aiStudio, host);
  if (typeof plugin?.listModels === 'function') {
    return plugin.listModels({});
  }
  throw Error('AI_STUDIO_BRIDGE_MISSING: Không tìm thấy plugin AIStudioText. Cần cài APK Android, không dùng bản web.');
}
const catalogs = new WeakMap();
export function createAiStudioModelCatalog(host = globalThis, { timeoutMs = 35000, storage = host.localStorage } = {}) {
  if (!catalogs.has(host)) catalogs.set(host, { pending: null, revision: 0, thinkingPending: new Map() });
  const state = catalogs.get(host);
  return Object.freeze({
    read() {
      try { return normalizeAiStudioModelCatalog({ models: JSON.parse(storage.getItem(CACHE) || '[]') }); }
      catch { return []; }
    },
    clear() { storage.removeItem(CACHE); storage.removeItem(THINKING_CACHE); state.revision++; },
    readThinking(model) {
      const key=aiStudioModelKey(model);
      const cached=readThinkingCache(storage).get(key);
      if (!cached || !Number.isFinite(cached.at)) return null;
      const ttl=key==='default'||cached.status!=='detected'?SHORT_TTL:THINKING_TTL;
      return Date.now()-cached.at<ttl ? normalizeAiStudioThinkingLevels(cached) : null;
    },
    loadThinking(model, {force=false}={}) {
      const key=aiStudioModelKey(model);
      if (!force) {
        const cached=this.readThinking(key);
        if (cached!==null) return Promise.resolve(cached);
      }
      const requestKey=state.revision+':'+key;
      if (state.thinkingPending.has(requestKey)) return state.thinkingPending.get(requestKey);
      const revision=state.revision;
      const pending=(async()=>{
        const result=await awaitNativeDeadline(()=>requestThinking(host,key),{timeoutMs,message:'AI_STUDIO_THINKING_TIMEOUT: Không đọc được mức suy nghĩ từ AI Studio.'});
        if (state.revision!==revision) throw Error('AI_STUDIO_THINKING_STALE');
        if (aiStudioModelKey(result?.model)!==key || !['detected','unavailable'].includes(result?.status))
          throw Error('AI_STUDIO_THINKING_INVALID_CATALOG');
        const options=normalizeAiStudioThinkingLevels(result);
        if (result.status==='detected'&&!options.length) throw Error('AI_STUDIO_THINKING_EMPTY');
        const cache=readThinkingCache(storage);
        cache.delete(key);
        cache.set(key,{at:Date.now(),status:result.status,options});
        storage.setItem(THINKING_CACHE,JSON.stringify([...cache].slice(-100)));
        return options;
      })();
      state.thinkingPending.set(requestKey,pending);
      const release=()=>{if(state.thinkingPending.get(requestKey)===pending)state.thinkingPending.delete(requestKey);};
      pending.then(release,release);
      return pending;
    },
    load() {
      if (state.pending) return state.pending;
      const revision = state.revision;
      const pending = (async () => {
      const response = await awaitNativeDeadline(() => requestModels(host), {
        timeoutMs, message:'AI_STUDIO_MODEL_TIMEOUT: Android chưa phản hồi. Kiểm tra Nhật ký hệ thống > AI Studio > MODEL_SCAN / MODEL_PAGE_*.'
      });
      const models = normalizeAiStudioModelCatalog(response);
      if (!models.length) throw Error('AI_STUDIO_MODEL_EMPTY: WebView trả về 0 model hợp lệ. Kiểm tra MODEL_SCAN trong Nhật ký hệ thống và đăng nhập lại AI Studio.');
      if (state.revision !== revision) throw Error('AI_STUDIO_MODEL_STALE: Danh sách model đã được xóa trong khi tải.');
      storage.setItem(CACHE, JSON.stringify(models));
      return { response, models };
      })();
      state.pending = pending;
      const release = () => { if (state.pending === pending) state.pending = null; };
      pending.then(release, release);
      return pending;
    },
  });
}
