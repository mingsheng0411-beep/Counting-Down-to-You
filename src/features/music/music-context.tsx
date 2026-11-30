"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";

import { getMusicProvider } from "@/data";
import type { LyricLine, Song } from "@/domain/music";

interface MusicValue {
  song: Song | null;
  playing: boolean;
  /** Waiting for the audio to start. */
  loading: boolean;
  /** The current song could not be played. */
  failed: boolean;
  /** null while loading; empty when the song has no lyrics. */
  lyrics: LyricLine[] | null;
  showLyrics: boolean;
  /** Read `.current.currentTime` in effects and animation frames. */
  audioRef: RefObject<HTMLAudioElement | null>;
  play(song: Song, queue?: Song[]): void;
  toggle(): void;
  next(): void;
  seek(seconds: number): void;
  setShowLyrics(show: boolean): void;
}

const MusicContext = createContext<MusicValue | null>(null);

/**
 * One audio element for the page, shared by the player in the header and
 * the lyrics over the map. When a song ends, the next playable song from
 * the list it was picked from starts.
 */
export function MusicProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const queueRef = useRef<Song[]>([]);
  const songRef = useRef<Song | null>(null);
  const [song, setSong] = useState<Song | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [lyrics, setLyrics] = useState<LyricLine[] | null>(null);
  const [showLyrics, setShowLyrics] = useState(true);

  const play = useCallback((next: Song, queue?: Song[]) => {
    const audio = audioRef.current;
    if (!audio) return;
    const provider = getMusicProvider();
    if (queue) queueRef.current = queue;
    songRef.current = next;
    setSong(next);
    setFailed(false);
    setLoading(true);
    setLyrics(null);
    audio.src = provider.audioUrl(next.id);
    audio.play().catch(() => {
      // Errors are reported through the element's "error" event.
    });
    provider
      .getLyrics(next.id)
      .catch(() => [])
      .then((lines) => {
        if (songRef.current?.id === next.id) setLyrics(lines);
      });
  }, []);

  const next = useCallback(() => {
    const queue = queueRef.current;
    const at = queue.findIndex((item) => item.id === songRef.current?.id);
    const following = [...queue.slice(at + 1), ...queue.slice(0, Math.max(0, at))]
      .find((item) => item.playable);
    if (following) play(following);
    else audioRef.current?.pause();
  }, [play]);

  const toggle = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !songRef.current) return;
    if (audio.paused) void audio.play().catch(() => {});
    else audio.pause();
  }, []);

  const seek = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (audio && Number.isFinite(seconds)) audio.currentTime = seconds;
  }, []);

  // The phone's or computer's own media controls show the song too.
  useEffect(() => {
    if (!song || !("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: song.name,
      artist: song.artists.join(" / "),
      album: song.album,
      artwork: song.cover ? [{ src: song.cover, sizes: "160x160" }] : [],
    });
    navigator.mediaSession.setActionHandler("play", toggle);
    navigator.mediaSession.setActionHandler("pause", toggle);
    navigator.mediaSession.setActionHandler("nexttrack", next);
  }, [song, toggle, next]);

  const value = useMemo<MusicValue>(
    () => ({
      song,
      playing,
      loading,
      failed,
      lyrics,
      showLyrics,
      audioRef,
      play,
      toggle,
      next,
      seek,
      setShowLyrics,
    }),
    [song, playing, loading, failed, lyrics, showLyrics, play, toggle, next, seek],
  );

  return (
    <MusicContext.Provider value={value}>
      {/* In the page, so it exists before any effect that listens to it. */}
      <audio
        ref={audioRef}
        preload="auto"
        hidden
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onPlaying={() => setLoading(false)}
        onWaiting={() => setLoading(true)}
        onEnded={next}
        onError={(event) => {
          if (!event.currentTarget.getAttribute("src")) return;
          setFailed(true);
          setLoading(false);
          setPlaying(false);
        }}
      />
      {children}
    </MusicContext.Provider>
  );
}

/** The page's music, or null outside a <MusicProvider>. */
export function useMusic() {
  return useContext(MusicContext);
}

/** The audio's position and length, updated a few times a second. */
export function useAudioClock(audioRef: RefObject<HTMLAudioElement | null>) {
  const [clock, setClock] = useState({ time: 0, duration: 0 });
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const update = () =>
      setClock({
        time: audio.currentTime,
        duration: Number.isFinite(audio.duration) ? audio.duration : 0,
      });
    update();
    audio.addEventListener("timeupdate", update);
    audio.addEventListener("durationchange", update);
    audio.addEventListener("emptied", update);
    return () => {
      audio.removeEventListener("timeupdate", update);
      audio.removeEventListener("durationchange", update);
      audio.removeEventListener("emptied", update);
    };
  }, [audioRef]);
  return clock;
}
