import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { createApiApp } from "../src/server/api.ts";

async function withApi(dependencies, run) {
  const server = createApiApp({
    generateVoiceover: async () => ({ audioBase64: "YXVkaW8=", durationSec: 1.25 }),
    polishScript: async (text) => text,
    hasApiKey: true,
    onError: () => {},
    ...dependencies,
  }).listen(0);

  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");

  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.close();
    await once(server, "close");
  }
}

async function postJson(origin, path, body) {
  return fetch(`${origin}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("TTS endpoint rejects blank and oversized scripts before calling Gemini", async () => {
  let generateCalls = 0;
  await withApi(
    { generateVoiceover: async () => {
      generateCalls += 1;
      return { audioBase64: "YXVkaW8=", durationSec: null };
    } },
    async (origin) => {
      const blank = await postJson(origin, "/api/tts/generate", { text: "  " });
      assert.equal(blank.status, 400);
      assert.match((await blank.json()).error, /enter a Bangla script/);

      const oversized = await postJson(origin, "/api/tts/generate", { text: "x".repeat(4001) });
      assert.equal(oversized.status, 400);
      assert.match((await oversized.json()).error, /under 4,000 characters/);
      assert.equal(generateCalls, 0);
    }
  );
});

test("TTS endpoint applies safe defaults and returns generated audio metadata", async () => {
  let request;
  await withApi(
    {
      generateVoiceover: async (input) => {
        request = input;
        return {
          audioBase64: "YXVkaW8=",
          mimeType: "audio/wav",
          byteLength: 5,
          sampleRate: 24000,
          durationSec: 1.25,
        };
      },
    },
    async (origin) => {
      const response = await postJson(origin, "/api/tts/generate", {
        text: "  বাংলা script  ",
        voice: "Fenrir",
        model: "gemini-3.8-flash-tts",
        language: "bn-IN",
        style: ` ${"s".repeat(450)} `,
      });
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), {
        audioBase64: "YXVkaW8=",
        mimeType: "audio/wav",
        byteLength: 5,
        sampleRate: 24000,
        durationSec: 1.25,
        voice: "Fenrir",
        model: "gemini-3.8-flash-tts",
        language: "bn-IN",
      });
      assert.equal(request.text, "বাংলা script");
      assert.equal(request.voice, "Fenrir");
      assert.equal(request.language, "bn-IN");
      assert.equal(request.model, "gemini-3.8-flash-tts");
      assert.equal(request.style.length, 400);
    }
  );
});

test("polish endpoint validates input and returns polished script", async () => {
  let polishedInput;
  await withApi(
    {
      polishScript: async (text) => {
        polishedInput = text;
        return text === "raw text" ? "পরিষ্কার স্ক্রিপ্ট" : "";
      },
    },
    async (origin) => {
      const blank = await postJson(origin, "/api/script/polish", { text: " " });
      assert.equal(blank.status, 400);

      const oversized = await postJson(origin, "/api/script/polish", { text: "x".repeat(4001) });
      assert.equal(oversized.status, 400);

      const response = await postJson(origin, "/api/script/polish", { text: "  raw text  " });
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { polishedText: "পরিষ্কার স্ক্রিপ্ট" });
      assert.equal(polishedInput, "raw text");

      const emptyResponse = await postJson(origin, "/api/script/polish", { text: "বাংলা" });
      assert.equal(emptyResponse.status, 502);
      assert.match((await emptyResponse.json()).error, /empty response/);
    }
  );
});

test("API maps quota errors and missing audio into stable error responses", async () => {
  await withApi(
    { generateVoiceover: async () => {
      throw Object.assign(new Error("RESOURCE_EXHAUSTED"), { status: 429 });
    } },
    async (origin) => {
      const response = await postJson(origin, "/api/tts/generate", { text: "বাংলা" });
      assert.equal(response.status, 429);
      assert.match((await response.json()).error, /quota reached/);
    }
  );

  await withApi(
    { generateVoiceover: async () => ({ durationSec: null }) },
    async (origin) => {
      const response = await postJson(origin, "/api/tts/generate", { text: "বাংলা" });
      assert.equal(response.status, 502);
      assert.match((await response.json()).error, /returned no audio data/);
    }
  );

  await withApi(
    {
      hasApiKey: false,
      polishScript: async () => {
        throw new Error("Missing key");
      },
    },
    async (origin) => {
      const response = await postJson(origin, "/api/script/polish", { text: "বাংলা" });
      assert.equal(response.status, 503);
      assert.match((await response.json()).error, /API key is not configured/);
    }
  );
});

test("API rejects invalid TTS options and malformed JSON", async () => {
  await withApi({}, async (origin) => {
    const invalidVoice = await postJson(origin, "/api/tts/generate", {
      text: "বাংলা",
      voice: "Unknown",
    });
    assert.equal(invalidVoice.status, 400);
    assert.match((await invalidVoice.json()).error, /Invalid voice/);

    const invalidModel = await postJson(origin, "/api/tts/generate", {
      text: "বাংলা",
      model: ["invalid"],
    });
    assert.equal(invalidModel.status, 400);
    assert.match((await invalidModel.json()).error, /Invalid TTS model/);

    const malformed = await fetch(`${origin}/api/tts/generate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{",
    });
    assert.equal(malformed.status, 400);
    assert.match((await malformed.json()).error, /valid JSON/);
  });
});

test("API distinguishes missing key, invalid auth, quota, and upstream failures", async () => {
  await withApi(
    {
      hasApiKey: false,
      generateVoiceover: async () => {
        throw new Error("missing key");
      },
    },
    async (origin) => {
      const response = await postJson(origin, "/api/tts/generate", { text: "বাংলা" });
      assert.equal(response.status, 503);
      assert.match((await response.json()).error, /not configured/);
    }
  );

  await withApi(
    {
      generateVoiceover: async () => {
        throw Object.assign(new Error("UNAUTHENTICATED"), { status: 401 });
      },
    },
    async (origin) => {
      const response = await postJson(origin, "/api/tts/generate", { text: "বাংলা" });
      assert.equal(response.status, 401);
      assert.match((await response.json()).error, /authentication failed/);
    }
  );

  await withApi(
    {
      generateVoiceover: async () => {
        throw Object.assign(new Error("upstream unavailable"), { status: 503 });
      },
    },
    async (origin) => {
      const response = await postJson(origin, "/api/tts/generate", { text: "বাংলা" });
      assert.equal(response.status, 502);
      assert.match((await response.json()).error, /upstream request failed/);
    }
  );
});
