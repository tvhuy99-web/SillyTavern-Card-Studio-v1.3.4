export function renderConnectionOptionsMenu({ jsxRuntime, isOptionsOpen, runMenuAction, activeProvider, selectedProfile, providerProfiles, setProfileNameInput, setProfileDialogMode, handleDeleteProfile, handleExportProfiles, profileFileRef, aiStudioVisibilityBusy, changeAiStudioVisibility, aiStudioVisible, clearAiStudioModels, aiStudioLoading, geminiWebVisibilityBusy, changeGeminiWebVisibility, geminiWebVisible, geminiWebLoading, clearGeminiWebModels, webMode, refreshGeminiWebLog, isAuxTab, auxUseMain, handleLoadModels, isModelsLoading, pingLoading, pingProxy, handleCheckOpenRouterKey, keyChecking, openRouterKey, updateSetting, directFetchEnabled, proxyPersistence, rememberProxySecrets, setRememberProxySecrets, showToast, invalidateProxyCatalog, setLegacyMode, legacyMode, proxyUrl }) {
  return isOptionsOpen && jsxRuntime.jsxs('div', {
                      role: 'menu',
                      'aria-label': 'Tùy chọn cấu hình API',
                      className: 'absolute right-0 mt-2 w-64 bg-slate-900 border border-slate-700 rounded-xl shadow-xl py-1.5 z-30',
                      children: [
                        jsxRuntime.jsx('button', {
                          type: 'button',
                          role: 'menuitem',
                          onClick: () => runMenuAction(() => {
                            setProfileNameInput(selectedProfile?.name || '');
                            setProfileDialogMode('save');
                          }),
                          className: 'w-full text-left px-4 py-2.5 text-sm text-slate-200 hover:bg-slate-800',
                          children: 'Lưu',
                        }),
                        jsxRuntime.jsx('button', {
                          type: 'button',
                          role: 'menuitem',
                          disabled: !selectedProfile,
                          onClick: () => runMenuAction(() => {
                            setProfileNameInput(selectedProfile?.name || '');
                            setProfileDialogMode('rename');
                          }),
                          className: 'w-full text-left px-4 py-2.5 text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-40',
                          children: 'Đổi tên',
                        }),
                        jsxRuntime.jsx('button', {
                          type: 'button',
                          role: 'menuitem',
                          onClick: () => runMenuAction(() => profileFileRef.current?.click()),
                          className: 'w-full text-left px-4 py-2.5 text-sm text-slate-200 hover:bg-slate-800',
                          children: 'Nhập',
                        }),
                        jsxRuntime.jsx('button', {
                          type: 'button',
                          role: 'menuitem',
                          disabled: providerProfiles.length === 0,
                          onClick: () => runMenuAction(handleExportProfiles),
                          className: 'w-full text-left px-4 py-2.5 text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-40',
                          children: 'Xuất',
                        }),
                        jsxRuntime.jsx('button', {
                          type: 'button',
                          role: 'menuitem',
                          disabled: !selectedProfile,
                          onClick: () => runMenuAction(handleDeleteProfile),
                          className: 'w-full text-left px-4 py-2.5 text-sm text-red-400 hover:bg-red-950/60 disabled:opacity-40',
                          children: 'Xóa',
                        }),
                        jsxRuntime.jsx('button', {
                          type: 'button',
                          role: 'menuitem',
                          onClick: () => runMenuAction(() => updateSetting('directFetchBypass', !directFetchEnabled)),
                          className: 'w-full text-left px-4 py-2.5 text-sm text-sky-300 hover:bg-slate-800 border-t border-slate-800',
                          children: `Tự động Kết nối Trực tiếp: ${directFetchEnabled ? 'BẬT' : 'TẮT'}`,
                        }),
                        activeProvider === 'openrouter' && jsxRuntime.jsx('button', {
                          type: 'button',
                          role: 'menuitem',
                          disabled: keyChecking || !openRouterKey,
                          onClick: () => runMenuAction(handleCheckOpenRouterKey),
                          className: 'w-full text-left px-4 py-2.5 text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-40',
                          children: keyChecking ? 'Đang kiểm tra Key...' : 'Kiểm tra API Key',
                        }),
                        activeProvider === 'proxy' && jsxRuntime.jsx('button', {
                          type: 'button',
                          role: 'menuitem',
                          onClick: () => runMenuAction(() => {
                            try {
                              proxyPersistence.setRememberSecrets(!rememberProxySecrets);
                              setRememberProxySecrets(!rememberProxySecrets);
                            } catch {
                              showToast('Không thể lưu tùy chọn ghi nhớ Proxy.', 'error');
                            }
                          }),
                          className: 'w-full text-left px-4 py-2.5 text-sm text-slate-200 hover:bg-slate-800',
                          children: `Ghi nhớ Password / Key: ${rememberProxySecrets ? 'BẬT' : 'TẮT'}`,
                        }),
                        activeProvider === 'proxy' && jsxRuntime.jsx('button', {
                          type: 'button',
                          role: 'menuitem',
                          onClick: () => runMenuAction(() => {
                            invalidateProxyCatalog();
                            setLegacyMode(!legacyMode);
                          }),
                          className: 'w-full text-left px-4 py-2.5 text-sm text-slate-200 hover:bg-slate-800',
                          children: `Chế độ tương thích (Legacy): ${legacyMode ? 'BẬT' : 'TẮT'}`,
                        }),
                        activeProvider === 'proxy' && jsxRuntime.jsx('button', {
                          type: 'button',
                          role: 'menuitem',
                          disabled: pingLoading || !proxyUrl.trim(),
                          onClick: () => runMenuAction(pingProxy),
                          className: 'w-full text-left px-4 py-2.5 text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-40',
                          children: pingLoading ? 'Đang kiểm tra kết nối...' : 'Kiểm tra kết nối (Ping)',
                        }),
                        activeProvider==='gemini_web'&&jsxRuntime.jsx('button',{type:'button',role:'menuitem',disabled:geminiWebVisibilityBusy,onClick:()=>runMenuAction(()=>changeGeminiWebVisibility(!geminiWebVisible)),className:'w-full text-left px-4 py-2.5 text-sm text-slate-200 hover:bg-slate-800',children:'Hiển thị trang Gemini Web: '+(geminiWebVisible?'BẬT':'TẮT')}),
                        activeProvider==='gemini_web'&&jsxRuntime.jsx('button',{type:'button',role:'menuitem',disabled:geminiWebLoading,onClick:()=>runMenuAction(()=>clearGeminiWebModels(webMode)),className:'w-full text-left px-4 py-2.5 text-sm text-red-400 hover:bg-red-950/60',children:'Xóa danh sách model chế độ đang chọn'}),
                        activeProvider === 'aistudio' && jsxRuntime.jsx('button', {
                          type: 'button',
                          role: 'menuitem',
                          disabled: aiStudioVisibilityBusy,
                          onClick: () => runMenuAction(() => changeAiStudioVisibility(!aiStudioVisible)),
                          className: 'w-full text-left px-4 py-2.5 text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-40',
                          children: `Hiển thị trang AI Studio: ${aiStudioVisible ? 'BẬT' : 'TẮT'}`,
                        }),
                        activeProvider === 'aistudio' && jsxRuntime.jsx('button', {
                          type: 'button',
                          role: 'menuitem',
                          onClick: () => runMenuAction(clearAiStudioModels),
                          className: 'w-full text-left px-4 py-2.5 text-sm text-red-400 hover:bg-red-950/60',
                          children: 'Xóa danh sách model AI Studio',
                        }),
                      ],
                    });
}
