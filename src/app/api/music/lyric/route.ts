import { getLyrics } from "@/data/server/netease";

/** GET /api/music/lyric?id=… → { lrc, translation } in LRC form */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^\d{1,15}$/.test(id)) {
    return Response.json({ error: "bad id" }, { status: 400 });
  }
  try {
    const lyrics = await getLyrics(id);
    return Response.json(lyrics, {
      headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" },
    });
  } catch {
    return Response.json({ error: "lyrics failed" }, { status: 502 });
  }
}
