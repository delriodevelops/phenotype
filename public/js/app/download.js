// Resumable model downloads, for phones on a shaky connection and for multi-GB files alike. Works in a page or a worker.
//   download(cache, url, size, report) → Blob
//   downloadBig(cache, url, size, report) → Blob, for files over ~100 MB: fetched as 64 MB byte ranges, four at a time,
//     each kept as its own cache entry (Chromium's Cache Storage fails on a single entry of ~1.7 GB, and a cut costs
//     one piece, not the file)
//   · the body streams straight into Cache Storage as it arrives (never held whole in JS memory), and each file is kept
//     on its own, so a dropped connection or a closed tab resumes from the files already in, not from zero
//   · every file is retried with a back-off, and one that stalls (no byte for 25 s) is cut and fetched again
//   · report(bytes) is called with how much of this file has come so far
const TRIES = 5, STALL_MS = 25000;

export const openCache = async (name) => { try { return await caches.open(name); } catch { return null; } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const online = () => (navigator.onLine === false ? new Promise((r) => addEventListener('online', r, { once: true })) : null);

// a body that errors when no byte arrives for STALL_MS, and counts what goes through
function watched(body, onBytes, ctrl) {
  let timer = null;
  const arm = () => { clearTimeout(timer); timer = setTimeout(() => ctrl.abort(new Error('stalled')), STALL_MS); };
  arm();
  return body.pipeThrough(new TransformStream({
    transform(chunk, out) { arm(); onBytes(chunk.byteLength); out.enqueue(chunk); },
    flush() { clearTimeout(timer); },
  }));
}

async function cachedPart(cache, url, size) {
  try {
    const hit = await cache?.match(url); if (!hit) return null;
    const b = await hit.blob(); if (b.size === size) return b;
    await cache.delete(url);
  } catch {}
  return null;
}

export async function download(cache, url, size, report, { range = null, key = url } = {}) {
  const have = await cachedPart(cache, key, size);
  if (have) { report(size); return have; }
  let lastErr;
  for (let t = 0; t < TRIES; t++) {
    if (t) { await online(); await wait(Math.min(8000, 800 * 2 ** (t - 1))); }
    const ctrl = new AbortController();
    let got = 0; report(0);
    try {
      const r = await fetch(url, { signal: ctrl.signal, ...(range ? { headers: { Range: `bytes=${range[0]}-${range[1]}` } } : {}) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      if (range && r.status !== 206) throw new Error('sin rangos');
      const streams = !!(r.body && typeof TransformStream === 'function');
      const body = streams ? watched(r.body, (n) => report((got += n)), ctrl) : null;
      if (cache && body) {
        // straight to disk; read back from the cache, which keeps it on disk, not in the JS heap
        await cache.put(key, new Response(body, { headers: { 'content-type': 'application/octet-stream' } }));
        const b = await cachedPart(cache, key, size);
        if (b) { report(size); return b; }
        throw new Error('modelo incompleto');
      }
      const b = body ? await new Response(body).blob() : await r.blob();
      if (b.size !== size) throw new Error('modelo incompleto');
      report(size);
      return b;
    } catch (err) {
      lastErr = err;
      // a cache that refuses the write (private mode, quota) must not cost the download: go on without it
      if (cache && /quota|storage|cache/i.test(String(err?.name) + String(err?.message))) cache = null;
    }
  }
  throw new Error(`modelo: ${lastErr?.message || lastErr}`);
}

export async function downloadBig(cache, url, size, report, { piece = 64 * 2 ** 20, parallel = 4 } = {}) {
  const n = Math.ceil(size / piece), got = new Array(n).fill(0), out = new Array(n);
  const tell = () => report(got.reduce((a, b) => a + b, 0));
  let next = 0;
  const lane = async () => {
    while (next < n) {
      const i = next++, a = i * piece, b = Math.min(size, a + piece) - 1;
      out[i] = await download(cache, url, b - a + 1, (k) => { got[i] = k; tell(); }, { range: [a, b], key: `${url}#${i}` });
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, n) }, lane));
  const blob = new Blob(out);
  if (blob.size !== size) throw new Error('modelo incompleto');
  return blob;
}

// ask the browser to keep what was downloaded (Safari evicts script storage after a week without a visit)
export function keepStorage() { try { navigator.storage?.persist?.().catch(() => {}); } catch {} }
