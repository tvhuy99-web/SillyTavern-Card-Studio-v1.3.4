export const CONNECTION_DEFAULTS = Object.freeze({
  source: 'gemini', aistudio_model: 'default', aistudio_tool_model: 'default',
  aistudio_thinking: 'default', aistudio_tool_thinking: 'default',
  gemini_web_model: 'auto', gemini_web_tool_model: 'auto', gemini_web_thinking: 'default', gemini_web_tool_thinking: 'default',
  gemini_web_mode: 'chat', gemini_web_tool_mode: 'chat',
  gemini_model: 'gemini-3-flash-preview', openrouter_model: '',
  proxy_model: 'gemini-3.1-pro-preview', proxy_tool_model: 'gemini-3-flash-preview',
  proxy_protocol: 'openai', proxy_profile_id: '', directFetchBypass: true,
});

// Keep Chat and Tool selections separate for each exact model. Legacy scalar
// preferences belong only to the model selected in the existing settings.
function aiStudioThinkingKeys(tool) {
  return tool ? ['aistudio_tool_model','aistudio_tool_thinking','aistudio_tool_thinking_by_model']
    : ['aistudio_model','aistudio_thinking','aistudio_thinking_by_model'];
}
function aiStudioKey(model) {
  const id=String(model||'default').trim().replace(/^models\//,'');
  return !id||id==='web_default'?'default':id;
}
export function resolveAiStudioThinking(settings={}, model, tool=false) {
  const [modelKey,thinkingKey,mapKey]=aiStudioThinkingKeys(tool);
  const current=aiStudioKey(settings[modelKey]||(tool?settings.aistudio_model:undefined));
  const key=model===undefined?current:aiStudioKey(model);
  const saved=settings[mapKey];
  if (saved&&Object.hasOwn(saved,key)&&typeof saved[key]==='string') return saved[key]||'default';
  return key===current?String(settings[thinkingKey]||'default'):'default';
}
export function updateAiStudioThinkingSetting(settings,field,value) {
  const tool=field.startsWith('aistudio_tool_');
  const [modelKey,thinkingKey,mapKey]=aiStudioThinkingKeys(tool);
  if (field!==modelKey&&field!==thinkingKey) return {...settings,[field]:value};
  const oldKey=aiStudioKey(settings[modelKey]||(tool?settings.aistudio_model:undefined));
  const map={...settings[mapKey],[oldKey]:resolveAiStudioThinking(settings,oldKey,tool)};
  if (field===thinkingKey) return {...settings,[thinkingKey]:value,[mapKey]:{...map,[oldKey]:value}};
  const key=aiStudioKey(value);
  const next={...settings,[modelKey]:value,[mapKey]:map,[thinkingKey]:Object.hasOwn(map,key)?map[key]:'default'};
  if (!tool && !settings.aistudio_tool_model) {
    // An inherited Tool model changes with Chat; migrate its separate preference too.
    const toolMap={...settings.aistudio_tool_thinking_by_model,[oldKey]:resolveAiStudioThinking(settings,oldKey,true)};
    next.aistudio_tool_thinking_by_model=toolMap;
    next.aistudio_tool_thinking=Object.hasOwn(toolMap,key)?toolMap[key]:'default';
  }
  return next;
}

export const DEFAULT_PROVIDER_CAPABILITIES = Object.freeze({
  streaming: false,
  cancellation: false,
  modelCatalog: false,
  connectionTest: false,
  customModel: false,
  toolCalling: false,
});

export function normalizeProviderCapabilities(capabilities = {}) {
  const connectionTest = Boolean(capabilities.connectionTest ?? capabilities.testConnection ?? false);
  return Object.freeze({
    streaming: Boolean(capabilities.streaming),
    cancellation: Boolean(capabilities.cancellation),
    modelCatalog: Boolean(capabilities.modelCatalog),
    connectionTest,
    testConnection: connectionTest,
    customModel: Boolean(capabilities.customModel),
    toolCalling: Boolean(capabilities.toolCalling),
  });
}

function buildValidationResult(errors) {
  return Object.freeze({
    valid: errors.length === 0,
    errors: Object.freeze([...errors]),
  });
}

export const BUILTIN_PROVIDER_CONTRACTS = Object.freeze({
  gemini: Object.freeze({
    id: 'gemini',
    modelKey: 'gemini_model',
    defaultModel: 'gemini-3.1-pro-preview',
    capabilities: normalizeProviderCapabilities({
      streaming: true,
      cancellation: true,
      modelCatalog: true,
      connectionTest: true,
      customModel: true,
      toolCalling: true,
    }),
    validateConfig(config = {}) {
      const errors = [];
      const apiKey = String(config.geminiApiKey ?? config.apiKey ?? '').trim();
      if (!apiKey && !config.useDefault) {
        errors.push('API Key Gemini chưa được cấu hình.');
      }
      if (Object.hasOwn(config, 'model') && !String(config.model ?? '').trim()) {
        errors.push('Model ID Gemini đang trống.');
      }
      return buildValidationResult(errors);
    },
  }),
  openrouter: Object.freeze({
    id: 'openrouter',
    modelKey: 'openrouter_model',
    capabilities: normalizeProviderCapabilities({
      streaming: true,
      cancellation: true,
      modelCatalog: true,
      connectionTest: true,
      customModel: true,
      toolCalling: true,
    }),
    validateConfig(config = {}) {
      const errors = [];
      const apiKey = String(config.openRouterApiKey ?? config.apiKey ?? '').trim();
      if (!apiKey) {
        errors.push('API Key OpenRouter chưa được cấu hình.');
      }
      const model = String(config.model ?? config.openrouter_model ?? '').trim();
      if (!model) {
        errors.push('Model ID OpenRouter đang trống.');
      }
      return buildValidationResult(errors);
    },
  }),
  proxy: Object.freeze({
    id: 'proxy',
    modelKey: 'proxy_model',
    capabilities: normalizeProviderCapabilities({
      streaming: true,
      cancellation: true,
      modelCatalog: true,
      connectionTest: true,
      customModel: true,
      toolCalling: true,
    }),
    validateConfig(config = {}) {
      const errors = [];
      const url = String(config.url ?? config.proxyUrl ?? '').trim();
      if (!url) {
        errors.push('Chưa cấu hình Proxy URL.');
      }
      const protocol = config.protocol ?? config.proxy_protocol ?? 'openai';
      if (protocol !== 'openai' && protocol !== 'google_native') {
        errors.push(`Giao thức Proxy không được hỗ trợ: ${protocol}`);
      }
      if (Object.hasOwn(config, 'model') && !String(config.model ?? '').trim()) {
        errors.push('Model ID Proxy đang trống.');
      }
      return buildValidationResult(errors);
    },
  }),
  gemini_web: Object.freeze({
    id:'gemini_web',modelKey:'gemini_web_model',defaultModel:'auto',
    capabilities:normalizeProviderCapabilities({streaming:true,cancellation:true,modelCatalog:true,connectionTest:false,customModel:false,toolCalling:false}),
    testUnavailableReason:'Mở trang Gemini Web để kiểm tra phiên đăng nhập.',
    validateConfig(config={}) {return buildValidationResult(config.nativeAvailable===false?['Gemini Web chỉ hoạt động trong APK Android.']:[]);},
  }),
  aistudio: Object.freeze({
    id: 'aistudio',
    modelKey: 'aistudio_model',
    defaultModel: 'gemini-2.5-flash',
    capabilities: normalizeProviderCapabilities({
      streaming: true,
      cancellation: true,
      modelCatalog: true,
      connectionTest: false,
      customModel: false,
      toolCalling: false,
    }),
    testUnavailableReason: 'AI Studio chưa hỗ trợ kiểm tra model độc lập an toàn. Hãy mở phiên để kiểm tra.',
    validateConfig(config = {}) {
      const errors = [];
      if (config.nativeAvailable === false) {
        errors.push('AI Studio WebView native bridge chưa sẵn sàng.');
      }
      return buildValidationResult(errors);
    },
  }),
});

// Keep legacy provider routing unchanged unless Gemini Web participates in
// the main/auxiliary configuration. The website's Chat/Task mode is independent of these API roles.
export function resolveGeminiWebToolRoute(settings={}) {
  const auxiliary=settings.aux_use_main===false&&settings.aux_source ? settings.aux_source : settings.source;
  if(settings.source!=='gemini_web'&&auxiliary!=='gemini_web')return null;
  switch(auxiliary){
    case 'gemini_web':return {source:auxiliary,model:settings.gemini_web_tool_model||'auto',thinkingLevel:settings.gemini_web_tool_thinking||'default',webMode:settings.gemini_web_tool_mode==='task'?'task':'chat'};
    case 'aistudio':return {source:auxiliary,model:settings.aistudio_tool_model||settings.aistudio_model||'default',thinkingLevel:resolveAiStudioThinking(settings,settings.aistudio_tool_model||settings.aistudio_model||'default',true)};
    case 'proxy':return {source:auxiliary,model:settings.proxy_tool_model||settings.proxy_model};
    case 'openrouter':return {source:auxiliary,model:settings.aux_openrouter_model||settings.openrouter_model};
    case 'gemini':return {source:auxiliary,model:settings.aux_gemini_model||settings.gemini_model};
    default:throw Error('Nhà cung cấp API phụ không được hỗ trợ.');
  }
}

export class UnsupportedProviderError extends Error {
  constructor(id) { super(`Nhà cung cấp AI không được hỗ trợ: ${String(id)}`); this.name = 'UnsupportedProviderError'; }
}

export function createProviderRegistry(entries) {
  const providers = new Map();
  for (const entry of entries) {
    const { id, modelKey, adapter, validateConfig } = entry;
    if (typeof id !== 'string' || !id || providers.has(id) || !modelKey ||
        typeof adapter?.generate !== 'function' || typeof adapter?.stream !== 'function' ||
        (validateConfig !== undefined && typeof validateConfig !== 'function')) {
      throw new TypeError(`Invalid or duplicate provider: ${id}`);
    }
    const normalizedCapabilities = normalizeProviderCapabilities(entry.capabilities);
    const resolvedValidateConfig = validateConfig ?? (() => buildValidationResult([]));
    providers.set(id, Object.freeze({
      ...entry,
      capabilities: normalizedCapabilities,
      validateConfig: resolvedValidateConfig,
    }));
  }
  function get(id) {
    const entry = providers.get(id);
    if (!entry) throw new UnsupportedProviderError(id);
    return entry;
  }
  return Object.freeze({
    get,
    has: id => providers.has(id),
    resolve(settings, source, model) {
      const entry = get(source ?? settings.source ?? CONNECTION_DEFAULTS.source);
      return { entry, model: model || settings[entry.modelKey] || entry.defaultModel };
    },
    validateConfig(id, config = {}) {
      return get(id).validateConfig(config);
    },
    list: () => [...providers.values()].map(({ id, capabilities }) => ({ id, capabilities })),
  });
}

export function normalizeGenerationResult(result) {
  return {
    response: { text: String(result?.response?.text ?? result?.text ?? '') },
    ...(result?.reasoning !== undefined ? { reasoning: result.reasoning } : {}),
  };
}
