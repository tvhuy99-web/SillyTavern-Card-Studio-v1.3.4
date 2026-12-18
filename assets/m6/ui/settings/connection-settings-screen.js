import { buildConnectionProviderFields } from './connection-provider-fields.js';
import { buildConnectionProfileActions } from './connection-profile-actions.js';
import { renderConnectionOptionsMenu } from './connection-options-menu.js';
import { createChoiceSelect } from '../../../recovered/ui/components/dialog-focus.js';
import { buildProbeTarget, createModelTestButton } from './model-test-button.js';
import { useConnectionSettings } from './settings-controller.js';
import { DEFAULT_GEMINI_WEB_THINKING, GEMINI_WEB_THINKING_LEVELS, GEMINI_WEB_MODES, normalizeGeminiWebMode } from '../../../m4/providers/gemini-web/text.js';

import { aiStudioModelKey, aiStudioThinkingOptions } from '../../../m4/providers/aistudio/model-catalog.js';
import { resolveAiStudioThinking } from '../../../m4/providers/common/provider-registry.js';

const PROVIDERS = [
  { value: 'gemini', label: 'Google Gemini' },
  { value: 'openrouter', label: 'OpenRouter' },
  { value: 'proxy', label: 'Reverse Proxy' },
  { value: 'aistudio', label: 'AI Studio' },
  { value: 'gemini_web', label: 'Gemini Web' },
];

export function createConnectionSettingsScreen(jsxRuntime, react, getDependencies) {
  const ChoiceSelect = createChoiceSelect(() => ({ react, jsxRuntime }));
  const ModelTestButton = createModelTestButton(jsxRuntime, react);

  return function ConnectionSettingsScreen() {
    const dependencies = getDependencies();
    const {
      LoadingIndicator,
      ModelSelect,
      SearchableSelect,
      TextInput,
      ToggleSwitch,
      connections,
      defaultGeminiModels,
      proxyPersistence,
      request,
      saveProfiles,
    } = dependencies;

    const {
      showToast,
      settings,
      setSettings,
      useDefaultGeminiKey,
      setUseDefaultGeminiKey,
      geminiKeysText,
      setGeminiKeysText,
      openRouterKey,
      setOpenRouterKey,
      openRouterModels,
      openRouterLoading,
      freeOnly,
      setFreeOnly,
      keyChecking,
      setKeyChecking,
      keyStatus,
      setKeyStatus,
      proxyUrl,
      setProxyUrl,
      proxyPassword,
      setProxyPassword,
      legacyMode,
      setLegacyMode,
      setProxyForTools,
      rememberProxySecrets,
      setRememberProxySecrets,
      pingLoading,
      pingStatus,
      pingError,
      proxyLoading,
      profiles,
      setProfiles,
      profileId,
      setProfileId,
      profileFileRef,
      saveStatus,
      geminiModels,
      geminiLoading,
      refreshGeminiModels,
      updateSetting,
      loadOpenRouterModels,
      filteredOpenRouterModels,
      selectProfile,
      proxyModelOptions,
      aiStudioModels,
      aiStudioLoading, aiStudioThinking, loadAiStudioThinking,
      loadProxyModels,
      invalidateProxyCatalog,
      pingProxy,
      loadAiStudioModels,
      clearAiStudioModels,
      aiStudioStatus,
      aiStudioVisible,
      aiStudioVisibilityBusy,
      changeAiStudioVisibility,
      geminiWebModels,geminiWebThinkingLevels,geminiWebLoading,geminiWebStatus,geminiWebVisible,geminiWebVisibilityBusy,loadGeminiWebModels,clearGeminiWebModels,changeGeminiWebVisibility,geminiWebLog,geminiWebLogOpen,setGeminiWebLogOpen,refreshGeminiWebLog,clearGeminiWebLog,
      applySettings,
    } = useConnectionSettings({ ...dependencies, react });

    const [activeApiTab, setActiveApiTab] = react.useState('main');
    const [isOptionsOpen, setIsOptionsOpen] = react.useState(false);
    const [profileDialogMode, setProfileDialogMode] = react.useState(null);
    const [profileNameInput, setProfileNameInput] = react.useState('');
    const menuRef = react.useRef(null);

    if (typeof react.useEffect === 'function') {
      react.useEffect(() => {
        if (!isOptionsOpen) return;
        const onOutside = event => {
          if (menuRef.current && !menuRef.current.contains(event.target)) setIsOptionsOpen(false);
        };
        const onKey = event => {
          if (event.key === 'Escape') setIsOptionsOpen(false);
        };
        document.addEventListener('mousedown', onOutside);
        document.addEventListener('keydown', onKey);
        return () => {
          document.removeEventListener('mousedown', onOutside);
          document.removeEventListener('keydown', onKey);
        };
      }, [isOptionsOpen]);
    }

    const isAuxTab = activeApiTab === 'aux';
    const auxUseMain = settings.aux_use_main ?? true;
    const activeProvider = isAuxTab
      ? (auxUseMain ? settings.source : (settings.aux_source || settings.source || 'gemini'))
      : (settings.source || 'gemini');

    const webProfileKey=isAuxTab?'gemini_web_tool_profile_id':'gemini_web_profile_id';
    const webThinkingKey=isAuxTab?'gemini_web_tool_thinking':'gemini_web_thinking';
    const webModeKey=isAuxTab?'gemini_web_tool_mode':'gemini_web_mode';
    const webMode=normalizeGeminiWebMode(settings[webModeKey]);
    const activeProfileId = activeProvider==='gemini_web'?(settings[webProfileKey]||''):isAuxTab ? (settings.aux_profile_id || profileId || '') : (profileId || '');
    const providerProfiles = (profiles || []).filter(profile => (profile.provider || 'proxy') === activeProvider);
    const selectedProfile = providerProfiles.find(profile => profile.id === activeProfileId) || null;

    const handleProviderChange = nextProvider => {
      if (isAuxTab) {
        updateSetting('aux_source', nextProvider);
        updateSetting('aux_use_main', false);
        setProxyForTools(nextProvider === 'proxy');
      } else {
        updateSetting('source', nextProvider);
      }
    };

    const getActiveModelValue = () => {
      if (isAuxTab) {
        if (activeProvider === 'gemini') return settings.aux_gemini_model || settings.gemini_model || '';
        if (activeProvider === 'openrouter') return settings.aux_openrouter_model || settings.openrouter_model || '';
        if (activeProvider === 'proxy') return settings.proxy_tool_model || settings.proxy_model || '';
        if(activeProvider==='gemini_web')return settings.gemini_web_tool_model||'auto';
        return settings.aistudio_tool_model || settings.aistudio_model || '';
      }
      if (activeProvider === 'gemini') return settings.gemini_model || '';
      if (activeProvider === 'openrouter') return settings.openrouter_model || '';
      if (activeProvider === 'proxy') return settings.proxy_model || '';
      if(activeProvider==='gemini_web')return settings.gemini_web_model||'auto';
      return settings.aistudio_model || '';
    };

    const studioModelKey=aiStudioModelKey(activeProvider==='aistudio'?getActiveModelValue():undefined);
    const studioThinking=aiStudioThinking?.[studioModelKey];
    const studioThinkingKey=isAuxTab?'aistudio_tool_thinking':'aistudio_thinking';
    if (typeof react.useEffect==='function') react.useEffect(()=>{
      if(activeProvider!=='aistudio'||aiStudioLoading||!loadAiStudioThinking)return;
      const timer=setTimeout(()=>loadAiStudioThinking(studioModelKey),300);
      return()=>clearTimeout(timer);
    },[activeProvider,studioModelKey,aiStudioLoading]);
    const handleModelChange = nextModel => {
      if (isAuxTab) {
        if (activeProvider === 'gemini') updateSetting('aux_gemini_model', nextModel);
        else if (activeProvider === 'openrouter') updateSetting('aux_openrouter_model', nextModel);
        else if (activeProvider === 'proxy') updateSetting('proxy_tool_model', nextModel);
        else if(activeProvider==='gemini_web')updateSetting('gemini_web_tool_model',nextModel);
        else updateSetting('aistudio_tool_model', nextModel);
      } else {
        if (activeProvider === 'gemini') updateSetting('gemini_model', nextModel);
        else if (activeProvider === 'openrouter') updateSetting('openrouter_model', nextModel);
        else if (activeProvider === 'proxy') updateSetting('proxy_model', nextModel);
        else if(activeProvider==='gemini_web')updateSetting('gemini_web_model',nextModel);
        else updateSetting('aistudio_model', nextModel);
      }
    };

    const { handleSelectSavedProfile, handleConfirmProfileDialog, handleDeleteProfile, handleExportProfiles, handleImportProfiles } = buildConnectionProfileActions({ activeProvider, updateSetting, webProfileKey, profiles, handleModelChange, webThinkingKey, webModeKey, isAuxTab, setProfileId, selectProfile, setUseDefaultGeminiKey, setGeminiKeysText, setOpenRouterKey, proxyUrl, proxyPassword, legacyMode, settings, useDefaultGeminiKey, geminiKeysText, openRouterKey, getActiveModelValue, webMode, profileNameInput, showToast, profileDialogMode, setProfiles, saveProfiles, selectedProfile, setProfileDialogMode, profileId, providerProfiles });

    const handleLoadModels = async () => {
      if (activeProvider === 'gemini') {
        let apiKey = useDefaultGeminiKey ? connections.getGeminiCatalogKeyForEnvironment() : undefined;
        if (!useDefaultGeminiKey) {
          const keys = geminiKeysText.split('\n').map(key => key.trim()).filter(Boolean);
          if (!keys.length) {
            showToast('Vui lòng nhập API Key.', 'warning');
            return;
          }
          apiKey = keys[0];
        }
        try {
          const models = await refreshGeminiModels(apiKey);
          showToast(`Đã tải ${models.length} mô hình từ Google Gemini.`, 'success');
        } catch (err) {
          showToast(`Lỗi tải mô hình: ${err instanceof Error ? err.message : String(err)}`, 'error');
        }
      } else if (activeProvider === 'openrouter') {
        await loadOpenRouterModels();
      } else if (activeProvider === 'proxy') {
        await loadProxyModels();
      } else if (activeProvider === 'aistudio') {
        await loadAiStudioModels();
      }else if(activeProvider==='gemini_web'){await loadGeminiWebModels(webMode);}
    };

    const handleCheckOpenRouterKey = async () => {
      if (!openRouterKey) return;
      setKeyChecking(true);
      setKeyStatus('idle');
      try {
        const res = await request('https://openrouter.ai/api/v1/auth/key', {
          method: 'GET',
          headers: { Authorization: `Bearer ${openRouterKey}` },
        });
        if (!res.ok) throw new Error('Invalid API Key');
        setKeyStatus('success');
        if (!openRouterModels?.length) loadOpenRouterModels();
      } catch {
        setKeyStatus('error');
      } finally {
        setKeyChecking(false);
      }
    };

    const isModelsLoading = activeProvider === 'gemini'
      ? geminiLoading
      : activeProvider === 'openrouter'
        ? openRouterLoading
        : activeProvider === 'proxy'
          ? proxyLoading
          : activeProvider==='gemini_web'?geminiWebLoading:aiStudioLoading;

    const activeModelValue = getActiveModelValue();
    const modelTestButton = dependencies.testModel ? jsxRuntime.jsx(ModelTestButton, {
      target: buildProbeTarget({
        provider: activeProvider,
        model: activeModelValue,
        useDefaultGeminiKey,
        geminiKeysText,
        openRouterKey,
        proxy: { url: proxyUrl, password: proxyPassword, legacyMode, protocol: settings.proxy_protocol },
        connections,
      }),
      testModel: dependencies.testModel,
      notify: showToast,
    }) : undefined;

    const runMenuAction = action => {
      setIsOptionsOpen(false);
      return action();
    };

    const { renderProviderInputs, renderModelSelector } = buildConnectionProviderFields({ jsxRuntime, activeProvider, TextInput, ToggleSwitch, ChoiceSelect, proxyUrl, invalidateProxyCatalog, setProxyPassword, setProxyUrl, proxyPassword, settings, updateSetting, pingStatus, pingError, useDefaultGeminiKey, setUseDefaultGeminiKey, geminiKeysText, setGeminiKeysText, openRouterKey, setOpenRouterKey, freeOnly, setFreeOnly, keyStatus, geminiWebVisibilityBusy, changeGeminiWebVisibility, geminiWebVisible, geminiWebStatus, showToast, aiStudioVisible, aiStudioVisibilityBusy, changeAiStudioVisibility, aiStudioStatus, SearchableSelect, activeModelValue, handleModelChange, geminiModels, geminiLoading, modelTestButton, filteredOpenRouterModels, openRouterLoading, ModelSelect, proxyModelOptions, geminiWebModels, webMode, geminiWebLoading, aiStudioModels, defaultGeminiModels });

    const directFetchEnabled = settings.directFetchBypass ?? true;

    return jsxRuntime.jsxs('div', {
      className: 'bg-slate-800/50 p-5 rounded-xl shadow-lg max-w-3xl mx-auto space-y-5',
      children: [
        jsxRuntime.jsx('h2', {
          className: 'text-xl font-bold text-slate-100',
          children: 'Thiết lập API',
        }),
        jsxRuntime.jsxs('div', {
          role: 'tablist',
          'aria-label': 'Chọn loại API',
          className: 'flex gap-1 p-1 bg-slate-900 rounded-lg',
          children: [
            jsxRuntime.jsx('button', {
              id: 'api-tab-main',
              type: 'button',
              role: 'tab',
              'aria-selected': !isAuxTab ? 'true' : 'false',
              'aria-controls': 'api-tabpanel-main',
              onClick: () => setActiveApiTab('main'),
              className: 'flex-1 py-2 text-sm font-semibold rounded-md ' + (!isAuxTab ? 'bg-sky-600 text-white' : 'text-slate-300 hover:bg-slate-800'),
              children: 'API chính',
            }),
            jsxRuntime.jsx('button', {
              id: 'api-tab-aux',
              type: 'button',
              role: 'tab',
              'aria-selected': isAuxTab ? 'true' : 'false',
              'aria-controls': 'api-tabpanel-aux',
              onClick: () => setActiveApiTab('aux'),
              className: 'flex-1 py-2 text-sm font-semibold rounded-md ' + (isAuxTab ? 'bg-sky-600 text-white' : 'text-slate-300 hover:bg-slate-800'),
              children: 'API phụ',
            }),
          ],
        }),
        jsxRuntime.jsxs('div', {
          id: `api-tabpanel-${activeApiTab}`,
          role: 'tabpanel',
          'aria-labelledby': `api-tab-${activeApiTab}`,
          className: 'space-y-4',
          children: [
            jsxRuntime.jsx('h3', {
              className: 'text-lg font-bold text-sky-400',
              children: isAuxTab ? 'API phụ' : 'API chính',
            }),
            isAuxTab && jsxRuntime.jsx(ToggleSwitch, {
              label: 'Dùng chung nhà cung cấp với API chính',
              checked: auxUseMain,
              onChange: enabled => {
                updateSetting('aux_use_main', enabled);
                if (!enabled && !settings.aux_source) updateSetting('aux_source', settings.source || 'gemini');
              },
            }),
            jsxRuntime.jsxs('div', {
              className: 'flex items-center gap-3',
              children: [
                jsxRuntime.jsx(ChoiceSelect, {
                  'aria-label': isAuxTab ? 'Nhà cung cấp API phụ' : 'Nhà cung cấp API chính',
                  value: activeProvider,
                  disabled: isAuxTab && auxUseMain,
                  onChange: event => handleProviderChange(event.target.value),
                  className: 'flex-grow min-w-0 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500 disabled:opacity-50',
                  children: PROVIDERS.map(item => jsxRuntime.jsx('option', {
                    value: item.value,
                    children: item.label,
                  }, item.value)),
                }),
                jsxRuntime.jsxs('div', {
                  ref: menuRef,
                  className: 'relative flex-shrink-0',
                  children: [
                    jsxRuntime.jsx('button', {
                      type: 'button',
                      'aria-haspopup': 'menu',
                      'aria-expanded': isOptionsOpen ? 'true' : 'false',
                      onClick: () => setIsOptionsOpen(open => !open),
                      className: 'px-3.5 py-2.5 bg-slate-700 hover:bg-slate-600 text-slate-100 text-sm font-semibold rounded-lg border border-slate-600',
                      children: 'Tùy chọn khác',
                    }),
                    renderConnectionOptionsMenu({ jsxRuntime, isOptionsOpen, runMenuAction, activeProvider, selectedProfile, providerProfiles, setProfileNameInput, setProfileDialogMode, handleDeleteProfile, handleExportProfiles, profileFileRef, aiStudioVisibilityBusy, changeAiStudioVisibility, aiStudioVisible, clearAiStudioModels, aiStudioLoading, geminiWebVisibilityBusy, changeGeminiWebVisibility, geminiWebVisible, geminiWebLoading, clearGeminiWebModels, webMode, refreshGeminiWebLog, isAuxTab, auxUseMain, handleLoadModels, isModelsLoading, pingLoading, pingProxy, handleCheckOpenRouterKey, keyChecking, openRouterKey, updateSetting, directFetchEnabled, proxyPersistence, rememberProxySecrets, setRememberProxySecrets, showToast, invalidateProxyCatalog, setLegacyMode, legacyMode, proxyUrl }),
                  ],
                }),
              ],
            }),
            jsxRuntime.jsxs(ChoiceSelect, {
              'aria-label': 'Chọn cấu hình đã lưu',
              value: activeProfileId,
              disabled: isAuxTab && auxUseMain,
              onChange: event => handleSelectSavedProfile(event.target.value),
              className: 'w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2.5 text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500 disabled:opacity-50',
              children: [
                jsxRuntime.jsx('option', { value: '', children: '-- Chọn cấu hình đã lưu --' }),
                providerProfiles.map(profile => jsxRuntime.jsx('option', {
                  value: profile.id,
                  children: profile.name,
                }, profile.id)),
              ],
            }),
            jsxRuntime.jsx('input', {
              ref: profileFileRef,
              type: 'file',
              'aria-label': 'Nhập tệp cấu hình API JSON',
              accept: '.json',
              hidden: true,
              onChange: handleImportProfiles,
            }),
            (!(isAuxTab && auxUseMain)||activeProvider==='gemini_web') && renderProviderInputs(),
            jsxRuntime.jsxs('div', {
              className: 'space-y-3',
              children: [
                jsxRuntime.jsx('button', {
                  type: 'button',
                  disabled: isModelsLoading,
                  onClick: handleLoadModels,
                  className: 'w-full py-2.5 px-4 bg-slate-700 hover:bg-slate-600 text-sky-300 font-semibold text-sm rounded-lg border border-slate-600 disabled:opacity-50 flex items-center justify-center gap-2',
                  children: isModelsLoading
                    ? jsxRuntime.jsx(LoadingIndicator, { message: 'Đang tải mô hình...' })
                    : 'Tải mô hình',
                }),
                activeProvider==='gemini_web'&&jsxRuntime.jsx(SearchableSelect,{label:'Chế độ trên trang Gemini Web',value:webMode,options:GEMINI_WEB_MODES,onChange:event=>{const mode=normalizeGeminiWebMode(event.target.value);if(mode!==webMode){updateSetting(webModeKey,mode);handleModelChange('auto');updateSetting(webThinkingKey,'default');}}}),
                renderModelSelector(),
                activeProvider==='gemini_web'&&(()=>{const detected=geminiWebThinkingLevels?.[webMode];const options=Array.isArray(detected)?(detected.length?[DEFAULT_GEMINI_WEB_THINKING,...detected]:[]):(webMode==='task'?[]:GEMINI_WEB_THINKING_LEVELS);if(!options.length)return null;const current=settings[webThinkingKey]||'default';const safeValue=options.some(option=>option.value===current)?current:'default';return jsxRuntime.jsx(SearchableSelect,{label:'Mức suy nghĩ Gemini Web',value:safeValue,options,onChange:event=>updateSetting(webThinkingKey,event.target.value)});})(),
                activeProvider === 'aistudio' && (() => {
                  const options=aiStudioThinkingOptions(studioThinking?.options);
                  const current=resolveAiStudioThinking(settings,studioModelKey,isAuxTab);
                  const safeValue=options.some(option=>option.value===current)?current:'default';
                  const loading=studioThinking?.status==='loading'||aiStudioLoading;
                  return jsxRuntime.jsxs('div',{className:'space-y-2',children:[
                    options.length?jsxRuntime.jsx(SearchableSelect,{
                      label:isAuxTab?'Mức suy nghĩ API phụ':'Mức suy nghĩ API chính',
                      value:safeValue, options,
                      onChange:event=>updateSetting(studioThinkingKey,event.target.value),
                    }):jsxRuntime.jsx('p',{className:'text-xs text-slate-400',role:'status',children:loading?'Đang đọc mức suy nghĩ theo model…':'Chưa có danh sách mức suy nghĩ khả dụng; dùng mặc định của AI Studio.'}),
                    jsxRuntime.jsx('button',{type:'button',disabled:loading,onClick:()=>loadAiStudioThinking?.(studioModelKey,true),className:'text-xs text-sky-300 disabled:opacity-50',children:'Làm mới mức suy nghĩ'}),
                  ]});
                })(),
              ],
            }),
            jsxRuntime.jsxs('div', {
              className: 'flex justify-end items-center gap-4 pt-4 border-t border-slate-700',
              children: [
                saveStatus === 'saved' && jsxRuntime.jsx('span', {
                  className: 'text-sm text-green-400 font-bold',
                  children: 'Đã lưu!',
                }),
                saveStatus === 'error' && jsxRuntime.jsx('span', {
                  className: 'text-sm text-red-400 font-bold',
                  children: 'Lỗi khi lưu!',
                }),
                jsxRuntime.jsx('button', {
                  type: 'button',
                  onClick: applySettings,
                  className: 'bg-sky-600 hover:bg-sky-700 text-white font-bold py-2.5 px-8 rounded-lg shadow-lg',
                  children: 'Áp dụng',
                }),
              ],
            }),
          ],
        }),
        profileDialogMode && jsxRuntime.jsx('div', {
          className: 'fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4',
          onClick: () => setProfileDialogMode(null),
          children: jsxRuntime.jsxs('div', {
            role: 'dialog',
            'aria-modal': 'true',
            'aria-label': profileDialogMode === 'save' ? 'Lưu cấu hình API' : 'Đổi tên cấu hình API',
            className: 'w-full max-w-sm bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-5 space-y-4',
            onClick: event => event.stopPropagation(),
            children: [
              jsxRuntime.jsx('h3', {
                className: 'text-lg font-bold text-slate-100',
                children: profileDialogMode === 'save' ? 'Lưu cấu hình API' : 'Đổi tên cấu hình API',
              }),
              jsxRuntime.jsx('input', {
                type: 'text',
                'aria-label': 'Tên cấu hình',
                value: profileNameInput,
                onChange: event => setProfileNameInput(event.target.value),
                placeholder: 'Nhập tên cấu hình...',
                className: 'w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-sm text-slate-100',
              }),
              jsxRuntime.jsxs('div', {
                className: 'flex justify-end gap-2',
                children: [
                  jsxRuntime.jsx('button', {
                    type: 'button',
                    onClick: () => setProfileDialogMode(null),
                    className: 'px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 text-sm font-semibold',
                    children: 'Hủy',
                  }),
                  jsxRuntime.jsx('button', {
                    type: 'button',
                    onClick: handleConfirmProfileDialog,
                    className: 'px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold',
                    children: 'Đồng ý',
                  }),
                ],
              }),
            ],
          }),
        }),
      ],
    });
  };
}
