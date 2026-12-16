import assert from 'node:assert/strict';
import { createMessageList } from '../src/features/chat/ui/messages/message-list.js';
import { createRegexProcessing } from '../src/features/chat/regex-processing.js';
import { createMarkdownRuntime } from '../src/vendor/markdown-runtime.js';

const panel = '<details>\n<summary>📋 Trạng thái</summary>\n\n| A | B | C | D | E |\n| :--- | :---: | :---: | :--- | :--- |\n| An | B | 12% · (+1%) | D | 中文 |\n\n</details>';
const { markdown } = createMarkdownRuntime();
const { processRegex } = createRegexProcessing();
const react = {
  memo: fn => fn, useRef: current => ({ current }), useEffect() {}, useLayoutEffect() {},
  useState: value => [typeof value === 'function' ? value() : value, () => {}],
};
function render(messages, engineMode, scripts = [], isLoading = false) {
  const frames = [], chats = [];
  const jsx = (type, props) => {
    if (type === 'frame') frames.push(props);
    if (type === 'chat') chats.push(props);
    return null;
  };
  const List = createMessageList(react, () => ({
    react, getRuntimeEngineMode: () => engineMode, getCompatibilityMode: () => 'full',
    useSpeech: () => ({ settings: {} }), CardFrame: 'frame', ChatMessage: 'chat',
    jsxRuntime: { jsx, jsxs: jsx },
  }));
  List({ messages, scripts, isLoading });
  return { frames, chats };
}
for (const mode of ['official-local', 'legacy']) {
  const result = processRegex('Story\n' + panel, [], [2], { engineMode: mode });
  const messages = Array.from({ length: 10 }, (_, id) => Object.freeze({
    id, role: 'model', content: result.displayContent,
    interactiveHtml: result.interactiveHtml, interactiveHtmlBlocks: result.interactiveHtmlBlocks,
  }));
  assert.ok(messages[0].interactiveHtml);
  const first = render(messages, mode);
  assert.equal(first.frames.length, 0);
  assert.equal(first.chats.length, 10);
  const html = markdown.parse(first.chats[0].message.content);
  assert.equal(html.match(/<details>/g)?.length, 1);
  assert.ok(html.includes('<table>') && html.includes('12% · (+1%)'));
  const sending = render([...messages, { id: 11, role: 'user', content: 'next' }], mode, [], true);
  assert.equal(sending.frames.length, 0);
  assert.equal(sending.chats[0].message, first.chats[1].message);
  assert.equal(render(messages, mode, [{ enabled: true }]).frames.length, 10);
  assert.equal(messages[0].content, result.displayContent);
}
for (const html of ['<script>test()</script>', '<button>Run</button>', '<div onclick="run()">test</div>', '<style>p{}</style>']) {
  const interactiveHtml = panel.replace('</details>', html + '</details>');
  assert.equal(render([{id:1, role:'model', content:'Test', interactiveHtml}], 'official-local').frames.length, 1);
}
console.log('Static status panels: single Markdown table, stable history, no card frames, scripted cards retained');
