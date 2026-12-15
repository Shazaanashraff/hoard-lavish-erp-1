/* Offline copy of the last successful read, in IndexedDB (not localStorage).
   It is wiped on sign-out so a shared phone never keeps the shop's sales. */

const DB = 'hoard-lavish-companion';
const STORE = 'snapshot';

const open = () =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

async function run(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const out = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(out && out.result);
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveSnapshot(raw) {
  try {
    await run('readwrite', (s) => s.put({ savedAt: Date.now(), raw }, 'latest'));
  } catch {
    /* storage unavailable: the app still works online */
  }
}
export async function loadSnapshot() {
  try {
    return (await run('readonly', (s) => s.get('latest'))) || null;
  } catch {
    return null;
  }
}
export async function clearSnapshot() {
  try {
    await run('readwrite', (s) => s.clear());
  } catch {
    /* ignore */
  }
}
