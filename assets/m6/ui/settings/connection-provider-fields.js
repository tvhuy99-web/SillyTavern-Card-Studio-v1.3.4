import { openAiStudioSession } from '../../../m4/providers/aistudio/text.js';
import { DEFAULT_GEMINI_WEB_MODEL } from '../../../m4/providers/gemini-web/text.js';

export function buildConnectionProviderFields({ jsxRuntime, activeProvider, TextInput, ToggleSwitch, ChoiceSelect, proxyUrl, invalidateProxyCatalog, setProxyPassword, setProxyUrl, proxyPassword, settings, updateSetting, pingStatus, pingError, useDefaultGeminiKey, setUseDefaultGeminiKey, geminiKeysText, setGeminiKeysText, openRouterKey, setOpenRouterKey, freeOnly, setFreeOnly, keyStatus, geminiWebVisibilityBusy, changeGeminiWebVisibility, geminiWebVisible, geminiWebStatus, showToast, aiStudioVisible, aiStudioVisibilityBusy, changeAiStudioVisibility, aiStudioStatus, SearchableSelect, activeModelValue, handleModelChange, geminiModels, geminiLoading, modelTestButton, filteredOpenRouterModels, openRouterLoading, ModelSelect, proxyModelOptions, geminiWebModels, webMode, geminiWebLoading, aiStudioModels, defaultGeminiModels }) {
    const renderProviderInputs = () => {
      if (activeProvider === 'proxy') {
        return jsxRuntime.jsxs('div', {
          className: 'space-y-4 bg-slate-900/50 p-4 rounded-lg border border-slate-700',
          children: [
            jsxRuntime.jsx(TextInput, {
              label: 'Proxy URL',
              value: proxyUrl,
              onChange: event => {
                invalidateProxyCatalog();
                if (event.target.value.trim() !== proxyUrl.trim()) setProxyPassword('');
                setProxyUrl(event.target.value);
              },
              placeholder: 'https://your-proxy.example/v1',
            }),
            jsxRuntime.jsx(TextInput, {
              label: 'Password / Key',
              type: 'password',
              value: proxyPassword,
              onChange: event => {
                invalidateProxyCatalog();
                setProxyPassword(event.target.value);
              },
              placeholder: 'Nhập API Key hoặc mật khẩu Proxy...',
            }),
            jsxRuntime.jsxs('div', {
              children: [
                jsxRuntime.jsx('label', {
                  'aria-hidden': 'true',
                  className: 'block text-sm font-medium text-slate-300 mb-1',
                  children: 'Giao thức Proxy',
                }),
                jsxRuntime.jsxs(ChoiceSelect, {
                  'aria-label': 'Giao thức Proxy',
                  value: settings.proxy_protocol || 'openai',
                  onChange: event => updateSetting('proxy_protocol', event.target.value),
                  className: 'w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-sm text-slate-100',
                  children: [
                    jsxRuntime.jsx('option', { value: 'openai', children: 'Chuẩn OpenAI' }),
                    jsxRuntime.jsx('option', { value: 'google_native', children: 'Google Native' }),
                  ],
                }),
              ],
            }),
            pingStatus === 'success' && jsxRuntime.jsx('p', {
              className: 'text-xs text-emerald-400',
              children: 'Kết nối Proxy thành công.',
            }),
            pingStatus === 'error' && jsxRuntime.jsx('p', {
              className: 'text-xs text-red-400',
              children: `Lỗi kiểm tra Proxy: ${pingError}`,
            }),
          ],
        });
      }

      if (activeProvider === 'gemini') {
        return jsxRuntime.jsxs('div', {
          className: 'space-y-4 bg-slate-900/50 p-4 rounded-lg border border-slate-700',
          children: [
            jsxRuntime.jsx(ToggleSwitch, {
              label: 'Sử dụng API Key mặc định',
              checked: useDefaultGeminiKey,
              onChange: setUseDefaultGeminiKey,
            }),
            !useDefaultGeminiKey && jsxRuntime.jsxs('div', {
              children: [
                jsxRuntime.jsx('label', {
                  'aria-hidden': 'true',
                  className: 'block text-sm font-medium text-slate-300 mb-1',
                  children: 'Gemini API Key (mỗi dòng 1 key)',
                }),
                jsxRuntime.jsx('textarea', {
                  'aria-label': 'Gemini API Key',
                  rows: 3,
                  value: geminiKeysText,
                  onChange: event => setGeminiKeysText(event.target.value),
                  placeholder: 'AIza...',
                  className: 'w-full bg-slate-800 border border-slate-600 rounded-lg p-2.5 text-sm font-mono text-slate-100',
                }),
              ],
            }),
          ],
        });
      }

      if (activeProvider === 'openrouter') {
        return jsxRuntime.jsxs('div', {
          className: 'space-y-4 bg-slate-900/50 p-4 rounded-lg border border-slate-700',
          children: [
            jsxRuntime.jsx(TextInput, {
              label: 'OpenRouter API Key',
              type: 'password',
              value: openRouterKey,
              onChange: event => setOpenRouterKey(event.target.value),
              placeholder: 'sk-or-...',
            }),
            jsxRuntime.jsx(ToggleSwitch, {
              label: 'Chỉ hiển thị mô hình miễn phí',
              checked: freeOnly,
              onChange: setFreeOnly,
            }),
            keyStatus === 'success' && jsxRuntime.jsx('p', {
              className: 'text-xs text-emerald-400',
              children: 'Key hợp lệ.',
            }),
            keyStatus === 'error' && jsxRuntime.jsx('p', {
              className: 'text-xs text-red-400',
              children: 'Key không hợp lệ.',
            }),
          ],
        });
      }

      if(activeProvider==='gemini_web')return jsxRuntime.jsxs('div',{
        className:'space-y-3 bg-slate-900/50 p-4 rounded-lg border border-slate-700',
        children:[
          jsxRuntime.jsx('button',{type:'button',disabled:geminiWebVisibilityBusy,onClick:()=>changeGeminiWebVisibility(true,true),className:'w-full rounded-lg bg-indigo-600 hover:bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white',children:'Mở Google / Gemini Web để đăng nhập'}),
          jsxRuntime.jsxs('label',{className:'flex items-center gap-3 rounded-lg border border-slate-600 bg-slate-900/60 p-3 cursor-pointer',children:[
            jsxRuntime.jsx('input',{type:'checkbox',checked:geminiWebVisible,disabled:geminiWebVisibilityBusy,onChange:event=>changeGeminiWebVisibility(event.target.checked),className:'h-5 w-5 accent-indigo-500','aria-label':'Hiển thị trang web Gemini'}),
            jsxRuntime.jsx('span',{className:'text-sm font-semibold text-slate-100',children:'Hiển thị trang web Gemini'})]}),
          geminiWebStatus&&jsxRuntime.jsx('p',{role:'status',className:'text-xs text-sky-300',children:geminiWebStatus})]
      });
      return jsxRuntime.jsxs('div', {
        className: 'space-y-3 bg-slate-900/50 p-4 rounded-lg border border-slate-700',
        children: [
          jsxRuntime.jsx('button', {
            type: 'button',
            onClick: async () => {
              try {
                await openAiStudioSession();
              } catch (error) {
                showToast('AI Studio: ' + (error?.message || String(error)), 'error');
              }
            },
            className: 'w-full rounded-lg bg-indigo-600 hover:bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white',
            children: 'Mở Google / AI Studio để đăng nhập',
          }),
          jsxRuntime.jsxs('label', {
            className: 'flex items-center gap-3 rounded-lg border border-slate-600 bg-slate-900/60 p-3 cursor-pointer',
            children: [
              jsxRuntime.jsx('input', {
                type: 'checkbox',
                checked: aiStudioVisible,
                disabled: aiStudioVisibilityBusy,
                onChange: event => changeAiStudioVisibility(event.target.checked),
                className: 'h-5 w-5 accent-indigo-500',
                'aria-label': 'Hiển thị trang web AI Studio',
              }),
              jsxRuntime.jsx('span', {
                className: 'text-sm font-semibold text-slate-100',
                'aria-hidden': 'true',
                children: 'Hiển thị trang web AI Studio',
              }),
            ],
          }),
          aiStudioStatus && jsxRuntime.jsx('p', {
            'data-sts-aistudio-model-status': true,
            className: 'text-xs ' + (aiStudioStatus.kind === 'error' ? 'text-red-400' : 'text-sky-300'),
            children: aiStudioStatus.message,
          }),
        ],
      });
    };

    const renderModelSelector = () => {
      if (activeProvider === 'gemini') {
        return jsxRuntime.jsx(SearchableSelect, {
          label: 'Chọn mô hình',
          value: activeModelValue,
          onChange: event => handleModelChange(event.target.value),
          options: (geminiModels || []).map(model => ({ value: model.id, label: model.name })),
          disabled: geminiLoading,
          testButton: modelTestButton,
        });
      }
      if (activeProvider === 'openrouter') {
        return jsxRuntime.jsx(SearchableSelect, {
          label: 'Chọn mô hình',
          value: activeModelValue,
          onChange: event => handleModelChange(event.target.value),
          options: (filteredOpenRouterModels || []).map(model => ({ value: model.id, label: model.name || model.id })),
          disabled: openRouterLoading,
          testButton: modelTestButton,
        });
      }
      if (activeProvider === 'proxy') {
        return jsxRuntime.jsx(ModelSelect, {
          label: 'Chọn mô hình',
          value: activeModelValue,
          onChange: handleModelChange,
          options: proxyModelOptions || [],
          provider: 'proxy',
          testButton: modelTestButton,
        });
      }
      if(activeProvider==='gemini_web'){
        const options=[DEFAULT_GEMINI_WEB_MODEL,...(geminiWebModels?.[webMode]||[])];
        if(activeModelValue&&!options.some(model=>model.id===activeModelValue))options.push({id:activeModelValue,name:activeModelValue});
        return jsxRuntime.jsx(SearchableSelect,{label:'Model Gemini Web · '+(webMode==='task'?'Công việc':'Trò chuyện'),value:activeModelValue,onChange:event=>handleModelChange(event.target.value),options:options.map(model=>({value:model.id,label:model.name})),disabled:geminiWebLoading,testButton:modelTestButton});
      }
      const aiStudioOptions = (aiStudioModels?.length ? aiStudioModels : defaultGeminiModels || []).map(model => (
        typeof model === 'string' ? { id: model, name: model } : { id: model.id, name: model.name || model.id }
      ));
      return jsxRuntime.jsx(ModelSelect, {
        label: 'Chọn mô hình',
        value: activeModelValue,
        onChange: handleModelChange,
        options: aiStudioOptions,
        provider: 'aistudio',
        testButton: modelTestButton,
      });
    };

    return { renderProviderInputs, renderModelSelector };
}
