import React, { useEffect, useRef, useState, useCallback } from "react";
import {
  Play,
  Pause,
  RotateCcw,
  Repeat,
  Download,
  AlertCircle,
  Loader2,
  AudioWaveform,
} from "lucide-react";
import { base64ToUint8Array, formatTimecode } from "../lib/voices";
import type { SavedTake } from "../lib/storage";

interface WaveformPlayerProps {
  activeTake: SavedTake | null;
  isGenerating: boolean;
  generatingVoice: string;
  errorMessage: string | null;
  playbackRate: number;
  onPlaybackRateChange: (rate: number) => void;
  onGenerate: () => void;
  onDownload: (take: SavedTake) => void;
}

const SPEED_OPTIONS = [0.9, 1.0, 1.1, 1.25];
const BAR_COUNT = 128;

export const WaveformPlayer: React.FC<WaveformPlayerProps> = ({
  activeTake,
  isGenerating,
  generatingVoice,
  errorMessage,
  playbackRate,
  onPlaybackRateChange,
  onGenerate,
  onDownload,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLooping, setIsLooping] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isDecoding, setIsDecoding] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);

  // Decode real audio peaks & create blob URL when active take changes
  useEffect(() => {
    if (!activeTake) {
      setObjectUrl(null);
      setPeaks([]);
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      return;
    }

    let cancelled = false;
    const bytes = base64ToUint8Array(activeTake.audioBase64);
    const blob = new Blob([bytes.buffer as ArrayBuffer], {
      type: activeTake.mimeType || "audio/wav",
    });
    const url = URL.createObjectURL(blob);
    setObjectUrl(url);
    setCurrentTime(0);
    setDuration(activeTake.durationSec ?? 0);
    setIsPlaying(false);
    setIsDecoding(true);

    const decode = async () => {
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const arrayBuf = await blob.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arrayBuf);
        if (cancelled) {
          ctx.close().catch(() => {});
          return;
        }
        const channel = decoded.getChannelData(0);
        const blockSize = Math.max(1, Math.floor(channel.length / BAR_COUNT));
        const rawPeaks: number[] = [];
        let maxPeak = 0.01;
        for (let i = 0; i < BAR_COUNT; i++) {
          const start = i * blockSize;
          const end = Math.min(channel.length, start + blockSize);
          let sumSq = 0;
          for (let j = start; j < end; j++) {
            sumSq += channel[j] * channel[j];
          }
          const rms = Math.sqrt(sumSq / Math.max(1, end - start));
          rawPeaks.push(rms);
          if (rms > maxPeak) maxPeak = rms;
        }
        setPeaks(rawPeaks.map((p) => Math.max(0.08, p / maxPeak)));
        setDuration(decoded.duration);
        ctx.close().catch(() => {});
      } catch {
        // Fallback uniform subtle bar line if browser blocks offline AudioContext decode
        if (!cancelled) {
          setPeaks(Array.from({ length: BAR_COUNT }, () => 0.25));
        }
      } finally {
        if (!cancelled) setIsDecoding(false);
      }
    };

    decode();

    return () => {
      cancelled = true;
      URL.revokeObjectURL(url);
    };
  }, [activeTake]);

  // Keep audio element playback rate & loop synced
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = playbackRate;
  }, [playbackRate, objectUrl]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.loop = isLooping;
  }, [isLooping, objectUrl]);

  // Smooth animation-frame playhead update while playing
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const tick = () => {
      const audio = audioRef.current;
      if (audio && !isScrubbing) {
        setCurrentTime(audio.currentTime);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, isScrubbing]);

  // Render HiDPI canvas waveform
  const drawWaveform = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || peaks.length === 0) return;

    const rect = container.getBoundingClientRect();
    const width = Math.max(200, Math.floor(rect.width));
    const height = Math.max(72, Math.floor(rect.height));
    const dpr = window.devicePixelRatio || 1;

    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const progress = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;
    const gap = width / peaks.length;
    const barWidth = Math.max(1.5, gap * 0.54);
    const centerY = height / 2;
    const maxBarHeight = height * 0.82;

    // Subtle center baseline
    ctx.fillStyle = "rgba(155, 163, 176, 0.14)";
    ctx.fillRect(0, centerY - 0.5, width, 1);

    for (let i = 0; i < peaks.length; i++) {
      const x = i * gap + (gap - barWidth) / 2;
      const barH = Math.max(3, peaks[i] * maxBarHeight);
      const y = centerY - barH / 2;
      const barRatio = (i + 0.5) / peaks.length;

      ctx.fillStyle = barRatio <= progress ? "#f59e0b" : "#323845";
      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barH, 1.5);
      ctx.fill();
    }

    // Playhead cursor line
    const playheadX = progress * width;
    ctx.fillStyle = "#fde68a";
    ctx.fillRect(Math.max(0, Math.min(width - 2, playheadX - 1)), 4, 2, height - 8);
  }, [peaks, currentTime, duration]);

  useEffect(() => {
    drawWaveform();
  }, [drawWaveform]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(() => drawWaveform());
    observer.observe(container);
    return () => observer.disconnect();
  }, [drawWaveform]);

  const seekToPointer = (clientX: number) => {
    const container = containerRef.current;
    const audio = audioRef.current;
    if (!container || !audio || duration <= 0) return;
    const rect = container.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const target = ratio * duration;
    audio.currentTime = target;
    setCurrentTime(target);
  };

  const handleTogglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    try {
      if (audio.paused) {
        if (audio.ended) audio.currentTime = 0;
        await audio.play();
      } else {
        audio.pause();
      }
    } catch {
      setIsPlaying(false);
    }
  };

  const handleRestart = () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = 0;
    setCurrentTime(0);
  };

  const handleSkipBack = () => {
    const audio = audioRef.current;
    if (!audio) return;
    const next = Math.max(0, audio.currentTime - 5);
    audio.currentTime = next;
    setCurrentTime(next);
  };

  if (isGenerating) {
    return (
      <section
        aria-label="Audio output deck"
        className="border border-[#262b34] bg-[#15181d] rounded-xl p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <Loader2 className="w-5 h-5 text-[#f59e0b] animate-spin shrink-0" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-[#f2f4f7]">
                Synthesizing Bangla voiceover
              </h2>
              <p className="text-xs text-[#9ba3b0] mt-0.5">
                Rendering 24 kHz mono WAV with {generatingVoice}. This usually takes a few seconds.
              </p>
            </div>
          </div>
          <div className="text-xs font-mono text-[#9ba3b0] tabular-nums whitespace-nowrap">
            24 kHz · WAV
          </div>
        </div>
        <div className="mt-5 h-1.5 w-full bg-[#1c2027] rounded-full overflow-hidden">
          <div className="h-full w-2/5 bg-[#f59e0b] rounded-full animate-pulse" />
        </div>
      </section>
    );
  }

  if (errorMessage) {
    return (
      <section
        aria-label="Audio output error"
        role="alert"
        className="border border-red-900/60 bg-[#1a1416] rounded-xl p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-red-200">
                Could not generate voiceover
              </h2>
              <p className="text-xs text-red-300/90 mt-1 max-w-xl leading-relaxed">
                {errorMessage}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onGenerate}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#f59e0b] text-[#0e1013] hover:bg-[#fbbf24] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Try Again
          </button>
        </div>
      </section>
    );
  }

  if (!activeTake || !objectUrl) {
    return (
      <section
        aria-label="Audio output deck"
        className="border border-[#262b34] bg-[#15181d] rounded-xl p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-lg bg-[#1c2027] border border-[#262b34] flex items-center justify-center shrink-0">
              <AudioWaveform className="w-5 h-5 text-[#9ba3b0]" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#f2f4f7]">
                Ready to generate your male Bangla voiceover
              </h2>
              <p className="text-xs text-[#9ba3b0] mt-0.5">
                Review the script above, choose your tone on the right, and render a studio WAV take.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onGenerate}
            className="px-4 py-2.5 text-sm font-semibold rounded-lg bg-[#f59e0b] text-[#0e1013] hover:bg-[#fbbf24] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Generate Male Voice
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Audio waveform player"
      className="border border-[#262b34] bg-[#15181d] rounded-xl p-6"
    >
      <audio
        ref={audioRef}
        src={objectUrl}
        preload="metadata"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          if (duration > 0) setCurrentTime(duration);
        }}
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          if (Number.isFinite(el.duration) && el.duration > 0) {
            setDuration(el.duration);
          }
        }}
        onTimeUpdate={(e) => {
          if (!isScrubbing) {
            setCurrentTime(e.currentTarget.currentTime);
          }
        }}
      />

      {/* Take Header Row */}
      <div className="flex flex-wrap items-baseline justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-[#f2f4f7] truncate">
            {activeTake.title}
          </h2>
          <p className="text-xs text-[#9ba3b0] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>{activeTake.voice}</span>
            <span aria-hidden="true">·</span>
            <span>{activeTake.styleLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{activeTake.language}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {Math.round(activeTake.byteLength / 1024)} KB WAV
            </span>
          </p>
        </div>
        <div className="font-mono text-xs tabular-nums text-[#f2f4f7] whitespace-nowrap">
          <span>{formatTimecode(currentTime)}</span>
          <span className="text-[#9ba3b0]"> / {formatTimecode(duration)}</span>
        </div>
      </div>

      {/* Interactive Waveform Canvas */}
      <div
        ref={containerRef}
        role="slider"
        tabIndex={0}
        aria-label="Seek audio position"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(currentTime)}
        className="relative h-24 w-full rounded-lg bg-[#0e1013] border border-[#262b34] cursor-pointer select-none overflow-hidden focus-visible:outline-2 focus-visible:outline-[#f59e0b]"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setIsScrubbing(true);
          seekToPointer(e.clientX);
        }}
        onPointerMove={(e) => {
          if (isScrubbing) seekToPointer(e.clientX);
        }}
        onPointerUp={() => setIsScrubbing(false)}
        onKeyDown={(e) => {
          const audio = audioRef.current;
          if (!audio) return;
          if (e.key === "ArrowRight") {
            e.preventDefault();
            audio.currentTime = Math.min(duration, audio.currentTime + 2);
            setCurrentTime(audio.currentTime);
          } else if (e.key === "ArrowLeft") {
            e.preventDefault();
            audio.currentTime = Math.max(0, audio.currentTime - 2);
            setCurrentTime(audio.currentTime);
          } else if (e.key === " ") {
            e.preventDefault();
            handleTogglePlay();
          }
        }}
      >
        <canvas ref={canvasRef} className="w-full h-full block" />
        {isDecoding && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0e1013]/70 text-xs text-[#9ba3b0]">
            Drawing waveform...
          </div>
        )}
      </div>

      {/* Transport Controls */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleTogglePlay}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-[#f59e0b] text-[#0e1013] hover:bg-[#fbbf24] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isPlaying ? (
              <>
                <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
                Pause
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                Play
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleSkipBack}
            aria-label="Back 5 seconds"
            className="px-3 py-2 text-xs font-mono font-medium rounded-lg border border-[#262b34] text-[#f2f4f7] hover:bg-[#1c2027] transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
          >
            -5s
          </button>

          <button
            type="button"
            onClick={handleRestart}
            aria-label="Restart playback"
            title="Restart"
            className="p-2 rounded-lg border border-[#262b34] text-[#9ba3b0] hover:text-[#f2f4f7] hover:bg-[#1c2027] transition-colors shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => setIsLooping((prev) => !prev)}
            aria-label={isLooping ? "Disable loop" : "Enable loop"}
            aria-pressed={isLooping}
            title="Loop"
            className={`p-2 rounded-lg border transition-colors shrink-0 cursor-pointer ${
              isLooping
                ? "border-[#f59e0b] text-[#f59e0b] bg-[#f59e0b]/10"
                : "border-[#262b34] text-[#9ba3b0] hover:text-[#f2f4f7] hover:bg-[#1c2027]"
            }`}
          >
            <Repeat className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Speed segmented control */}
          <div
            role="group"
            aria-label="Playback speed"
            className="inline-flex items-center p-0.5 rounded-lg bg-[#0e1013] border border-[#262b34]"
          >
            {SPEED_OPTIONS.map((rate) => {
              const active = Math.abs(playbackRate - rate) < 0.01;
              return (
                <button
                  key={rate}
                  type="button"
                  onClick={() => onPlaybackRateChange(rate)}
                  className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? "bg-[#1c2027] text-[#f2f4f7]"
                      : "text-[#9ba3b0] hover:text-[#f2f4f7]"
                  }`}
                >
                  {rate.toFixed(rate === 1.25 ? 2 : 1)}x
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onDownload(activeTake)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#262b34] bg-[#1c2027] text-[#f2f4f7] hover:border-[#3a4250] hover:bg-[#232832] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Download WAV
          </button>
        </div>
      </div>
    </section>
  );
};
