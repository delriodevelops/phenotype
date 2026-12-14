// "Foto de estudio reconstruida por IA": the visitor's photo redrawn by THEIR provider as a plain studio portrait,
// then measured like any photo, and shown beside the real measure, never instead of it. Generative models tend to
// beautify, so both numbers are always shown together and the real photo's stays the measure.
//   mountStudio(root, result)   root: the single result (report.js); result: what app.js measured for that face
// Only for one face, and only after "this is my own face". Not in versus or tier-list mode (app.js calls it for the
// single card alone). Two ways to get the image, measured and shown the same way:
//   with a key of the visitor's (keys.js)   the photo goes straight to their provider (providers.js), one button
//   without a key (hand-off)                 STUDIO_PROMPT is copied to the clipboard and ChatGPT or Gemini opens in a
//                                            new tab; the visitor attaches their photo there, on their own subscription,
//                                            and drops the image they get back here. Nothing goes in the URL: both
//                                            sites were checked 2026-12-14 (chatgpt.com/?q= sends the text at once,
//                                            before a photo can be attached; gemini.google.com/app ignores ?q=).
// The image is shown as it came, with a caption under it: nothing is drawn over it. It is kept in IndexedDB
// (store.js), in this browser only, and deleted from "IA opcional".
import { L } from '../i18n.js';
import { tierFor } from '../score.js';
import { detectAll } from '../face.js';
import { measureFace, checkFace } from '../measure.js';
import { measureInput } from '../normalise.js';
import { getKey, PROVIDERS } from './keys.js';
import { editImage, MODELS } from './providers.js';
import { saveResult } from './store.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const one = (v) => (Math.round(v * 10) / 10).toFixed(1);

// Asked for a faithful record, not a better face. The model is told what must not change, in plain words.
export const STUDIO_PROMPT = 'Recreate this exact photograph of this exact person as a neutral studio ID-style portrait: head and shoulders, '
  + 'facing the camera, soft even frontal lighting, plain mid-grey background, sharp focus, natural colour. Keep the identity exactly: '
  + 'the same face shape, bone structure, jaw, nose, eyes, eyelids, brows, lips, ears, proportions and asymmetries; the same skin texture, '
  + 'pores, spots, scars and blemishes; the same hair, facial hair, age, weight and expression. Do not beautify, retouch, slim, smooth the skin, '
  + 'add makeup or change any feature. Only the lighting, background and framing change.';

export const toJpeg = (canvas, max = 1024) => {
  const s = Math.min(1, max / Math.max(canvas.width, canvas.height)), c = document.createElement('canvas');
  c.width = Math.round(canvas.width * s); c.height = Math.round(canvas.height * s);
  c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.92));
};
export const toCanvas = async (blob) => { const b = await createImageBitmap(blob); const c = document.createElement('canvas'); c.width = b.width; c.height = b.height; c.getContext('2d').drawImage(b, 0, 0); return c; };

// the hand-off: where the visitor makes the image on their own subscription (no prefill: see the head of this file)
export const HANDOFF = {
  chatgpt: { name: 'ChatGPT', url: 'https://chatgpt.com/' },
  gemini: { name: 'Gemini', url: 'https://gemini.google.com/app' },
};
export const TYPES = /^image\/(jpeg|png|webp)$/;

export function mountStudio(root, r) {
  if (!root || !r || r.psl == null) return;
  const host = root.querySelector('[data-at="measures"]');
  const el = document.createElement('div');
  el.className = 'block ai-studio';
  if (host) host.before(el); else root.append(el);
  let made = null; // which hand-off site the visitor last opened (only for the caption)

  const handoff = () => `
    <ol class="ai-hand__steps">
      <li>${L('Pulsa el botón: se copia el texto y se abre tu chat.', 'Press the button: the text is copied and your chat opens.')}</li>
      <li>${L('Allí <b>adjunta tu foto</b>, <b>pega</b> el texto y envíalo.', 'There, <b>attach your photo</b>, <b>paste</b> the text and send it.')}</li>
      <li>${L('<b>Descarga</b> la imagen que te haga y <b>arrástrala aquí</b>.', '<b>Download</b> the image it makes and <b>drop it here</b>.')}</li>
    </ol>
    <div class="ai-studio__go">
      <button type="button" class="btn${r.bust && getKey() ? ' btn--sm' : ''}" data-ai-hand="chatgpt" disabled>${L('Hazla en tu ChatGPT', 'Make it in your ChatGPT')}</button>
      <button type="button" class="btn btn--sm btn--quiet" data-ai-hand="gemini" disabled>${L('o en Gemini', 'or in Gemini')}</button>
    </div>
    <details class="ai-hand__text"><summary class="label">${L('Ver el texto que se copia', 'See the text that is copied')}</summary>
      <textarea readonly rows="5" spellcheck="false" data-ai-prompt>${esc(STUDIO_PROMPT)}</textarea></details>
    <label class="ai-hand__drop" data-ai-drop aria-disabled="true">
      <input type="file" accept="image/jpeg,image/png,image/webp" data-ai-file disabled>
      <span>${L('Arrastra aquí la foto de estudio', 'Drop the studio photo here')}</span>
      <span class="label">${L('o pulsa para elegirla · JPG, PNG o WebP', 'or tap to choose it · JPG, PNG or WebP')}</span>
    </label>`;

  const k = getKey(), keyed = k && r.bust;
  el.innerHTML = `
    <h3 class="h3">${L('Foto de estudio reconstruida por IA', 'Studio photo reconstructed by AI')} <span class="ai-tag">${L('opcional', 'optional')}</span></h3>
    ${keyed ? `
    <p class="ai-studio__lead">${L(`Tu proveedor (<b>${esc(PROVIDERS[k.provider].name)}</b>) redibuja tu foto como una foto de estudio: de frente, luz uniforme, fondo neutro. Es una <b>reconstrucción generativa</b>, no tu foto: estos modelos tienden a embellecer. Tu medida sigue siendo la de tu foto real; la reconstruida se mide aparte, solo para comparar.`, `Your provider (<b>${esc(PROVIDERS[k.provider].name)}</b>) redraws your photo as a studio photo: facing the camera, even light, plain background. It is a <b>generative reconstruction</b>, not your photo: these models tend to beautify. Your measure is still the one of your real photo; the reconstruction is measured apart, only to compare.`)}</p>
    <label class="consent"><input type="checkbox" data-ai-own><span>${L('Es mi propia cara, soy mayor de edad y acepto enviar esta foto a mi proveedor de IA, que me cobrará la generación.', 'It is my own face, I am an adult, and I agree to send this photo to my AI provider, who will charge me for the generation.')}</span></label>
    <div class="ai-studio__go"><button type="button" class="btn" data-ai-run disabled>${L('Reconstruir con IA', 'Reconstruct with AI')}</button></div>
    <details class="ai-hand"><summary class="label">${L('o hazla tú en tu ChatGPT o Gemini, sin usar la clave', 'or make it yourself in your ChatGPT or Gemini, without the key')}</summary>${handoff()}</details>` : `
    <p class="ai-studio__lead">${L('Con tu propia suscripción de <b>ChatGPT</b> o <b>Gemini</b>, sin clave: la IA redibuja tu foto como una foto de estudio (de frente, luz uniforme, fondo neutro) y aquí se mide aparte. Es una <b>reconstrucción generativa</b>, no tu foto: estos modelos tienden a embellecer. Tu medida sigue siendo la de tu foto real.', 'With your own <b>ChatGPT</b> or <b>Gemini</b> subscription, no key: the AI redraws your photo as a studio photo (facing the camera, even light, plain background) and it is measured here apart. It is a <b>generative reconstruction</b>, not your photo: these models tend to beautify. Your measure is still the one of your real photo.')}</p>
    <label class="consent"><input type="checkbox" data-ai-own><span>${L('Es mi propia cara y soy mayor de edad. La subo yo a mi cuenta de ChatGPT o Gemini; PHENOTYPE no la envía a ningún sitio.', 'It is my own face and I am an adult. I upload it myself to my ChatGPT or Gemini account; PHENOTYPE sends it nowhere.')}</span></label>
    <div class="ai-hand">${handoff()}</div>`}
    <p class="ai-studio__msg label" data-ai-status aria-live="polite"></p>
    <div data-ai-out></div>`;

  const own = el.querySelector('[data-ai-own]'), run = el.querySelector('[data-ai-run]'), status = (t) => { el.querySelector('[data-ai-status]').textContent = t; };
  const file = el.querySelector('[data-ai-file]'), drop = el.querySelector('[data-ai-drop]');
  const sync = () => {
    if (run) run.disabled = !own.checked;
    el.querySelectorAll('[data-ai-hand]').forEach((b) => { b.disabled = !own.checked; });
    file.disabled = !own.checked; drop.setAttribute('aria-disabled', String(!own.checked));
  };
  own.addEventListener('change', sync);

  // the image, wherever it came from: measured exactly like a provider's answer
  async function measure(blob) {
    const canvas = await toCanvas(blob), face = (await detectAll(canvas))[0];
    if (!face || checkFace(face).refuse) return null;
    const m = measureInput(canvas, face);
    return measureFace(m.canvas, m.face, r.sex);
  }
  const keep = (blob, ai, provider, model) => saveResult({ kind: 'studio', provider, model, image: blob, scores: { sex: r.sex, real: r.psl, ai: ai?.psl ?? null } })
    .catch((err) => console.warn('ai store', err));

  run?.addEventListener('click', async () => {
    const key = getKey();
    if (!own.checked || !key) return;
    run.disabled = true; own.disabled = true;
    status(L(`Enviando tu foto a ${PROVIDERS[key.provider].name}… (puede tardar un minuto)`, `Sending your photo to ${PROVIDERS[key.provider].name}… (it can take a minute)`));
    try {
      const blob = await editImage(key, await toJpeg(r.bust.photo), STUDIO_PROMPT);
      status(L('Midiendo la reconstrucción…', 'Measuring the reconstruction…'));
      const ai = await measure(blob);
      show(blob, ai, `${esc(PROVIDERS[key.provider].name)} · ${esc(MODELS[key.provider])}`);
      status('');
      keep(blob, ai, key.provider, MODELS[key.provider]);
    } catch (err) {
      console.warn('ai studio', err);
      status(err.refused
        ? L(`${PROVIDERS[key.provider].name} no la ha generado (${err.message}). Revisa en tu cuenta si te ha cobrado algo.`, `${PROVIDERS[key.provider].name} did not generate it (${err.message}). Check your account for any charge.`)
        : err.status === 401 || err.status === 403 ? L('El proveedor no acepta la clave. Revísala u olvídala en «IA opcional».', 'The provider does not accept the key. Check it, or forget it under "Optional AI".')
          : L(`No se pudo: ${err.message}`, `It did not work: ${err.message}`));
      run.disabled = false; own.disabled = false;
    }
  });

  // hand-off: copy the prompt, open the chat in a new tab (opened first, in the click itself, so no popup blocker
  // stops it). Only the bare address goes out: no text, no photo, nothing of the visitor in the URL.
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ai-hand]');
    if (!b || !own.checked) return;
    const to = HANDOFF[b.dataset.aiHand]; made = to.name;
    window.open(to.url, '_blank', 'noopener');
    const fallback = () => { const d = el.querySelector('.ai-hand__text'); if (d) d.open = true; el.querySelector('[data-ai-prompt]')?.select(); };
    (navigator.clipboard?.writeText(STUDIO_PROMPT) ?? Promise.reject(new Error('no clipboard')))
      .then(() => status(L(`Texto copiado. En ${to.name}: adjunta tu foto, pega el texto y envíalo.`, `Text copied. In ${to.name}: attach your photo, paste the text and send it.`)))
      .catch(() => { fallback(); status(L('No se pudo copiar solo: copia el texto de abajo, adjunta tu foto y pégalo allí.', 'It could not be copied for you: copy the text below, attach your photo and paste it there.')); });
  });

  async function takeBack(f) {
    if (!f || !own.checked) return;
    if (!TYPES.test(f.type)) { status(L('Eso no es una imagen JPG, PNG o WebP.', 'That is not a JPG, PNG or WebP image.')); return; }
    status(L('Midiendo la foto de estudio…', 'Measuring the studio photo…'));
    try {
      const ai = await measure(f);
      const who = made || L('tu ChatGPT o Gemini', 'your ChatGPT or Gemini');
      show(f, ai, `${esc(who)} · ${L('hecha por ti', 'made by you')}`);
      status('');
      keep(f, ai, `handoff:${made ? made.toLowerCase() : 'unknown'}`, null);
    } catch (err) { console.warn('ai studio', err); status(L(`No se pudo medir: ${err.message}`, `It could not be measured: ${err.message}`)); }
  }
  file.addEventListener('change', () => { takeBack(file.files[0]); file.value = ''; });
  // the drop zone sits inside the scanner's own drop target: a photo dropped here must not start a new measure
  ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); e.stopPropagation(); if (own.checked) drop.classList.add('is-over'); }));
  drop.addEventListener('dragleave', (e) => { e.stopPropagation(); drop.classList.remove('is-over'); });
  drop.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); drop.classList.remove('is-over'); takeBack(e.dataTransfer.files[0]); });

  function show(blob, ai, by) {
    const url = URL.createObjectURL(blob), d = ai ? ai.psl - r.psl : null;
    el.querySelector('[data-ai-out]').innerHTML = `
      <div class="ai-studio__out">
        <figure class="ai-studio__fig"><img src="${url}" alt="${L('Tu cara reconstruida por IA como foto de estudio', 'Your face reconstructed by AI as a studio photo')}">
          <figcaption class="label">${L('Reconstruida por IA', 'Reconstructed by AI')} · ${by} · ${L('no es una foto real', 'not a real photo')}</figcaption></figure>
        <dl class="ai-studio__scores">
          <div><dt>${L('Tu foto · la medida', 'Your photo · the measure')}</dt><dd><b>PSL ${one(r.psl)}</b> ${esc(tierFor(r.psl, r.sex))}</dd></div>
          <div class="is-ai"><dt>${L('Reconstruida por IA · solo para comparar', 'Reconstructed by AI · only to compare')}</dt><dd>${ai ? `<b>PSL ${one(ai.psl)}</b> ${esc(tierFor(ai.psl, r.sex))}` : L('no se pudo medir (no se ve una cara medible)', 'could not be measured (no measurable face)')}</dd></div>
        </dl>
        ${d == null ? '' : `<p class="ai-studio__note">${Math.abs(d) < 0.25
          ? L('Las dos lecturas casi coinciden: la luz y el encuadre de tu foto no te estaban quitando nota.', 'The two readings nearly match: the light and framing of your photo were not costing you.')
          : d > 0
            ? L(`La reconstrucción puntúa ${one(d)} más. Puede ser la luz de tu foto, o que el modelo te haya embellecido (lo hacen a menudo): tu medida sigue siendo ${one(r.psl)}.`, `The reconstruction scores ${one(d)} higher. It may be your photo's light, or the model beautifying you (they often do): your measure is still ${one(r.psl)}.`)
            : L(`La reconstrucción puntúa ${one(-d)} menos. Tu medida sigue siendo la de tu foto: ${one(r.psl)}.`, `The reconstruction scores ${one(-d)} lower. Your measure is still the one of your photo: ${one(r.psl)}.`)}</p>`}
        <p class="ai-studio__fine">${L('Guardada solo en este navegador (puedes borrarla en «IA opcional»).', 'Kept in this browser only (you can delete it under "Optional AI").')} <a href="${url}" download="phenotype-ai-studio.${blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg'}">${L('Descargar', 'Download')}</a></p>
      </div>`;
  }
}
