// CLIP in the browser (Xenova/clip-vit-base-patch32, 8-bit image tower, transformers.js from jsDelivr), served from
// this site rather than Hugging Face (no third-party rate limits). The 89 MB ONNX file is stored as four parts under
// models/clip/onnx/ (Cloudflare serves files up to 25 MB). The text embeddings the scan needs are precomputed
// (models/te.json, models/sex.json), so the text tower is never loaded.
//
// The parts come through download.js (streamed into Cache Storage, resumed part by part, retried), and only one copy
// of the model is in memory at the end, the one the runtime reads.
import { download, openCache, keepStorage } from './download.js';

const TJS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.0.2';
const BASE = new URL('../../models/', import.meta.url).href; // …/models/
const ONNX = 'vision_model_quantized.onnx';
const STORE = 'phenotype-clip-v2'; // the four parts, each on its own
const OLD = 'phenotype-clip-v1'; // the joined file earlier visits kept: still used when it is there
async function joinedModel() {
  const dir = `${BASE}clip/onnx/`;
  try { if (await caches.has(OLD)) { const hit = await (await caches.open(OLD)).match(dir + ONNX); if (hit) return hit; } } catch {}
  keepStorage();
  const meta = await (await fetch(`${dir}vision_model_quantized.parts.json`)).json();
  const cache = await openCache(STORE);
  // the four parts download together; every chunk reports how far along the whole model is ('phenotype:model')
  const done = meta.parts.map(() => 0);
  const tell = () => { try { dispatchEvent(new CustomEvent('phenotype:model', { detail: { loaded: done.reduce((a, b) => a + b, 0), total: meta.total } })); } catch {} };
  const parts = await Promise.all(meta.parts.map((p, i) => download(cache, dir + p.name, p.bytes, (n) => { done[i] = n; tell(); })));
  const blob = new Blob(parts, { type: 'application/octet-stream' });
  if (blob.size !== meta.total) throw new Error('modelo incompleto');
  return new Response(blob, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(blob.size) } });
}

let visionP = null;
export function preloadClip() {
  visionP ??= (async () => {
    const T = await import(TJS);
    T.env.allowRemoteModels = false;
    T.env.allowLocalModels = true;
    T.env.localModelPath = BASE;
    T.env.useBrowserCache = false;
    T.env.useCustomCache = true;
    T.env.customCache = {
      match: async (key) => (String(key).endsWith(ONNX) ? joinedModel() : undefined),
      put: async () => {},
    };
    // one thread: without cross-origin isolation the runtime has one anyway, and asking for more on a phone only
    // reserves memory it may not get
    try { T.env.backends.onnx.wasm.numThreads = 1; } catch {}
    const [proc, vision] = await Promise.all([
      T.AutoProcessor.from_pretrained('clip'),
      T.CLIPVisionModelWithProjection.from_pretrained('clip', { dtype: 'q8' }),
    ]);
    return { T, proc, vision };
  })();
  visionP.catch(() => { visionP = null; });
  return visionP;
}

// unit-length CLIP image embedding (512) of a prepared 224 canvas
export async function embedImage(canvas) {
  const { T, proc, vision } = await preloadClip();
  const img = await T.RawImage.fromURL(canvas.toDataURL('image/jpeg', 0.92)); // as calibrated: keep the JPEG pass
  return (await vision(await proc(img))).image_embeds.normalize(2, -1).tolist()[0];
}
