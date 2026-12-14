// The visitor's own AI provider: bring your own key, kept in this browser only. PHENOTYPE has no server, so the key
// goes nowhere but to the provider it belongs to, straight from this page (connect-src in public/_headers).
//   getKey() → { provider, key, model } | null      setKey(provider, key)      forgetKey()
//   startOpenRouter()   sends the visitor to openrouter.ai to sign in (OAuth PKCE, no backend): OpenRouter sends them
//                       back here with ?code=…, and finishOpenRouter() trades it for a key the visitor owns
//   finishOpenRouter()  call once on page load; → true when a key was just obtained
// Docs checked 2026-12: https://openrouter.ai/docs/use-cases/oauth-pkce
import { L } from '../i18n.js';

const KEY = 'phenotype:ai:v1', VERIFIER = 'phenotype:ai:pkce';

export const PROVIDERS = {
  openrouter: { name: 'OpenRouter', console: 'https://openrouter.ai/settings/keys' },
  openai: { name: 'OpenAI', console: 'https://platform.openai.com/api-keys' },
  gemini: { name: 'Google Gemini', console: 'https://aistudio.google.com/apikey' },
};

export function getKey() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && PROVIDERS[v.provider] && v.key ? v : null; } catch { return null; }
}
export function setKey(provider, key) {
  key = String(key || '').trim();
  if (!PROVIDERS[provider] || !key) throw new Error('no key');
  try { localStorage.setItem(KEY, JSON.stringify({ provider, key, at: Date.now() })); } catch { throw new Error(L('Este navegador no deja guardar datos.', 'This browser does not allow storing data.')); }
  dispatchEvent(new CustomEvent('phenotype:ai-key'));
}
export function forgetKey() {
  try { localStorage.removeItem(KEY); sessionStorage.removeItem(VERIFIER); } catch {}
  dispatchEvent(new CustomEvent('phenotype:ai-key'));
}
// what is shown of a key: never the key itself
export const keyHint = (k) => (k ? `${PROVIDERS[k.provider].name} · …${k.key.slice(-4)}` : '');

// a light check of the shape before anything is sent, so a pasted typo is caught here, not at the provider
export function looksLikeKey(provider, key) {
  key = String(key || '').trim();
  if (provider === 'openai') return /^sk-[\w-]{20,}$/.test(key);
  if (provider === 'gemini') return /^AIza[\w-]{30,}$/.test(key);
  if (provider === 'openrouter') return /^sk-or-[\w-]{20,}$/.test(key);
  return false;
}

// ---------- OpenRouter, OAuth PKCE ----------
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const here = () => `${location.origin}${location.pathname}`; // the page they left, in their language, with no query

export async function startOpenRouter() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  try { sessionStorage.setItem(VERIFIER, verifier); } catch { throw new Error(L('Este navegador no deja guardar datos.', 'This browser does not allow storing data.')); }
  const u = new URL('https://openrouter.ai/auth');
  u.searchParams.set('callback_url', here());
  u.searchParams.set('code_challenge', challenge);
  u.searchParams.set('code_challenge_method', 'S256');
  location.assign(u.href);
}

export async function finishOpenRouter() {
  const params = new URLSearchParams(location.search), code = params.get('code');
  let verifier = null;
  try { verifier = sessionStorage.getItem(VERIFIER); } catch {}
  if (!code || !verifier) return false;
  // the code leaves the address bar at once (it is single-use, but it should not sit in the history either)
  params.delete('code'); history.replaceState(null, '', `${location.pathname}${params.size ? `?${params}` : ''}${location.hash}`);
  try { sessionStorage.removeItem(VERIFIER); } catch {}
  const r = await fetch('https://openrouter.ai/api/v1/auth/keys', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' }),
  });
  if (!r.ok) throw new Error(`OpenRouter ${r.status}`);
  const { key } = await r.json();
  if (!key) throw new Error('OpenRouter: no key');
  setKey('openrouter', key);
  return true;
}
