"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { inputClass } from "@/components/ui/field";
import { getMusicProvider } from "@/data";
import type { Song } from "@/domain/music";
import { useI18n } from "@/i18n/i18n-provider";
import { cx } from "@/lib/cx";

import { useAudioClock, useMusic } from "./music-context";

const minutes = (seconds: number) => {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

function Cover({ song, className }: { song: Song | null; className?: string }) {
  return (
    <span
      className={cx(
        "grid shrink-0 place-items-center overflow-hidden bg-sea text-ink/60",
        className,
      )}
    >
      {song?.cover ? (
        // eslint-disable-next-line @next/next/no-img-element -- covers come from the music service
        <img src={song.cover} alt="" className="size-full object-cover" />
      ) : (
        <svg viewBox="0 0 24 24" className="size-1/2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M9 18V6l11-2v12" />
          <circle cx="6.5" cy="18" r="2.5" />
          <circle cx="17.5" cy="16" r="2.5" />
        </svg>
      )}
    </span>
  );
}

/** Three little bars that bounce while music plays. */
function Bars() {
  return (
    <span aria-hidden className="flex h-3 shrink-0 items-end gap-[2px]">
      {[0, 1, 2].map((k) => (
        <span
          key={k}
          className="music-bar w-[3px] rounded-full bg-current"
          style={{ animationDelay: `${k * -0.35}s` }}
        />
      ))}
    </span>
  );
}

function NowPlaying() {
  const music = useMusic();
  const { dict } = useI18n();
  const t = dict.music;
  const { time, duration } = useAudioClock(music!.audioRef);
  if (!music?.song) return null;
  const { song, playing, loading, failed, lyrics } = music;

  return (
    <div className="rounded-[1.35rem] bg-white/75 p-2.5">
      <div className="flex items-center gap-3">
        <Cover song={song} className="size-14 rounded-2xl" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold">{song.name}</p>
          <p className="truncate text-xs font-medium text-mute">
            {song.artists.join(" / ")}
          </p>
          <p className="mt-0.5 text-[11px] font-semibold text-faint">
            {loading && playing
              ? t.loading
              : lyrics && lyrics.length === 0
                ? t.noLyrics
                : " "}
          </p>
        </div>
        <button
          type="button"
          onClick={music.toggle}
          aria-label={playing ? t.pause : t.play}
          title={playing ? t.pause : t.play}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-ink text-white transition hover:scale-105"
        >
          <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden>
            {playing ? (
              <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />
            ) : (
              <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" />
            )}
          </svg>
        </button>
        <button
          type="button"
          onClick={music.next}
          aria-label={t.next}
          title={t.next}
          className="grid size-9 shrink-0 place-items-center rounded-full text-ink/70 transition hover:bg-ink/5 hover:text-ink"
        >
          <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden>
            <path d="M5 6.2v11.6a1 1 0 0 0 1.55.83L15 13v4.5h2.5v-11H15V11L6.55 5.37A1 1 0 0 0 5 6.2z" />
          </svg>
        </button>
      </div>
      <div className="mt-2 flex items-center gap-2 text-[11px] font-semibold text-faint tabular-nums">
        <span className="w-8 text-right">{minutes(time)}</span>
        <input
          type="range"
          min={0}
          max={duration || song.durationMs / 1000 || 1}
          step={0.1}
          value={Math.min(time, duration || time)}
          onChange={(event) => music.seek(Number(event.target.value))}
          aria-label={t.seek}
          className="music-range h-1 min-w-0 flex-1 cursor-pointer"
          style={{
            ["--progress" as string]: `${duration ? (time / duration) * 100 : 0}%`,
          }}
        />
        <span className="w-8">{minutes(duration || song.durationMs / 1000)}</span>
      </div>
      {failed && (
        <p role="alert" className="mt-2 px-1 text-xs font-semibold text-red-600">
          {t.playFailed}
        </p>
      )}
    </div>
  );
}

/**
 * The music button in the header and the panel it opens: what is playing,
 * a search of NetEase Cloud Music, and a switch for the lyrics on the map.
 * The panel hangs from the header, which must be positioned.
 */
export function MusicPlayer() {
  const music = useMusic();
  const { dict } = useI18n();
  const t = dict.music;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Song[] | null>(null);
  const [status, setStatus] = useState<"idle" | "searching" | "failed">("idle");
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Close on a click elsewhere or on Escape.
  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus({ preventScroll: true });
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Search as they type, a moment after they stop.
  useEffect(() => {
    const words = query.trim();
    if (!words) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setStatus("searching");
      getMusicProvider()
        .search(words, controller.signal)
        .then((songs) => {
          setResults(songs);
          setStatus("idle");
        })
        .catch(() => {
          if (!controller.signal.aborted) setStatus("failed");
        });
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  // Songs that can play here come first.
  const sorted = useMemo(
    () =>
      results
        ? [...results].sort((x, y) => Number(y.playable) - Number(x.playable))
        : null,
    [results],
  );

  if (!music) return null;
  const { song, playing, showLyrics } = music;

  return (
    <div ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={song ? `${t.button}: ${song.name}` : t.open}
        title={t.open}
        className="flex h-9 max-w-56 items-center gap-2 rounded-full bg-ink/5 py-1 pr-1 pl-1 text-xs font-bold text-ink transition hover:bg-ink/10 sm:pr-3"
      >
        <Cover
          song={song}
          className={cx("size-7 rounded-full", playing && "music-spin")}
        />
        <span className="truncate max-sm:hidden">{song ? song.name : t.button}</span>
        {playing && (
          <span className="pr-2 sm:pr-0">
            <Bars />
          </span>
        )}
      </button>

      {/* Kept mounted while closed, so the search stays as they left it. */}
      <div
        role="dialog"
        aria-label={t.searchLabel}
        hidden={!open}
        className="glass-thick absolute top-full right-0 mt-2 w-[min(25rem,calc(100vw-1.5rem))] rounded-[1.75rem] p-3 [background:rgb(250_252_255/0.97)]"
      >
        <NowPlaying />

        <label className={cx("block", song && "mt-3")}>
          <span className="sr-only">{t.searchLabel}</span>
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={`${t.searchLabel} · ${t.placeholder}`}
            maxLength={60}
            className={inputClass}
          />
        </label>

        <div className="mt-2 max-h-[min(22rem,45vh)] overflow-y-auto overscroll-contain">
          {status === "searching" && (
            <p className="px-2 py-3 text-sm font-medium text-faint">{t.searching}</p>
          )}
          {status === "failed" && (
            <p role="alert" className="px-2 py-3 text-sm font-medium text-red-600">
              {t.searchFailed}
            </p>
          )}
          {status === "idle" && sorted && sorted.length === 0 && (
            <p className="px-2 py-3 text-sm font-medium text-faint">{t.noResults}</p>
          )}
          {status !== "failed" && sorted && sorted.length > 0 && (
            <ul className="flex flex-col">
              {sorted.map((item) => {
                const current = song?.id === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      disabled={!item.playable}
                      onClick={() => music.play(item, sorted)}
                      title={item.playable ? undefined : t.unavailableHint}
                      className={cx(
                        "flex w-full items-center gap-3 rounded-2xl p-1.5 text-left transition",
                        item.playable ? "hover:bg-white/80" : "cursor-not-allowed opacity-55",
                        current && "bg-white/80",
                      )}
                    >
                      <Cover song={item} className="size-10 rounded-xl" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold">{item.name}</span>
                        <span className="block truncate text-xs font-medium text-mute">
                          {item.artists.join(" / ")}
                          {item.album && ` · ${item.album}`}
                        </span>
                      </span>
                      {current && playing ? (
                        <span className="pr-1 text-ink">
                          <Bars />
                        </span>
                      ) : item.playable ? (
                        <span className="pr-1 text-xs font-semibold text-faint tabular-nums">
                          {minutes(item.durationMs / 1000)}
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full bg-ink/5 px-2 py-0.5 text-[11px] font-semibold text-faint">
                          {t.unavailable}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="mt-2 flex items-center justify-between gap-3 border-t border-ink/5 px-1 pt-2.5">
          <button
            type="button"
            role="switch"
            aria-checked={showLyrics}
            onClick={() => music.setShowLyrics(!showLyrics)}
            className="flex items-center gap-2 text-xs font-bold text-ink"
          >
            <span
              className={cx(
                "relative h-5 w-9 rounded-full transition",
                showLyrics ? "bg-ink" : "bg-ink/15",
              )}
            >
              <span
                className={cx(
                  "absolute top-0.5 size-4 rounded-full bg-white shadow transition-all",
                  showLyrics ? "left-[1.125rem]" : "left-0.5",
                )}
              />
            </span>
            {t.lyricsOnMap}
          </button>
          <p className="text-[11px] font-medium text-faint">{t.source}</p>
        </div>
      </div>
    </div>
  );
}
