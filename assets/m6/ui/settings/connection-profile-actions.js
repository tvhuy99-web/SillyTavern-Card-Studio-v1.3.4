import { normalizeGeminiWebMode } from '../../../m4/providers/gemini-web/text.js';

export function buildConnectionProfileActions({ activeProvider, updateSetting, webProfileKey, profiles, handleModelChange, webThinkingKey, webModeKey, isAuxTab, setProfileId, selectProfile, setUseDefaultGeminiKey, setGeminiKeysText, setOpenRouterKey, proxyUrl, proxyPassword, legacyMode, settings, useDefaultGeminiKey, geminiKeysText, openRouterKey, getActiveModelValue, webMode, profileNameInput, showToast, profileDialogMode, setProfiles, saveProfiles, selectedProfile, setProfileDialogMode, profileId, providerProfiles }) {
    const handleSelectSavedProfile = id => {
      if(activeProvider==='gemini_web'){
        updateSetting(webProfileKey,id);
        const matched=(profiles||[]).find(profile=>profile.id===id&&profile.provider==='gemini_web');
        if(matched){handleModelChange(matched.chatModel||'auto');updateSetting(webThinkingKey,matched.thinkingLevel||'default');updateSetting(webModeKey,normalizeGeminiWebMode(matched.webMode));}
        return;
      }
      if (isAuxTab) updateSetting('aux_profile_id', id);
      if (!id) {
        if (!isAuxTab) setProfileId('');
        return;
      }
      const matched = (profiles || []).find(profile => profile.id === id);
      if (!matched) return;
      const pType = matched.provider || 'proxy';
      if (pType === 'proxy') {
        return selectProfile(id);
      } else if (pType === 'gemini') {
        setProfileId(id);
        if (typeof matched.useDefaultGeminiKey === 'boolean') setUseDefaultGeminiKey(matched.useDefaultGeminiKey);
        if (typeof matched.geminiKeysText === 'string') setGeminiKeysText(matched.geminiKeysText);
        if (matched.chatModel) handleModelChange(matched.chatModel);
      } else if (pType === 'openrouter') {
        setProfileId(id);
        if (typeof matched.openRouterKey === 'string') setOpenRouterKey(matched.openRouterKey);
        if (matched.chatModel) handleModelChange(matched.chatModel);
      } else if (pType === 'aistudio') {
        setProfileId(id);
        if (matched.chatModel) handleModelChange(matched.chatModel);
      }
    };

    const buildCurrentProfileRecord = (id, name) => ({
      id,
      name,
      provider: activeProvider,
      url: activeProvider === 'proxy' ? proxyUrl : '',
      password: activeProvider === 'proxy' ? proxyPassword : '',
      legacyMode: activeProvider === 'proxy' ? legacyMode : false,
      protocol: activeProvider === 'proxy' ? (settings.proxy_protocol || 'openai') : undefined,
      useDefaultGeminiKey: activeProvider === 'gemini' ? useDefaultGeminiKey : undefined,
      geminiKeysText: activeProvider === 'gemini' ? geminiKeysText : undefined,
      openRouterKey: activeProvider === 'openrouter' ? openRouterKey : undefined,
      chatModel: getActiveModelValue(),
      toolModel: activeProvider==='gemini_web'?getActiveModelValue():settings.proxy_tool_model || getActiveModelValue(),
      thinkingLevel:activeProvider==='gemini_web'?(settings[webThinkingKey]||'default'):undefined,
      webMode:activeProvider==='gemini_web'?webMode:undefined,
      proxyForTools: activeProvider === 'proxy' && isAuxTab,
    });

    const handleConfirmProfileDialog = () => {
      const cleanName = profileNameInput.trim();
      if (!cleanName) {
        showToast('Tên cấu hình không được để trống.', 'error');
        return;
      }
      if (profileDialogMode === 'save') {
        const nextId = `profile_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const record = buildCurrentProfileRecord(nextId, cleanName);
        const nextProfiles = [...(profiles || []), record];
        setProfiles(nextProfiles);
        saveProfiles(nextProfiles);
        if(activeProvider==='gemini_web')updateSetting(webProfileKey,nextId);
        else {setProfileId(nextId);if(isAuxTab)updateSetting('aux_profile_id',nextId);}
        showToast(`Đã lưu cấu hình "${cleanName}".`, 'success');
      } else if (profileDialogMode === 'rename' && selectedProfile) {
        const nextProfiles = (profiles || []).map(profile => (
          profile.id === selectedProfile.id ? { ...profile, name: cleanName } : profile
        ));
        setProfiles(nextProfiles);
        saveProfiles(nextProfiles);
        showToast(`Đã đổi tên cấu hình thành "${cleanName}".`, 'success');
      }
      setProfileDialogMode(null);
    };

    const handleDeleteProfile = () => {
      if (!selectedProfile) return;
      if (!window.confirm(`Xóa cấu hình "${selectedProfile.name}"?`)) return;
      const nextProfiles = (profiles || []).filter(profile => profile.id !== selectedProfile.id);
      setProfiles(nextProfiles);
      saveProfiles(nextProfiles);
      if (profileId === selectedProfile.id) setProfileId('');
      if (settings.aux_profile_id === selectedProfile.id) updateSetting('aux_profile_id', '');
      for(const key of ['gemini_web_profile_id','gemini_web_tool_profile_id'])if(settings[key]===selectedProfile.id)updateSetting(key,'');
      showToast(`Đã xóa cấu hình "${selectedProfile.name}".`, 'info');
    };

    const handleExportProfiles = () => {
      try {
        const exportList = selectedProfile ? [selectedProfile] : providerProfiles;
        const json = JSON.stringify(exportList, null, 2);
        const url = 'data:text/json;charset=utf-8,' + encodeURIComponent(json);
        const anchor = document.createElement('a');
        anchor.setAttribute('href', url);
        anchor.setAttribute('download', `api_config_${activeProvider}.json`);
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        showToast('Đã xuất cấu hình API.', 'success');
      } catch {
        showToast('Không thể xuất cấu hình API.', 'error');
      }
    };

    const handleImportProfiles = async event => {
      const file = event.target.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        const imported = Array.isArray(parsed) ? parsed : [parsed];
        const valid = imported.filter(item => item && typeof item === 'object' && typeof item.name === 'string' && item.name.trim()).map((item, idx) => ({
          ...item,
          id: item.id || `imported_${Date.now()}_${idx}`,
          provider: item.provider || activeProvider,
        }));
        if (!valid.length) throw new Error('Tệp cấu hình không hợp lệ.');
        const existingIds = new Set((profiles || []).map(profile => profile.id));
        const merged = [...(profiles || []), ...valid.map(item => (
          existingIds.has(item.id) ? { ...item, id: `${item.id}_${Date.now()}` } : item
        ))];
        setProfiles(merged);
        saveProfiles(merged);
        showToast(`Đã nhập ${valid.length} cấu hình.`, 'success');
      } catch (err) {
        showToast(`Lỗi nhập cấu hình: ${err instanceof Error ? err.message : String(err)}`, 'error');
      } finally {
        event.target.value = '';
      }
    };

    return { handleSelectSavedProfile, handleConfirmProfileDialog, handleDeleteProfile, handleExportProfiles, handleImportProfiles };
}
