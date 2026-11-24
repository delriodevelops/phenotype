// Two languages, one codebase. The page says which one it is (<html lang>: Spanish at /, English at /en/, both built
// by tools/build-pages.mjs from their templates); the modules ask here.
//   L(es, en)   the text for this page's language. Both versions sit side by side where they are used, so a string
//               and its translation are changed together.
//   LOCALE      for toLocaleString
//   asset(p)    a file of the site (data/…, img/…, models/…) from any page, whatever folder the page is in
const doc = typeof document !== 'undefined' ? document : null; // score.js is also imported by the build, in Node
export const LANG = doc?.documentElement.lang === 'en' ? 'en' : 'es';
export const LOCALE = LANG === 'en' ? 'en-US' : 'es-ES';
export const L = (es, en) => (LANG === 'en' ? en : es);
const ROOT = new URL('../../', import.meta.url); // …/public/
export const asset = (p) => new URL(p, ROOT).href;
// where a shared result sends people: the page in the language it was made in
export const HOME = doc ? `${location.origin}${LANG === 'en' ? '/en/' : ''}` : '';
