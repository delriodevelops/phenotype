// "IA opcional · con tu propia cuenta": where the visitor connects their own provider, sees which one is connected
// and forgets it. Nothing here changes the measure: without a key the page is what it always was.
//   mountAiSettings(el)   el: the [data-ai-settings] slot of the capture form (tools/index*.template.html)
import { L } from '../i18n.js';
import { PROVIDERS, getKey, setKey, forgetKey, keyHint, looksLikeKey, startOpenRouter, finishOpenRouter } from './keys.js';
import { countResults, clearResults } from './store.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function mountAiSettings(el) {
  if (!el) return;
  let msg = '';
  const say = (t) => { msg = t; const s = el.querySelector('[data-ai-msg]'); if (s) s.textContent = t; };

  async function render(open = false) {
    const k = getKey();
    let saved = 0;
    try { saved = await countResults(); } catch {}
    const wasOpen = open || el.querySelector('details')?.open;
    el.innerHTML = `
      <details class="more ai-set"${wasOpen ? ' open' : ''}>
        <summary>${k ? L(`IA conectada · ${esc(keyHint(k))}`, `AI connected · ${esc(keyHint(k))}`) : L('IA opcional · con tu propia cuenta', 'Optional AI · with your own account')}</summary>
        <div class="ai-set__body">
          <p class="ai-set__lead">${L('Sin esto, PHENOTYPE funciona igual. Con <b>tu propia</b> cuenta de un proveedor de IA puedes pedir, además, una foto de estudio reconstruida por IA de tu cara y tu cara en los siete tiers, medidas aparte. Lo pagas tú a tu proveedor; la clave y la foto van de este navegador directamente a él. PHENOTYPE no tiene servidor y no guarda nada.', 'Without this, PHENOTYPE works the same. With <b>your own</b> account at an AI provider you can also ask for a studio photo of your face reconstructed by AI, and your face through the seven tiers, measured apart. You pay your provider; the key and the photo go from this browser straight to it. PHENOTYPE has no server and keeps nothing.')}</p>
          ${k ? `
          <p class="ai-set__on"><span class="label">${L('Conectada', 'Connected')}</span> <b>${esc(keyHint(k))}</b> · ${L('la clave está guardada solo en este navegador', 'the key is stored in this browser only')}</p>
          <div class="ai-set__row">
            <button type="button" class="btn btn--sm" data-ai-forget>${L('Olvidar la clave', 'Forget the key')}</button>
            ${saved ? `<button type="button" class="btn btn--sm btn--quiet" data-ai-clear>${L(`Borrar ${saved} imagen${saved === 1 ? '' : 'es'} guardada${saved === 1 ? '' : 's'}`, `Delete ${saved} saved image${saved === 1 ? '' : 's'}`)}</button>` : ''}
          </div>` : `
          <div class="ai-set__row">
            <button type="button" class="btn btn--sm btn--go" data-ai-openrouter>${L('Conectar OpenRouter', 'Connect OpenRouter')}</button>
            <span class="ai-set__fine">${L('Entras en openrouter.ai y vuelves aquí con una clave tuya. Sin copiar nada.', 'You sign in at openrouter.ai and come back here with a key of your own. Nothing to copy.')}</span>
          </div>
          <div class="ai-set__paste">
            <label class="field"><span>${L('O pega una clave', 'Or paste a key')}</span>
              <select data-ai-provider>
                <option value="openai">OpenAI</option>
                <option value="gemini">Google Gemini (AI Studio)</option>
                <option value="openrouter">OpenRouter</option>
              </select></label>
            <label class="field"><span>${L('Clave de API', 'API key')}</span><input type="password" data-ai-key autocomplete="off" spellcheck="false" placeholder="sk-… / AIza…"></label>
            <button type="button" class="btn btn--sm" data-ai-save>${L('Guardar en este navegador', 'Save in this browser')}</button>
          </div>
          ${saved ? `<div class="ai-set__row"><button type="button" class="btn btn--sm btn--quiet" data-ai-clear>${L(`Borrar ${saved} imagen${saved === 1 ? '' : 'es'} guardada${saved === 1 ? '' : 's'}`, `Delete ${saved} saved image${saved === 1 ? '' : 's'}`)}</button></div>` : ''}
          <p class="ai-set__fine">${L('Crea la clave en', 'Create the key at')} <a href="${PROVIDERS.openai.console}" rel="noopener" target="_blank">OpenAI</a> · <a href="${PROVIDERS.gemini.console}" rel="noopener" target="_blank">Google AI Studio</a>. ${L('Mejor una clave con límite de gasto. Se guarda en este navegador (localStorage) hasta que la olvides.', 'Best a key with a spending limit. It is kept in this browser (localStorage) until you forget it.')}</p>`}
          <p class="ai-set__msg" data-ai-msg aria-live="polite">${esc(msg)}</p>
        </div>
      </details>`;
  }

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    try {
      if (b.matches('[data-ai-openrouter]')) { b.disabled = true; say(L('Abriendo openrouter.ai…', 'Opening openrouter.ai…')); await startOpenRouter(); }
      else if (b.matches('[data-ai-save]')) {
        const provider = el.querySelector('[data-ai-provider]').value, key = el.querySelector('[data-ai-key]').value.trim();
        if (!looksLikeKey(provider, key)) { say(L(`Eso no parece una clave de ${PROVIDERS[provider].name}.`, `That does not look like a ${PROVIDERS[provider].name} key.`)); return; }
        setKey(provider, key); msg = L('Clave guardada en este navegador.', 'Key saved in this browser.'); await render(true);
      } else if (b.matches('[data-ai-forget]')) { forgetKey(); msg = L('Clave olvidada: ya no está en este navegador.', 'Key forgotten: it is no longer in this browser.'); await render(true); }
      else if (b.matches('[data-ai-clear]')) { await clearResults(); msg = L('Imágenes borradas de este navegador.', 'Images deleted from this browser.'); await render(true); }
    } catch (err) { console.warn('ai settings', err); b.disabled = false; say(String(err.message || err)); }
  });
  // the slot sits inside the measuring form: Enter in the key field saves the key, it does not start a measure
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-ai-key]')) { e.preventDefault(); el.querySelector('[data-ai-save]')?.click(); } });
  addEventListener('phenotype:ai-key', () => render());
  addEventListener('phenotype:ai-saved', () => render());

  render();
  // back from openrouter.ai with ?code=…: trade it for the visitor's key
  finishOpenRouter().then((got) => { if (got) { msg = L('OpenRouter conectado.', 'OpenRouter connected.'); render(true); } })
    .catch((err) => { console.warn('openrouter', err); msg = L('No se pudo conectar OpenRouter. Vuelve a intentarlo.', 'OpenRouter could not be connected. Try again.'); render(true); });
}
