import {
	fetchRecommendationsFull,
	fetchArtistTopTracks,
	fetchRecommendations,
	fetchPlaylistFull,
	fetchPlaylist,
	searchTracks,
	fetchCanvas,
	fetchAlbum,
	MAX_RECOMMENDATIONS,
	MAX_SEARCH_RESULTS,
} from "@/services/spotify.service.js";
import { fetchLyrics, lyricsEnabled } from "@/services/lyrics.service.js";
import type { SpotifyKind } from "@/types/spotify.js";
import { extractId } from "@/utils/extractors.js";
import type { CacheEntry } from "@/types/cache.js";
import { tokenHandler } from "@/token/index.js";
import { etagMatches } from "@/utils/http.js";
import { Hono, type Context } from "hono";
import { config } from "@/config/env.js";

const ID_PATTERN = /^[A-Za-z0-9_-]{8,}$/;

// Cached JSON is sent as is, and a client that already has this version gets a 304
function sendEntry(c: Context, entry: CacheEntry): Response {
	c.header("ETag", entry.etag);
	if (etagMatches(c.req.header("if-none-match"), entry.etag)) return c.body(null, 304);

	c.header("Content-Type", "application/json; charset=UTF-8");
	return c.body(entry.body);
}

// Id from the `:id` path param or the `url` query param, or an error response
function resolveId(c: Context, kind: SpotifyKind): string | Response {
	const raw = c.req.param("id") ?? c.req.query("url");
	if (!raw) return c.json({ error: "Missing url parameter" }, 400);

	const id = extractId(raw, kind);
	if (!ID_PATTERN.test(id)) return c.json({ error: `Unable to parse ${kind} id`, id, raw }, 400);

	return id;
}

function resolveCredentials(c: Context): { clientId: string; clientSecret: string } | Response {
	const clientId = c.req.query("client_id") || c.req.header("x-client-id") || c.req.header("x-spotify-client-id");
	const clientSecret = c.req.query("client_secret") || c.req.header("x-client-secret") || c.req.header("x-spotify-client-secret");

	if (!clientId || !clientSecret) return c.json({ error: "client_id and client_secret are required in the request" }, 400);
	return { clientId, clientSecret };
}

function resolveLimit(c: Context, max = MAX_RECOMMENDATIONS, fallback = 5): number {
	const limit = Number.parseInt(c.req.query("limit") ?? "", 10);
	return Number.isFinite(limit) ? Math.min(Math.max(limit, 1), max) : fallback;
}

const router = new Hono();
router.get("/playlist/full/:id?", async (c) => {
	const id = resolveId(c, "playlist");
	if (id instanceof Response) return id;

	const credentials = resolveCredentials(c);
	if (credentials instanceof Response) return credentials;

	return sendEntry(c, await fetchPlaylistFull(id, credentials.clientId, credentials.clientSecret));
});

router.get("/playlist/:id?", async (c) => {
	const id = resolveId(c, "playlist");
	if (id instanceof Response) return id;

	return sendEntry(c, await fetchPlaylist(id));
});

router.get("/recommendations/full/:id?", async (c) => {
	const id = resolveId(c, "track");
	if (id instanceof Response) return id;

	const credentials = resolveCredentials(c);
	if (credentials instanceof Response) return credentials;

	return sendEntry(c, await fetchRecommendationsFull(id, resolveLimit(c), credentials.clientId, credentials.clientSecret));
});

router.get("/recommendations/:id?", async (c) => {
	const id = resolveId(c, "track");
	if (id instanceof Response) return id;

	return sendEntry(c, await fetchRecommendations(id, resolveLimit(c)));
});

router.get("/lyrics/:id?", async (c) => {
	const id = resolveId(c, "track");
	if (id instanceof Response) return id;

	if (!lyricsEnabled()) return c.json({ error: "Lyrics are disabled: set SPOTIFY_SP_DC" }, 503);

	const result = await fetchLyrics(id);
	return result.found ? c.json({ lyrics: result.lyrics }) : c.json({ error: "No lyrics found", id }, 404);
});

router.get("/album/:id?", async (c) => {
	const id = resolveId(c, "album");
	if (id instanceof Response) return id;

	return sendEntry(c, await fetchAlbum(id));
});

router.get("/artist/top-tracks/:id?", async (c) => {
	const id = resolveId(c, "artist");
	if (id instanceof Response) return id;

	return sendEntry(c, await fetchArtistTopTracks(id));
});

router.get("/search", async (c) => {
	const query = (c.req.query("q") ?? "").trim().toLowerCase();
	if (!query) return c.json({ error: "Missing q parameter" }, 400);

	return sendEntry(c, await searchTracks(query, resolveLimit(c, MAX_SEARCH_RESULTS, 10), Math.max(Number.parseInt(c.req.query("offset") ?? "", 10) || 0, 0)));
});

if (config.canvasEnabled)
	router.get("/canvas/:id?", async (c) => {
		const id = resolveId(c, "track");
		if (id instanceof Response) return id;

		if (!tokenHandler.hasAccount()) return c.json({ error: "Canvas needs a logged-in account: set SPOTIFY_SP_DC" }, 503);

		const canvas = await fetchCanvas(id);
		return canvas ? c.json({ canvas }) : c.json({ error: "No canvas found", id }, 404);
	});

export default router;
