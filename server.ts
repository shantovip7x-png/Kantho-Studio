import dotenv from "dotenv";
import express, { type Request, type Response } from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

dotenv.config({ path: ".env.local" });
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

// Shared client for text utilities (gemini-helium)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Dedicated v1beta client for Gemini 3.8 TTS models
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const ALLOWED_VOICES = new Set(["Charon", "Fenrir", "Puck", "Zephyr", "Kore"]);
const ALLOWED_MODELS = new Set(["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"]);
const ALLOWED_LANGUAGES = new Set(["bn-BD", "bn-IN", "en-US"]);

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

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err as { status?: number; code?: number; message?: string } | undefined;
  const status = Number(raw?.status || raw?.code || 500);
  const rawMsg = raw?.message || "Voice generation request failed.";

  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 500,
      message: "Gemini API key is not configured. Please check your key in Settings > Secrets.",
    };
  }

  if (status === 403 || rawMsg.includes("PERMISSION_DENIED") || rawMsg.includes("API_KEY_INVALID")) {
    return {
      status: 403,
      message: "API key permission error. Please verify your Gemini API key in Settings > Secrets.",
    };
  }

  if (status === 429 || rawMsg.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message: "Rate limit or quota reached. Please wait a moment and try again, or check your billing quota in Settings > Secrets.",
    };
  }

  if (status === 404 || rawMsg.includes("NOT_FOUND")) {
    return {
      status: 404,
      message: "Requested voice model was not found on the current endpoint.",
    };
  }

  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: rawMsg.length > 260 ? `${rawMsg.slice(0, 260)}...` : rawMsg,
  };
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

const app = express();
app.use(express.json({ limit: "2mb" }));

app.post("/api/tts/generate", async (req: Request, res: Response) => {
  try {
    const body = req.body ?? {};
    const text = typeof body.text === "string" ? body.text.trim() : "";
    const voice = typeof body.voice === "string" && ALLOWED_VOICES.has(body.voice) ? body.voice : "Charon";
    const model = typeof body.model === "string" && ALLOWED_MODELS.has(body.model) ? body.model : "gemini-3.8-flash-lite-tts";
    const language = typeof body.language === "string" && ALLOWED_LANGUAGES.has(body.language) ? body.language : "bn-BD";
    const style =
      typeof body.style === "string" && body.style.trim().length > 0
        ? body.style.trim().slice(0, 400)
        : "Professional, articulate, warm male Bangladeshi tech narrator with clear diction and natural pacing.";

    if (!text) {
      res.status(400).json({ error: "Please enter a Bangla script before generating audio." });
      return;
    }

    if (text.length > 4000) {
      res.status(400).json({ error: "Script is too long. Please keep it under 4,000 characters per take." });
      return;
    }

    const interaction = await withRetry(() =>
      audioAi.interactions.create({
        model,
        input: [
          {
            type: "text",
            text,
            annotations: [
              {
                type: "speech_metadata",
                style,
              },
            ],
          },
        ],
        response_format: { type: "audio" },
        generation_config: {
          speech_config: [
            {
              language,
              voice,
            },
          ],
        },
        store: false,
      })
    );

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({
        error: "The voice model returned no audio data. Try adjusting the script or direction note.",
      });
      return;
    }

    const wavBuffer = Buffer.from(audio.data, "base64");
    const durationSec = getWavDurationSeconds(wavBuffer);

    res.json({
      audioBase64: audio.data,
      mimeType: audio.mime_type || "audio/wav",
      byteLength: wavBuffer.length,
      sampleRate: 24000,
      durationSec,
      voice,
      model,
      language,
    });
  } catch (err) {
    console.error("TTS generation error:", err);
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

app.post("/api/script/polish", async (req: Request, res: Response) => {
  try {
    const body = req.body ?? {};
    const text = typeof body.text === "string" ? body.text.trim() : "";

    if (!text) {
      res.status(400).json({ error: "Please enter a script to polish." });
      return;
    }

    if (text.length > 4000) {
      res.status(400).json({ error: "Script is too long to polish at once (max 4,000 characters)." });
      return;
    }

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

    const polished = interaction.output_text?.trim();
    if (!polished) {
      res.status(502).json({ error: "Script editor returned an empty response." });
      return;
    }

    res.json({ polishedText: polished });
  } catch (err) {
    console.error("Script polish error:", err);
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

async function startServer() {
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

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
