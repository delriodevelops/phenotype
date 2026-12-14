// The generative pass of the potential, in its own thread: SD-Turbo (Stability AI, one step) on WebGPU, image to image.
// It never sees anything but the 512 × 512 crop the page hands it, and nothing leaves the device: the models come
// down once from Hugging Face into Cache Storage, the photo stays in this worker's memory.
//   in : { type: 'load' }                          → { type: 'progress', loaded, total } … { type: 'ready', ms }
//        { type: 'run', id, rgba, prompt, t, seed } → { type: 'done', id, rgba, ms }
//        { type: 'free' }                          → the sessions are released (the GPU memory goes back)
//   rgba is a 512 × 512 × 4 Uint8ClampedArray (transferred); prompt is a row of prompts.bin; t is the timestep the
//   photo is noised to (higher = freer, less faithful); the same seed for every tier keeps them one series.
import { download, downloadBig, openCache, keepStorage } from '../download.js';

const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.webgpu.min.mjs';
const REPO = 'https://huggingface.co/schmuell/sd-turbo-ort-web/resolve/ace89b7d2cd849f9a73914cdbb8a3ea60c853dd1/';
const FILES = {
  vae_encoder: ['vae_encoder/model.onnx', 68430468, { batch_size: 1, num_channels: 3, height: 512, width: 512 }],
  unet: ['unet/model.onnx', 1733430199, { batch_size: 1, num_channels: 4, height: 64, width: 64, sequence_length: 77 }],
  vae_decoder: ['vae_decoder/model.onnx', 99094314, { batch_size: 1, num_channels_latent: 4, height_latent: 64, width_latent: 64 }],
};
export const TOTAL = Object.values(FILES).reduce((s, f) => s + f[1], 0);
const PROMPTS = new URL('../../../models/potential/prompts.bin', import.meta.url).href;
const STORE = 'phenotype-sdturbo-v1', SCALE = 0.18215, N = 512, LAT = 64, SEQ = 77 * 1024;

// Euler, scaled-linear betas (0.00085 → 0.012 over 1000 steps): σ(t) = √((1 − ᾱ) / ᾱ)
const SIGMA = (() => {
  const out = new Float64Array(1000); let a = 1;
  for (let i = 0; i < 1000; i++) { const b = (Math.sqrt(0.00085) + (Math.sqrt(0.012) - Math.sqrt(0.00085)) * (i / 999)) ** 2; a *= 1 - b; out[i] = Math.sqrt((1 - a) / a); }
  return out;
})();

// float16 ↔ float32 (ORT takes a Uint16Array for float16 where the browser has no Float16Array)
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
function toHalf(a) {
  const out = new Uint16Array(a.length);
  for (let i = 0; i < a.length; i++) {
    f32[0] = a[i]; const x = u32[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 112, m = x & 0x7fffff;
    out[i] = e <= 0 ? s : e >= 31 ? s | 0x7c00 : s | (e << 10) | (m >>> 13);
  }
  return out;
}
function fromHalf(h) {
  const out = new Float32Array(h.length);
  for (let i = 0; i < h.length; i++) {
    const v = h[i], s = v & 0x8000 ? -1 : 1, e = (v >> 10) & 0x1f, m = v & 0x3ff;
    out[i] = e === 0 ? s * m * 2 ** -24 : e === 31 ? (m ? NaN : s * Infinity) : s * (1 + m / 1024) * 2 ** (e - 15);
  }
  return out;
}
const asF32 = (t) => (t.type === 'float16' ? (t.data instanceof Uint16Array ? fromHalf(t.data) : Float32Array.from(t.data)) : t.data);

// seeded normal noise (mulberry32 + Box–Muller)
function noise(n, seed) {
  let a = seed >>> 0;
  const rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out = new Float32Array(n);
  for (let i = 0; i < n; i += 2) { const r = Math.sqrt(-2 * Math.log(rnd() + 1e-12)), th = 2 * Math.PI * rnd(); out[i] = r * Math.cos(th); if (i + 1 < n) out[i + 1] = r * Math.sin(th); }
  return out;
}

let ort = null, S = null, prompts = null, loading = null;
const meta = (sess, name) => (sess.inputMetadata || []).find((m) => m.name === name);
function tensor(sess, name, data, dims) { // in whichever float type the model asks for
  const type = meta(sess, name)?.type;
  return type === 'float16' ? new ort.Tensor('float16', toHalf(data), dims) : new ort.Tensor('float32', data, dims);
}

async function load() {
  ort = await import(ORT);
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
  keepStorage();
  const cache = await openCache(STORE), done = {};
  const tell = () => postMessage({ type: 'progress', loaded: Object.values(done).reduce((a, b) => a + b, 0), total: TOTAL });
  const [bytes, p] = await Promise.all([
    Promise.all(Object.entries(FILES).map(([k, [path, size]]) => (size > 1e8 ? downloadBig : download)(cache, REPO + path, size, (n) => { done[k] = n; tell(); }).then((b) => [k, b]))),
    fetch(PROMPTS).then((r) => { if (!r.ok) throw new Error(`prompts: HTTP ${r.status}`); return r.arrayBuffer(); }),
  ]);
  prompts = new Uint16Array(p);
  S = {};
  for (const [k, blob] of bytes) { // one at a time: each model's bytes are let go before the next is read
    S[k] = await ort.InferenceSession.create(new Uint8Array(await blob.arrayBuffer()), {
      executionProviders: ['webgpu'],
      enableMemPattern: false, enableCpuMemArena: false,
      freeDimensionOverrides: FILES[k][2],
      extra: { session: { disable_prepacking: '1', use_device_allocator_for_initializers: '1', use_ort_model_bytes_directly: '1', use_ort_model_bytes_for_initializers: '1' } },
    });
  }
}

async function run({ rgba, prompt, t, seed }) {
  const { vae_encoder: E, unet: U, vae_decoder: D } = S;
  // the photo, [-1, 1], planar RGB
  const img = new Float32Array(3 * N * N);
  for (let i = 0; i < N * N; i++) for (let c = 0; c < 3; c++) img[c * N * N + i] = rgba[i * 4 + c] / 127.5 - 1;
  const enc = await E.run({ [E.inputNames[0]]: tensor(E, E.inputNames[0], img, [1, 3, N, N]) });
  const lat = asF32(enc[E.outputNames[0]]), n = 4 * LAT * LAT; // a sampled latent, or the moments (mean first)
  const x0 = new Float32Array(n); for (let i = 0; i < n; i++) x0[i] = lat[i] * SCALE;
  // noise it to t, one Euler step back to t = 0
  const sigma = SIGMA[t], z = noise(n, seed), noisy = new Float32Array(n), inp = new Float32Array(n), k = 1 / Math.sqrt(sigma * sigma + 1);
  for (let i = 0; i < n; i++) { noisy[i] = x0[i] + sigma * z[i]; inp[i] = noisy[i] * k; }
  const text = fromHalf(prompts.subarray(prompt * SEQ, (prompt + 1) * SEQ));
  const feed = {
    sample: tensor(U, 'sample', inp, [1, 4, LAT, LAT]),
    timestep: meta(U, 'timestep')?.type === 'float32' ? new ort.Tensor('float32', new Float32Array([t]), [1])
      : meta(U, 'timestep')?.type === 'float16' ? new ort.Tensor('float16', toHalf([t]), [1]) : new ort.Tensor('int64', BigInt64Array.from([BigInt(t)]), [1]),
    encoder_hidden_states: tensor(U, 'encoder_hidden_states', text, [1, 77, 1024]),
  };
  const eps = asF32((await U.run(feed))[U.outputNames[0]]);
  const out = new Float32Array(n); for (let i = 0; i < n; i++) out[i] = (noisy[i] - sigma * eps[i]) / SCALE;
  const dec = asF32((await D.run({ [D.inputNames[0]]: tensor(D, D.inputNames[0], out, [1, 4, LAT, LAT]) }))[D.outputNames[0]]);
  const px = new Uint8ClampedArray(N * N * 4);
  for (let i = 0; i < N * N; i++) { for (let c = 0; c < 3; c++) px[i * 4 + c] = (dec[c * N * N + i] + 1) * 127.5; px[i * 4 + 3] = 255; }
  return px;
}

onmessage = async ({ data: m }) => {
  try {
    if (m.type === 'load') {
      const t0 = performance.now();
      loading ??= load(); loading.catch(() => { loading = null; });
      await loading;
      postMessage({ type: 'ready', ms: performance.now() - t0, io: Object.fromEntries(Object.entries(S).map(([k, s]) => [k, { in: s.inputMetadata ?? s.inputNames, out: s.outputNames }])) });
    } else if (m.type === 'run') {
      await loading; const t0 = performance.now();
      const rgba = await run(m);
      postMessage({ type: 'done', id: m.id, rgba, ms: performance.now() - t0 }, [rgba.buffer]);
    } else if (m.type === 'free') {
      for (const s of Object.values(S || {})) await s.release?.();
      S = null; loading = null;
    }
  } catch (err) {
    postMessage({ type: 'error', id: m.id, message: String(err?.message || err) });
  }
};
