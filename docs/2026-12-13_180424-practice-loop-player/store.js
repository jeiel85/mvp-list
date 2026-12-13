import { normalizeTrack } from "./logic.js";

const SHELF_KEY = "loop-practice.shelf.v1";
const DB_NAME = "loop-practice-db";
const DB_VERSION = 1;
const AUDIO_STORE = "audio";

let dbPromise = null;

function openDb() {
  if (!globalThis.indexedDB) {
    return Promise.reject(new Error("이 브라우저에서는 저장소를 사용할 수 없습니다."));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(AUDIO_STORE)) {
        database.createObjectStore(AUDIO_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("저장소를 열지 못했습니다."));
    request.onblocked = () => reject(new Error("다른 탭이 저장소를 사용 중입니다. 그 탭을 닫아 주세요."));
  });
}

function getDb() {
  if (!dbPromise) {
    dbPromise = openDb().catch((error) => {
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

function runTransaction(mode, action) {
  return getDb().then((database) => new Promise((resolve, reject) => {
    const transaction = database.transaction(AUDIO_STORE, mode);
    let result;
    const store = transaction.objectStore(AUDIO_STORE);
    try {
      result = action(store);
    } catch (error) {
      reject(error);
      return;
    }
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error || new Error("저장소 작업에 실패했습니다."));
    transaction.onabort = () => reject(transaction.error || new Error("저장소 작업이 취소되었습니다."));
  }));
}

export function loadShelf() {
  try {
    const raw = localStorage.getItem(SHELF_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeTrack).filter(Boolean);
  } catch {
    return [];
  }
}

export function saveShelf(tracks) {
  try {
    localStorage.setItem(SHELF_KEY, JSON.stringify(tracks));
    return true;
  } catch {
    return false;
  }
}

export function putAudio(id, blob) {
  return runTransaction("readwrite", (store) => store.put(blob, id));
}

export function getAudio(id) {
  return runTransaction("readonly", (store) => new Promise((resolve, reject) => {
    const request = store.get(id);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  }));
}

export function removeAudio(id) {
  return runTransaction("readwrite", (store) => store.delete(id));
}
