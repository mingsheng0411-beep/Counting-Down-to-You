import { findAudio } from "@/data/server/netease";

/**
 * GET /api/music/audio?id=… redirects to the song's audio file, so an
 * <audio> element can use this address directly. 404 when it can't play.
 */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^\d{1,15}$/.test(id)) return new Response("bad id", { status: 400 });
  try {
    const location = await findAudio(id);
    if (!location) return new Response("not available", { status: 404 });
    // The address expires, so never cache the redirect.
    return new Response(null, {
      status: 302,
      headers: { Location: location, "Cache-Control": "no-store" },
    });
  } catch {
    return new Response("audio failed", { status: 502 });
  }
}
