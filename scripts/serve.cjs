const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../dist/site');
const port = Number(process.env.PORT ?? 8080);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.mp4': 'video/mp4',
  '.zip': 'application/zip'
};

if (!fs.existsSync(path.join(root, 'index.html'))) {
  console.error('请先运行 npm run build 生成本地网站。');
  process.exit(1);
}

const server = http.createServer((req, res) => {
  const end = code => res.writeHead(code).end();
  if (!['GET', 'HEAD'].includes(req.method)) return end(405);
  let name;
  try {
    name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    return end(400);
  }
  if (name.endsWith('/')) name += 'index.html';
  const file = path.resolve(root, '.' + name);
  if (!file.startsWith(root + path.sep) || name.includes('\0')) return end(404);
  const stat = fs.statSync(file, { throwIfNoEntry: false });
  if (!stat?.isFile()) return end(404);

  // The tutorial player seeks within MP4 files using HTTP byte ranges.
  const size = stat.size;
  const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
  const start = range ? Number(range[1]) : 0;
  const last = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (range && start > last) {
    res.setHeader('Content-Range', 'bytes */' + size);
    return end(416);
  }
  res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
  res.setHeader('Accept-Ranges', 'bytes');
  if (range) res.setHeader('Content-Range', 'bytes ' + start + '-' + last + '/' + size);
  res.setHeader('Content-Length', last - start + 1);
  res.writeHead(range ? 206 : 200);
  if (req.method === 'HEAD' || !size) return res.end();
  const stream = fs.createReadStream(file, { start, end: last });
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
});

server.listen(port, '127.0.0.1', () => {
  console.log('http://127.0.0.1:' + server.address().port + '/');
});
