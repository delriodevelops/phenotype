// Image edits on the visitor's own provider, called straight from this page (all three answer CORS preflights from
// any origin; checked 2026-12). The visitor pays their provider; PHENOTYPE never sees the key, the photo or the result.
//   editImage({ provider, key }, blob, prompt) → Blob (the image the model made)
// Model ids checked against the providers' own docs and model lists on 2026-12-14. Change them here, nowhere else.
//   OpenAI      POST https://api.openai.com/v1/images/edits (multipart)      developers.openai.com/api/reference/resources/images
//   Gemini      POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent      aistudio.google.com/docs/models
//   OpenRouter  POST https://openrouter.ai/api/v1/images (input_references)  openrouter.ai/docs/features/multimodal/image-generation
export const MODELS = {
  openai: 'gpt-image-2',                          // the stable alias (gpt-image-1 was shut down on 2026-10-23)
  gemini: 'gemini-3.1-flash-image',               // "Nano Banana 2", listed as stable
  openrouter: 'google/gemini-3.1-flash-image',    // in GET /api/v1/images/models, takes up to 14 input images
};

const b64 = async (blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromB64 = (data, type = 'image/png') => { const bin = atob(data), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type }); };

// the provider's own error message, cut short: it is shown to the visitor as it came (refusals included)
async function fail(r, who) {
  let msg = '';
  try { const j = await r.json(); msg = j?.error?.message || j?.error?.status || j?.message || ''; } catch {}
  const e = new Error(`${who} ${r.status}${msg ? `: ${String(msg).slice(0, 240)}` : ''}`);
  e.status = r.status; e.refused = r.status === 400 && /safety|policy|moderation|refus|blocked/i.test(msg);
  throw e;
}

async function openai(key, blob, prompt, signal) {
  const fd = new FormData();
  fd.append('model', MODELS.openai);
  fd.append('prompt', prompt);
  fd.append('image[]', blob, 'photo.jpg');
  fd.append('size', '1024x1536');
  fd.append('quality', 'medium');
  fd.append('output_format', 'jpeg');
  const r = await fetch('https://api.openai.com/v1/images/edits', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: fd, signal });
  if (!r.ok) await fail(r, 'OpenAI');
  const j = await r.json(), d = j?.data?.[0]?.b64_json;
  if (!d) throw Object.assign(new Error('OpenAI: no image'), { refused: true });
  return fromB64(d, 'image/jpeg');
}

async function gemini(key, blob, prompt, signal) {
  const body = {
    contents: [{ parts: [{ text: prompt }, { inlineData: { mimeType: blob.type || 'image/jpeg', data: await b64(blob) } }] }],
    generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: '3:4' } },
  };
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELS.gemini}:generateContent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body), signal,
  });
  if (!r.ok) await fail(r, 'Gemini');
  const j = await r.json();
  const part = j?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData || p.inline_data);
  const img = part?.inlineData || part?.inline_data;
  if (!img?.data) throw Object.assign(new Error(`Gemini: no image${j?.candidates?.[0]?.finishReason ? ` (${j.candidates[0].finishReason})` : ''}`), { refused: true });
  return fromB64(img.data, img.mimeType || img.mime_type || 'image/png');
}

async function openrouter(key, blob, prompt, signal) {
  const r = await fetch('https://openrouter.ai/api/v1/images', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'X-Title': 'PHENOTYPE' },
    body: JSON.stringify({
      model: MODELS.openrouter, prompt, response_format: 'b64_json', aspect_ratio: '3:4',
      input_references: [{ type: 'image_url', image_url: { url: `data:${blob.type || 'image/jpeg'};base64,${await b64(blob)}` } }],
    }),
    signal,
  });
  if (!r.ok) await fail(r, 'OpenRouter');
  const j = await r.json(), d = j?.data?.[0];
  if (d?.b64_json) return fromB64(d.b64_json, d.media_type || j.media_type || 'image/png');
  // (a url answer is not fetched: it would be a host outside connect-src; b64_json is asked for above)
  throw Object.assign(new Error('OpenRouter: no image'), { refused: true });
}

const CALL = { openai, gemini, openrouter };
export function editImage({ provider, key }, blob, prompt, { signal } = {}) {
  if (!CALL[provider]) throw new Error(`provider ${provider}`);
  return CALL[provider](key, blob, prompt, signal);
}
