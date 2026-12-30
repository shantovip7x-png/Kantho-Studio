import dotenv from "dotenv";
import express from "express";
import type { VoiceGenerationRequest } from "./src/server/api";
import { createApiApp } from "./src/server/api";
import path from "path";
import fs from "fs";
import { fileURLToPath, pathToFileURL } from "url";
import { GoogleGenAI } from "@google/genai";

dotenv.config({ path: ".env.local" });
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function validateGeminiConfig(env: NodeJS.ProcessEnv = process.env) {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is required.");
  }
  return apiKey;
}

export function resolvePort(env: NodeJS.ProcessEnv = process.env) {
  const rawPort = env.PORT?.trim() || "3000";
  const port = Number(rawPort);
  if (!/^\d+$/.test(rawPort) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }
  return port;
}

function getWavDurationSeconds(buffer: Buffer): number | null {
  try {
    if (buffer.length < 44) return null;
    if (buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WAVE") {
      return null;
    }
    const byteRate = buffer.readUInt32LE(28);
    if (!byteRate) return null;

    // Walk subchunks to find the 'data' chunk accurately
    let offset = 12;
    while (offset + 8 <= buffer.length) {
      const chunkId = buffer.toString("ascii", offset, offset + 4);
      const chunkSize = buffer.readUInt32LE(offset + 4);
      if (chunkId === "data") {
        return Number((chunkSize / byteRate).toFixed(2));
      }
      offset += 8 + chunkSize;
    }
    return Number(((buffer.length - 44) / byteRate).toFixed(2));
  } catch {
    return null;
  }
}

async function withRetry<T>(fn: () => Promise<T>, attempts = 2): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const status = Number((err as { status?: number })?.status || 0);
      const isRetryable = status >= 500 || status === 0;
      if (!isRetryable || i === attempts - 1) break;
      await new Promise((resolve) => setTimeout(resolve, 600 * (i + 1)));
    }
  }
  throw lastError;
}

export async function startServer() {
  const apiKey = validateGeminiConfig();
  const PORT = resolvePort();
  const isProduction = process.env.NODE_ENV === "production";

  // Shared client for text utilities (gemini-helium)
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });

  // Dedicated v1beta client for Gemini 3.8 TTS models
  const audioAi = new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });

  const app = createApiApp({
    hasApiKey: Boolean(process.env.GEMINI_API_KEY),
    generateVoiceover: async ({ text, voice, model, language, style }: VoiceGenerationRequest) => {
      const interaction = await withRetry(() =>
        audioAi.interactions.create({
          model,
          input: [
            {
              type: "text",
              text,
              annotations: [{ type: "speech_metadata", style }],
            },
          ],
          response_format: { type: "audio" },
          generation_config: {
            speech_config: [{ language, voice }],
          },
          store: false,
        })
      );
      const audio = interaction.output_audio;
      if (!audio?.data) return { durationSec: null };
      const wavBuffer = Buffer.from(audio.data, "base64");
      return {
        audioBase64: audio.data,
        mimeType: audio.mime_type || "audio/wav",
        byteLength: wavBuffer.length,
        sampleRate: 24000,
        durationSec: getWavDurationSeconds(wavBuffer),
      };
    },
    polishScript: async (text) => {
      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        system_instruction:
          "You are a Bangla voiceover script editor for YouTube tech channels. Fix accidental keystroke typos (like stray English letters glued inside Bangla words), normalize spacing after Bangla dari (।), commas, and question marks, and format short readable lines for smooth spoken pacing. Keep the original meaning, natural spoken tone, and intentional English brand/tech terms (such as TechXplain, Download, APK, Movie Website) completely intact. Return ONLY the polished script text with no commentary, quotes, or markdown.",
        input: text,
        generation_config: {
          thinking_level: "minimal",
        },
        store: false,
      });
      return interaction.output_text?.trim() ?? "";
    },
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== "true",
        watch: process.env.DISABLE_HMR === "true" ? null : {},
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Kantho Studio server running on http://0.0.0.0:${PORT}`);
  });
}

const isMain = process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  startServer().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}
