import assert from 'node:assert/strict';
import {createCharacterStore,createPresetStore,createLorebookStore} from '../src/app/state/application-stores.js';
import {createCharacterFileCodec} from '../src/features/catalog/character-file.js';
import {createPresetFileCodec} from '../src/features/presets/preset-file.js';
import {createLorebookFileCodec} from '../src/features/world-info/lorebook-file.js';
import {createPastedJsonFile,createJsonImportDialog} from '../src/ui/components/json-import-dialog.js';
globalThis.document={createElement:()=>({relList:{supports:()=>true}})};
const {At:createStore,It:immer}=await import('../assets/recovered/vendor/react-state-runtime.js');
const relaxedJson={default:{parse:JSON.parse}};
const {normalizeLorebook,parseLorebookFile}=createLorebookFileCodec({relaxedJson});
const {parseCharacterFile}=createCharacterFileCodec({relaxedJson,normalizeLorebook});
const {parsePresetFile}=createPresetFileCodec({builtInPreset:{prompts:[]},__stsNormalizePresetConfig:value=>value});
const repository=key=>{
  const records=new Map();
  return {records,async list(){return structuredClone([...records.values()]);},async put(value){records.set(value[key],structuredClone(value));},async add(value){if(records.has(value[key]))throw Error('duplicate');records.set(value[key],structuredClone(value));}};
};
const repositories={characters:repository('fileName'),presets:repository('name')};
const lore=repository('name');
const identity=value=>value;
const character=createCharacterStore({createStore,immer,repositories,prepareRecord:record=>({card:record.card,fileName:record.fileName}),parseCharacter:parseCharacterFile,normalizeDefault:identity,defaultCharacter:{name:'Default'}});
const preset=createPresetStore({createStore,immer,repositories,normalize:identity,defaultPreset:{name:'Default',prompts:[]},parsePreset:parsePresetFile});
const library=createLorebookStore({createStore,immer,repository:lore,parseLorebook:parseLorebookFile});
const cardContent=JSON.stringify({spec:'chara_card_v2',data:{name:'Original',description:'Mô tả',extensions:{},first_mes:'Hello'}});
const presetContent=JSON.stringify({name:'Original',temperature:.7,prompts:[{identifier:'one',name:'Prompt',content:'Text',enabled:true}]});
const loreContent=JSON.stringify({name:'Original',entries:{one:{id:1,key:['key'],content:'Text'}},extensions:{extra:'preserve'}});
const inputs=[
  {name:'Nhân vật thử',content:cardContent,repo:repositories.characters,key:'Nhân vật thử.json',load:async(file,name)=>character.getState().importCharacterStrict(file,undefined,{name,createOnly:true}),verify:value=>{assert.equal(value.card.name,'Nhân vật thử');assert.equal(value.card.description,'Mô tả');assert.equal(value.card.first_mes,'Hello');assert.equal(character.getState().activeCharacterFileName,'Nhân vật thử.json');}},
  {name:'Preset thử',content:presetContent,repo:repositories.presets,key:'Preset thử',load:(file,name)=>preset.getState().importPresetStrict(file,{name,createOnly:true,select:true}),verify:value=>{assert.equal(value.name,'Preset thử');assert.equal(value.temp,.7);assert.equal(value.prompts[0].content,'Text');assert.equal(preset.getState().activePresetName,'Preset thử');}},
  {name:'Sổ tay thử',content:loreContent,repo:lore,key:'Sổ tay thử',load:(file,name)=>library.getState().importLorebookStrict(file,name),verify:value=>{assert.equal(value.name,'Sổ tay thử');assert.equal(value.book.name,'Sổ tay thử');assert.deepEqual(value.book.entries[0].keys,['key']);assert.equal(value.book.entries[0].content,'Text');assert.equal(value.book.extensions.extra,'preserve');}}
];
for(const input of inputs){
  const payload=createPastedJsonFile(' '+input.name+' ',input.content);
  assert.equal(payload.name,input.name);
  assert.equal(await payload.file.text(),input.content);
  await input.load(payload.file,payload.name);
  const saved=input.repo.records.get(input.key);
  input.verify(saved);
  await assert.rejects(input.load(payload.file,payload.name),/tồn tại|duplicate/);
  assert.deepEqual(input.repo.records.get(input.key),saved);
  const malformed=createPastedJsonFile('Invalid','{');
  await assert.rejects(input.load(malformed.file,malformed.name));
  assert.equal(input.repo.records.size,1);
}
for(const name of ['','   ','bad/name','bad\\name','a:b'])assert.throws(()=>createPastedJsonFile(name,'{}'),/Tên không hợp lệ/);
assert.throws(()=>createPastedJsonFile('Good','  '),/trống/);
assert.equal(createPastedJsonFile('A.json','{}').file.name,'A.json');
const same=createPastedJsonFile('Nhân vật thử',JSON.stringify({name:'Normal file import'}));
await character.getState().importCharacterStrict(same.file);
assert.equal(repositories.characters.records.get('Nhân vật thử.json').card.name,'Normal file import');
const jsx=(type,props)=>({type,props});
const jsxRuntime={jsx,jsxs:jsx};
const state=['Tên mẫu','{}',false];let cursor=0;
const react={useState:init=>[state[cursor++]??init,()=>{}],useMemo:fn=>fn(),useRef:value=>({current:value}),useEffect:()=>{}};
let imported=0,closed=0,toast=[],release;
const task=new Promise(resolve=>{release=resolve;});
const Dialog=createJsonImportDialog(()=>({react,jsxRuntime}));
const tree=Dialog({onImport:async(file,name)=>{assert.equal(name,'Tên mẫu');assert.equal(await file.text(),'{}');imported++;await task;},onClose:()=>closed++,showToast:(...args)=>toast.push(args)});
const form=tree.props.children;
const [nameField,textField,buttons]=form.props.children;
assert.equal(nameField.type,'input');assert.equal(nameField.props['aria-label'],'Tên');assert.equal(textField.type,'textarea');assert.equal(textField.props['aria-label'],'Nội dung JSON');
assert.deepEqual(buttons.props.children.map(button=>button.props.children),['Hủy','OK']);
const first=form.props.onSubmit({preventDefault(){}});
const second=form.props.onSubmit({preventDefault(){}});
buttons.props.children[0].props.onClick();assert.equal(closed,0,'pending import cannot cancel after starting write');
release();await Promise.all([first,second]);
assert.equal(imported,1);assert.equal(closed,1);assert.equal(toast[0][1],'success');
console.log('Pasted JSON: real codecs, atomic new-only saves, duplicate and malformed protection, exact dialog controls and submission guard PASS');
