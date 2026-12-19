import { testAiStudioFixture } from './ai-studio-fixtures.js';
import { testGeminiWebFixture } from './gemini-web-fixtures.js';
const checks = [];
const check = (condition, label) => { if (!condition) throw Error(label); checks.push(label); };
const frame = document.querySelector('#app');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(predicate, label, timeout = 12000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const doc = frame.contentDocument;
    if (doc?.querySelector('#root [role="alert"] code') && doc.querySelector('#root').textContent.includes('Hệ thống đã gặp sự cố')) throw Error('React ErrorBoundary: ' + doc.querySelector('#root [role="alert"] code').textContent);
    if (frame.contentWindow?.__STS_BUILD_PIPELINE__?.status === 'production-error') throw Error('Application bootstrap failed: ' + frame.contentWindow.__STS_BUILD_PIPELINE__.error);
    if (predicate()) return;
    await pause(80);
  }
  throw Error('Timed out: ' + label);
}
const doc = () => frame.contentDocument;
async function clickTab(id, panelId) {
  await waitFor(() => doc()?.getElementById(id), id);
  doc().getElementById(id).click();
  await waitFor(() => doc().getElementById(id)?.getAttribute('aria-selected') === 'true' && doc().getElementById(panelId), panelId);
  check(true, 'mount and navigate ' + panelId);
}
async function choose(label, option, expectedOptions) {
  await waitFor(() => [...doc().querySelectorAll('button')].some(button => button.getAttribute('aria-label')?.startsWith(label + ': ')), label);
  [...doc().querySelectorAll('button')].find(button => button.getAttribute('aria-label')?.startsWith(label + ': ')).click();
  await waitFor(() => doc().querySelector('dialog[open]'), 'open ' + label);
  const choices = [...doc().querySelectorAll('dialog[open] button[aria-pressed]')];
  if (expectedOptions) check(JSON.stringify(choices.map(button => button.textContent)) === JSON.stringify(expectedOptions), label + ' uses exactly the detected model options');
  const choice = choices.find(button => button.textContent === option);
  check(Boolean(choice), label + ' offers ' + option);
  choice.click();
  await waitFor(() => !doc().querySelector('dialog[open]'), 'close ' + label);
}
async function countRecords(dbName, stores) {
  return new Promise((resolve, reject) => {
    const request = frame.contentWindow.indexedDB.open(dbName, 6);
    request.onupgradeneeded = () => { request.transaction.abort(); };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      try {
        const tx = db.transaction(stores, 'readonly'), counts = {};
        for (const store of stores) { const count = tx.objectStore(store).count(); count.onsuccess = () => { counts[store] = count.result; }; }
        tx.oncomplete = () => { db.close(); resolve(counts); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      } catch (error) { db.close(); reject(error); }
    };
  });
}
let report;
try {
  await testGeminiWebFixture(check);
  await testAiStudioFixture(check);
  // Chrome has no Android AI Studio plugin. Seed the same cache a successful
  // native model-capability discovery writes; do not expect hardcoded levels.
  const simulatedThinking = [{value:'high',label:'High'},{value:'extra high',label:'Extra High'},{value:'low',label:'Low'}];
  const detectedThinkingLabels = ['Mặc định theo trang web (AI Studio)', ...simulatedThinking.map(option => option.label)];
  localStorage.setItem('sts_ai_studio_thinking_levels_v1', JSON.stringify([['default',{at:Date.now(),status:'detected',options:simulatedThinking}]]));
  frame.src = '/index.html';
  await waitFor(() => doc()?.querySelector('.app-shell') && frame.contentWindow.__STS_BUILD_PIPELINE__?.status === 'production-active', 'React root and application bootstrap', 20000);
  check(doc().querySelector('h1')?.textContent === 'SillyTavern Card Studio', 'actual React header');
  check(doc().querySelectorAll('.app-main-tabs [role="tab"]').length === 5, 'five main navigation tabs');
  const deadline = Date.now() + 15000;
  let counts;
  while (Date.now() < deadline) {
    try {
      const databases = await frame.contentWindow.indexedDB.databases();
      if (!databases.some(db => db.name === 'SillyTavernCardStudioDB' && db.version === 6)) { await pause(150); continue; }
      counts = await countRecords('SillyTavernCardStudioDB', ['characters','presets','userPersonas','chatSessions','lorebooks']); if (counts.characters && counts.presets && counts.userPersonas) break; } catch {}
    await pause(150);
  }
  check(!doc().querySelector('[role=tabpanel][tabindex]'), 'layout panels introduce no extra focus targets');
  check(counts?.characters > 0 && counts?.presets > 0 && counts?.userPersonas > 0, 'default catalog persisted in real IndexedDB');
  await clickTab('tab-preset', 'tabpanel-preset');
  check(doc().querySelector('input[type="file"]')?.hidden, 'preset file input stays outside screen-reader navigation');
  await clickTab('preset-subtab-prompts', 'preset-subtabpanel-prompts');
  await waitFor(() => doc().querySelector('article h3 button'), 'prompt rows');
  const promptTitle = doc().querySelector('article h3 button');
  promptTitle.focus();
  promptTitle.dispatchEvent(new frame.contentWindow.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  await waitFor(() => doc().querySelector('dialog[data-sts-anchored-dialog][open]'), 'prompt actions');
  const actionMenu = doc().querySelector('dialog[data-sts-anchored-dialog][open]');
  check(actionMenu.matches(':modal') && actionMenu.contains(doc().activeElement), 'action menu opens modally and receives focus');
  promptTitle.focus();
  check(actionMenu.contains(doc().activeElement), 'background prompt cannot receive focus while menu is open');
  const menuRect = actionMenu.getBoundingClientRect();
  check(menuRect.top >= 0 && menuRect.bottom <= frame.contentWindow.innerHeight, 'anchored menu fits the viewport');
  actionMenu.querySelector('[data-dialog-close]').click();
  await waitFor(() => !doc().querySelector('dialog[data-sts-anchored-dialog][open]'), 'close prompt actions');
  check(doc().activeElement === promptTitle, 'closing actions restores focus to the original prompt');
  promptTitle.dispatchEvent(new frame.contentWindow.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  await waitFor(() => doc().querySelector('dialog[data-sts-anchored-dialog][open]'), 'reopen prompt actions');
  doc().querySelector('dialog[data-sts-anchored-dialog][open]').dispatchEvent(new frame.contentWindow.Event('cancel', { cancelable: true }));
  await waitFor(() => !doc().querySelector('dialog[data-sts-anchored-dialog][open]'), 'cancel prompt actions');
  check(doc().activeElement === promptTitle, 'dialog cancellation restores prompt focus');
  await clickTab('tab-lorebook', 'tabpanel-lorebook');
  check(doc().querySelector('input[type="file"]')?.hidden, 'lorebook file input stays outside screen-reader navigation');
  for (const tab of ['preset','lorebook','chat','settings']) await clickTab('tab-'+tab,'tabpanel-'+tab);
  await clickTab('settings-subtab-smartscan', 'settings-subtabpanel-smartscan');
  const scanEnabled = doc().querySelector('button[role="switch"][aria-label="Kích hoạt"]');
  if (scanEnabled.getAttribute('aria-checked') !== 'true') scanEnabled.click();
  const scanChoice = () => doc().querySelector('button[aria-label^="Chế độ Quét:"]');
  await waitFor(scanChoice, 'scan mode chooser');
  check(!doc().querySelector('option[value="llm_only"]'), 'closed scan dropdown exposes no duplicate option');
  scanChoice().click();
  await waitFor(() => doc().querySelector('dialog[data-sts-anchored-dialog][open]'), 'scan mode choices');
  const deepScan = [...doc().querySelectorAll('dialog button')].find(button => button.textContent === '4. Suy luận Sâu (Chỉ LLM)');
  deepScan.click();
  await waitFor(() => scanChoice()?.getAttribute('aria-label').includes('4. Suy luận Sâu (Chỉ LLM)'), 'select deep scan mode');
  check(doc().activeElement === scanChoice(), 'choosing a scan mode restores focus and updates its single label');
  await clickTab('settings-subtab-api','settings-subtabpanel-api');
  const selector = () => doc().querySelector('button[aria-label^="Nhà cung cấp API chính:"]');
  await waitFor(selector, 'API settings');
  selector().click();
  await waitFor(() => doc().querySelector('dialog[open]'), 'provider choices');
  check([...doc().querySelectorAll('dialog[open] [aria-pressed]')].map(button => button.textContent).join(',') === 'Google Gemini,OpenRouter,Reverse Proxy,AI Studio,Gemini Web', 'five provider choices');
  doc().querySelector('dialog[open] [data-dialog-close]').click();
  await waitFor(() => !doc().querySelector('dialog[open]'), 'close provider choices');
  const providerLabels = { gemini: 'Google Gemini', openrouter: 'OpenRouter', proxy: 'Reverse Proxy', aistudio: 'AI Studio', gemini_web: 'Gemini Web' };
  const sectionLabels = {openrouter:'OpenRouter API Key',proxy:'Proxy URL',aistudio:'Mở Google / AI Studio để đăng nhập',gemini_web:'Gemini Web',gemini:'Sử dụng API Key mặc định'};
  for (const provider of ['openrouter','proxy','aistudio','gemini_web','gemini']) {
    await choose('Nhà cung cấp API chính', providerLabels[provider]);
    await waitFor(() => doc().getElementById('settings-subtabpanel-api')?.textContent.includes(sectionLabels[provider]), `provider ${provider}`);
    check(!doc().querySelector('#settings-subtabpanel-api select'), `all ${provider} API selectors use one closed control`);
    check(doc().querySelector('#settings-subtabpanel-api input[type=file]')?.hidden, 'API profile import stays outside navigation');
    if (provider === 'proxy') {
      await choose('Giao thức Proxy', 'Google Native');
      check(doc().activeElement?.getAttribute('aria-label') === 'Giao thức Proxy: Google Native', 'proxy protocol choice restores focus');
    }
    if (provider === 'aistudio') {
      await choose('Mức suy nghĩ API chính', 'Extra High', detectedThinkingLabels);
      [...doc().querySelectorAll('button')].find(button => button.textContent === 'API phụ').click();
      await waitFor(() => doc().querySelector('button[aria-label^="Mức suy nghĩ API phụ:"]'), 'auxiliary thinking selector');
      await choose('Mức suy nghĩ API phụ', 'Low', detectedThinkingLabels);
      [...doc().querySelectorAll('button')].find(button => button.textContent === 'Áp dụng').click();
      await pause(100);
      const previousDocument = doc();
      frame.contentWindow.location.reload();
      await waitFor(() => doc() !== previousDocument && doc()?.querySelector('.app-shell'), 'reloaded settings');
      await clickTab('tab-settings', 'tabpanel-settings');
      await clickTab('settings-subtab-api', 'settings-subtabpanel-api');
      await waitFor(() => doc().querySelector('button[aria-label="Mức suy nghĩ API chính: Extra High"]'), 'saved main thinking');
      [...doc().querySelectorAll('button')].find(button => button.textContent === 'API phụ').click();
      await waitFor(() => doc().querySelector('button[aria-label="Mức suy nghĩ API phụ: Low"]'), 'saved auxiliary thinking');
      check(true, 'AI Studio thinking levels persist independently across reload');
      [...doc().querySelectorAll('button')].find(button => button.textContent === 'API chính').click();
      await waitFor(selector, 'main API tab');
    }
    check(true, `provider selection ${provider}`);
  }
  await clickTab('tab-character','tabpanel-character');
  check(frame.contentWindow.__STS_BUILD_PIPELINE__.historicalTransformsExecuted === 0,'source build, no historical transforms');
  report={ok:true,checks};
} catch (error) { report={ok:false,checks,error:String(error?.stack||error)}; }
document.querySelector('#result').textContent=JSON.stringify(report);
await fetch('/__test_result',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(report)});
