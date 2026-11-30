import type { LyricLine, Song } from "@/domain/music";

/** Where songs and lyrics come from. Swap the implementation in `data/index.ts`. */
export interface MusicProvider {
  search(query: string, signal?: AbortSignal): Promise<Song[]>;
  /** Timed lines, or an empty list for a song without lyrics. */
  getLyrics(songId: string): Promise<LyricLine[]>;
  /** An address an <audio> element can stream the song from. */
  audioUrl(songId: string): string;
}
