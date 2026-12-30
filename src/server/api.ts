import express, { type Request, type Response } from "express";

const ALLOWED_VOICES = new Set(["Charon", "Fenrir", "Puck", "Zephyr", "Kore"]);
const ALLOWED_MODELS = new Set(["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"]);
const ALLOWED_LANGUAGES = new Set(["bn-BD", "bn-IN", "en-US"]);

export interface VoiceGenerationRequest {
  text: string;
  voice: string;
  model: string;
  language: string;
  style: string;
}

export interface VoiceGenerationResult {
  audioBase64?: string;
  mimeType?: string;
  byteLength?: number;
  sampleRate?: number;
  durationSec: number | null;
}

interface ApiDependencies {
  generateVoiceover: (input: VoiceGenerationRequest) => Promise<VoiceGenerationResult>;
  polishScript: (text: string) => Promise<string>;
  hasApiKey: boolean;
  onError?: (message: string, err: unknown) => void;
}

function getBody(req: Request): Record<string, unknown> {
  return req.body !== null && typeof req.body === "object" ? req.body : {};
}

function formatApiError(err: unknown, hasApiKey: boolean): { status: number; message: string } {
  const raw = err as { status?: number; code?: number; message?: string } | undefined;
  const status = Number(raw?.status || raw?.code || 500);
  const rawMsg = raw?.message || "Voice generation request failed.";

  if (!hasApiKey) {
    return {
      status: 503,
      message: "Gemini API key is not configured on the server.",
    };
  }

  if (status === 403 || rawMsg.includes("PERMISSION_DENIED") || rawMsg.includes("API_KEY_INVALID")) {
    return {
      status: 403,
      message: "Gemini API key is invalid or lacks permission.",
    };
  }

  if (status === 401 || rawMsg.includes("UNAUTHENTICATED")) {
    return {
      status: 401,
      message: "Gemini API authentication failed. Verify the server API key.",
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
    status: status >= 500 && status < 600 ? 502 : 500,
    message: "Gemini upstream request failed. Please try again.",
  };
}

export function createApiApp(dependencies: ApiDependencies) {
  const app = express();
  app.use(express.json({ limit: "2mb" }));
  app.use((err: unknown, _req: Request, res: Response, next: (error?: unknown) => void) => {
    if (err && typeof err === "object" && "type" in err && err.type === "entity.parse.failed") {
      res.status(400).json({ error: "Request body must be valid JSON." });
      return;
    }
    if (err && typeof err === "object" && "type" in err && err.type === "entity.too.large") {
      res.status(413).json({ error: "Request body is too large." });
      return;
    }
    next(err);
  });

  app.post("/api/tts/generate", async (req: Request, res: Response) => {
    try {
      const body = getBody(req);
      const text = typeof body.text === "string" ? body.text.trim() : "";
      const voice = typeof body.voice === "string" ? body.voice : "Charon";
      const model =
        typeof body.model === "string" ? body.model : "gemini-3.8-flash-lite-tts";
      const language = typeof body.language === "string" ? body.language : "bn-BD";

      if (
        body.voice !== undefined &&
        (typeof body.voice !== "string" || !ALLOWED_VOICES.has(body.voice))
      ) {
        res.status(400).json({ error: "Invalid voice selection." });
        return;
      }
      if (
        body.model !== undefined &&
        (typeof body.model !== "string" || !ALLOWED_MODELS.has(body.model))
      ) {
        res.status(400).json({ error: "Invalid TTS model." });
        return;
      }
      if (
        body.language !== undefined &&
        (typeof body.language !== "string" || !ALLOWED_LANGUAGES.has(body.language))
      ) {
        res.status(400).json({ error: "Invalid language selection." });
        return;
      }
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

      const result = await dependencies.generateVoiceover({ text, voice, model, language, style });
      if (!result.audioBase64) {
        res.status(502).json({
          error: "The voice model returned no audio data. Try adjusting the script or direction note.",
        });
        return;
      }

      res.json({
        audioBase64: result.audioBase64,
        mimeType: result.mimeType || "audio/wav",
        byteLength: result.byteLength,
        sampleRate: result.sampleRate || 24000,
        durationSec: result.durationSec,
        voice,
        model,
        language,
      });
    } catch (err) {
      (dependencies.onError ?? console.error)("TTS generation error:", err);
      const { status, message } = formatApiError(err, dependencies.hasApiKey);
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/script/polish", async (req: Request, res: Response) => {
    try {
      const body = getBody(req);
      const text = typeof body.text === "string" ? body.text.trim() : "";

      if (!text) {
        res.status(400).json({ error: "Please enter a script to polish." });
        return;
      }

      if (text.length > 4000) {
        res.status(400).json({ error: "Script is too long to polish at once (max 4,000 characters)." });
        return;
      }

      const polishedText = (await dependencies.polishScript(text)).trim();
      if (!polishedText) {
        res.status(502).json({ error: "Script editor returned an empty response." });
        return;
      }

      res.json({ polishedText });
    } catch (err) {
      (dependencies.onError ?? console.error)("Script polish error:", err);
      const { status, message } = formatApiError(err, dependencies.hasApiKey);
      res.status(status).json({ error: message });
    }
  });

  return app;
}
