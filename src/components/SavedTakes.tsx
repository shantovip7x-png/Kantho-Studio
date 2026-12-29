import React from "react";
import { Play, Download, Trash2 } from "lucide-react";
import type { SavedTake } from "../lib/storage";
import { formatTimecode } from "../lib/voices";

interface SavedTakesProps {
  takes: SavedTake[];
  activeTakeId: string | null;
  onSelect: (take: SavedTake) => void;
  onDownload: (take: SavedTake) => void;
  onDelete: (id: string) => void;
}

function formatCreatedTime(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(timestamp));
  } catch {
    return "";
  }
}

export const SavedTakes: React.FC<SavedTakesProps> = ({
  takes,
  activeTakeId,
  onSelect,
  onDownload,
  onDelete,
}) => {
  return (
    <section id="takes" className="pt-14 pb-12 border-t border-[#262b34]">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-6">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-[#f2f4f7]">
            Saved Takes
          </h2>
          <p className="text-sm text-[#9ba3b0] mt-1">
            Compare generated voiceovers side by side. Stored locally in your browser.
          </p>
        </div>
        <span className="text-xs font-mono text-[#9ba3b0] tabular-nums">
          {takes.length} {takes.length === 1 ? "take" : "takes"}
        </span>
      </div>

      {takes.length === 0 ? (
        <div className="border border-dashed border-[#262b34] rounded-xl px-6 py-10 text-center">
          <p className="text-sm text-[#9ba3b0]">
            No saved takes yet. Every voiceover you generate will appear here for playback and download.
          </p>
        </div>
      ) : (
        <div className="border border-[#262b34] rounded-xl overflow-hidden bg-[#15181d]">
          <div className="divide-y divide-[#262b34]">
            {takes.map((take) => {
              const isActive = take.id === activeTakeId;
              return (
                <div
                  key={take.id}
                  className={`flex flex-col md:flex-row md:items-center md:justify-between gap-4 px-5 py-4 transition-colors ${
                    isActive ? "bg-[#1c2027]" : "hover:bg-[#191d24]"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                      <button
                        type="button"
                        onClick={() => onSelect(take)}
                        className="text-left text-sm font-semibold text-[#f2f4f7] hover:text-[#f59e0b] transition-colors truncate max-w-full cursor-pointer"
                      >
                        {take.title}
                      </button>
                      {isActive && (
                        <span className="text-xs font-medium text-[#f59e0b]">
                          Loaded
                        </span>
                      )}
                    </div>
                    <p className="font-bangla text-xs text-[#9ba3b0] truncate mt-1 max-w-2xl">
                      {take.text.replace(/\s+/g, " ")}
                    </p>
                    <div className="text-xs text-[#9ba3b0] mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>{take.voice}</span>
                      <span aria-hidden="true">·</span>
                      <span>{take.styleLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{take.language}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {take.durationSec ? formatTimecode(take.durationSec) : "--:--"}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatCreatedTime(take.createdAt)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelect(take)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#262b34] text-[#f2f4f7] hover:bg-[#232832] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      Load
                    </button>
                    <button
                      type="button"
                      onClick={() => onDownload(take)}
                      aria-label={`Download ${take.title}`}
                      className="p-2 rounded-lg border border-[#262b34] text-[#9ba3b0] hover:text-[#f2f4f7] hover:bg-[#232832] transition-colors shrink-0 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(take.id)}
                      aria-label={`Delete ${take.title}`}
                      className="p-2 rounded-lg border border-[#262b34] text-[#9ba3b0] hover:text-red-400 hover:border-red-900/60 transition-colors shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
