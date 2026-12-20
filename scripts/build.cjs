const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createHash } = require('node:crypto');
const ai = require('./ai-bundle.cjs');
const addTutorialLink = require('./entry.cjs');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file));
const text = file => read(file).toString('utf8');
const src = file => text('src/' + file);
const json = value => JSON.stringify(value).replace(/<\/script/gi, '<\\/script');
const inline = (file, type) => 'data:' + type + ';base64,' + read(file).toString('base64');

// Keep the decimal seconds used by the original tutorial timeline.
const timed = rows => json(rows).replace(/("start":\d+),/g, '$1.0,');

function withLicense(html, editor) {
  const notices = [
    'Dieying Pintu · https://github.com/IndanthronBlue/pintu',
    'The MIT license covers original software and the original feather and fur model.',
    'Photographs, artwork, video and lesson content are excluded.',
    text('LICENSE')
  ];
  if (editor) notices.push('ONNX Runtime Web', text('vendor/onnxruntime-web/LICENSE'));
  return html.replace('</head>', () => '<!--\n' + notices.join('\n') + '-->\n</head>');
}

function fill(html, values) {
  for (const [key, value] of Object.entries(values)) {
    if (!html.includes(key)) throw Error('Missing template marker ' + key);
    html = html.replaceAll(key, () => value);
  }
  return html;
}

function samples() {
  // Embed only the reviewed, reduced photos listed in the manifest.
  return require('../src/samples/index.json').map(({ name, file, sha }) => {
    const bytes = read('src/samples/' + file);
    if (createHash('sha256').update(bytes).digest('hex') !== sha) {
      throw Error('Unverified public sample ' + file);
    }
    return { name, data: bytes.toString('base64') };
  });
}

function editor() {
  const modules = [
    'document', 'geometry', 'render', 'labels', 'exchange', 'panels',
    'viewport', 'files', 'export', 'actions', 'models', 'matte', 'components',
    'selection', 'prompts', 'ai-panel', 'inspection', 'gestures', 'repairs',
    'auto-edge', 'local-process', 'local', 'enhancement', 'ai', 'init'
  ];
  const studio = modules.map(name => src('studio/' + name + '.js')).join('\n');
  const icons = require('../vendor/lucide/icons.json');
  const iconLicense = text('vendor/lucide/LICENSE').replaceAll('---', '===');
  const html = fill(src('ui.html'), {
    '<!--STUDIO_HTML-->': src('studio/studio.html') + ai.worker() +
      '<script id="sDetailWorker" type="text/plain">' + src('studio/detail-worker.js') + '</script>',
    '/*STYLE*/': ['style.css', 'studio/studio.css', 'annotations.css'].map(src).join('\n'),
    '/*ICONS*/': json(icons),
    '/*SAMPLES*/': json(samples()),
    '///ENGINE': src('engine.js'),
    '///SHAPES': src('shapes.js'),
    '///BLEND': src('blend.js'),
    '///ENCODER': src('jpeg-rows.js') + '\n' + src('encode-worker.js'),
    '///LARGE_EXPORT': src('large-export.js'),
    '///ANNOTATIONS': ['annotations.js', 'annotation-ui.js', 'annotation-batch.js'].map(src).join('\n'),
    '///APP': src('app.js'),
    '///STUDIO': fill(studio, { '/*AI_MODELS*/': json(ai.meta) }),
    '</body>': '<!--\nSample photographs © IndanthronBlue (reduced copies)\n\nIcons\n' +
      iconLicense + '\n-->\n</body>'
  });
  return withLicense(html, true);
}

const timeline = require('../src/tutorial/chapters.json');
const chapterId = i => 'ch' + String(i).padStart(2, '0');

function tutorial(offline) {
  const chapters = timeline.chapters.map((chapter, i) => ({
    ...chapter, img: inline('src/tutorial/thumbs/' + chapterId(i) + '.jpg', 'image/jpeg')
  }));
  const files = require('../src/tutorial/files.json').map(item => ({
    ...item, uri: inline('src/tutorial/practice/' + item.name, 'application/octet-stream')
  }));
  const seconds = Math.round(timeline.duration);
  const display = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2,'0')).join(':');
  const values = {
    '%%TOTAL%%': String(timeline.duration),
    '%%DURATION%%': display,
    '%%FILMHASH%%': timeline.sha256 || '',
    '%%COUNT%%': String(chapters.length),
    '%%CHAPTERS%%': timed(chapters),
    '%%CUES%%': timed(require('../src/tutorial/cues.json')),
    '%%FILES%%': json(files),
    '%%LOGO%%': inline('src/tutorial/logo.png', 'image/png'),
    '%%POSTER%%': inline('src/tutorial/poster.jpg', 'image/jpeg'),
    '%%BUNDLE%%': offline ? inline('tutorial/practice.zip', 'application/zip') : './practice.zip'
  };
  if (!offline) {
    values['%%PLAYER%%'] = src('tutorial/player.js');
    values['%%FILMSIZE%%'] = timeline.sizeMB + ' MB';
  }
  const template = src('tutorial/' + (offline ? 'offline' : 'online') + '.tpl');
  return withLicense(fill(template, values), false);
}

function build(pages = false) {
  if (pages && (!/^[a-f0-9]{64}$/.test(timeline.sha256) || !(timeline.sizeMB > 0))) {
    throw Error('Missing tutorial MP4 metadata. Check src/tutorial/chapters.json');
  }
  const payload = ai.models(!pages);
  const base = editor();
  const site = pages ? '' : 'dist/site/';
  const output = {
    [site + 'index.html']: addTutorialLink(base.replace('<script id="sSegWorker"',
      '<script id="sEdgeModel" type="text/plain">' + read('ai/' + ai.meta.edge.file).toString('base64') +
      '</script>\n<script id="sSegWorker"')),
    [site + 'tutorial/index.html']: tutorial(false)
  };
  const assets = [
    'ai/LICENSES.txt', ...Object.values(ai.meta).map(model => 'ai/' + model.file),
    'tutorial/practice.zip',
    ...timeline.chapters.map((_, i) => 'tutorial/media/' + chapterId(i) + '.mp4')
  ];
  for (const asset of assets) fs.accessSync(path.join(root, asset), fs.constants.R_OK);
  if (!pages) {
    const marker = '<script id="sSegWorker"';
    output['dist/offline/叠映拼图.html'] = addTutorialLink(fill(base, { [marker]: payload + marker }), true);
    output['dist/offline/叠映拼图教程导航.html'] = tutorial(true);
    for (const asset of assets) {
      const file = path.join(root, site, asset);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.copyFileSync(path.join(root, asset), file);
    }
  }
  for (const [name, html] of Object.entries(output)) {
    const code = html.match(/<script>([\s\S]*?)<\/script>/);
    if (!code) throw Error('Missing script in ' + name);
    new vm.Script(code[1], { filename: name });
  }
  for (const [name, html] of Object.entries(output)) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, html);
    console.log(name, Buffer.byteLength(html), 'bytes');
  }
}

if (require.main === module) build(process.argv.includes('--pages'));
module.exports = { build };
