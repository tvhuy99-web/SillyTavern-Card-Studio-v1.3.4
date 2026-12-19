import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { verifyAssetInventory, copiedAssets, hostSource, productionOutput, entrySource, entryOutput } from '../build/asset-manifest.mjs';
import { buildCardRuntimeRendererScript as sourceRenderer, normalizeCardRuntimeMarkup as sourceNormalize } from '../src/runtime/card-runtime/renderer.js';
import { buildCardRuntimeRendererScript as portableRenderer, normalizeCardRuntimeMarkup as portableNormalize } from '../assets/card-runtime-renderer-v1.3.6.js';

const require = createRequire(import.meta.url);
const { inventory, compareInventories } = require('./audit-f02-factory-parity.cjs');
const root = new URL('../', import.meta.url);
const git = args => execFileSync('git', args, {cwd:fileURLToPath(root),encoding:'utf8',maxBuffer:32 * 1024 * 1024});
const reviewed = '186969d0e1b1e23696226ed01821e768f8451420';
const accepted = '8f4e6889e9730711d423a1f62e1942d623777490';
const isSource = name => name.startsWith('src/') && !name.startsWith('src/vendor/') && name.endsWith('.js');
const read = name => readFile(new URL(name,root),'utf8');
const historical = ref => git(['ls-tree','-r','--name-only',ref,'src']).trim().split('\n').filter(isSource).sort().map(name => [name,git(['show',ref+':'+name])]);

async function walk(directory) {
  const entries = await readdir(new URL(directory+'/',root),{withFileTypes:true});
  const files = await Promise.all(entries.map(entry => entry.isDirectory() ? walk(directory+'/'+entry.name) : [directory+'/'+entry.name]));
  return files.flat();
}

function strictFactoryParity(expected,current) {
  const report = compareInventories(expected,current);
  assert.equal(report.ok && report.moved.length===0 && report.added.length===0,true,JSON.stringify(report,null,2));
  return report;
}

// Ensure the strict comparison rejects changes rather than learning them from
// the source under test. The reviewed ref is immutable and never HEAD.
const fixture = inventory([['src/test.js','export function createExample() { return 1; }']]);
assert.throws(()=>strictFactoryParity(fixture,inventory([['src/test.js','export function createExample() { return 2; }']])));
assert.throws(()=>strictFactoryParity(fixture,inventory([['src/moved.js','export function createExample() { return 1; }']])));
assert.throws(()=>strictFactoryParity(fixture,new Map()));
assert.throws(()=>strictFactoryParity(fixture,inventory([['src/test.js','export function createExample() { return 1; } export function createExtra() {}']])));

const sources = await Promise.all((await walk('src')).filter(isSource).sort().map(async name=>[name,await read(name)]));
const current = inventory(sources);
const expected = inventory(historical(reviewed));
// Static disclosure rendering intentionally changed one message-list factory.
// Pin the complete module (including its non-factory helpers) and the new AST.
// Every other factory still uses the original immutable migration reference.
const listPath = 'src/features/chat/ui/messages/message-list.js';
assert.equal(git(['hash-object', listPath]).trim(), '780387d10fd5a4c1260395a949215c642d52e441', 'Unexpected message list changes');
const previousList = expected.get('createMessageList');
assert.equal(previousList.file, listPath);
assert.equal(previousList.hash, 'a92c08b5cd1974cc7882f0d3ebeabfdd5c8e5260c1c0f4981c6ef9670c7247cc');
expected.set('createMessageList', { ...previousList, line: 55,
  hash: '6884c803761a6c1fff36d06f0b20e809637a3bf9adae795bea747cb111c460c2' });
// Deliberate changes to these reviewed feature modules since the immutable
// migration reference. Pin the entire source blob (including helpers), then
// read its factory AST from the pinned Git object, not from mutable worktree
// contents. Only existing factory identities in these explicitly listed
// modules can change; unrelated factories still use the original reference.
const reviewedFeatureModules = [
  // Chronological per-turn diagnostics, retry actions and normal prompt history preview.
  ["src/diagnostics/ui/summary-log-panel.js", "8188a7d21257675359a093063bd5fb730a0bad04", ["createSummaryLogPanel"]],
  // Missing-summary toast wiring.
  ["src/features/chat/hooks/use-conversation.js", "dac3bfad062860a314921ed9c4330a7dc02d672c", ["createConversationHook"]],
  // Prompt HTML preservation and cached interactive splits.
  ["src/features/chat/regex-processing.js", "a5461580556747662fc2ef3b11a41b00c3b53afe", ["createRegexProcessing"]],
  // Expose the current session history formatter for diagnostics.
  ["src/features/chat/hooks/use-chat-session.js", "be1ee9cec6af55b482a1e9bfe0879835080d36c8", ["createChatSessionHook","createStoryAdvance"]],
  // Manual retry busy state.
  ["src/features/chat/ui/chat-session-screen.js", "53a2d000724bbf7da722dcb199d14ee3b1392862", ["createChatSessionScreen"]],
  // History macro performance and lazy lookups.
  ["src/features/prompts/macro-processing.js", "c04c13666da1a1fd0f5c53afc462aa7a0ba8bf87", ["createMacroProcessing"]],
  // Chronologically mixed long-term memory in prompt diagnostics.
  ["src/features/prompts/prompt-assembler.js", "dd7b9c85a2ba50771a335201867f782dc00a634a", ["createPromptAssembler"]],
  // Model-specific AI Studio thinking catalog and cache.
  ["src/providers/aistudio/model-catalog.js", "805879f5c1ecd279d6da0a494a74b506e0fe9847", ["createAiStudioModelCatalog"]],
  // Resolve AI Studio thinking by selected model.
  ["src/providers/aistudio/text.js", "10b2dde71eba2cb7305517fb1663297aea661b8f", ["createAiStudioTextProvider"]],
  // Separate Chat and Tool thinking routing.
  ["src/providers/common/host-provider-bindings.js", "6b7a5e91b2a45ea501bf3dbaa666882e6cef2655", ["createHostConnectionServices","createHostGenerationBindings"]],
  // Per-model thinking settings and provider resolution.
  ["src/providers/common/provider-registry.js", "fa03dfd0ad22f1fdc457c7e35d43cc8459e81f5f", ["createProviderRegistry"]],
  // Preserve edited model response source for future last_turn.
  ["src/runtime/card-runtime/host/chat-rpc.js", "5763390d1351d2a8daa9108ac7506ed58fbedb61", ["createChatRpcHandlers"]],
  // Dynamic per-model thinking settings.
  ["src/ui/settings/connection-settings-screen.js", "c05948a075d670038ad897c7dac45beaecf755d2", ["createConnectionSettingsScreen"]],
  // Preserve per-model thinking when switching model.
  ["src/ui/settings/quick-connection-dialog.js", "83acb7e231bbc73d69986124385ef3a60d4162e5", ["createQuickConnectionDialog"]],
];
for (const [modulePath, reviewedBlob, factoryNames] of reviewedFeatureModules) {
  assert.equal(git(['hash-object', modulePath]).trim(), reviewedBlob, 'Unexpected reviewed feature change: '+modulePath);
  const reviewedFactories = inventory([[modulePath, git(['cat-file','blob',reviewedBlob])]]);
  assert.deepEqual([...reviewedFactories.keys()].sort(), [...factoryNames].sort(), 'Unexpected reviewed factory identities: '+modulePath);
  for (const factoryName of factoryNames) {
    assert.equal(expected.get(factoryName)?.file, modulePath, 'Reviewed factory must retain its original owner: '+factoryName);
    expected.set(factoryName, reviewedFactories.get(factoryName));
  }
}
const report = strictFactoryParity(expected,current);
const old = inventory(historical(accepted));
const migration = compareInventories(old,current);
assert.equal(migration.missing.length,0,'Historical factory identities lost: '+JSON.stringify(migration.missing));

// Repository transaction and initialization ownership checks are exact for
// the reviewed live implementation. No current file is its own reference.
const protectedPaths = new Set(['src/app/host.js','src/app/persistence/entity-repositories.js']);
for (const [name] of sources) if (name.startsWith('src/app/composition/') || name.startsWith('src/app/persistence/repositories/') || name.startsWith('src/runtime/card-runtime/renderer/') || name==='src/runtime/card-runtime/renderer.js') protectedPaths.add(name);
for (const name of protectedPaths) assert.equal(await read(name),git(['show',reviewed+':'+name]),'Unreviewed ownership implementation change: '+name);

await verifyAssetInventory();
const { createRpcClient } = await import('../src/runtime/card-runtime/bridge/rpc-client.js');
const { buildCardRuntimeCoreScript } = await import('../assets/card-runtime-core-builder-v1.3.6.js');
const embeddedRpc = createRpcClient.toString().replaceAll('</script','<\\/script').replaceAll('<!--','<\\!--');
assert.ok(buildCardRuntimeCoreScript({}).includes(embeddedRpc),'Generated runtime lost canonical embedded RPC factory');
const outputs = new Map([...copiedAssets,[hostSource,productionOutput],[entrySource,entryOutput]]);
for (const [name,factory] of current) {
  if (factory.file==='src/runtime/card-runtime/bridge/rpc-client.js' && name==='createRpcClient') continue; // Verified embedded classic-script owner above.
  const output = outputs.get(factory.file);
  assert.ok(output,'Factory has no portable owner: '+name+' in '+factory.file);
  assert.ok(inventory([[output,await read(output)]]).has(name),'Factory missing from portable owner: '+name);
}

let rendererCases = 0;
for (const html of ['', '<div>Xin chào</div>', '<script>console.log("a")</script>', '<%= getvar("stat_data.hp") %>', '<!--probe-->']) {
  for (const descriptors of [null, [], [{id:'probe',type:'module',content:'</script>\\n',async:true}]]) {
    for (const options of [{},{executeScripts:false},{executeScripts:true,runtimeMode:'preview'}]) {
      const canonical = sourceRenderer(html,descriptors,options);
      assert.equal(portableRenderer(html,descriptors,options),canonical,'Live renderer output drift');
      assert.doesNotThrow(()=>new Function(canonical));
      rendererCases++;
    }
  }
  assert.equal(portableNormalize(html),sourceNormalize(html));
}
console.log(JSON.stringify({ok:true,reviewed,accepted,reviewedFactories:report.currentFactories,historicalFactoryIdentities:old.size,changedHistoricalFactories:migration.modifiedCount,movedHistoricalFactories:migration.movedCount,addedFactories:migration.added.length,protectedModules:protectedPaths.size,rendererCases},null,2));
