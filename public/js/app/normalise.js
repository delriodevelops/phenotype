// The photo made fair before it is measured, with no generative model: nothing is invented, only the camera's
// accidents are taken out. Everything is deterministic and computed from the 478 landmarks the scan already has.
//   normalisePhoto(canvas, face, { light }) → { canvas, face, info }
//     · roll     the head is levelled (the eye line made horizontal) by rotating the whole photo
//     · crop     one framing for every photo: a square centred on the face, the face height always 1/3.2 of it,
//                never upscaled (a small face stays small; it is the photo's resolution, not ours)
//     · light    (only with light: true) exposure and white balance, gently and within limits: one gain in linear
//                light that takes the face to a mid exposure (±0.7 EV at most), and a grey-world white balance of the
//                whole frame at 35 % strength (each channel within ±8 %). Contrast, texture and shape are left alone.
//   The landmarks are not detected again: they are carried through the same rotation and scale, so they are exact,
//   and the face's metrics are recomputed on them (face.js measure).
//   measureInput(canvas, face) → { canvas, face, info } what the scan measures (app.js, ai/studio.js)
//
// What the measure uses, and why (tested 2026-12 on the 7 case faces, men and women, each rotated and re-lit, the
// score of the upright original as the reference; mean |ΔPSL|):
//   tilted 4° / 8° / 15°          as today .31 / .45 / .54   levelled .16 / .14 / .25   → levelling is a clear gain
//   ±exposure, sepia, hue shift   as today .33 / .32 / .19   levelled + light .32 / .33 / .14   → no clear gain: the
//                                 isolation (features.js) already normalises the face's light and colour
//   upright photo                 levelled .07 (resampling alone), levelled + light .16
// So the measure is taken on the levelled, reframed photo whenever the head is tilted more than LEVEL_FROM, and on the
// photo as it is otherwise (an upright photo measures exactly as before). The light correction is kept for testing
// (?norm=light), not used by the measure. ?norm=off measures every photo as before.
import { measure } from './face.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const FRAME = 3.2;        // the square is 3.2 face heights across
const MAX_FACE = 640;     // px of face height kept at most (CLIP reads 224 px; more is only memory)
const MAX_EV = 0.7, WB_STRENGTH = 0.35, WB_LIMIT = 0.08, TARGET_LUMA = 0.2; // TARGET: the face median in linear light (≈ 124/255 sRGB)

const toLin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const toSrgb = (l) => { l = clamp(l, 0, 1); return 255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055); };
const LIN = Float32Array.from({ length: 256 }, (_, v) => toLin(v));

// the per-face fields detectAll() gives (face.js), for landmarks in a new frame
function faceOf(p, W, H, faces) {
  const faceH = Math.hypot(p[152].x - p[10].x, p[152].y - p[10].y) || 1;
  const mouthOpen = Math.hypot(p[14].x - p[13].x, p[14].y - p[13].y) / faceH;
  const eyeY = (p[33].y + p[263].y) / 2, pitch = (p[1].y - eyeY) / ((p[152].y - eyeY) || 1);
  return { points: p, metrics: measure(p, W, H), mouthOpen, pitch, size: faceH, faces };
}

export function normalisePhoto(canvas, face, { light = false } = {}) {
  const pts = face.points, top = pts[10], chin = pts[152];
  const fh = Math.hypot(chin.x - top.x, chin.y - top.y) || 1;
  const roll = clamp(Math.atan2(pts[263].y - pts[33].y, pts[263].x - pts[33].x), -0.6, 0.6);
  const s = Math.min(1, MAX_FACE / fh), S = Math.round(fh * s * FRAME);
  const cx = (top.x + chin.x) / 2, cy = (top.y + chin.y) / 2;
  const out = document.createElement('canvas'); out.width = out.height = S;
  const g = out.getContext('2d', { willReadFrequently: true });
  // beyond the photo's edges (a rotated corner, a face near the border): the photo's own mean colour, not black
  const one = document.createElement('canvas'); one.width = one.height = 1;
  const og = one.getContext('2d', { willReadFrequently: true }); og.imageSmoothingQuality = 'high'; og.drawImage(canvas, 0, 0, 1, 1);
  const m = og.getImageData(0, 0, 1, 1).data;
  g.fillStyle = `rgb(${m[0]},${m[1]},${m[2]})`; g.fillRect(0, 0, S, S);
  g.save(); g.translate(S / 2, S / 2); g.rotate(-roll); g.scale(s, s); g.translate(-cx, -cy);
  g.imageSmoothingQuality = 'high'; g.drawImage(canvas, 0, 0); g.restore();
  const c = Math.cos(-roll), sn = Math.sin(-roll);
  const p = pts.map((q) => { const dx = (q.x - cx) * s, dy = (q.y - cy) * s; return { x: S / 2 + dx * c - dy * sn, y: S / 2 + dx * sn + dy * c, z: (q.z || 0) * s }; });

  const lit = light ? correctLight(g, S, p) : { gain: 1, wb: [1, 1, 1] };
  return {
    canvas: out,
    face: faceOf(p, S, S, face.faces),
    info: { roll_deg: +(roll * 180 / Math.PI).toFixed(1), scale: +s.toFixed(3), ev: +Math.log2(lit.gain).toFixed(2), wb: lit.wb.map((v) => +v.toFixed(3)) },
  };
}

// light, measured in linear light: on the face (exposure) and on the whole frame (white balance)
function correctLight(g, S, p) {
  const img = g.getImageData(0, 0, S, S), d = img.data;
  const fx0 = Math.max(0, Math.round(Math.min(p[234].x, p[454].x))), fx1 = Math.min(S, Math.round(Math.max(p[234].x, p[454].x)));
  const fy0 = Math.max(0, Math.round(p[10].y + (p[152].y - p[10].y) * 0.2)), fy1 = Math.min(S, Math.round(p[152].y - (p[152].y - p[10].y) * 0.1));
  const sum = [0, 0, 0]; let n = 0; const lum = [];
  for (let y = 0; y < S; y += 2) for (let x = 0; x < S; x += 2) {
    const i = (y * S + x) * 4, r = LIN[d[i]], gg = LIN[d[i + 1]], b = LIN[d[i + 2]];
    sum[0] += r; sum[1] += gg; sum[2] += b; n++;
    if (x >= fx0 && x < fx1 && y >= fy0 && y < fy1) lum.push(0.2126 * r + 0.7152 * gg + 0.0722 * b);
  }
  lum.sort((a, b) => a - b);
  const med = lum.length ? lum[lum.length >> 1] : TARGET_LUMA;
  const gain = clamp(TARGET_LUMA / (med || TARGET_LUMA), 2 ** -MAX_EV, 2 ** MAX_EV);
  const mean = sum.map((v) => v / (n || 1)), grey = (mean[0] + mean[1] + mean[2]) / 3 || 1;
  const wb = mean.map((v) => clamp(1 + ((grey / (v || grey)) - 1) * WB_STRENGTH, 1 - WB_LIMIT, 1 + WB_LIMIT));
  // keep the luminance where the exposure gain put it: the white balance only moves colour
  const wl = 0.2126 * wb[0] + 0.7152 * wb[1] + 0.0722 * wb[2];
  const lut = [0, 1, 2].map((ch) => Uint8ClampedArray.from({ length: 256 }, (_, v) => Math.round(toSrgb(LIN[v] * gain * (wb[ch] / wl)))));
  for (let i = 0; i < d.length; i += 4) { d[i] = lut[0][d[i]]; d[i + 1] = lut[1][d[i + 1]]; d[i + 2] = lut[2][d[i + 2]]; }
  g.putImageData(img, 0, 0);
  return { gain, wb: wb.map((v) => v / wl) };
}

const LEVEL_FROM = 1.5; // degrees of roll under which the photo is measured as it is
const MODE = (() => { try { return new URLSearchParams(location.search).get('norm') || 'auto'; } catch { return 'auto'; } })();
export function measureInput(canvas, face) {
  if (MODE === 'off') return { canvas, face, info: null };
  const roll = Math.abs(face.metrics?.roll_deg ?? 0);
  if (MODE !== 'light' && roll < LEVEL_FROM) return { canvas, face, info: null };
  return normalisePhoto(canvas, face, { light: MODE === 'light' });
}
