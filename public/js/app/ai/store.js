// What the visitor's AI made, kept in this browser (IndexedDB: images are too big for localStorage, and nothing of it
// goes to any PHENOTYPE server, there is none). One record per reconstruction: the image and the two scores.
//   saveResult({ kind, provider, model, image: Blob, scores }) → id      listResults() → [...]      clearResults()
const DB = 'phenotype-ai', STORE = 'results';

let dbP = null;
function db() {
  dbP ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  dbP.catch(() => { dbP = null; });
  return dbP;
}
const tx = async (mode, fn) => {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode), q = fn(t.objectStore(STORE));
    t.oncomplete = () => res(q?.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  });
};

export async function saveResult(rec) {
  const id = await tx('readwrite', (s) => s.add({ ...rec, at: Date.now() }));
  dispatchEvent(new CustomEvent('phenotype:ai-saved'));
  return id;
}
export const listResults = () => tx('readonly', (s) => s.getAll());
// counting does not create the database: a visitor who never used the AI gets nothing written in their browser
export async function countResults() {
  if (indexedDB.databases) { try { if (!(await indexedDB.databases()).some((d) => d.name === DB)) return 0; } catch {} }
  return tx('readonly', (s) => s.count());
}
export const clearResults = () => tx('readwrite', (s) => s.clear());
