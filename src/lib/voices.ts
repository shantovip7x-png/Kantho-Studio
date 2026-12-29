export type VoiceId = "Charon" | "Fenrir" | "Puck" | "Zephyr" | "Kore";
export type TtsModelId = "gemini-3.8-flash-lite-tts" | "gemini-3.8-flash-tts";
export type LanguageId = "bn-BD" | "bn-IN";

export interface VoiceOption {
  id: VoiceId;
  name: string;
  gender: "Male" | "Female";
  timbre: string;
  bestFor: string;
  recommended?: boolean;
}

export interface StylePreset {
  id: string;
  label: string;
  direction: string;
}

export const RAW_USER_SCRIPT = `মুভি দেখতে ভালোবাসো? কিন্তু সব সময় সাবস্ক্রিপশন নেওয়া সম্ভব হয় না?তাহলে জেনে রাখো, কিছু বৈধ স্ট্রিমিং প্ল্যাটফর্মে ফ্রি মুভি দেখার সুযোগ রয়েছে।তবে কোনো ওয়েবসাইটে ঢোকার আগে তার অফিসিয়াল পরিচয় যাচাই করবে।অচেনা Download বাটনে ক্লিক করবে না এবং কোনো সন্দেহজনক APK ইনস্টল করবে না।এমন আরও টেকhsv টিপস পেতে TechXplain সাবস্ক্রাইব করো।আর পরের ভিডিওতে দেখাবো, কীভাবে বুঝবে কোনো Movie Website আসল নাকি ভুয়া! তাই পরের ভিডিওটি মিস করো না।`;

export const DEFAULT_CLEAN_SCRIPT = `মুভি দেখতে ভালোবাসো? কিন্তু সব সময় সাবস্ক্রিপশন নেওয়া সম্ভব হয় না?

তাহলে জেনে রাখো, কিছু বৈধ স্ট্রিমিং প্ল্যাটফর্মে ফ্রি মুভি দেখার সুযোগ রয়েছে। তবে কোনো ওয়েবসাইটে ঢোকার আগে তার অফিসিয়াল পরিচয় যাচাই করবে।

অচেনা Download বাটনে ক্লিক করবে না এবং কোনো সন্দেহজনক APK ইনস্টল করবে না।

এমন আরও টেক টিপস পেতে TechXplain সাবস্ক্রাইব করো।

আর পরের ভিডিওতে দেখাবো, কীভাবে বুঝবে কোনো Movie Website আসল নাকি ভুয়া! তাই পরের ভিডিওটি মিস করো না।`;

export const VOICE_OPTIONS: VoiceOption[] = [
  {
    id: "Charon",
    name: "Charon",
    gender: "Male",
    timbre: "Deep & authoritative",
    bestFor: "Tech explainers, news & narration",
    recommended: true,
  },
  {
    id: "Fenrir",
    name: "Fenrir",
    gender: "Male",
    timbre: "Warm & resonant",
    bestFor: "Documentaries & storytelling",
  },
  {
    id: "Puck",
    name: "Puck",
    gender: "Male",
    timbre: "Bright & energetic",
    bestFor: "YouTube Shorts & creator hooks",
  },
  {
    id: "Zephyr",
    name: "Zephyr",
    gender: "Female",
    timbre: "Calm & crisp",
    bestFor: "Guides & educational clips",
  },
  {
    id: "Kore",
    name: "Kore",
    gender: "Female",
    timbre: "Clear & broadcast-ready",
    bestFor: "Announcements & promos",
  },
];

export const STYLE_PRESETS: StylePreset[] = [
  {
    id: "tech-host",
    label: "Tech Host",
    direction:
      "Speak as a confident, professional Bangladeshi male tech YouTuber. Use clear standard Bangla diction, natural conversational pauses at punctuation, slight curiosity on the opening questions, warm emphasis on TechXplain, and crisp pronunciation for English terms like Download, APK, and Movie Website.",
  },
  {
    id: "news-anchor",
    label: "News Anchor",
    direction:
      "Speak as a formal, authoritative male Bangla broadcast news presenter. Maintain steady rhythm, crisp articulation, measured authority, and clean separation between sentences.",
  },
  {
    id: "documentary",
    label: "Documentary",
    direction:
      "Speak as a deep, composed male documentary narrator in Bangla. Use unhurried pacing, thoughtful pauses after key warnings, and grounded vocal gravitas.",
  },
  {
    id: "shorts-hook",
    label: "Shorts Hook",
    direction:
      "Speak as an engaging, upbeat male creator recording a fast-paced YouTube Short in Bangla. Keep the opening hook punchy, energy crisp, and the closing teaser inviting without sounding rushed.",
  },
];

export const SCRIPT_GUIDE_TIPS = [
  {
    number: "01",
    title: "Use Bangla punctuation for natural pauses",
    body: "Keep proper spaces after dari (।), commas, and question marks. Paragraph breaks create slightly longer breathing pauses between hook, warning, and call-to-action.",
  },
  {
    number: "02",
    title: "Spell mixed English words cleanly",
    body: "Words like Download, APK, Movie Website, and TechXplain read best when written cleanly in English with surrounding spaces rather than glued to Bangla letters.",
  },
  {
    number: "03",
    title: "Match voice timbre to your format",
    body: "Charon delivers a grounded authoritative tone ideal for TechXplain tutorials, Fenrir adds documentary warmth, and Puck lifts pace for vertical Reels and Shorts.",
  },
];

export function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).length;
}

export function estimateDurationSeconds(text: string): number {
  const words = countWords(text);
  // Natural professional Bangla narration averages ~2.25 words per second
  return Math.max(0, Math.round(words / 2.25));
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00.0";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function base64ToBlobUrl(base64: string, mimeType = "audio/wav"): string {
  const bytes = base64ToUint8Array(base64);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mimeType });
  return URL.createObjectURL(blob);
}
