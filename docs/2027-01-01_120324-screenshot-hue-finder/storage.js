const DB_NAME = "shot-hue-shelf";
const STORE = "shots";
let dbPromise = null;

function openDb() {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("indexeddb-unavailable"));
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      let request;
      try {
        request = indexedDB.open(DB_NAME, 1);
      } catch (err) {
        reject(err);
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: "id" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("open-failed"));
      request.onblocked = () => reject(new Error("open-blocked"));
    }).catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

function finishTransaction(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error || new Error("tx-error"));
    tx.onabort = () => reject(tx.error || new Error("tx-abort"));
  });
}

export async function loadAll() {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const request = tx.objectStore(STORE).getAll();
      request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result : []);
      request.onerror = () => reject(request.error || new Error("getall-failed"));
      tx.onabort = () => reject(tx.error || new Error("getall-aborted"));
    });
  } catch {
    return null;
  }
}

export async function saveMany(records) {
  if (!records || !records.length) return true;
  try {
    const db = await openDb();
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    for (const record of records) store.put(record);
    await finishTransaction(tx);
    return true;
  } catch {
    return false;
  }
}

export async function deleteRecord(id) {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    await finishTransaction(tx);
    return true;
  } catch {
    return false;
  }
}

export async function clearAll() {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).clear();
    await finishTransaction(tx);
    return true;
  } catch {
    return false;
  }
}
