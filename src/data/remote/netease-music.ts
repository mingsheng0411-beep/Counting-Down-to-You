import { parseLrc, type Song } from "@/domain/music";

import type { MusicProvider } from "../music-provider";

/** NetEase Cloud Music, through our own `/api/music/*` routes. */
export class NeteaseMusic implements MusicProvider {
  async search(query: string, signal?: AbortSignal): Promise<Song[]> {
    const response = await fetch(
      `/api/music/search?q=${encodeURIComponent(query)}`,
      { signal },
    );
    if (!response.ok) throw new Error(`Music search failed: ${response.status}`);
    const data = (await response.json()) as { songs: Song[] };
    return data.songs;
  }

  async getLyrics(songId: string) {
    const response = await fetch(`/api/music/lyric?id=${encodeURIComponent(songId)}`);
    if (!response.ok) throw new Error(`Lyrics failed: ${response.status}`);
    const data = (await response.json()) as { lrc: string; translation: string };
    return parseLrc(data.lrc, data.translation);
  }

  audioUrl(songId: string) {
    return `/api/music/audio?id=${encodeURIComponent(songId)}`;
  }
}
