const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file));
const meta = require('../src/studio/models.json');

function script(name, body) {
  return '<script id="' + name + '" type="text/plain">' +
    body.replace(/<\/script/gi, '<\\/script') + '</script>\n';
}

// Link the runtime to its own factory so a classic worker also runs on file://.
function worker() {
  const vendor = file => read('vendor/onnxruntime-web/' + file).toString();
  const factory = vendor('ort-wasm-simd-threaded.mjs')
    .split('export default ortWasmThreaded;')[0]
    // The factory constructs this name even with wasmBinary supplied.
    // A blob worker URL cannot be used as a base for a relative URL.
    .replace('(new URL("ort-wasm-simd-threaded.wasm",import.meta.url)).href', '"embedded.wasm"')
    .replaceAll('import.meta.url', 'self.location.href');
  if (!factory.includes('"embedded.wasm"')) throw Error('Unsupported ONNX WASM factory');
  const runtime = vendor('ort.wasm.min.js')
    .replace('(await import(/*webpackIgnore:true*/e)).default', 'ortWasmThreaded')
    .replace(/\/\/# sourceMappingURL=.*/, '');
  if (!runtime.includes('=>ortWasmThreaded,')) throw Error('Unsupported ONNX Runtime bundle');
  return script('sSegWorker', [factory, runtime, read('src/studio/wildlife-worker.js'),
    read('src/studio/edge-worker.js'), read('src/studio/segment-worker.js')].join('\n'));
}

function models(embed) {
  let payload = '';
  for (const [id, { file, sha, size }] of Object.entries(meta)) {
    const bytes = read('ai/' + file);
    if (bytes.length !== size || createHash('sha256').update(bytes).digest('hex') !== sha) {
      throw Error('Model verification failed for ' + file);
    }
    if (embed) payload += script('sOffline-' + id, bytes.toString('base64'));
  }
  if (embed) payload += script('sLicenses', read('ai/LICENSES.txt').toString('base64'));
  return payload;
}

module.exports = { meta, worker, models };
