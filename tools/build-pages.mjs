// Builds the static pages from their templates, once per language: Spanish at public/, English at public/en/.
// Each language has its own template (the text is the page), and the build refuses two templates whose structure
// differs: same tags, same attributes, same order; only the words may change. The motion and language policies are
// injected verbatim, and "Cómo funciona" gets the evolution (the seven stages of data/case.json, each described on
// its own) and the levers (score.js, the old lab's lists) as plain HTML.
//   node tools/build-pages.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const T = (p) => readFileSync(join(root, p), 'utf8');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const motion = T('tools/motion-policy.html').trimEnd(), langPolicy = T('tools/lang-policy.html').trimEnd();
const kase = JSON.parse(T('tools/data/case.json'));
const { RECS } = await import('../public/js/app/score.js');

// what a template is once its words are taken out: the text between tags and the attributes that carry text
const skeleton = (html) => html
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/\s(content|aria-label|title|alt|placeholder|lang|hreflang|data-label-full|data-label-reduced)="[^"]*"/g, ' $1')
  .replace(/>[^<]*</g, '><');
function sameStructure(a, b) {
  const x = skeleton(T(a)), y = skeleton(T(b));
  if (x === y) return;
  let i = 0; while (x[i] === y[i]) i++;
  throw new Error(`${a} and ${b} differ in structure:\n  ${x.slice(Math.max(0, i - 80), i + 80)}\n  ${y.slice(Math.max(0, i - 80), i + 80)}`);
}

const sgn = (v, n = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(n)}`;
const pctOf = (v) => `P${v > 99 ? v.toFixed(1) : Math.round(v)}`;
const list = (rows) => `<ul class="lever__list">${rows.map(([n, a]) => `<li><b>${esc(n)}</b><span>${esc(a)}</span></li>`).join('')}</ul>`;

const TEXT = {
  es: {
    symmetry: 'Simetría', real: 'Foto real', sim: 'Simulación con IA', caseNote: kase.note,
    // The evolution. Each tier is described on its own: what that face looks like and what the engine read on it.
    // None is told as "the real photo plus or minus something" (the levers that move a face are section 04).
    look: {
      sub5: 'El tejido blando manda: la papada borra el ángulo de la mandíbula y alarga el tercio inferior (44 %), la piel tiene acné activo y bajo los ojos hay edema. Canthal tilt plano.',
      ltn: 'Mejillas llenas y contorno mandibular difuso; la mirada se lee cansada. Las proporciones del tercio medio ya son correctas (midface 1.00), pero quedan tapadas.',
      mid: 'La media de la calle: contorno inferior blando, piel apagada y pelo sin forma. Pómulos y mandíbula empiezan a insinuarse.',
      mtn: 'Magro y cuidado: pómulos y mandíbula definidos, piel limpia y buena densidad de pelo. Lo que frena es la zona ocular, algo cansada, y la nariz.',
      chadlite: 'Mandíbula ancha y marcada, mentón proyectado, mejillas hundidas y nariz recta y fina. La zona ocular es normal: lo único que no destaca.',
      chad: 'Hunter eyes (canthal tilt +4.6°, sin párpado a la vista), pómulos altos y cara compacta (FWHR 1.84). Dimorfismo extremo en mandíbula, mentón y cejas.',
      trueadam: 'Todos los rasgos en su ideal a la vez: ojos, nariz, mandíbula, labios y piel. El motor lo mide como al Chad, 7.5: por encima de ahí ya no distingue. Es el techo de la escala.',
    },
    habits: (r) => [['Grasa al 10–12 %', r.natural[0].action], ['Rutina dermatológica', 'SPF diario y retinoide bajo prescripción.'], ['Dormir 7.5–9 h', 'Menos edema periorbital y mejor piel.'], ['Cejas perfiladas', 'Sin adelgazarlas: limpian el marco ocular.'], ['Corte según tu cara', 'Laterales cortos, volumen arriba.']],
    frauds: [['Luz y ángulo', 'Luz lateral a 45°, cámara a la altura de los ojos, 85 mm.'], ['Barba de contorno', 'Barba corta en el borde mandibular: simula anchura bigonial.'], ['Corrector y contouring', 'Ojeras neutralizadas, sombra bajo el pómulo.'], ['Ropa y estilo', 'Prendas a medida y colores que contrastan con tu piel.'], ['Alzas de 5 cm', 'Plantillas internas: +5 cm de altura percibida.']],
    surgery: [['Rinoseptoplastia', 'Eje centrado, punta fina, base alar estrecha.'], ['Implantes malares', 'Pómulos más proyectados y un tercio medio más compacto.']],
    gloss: [
      ['PSL', 'Escala de atractivo facial de 1 a 8 nacida en foros de lookism. 4 es la media.'],
      ['SMV', 'Sexual market value: tu valor en el mercado de citas sumando cara, altura, cuerpo, estatus y soltura social.'],
      ['Hipergamia', 'El esquema del folclore lookism: en apps ellas eligen hacia arriba y la atención se concentra en los tiers altos; en pareja estable cada uno acaba con su igual. El resultado sitúa tu SMV en la escalera del otro sexo. Es un juego, no un dato.'],
      ['LTN · MTN · HTN', 'Low, mid y high tier normie: de la media baja a la alta. En mujeres, LTB, MTB y HTB (becky).'],
      ['Chadlite · Chad', 'Los tiers altos en hombres: top 7 % y top 1 %. En mujeres, Stacylite y Stacy.'],
      ['True Adam · True Eve', 'El canon teórico: todos los rasgos en su ideal. El techo de la escala.'],
      ['Canthal tilt', 'El eje del canto interno al externo del ojo. Si el externo queda más alto, la mirada lee alerta. Ideal +4° a +8°.'],
      ['FWHR', 'Anchura entre pómulos dividida por la altura de la glabela al labio. El marcador de dimorfismo más estudiado. Ideal 1.85 a 2.05.'],
      ['Midface ratio', 'Distancia entre pupilas dividida por la altura de pupila a labio. Un tercio medio compacto lee más atractivo. Ideal 0.95 a 1.05.'],
      ['Anchura bigonial', 'La mandíbula frente a los pómulos: cuanto más ancha y marcada, más fuerte el tercio inferior. Ideal 0.86 a 0.94.'],
      ['Tercios faciales', 'Frente, tercio medio e inferior. Equilibrados, la cara lee armónica.'],
      ['Failo', 'El rasgo que más resta: el que frena la nota aunque el resto esté bien.'],
      ['Halo', 'Un rasgo tan bueno que arrastra hacia arriba la lectura de toda la cara.'],
      ['Softmaxxing', 'Subir sin cirugía: grasa, piel, pelo, cejas, sueño.'],
      ['Hardmaxxing', 'Subir con cirugía: hueso y cartílago.'],
      ['Fraudmaxxing', 'Subir la percepción sin cambiar la cara: luz, ángulo, barba, alzas, estilo.'],
      ['Hunter eyes', 'Ojos almendrados con canthal tilt positivo y poco párpado visible.'],
    ],
  },
  en: {
    symmetry: 'Symmetry', real: 'Real photo', sim: 'AI simulation',
    caseNote: 'A real subject (the author\'s own photos, with consent). The stages were generated with ChatGPT from that portrait and each one was measured by PHENOTYPE\'s own engine.',
    look: {
      sub5: 'Soft tissue rules: the double chin erases the jaw angle and lengthens the lower third (44 %), the skin has active acne and there is puffiness under the eyes. Flat canthal tilt.',
      ltn: 'Full cheeks and a blurred jawline; the gaze reads tired. The midface proportions are already right (midface 1.00), but they stay hidden.',
      mid: 'The street average: a soft lower contour, dull skin and shapeless hair. Cheekbones and jaw begin to show.',
      mtn: 'Lean and groomed: defined cheekbones and jaw, clear skin and good hair density. What holds it back is the eye area, a little tired, and the nose.',
      chadlite: 'A wide, marked jaw, a projected chin, hollow cheeks and a straight, fine nose. The eye area is normal: the only thing that does not stand out.',
      chad: 'Hunter eyes (canthal tilt +4.6°, no eyelid showing), high cheekbones and a compact face (FWHR 1.84). Extreme dimorphism in jaw, chin and brows.',
      trueadam: 'Every trait at its ideal at once: eyes, nose, jaw, lips and skin. The engine measures it like the Chad, 7.5: above that it can no longer tell faces apart. It is the top of the scale.',
    },
    habits: (r) => [['Body fat at 10–12 %', r.natural[0].action], ['Dermatology routine', 'Daily SPF and a prescription retinoid.'], ['Sleep 7.5–9 h', 'Less puffiness around the eyes and better skin.'], ['Shaped brows', 'Without thinning them: they clean up the eye frame.'], ['A cut that fits your face', 'Short sides, volume on top.']],
    frauds: [['Light and angle', 'Side light at 45°, camera at eye level, 85 mm.'], ['Contour beard', 'A short beard along the jawline: it fakes bigonial width.'], ['Concealer and contouring', 'Dark circles neutralised, a shadow under the cheekbone.'], ['Clothes and style', 'Tailored clothes and colours that contrast with your skin.'], ['5 cm lifts', 'Insoles: +5 cm of perceived height.']],
    surgery: [['Septorhinoplasty', 'Centred axis, fine tip, narrow alar base.'], ['Malar implants', 'More projected cheekbones and a more compact midface.']],
    gloss: [
      ['PSL', 'A facial attractiveness scale from 1 to 8, born on lookism forums. 4 is the average.'],
      ['SMV', 'Sexual market value: your worth on the dating market, adding up face, height, body, status and social ease.'],
      ['Hypergamy', 'The scheme from lookism folklore: on apps women choose upwards and attention piles up in the top tiers; in a stable couple everyone ends up with their equal. The result places your SMV on the other sex\'s ladder. It is a game, not a fact.'],
      ['LTN · MTN · HTN', 'Low, mid and high tier normie: from below average to above it. For women, LTB, MTB and HTB (becky).'],
      ['Chadlite · Chad', 'The top tiers for men: top 7 % and top 1 %. For women, Stacylite and Stacy.'],
      ['True Adam · True Eve', 'The theoretical canon: every trait at its ideal. The top of the scale.'],
      ['Canthal tilt', 'The axis from the inner to the outer corner of the eye. When the outer one sits higher, the gaze reads alert. Ideal +4° to +8°.'],
      ['FWHR', 'Width across the cheekbones divided by the height from glabella to lip. The most studied marker of dimorphism. Ideal 1.85 to 2.05.'],
      ['Midface ratio', 'Distance between the pupils divided by the height from pupil to lip. A compact midface reads more attractive. Ideal 0.95 to 1.05.'],
      ['Bigonial width', 'The jaw against the cheekbones: the wider and sharper, the stronger the lower third. Ideal 0.86 to 0.94.'],
      ['Facial thirds', 'Forehead, midface and lower third. When they balance, the face reads harmonious.'],
      ['Failo', 'The trait that costs you most: the one holding the score back even when the rest is fine.'],
      ['Halo', 'A trait so good that it lifts the reading of the whole face.'],
      ['Softmaxxing', 'Climbing without surgery: body fat, skin, hair, brows, sleep.'],
      ['Hardmaxxing', 'Climbing with surgery: bone and cartilage.'],
      ['Fraudmaxxing', 'Raising perception without changing the face: light, angle, beard, lifts, style.'],
      ['Hunter eyes', 'Almond-shaped eyes with a positive canthal tilt and little visible eyelid.'],
    ],
  },
};

sameStructure('tools/index.template.html', 'tools/index.en.template.html');
sameStructure('tools/como-funciona.template.html', 'tools/como-funciona.en.template.html');

for (const lang of ['es', 'en']) {
  const X = TEXT[lang], recs = RECS[lang], en = lang === 'en';
  const ROOT = en ? '../' : '', dir = en ? 'public/en' : 'public', tpl = (name) => T(`tools/${name}${en ? '.en' : ''}.template.html`);
  mkdirSync(join(root, dir), { recursive: true });
  // the same page in the other language: where the header switch goes, and where the language policy redirects
  const other = en ? 'es' : 'en', alt = (page) => `${en ? '../' : 'en/'}${page}`;
  const page = (html, file) => html
    .replace('@@LANG@@', langPolicy.replace('@@ALT_PATH@@', alt(file)))
    .replace('@@MOTION@@', motion)
    .replaceAll('@@ALT@@', `${alt(file) || './'}?lang=${other}`)
    .replaceAll('@@ROOT@@', ROOT);

  writeFileSync(join(root, dir, 'index.html'), page(tpl('index'), ''));

  // cómo funciona
  const M = [['canthal_tilt_deg', 'Canthal tilt', (v) => `${sgn(v)}°`], ['fwhr', 'FWHR', (v) => v.toFixed(2)], ['jaw_ratio', 'Bigonial', (v) => v.toFixed(2)], ['midface_ratio', 'Midface', (v) => v.toFixed(2)], ['symmetry', X.symmetry, (v) => String(Math.round(v))]];
  const kindOf = (s) => (/real/i.test(s.when) ? X.real : X.sim);
  const S0 = kase.stages[0];
  const evoTicks = kase.stages.map((s, i) => `<li><button type="button" data-evo-tick aria-current="${i === 0}"><b>${esc(s.tierName)}</b><span>${s.psl.toFixed(1)}</span></button></li>`).join('');
  const evoNotes = JSON.stringify(kase.stages.map((s) => ({ kind: kindOf(s), text: X.look[s.id] || '' }))).replace(/</g, '\\u003c');
  const evoMeasures = M.map(([k, l, f]) => `<li><span>${l}</span><b data-evo-m="${k}">${f(S0.metrics[k])}</b></li>`).join('');
  // the surgical levers: the first three of the engine's own list (the last two are perception, not surgery)
  const surgery = recs.extreme.slice(0, 3).map((r) => [r.name, r.action]).concat(X.surgery);

  const how = page(tpl('como-funciona'), 'como-funciona.html')
    .replaceAll('@@CASE_NOTE@@', esc(X.caseNote))
    .replace('@@EVO_POSTER@@', ROOT + S0.src)
    .replace('@@EVO_KIND@@', kindOf(S0))
    .replace('@@EVO_TIER@@', esc(S0.tierName))
    .replace('@@EVO_PSL@@', S0.psl.toFixed(1))
    .replace('@@EVO_PCT@@', pctOf(S0.percentile))
    .replace('@@EVO_SMV@@', S0.smv.toFixed(0))
    .replace('@@EVO_NOTE@@', esc(X.look[S0.id]))
    .replace('@@EVO_MEASURES@@', evoMeasures)
    .replace('@@EVO_TICKS@@', evoTicks)
    .replace('@@EVO_NOTES@@', evoNotes)
    .replace('@@HABITS@@', list(X.habits(recs)))
    .replace('@@FRAUDS@@', list(X.frauds))
    .replace('@@SURGERY@@', list(surgery))
    .replace('@@GLOSS@@', X.gloss.map(([t, d]) => `<div><dt>${esc(t)}</dt><dd>${esc(d)}</dd></div>`).join(''));
  writeFileSync(join(root, dir, 'como-funciona.html'), how);
  for (const f of ['index.html', 'como-funciona.html']) { const left = T(`${dir}/${f}`).match(/@@[A-Z_]+@@/); if (left) throw new Error(`${dir}/${f}: ${left[0]} was not filled`); }
}
console.log('built index.html, como-funciona.html · en/index.html, en/como-funciona.html');
// the Content-Security-Policy in public/_headers allows the inline scripts above by hash: refresh it (tools/csp.mjs)
const { writeCsp } = await import('./csp.mjs');
console.log(`_headers: CSP with ${writeCsp()} inline script hashes`);
