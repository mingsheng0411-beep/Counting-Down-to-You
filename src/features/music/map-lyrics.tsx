"use client";

import { useEffect, useState, type CSSProperties } from "react";

import { lineAt, type LyricLine } from "@/domain/music";
import { cx } from "@/lib/cx";

import { useMusic } from "./music-context";

/** Show each line a touch early, so it is on screen as the singing starts. */
const LEAD = 0.15;
/** Gap between one character popping up and the next, in seconds. */
const STAGGER = 0.035;

/** Words stay whole when the line wraps; Chinese and Japanese go per character. */
const TOKENS = /\s+|[぀-ヿ㐀-鿿豈-﫿＀-￯]|[^\s぀-ヿ㐀-鿿豈-﫿＀-￯]+/g;

function SungLine({
  line,
  elapsed,
  span,
}: {
  line: LyricLine;
  /** How far into the line the song already was when it appeared. */
  elapsed: number;
  /** Seconds until the next line. */
  span: number;
}) {
  const tokens = line.text.match(TOKENS) ?? [];
  const count = tokens.reduce((sum, token) => sum + (/\s/.test(token) ? 0 : [...token].length), 0);
  // How long the glow takes to run through the line, like karaoke.
  const sweep = Math.min(span * 0.9, count * 0.3 + 0.4);
  const words: Array<{ token: string; first: number }> = [];
  let first = 0;
  for (const token of tokens) {
    words.push({ token, first });
    if (!/\s/.test(token)) first += [...token].length;
  }

  return (
    <div className="lyric-line">
      <p className="lyric-main">
        {words.map(({ token, first: start }, index) =>
          /\s/.test(token) ? (
            <span key={index}> </span>
          ) : (
            <span key={index} className="inline-block whitespace-nowrap">
              {[...token].map((char, offset) => {
                const n = start + offset;
                const style = {
                  "--in": `${n * STAGGER - elapsed}s`,
                  "--sing": `${(n / Math.max(1, count)) * sweep - elapsed}s`,
                } as CSSProperties;
                return (
                  <span key={offset} className="lyric-char" style={style}>
                    {char}
                  </span>
                );
              })}
            </span>
          ),
        )}
      </p>
      {line.translation && (
        <p
          className="lyric-translation"
          style={{ "--in": `${0.2 - elapsed}s` } as CSSProperties}
        >
          {line.translation}
        </p>
      )}
    </div>
  );
}

/**
 * The words of the song floating over the map, one line at a time: each
 * character pops up, a glow runs through them as they are sung, and the
 * line drifts away when the next one comes.
 */
export function MapLyrics() {
  const music = useMusic();
  const lines = music?.lyrics;
  const audioRef = music?.audioRef;
  const active = Boolean(music?.showLyrics && music.song && lines && lines.length > 0);
  const [at, setAt] = useState({ index: -1, elapsed: 0, lines });

  useEffect(() => {
    if (!active || !lines || !audioRef) return;
    let frame = 0;
    let current = Number.NaN;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const audio = audioRef.current;
      if (!audio) return;
      const time = audio.currentTime + LEAD;
      const index = lineAt(lines, time);
      if (index === current) return;
      current = index;
      setAt({ index, elapsed: index >= 0 ? Math.max(0, time - lines[index].time) : 0, lines });
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, lines, audioRef]);

  // Ignore a position left over from the previous song.
  if (!active || !lines || at.lines !== lines) return null;
  const line = lines[at.index];
  const previous = lines[at.index - 1];
  const span = (lines[at.index + 1]?.time ?? (line?.time ?? 0) + 6) - (line?.time ?? 0);

  return (
    <div
      aria-hidden
      className={cx(
        "lyrics pointer-events-none mx-auto grid w-full max-w-5xl place-items-center px-6 pb-10 text-center md:pb-5",
        !music?.playing && "lyrics-paused",
      )}
    >
      {previous?.text && (
        <p key={`out-${at.index - 1}`} className="lyric-line lyric-leaving">
          <span className="lyric-main">{previous.text}</span>
        </p>
      )}
      {line?.text && (
        <SungLine key={`in-${at.index}`} line={line} elapsed={at.elapsed} span={span} />
      )}
    </div>
  );
}
