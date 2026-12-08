const DB_NAME = 'aurora-card-studio';
const DB_VERSION = 1;
let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('当前浏览器不支持 IndexedDB'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('cards')) db.createObjectStore('cards', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('media')) db.createObjectStore('media', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
  return dbPromise;
}

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function createCardId() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

export async function saveCard(card, media = []) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['cards', 'media'], 'readwrite');
    tx.objectStore('cards').put(card);
    const mediaStore = tx.objectStore('media');
    for (const item of media) mediaStore.put({ key: item.key, blob: item.blob, type: item.type || item.blob.type });
    tx.oncomplete = () => resolve(card);
    tx.onerror = () => reject(tx.error || new Error('保存失败'));
    tx.onabort = () => reject(tx.error || new Error('保存被中断'));
  });
}

export async function getCard(id) {
  const db = await openDB();
  const tx = db.transaction('cards', 'readonly');
  return requestToPromise(tx.objectStore('cards').get(id));
}

export async function getMedia(key) {
  if (!key) return null;
  const db = await openDB();
  const tx = db.transaction('media', 'readonly');
  const record = await requestToPromise(tx.objectStore('media').get(key));
  return record ? record.blob : null;
}

export async function deleteCard(id, mediaKeys = []) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['cards', 'media'], 'readwrite');
    tx.objectStore('cards').delete(id);
    const mediaStore = tx.objectStore('media');
    for (const key of mediaKeys) mediaStore.delete(key);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}
