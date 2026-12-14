// Zero-dependency static server for local development: serves ./public on http://localhost:5300.
// node serve.mjs --lan (npm run dev:lan) opens it to your wifi, for phone testing.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = join(import.meta.dirname, 'public');
const PORT = Number(process.env.PORT || 5300), HOST = process.argv.includes('--lan') ? '0.0.0.0' : (process.env.HOST || '127.0.0.1');
// public/_headers, as Cloudflare applies it (path patterns with a trailing *), so the dev server runs under the same
// Content-Security-Policy as the published site. Read on every request: a rebuild is picked up at once.
async function headersFor(path) {
  const out = {};
  let text = ''; try { text = await readFile(join(ROOT, '_headers'), 'utf8'); } catch { return out; }
  let match = false;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) { const p = line.trim(); match = p.endsWith('*') ? path.startsWith(p.slice(0, -1)) : path === p; continue; }
    const i = line.indexOf(':'); if (match && i > 0) out[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  return out;
}
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };

createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
  if (path.includes('..')) { res.writeHead(400); return res.end(); }
  let file = join(ROOT, path || 'index.html');
  try { if ((await stat(file)).isDirectory()) file = join(file, 'index.html'); } catch {}
  try {
    const body = await readFile(file);
    res.writeHead(200, { ...(await headersFor(`/${path.replace(/\\/g, '/')}`)), 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(body);
  } catch { res.writeHead(404); res.end('Not found'); }
}).listen(PORT, HOST, () => console.log(`PHENOTYPE → http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`));
