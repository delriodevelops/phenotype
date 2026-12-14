// The Content-Security-Policy of the site, written into public/_headers (Cloudflare Workers assets and Pages both read
// it). Run by tools/build-pages.mjs after the pages are built, because the inline scripts (the language and motion
// policies) are allowed by their SHA-256, and those change with the pages.
// Only the block between the two markers is ours: everything else in _headers is left as it is; without the markers,
// the block is appended.
//   node tools/csp.mjs
//
// What is allowed, and why:
//   script-src   this site, plus jsDelivr: the pinned runtimes the scan already loads (transformers.js, MediaPipe
//                tasks-vision, onnxruntime-web, delaunator). 'wasm-unsafe-eval' lets their WebAssembly compile; no
//                'unsafe-eval', no 'unsafe-inline' (the two inline scripts go by hash).
//   connect-src  this site, the model hosts (jsDelivr, MediaPipe's models on storage.googleapis.com, Hugging Face for
//                the on-device potential), and the three AI providers a visitor may connect with their own key.
//                data:/blob: because transformers.js reads the canvas it is given as a data: URL.
//   style-src    'unsafe-inline' stays: the pages and scripts set style="" attributes (bars, the hundred dots).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PAGES = ['public/index.html', 'public/como-funciona.html', 'public/en/index.html', 'public/en/como-funciona.html'];
const BEGIN = '# >>> csp (tools/csp.mjs: generated, do not edit by hand)', END = '# <<< csp';
export const AI_HOSTS = ['https://openrouter.ai', 'https://api.openai.com', 'https://generativelanguage.googleapis.com'];
const CDN = 'https://cdn.jsdelivr.net';
const MODELS = ['https://storage.googleapis.com', 'https://huggingface.co', 'https://*.huggingface.co', 'https://*.hf.co'];

export function inlineHashes(html) {
  const out = new Set();
  for (const m of html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi)) {
    const attrs = m[1] || '';
    if (/\ssrc=/.test(attrs) || /type="application\/(ld\+)?json"/.test(attrs)) continue; // data blocks are not run
    out.add(`'sha256-${createHash('sha256').update(m[2], 'utf8').digest('base64')}'`);
  }
  return out;
}

export function policy(hashes) {
  return [
    "default-src 'self'",
    `script-src 'self' ${CDN} 'wasm-unsafe-eval' ${[...hashes].sort().join(' ')}`,
    `connect-src 'self' ${CDN} ${MODELS.join(' ')} ${AI_HOSTS.join(' ')} data: blob:`,
    "worker-src 'self' blob:",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export function writeCsp() {
  const hashes = new Set();
  for (const p of PAGES) for (const h of inlineHashes(readFileSync(join(root, p), 'utf8'))) hashes.add(h);
  const block = [BEGIN, '/*', `  Content-Security-Policy: ${policy(hashes)}`, '  Referrer-Policy: strict-origin-when-cross-origin', '  X-Content-Type-Options: nosniff', END].join('\n');
  const file = join(root, 'public/_headers');
  const now = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const at = now.indexOf(BEGIN), to = now.indexOf(END);
  const next = at >= 0 && to > at ? now.slice(0, at) + block + now.slice(to + END.length) : `${now.replace(/\s*$/, '')}${now.trim() ? '\n\n' : ''}${block}\n`;
  if (next !== now) writeFileSync(file, next);
  return hashes.size;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) console.log(`_headers: CSP with ${writeCsp()} inline script hashes`);
