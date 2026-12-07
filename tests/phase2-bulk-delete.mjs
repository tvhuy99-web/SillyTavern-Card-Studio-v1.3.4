import assert from 'node:assert/strict';
import { createBulkDeleteDialog } from '../src/ui/components/bulk-delete-dialog.js';
import { createPresetScreen } from '../src/features/presets/ui/preset-screen.js';
import { createLorebookLibrary } from '../src/features/world-info/ui/lorebook-library.js';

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

function screenHarness(factory, extras) {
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
    ...extras,
  }));
  return () => { react.reset(); return Screen(); };
}

function openBulkDialog(render) {
  button(render(), 'Tùy chọn khác').props.onClick();
  const menu = render();
  const action = button(menu, 'Xóa tất cả');
  assert.equal(action.props.disabled, false);
  action.props.onClick();
  const tree = render();
  assert.ok(!flatten(tree).some(node => node.props.role === 'menu'), 'Opening deletion must close its menu');
  const dialog = flatten(tree).find(node => node.type?.name === 'BulkDeleteDialog');
  assert.ok(dialog, 'The action must open the shared confirmation dialog');
  return dialog;
}

{
  const deleted = [];
  const store = {
    presets: [{ name: 'Mặc định' }, { name: 'Custom A' }, { name: 'Custom B' }],
    activePresetName: 'Custom A', isLoading: false, error: '',
    deletePresetByName: async name => { deleted.push(name); return true; },
    deleteActivePreset: () => assert.fail('Bulk deletion must not depend on the active preset'),
    setActivePresetName: () => assert.fail('Bulk deletion must not change selection to target a record'),
  };
  const render = screenHarness(createPresetScreen, { presetStore: () => store });
  const dialog = openBulkDialog(render);
  assert.deepEqual(dialog.props.items.map(item => item.id), ['Custom A', 'Custom B']);
  assert.match(dialog.props.description, /Mặc định/);
  await dialog.props.onDelete('Custom B');
  await dialog.props.onDelete('Mặc định');
  assert.deepEqual(deleted, ['Custom B'], 'The built-in preset must remain protected');
  dialog.props.onClose();
  assert.ok(!flatten(render()).some(node => node.type?.name === 'BulkDeleteDialog'));
  store.presets = [{ name: 'Mặc định' }];
  store.activePresetName = 'Mặc định';
  button(render(), 'Tùy chọn khác').props.onClick();
  assert.equal(button(render(), 'Xóa tất cả').props.disabled, true);
}

{
  const deleted = [];
  const store = {
    lorebooks: [
      { name: 'World A', book: { entries: [] } },
      { name: 'World B', isGlobal: true, book: { entries: [{ uid: 'rule' }] } },
    ],
    error: '',
    deleteLorebookStrict: async name => { deleted.push(name); return true; },
    deleteLorebook: () => assert.fail('Bulk deletion must use the strict persistence action'),
  };
  const render = screenHarness(createLorebookLibrary, {
    lorebookStore: () => store,
    characterStore: () => ({
      characters: [{ fileName: 'hero.png', card: { name: 'Hero', char_book: { entries: [] } } }],
    }),
  });
  const dialog = openBulkDialog(render);
  assert.deepEqual(dialog.props.items.map(item => item.id), ['World A', 'World B']);
  assert.ok(!dialog.props.items.some(item => item.id.startsWith('__char__:')));
  await dialog.props.onDelete('World B');
  assert.deepEqual(deleted, ['World B']);
  dialog.props.onClose();
  store.lorebooks = [];
  button(render(), 'Tùy chọn khác').props.onClick();
  assert.equal(button(render(), 'Xóa tất cả').props.disabled, true, 'Character books alone do not enable bulk deletion');
}

console.log('Phase 2 bulk deletion selection, confirmation, persistence errors, and protected defaults PASS');
