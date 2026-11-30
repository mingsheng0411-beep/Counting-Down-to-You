/**
 * Songs and timed lyrics. Plain data only, so any music service can fill it.
 */

export interface Song {
  id: string;
  name: string;
  artists: string[];
  album: string;
  /** A small square cover image, or null. */
  cover: string | null;
  durationMs: number;
  /**
   * False when the service will not stream it here, e.g. it is licensed
   * for another region only, or for members only.
   */
  playable: boolean;
}

export interface LyricLine {
  /** Seconds from the start of the song. */
  time: number;
  /** Empty for an instrumental break. */
  text: string;
  translation?: string;
}

/** `[mm:ss]`, `[mm:ss.xx]` or `[mm:ss.xxx]`; a line can carry several. */
const STAMP = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;
/** Credits such as "作词 : 某某" or "Producer: …" at the top of a song. */
const CREDIT = /^[^:：]{1,16}\s*[:：]\s*\S/;
/** Credits only appear before the singing starts. */
const CREDITS_UNTIL = 40;

function timedLines(lrc: string) {
  const lines: Array<{ time: number; text: string }> = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(STAMP)];
    if (stamps.length === 0) continue;
    const text = raw.replace(STAMP, "").trim();
    for (const [, minutes, seconds] of stamps) {
      lines.push({
        time: Number(minutes) * 60 + Number(seconds.replace(":", ".")),
        text,
      });
    }
  }
  return lines.sort((x, y) => x.time - y.time);
}

const key = (time: number) => Math.round(time * 100);

/**
 * Turns LRC text (and, optionally, a translation in LRC form) into lines
 * sorted by time. Credits before the first sung line are dropped.
 */
export function parseLrc(lrc: string, translation = ""): LyricLine[] {
  const translated = new Map(
    timedLines(translation)
      .filter((line) => line.text)
      .map((line) => [key(line.time), line.text]),
  );
  const lines: LyricLine[] = [];
  let singing = false;
  for (const line of timedLines(lrc)) {
    if (!singing && line.time < CREDITS_UNTIL && CREDIT.test(line.text)) continue;
    if (line.text) singing = true;
    const other = translated.get(key(line.time));
    lines.push(
      other && other !== line.text
        ? { ...line, translation: other }
        : line,
    );
  }
  return lines;
}

/** Index of the line being sung at `seconds`, or -1 before the first. */
export function lineAt(lines: readonly LyricLine[], seconds: number): number {
  let low = 0;
  let high = lines.length - 1;
  let found = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (lines[middle].time <= seconds) {
      found = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return found;
}
