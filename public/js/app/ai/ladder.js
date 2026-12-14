// "Tu cara en los siete tiers, hecha por IA": the visitor's own face taken to each tier (Sub-5 … True Adam, or
// Sub-5 … True Eve) by THEIR AI, the cloud counterpart of potential/index.js (which does it on the device).
//   mountLadder(root, result)   root: the single result (report.js); result: what app.js measured for that face
// Only for one face, only after "this is my own face", never in versus or tier-list mode (app.js mounts it for the
// single card alone), every image labelled as made by AI, kept in IndexedDB (store.js) only, and the score shown as
// the visitor's is always the one of their real photo. Two ways, as the studio photo (studio.js), in this order:
//   without a key (the main one)   ONE prompt (gridPrompt) asks ChatGPT or Gemini for ONE image with the seven tiers
//                                  of this same person side by side, labelled. One click opens the chat in a new tab,
//                                  copies the prompt and downloads the photo to attach (nothing goes in the URL: see
//                                  the head of studio.js); the visitor drops the image back here. If seven faces are
//                                  found in it, each is measured and the ones out of order are marked.
//   with a key (secondary)         one image per tier ≠ the visitor's own: editImage(key, photo, ladderPrompt(j, sex)),
//                                  in turn, with progress per rung. A refusal (error.refused) marks that rung "the AI
//                                  declined this one" and the ladder goes on; a key the provider rejects stops it.
//
// What only the owner can test: half the ladder asks a model to make a real person LESS attractive than they are.
// Providers may refuse that, or quietly beautify instead. So each rung is described only by its levers (body fat,
// skin, hair, grooming, eye-area fatigue, jaw and neck definition: the same levers as LOOK in tools/build-pages.mjs),
// never as "uglier" or "more attractive", the identity is pinned in plain words, and every image the page can measure
// is measured: a rung whose score is out of order is a rung the model did not draw, and it is shown as such.
import { L } from '../i18n.js';
import { tierNames } from '../score.js';
import { tierIndex } from '../card.js';
import { detectAll } from '../face.js';
import { measureFace, checkFace } from '../measure.js';
import { measureInput } from '../normalise.js';
import { getKey, PROVIDERS } from './keys.js';
import { editImage, MODELS } from './providers.js';
import { saveResult } from './store.js';
import { toJpeg, toCanvas, HANDOFF, TYPES } from './studio.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const one = (v) => (Math.round(v * 10) / 10).toFixed(1);

// ---------- the prompts ----------
// What each tier looks like, by its levers only (index 0 = Sub-5 … 6 = True Adam / True Eve). The bones stay: these
// are the things that change on one and the same person.
const LEVERS = {
  m: [
    'high body fat: a full, round face, a double chin that hides the jaw angle and blurs the neck line, puffy under-eye bags and a tired, heavy eye area, oily uneven skin with active acne, greasy unstyled hair, unkempt patchy stubble',
    'above-average body fat: full cheeks, a soft, blurred jawline and a soft neck line, a tired eye area with mild dark circles, dull skin with a few blemishes, hair without a clear cut',
    'average body fat: a soft lower face contour, cheekbones and jaw only hinted, slightly dull skin, an ordinary haircut, average grooming, a normally rested eye area',
    'lean: defined cheekbones and jawline, a clear neck-jaw angle, clean skin, good hair density with a tidy cut, groomed brows; the eye area still slightly tired',
    'very lean (about 10 % body fat): a sharp, well-marked jawline and chin, hollow cheeks, a crisp neck-jaw angle, clear even skin, a well-styled haircut that suits the face, groomed brows, a rested eye area',
    'very lean: the sharpest jaw, chin and cheekbone definition this face allows, a crisp neck-jaw angle, a rested, alert eye area with no puffiness or dark circles, clear even skin, thick hair in a cut that suits the face, groomed facial hair and brows',
    'every lever at its best at once: the leanest healthy face, maximal jaw, chin and cheekbone definition this bone structure allows, a fully rested, alert eye area, flawless clear skin, thick well-cut hair, impeccable grooming',
  ],
  f: [
    'high body fat: a full, round face, a double chin that hides the jaw angle and blurs the neck line, puffy under-eye bags and a tired eye area, oily uneven skin with active acne, lank unstyled hair, ungroomed brows',
    'above-average body fat: full cheeks, a soft jawline and neck line, a tired eye area with mild dark circles, dull skin with a few blemishes, hair without a clear style',
    'average: a soft lower face contour, cheekbones only hinted, slightly dull skin, ordinary hair, average grooming, a normally rested eye area',
    'lean: defined cheekbones and a clean jawline, clear skin, healthy hair with a flattering style, shaped brows; the eye area still slightly tired',
    'lean and well cared for: high, defined cheekbones, a clean jaw and neck line, clear glowing even skin, glossy hair styled to suit the face, shaped brows, a rested eye area, light natural makeup',
    'the sharpest cheekbone and jaw definition this face allows, a rested, bright eye area with no puffiness or dark circles, flawless clear skin, full glossy styled hair, polished natural makeup and brows',
    'every lever at its best at once: the healthiest lean face, maximal cheekbone and jaw definition this bone structure allows, a fully rested bright eye area, flawless skin, full glossy hair, impeccable grooming',
  ],
};
const IDENTITY = 'Keep the identity exactly: the same bone structure, face shape, nose, eyes, eye shape, lips, ears, proportions and asymmetries, '
  + 'the same age, skin tone, ethnicity, hair colour and expression. It must be unmistakably the same person.';

// one rung, for the key path: the photo edited to that tier, everything else as it is
export function ladderPrompt(tier, sex) {
  const s = sex === 'f' ? 'f' : 'm';
  return `Edit this photograph of this exact ${s === 'f' ? 'woman' : 'man'} (an adult, who asked for this visualisation of their own face). `
    + `Show the same person with these changes only: ${LEVERS[s][tier]}. ${IDENTITY} `
    + 'Keep the same camera angle, framing, lighting, background and clothing. Photorealistic, a natural photo, no text, no labels.';
}

// the seven in one image, for the hand-off: the visitor's own tier is the photo as it is
export function gridPrompt(sex, me) {
  const s = sex === 'f' ? 'f' : 'm', names = tierNames(s);
  return `Using the attached photo of me (an adult, my own face), make ONE single wide image with seven head-and-shoulders portraits of this same ${s === 'f' ? 'woman' : 'man'} side by side in one row, `
    + 'each with its label in clear plain text under it, in this order from left to right:\n'
    + names.map((n, i) => `${i + 1}. "${n}": ${i === me ? 'exactly as in my photo, unchanged' : LEVERS[s][i]}.`).join('\n')
    + `\nIn all seven panels: ${IDENTITY} The same camera angle, facing the camera, the same neutral expression, the same even light and a plain mid-grey background. `
    + 'Only the listed changes differ between panels. Photorealistic, like seven real photos of the same person.';
}

// ---------- measuring what came back ----------
async function measureCanvas(canvas, face, sex) {
  if (!face || checkFace(face).refuse) return null;
  const m = measureInput(canvas, face);
  return measureFace(m.canvas, m.face, sex);
}
export async function measureBlob(blob, sex) {
  const canvas = await toCanvas(blob);
  return measureCanvas(canvas, (await detectAll(canvas))[0], sex);
}
// The seven faces of the hand-off image, left to right → seven measures (null where one could not be read), or null
// when the image does not hold the seven. The face detector reads a downscaled frame, so on a wide strip of seven the
// faces often come out too small to find: unless the whole image shows exactly seven (read in reading order: rows top
// to bottom, then left to right), it is cut into seven columns (the one row the prompt asks for) and each is read on
// its own; at least four must read.
async function measureGrid(blob, sex) {
  const canvas = await toCanvas(blob), faces = canvas.width / canvas.height >= 2 ? [] : await detectAll(canvas), out = [];
  if (faces.length === 7) {
    const cx = (f) => f.points[1].x, cy = (f) => f.points[1].y, row = faces.reduce((a, f) => a + f.size, 0) / 7;
    faces.sort((a, b) => (Math.abs(cy(a) - cy(b)) > row ? cy(a) - cy(b) : cx(a) - cx(b)));
    for (const f of faces) out.push(await measureCanvas(canvas, f, sex).catch(() => null));
    return out;
  }
  const w = canvas.width / 7;
  for (let i = 0; i < 7; i++) {
    const c = document.createElement('canvas'); c.width = Math.round(w); c.height = canvas.height;
    c.getContext('2d').drawImage(canvas, -Math.round(i * w), 0);
    out.push(await measureCanvas(c, (await detectAll(c))[0], sex).catch(() => null));
  }
  return out.filter(Boolean).length >= 4 ? out : null;
}

// Which rungs the AI did not follow. Walking out from the visitor's own tier (their real score), each measured rung
// must lie further in its direction than the last one that did: below the real photo, lower; above it, higher.
//   psls: seven numbers or null (the visitor's own index holds their real score) → seven booleans
export function outOfOrder(psls, me) {
  const bad = psls.map(() => false);
  for (const dir of [-1, 1]) {
    let ref = psls[me];
    for (let j = me + dir; j >= 0 && j < psls.length; j += dir) {
      const v = psls[j];
      if (v == null) continue;
      if (dir < 0 ? v >= ref : v <= ref) bad[j] = true; else ref = v;
    }
  }
  return bad;
}

// ---------- the key path ----------
// One image per tier ≠ the visitor's own, in turn, nearest first. A refusal or an error stays on its rung; a key the
// provider rejects (it would fail every rung) throws, and an abort stops the ladder where it is.
//   → [{ tier, index, image: Blob | null, refused, error, psl, own }] seven entries (own: the real photo and score)
export async function generateLadder(key, photo, { sex, psl, onStep = () => {}, signal, edit = editImage, measure = measureBlob } = {}) {
  const names = tierNames(sex), me = tierIndex(psl);
  const out = names.map((tier, index) => ({ tier, index, image: index === me ? photo : null, refused: false, error: null, psl: index === me ? psl : null, own: index === me }));
  const order = out.map((_, i) => i).filter((i) => i !== me).sort((a, b) => Math.abs(a - me) - Math.abs(b - me) || a - b);
  for (const i of order) {
    if (signal?.aborted) break;
    const rung = out[i];
    onStep(i, 'run', rung);
    try {
      rung.image = await edit(key, photo, ladderPrompt(i, sex), { signal });
      onStep(i, 'measure', rung);
      rung.psl = (await measure(rung.image, sex).catch(() => null))?.psl ?? null;
      onStep(i, 'done', rung);
    } catch (err) {
      if (signal?.aborted || err.name === 'AbortError') { onStep(i, 'stopped', rung); break; }
      if (err.refused) rung.refused = true; else rung.error = err;
      if (err.status === 401 || err.status === 403) throw err;
      onStep(i, rung.refused ? 'refused' : 'error', rung);
    }
  }
  return out;
}

// ---------- the block ----------
const STATE = {
  wait: () => L('en cola', 'queued'),
  run: () => L('generando…', 'generating…'),
  measure: () => L('midiendo…', 'measuring…'),
  refused: () => L('la IA no quiso hacer esta', 'the AI declined this one'),
  error: () => L('no salió (error del proveedor)', 'it did not come out (provider error)'),
  stopped: () => L('parado', 'stopped'),
  done: () => '', own: () => '',
};

export function mountLadder(root, r) {
  if (!root || !r || r.psl == null || !r.bust) return;
  const sex = r.sex === 'f' ? 'f' : 'm', names = tierNames(sex), me = tierIndex(r.psl), myTier = names[me];
  const el = document.createElement('div');
  el.className = 'block ai-ladder';
  const after = root.querySelector('.ai-studio'), host = root.querySelector('[data-at="measures"]');
  if (after) after.after(el); else if (host) host.before(el); else root.append(el);
  const PROMPT = gridPrompt(sex, me);
  let made = null, photoP = null;
  const photo = () => (photoP ??= toJpeg(r.bust.photo));

  const k = getKey();
  el.innerHTML = `
    <h3 class="h3">${L('Tu cara en los siete tiers, hecha por IA', 'Your face through the seven tiers, made by AI')} <span class="ai-tag">${L('opcional', 'optional')}</span></h3>
    <p class="ai-studio__lead">${L(`Con tu propia suscripción de <b>ChatGPT</b> o <b>Gemini</b>, sin clave: la IA dibuja a esta misma persona en los siete tiers, de ${esc(names[0])} a ${esc(names[6])}, en una sola imagen. De uno a otro cambian la grasa, la piel, el pelo, el cuidado, la zona ocular y la definición de mandíbula y cuello. Es una <b>imagen generada</b>, no una predicción: tu medida sigue siendo la de tu foto real (${esc(myTier)}).`, `With your own <b>ChatGPT</b> or <b>Gemini</b> subscription, no key: the AI draws this same person through the seven tiers, from ${esc(names[0])} to ${esc(names[6])}, in one image. From one to the next, body fat, skin, hair, grooming, the eye area and the definition of jaw and neck change. It is a <b>generated image</b>, not a prediction: your measure is still the one of your real photo (${esc(myTier)}).`)}</p>
    <label class="consent"><input type="checkbox" data-al-own><span>${L('Es mi propia cara y soy mayor de edad. La subo yo a mi cuenta de ChatGPT o Gemini; PHENOTYPE no la envía a ningún sitio.', 'It is my own face and I am an adult. I upload it myself to my ChatGPT or Gemini account; PHENOTYPE sends it nowhere.')}</span></label>
    <div class="ai-hand">
      <ol class="ai-hand__steps">
        <li>${L('Pulsa el botón: se abre tu chat, se copia el texto y se descarga tu foto.', 'Press the button: your chat opens, the text is copied and your photo is downloaded.')}</li>
        <li>${L('Allí <b>adjunta la foto</b> que se acaba de descargar, <b>pega</b> el texto y envíalo.', 'There, <b>attach the photo</b> that was just downloaded, <b>paste</b> the text and send it.')}</li>
        <li>${L('<b>Descarga</b> la imagen que te haga y <b>arrástrala aquí</b>.', '<b>Download</b> the image it makes and <b>drop it here</b>.')}</li>
      </ol>
      <div class="ai-studio__go">
        <button type="button" class="btn btn--go" data-al-hand="chatgpt" disabled>${L('Hazlo en tu ChatGPT', 'Make it in your ChatGPT')}</button>
        <button type="button" class="btn btn--sm btn--quiet" data-al-hand="gemini" disabled>${L('o en Gemini', 'or in Gemini')}</button>
      </div>
      <p class="ai-studio__fine ai-ladder__bits">${L('Por separado:', 'One at a time:')}
        <button type="button" data-al-copy="text" disabled>${L('copiar el texto', 'copy the text')}</button> ·
        <button type="button" data-al-copy="photo" disabled>${L('copiar la foto', 'copy the photo')}</button> ·
        <button type="button" data-al-copy="download" disabled>${L('descargar la foto', 'download the photo')}</button></p>
      <details class="ai-hand__text"><summary class="label">${L('Ver el texto que se copia', 'See the text that is copied')}</summary>
        <textarea readonly rows="8" spellcheck="false" data-al-prompt>${esc(PROMPT)}</textarea></details>
      <label class="ai-hand__drop" data-al-drop aria-disabled="true">
        <input type="file" accept="image/jpeg,image/png,image/webp" data-al-file disabled>
        <span>${L('Arrastra aquí la imagen de los siete tiers', 'Drop the seven-tier image here')}</span>
        <span class="label">${L('o pulsa para elegirla · JPG, PNG o WebP', 'or tap to choose it · JPG, PNG or WebP')}</span>
      </label>
    </div>
    ${k ? `
    <details class="ai-hand ai-ladder__key"><summary class="label">${L(`o con tu clave de ${esc(PROVIDERS[k.provider].name)}: seis imágenes por separado, medidas una a una`, `or with your ${esc(PROVIDERS[k.provider].name)} key: six separate images, each one measured`)}</summary>
      <label class="consent"><input type="checkbox" data-al-pay><span>${L('Acepto enviar esta foto a mi proveedor de IA, que me cobrará seis generaciones.', 'I agree to send this photo to my AI provider, who will charge me for six generations.')}</span></label>
      <div class="ai-studio__go">
        <button type="button" class="btn btn--sm" data-al-run disabled>${L('Generar con mi clave', 'Generate with my key')}</button>
        <button type="button" class="btn btn--sm btn--quiet" data-al-stop hidden>${L('Parar', 'Stop')}</button>
      </div>
    </details>` : ''}
    <p class="ai-studio__msg label" data-al-status aria-live="polite"></p>
    <div data-al-out></div>`;

  const $ = (s) => el.querySelector(s);
  const own = $('[data-al-own]'), pay = $('[data-al-pay]'), run = $('[data-al-run]'), stop = $('[data-al-stop]');
  const file = $('[data-al-file]'), drop = $('[data-al-drop]'), status = (t) => { $('[data-al-status]').textContent = t; };
  let busy = false;
  const sync = () => {
    el.querySelectorAll('[data-al-hand], [data-al-copy]').forEach((b) => { b.disabled = !own.checked; });
    file.disabled = !own.checked; drop.setAttribute('aria-disabled', String(!own.checked));
    if (run) run.disabled = !own.checked || !pay.checked || busy;
  };
  own.addEventListener('change', sync); pay?.addEventListener('change', sync);

  const download = async () => {
    const url = URL.createObjectURL(await photo()), a = document.createElement('a');
    a.href = url; a.download = 'phenotype-my-photo.jpg'; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  const copyText = () => (navigator.clipboard?.writeText(PROMPT) ?? Promise.reject(new Error('no clipboard')));
  const fallback = () => { const d = $('.ai-hand__text'); if (d) d.open = true; $('[data-al-prompt]')?.select(); };

  // the hand-off in one click: the chat opens first (in the click itself, so no popup blocker stops it), then the
  // text goes to the clipboard and the photo to the downloads. Only the bare address goes out.
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-al-hand], [data-al-copy]');
    if (!b || !own.checked) return;
    if (b.dataset.alHand) {
      const to = HANDOFF[b.dataset.alHand]; made = to.name;
      window.open(to.url, '_blank', 'noopener');
      const copied = await copyText().then(() => true, () => false);
      await download().catch((err) => console.warn('ai ladder photo', err));
      if (!copied) fallback();
      status(copied
        ? L(`Texto copiado y foto descargada. En ${to.name}: adjunta la foto, pega el texto y envíalo.`, `Text copied and photo downloaded. In ${to.name}: attach the photo, paste the text and send it.`)
        : L(`Foto descargada. No se pudo copiar el texto solo: cópialo de abajo y pégalo en ${to.name} con la foto.`, `Photo downloaded. The text could not be copied for you: copy it below and paste it in ${to.name} with the photo.`));
      return;
    }
    const what = b.dataset.alCopy;
    try {
      if (what === 'text') { await copyText(); status(L('Texto copiado.', 'Text copied.')); }
      else if (what === 'download') { await download(); status(L('Foto descargada.', 'Photo downloaded.')); }
      else { // clipboards take PNG images only
        const png = await new Promise((res) => r.bust.photo.toBlob(res, 'image/png'));
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
        status(L('Foto copiada: pégala en el chat.', 'Photo copied: paste it in the chat.'));
      }
    } catch (err) {
      console.warn('ai ladder copy', err);
      if (what === 'text') fallback();
      status(L('Este navegador no deja copiarlo: usa «descargar la foto» o copia el texto de abajo.', 'This browser does not allow copying it: use "download the photo" or copy the text below.'));
    }
  });

  // ---------- the image dropped back ----------
  let gridUrl = null;
  function showGrid(blob, psls, who, measuring) {
    const vals = psls ? psls.map((m, i) => (i === me ? r.psl : m?.psl ?? null)) : null, bad = vals ? outOfOrder(vals, me) : null;
    const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg';
    $('[data-al-out]').innerHTML = `
      <figure class="ai-ladder__grid"><img src="${gridUrl}" alt="${L('Tu cara en los siete tiers, generada por IA', 'Your face through the seven tiers, generated by AI')}">
        <figcaption class="label">${L('Hecha por IA', 'Made by AI')} · ${esc(who)} · ${L('hecha por ti', 'made by you')} · ${L('no son fotos reales', 'not real photos')}</figcaption></figure>
      ${measuring ? '' : vals ? `<ol class="ai-ladder__reads">${names.map((n, i) => `<li${i === me ? ' class="is-you"' : bad[i] ? ' class="is-off"' : ''}><b>${esc(n)}</b><span>${i === me
        ? L(`tu foto · PSL ${one(r.psl)}`, `your photo · PSL ${one(r.psl)}`)
        : vals[i] == null ? L('no se pudo medir', 'could not be measured')
          : `${L('IA', 'AI')} · PSL ${one(vals[i])}${bad[i] ? ` · ${L('la IA no siguió este paso', 'the AI did not follow this step')}` : ''}`}</span></li>`).join('')}</ol>
        <p class="ai-studio__note">${L(`Cada cara se midió aparte, solo para comparar. Tu medida sigue siendo la de tu foto: PSL ${one(r.psl)}, ${esc(myTier)}.`, `Each face was measured apart, only to compare. Your measure is still the one of your photo: PSL ${one(r.psl)}, ${esc(myTier)}.`)}</p>`
        : `<p class="ai-studio__note">${L('No se encontraron siete caras medibles por separado, así que no se midió. Es solo una imagen generada: tu medida sigue siendo la de tu foto.', 'Seven separately measurable faces were not found, so it was not measured. It is only a generated image: your measure is still the one of your photo.')}</p>`}
      <p class="ai-studio__fine">${L('Guardada solo en este navegador (puedes borrarla en «IA opcional»).', 'Kept in this browser only (you can delete it under "Optional AI").')} <a href="${gridUrl}" download="phenotype-ai-tiers.${ext}">${L('Descargar', 'Download')}</a></p>`;
  }
  async function takeBack(f) {
    if (!f || !own.checked) return;
    if (!TYPES.test(f.type)) { status(L('Eso no es una imagen JPG, PNG o WebP.', 'That is not a JPG, PNG or WebP image.')); return; }
    const who = made || L('tu ChatGPT o Gemini', 'your ChatGPT or Gemini');
    if (gridUrl) URL.revokeObjectURL(gridUrl);
    gridUrl = URL.createObjectURL(f);
    showGrid(f, null, who, true);
    status(L('Buscando las siete caras para medirlas…', 'Looking for the seven faces to measure them…'));
    let psls = null;
    try { psls = await measureGrid(f, sex); } catch (err) { console.warn('ai ladder measure', err); }
    showGrid(f, psls, who, false);
    status('');
    saveResult({ kind: 'ladder-grid', provider: `handoff:${made ? made.toLowerCase() : 'unknown'}`, model: null, image: f, scores: { sex, real: r.psl, tier: me, ai: psls ? psls.map((m) => m?.psl ?? null) : null } })
      .catch((err) => console.warn('ai store', err));
  }
  file.addEventListener('change', () => { takeBack(file.files[0]); file.value = ''; });
  // the drop zone sits inside the scanner's own drop target: an image dropped here must not start a new measure
  ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); e.stopPropagation(); if (own.checked) drop.classList.add('is-over'); }));
  drop.addEventListener('dragleave', (e) => { e.stopPropagation(); drop.classList.remove('is-over'); });
  drop.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); drop.classList.remove('is-over'); takeBack(e.dataTransfer.files[0]); });

  // ---------- with the key ----------
  let ctl = null;
  stop?.addEventListener('click', () => ctl?.abort());
  run?.addEventListener('click', async () => {
    const key = getKey();
    if (!own.checked || !pay.checked || !key || busy) return;
    busy = true; sync(); own.disabled = true; pay.disabled = true; stop.hidden = false;
    ctl = new AbortController();
    const who = `${PROVIDERS[key.provider].name} · ${MODELS[key.provider]}`;
    const cells = names.map((tier, i) => ({ tier, i, state: i === me ? 'own' : 'wait', url: null, psl: i === me ? r.psl : null }));
    cells[me].url = URL.createObjectURL(await photo());
    const paint = () => {
      const bad = outOfOrder(cells.map((c) => (c.state === 'done' || c.state === 'own' ? c.psl : null)), me);
      $('[data-al-out]').innerHTML = `
        <ol class="ai-ladder__rungs">${cells.map((c) => `<li class="ai-ladder__rung is-${c.state}${bad[c.i] ? ' is-off' : ''}">
          <span class="label">${esc(c.tier)}</span>
          ${c.url ? `<img src="${c.url}" alt="${c.state === 'own' ? L('Tu foto real', 'Your real photo') : L(`Tu cara como ${esc(c.tier)}, generada por IA`, `Your face as ${esc(c.tier)}, generated by AI`)}">` : `<span class="ai-ladder__ph">${STATE[c.state]()}</span>`}
          <span class="ai-ladder__cap">${c.state === 'own' ? L(`Tu foto real · PSL ${one(r.psl)} · la medida`, `Your real photo · PSL ${one(r.psl)} · the measure`)
            : c.url ? `${L('Hecha por IA', 'Made by AI')}${c.psl != null ? ` · PSL ${one(c.psl)}` : ''}${bad[c.i] ? ` · <b>${L('la IA no siguió este paso', 'the AI did not follow this step')}</b>` : c.state === 'measure' ? ` · ${L('midiendo…', 'measuring…')}` : ''}` : ''}</span></li>`).join('')}</ol>
        <p class="ai-studio__fine">${L('Hechas por IA', 'Made by AI')} · ${esc(who)} · ${L('no son fotos reales. Tu medida sigue siendo la de tu foto. Guardadas solo en este navegador (puedes borrarlas en «IA opcional»).', 'not real photos. Your measure is still the one of your photo. Kept in this browser only (you can delete them under "Optional AI").')}</p>`;
    };
    paint();
    let n = 0;
    try {
      await generateLadder(key, await photo(), {
        sex, psl: r.psl, signal: ctl.signal,
        onStep: (i, st, rung) => {
          const c = cells[i];
          if (st === 'run') { n++; status(L(`Generando ${c.tier} (${n} de 6) con ${PROVIDERS[key.provider].name}… cada una puede tardar un minuto`, `Generating ${c.tier} (${n} of 6) with ${PROVIDERS[key.provider].name}… each one can take a minute`)); }
          if (rung.image && !c.url) c.url = URL.createObjectURL(rung.image);
          c.state = st; c.psl = rung.psl;
          if (st === 'error') console.warn('ai ladder', c.tier, rung.error);
          if (st === 'done') saveResult({ kind: 'ladder', provider: key.provider, model: MODELS[key.provider], image: rung.image, scores: { sex, real: r.psl, tier: i, ai: rung.psl } }).catch((err) => console.warn('ai store', err));
          paint();
        },
      });
      const off = cells.filter((c) => c.state !== 'done' && c.state !== 'own').length;
      status(ctl.signal.aborted ? L('Parado.', 'Stopped.')
        : off ? L(`Hecho. ${off} de 6 no salieron: mira cada una. Revisa en tu cuenta lo que te ha cobrado.`, `Done. ${off} of 6 did not come out: see each one. Check your account for what it charged.`) : '');
    } catch (err) {
      console.warn('ai ladder', err);
      status(err.status === 401 || err.status === 403 ? L('El proveedor no acepta la clave. Revísala u olvídala en «IA opcional».', 'The provider does not accept the key. Check it, or forget it under "Optional AI".') : L(`No se pudo: ${err.message}`, `It did not work: ${err.message}`));
      cells.forEach((c) => { if (c.state === 'wait' || c.state === 'run') c.state = 'stopped'; }); paint();
    } finally { busy = false; own.disabled = false; pay.disabled = false; stop.hidden = true; ctl = null; sync(); }
  });
}
