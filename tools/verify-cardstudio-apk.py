import sys
from zipfile import ZipFile
from pathlib import Path

apk = Path(sys.argv[1])
assert apk.is_file() and apk.stat().st_size, 'APK missing or empty'
with ZipFile(apk) as bundle:
    files = set(bundle.namelist())
    libraries = sorted(name for name in files if name.startswith('lib/') and name.endswith('.so'))
    abis = {name.split('/')[1] for name in libraries}
    assert abis == {'arm64-v8a'}, f'Unexpected native ABI(s): {sorted(abis)}'
    required = {
        'lib/arm64-v8a/libonnxruntime.so',
        'lib/arm64-v8a/libonnxruntime4j_jni.so',
        'lib/arm64-v8a/liblitertlm_jni.so',
    }
    missing = required - files
    assert not missing, f'Native model runtime missing: {sorted(missing)}'
    for library in libraries:
        print(library)
print('ARM64-only ONNX Runtime + LiteRT-LM packaging verified.')

import hashlib
import json
from pathlib import Path
from zipfile import ZipFile

dist = Path('dist-npm')
manifest = json.loads((dist / 'npm-runtime-build.json').read_text())
lock = Path('build/npm-runtime/package-lock.json').read_bytes()
assert manifest['lockSha256'] == hashlib.sha256(lock).hexdigest()
with ZipFile(sys.argv[1]) as apk:
    prefix = 'assets/public/'
    assert apk.read(prefix + 'index.html') == (dist / 'index.html').read_bytes()
    assert apk.read(prefix + 'modules/app/entry.js') == (dist / 'modules/app/entry.js').read_bytes()
    assert apk.read(prefix + 'npm-runtime-build.json') == (dist / 'npm-runtime-build.json').read_bytes()
    assert len(manifest['replacements']) == 6
    for item in manifest['replacements']:
        data = apk.read(prefix + item['path'])
        assert hashlib.sha256(data).hexdigest() == item['sha256'], item['path']
    assert prefix + 'assets/app-production-v1.3.6.js' not in apk.namelist()
print('APK contains all six locked package-backed runtime adapters; no portable application bundle.')
