// Encodes tools/potential/prompts.json with SD-Turbo's text encoder (OpenCLIP ViT-H, 77 × 1024) into
// public/models/potential/prompts.bin: 14 prompts (7 men's tiers, then 7 women's), float16, row after row.
// The browser then needs only the UNet and the VAE. Run once, when a prompt changes:
//   cd tools/potential && npm install && node embed-prompts.mjs
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import * as ort from 'onnxruntime-node';
import { AutoTokenizer } from '@huggingface/transformers';

const HERE = import.meta.dirname, OUT = join(HERE, '../../public/models/potential');
const REPO = 'https://huggingface.co/schmuell/sd-turbo-ort-web/resolve/main';
const ENC = join(HERE, '.cache/text_encoder.onnx');

if (!existsSync(ENC)) {
  console.log('downloading the text encoder (681 MB)…');
  await mkdir(join(HERE, '.cache'), { recursive: true });
  const r = await fetch(`${REPO}/text_encoder/model.onnx`); if (!r.ok) throw new Error(`HTTP ${r.status}`);
  await writeFile(ENC, Buffer.from(await r.arrayBuffer()));
}
const P = JSON.parse(await readFile(join(HERE, 'prompts.json'), 'utf8'));
const prompts = [...P.m, ...P.f];
// SD 2's tokenizer is CLIP's BPE, padded with "!" (id 0) after the end token, to 77
const tok = await AutoTokenizer.from_pretrained('Xenova/clip-vit-base-patch16');
const sess = await ort.InferenceSession.create(ENC);
console.log('inputs', sess.inputNames, 'outputs', sess.outputNames);

const rows = [];
for (const p of prompts) {
  let ids = tok.encode(p); // [bos, …, eos]
  if (ids.length > 77) { console.warn('truncated:', p); ids = [...ids.slice(0, 76), ids.at(-1)]; }
  const pad = new Int32Array(77); ids.forEach((v, i) => { pad[i] = v; });
  const out = await sess.run({ input_ids: new ort.Tensor('int32', pad, [1, 77]) });
  const t = out.last_hidden_state ?? out[sess.outputNames[0]];
  console.log(ids.length, 'tokens', t.type, t.dims.join('×'), '·', p.slice(0, 48));
  rows.push(t.type === 'float16' ? new Uint16Array(t.data.buffer, t.data.byteOffset, t.data.length) : toHalf(t.data));
}
await mkdir(OUT, { recursive: true });
const all = new Uint16Array(rows.length * 77 * 1024); rows.forEach((r, i) => all.set(r, i * 77 * 1024));
await writeFile(join(OUT, 'prompts.bin'), Buffer.from(all.buffer));
console.log(`wrote ${rows.length} prompts, ${all.byteLength} bytes`);

function toHalf(f32) {
  const out = new Uint16Array(f32.length), f = new Float32Array(1), u = new Uint32Array(f.buffer);
  for (let i = 0; i < f32.length; i++) {
    f[0] = f32[i]; const x = u[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 112, m = x & 0x7fffff;
    out[i] = e <= 0 ? s : e >= 31 ? s | 0x7c00 : s | (e << 10) | (m >>> 13);
  }
  return out;
}
