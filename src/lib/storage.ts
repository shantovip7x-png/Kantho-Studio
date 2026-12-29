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
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function listSavedTakes(): Promise<SavedTake[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as SavedTake[]) || [];
        items.sort((a, b) => b.createdAt - a.createdAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function persistTake(take: SavedTake): Promise<void> {
  try {
    const db = await openDb();
    const existing = await listSavedTakes();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.put(take);
      // Trim oldest entries beyond cap to keep browser storage tidy
      const toDelete = existing.slice(MAX_SAVED_TAKES - 1);
      for (const old of toDelete) {
        if (old.id !== take.id) {
          store.delete(old.id);
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal if IndexedDB is unavailable in private mode
  }
}

export async function removeTake(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal
  }
}
