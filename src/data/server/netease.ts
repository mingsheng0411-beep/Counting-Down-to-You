import type { Song } from "@/domain/music";

/**
 * NetEase Cloud Music's public web endpoints, called from our server
 * because the browser may not call them directly. No account is used, so
 * only songs NetEase streams to anyone in this region will play.
 *
 * Server only: imported by the route handlers in `app/api/music/`.
 */

const BASE = "https://music.163.com";
const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
  Referer: "https://music.163.com/",
};

interface RawSong {
  id: number;
  name: string;
  ar?: Array<{ name: string }>;
  al?: { name?: string; picUrl?: string };
  dt?: number;
  privilege?: { pl?: number };
}

const https = (url: string) => url.replace(/^http:/, "https:");

function toSong(raw: RawSong): Song {
  return {
    id: String(raw.id),
    name: raw.name,
    artists: (raw.ar ?? []).map((artist) => artist.name).filter(Boolean),
    album: raw.al?.name ?? "",
    cover: raw.al?.picUrl ? `${https(raw.al.picUrl)}?param=160y160` : null,
    durationMs: raw.dt ?? 0,
    // A streaming level above 0 means it can be played here without an account.
    playable: (raw.privilege?.pl ?? 0) > 0,
  };
}

async function getJson<T>(path: string, params: Record<string, string>): Promise<T> {
  const response = await fetch(`${BASE}${path}?${new URLSearchParams(params)}`, {
    headers: HEADERS,
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`NetEase ${path} answered ${response.status}`);
  return (await response.json()) as T;
}

export async function searchSongs(query: string): Promise<Song[]> {
  const data = await getJson<{ result?: { songs?: RawSong[] } }>(
    "/api/cloudsearch/pc",
    { s: query, type: "1", limit: "20", offset: "0" },
  );
  return (data.result?.songs ?? []).map(toSong);
}

/** The song's lyrics and their translation, both in LRC form ("" if none). */
export async function getLyrics(
  id: string,
): Promise<{ lrc: string; translation: string }> {
  const data = await getJson<{
    lrc?: { lyric?: string };
    tlyric?: { lyric?: string };
  }>("/api/song/lyric", { id, lv: "1", tv: "-1" });
  return { lrc: data.lrc?.lyric ?? "", translation: data.tlyric?.lyric ?? "" };
}

/**
 * Where the song's audio file is right now (the address expires), or null
 * when NetEase will not stream it here.
 */
export async function findAudio(id: string): Promise<string | null> {
  const response = await fetch(`${BASE}/song/media/outer/url?id=${id}.mp3`, {
    headers: HEADERS,
    redirect: "manual",
    cache: "no-store",
  });
  const location = response.headers.get("location");
  if (!location || location.includes("/404")) return null;
  return https(location);
}
