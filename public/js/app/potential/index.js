// Your face through the seven tiers: the visitor's own photo taken to every tier, then shown as one face changing
// from Sub-5 to True Adam (the morph of "cómo funciona", evolve.js, on their face). Everything runs on the device.
//   1. shape   the 478 landmarks move by what the tier changes in case 001 (warp.js): instant, on any device
//   2. surface where the device can (capability() in sd.js: a desktop GPU with WebGPU and float16), SD-Turbo redraws
//              the warped head for the tier, one step from a lightly noised copy of it (sd-worker.js), and only the
//              head goes back over the photo: neck, clothes and frame stay the visitor's
// The visitor is told first what their device will do, what it costs (a one-off 1.9 GB download) and that the photo
// stays on it; they choose. Their own tier is always their photo, untouched.
//   mountPotential(el, { bust, sex, psl })
import { L } from '../i18n.js';
import { tierNames } from '../score.js';
import { tierIndex } from '../card.js';
import { makeBust } from '../censor.js';
import { detectAll } from '../face.js';
import { renderer } from '../evolve.js';
import { tierShapes, warpBust, framePoints, triangulate } from './warp.js';
import { capability, generator, SD_BYTES } from './sd.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const reduced = document.documentElement.dataset.motion === 'reduced';
const GB = (b) => (b / 1e9).toLocaleString(L('es-ES', 'en-GB'), { maximumFractionDigits: 1 });
// how far the generative pass may move away from the warped photo: further for a tier further away, never so far
// that it draws someone else (past ~550 of 999 it does)
const STEP_T = [0, 349, 399, 449, 499, 499, 499];
const SEED = 7; // one noise for all seven: they read as one series

export function mountPotential(el, { bust, sex, psl }) {
  const names = tierNames(sex), me = tierIndex(psl);
  el.innerHTML = `
    <h3 class="h3">${L('Tu cara en los siete tiers', 'Your face through the seven tiers')}</h3>
    <p class="pot-x__lead">${L('Tu foto llevada a cada tier, de Sub-5 a True Adam: lo que cambian la grasa, la piel, la mandíbula y la zona ocular. Se calcula en tu dispositivo; la foto no sale de él.', 'Your photo taken to every tier, from Sub-5 to True Adam: what fat, skin, jaw and eye area change. It is computed on your device; the photo never leaves it.')}</p>
    <div class="pot-x__body" data-px-body><button type="button" class="btn btn--go" data-px-start>${L('Ver mi potencial', 'See my potential')}</button></div>
    <p class="pot-x__status label" data-px-status aria-live="polite"></p>`;
  const body = el.querySelector('[data-px-body]'), status = (t) => { el.querySelector('[data-px-status]').textContent = t; };
  el.querySelector('[data-px-start]').addEventListener('click', () => offer().catch((err) => { console.warn('potential', err); status(L('No se pudo preparar.', 'It could not be prepared.')); }), { once: true });

  async function offer() {
    status(L('Mirando qué puede hacer tu dispositivo…', 'Checking what your device can do…'));
    const cap = await capability();
    status('');
    const quick = `<button type="button" class="btn${cap.gen ? '' : ' btn--go'}" data-px-go="warp">${L('Versión rápida · solo forma', 'Quick version · shape only')}</button>`;
    body.innerHTML = cap.gen
      ? `<p>${L('Tu equipo puede hacerlo con <b>IA generativa</b> en su tarjeta gráfica', 'Your computer can do it with <b>generative AI</b> on its graphics card')}${cap.gpu ? ` (${esc(cap.gpu)})` : ''}. ${cap.cached
          ? L('El modelo ya está guardado en tu equipo: unos segundos por tier.', 'The model is already stored on your computer: a few seconds per tier.')
          : L(`Necesita una descarga única de <b>${GB(SD_BYTES)} GB</b>, que se queda guardada para la próxima vez; luego, unos segundos por tier.`, `It needs a one-off <b>${GB(SD_BYTES)} GB</b> download, kept for next time; then a few seconds per tier.`)} ${L('Es una simulación: la IA redibuja tu cabeza para cada tier partiendo de tu foto, y lo demás (cuello, ropa, fondo) se queda como está.', 'It is a simulation: the AI redraws your head for each tier from your photo, and the rest (neck, clothes, background) stays as it is.')}</p>
        <div class="pot-x__go"><button type="button" class="btn btn--go" data-px-go="gen">${cap.cached ? L('Generar con IA', 'Generate with AI') : L(`Descargar ${GB(SD_BYTES)} GB y generar`, `Download ${GB(SD_BYTES)} GB and generate`)}</button>${quick}</div>
        <p class="pot-x__fine">${L('Modelo: SD-Turbo, Powered by Stability AI (Stability AI Community License). Se ejecuta en tu navegador.', 'Model: SD-Turbo, Powered by Stability AI (Stability AI Community License). It runs in your browser.')}</p>`
      : `<p>${L(`En este dispositivo solo es posible la <b>versión rápida</b>: ${esc(cap.why)}. Mueve los 478 puntos de tu cara hacia la forma de cada tier (grasa, mandíbula, ojos) sin cambiar la piel ni el pelo. Es instantánea.`, `On this device only the <b>quick version</b> is possible: ${esc(cap.why)}. It moves the 478 points of your face to the shape of each tier (fat, jaw, eyes) without changing skin or hair. It is instant.`)}</p>
        <div class="pot-x__go">${quick}</div>`;
    body.querySelectorAll('[data-px-go]').forEach((b) => b.addEventListener('click', () => {
      body.querySelectorAll('button').forEach((x) => { x.disabled = true; });
      build(b.dataset.pxGo === 'gen').catch((err) => { console.warn('potential', err); status(L('No se pudo generar. Prueba la versión rápida.', 'It could not be generated. Try the quick version.')); body.querySelectorAll('button').forEach((x) => { x.disabled = false; }); });
    }));
  }

  async function build(gen) {
    status(L('Preparando las formas de cada tier…', 'Preparing the shape of each tier…'));
    const shapes = await tierShapes(sex), base = shapes[me];
    let sd = null;
    if (gen) {
      sd = generator((p) => status(L(`Descargando el modelo… ${Math.round(p * 100)} %`, `Downloading the model… ${Math.round(p * 100)} %`)));
      try { await sd.loaded; } catch (err) { sd.free(); sd = null; console.warn('generator', err); status(L('El modelo generativo no arrancó: sigo con la versión rápida.', 'The generative model did not start: going on with the quick version.')); }
    }
    await bust.prepare?.();
    const stages = [];
    let done = 0;
    for (let j = 0; j < 7; j++) {
      if (j === me) { stages.push(stageOf(bust, 'own')); continue; }
      done++;
      status(sd ? L(`Generando ${names[j]} · ${done} de 6…`, `Generating ${names[j]} · ${done} of 6…`) : L(`Moviendo la forma a ${names[j]} · ${done} de 6…`, `Moving the shape to ${names[j]} · ${done} of 6…`));
      const delta = shapes[j].slice(0, 478).map((p, i) => ({ x: p.x - base[i].x, y: p.y - base[i].y }));
      const w = await warpBust(bust, delta);
      let canvas = w.canvas, pts = w.lm, kind = 'warp';
      if (sd) {
        try { canvas = await redraw(sd, w, (sex === 'f' ? 7 : 0) + j, STEP_T[Math.abs(j - me)]); kind = 'gen'; pts = (await detectAll(canvas))[0]?.points ?? w.lm; }
        catch (err) { console.warn('generation', err); }
      }
      const b = makeBust(canvas, pts);
      await b.prepare();
      stages.push(stageOf(b, kind));
      await new Promise((r) => setTimeout(r, 0)); // let the page breathe between tiers
    }
    sd?.free();
    status('');
    show(stages);
  }

  // the head redrawn for the tier, pasted back over the warped photo
  async function redraw(sd, w, prompt, t) {
    const src = w.canvas, W = src.width, H = src.height;
    const top = w.lm[10], chin = w.lm[152], fh = Math.hypot(chin.x - top.x, chin.y - top.y);
    // a square around the head and hair, down to just under the chin
    const S = Math.round(Math.min(Math.max(W * 1.2, fh * 2), H)), x0 = Math.round((top.x + chin.x) / 2 - S / 2), y0 = Math.round(clamp(chin.y + fh * 0.3 - S, 0, H - S));
    const sq = mk(512, 512), sg = sq.getContext('2d');
    const corner = src.getContext('2d').getImageData(2, 2, 1, 1).data; // the ground beyond the photo's edges
    sg.fillStyle = `rgb(${corner[0]},${corner[1]},${corner[2]})`; sg.fillRect(0, 0, 512, 512);
    sg.imageSmoothingQuality = 'high'; sg.drawImage(src, x0, y0, S, S, 0, 0, 512, 512);
    const out = await sd.run(sq, prompt, t, SEED);
    // what goes back: the head only, fading out below the chin and at the square's own edges
    const layer = mk(W, H), lg = layer.getContext('2d');
    lg.imageSmoothingQuality = 'high'; lg.drawImage(out, x0, y0, S, S);
    lg.globalCompositeOperation = 'destination-in';
    const v = lg.createLinearGradient(0, y0, 0, y0 + S), at = (y) => clamp((y - y0) / S);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(at(y0 + S * 0.04), '#000');
    v.addColorStop(at(chin.y + fh * 0.04), '#000'); v.addColorStop(at(chin.y + fh * 0.22), 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0)');
    lg.fillStyle = v; lg.fillRect(0, 0, W, H);
    const res = mk(W, H), rg = res.getContext('2d');
    rg.drawImage(src, 0, 0); rg.drawImage(layer, 0, 0);
    return res;
  }

  function stageOf(b, kind) {
    const lm = b.lm.slice(0, 478), cut = b.read('none').cut;
    const uv = new Float32Array((478 + framePoints().length) * 2);
    [...lm, ...framePoints()].forEach((p, k) => { uv[k * 2] = p.x; uv[k * 2 + 1] = p.y; });
    return { cut, uv, kind };
  }

  async function show(stages) {
    const last = 6, KIND = { own: L('Tu foto', 'Your photo'), gen: L('Simulación con IA · en tu dispositivo', 'AI simulation · on your device'), warp: L('Simulación · solo forma', 'Simulation · shape only') };
    body.innerHTML = `
      <div class="evo pot-x__evo is-live">
        <figure class="evo__view" data-evo-view><canvas class="evo__canvas" data-px-canvas role="img" aria-label="${L('Tu cara cambiando de un tier al siguiente', 'Your face changing from one tier to the next')}"></canvas></figure>
        <div class="pot-x__read"><p class="label acc" data-px-kind></p><p class="evo__tier pot-x__tier" data-px-tier aria-live="polite"></p></div>
        <div class="evo__rail">
          <button type="button" class="btn btn--sm evo__play" data-px-play><span class="evo__play-go">${L('Reproducir', 'Play')}</span><span class="evo__play-stop">${L('Parar', 'Stop')}</span></button>
          <div class="evo__track">
            <input class="evo__range" type="range" min="0" max="${last}" step="0.001" value="${me}" data-px-range aria-label="${L('Tier', 'Tier')}">
            <ol class="evo__ticks">${names.map((n, j) => `<li><button type="button" data-px-tick aria-current="${j === me}"><b>${esc(n)}</b><span>${j === me ? L('TÚ', 'YOU') : '&nbsp;'}</span></button></li>`).join('')}</ol>
          </div>
        </div>
        <div class="pot-x__go"><button type="button" class="btn btn--sm" data-px-save>${L('Guardar los siete', 'Save all seven')}</button></div>
      </div>`;
    const root = body.querySelector('.pot-x__evo'), canvas = root.querySelector('[data-px-canvas]'), range = root.querySelector('[data-px-range]');
    const ticks = [...root.querySelectorAll('[data-px-tick]')], tierEl = root.querySelector('[data-px-tier]'), kindEl = root.querySelector('[data-px-kind]');
    const own = stages[me], tri = await triangulate(Array.from({ length: own.uv.length / 2 }, (_, k) => ({ x: own.uv[k * 2] * 5, y: own.uv[k * 2 + 1] * 7 })));
    const draw = renderer(canvas, stages, Array.from(tri));
    // no WebGL2: the stages as still pictures, changing with the tier
    const still = draw ? null : Object.assign(canvas.parentElement.appendChild(new Image()), { className: 'evo__poster', alt: '' });
    if (still) { still.style.display = 'block'; canvas.hidden = true; }
    let x = me, shown = -1, tween = 0;
    const paint = () => {
      const near = Math.round(x);
      if (near !== shown) {
        shown = near; tierEl.textContent = names[near]; kindEl.textContent = KIND[stages[near].kind];
        ticks.forEach((b, j) => b.setAttribute('aria-current', String(j === near))); range.setAttribute('aria-valuetext', names[near]);
        if (still) still.src = stages[near].cut.toDataURL('image/jpeg', 0.9);
      }
      root.style.setProperty('--evo', (x / last).toFixed(4));
      draw?.(x);
    };
    const set = (v) => { x = clamp(v, 0, last); range.value = String(x); paint(); };
    const stop = () => { cancelAnimationFrame(tween); root.classList.remove('is-playing'); };
    const go = (to, ms) => {
      stop(); const from = x; to = clamp(to, 0, last);
      if (reduced || !ms || from === to) { set(to); return; }
      root.classList.add('is-playing'); const t0 = performance.now();
      const step = (now) => { const p = clamp((now - t0) / ms); set(from + (to - from) * p); if (p < 1) tween = requestAnimationFrame(step); else root.classList.remove('is-playing'); };
      tween = requestAnimationFrame(step);
    };
    range.addEventListener('input', () => { stop(); set(+range.value); });
    ticks.forEach((b, j) => b.addEventListener('click', () => go(j, 250 + Math.abs(j - x) * 420)));
    root.querySelector('[data-px-play]').addEventListener('click', () => { if (root.classList.contains('is-playing')) { stop(); return; } if (x > last - 0.02) set(0); go(last, (last - x) * 1500); });
    root.querySelector('[data-px-save]').addEventListener('click', () => save(stages));
    addEventListener('resize', paint);
    set(me);
    if (draw && !reduced) { set(0); go(last, last * 1500); } // played through once, from Sub-5
  }

  // the seven as one sheet, named, ready to share
  function save(stages) {
    const w = 300, h = 420, pad = 16, sheet = mk(w * 7 + pad * 8, h + 70), g = sheet.getContext('2d');
    g.fillStyle = '#05070a'; g.fillRect(0, 0, sheet.width, sheet.height);
    g.font = '600 20px ui-monospace, monospace'; g.textAlign = 'center';
    stages.forEach((s, j) => {
      const x = pad + j * (w + pad);
      g.drawImage(s.cut, x, pad, w, h);
      g.fillStyle = j === me ? '#c6ff3d' : '#d7dde5'; g.fillText(`${names[j].toUpperCase()}${j === me ? ` · ${L('TÚ', 'YOU')}` : ''}`, x + w / 2, h + pad + 32);
    });
    g.fillStyle = '#6b7480'; g.font = '400 13px ui-monospace, monospace'; g.textAlign = 'right';
    g.fillText(L('PHENOTYPE · simulación', 'PHENOTYPE · simulation'), sheet.width - pad, sheet.height - 10);
    sheet.toBlob((blob) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'phenotype-7-tiers.jpg'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }, 'image/jpeg', 0.9);
  }
}
