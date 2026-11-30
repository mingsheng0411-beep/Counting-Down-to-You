import { searchSongs } from "@/data/server/netease";

/** GET /api/music/search?q=… → { songs } */
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q")?.trim().slice(0, 60);
  if (!query) return Response.json({ songs: [] });
  try {
    const songs = await searchSongs(query);
    return Response.json(
      { songs },
      { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } },
    );
  } catch {
    return Response.json({ error: "search failed" }, { status: 502 });
  }
}
