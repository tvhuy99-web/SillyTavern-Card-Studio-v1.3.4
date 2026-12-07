import assert from 'node:assert/strict';
import { createBulkDeleteDialog } from '../src/ui/components/bulk-delete-dialog.js';
import { createPresetScreen } from '../src/features/presets/ui/preset-screen.js';
import { createLorebookLibrary } from '../src/features/world-info/ui/lorebook-library.js';
import { createLorebookEntryList } from '../src/features/world-info/ui/lorebook-entry-list.js';
import { createLorebookManager } from '../src/features/world-info/ui/lorebook-manager.js';
import { createPromptManager } from '../src/features/presets/ui/prompt-manager.js';
import { createPresetStore } from '../src/app/state/preset-store.js';
import { createCharacterStore } from '../src/app/state/character-store.js';
import { createLorebookStore } from '../src/app/state/lorebook-store.js';
import { normalizePresetConfig } from '../src/features/presets/prompt-normalizer.js';

const jsx = (type, props, key) => ({ type, props: props || {}, key });
const jsxRuntime = { jsx, jsxs: jsx, Fragment: 'Fragment' };

function flatten(node, result = []) {
  if (Array.isArray(node)) node.forEach(child => flatten(child, result));
  else if (node && typeof node === 'object') {
    result.push(node);
    flatten(node.props?.children, result);
  }
  return result;
}

function text(node) {
  if (Array.isArray(node)) return node.map(text).join(' ');
  if (node && typeof node === 'object') return text(node.props?.children);
  return typeof node === 'string' || typeof node === 'number' ? String(node) : '';
}

// Preserve refs as well as state across renders so the tests exercise the
// in-flight guard, rather than making each click a fresh component instance.
function createReact() {
  const hooks = [];
  let cursor = 0;
  return {
    reset() { cursor = 0; },
    useState(initial) {
      const slot = cursor++;
      if (!(slot in hooks)) hooks[slot] = typeof initial === 'function' ? initial() : initial;
      return [hooks[slot], next => {
        hooks[slot] = typeof next === 'function' ? next(hooks[slot]) : next;
      }];
    },
    useRef(initial) {
      const slot = cursor++;
      if (!(slot in hooks)) hooks[slot] = { current: initial };
      return hooks[slot];
    },
    useId() {
      const slot = cursor++;
      return `test-${slot}`;
    },
    useEffect() {},
    useMemo(callback) { return callback(); },
    useCallback(callback) { return callback; },
  };
}

function button(tree, label) {
  const found = flatten(tree).find(node => node.type === 'button' && text(node).trim() === label);
  assert.ok(found, `Missing button: ${label}`);
  return found;
}

function checkboxes(tree) {
  return flatten(tree).filter(node => node.type === 'button' && node.props.role === 'checkbox');
}

function itemCheckbox(tree, label) {
  const found = checkboxes(tree).find(node => text(node).includes(label));
  assert.ok(found, `Missing selectable item: ${label}`);
  return found;
}

function selectAll(tree) {
  const found = checkboxes(tree).find(node => text(node).includes('Chọn tất cả'));
  assert.ok(found, 'Select-all control must be above the individual choices');
  assert.equal(checkboxes(tree)[0], found);
  return found;
}

const initialItems = () => [
  { id: 'alpha', label: 'Alpha' },
  { id: 'beta', label: 'Beta' },
  { id: 'gamma', label: 'Gamma' },
];

function dialogHarness(overrides = {}) {
  const react = createReact();
  const deleted = [];
  const completed = [];
  let closed = 0;
  const props = {
    title: 'Xóa các mục',
    description: 'Chọn các mục cần xóa.',
    items: initialItems(),
    onDelete: async id => {
      deleted.push(id);
      props.items = props.items.filter(item => item.id !== id);
      return true;
    },
    onClose: () => { closed++; },
    onComplete: count => completed.push(count),
    ...overrides,
  };
  const Dialog = createBulkDeleteDialog(() => ({ react, jsxRuntime }));
  return {
    props, deleted, completed,
    get closed() { return closed; },
    render() { react.reset(); return Dialog(props); },
  };
}

{
  const harness = dialogHarness();
  let tree = harness.render();
  assert.equal(tree.type, 'dialog', 'Deletion confirmation must be a native modal');
  assert.equal(button(tree, 'OK').props.disabled, true);
  assert.ok(checkboxes(tree).every(node => node.props['aria-checked'] === false));
  assert.match(text(itemCheckbox(tree, 'Beta')), /Chưa chọn/);
  itemCheckbox(tree, 'Beta').props.onClick();
  tree = harness.render();
  assert.match(text(itemCheckbox(tree, 'Beta')), /Đã chọn/);
  assert.equal(itemCheckbox(tree, 'Beta').props['aria-checked'], true);
  assert.equal(selectAll(tree).props['aria-checked'], 'mixed');
  assert.equal(button(tree, 'OK').props.disabled, false);
  assert.deepEqual(harness.deleted, [], 'Selecting items must never delete them');
  await button(tree, 'OK').props.onClick();
  assert.deepEqual(harness.deleted, ['beta']);
  assert.deepEqual(harness.props.items.map(item => item.id), ['alpha', 'gamma']);
  assert.deepEqual(harness.completed, [1]);
  assert.equal(harness.closed, 1);
}

{
  const harness = dialogHarness();
  selectAll(harness.render()).props.onClick();
  let tree = harness.render();
  assert.ok(checkboxes(tree).every(node => node.props['aria-checked'] === true));
  selectAll(tree).props.onClick();
  tree = harness.render();
  assert.ok(checkboxes(tree).every(node => node.props['aria-checked'] === false));
  assert.equal(button(tree, 'OK').props.disabled, true);
  selectAll(tree).props.onClick();
  itemCheckbox(harness.render(), 'Beta').props.onClick();
  // Reordering the live collection must not transfer a selection to another id;
  // newly added records must also stay unselected after an earlier select-all.
  harness.props.items = [
    harness.props.items[2],
    { id: 'delta', label: 'Delta' },
    harness.props.items[0],
    harness.props.items[1],
  ];
  tree = harness.render();
  assert.equal(itemCheckbox(tree, 'Gamma').props['aria-checked'], true);
  assert.equal(itemCheckbox(tree, 'Alpha').props['aria-checked'], true);
  assert.equal(itemCheckbox(tree, 'Beta').props['aria-checked'], false);
  assert.equal(itemCheckbox(tree, 'Delta').props['aria-checked'], false);
  assert.equal(selectAll(tree).props['aria-checked'], 'mixed');
  await button(tree, 'OK').props.onClick();
  assert.deepEqual(harness.deleted, ['gamma', 'alpha']);
  assert.deepEqual(harness.props.items.map(item => item.id), ['delta', 'beta']);
}

{
  const harness = dialogHarness();
  selectAll(harness.render()).props.onClick();
  button(harness.render(), 'Hủy').props.onClick();
  assert.equal(harness.closed, 1);
  assert.deepEqual(harness.deleted, []);
  assert.deepEqual(harness.completed, []);
  const reopened = dialogHarness();
  assert.ok(checkboxes(reopened.render()).every(node => node.props['aria-checked'] === false));
}

{
  const harness = dialogHarness();
  selectAll(harness.render()).props.onClick();
  const tree = harness.render();
  let prevented = false;
  tree.props.onCancel({ preventDefault() { prevented = true; } });
  assert.equal(prevented, true, 'Escape must be handled as cancellation');
  assert.equal(harness.closed, 1);
  assert.deepEqual(harness.deleted, []);
}

{
  const harness = dialogHarness();
  selectAll(harness.render()).props.onClick();
  const tree = harness.render();
  const dialog = { getBoundingClientRect: () => ({ left: 20, right: 300, top: 30, bottom: 500 }) };
  tree.props.onClick({ target: dialog, currentTarget: dialog, clientX: 40, clientY: 60 });
  assert.equal(harness.closed, 0, 'Clicking the modal surface must not cancel the selection');
  tree.props.onClick({ target: {}, currentTarget: dialog, clientX: 0, clientY: 0 });
  assert.equal(harness.closed, 0, 'Clicks bubbling from controls must not cancel the selection');
  tree.props.onClick({ target: dialog, currentTarget: dialog, clientX: 0, clientY: 0 });
  assert.equal(harness.closed, 1, 'Backdrop click must cancel without deleting');
  assert.deepEqual(harness.deleted, []);
}

{
  const harness = dialogHarness();
  itemCheckbox(harness.render(), 'Alpha').props.onClick();
  harness.props.items = harness.props.items.filter(item => item.id !== 'alpha');
  const tree = harness.render();
  assert.equal(button(tree, 'OK').props.disabled, true, 'Removed records must not remain confirmable');
  await button(tree, 'OK').props.onClick();
  assert.deepEqual(harness.deleted, []);
  assert.equal(harness.closed, 0);
  const empty = dialogHarness({ items: [] }).render();
  assert.equal(selectAll(empty).props.disabled, true);
  assert.equal(button(empty, 'OK').props.disabled, true);
  assert.ok(!button(empty, 'Hủy').props.disabled);
}

{
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const calls = [];
  const harness = dialogHarness({
    onDelete: async id => { calls.push(id); await pending; return true; },
  });
  itemCheckbox(harness.render(), 'Beta').props.onClick();
  const confirm = button(harness.render(), 'OK').props.onClick;
  const first = confirm();
  await confirm();
  let tree = harness.render();
  assert.deepEqual(calls, ['beta'], 'Repeated OK before a rerender must not submit twice');
  assert.ok(checkboxes(tree).every(node => node.props.disabled));
  itemCheckbox(tree, 'Alpha').props.onClick();
  selectAll(tree).props.onClick();
  tree = harness.render();
  assert.equal(itemCheckbox(tree, 'Alpha').props['aria-checked'], false);
  assert.equal(itemCheckbox(tree, 'Beta').props['aria-checked'], true);
  assert.equal(itemCheckbox(tree, 'Gamma').props['aria-checked'], false);
  assert.equal(button(tree, 'Hủy').props.disabled, true);
  button(tree, 'Hủy').props.onClick();
  tree.props.onCancel({ preventDefault() {} });
  assert.equal(harness.closed, 0, 'Pending deletions cannot be dismissed midway');
  finish();
  await first;
  assert.deepEqual(calls, ['beta']);
  assert.equal(harness.closed, 1);
  assert.deepEqual(harness.completed, [1]);
}

{
  const calls = [];
  let shouldFail = true;
  const harness = dialogHarness({
    onDelete: async id => {
      calls.push(id);
      if (id === 'beta' && shouldFail) throw new Error('Storage unavailable');
      harness.props.items = harness.props.items.filter(item => item.id !== id);
      return true;
    },
  });
  selectAll(harness.render()).props.onClick();
  await button(harness.render(), 'OK').props.onClick();
  let tree = harness.render();
  assert.deepEqual(calls, ['alpha', 'beta'], 'A failure must stop the batch before deleting later items');
  assert.equal(harness.closed, 0);
  assert.deepEqual(harness.completed, [], 'Partial deletion must not report complete success');
  assert.ok(flatten(tree).some(node => node.props.role === 'alert'), 'Deletion failures must be announced');
  assert.match(text(tree), /Beta/);
  assert.equal(itemCheckbox(tree, 'Beta').props['aria-checked'], true);
  assert.equal(itemCheckbox(tree, 'Gamma').props['aria-checked'], true);
  shouldFail = false;
  await button(tree, 'OK').props.onClick();
  assert.deepEqual(calls, ['alpha', 'beta', 'beta', 'gamma'], 'Retry must only delete remaining records');
  assert.deepEqual(harness.props.items, []);
  assert.equal(harness.closed, 1);
  assert.equal(harness.completed.length, 1);
}

{
  const calls = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let fail = true;
  const harness = dialogHarness({
    selectionKey: 'book/all/revision-1',
    onDelete: () => assert.fail('Content deletion must use one batch update'),
    onDeleteSelected: async ids => {
      calls.push([...ids]);
      await gate;
      if (fail) throw new Error('Storage unavailable');
      harness.props.items = harness.props.items.filter(item => !ids.includes(item.id));
      return ids.length;
    },
  });
  selectAll(harness.render()).props.onClick();
  const confirm = button(harness.render(), 'OK').props.onClick;
  const first = confirm();
  await confirm();
  assert.deepEqual(calls, [['alpha', 'beta', 'gamma']]);
  assert.ok(checkboxes(harness.render()).every(node => node.props.disabled));
  release();
  await first;
  let tree = harness.render();
  assert.ok(checkboxes(tree).every(node => node.props['aria-checked'] === true), 'A failed batch must retain the entire selection');
  assert.equal(harness.props.items.length, 3);
  assert.equal(harness.closed, 0);
  assert.deepEqual(harness.completed, []);
  assert.ok(flatten(tree).some(node => node.props.role === 'alert'));
  fail = false;
  await button(tree, 'OK').props.onClick();
  assert.deepEqual(calls, [['alpha', 'beta', 'gamma'], ['alpha', 'beta', 'gamma']]);
  assert.deepEqual(harness.props.items, []);
  assert.equal(harness.closed, 1);
  assert.deepEqual(harness.completed, [3]);
}

{
  const calls = [];
  const harness = dialogHarness({
    selectionKey: 'book-a/constant/revision-1',
    items: [{ id: '0', label: 'Old constant' }],
    onDeleteSelected: async ids => { calls.push(ids); return ids.length; },
  });
  itemCheckbox(harness.render(), 'Old constant').props.onClick();
  const previousTree = harness.render();
  const staleConfirm = button(previousTree, 'OK').props.onClick;
  const staleToggle = selectAll(previousTree).props.onClick;
  harness.props.selectionKey = 'book-b/constant/revision-1';
  harness.props.items = [{ id: '0', label: 'New constant' }];
  let tree = harness.render();
  assert.equal(button(tree, 'OK').props.disabled, true);
  assert.equal(itemCheckbox(tree, 'New constant').props['aria-checked'], false);
  await staleConfirm();
  staleToggle();
  assert.deepEqual(calls, [], 'Stale handlers must not target another book with the same row index');
  assert.equal(itemCheckbox(harness.render(), 'New constant').props['aria-checked'], false);
  itemCheckbox(harness.render(), 'New constant').props.onClick();
  harness.props.selectionKey = 'book-b/all/revision-1';
  assert.equal(button(harness.render(), 'OK').props.disabled, true, 'Changing category must clear selection immediately');
  selectAll(harness.render()).props.onClick();
  harness.props.selectionKey = 'book-b/all/revision-2';
  assert.equal(button(harness.render(), 'OK').props.disabled, true, 'Content revisions must invalidate index selections');
  harness.props.selectionKey = 'book-a/constant/revision-1';
  assert.equal(button(harness.render(), 'OK').props.disabled, true, 'Returning to an old scope must not restore its prior selection');
}

function screenHarness(factory, extras, props = {}) {
  const react = createReact();
  const Screen = factory(() => ({
    react, jsxRuntime,
    useToast: () => ({ showToast() {} }),
    FileNameDialog: 'FileNameDialog',
    PresetTab: 'PresetTab',
    PromptManager: 'PromptManager',
    PresetConfiguration: 'PresetConfiguration',
    LoadingIndicator: 'LoadingIndicator',
    PresetNameDialog: 'PresetNameDialog',
    LorebookEntryList: 'LorebookEntryList',
    LorebookEntryDialog: 'LorebookEntryDialog',
    LorebookEntryCard: 'LorebookEntryCard',
    PromptListItem: 'PromptListItem',
    PromptEditDialog: 'PromptEditDialog',
    PromptPreview: 'PromptPreview',
    MacroReference: 'MacroReference',
    AttachLorebookDialog: 'AttachLorebookDialog',
    useEmbeddingSync: () => ({ statusMap: {} }),
    useDialogFocus() {},
    ...extras,
  }));
  return (nextProps = props) => { react.reset(); return Screen(nextProps); };
}

function openBulkDialog(render, resolve = tree => tree) {
  button(render(), 'Tùy chọn khác').props.onClick();
  const menu = render();
  const action = button(menu, 'Xóa tất cả');
  assert.equal(action.props.disabled, false);
  action.props.onClick();
  const tree = render();
  assert.ok(!flatten(tree).some(node => node.props.role === 'menu'), 'Opening deletion must close its menu');
  const dialog = flatten(resolve(tree)).find(node => node.type?.name === 'BulkDeleteDialog');
  assert.ok(dialog, 'The action must open the shared confirmation dialog');
  return dialog;
}

function component(tree, name) {
  const node = flatten(tree).find(node => node.type === name || node.type?.name === name);
  assert.ok(node, `Missing component: ${name}`);
  return node;
}

function choice(tree, label) {
  const node = flatten(tree).find(node => node.type?.name === 'ChoiceSelect' &&
    (node.props.label === label || node.props['aria-label'] === label));
  assert.ok(node, `Missing choice: ${label}`);
  return node;
}

function createTestStore() {
  return initialize => {
    let state;
    const set = update => typeof update === 'function' ? update(state) : Object.assign(state, update);
    state = initialize(set, () => state);
    const store = () => state;
    store.getState = () => state;
    return store;
  };
}

function memoryRepository(initial, key) {
  const records = new Map(initial.map(record => [record[key], structuredClone(record)]));
  const writes = [];
  const backing = {
    records, writes, fail: false,
    repository: {
      list: async () => structuredClone([...records.values()]),
      put: async record => {
        writes.push(structuredClone(record));
        if (backing.fail) throw new Error('Storage unavailable');
        records.set(record[key], structuredClone(record));
      },
      add: async record => {
        assert.ok(!records.has(record[key]));
        await backing.repository.put(record);
      },
      remove: async () => assert.fail('Deleting content must preserve its parent record'),
    },
  };
  return backing;
}

async function submitDialog(descriptor, labels = null) {
  const harness = dialogHarness(descriptor.props);
  if (labels === null) selectAll(harness.render()).props.onClick();
  else for (const label of labels) itemCheckbox(harness.render(), label).props.onClick();
  await button(harness.render(), 'OK').props.onClick();
  return harness;
}

function assertBulkDisabled(render) {
  button(render(), 'Tùy chọn khác').props.onClick();
  assert.equal(button(render(), 'Xóa tất cả').props.disabled, true);
  button(render(), 'Tùy chọn khác').props.onClick();
}

function assertLorebookCounts(tree, expectedCounts) {
  const options = choice(tree, 'Lọc quy tắc sổ tay').props.options;
  const labels = ['Tất cả', 'Đã bật', 'Đã tắt', 'Hằng số', 'Hằng số đang tắt'];
  assert.deepEqual(options.map(option => option.value), ['all', 'enabled', 'disabled', 'constant', 'constant_disabled']);
  assert.deepEqual(options.map(option => option.label), labels.map((label, index) => `${label} (${expectedCounts[index]})`));
}

{
  const originalDefault = {
    name: 'Mặc định', temp: 0.4, extensions: { keep: true },
    prompts: [
      { name: 'Enabled without identifier', enabled: true, content: 'A' },
      { identifier: 'duplicate', name: 'Disabled duplicate', enabled: false, content: 'B' },
      { identifier: 'duplicate', name: 'Enabled duplicate', enabled: true, content: 'C' },
      { name: 'Missing enabled flag', content: 'D' },
    ],
  };
  const other = { name: 'Other preset', prompts: [{ name: 'Keep other', enabled: true }] };
  const backing = memoryRepository([originalDefault, other], 'name');
  const makeStore = () => createPresetStore({
    createStore: createTestStore, immer: initialize => initialize,
    repositories: { presets: backing.repository },
    normalize: normalizePresetConfig, defaultPreset: originalDefault,
  });
  const store = makeStore();
  await store.getState().reloadPresets();
  const render = screenHarness(createPresetScreen, { presetStore: store });
  const renderPrompts = screenHarness(createPromptManager);
  const promptTree = () => renderPrompts(component(render(), 'PromptManager').props);
  let dialog = openBulkDialog(render);
  assert.deepEqual(dialog.props.items.map(item => item.label), originalDefault.prompts.map(prompt => prompt.name));
  assert.match(dialog.props.description, /Mặc định/);
  assert.ok(component(render(), 'PromptManager'), 'Opening deletion must show the prompt category control');
  dialog.props.onClose();
  choice(promptTree(), 'Lọc lời nhắc').props.onChange({ target: { value: 'disabled' } });
  assert.deepEqual(flatten(promptTree()).filter(node => node.type === 'PromptListItem').map(node => node.props.prompt.name),
    ['Disabled duplicate', 'Missing enabled flag']);
  dialog = openBulkDialog(render);
  assert.deepEqual(dialog.props.items.map(item => item.id), ['1', '3']);
  assert.deepEqual(dialog.props.items.map(item => item.label), ['Disabled duplicate', 'Missing enabled flag']);
  assert.match(dialog.props.description, /Đã tắt/);
  await submitDialog(dialog, ['Disabled duplicate']);
  assert.equal(backing.writes.length, 1, 'Selected prompts must be persisted together in one update');
  assert.deepEqual(backing.records.get('Mặc định'), {
    ...originalDefault,
    prompts: [originalDefault.prompts[0], originalDefault.prompts[2], originalDefault.prompts[3]],
  });
  assert.deepEqual(backing.records.get('Other preset'), other);
  await assert.rejects(() => dialog.props.onDeleteSelected(['3']), /thay đổi/);
  assert.equal(backing.writes.length, 1, 'A stale index snapshot must be rejected before storage writes');
  dialog = openBulkDialog(render);
  assert.deepEqual(dialog.props.items.map(item => item.label), ['Missing enabled flag']);
  await submitDialog(dialog);
  assertBulkDisabled(render);
  assert.equal(backing.records.get('Mặc định').prompts.length, 2, 'An empty category must not imply an empty preset');
  choice(promptTree(), 'Lọc lời nhắc').props.onChange({ target: { value: 'enabled' } });
  dialog = openBulkDialog(render);
  assert.deepEqual(dialog.props.items.map(item => item.label), ['Enabled without identifier', 'Enabled duplicate']);
  const beforeLastBatch = backing.writes.length;
  await submitDialog(dialog);
  assert.equal(backing.writes.length, beforeLastBatch + 1, 'Deleting two prompts must not issue two snapshot updates');
  assert.deepEqual(backing.records.get('Mặc định'), { ...originalDefault, prompts: [] });
  const reloaded = makeStore();
  await reloaded.getState().reloadPresets();
  assert.deepEqual(reloaded.getState().presets.find(preset => preset.name === 'Mặc định').prompts, [], 'Default prompts must stay empty after a fresh reload');
  assert.deepEqual(reloaded.getState().presets.find(preset => preset.name === 'Other preset'), other);
}

{
  const initialEntries = [
    { uid: 'duplicate', comment: 'Constant on', constant: true, enabled: true, content: 'A' },
    { comment: 'Constant off', constant: true, enabled: false, content: 'B' },
    { uid: 'duplicate', comment: 'Regular on', constant: false, enabled: true, content: 'C' },
    { comment: 'Regular off', constant: false, enabled: false, content: 'D' },
  ];
  const originalBook = { name: 'World A', isGlobal: true, book: { name: 'Keep book name', extra: { keep: true }, entries: initialEntries } };
  const otherBook = { name: 'World B', book: { entries: [{ comment: 'Other constant', constant: true }] } };
  const backing = memoryRepository([originalBook, otherBook], 'name');
  const store = createLorebookStore({ createStore: createTestStore, immer: initialize => initialize, repository: backing.repository });
  await store.getState().reloadLorebooks();
  const render = screenHarness(createLorebookLibrary, { lorebookStore: store, characterStore: () => ({ characters: [] }) });
  const renderEntries = screenHarness(createLorebookEntryList);
  const resolve = tree => renderEntries(component(tree, 'LorebookEntryList').props);
  const entryTree = () => resolve(render());
  choice(entryTree(), 'Lọc quy tắc sổ tay').props.onChange({ target: { value: 'constant' } });
  assert.deepEqual(flatten(entryTree()).filter(node => node.type === 'LorebookEntryCard').map(node => node.props.entry.comment), ['Constant on', 'Constant off']);
  let dialog = openBulkDialog(render, resolve);
  assert.deepEqual(dialog.props.items.map(item => item.id), ['0', '1']);
  assert.deepEqual(dialog.props.items.map(item => item.label), ['Constant on', 'Constant off']);
  assert.match(dialog.props.description, /Hằng số/);
  backing.fail = true;
  const failed = await submitDialog(dialog);
  assert.ok(flatten(failed.render()).some(node => node.props.role === 'alert'));
  assert.deepEqual(backing.records.get('World A'), originalBook, 'A rejected batch must leave persistent content untouched');
  assert.deepEqual(store.getState().lorebooks[0], originalBook, 'A rejected batch must leave visible content untouched');
  backing.fail = false;
  await button(failed.render(), 'OK').props.onClick();
  assert.equal(backing.writes.length, 2, 'One failed attempt and one retry each write the collection once');
  assert.deepEqual(backing.records.get('World A'), { ...originalBook, book: { ...originalBook.book, entries: initialEntries.slice(2) } });
  assert.deepEqual(backing.records.get('World B'), otherBook);
  assertBulkDisabled(render);
  await assert.rejects(() => dialog.props.onDeleteSelected(['0']), /thay đổi/);
  assert.equal(backing.writes.length, 2);
  choice(entryTree(), 'Lọc quy tắc sổ tay').props.onChange({ target: { value: 'disabled' } });
  dialog = openBulkDialog(render, resolve);
  assert.deepEqual(dialog.props.items.map(item => item.label), ['Regular off']);
  dialog.props.onClose();
  choice(entryTree(), 'Lọc quy tắc sổ tay').props.onChange({ target: { value: 'enabled' } });
  dialog = openBulkDialog(render, resolve);
  assert.deepEqual(dialog.props.items.map(item => item.label), ['Regular on']);
  const oldScope = dialog.props.selectionKey;
  choice(render(), 'Chọn sổ tay thế giới').props.onChange({ target: { value: 'World B' } });
  assert.ok(!flatten(entryTree()).some(node => node.type?.name === 'BulkDeleteDialog'), 'Changing books must dismiss the previous selection');
  const changedDialog = openBulkDialog(render, resolve);
  assert.notEqual(changedDialog.props.selectionKey, oldScope, 'Changing books must change the selection scope');
  await assert.rejects(() => dialog.props.onDeleteSelected(['0']), /thay đổi/);
  assert.deepEqual(backing.records.get('World B'), otherBook);
}

{
  const entries = [
    { uid: 'on', comment: 'Constant enabled', constant: true, enabled: true },
    { uid: 'regular-off', comment: 'Regular disabled', constant: false, enabled: false },
    { uid: 'off-a', comment: 'Constant disabled A', constant: true, enabled: false },
    { uid: 'implicit-on', comment: 'Constant enabled by default', constant: true },
    { uid: 'off-b', comment: 'Constant disabled B', constant: true, enabled: false },
    { uid: 'regular-on', comment: 'Regular enabled', constant: false, enabled: true },
    { uid: 'missing-constant-on', comment: 'Missing constant enabled', enabled: true },
    { uid: 'missing-constant-off', comment: 'Missing constant disabled', enabled: false },
  ];
  const original = { name: 'Counted book', book: { entries }, extra: 'Keep metadata' };
  const other = { name: 'Other counted book', book: { entries: [{ comment: 'Other disabled', enabled: false }] } };
  const backing = memoryRepository([original, other], 'name');
  const store = createLorebookStore({ createStore: createTestStore, immer: initialize => initialize, repository: backing.repository });
  await store.getState().reloadLorebooks();
  const render = screenHarness(createLorebookLibrary, { lorebookStore: store, characterStore: () => ({ characters: [] }) });
  const renderEntries = screenHarness(createLorebookEntryList);
  const resolve = tree => renderEntries(component(tree, 'LorebookEntryList').props);
  const entryTree = () => resolve(render());
  assertLorebookCounts(entryTree(), [8, 4, 4, 4, 4]);
  for (const filter of ['enabled', 'constant', 'constant_disabled']) {
    choice(entryTree(), 'Lọc quy tắc sổ tay').props.onChange({ target: { value: filter } });
    assertLorebookCounts(entryTree(), [8, 4, 4, 4, 4]);
  }
  assert.deepEqual(flatten(entryTree()).filter(node => node.type === 'LorebookEntryCard').map(node => node.props.entry.comment),
    ['Regular disabled', 'Regular enabled', 'Missing constant enabled', 'Missing constant disabled'],
    'The constant switch controls this category independently of enabled, including missing constant flags');
  const dialog = openBulkDialog(render, resolve);
  assert.deepEqual(dialog.props.items.map(item => item.id), ['1', '5', '6', '7'], 'Deletion candidates must keep their indices in the unfiltered book');
  assert.deepEqual(dialog.props.items.map(item => item.label), ['Regular disabled', 'Regular enabled', 'Missing constant enabled', 'Missing constant disabled']);
  assert.match(dialog.props.description, /Hằng số đang tắt/);
  await assert.rejects(() => dialog.props.onDeleteSelected(['0']), /thay đổi/);
  await assert.rejects(() => dialog.props.onDeleteSelected(['2']), /thay đổi/);
  await assert.rejects(() => component(render(), 'LorebookEntryList').props.onDeleteEntries(['2'], entries), /thay đổi/);
  assert.equal(backing.writes.length, 0, 'Constant-on entries must be protected by this filter even when their enabled switch is off');
  await submitDialog(dialog);
  assert.equal(backing.writes.length, 1);
  assert.deepEqual(backing.records.get(original.name), { ...original, book: { entries: [entries[0], entries[2], entries[3], entries[4]] } });
  assert.deepEqual(backing.records.get(other.name), other);
  assertLorebookCounts(entryTree(), [4, 2, 2, 4, 0]);
  assertBulkDisabled(render);
  choice(render(), 'Chọn sổ tay thế giới').props.onChange({ target: { value: other.name } });
  assertLorebookCounts(entryTree(), [1, 0, 1, 0, 1]);
}

{
  const entries = [
    { uid: 'duplicate', comment: 'Default constant A', constant: true, source_lorebook: 'Linked A' },
    { uid: 'duplicate', comment: 'Default regular B', constant: false, source_lorebook: 'Linked B' },
    { comment: 'Default constant B', constant: true, enabled: false, source_lorebook: 'Linked B' },
    { comment: 'Default internal', constant: false },
  ];
  const originalCharacter = {
    fileName: 'hero.json', avatarUrl: null, avatarFile: null,
    card: { name: 'Hero', description: 'Keep character details', extensions: { keep: true },
      char_book: { isGlobal: true, extra: 'Keep book details', entries }, attached_lorebooks: ['Linked A', 'Linked B'] },
  };
  const otherCharacter = { fileName: 'other.json', card: { name: 'Other', char_book: { entries: [{ comment: 'Do not delete' }] } } };
  const backing = memoryRepository([originalCharacter, otherCharacter], 'fileName');
  const makeCharacters = () => createCharacterStore({
    createStore: createTestStore, immer: initialize => initialize,
    repositories: { characters: backing.repository }, prepareRecord: value => value,
    defaultCharacter: originalCharacter.card, normalizeDefault: value => value,
  });
  const characters = makeCharacters();
  await characters.getState().reloadCharacters();
  const storedLinks = [
    { name: 'Linked A', book: { entries: [{ comment: 'Would rehydrate A' }] } },
    { name: 'Linked B', book: { entries: [{ comment: 'Would rehydrate B' }] } },
  ];
  const lorebooks = () => ({ lorebooks: storedLinks, error: '' });
  const render = screenHarness(createLorebookLibrary, { lorebookStore: lorebooks, characterStore: characters });
  const renderEntries = screenHarness(createLorebookEntryList);
  const resolve = tree => renderEntries(component(tree, 'LorebookEntryList').props);
  const entryTree = () => resolve(render());
  choice(render(), 'Chọn sổ tay thế giới').props.onChange({ target: { value: '__char__:hero.json' } });
  choice(entryTree(), 'Lọc quy tắc sổ tay').props.onChange({ target: { value: 'constant' } });
  let dialog = openBulkDialog(render, resolve);
  assert.deepEqual(dialog.props.items.map(item => item.label), ['Default constant A', 'Default constant B']);
  await submitDialog(dialog, ['Default constant A']);
  assert.equal(backing.writes.length, 1);
  let stored = backing.records.get('hero.json').card;
  assert.deepEqual(stored.char_book.entries, entries.slice(1), 'A duplicate uid on an unselected entry must survive');
  assert.deepEqual(stored.attached_lorebooks, ['Linked B'], 'Only an exhausted linked source is detached');
  assert.equal(stored.description, originalCharacter.card.description);
  assert.deepEqual(stored.extensions, originalCharacter.card.extensions);
  assert.equal(stored.char_book.extra, 'Keep book details');
  assert.deepEqual(backing.records.get('other.json'), otherCharacter);
  choice(entryTree(), 'Lọc quy tắc sổ tay').props.onChange({ target: { value: 'all' } });
  dialog = openBulkDialog(render, resolve);
  await submitDialog(dialog);
  assert.equal(backing.writes.length, 2);
  assert.deepEqual(backing.records.get('hero.json').card.char_book.entries, []);
  assert.deepEqual(backing.records.get('hero.json').card.attached_lorebooks, []);
  const reloaded = makeCharacters();
  await reloaded.getState().reloadCharacters();
  stored = reloaded.getState().characters.find(character => character.fileName === 'hero.json').card;
  assert.deepEqual(stored.char_book.entries, []);
  const renderManager = screenHarness(createLorebookManager, { lorebookStore: lorebooks }, {
    initialEntries: stored.char_book.entries, initialAttached: stored.attached_lorebooks,
    characterId: 'hero.json', onSave() {}, onClose() {},
  });
  assert.deepEqual(component(renderManager(), 'LorebookEntryList').props.entries, [], 'Opening the default notebook again must not rehydrate deleted linked content');
}

{
  const entries = [
    { uid: 'root', comment: 'Keep root', constant: true },
    { uid: 'a1', comment: 'A constant', constant: true, source_lorebook: 'Linked A' },
    { uid: 'a2', comment: 'A regular', constant: false, source_lorebook: 'Linked A' },
    { uid: 'b1', comment: 'Keep B', constant: true, source_lorebook: 'Linked B' },
  ];
  const saved = [];
  const lorebookStore = () => ({ lorebooks: [
    { name: 'Linked A', book: { entries: [{ comment: 'A original' }] } },
    { name: 'Linked B', book: { entries: [{ comment: 'B original' }] } },
  ] });
  const render = screenHarness(createLorebookManager, { lorebookStore }, {
    initialEntries: entries, initialAttached: ['Linked A', 'Linked B'], characterId: 'hero.json',
    onSave: (nextEntries, attached) => saved.push({ entries: nextEntries, attached }), onClose() {},
  });
  const renderEntries = screenHarness(createLorebookEntryList);
  const resolve = tree => renderEntries(component(tree, 'LorebookEntryList').props);
  const entryTree = () => resolve(render());
  assertLorebookCounts(entryTree(), [1, 1, 0, 1, 0]);
  choice(render(), 'Chọn nguồn sổ tay nhân vật').props.onChange({ target: { value: 'Linked A' } });
  assertLorebookCounts(entryTree(), [2, 2, 0, 1, 1]);
  choice(entryTree(), 'Lọc quy tắc sổ tay').props.onChange({ target: { value: 'constant' } });
  let dialog = openBulkDialog(render, resolve);
  assert.deepEqual(dialog.props.items.map(item => item.label), ['A constant']);
  await submitDialog(dialog);
  assert.deepEqual(component(render(), 'LorebookEntryList').props.entries, [entries[2]]);
  assertBulkDisabled(render);
  choice(entryTree(), 'Lọc quy tắc sổ tay').props.onChange({ target: { value: 'all' } });
  dialog = openBulkDialog(render, resolve);
  await submitDialog(dialog);
  button(render(), 'Lưu & Đóng').props.onClick();
  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0], { entries: [entries[0], entries[3]], attached: ['Linked B'] });
  const reopened = screenHarness(createLorebookManager, { lorebookStore }, {
    initialEntries: saved[0].entries, initialAttached: saved[0].attached, characterId: 'hero.json', onSave() {}, onClose() {},
  });
  choice(reopened(), 'Chọn nguồn sổ tay nhân vật').props.onChange({ target: { value: 'Linked A' } });
  assert.deepEqual(component(reopened(), 'LorebookEntryList').props.entries, [], 'An exhausted link must not restore its original entries when reopened');
}

console.log('Phase 2 bulk deletion: scoped default contents, filters, atomic saves, cancellation, retries, and reloads PASS');
