import { useEffect, useState, useCallback, useMemo } from "react";
import { Loader2, Mic, Wand2, RotateCcw, Check } from "lucide-react";
import { WaveformPlayer } from "./components/WaveformPlayer";
import { SavedTakes } from "./components/SavedTakes";
import { PWAInstallButton } from "./components/PWAInstallButton";
import { OfflineIndicator } from "./components/OfflineIndicator";
import {
  DEFAULT_CLEAN_SCRIPT,
  RAW_USER_SCRIPT,
  SCRIPT_GUIDE_TIPS,
  STYLE_PRESETS,
  VOICE_OPTIONS,
  base64ToBlobUrl,
  countWords,
  estimateDurationSeconds,
  type LanguageId,
  type TtsModelId,
  type VoiceId,
} from "./lib/voices";
import {
  listSavedTakes,
  loadPreferences,
  persistTake,
  removeTake,
  savePreferences,
  type SavedTake,
} from "./lib/storage";

export default function App() {
  const savedPrefs = useMemo(() => loadPreferences(), []);

  const [script, setScript] = useState<string>(DEFAULT_CLEAN_SCRIPT);
  const [voice, setVoice] = useState<VoiceId>(savedPrefs.voice ?? "Charon");
  const [model, setModel] = useState<TtsModelId>(
    savedPrefs.model ?? "gemini-3.8-flash-lite-tts"
  );
  const [language, setLanguage] = useState<LanguageId>(
    savedPrefs.language ?? "bn-BD"
  );
  const [stylePresetId, setStylePresetId] = useState<string>(
    savedPrefs.stylePresetId ?? "tech-host"
  );
  const [styleDirection, setStyleDirection] = useState<string>(() => {
    const initial = STYLE_PRESETS.find(
      (p) => p.id === (savedPrefs.stylePresetId ?? "tech-host")
    );
    return initial ? initial.direction : STYLE_PRESETS[0].direction;
  });
  const [playbackRate, setPlaybackRate] = useState<number>(
    savedPrefs.playbackRate ?? 1.0
  );
  const [showFemaleVoices, setShowFemaleVoices] = useState(false);

  const [takes, setTakes] = useState<SavedTake[]>([]);
  const [activeTake, setActiveTake] = useState<SavedTake | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isPolishing, setIsPolishing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [polishNotice, setPolishNotice] = useState<string | null>(null);

  // Persist user preferences in localStorage
  useEffect(() => {
    savePreferences({
      voice,
      model,
      language,
      stylePresetId,
      playbackRate,
    });
  }, [voice, model, language, stylePresetId, playbackRate]);

  // Load saved takes from IndexedDB on mount
  useEffect(() => {
    let mounted = true;
    listSavedTakes()
      .then((loaded) => {
        if (!mounted) return;
        setTakes(loaded);
        if (loaded.length > 0) {
          setActiveTake(loaded[0]);
        }
      })
      .catch((err) => {
        if (!mounted) return;
        setErrorMessage(
          err instanceof Error ? err.message : "Could not load saved takes."
        );
      });
    return () => {
      mounted = false;
    };
  }, []);

  const wordCount = useMemo(() => countWords(script), [script]);
  const estSeconds = useMemo(() => estimateDurationSeconds(script), [script]);
  const charCount = script.length;
  const isTypoFixedView = script !== RAW_USER_SCRIPT && script.includes("টেক টিপস");

  const visibleVoices = useMemo(() => {
    if (showFemaleVoices) return VOICE_OPTIONS;
    return VOICE_OPTIONS.filter((v) => v.gender === "Male");
  }, [showFemaleVoices]);

  const handleSelectPreset = (presetId: string) => {
    setStylePresetId(presetId);
    const preset = STYLE_PRESETS.find((p) => p.id === presetId);
    if (preset) {
      setStyleDirection(preset.direction);
    }
  };

  const handleGenerate = useCallback(async () => {
    const trimmed = script.trim();
    if (!trimmed) {
      setErrorMessage("Please enter a Bangla script before generating audio.");
      return;
    }

    setIsGenerating(true);
    setErrorMessage(null);
    setPolishNotice(null);

    try {
      const response = await fetch("/api/tts/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: trimmed,
          voice,
          model,
          language,
          style: styleDirection,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || "Voice generation failed.");
      }

      const preset = STYLE_PRESETS.find((p) => p.id === stylePresetId);
      const takeNumber = takes.length + 1;
      const newTake: SavedTake = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        createdAt: Date.now(),
        title: `Take ${String(takeNumber).padStart(2, "0")} · ${voice} (${preset?.label || "Custom"})`,
        text: trimmed,
        voice,
        model,
        language,
        styleLabel: preset?.label || "Custom",
        styleDirection,
        durationSec: data.durationSec ?? null,
        byteLength: data.byteLength ?? Math.round((data.audioBase64.length * 3) / 4),
        audioBase64: data.audioBase64,
        mimeType: data.mimeType || "audio/wav",
      };

      setActiveTake(newTake);
      setTakes((prev) => [newTake, ...prev].slice(0, 20));
      try {
        await persistTake(newTake);
      } catch (err) {
        setTakes((prev) => prev.filter((take) => take.id !== newTake.id));
        throw err;
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Unable to reach the voice generation server."
      );
    } finally {
      setIsGenerating(false);
    }
  }, [script, voice, model, language, styleDirection, stylePresetId, takes.length]);

  const handlePolishScript = async () => {
    const trimmed = script.trim();
    if (!trimmed) return;
    setIsPolishing(true);
    setErrorMessage(null);
    setPolishNotice(null);

    try {
      const response = await fetch("/api/script/polish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: trimmed }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || "Could not polish script.");
      }
      if (data.polishedText) {
        setScript(data.polishedText);
        setPolishNotice("Script spacing and typos cleaned for natural pacing.");
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not polish script."
      );
    } finally {
      setIsPolishing(false);
    }
  };

  const handleDownload = useCallback((take: SavedTake) => {
    const url = base64ToBlobUrl(take.audioBase64, take.mimeType || "audio/wav");
    const link = document.createElement("a");
    const safeVoice = take.voice.toLowerCase();
    const safeLang = take.language.toLowerCase();
    link.href = url;
    link.download = `kantho-bangla-${safeVoice}-${safeLang}-${take.createdAt}.wav`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, []);

  const handleDeleteTake = async (id: string) => {
    const nextActiveTake = takes.find((take) => take.id !== id) ?? null;
    try {
      await removeTake(id);
      setTakes((prev) => prev.filter((take) => take.id !== id));
      setActiveTake((current) =>
        current?.id === id ? nextActiveTake : current
      );
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not delete the saved take."
      );
    }
  };

  const handleSelectTake = (take: SavedTake) => {
    setActiveTake(take);
    setErrorMessage(null);
    const el = document.getElementById("studio");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="min-h-screen bg-[#0e1013] text-[#f2f4f7]">
      {/* Top Bar Contract: exactly 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 border-b border-[#262b34] bg-[#0e1013]/95 backdrop-blur-sm">
        <div className="max-w-[1240px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#studio"
            className="text-lg font-bold tracking-tight text-[#f2f4f7] whitespace-nowrap shrink-0"
          >
            Kantho Studio
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#9ba3b0]"
          >
            <a
              href="#studio"
              className="hover:text-[#f2f4f7] transition-colors whitespace-nowrap shrink-0"
            >
              Studio
            </a>
            <a
              href="#takes"
              className="hover:text-[#f2f4f7] transition-colors whitespace-nowrap shrink-0"
            >
              Saved Takes
            </a>
            <a
              href="#guide"
              className="hover:text-[#f2f4f7] transition-colors whitespace-nowrap shrink-0"
            >
              Script Guide
            </a>
          </nav>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={isGenerating || !script.trim()}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#f59e0b] text-[#0e1013] hover:bg-[#fbbf24] disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isGenerating ? "Generating..." : "Generate Voice"}
          </button>
        </div>
      </header>

      <main id="studio" className="max-w-[1240px] mx-auto px-6 py-10">
        {/* Compact Studio Heading */}
        <div className="mb-8 flex flex-col md:flex-row md:items-end md:justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#f2f4f7] text-balance">
              Professional Bangla Male Voiceover
            </h1>
            <p className="text-sm sm:text-base text-[#9ba3b0] mt-2 leading-relaxed">
              Your TechXplain script is pre-loaded with clean punctuation and a male broadcast voice. Preview, direct pacing, and export a 24 kHz studio WAV file.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <div className="text-xs font-mono text-[#9ba3b0] tabular-nums whitespace-nowrap">
              {wordCount} words · ~{estSeconds}s est. · 24 kHz WAV
            </div>
            <PWAInstallButton />
          </div>
        </div>

        {/* Main 2-Column Studio Console */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-8 items-start">
          {/* Left Column: Script Editor + Waveform Deck */}
          <div className="flex flex-col gap-6 min-w-0">
            <section
              aria-label="Bangla script editor"
              className="border border-[#262b34] bg-[#15181d] rounded-xl p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <label
                  htmlFor="bangla-script"
                  className="text-sm font-semibold text-[#f2f4f7]"
                >
                  Voiceover Script
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePolishScript}
                    disabled={isPolishing || !script.trim()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#262b34] text-[#f2f4f7] hover:bg-[#1c2027] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isPolishing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Wand2 className="w-3.5 h-3.5 text-[#f59e0b]" aria-hidden="true" />
                    )}
                    Polish Script
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setScript(DEFAULT_CLEAN_SCRIPT);
                      setPolishNotice("Restored cleaned TechXplain script.");
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#262b34] text-[#9ba3b0] hover:text-[#f2f4f7] hover:bg-[#1c2027] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    Reset
                  </button>
                </div>
              </div>

              <textarea
                id="bangla-script"
                value={script}
                onChange={(e) => {
                  setScript(e.target.value);
                  if (polishNotice) setPolishNotice(null);
                }}
                rows={10}
                maxLength={4000}
                spellCheck={false}
                placeholder="এখানে আপনার বাংলা স্ক্রিপ্ট লিখুন..."
                className="font-bangla w-full rounded-lg border border-[#262b34] bg-[#0e1013] px-4 py-4 text-[18px] leading-[1.85] text-[#f2f4f7] placeholder:text-[#667085] focus:border-[#f59e0b] focus:outline-none resize-y min-h-[260px]"
              />

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9ba3b0]">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {polishNotice ? (
                    <span className="inline-flex items-center gap-1 text-[#fbbf24]">
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      {polishNotice}
                    </span>
                  ) : isTypoFixedView ? (
                    <span>
                      Cleaned <span className="font-mono">টেকhsv</span> to{" "}
                      <span className="font-bangla text-[#f2f4f7]">টেক টিপস</span> and added natural pause breaks.{" "}
                      <button
                        type="button"
                        onClick={() => setScript(RAW_USER_SCRIPT)}
                        className="underline decoration-[#3a4250] hover:text-[#f2f4f7] cursor-pointer"
                      >
                        Use raw text
                      </button>
                    </span>
                  ) : (
                    <span>
                      Edit freely or press Polish Script to fix typos and spacing.
                    </span>
                  )}
                </div>
                <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
                  {charCount} / 4000
                </span>
              </div>
            </section>

            {/* Real Audio Output & Waveform Player */}
            <WaveformPlayer
              activeTake={activeTake}
              isGenerating={isGenerating}
              generatingVoice={voice}
              errorMessage={errorMessage}
              playbackRate={playbackRate}
              onPlaybackRateChange={setPlaybackRate}
              onGenerate={handleGenerate}
              onDownload={handleDownload}
            />
          </div>

          {/* Right Column: Voice Direction Console */}
          <aside
            aria-label="Voice settings"
            className="border border-[#262b34] bg-[#15181d] rounded-xl p-6 flex flex-col gap-6"
          >
            {/* Voice Selection */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="text-sm font-semibold text-[#f2f4f7]">
                  Voice Persona
                </h2>
                <button
                  type="button"
                  onClick={() => setShowFemaleVoices((prev) => !prev)}
                  className="text-xs text-[#9ba3b0] hover:text-[#f2f4f7] underline decoration-[#3a4250] cursor-pointer whitespace-nowrap shrink-0"
                >
                  {showFemaleVoices ? "Male only" : "Show all voices"}
                </button>
              </div>

              <div className="flex flex-col gap-2">
                {visibleVoices.map((option) => {
                  const isSelected = option.id === voice;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setVoice(option.id)}
                      aria-pressed={isSelected}
                      className={`w-full text-left px-3.5 py-3 rounded-lg border transition-colors cursor-pointer ${
                        isSelected
                          ? "border-[#f59e0b] bg-[#f59e0b]/10"
                          : "border-[#262b34] bg-[#0e1013] hover:border-[#3a4250]"
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-semibold text-[#f2f4f7]">
                          {option.name}
                        </span>
                        <span className="text-xs text-[#9ba3b0]">
                          {option.gender}
                          {option.recommended ? " · Default" : ""}
                        </span>
                      </div>
                      <p className="text-xs text-[#9ba3b0] mt-0.5">
                        {option.timbre} — {option.bestFor}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Delivery Preset */}
            <div>
              <h2 className="text-sm font-semibold text-[#f2f4f7] mb-3">
                Delivery Tone
              </h2>
              <div className="grid grid-cols-2 gap-2">
                {STYLE_PRESETS.map((preset) => {
                  const active = stylePresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset.id)}
                      aria-pressed={active}
                      className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap truncate cursor-pointer ${
                        active
                          ? "border-[#f59e0b] bg-[#1c2027] text-[#f2f4f7]"
                          : "border-[#262b34] bg-[#0e1013] text-[#9ba3b0] hover:text-[#f2f4f7] hover:border-[#3a4250]"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Editable Direction Note */}
            <div>
              <label
                htmlFor="direction-note"
                className="block text-sm font-semibold text-[#f2f4f7] mb-2"
              >
                Direction Note
              </label>
              <textarea
                id="direction-note"
                value={styleDirection}
                onChange={(e) => setStyleDirection(e.target.value)}
                rows={4}
                maxLength={400}
                className="w-full rounded-lg border border-[#262b34] bg-[#0e1013] px-3 py-2.5 text-xs leading-relaxed text-[#f2f4f7] placeholder:text-[#667085] focus:border-[#f59e0b] focus:outline-none resize-none"
              />
            </div>

            {/* Accent & Engine */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="dialect-select"
                  className="block text-xs font-medium text-[#9ba3b0] mb-1.5"
                >
                  Dialect
                </label>
                <select
                  id="dialect-select"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as LanguageId)}
                  className="w-full rounded-lg border border-[#262b34] bg-[#0e1013] px-2.5 py-2 text-xs text-[#f2f4f7] focus:border-[#f59e0b] focus:outline-none"
                >
                  <option value="bn-BD">Bangladesh (bn-BD)</option>
                  <option value="bn-IN">West Bengal (bn-IN)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="engine-select"
                  className="block text-xs font-medium text-[#9ba3b0] mb-1.5"
                >
                  Voice Engine
                </label>
                <select
                  id="engine-select"
                  value={model}
                  onChange={(e) => setModel(e.target.value as TtsModelId)}
                  className="w-full rounded-lg border border-[#262b34] bg-[#0e1013] px-2.5 py-2 text-xs text-[#f2f4f7] focus:border-[#f59e0b] focus:outline-none"
                >
                  <option value="gemini-3.8-flash-lite-tts">Standard (Fast)</option>
                  <option value="gemini-3.8-flash-tts">Studio (Expressive)</option>
                </select>
              </div>
            </div>

            {/* Primary Generate CTA */}
            <button
              type="button"
              onClick={handleGenerate}
              disabled={isGenerating || !script.trim()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-lg bg-[#f59e0b] text-[#0e1013] hover:bg-[#fbbf24] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  Synthesizing...
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4" aria-hidden="true" />
                  Generate {voice === "Zephyr" || voice === "Kore" ? "Voiceover" : "Male Voiceover"}
                </>
              )}
            </button>
          </aside>
        </div>

        {/* Saved Takes History */}
        <div className="mt-12">
          <SavedTakes
            takes={takes}
            activeTakeId={activeTake?.id ?? null}
            onSelect={handleSelectTake}
            onDownload={handleDownload}
            onDelete={handleDeleteTake}
          />
        </div>

        {/* Script Guide Strip */}
        <section id="guide" className="pt-12 pb-14 border-t border-[#262b34]">
          <h2 className="text-xl font-semibold tracking-tight text-[#f2f4f7] mb-6">
            Script Guide for Clean Bangla Narration
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {SCRIPT_GUIDE_TIPS.map((tip) => (
              <div key={tip.number}>
                <p className="font-mono text-xs text-[#f59e0b] tabular-nums mb-2">
                  {tip.number}.
                </p>
                <h3 className="text-sm font-semibold text-[#f2f4f7] mb-1.5">
                  {tip.title}
                </h3>
                <p className="text-sm text-[#9ba3b0] leading-relaxed">
                  {tip.body}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-[#262b34]">
        <div className="max-w-[1240px] mx-auto px-6 py-6 flex flex-wrap items-center justify-between gap-4 text-xs text-[#9ba3b0]">
          <span>Kantho Studio · Bangla Voiceover Production</span>
          <span>Exports 24 kHz mono uncompressed WAV</span>
        </div>
      </footer>
      <OfflineIndicator />
    </div>
  );
}
