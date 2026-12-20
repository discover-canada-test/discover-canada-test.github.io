// Local server for the promo renderer: serves the repo and saves frames.
// node tools/promo/serve.mjs  ->  http://localhost:5288/tools/promo/promo.html
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, existsSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, extname, join, resolve, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FRAMES = join(ROOT, 'tools', 'promo', 'out', 'frames');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };

createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'POST') {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      if (url.pathname === '/reset') { rmSync(FRAMES, { recursive: true, force: true }); mkdirSync(FRAMES, { recursive: true }); }
      else if (url.pathname.startsWith('/frame/')) writeFileSync(join(FRAMES, url.pathname.slice(7).replace(/\D/g, '') + '.jpg'), Buffer.concat(chunks));
      res.end('ok');
    });
    return;
  }
  let p = normalize(decodeURIComponent(url.pathname)).replace(/^[\\/]+/, '');
  if (/^img[\\/]/.test(p)) p = join('public', p);
  const f = join(ROOT, p);
  if (!f.startsWith(ROOT) || !existsSync(f)) { res.statusCode = 404; return res.end(); }
  res.setHeader('content-type', TYPES[extname(f)] ?? 'application/octet-stream');
  res.end(readFileSync(f));
}).listen(5288, () => console.log('http://localhost:5288/tools/promo/promo.html'));
