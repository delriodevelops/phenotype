// What this device can do for the potential, and the generative pass (sd-worker.js) seen from the page.
//   capability() → { gen: true, cached, gpu } when the device runs SD-Turbo well enough (a desktop GPU with WebGPU
//                  and float16 shaders), or { gen: false, why } — then the potential is the warp alone
//   generator(onProgress) → { run(canvas512, prompt, t, seed) → canvas512, free() }
import { L } from '../i18n.js';

export const SD_BYTES = 68430468 + 1733430199 + 99094314; // vae encoder + unet + vae decoder
const STORE = 'phenotype-sdturbo-v1';

export async function sdCached() {
  // the encoder and decoder whole, and every 64 MB piece of the UNet (sd-worker.js, download.js downloadBig)
  try { return (await caches.has(STORE)) && (await (await caches.open(STORE)).keys()).length >= 2 + Math.ceil(1733430199 / 2 ** 26); } catch { return false; }
}

export async function capability() {
  const ua = navigator.userAgent || '';
  const mobile = navigator.userAgentData?.mobile ?? /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  if (mobile) return { gen: false, why: L('en un móvil, el modelo generativo (1,9 GB) no cabe en memoria', 'on a phone the generative model (1.9 GB) does not fit in memory') };
  if (!navigator.gpu) return { gen: false, why: L('este navegador no tiene WebGPU (prueba con Chrome o Edge en un ordenador)', 'this browser has no WebGPU (try Chrome or Edge on a computer)') };
  const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null);
  if (!a || a.info?.isFallbackAdapter) return { gen: false, why: L('no hay una tarjeta gráfica disponible', 'no graphics card is available') };
  if (!a.features.has('shader-f16')) return { gen: false, why: L('la tarjeta gráfica no calcula en media precisión (float16)', 'the graphics card does not compute in half precision (float16)') };
  if ((navigator.deviceMemory ?? 8) < 8) return { gen: false, why: L('el equipo tiene menos de 8 GB de memoria', 'this computer has less than 8 GB of memory') };
  return { gen: true, cached: await sdCached(), gpu: [a.info?.vendor, a.info?.architecture].filter(Boolean).join(' ') };
}

export function generator(onProgress = () => {}) {
  const w = new Worker(new URL('./sd-worker.js', import.meta.url), { type: 'module' });
  let n = 0;
  const pending = new Map();
  let ready = null;
  w.onmessage = ({ data: m }) => {
    if (m.type === 'progress') onProgress(m.loaded / m.total);
    else if (m.type === 'ready') ready?.res(m);
    else if (m.type === 'done') { pending.get(m.id)?.res(m); pending.delete(m.id); }
    else if (m.type === 'error') {
      const err = new Error(m.message);
      if (m.id && pending.has(m.id)) { pending.get(m.id).rej(err); pending.delete(m.id); } else ready?.rej(err);
    }
  };
  w.onerror = (e) => { const err = new Error(e.message || 'worker'); ready?.rej(err); for (const p of pending.values()) p.rej(err); pending.clear(); };
  const loaded = new Promise((res, rej) => { ready = { res, rej }; });
  w.postMessage({ type: 'load' });
  return {
    loaded,
    async run(canvas, prompt, t, seed) {
      await loaded;
      const rgba = canvas.getContext('2d').getImageData(0, 0, 512, 512).data;
      const id = `r${++n}`;
      const m = await new Promise((res, rej) => { pending.set(id, { res, rej }); w.postMessage({ type: 'run', id, rgba, prompt, t, seed }, [rgba.buffer]); });
      const c = document.createElement('canvas'); c.width = c.height = 512;
      c.getContext('2d').putImageData(new ImageData(m.rgba, 512, 512), 0, 0);
      return c;
    },
    free() { try { w.postMessage({ type: 'free' }); } catch {} setTimeout(() => w.terminate(), 2000); },
  };
}
