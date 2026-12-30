import assert from "node:assert/strict";
import { test } from "node:test";
import {
  listSavedTakes,
  persistTake,
  removeTake,
} from "../src/lib/storage.ts";

function installMemoryIndexedDb() {
  const records = new Map();
  let storeCreated = false;
  const database = {
    objectStoreNames: {
      contains: () => storeCreated,
    },
    createObjectStore: () => {
      storeCreated = true;
    },
    transaction: () => {
      const transaction = {
        oncomplete: null,
        onerror: null,
        error: null,
        objectStore: () => ({
          getAll() {
            const request = { onsuccess: null, onerror: null, result: undefined };
            queueMicrotask(() => {
              request.result = [...records.values()];
              request.onsuccess?.();
            });
            return request;
          },
          put(value) {
            records.set(value.id, value);
            queueMicrotask(() => transaction.oncomplete?.());
          },
          delete(id) {
            records.delete(id);
            queueMicrotask(() => transaction.oncomplete?.());
          },
        }),
      };
      return transaction;
    },
  };
  const indexedDb = {
    open() {
      const request = {
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        result: undefined,
      };
      queueMicrotask(() => {
        request.result = database;
        if (!storeCreated) request.onupgradeneeded?.();
        request.onsuccess?.();
      });
      return request;
    },
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
  Object.defineProperty(globalThis, "indexedDB", {
    configurable: true,
    value: indexedDb,
  });
  return () => {
    if (previous) Object.defineProperty(globalThis, "indexedDB", previous);
    else delete globalThis.indexedDB;
  };
}

test("saved takes persist in newest-first order, cap at 20, and can be removed", async () => {
  const restoreIndexedDb = installMemoryIndexedDb();
  try {
    for (let i = 0; i < 21; i += 1) {
      await persistTake({
        id: `take-${i}`,
        createdAt: i,
        title: `Take ${i}`,
        text: "sample",
        voice: "Charon",
        model: "gemini-3.8-flash-lite-tts",
        language: "bn-BD",
        styleLabel: "Tech Host",
        styleDirection: "Warm",
        durationSec: 1,
        byteLength: 5,
        audioBase64: "YXVkaW8=",
        mimeType: "audio/wav",
      });
    }

    const saved = await listSavedTakes();
    assert.equal(saved.length, 20);
    assert.equal(saved[0].id, "take-20");
    assert.equal(saved.at(-1).id, "take-1");

    await removeTake("take-10");
    const remaining = await listSavedTakes();
    assert.equal(remaining.length, 19);
    assert.equal(remaining.some((take) => take.id === "take-10"), false);
  } finally {
    restoreIndexedDb();
  }
});
