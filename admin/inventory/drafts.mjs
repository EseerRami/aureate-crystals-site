let database;
function openDatabase() {
  if (!database) database = new Promise((resolve, reject) => {
    const request = indexedDB.open('aureate-inventory-editor', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('owners');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return database;
}

export async function readDraft(owner) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction('owners').objectStore('owners').get(owner);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function writeDraft(owner, draft) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('owners', 'readwrite');
    tx.objectStore('owners').put(draft, owner);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || Error('Could not save local draft.'));
  });
}
