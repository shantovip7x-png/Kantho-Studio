import type { LanguageId, TtsModelId, VoiceId } from "./voices";

export interface SavedTake {
  id: string;
  createdAt: number;
  title: string;
  text: string;
  voice: VoiceId;
  model: TtsModelId;
  language: LanguageId;
  styleLabel: string;
  styleDirection: string;
  durationSec: number | null;
  byteLength: number;
  audioBase64: string;
  mimeType: string;
}

export interface StudioPreferences {
  voice: VoiceId;
  model: TtsModelId;
  language: LanguageId;
  stylePresetId: string;
  playbackRate: number;
}

const PREFS_KEY = "kantho_studio_prefs_v1";
const DB_NAME = "kantho_studio_db";
const STORE_NAME = "takes";
const DB_VERSION = 1;
const MAX_SAVED_TAKES = 20;

export function loadPreferences(): Partial<StudioPreferences> {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<StudioPreferences>;
  } catch {
    return {};
  }
}

export function savePreferences(prefs: StudioPreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors for prefs
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("IndexedDB unavailable."));
      request.onblocked = () => reject(new Error("IndexedDB open was blocked."));
    } catch (error) {
      reject(error);
    }
  });
}

export async function listSavedTakes(): Promise<SavedTake[]> {
  let db: IDBDatabase | undefined;
  try {
    db = await openDb();
    const currentDb = db;
    return await new Promise((resolve, reject) => {
      const tx = currentDb.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const items = (req.result as SavedTake[]) || [];
        items.sort((a, b) => b.createdAt - a.createdAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error ?? new Error("Could not read saved takes."));
      tx.onerror = () => reject(tx.error ?? new Error("Could not read saved takes."));
    });
  } catch (error) {
    throw new Error("Could not read saved takes from IndexedDB.", { cause: error });
  } finally {
    db?.close();
  }
}

export async function persistTake(take: SavedTake): Promise<void> {
  let db: IDBDatabase | undefined;
  try {
    db = await openDb();
    const currentDb = db;
    await new Promise<void>((resolve, reject) => {
      const tx = currentDb.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const getAll = store.getAll();

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not save take."));
      tx.onabort = () => reject(tx.error ?? new Error("Could not save take."));

      getAll.onerror = () => reject(getAll.error ?? new Error("Could not read saved takes."));
      getAll.onsuccess = () => {
        const items = (getAll.result as SavedTake[]) || [];
        const withTake = new Map(items.map((item) => [item.id, item]));
        withTake.set(take.id, take);

        const newest = [...withTake.values()]
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, MAX_SAVED_TAKES);

        store.put(take);
        const keptIds = new Set(newest.map((item) => item.id));
        for (const item of withTake.values()) {
          if (!keptIds.has(item.id)) {
            store.delete(item.id);
          }
        }
      };
    });
  } catch (error) {
    throw new Error("Could not save take to IndexedDB.", { cause: error });
  } finally {
    db?.close();
  }
}

export async function removeTake(id: string): Promise<void> {
  let db: IDBDatabase | undefined;
  try {
    db = await openDb();
    const currentDb = db;
    await new Promise<void>((resolve, reject) => {
      const tx = currentDb.transaction(STORE_NAME, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not delete take."));
      tx.onabort = () => reject(tx.error ?? new Error("Could not delete take."));
      const request = tx.objectStore(STORE_NAME).delete(id);
      request.onerror = () => reject(request.error ?? new Error("Could not delete take."));
    });
  } catch (error) {
    throw new Error("Could not delete take from IndexedDB.", { cause: error });
  } finally {
    db?.close();
  }
}
