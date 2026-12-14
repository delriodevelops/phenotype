// The shape of each tier, and the photo moved onto it.
//   tierShapes(sex)        seven faces, the same person through the seven tiers (case 001 for men, case eve for
//                          women), as 478 landmarks in bust space (sample.js bustOf: roll removed, face height fixed)
//   warpBust(bust, delta)  the visitor's bust with every landmark moved by delta (bust space), the rest of the frame
//                          held still: a piecewise-affine warp over a Delaunay mesh. → { canvas, lm } (lm in pixels)
// The change from tier i to tier j is shape[j] − shape[i] of one person, so what moves is what the tier changes
// (fat, jaw, eye area), never whose face it is.
import { bustOf } from '../sample.js';
import { detectAll } from '../face.js';
import { asset } from '../i18n.js';

const DELAUNATOR = 'https://cdn.jsdelivr.net/npm/delaunator@5.0.1/+esm';
const EVE = ['sub5', 'ltb', 'mtb', 'htb', 'stacylite', 'stacy', 'trueeve'];
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const bitmap = async (src) => createImageBitmap(await (await fetch(asset(src))).blob());
const toCanvas = (bmp) => { const c = mk(bmp.width, bmp.height); c.getContext('2d').drawImage(bmp, 0, 0); return c; };

const shapes = {};
export function tierShapes(sex) {
  const s = sex === 'f' ? 'f' : 'm';
  shapes[s] ??= (async () => {
    if (s === 'm') {
      const k = await (await fetch(asset('data/case.json'))).json();
      return Promise.all(k.stages.map(async (st) => {
        const c = toCanvas(await bitmap(st.src));
        return bustOf(c, st.points.slice(0, 478).map(([x, y]) => ({ x: x * c.width, y: y * c.height }))).lm;
      }));
    }
    const out = [];
    for (const id of EVE) { // one at a time: the landmarker runs one image at once
      const c = toCanvas(await bitmap(`img/case/eve/${id}.webp`)), f = (await detectAll(c))[0];
      if (!f) throw new Error(`no face in eve/${id}`);
      out.push(bustOf(c, f.points).lm);
    }
    return out;
  })();
  shapes[s].catch(() => { delete shapes[s]; });
  return shapes[s];
}

// points that hold the frame still: the border, and a ring well outside the face
export function framePoints(n = 6) {
  const out = [];
  for (let i = 0; i <= n; i++) { const t = i / n; out.push({ x: t, y: 0 }, { x: t, y: 1 }); if (i && i < n) out.push({ x: 0, y: t }, { x: 1, y: t }); }
  return out;
}

let Del = null;
export async function triangulate(pts) { // pts: [{x, y}] → flat triangle indices
  Del ??= (await import(DELAUNATOR)).default;
  return Del.from(pts, (p) => p.x, (p) => p.y).triangles;
}

const area = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

export async function warpBust(bust, delta) {
  const src = bust.photo, W = src.width, H = src.height;
  const lm = bust.lm.slice(0, 478), frame = framePoints();
  const from = [...lm, ...frame].map((p) => ({ x: p.x * W, y: p.y * H }));
  const tri = await triangulate(from);
  // as much of the change as the mesh takes without folding over itself
  let k = 1, to = null;
  for (let tries = 0; tries < 6; tries++, k *= 0.75) {
    to = [...lm.map((p, i) => ({ x: (p.x + delta[i].x * k) * W, y: (p.y + delta[i].y * k) * H })), ...frame.map((p) => ({ x: p.x * W, y: p.y * H }))];
    let folds = 0;
    for (let t = 0; t < tri.length; t += 3) if (Math.sign(area(from[tri[t]], from[tri[t + 1]], from[tri[t + 2]])) !== Math.sign(area(to[tri[t]], to[tri[t + 1]], to[tri[t + 2]]))) folds++;
    if (!folds) break;
  }
  const out = mk(W, H), g = out.getContext('2d');
  g.drawImage(src, 0, 0); // under the mesh: the seams between triangles show the photo itself, not a gap
  g.imageSmoothingQuality = 'high';
  for (let t = 0; t < tri.length; t += 3) {
    const [a, b, c] = [tri[t], tri[t + 1], tri[t + 2]], s0 = from[a], s1 = from[b], s2 = from[c], d0 = to[a], d1 = to[b], d2 = to[c];
    if (Math.max(Math.hypot(d0.x - s0.x, d0.y - s0.y), Math.hypot(d1.x - s1.x, d1.y - s1.y), Math.hypot(d2.x - s2.x, d2.y - s2.y)) < 0.25) continue; // unmoved
    // the affine map that takes the source triangle onto the destination one
    const den = (s1.x - s0.x) * (s2.y - s0.y) - (s2.x - s0.x) * (s1.y - s0.y);
    if (Math.abs(den) < 1e-6) continue;
    const ma = ((d1.x - d0.x) * (s2.y - s0.y) - (d2.x - d0.x) * (s1.y - s0.y)) / den;
    const mc = ((d2.x - d0.x) * (s1.x - s0.x) - (d1.x - d0.x) * (s2.x - s0.x)) / den;
    const mb = ((d1.y - d0.y) * (s2.y - s0.y) - (d2.y - d0.y) * (s1.y - s0.y)) / den;
    const md = ((d2.y - d0.y) * (s1.x - s0.x) - (d1.y - d0.y) * (s2.x - s0.x)) / den;
    const me = d0.x - ma * s0.x - mc * s0.y, mf = d0.y - mb * s0.x - md * s0.y;
    // clip to the destination triangle, grown half a pixel so neighbours overlap
    const cx = (d0.x + d1.x + d2.x) / 3, cy = (d0.y + d1.y + d2.y) / 3, grow = (p) => { const dx = p.x - cx, dy = p.y - cy, l = Math.hypot(dx, dy) || 1; return { x: p.x + (dx / l) * 0.6, y: p.y + (dy / l) * 0.6 }; };
    const [p0, p1, p2] = [grow(d0), grow(d1), grow(d2)];
    g.save(); g.beginPath(); g.moveTo(p0.x, p0.y); g.lineTo(p1.x, p1.y); g.lineTo(p2.x, p2.y); g.closePath(); g.clip();
    g.setTransform(ma, mb, mc, md, me, mf); g.drawImage(src, 0, 0); g.restore();
  }
  return { canvas: out, lm: to.slice(0, 478), k };
}
