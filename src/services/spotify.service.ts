import type {
	PartnerRecommendationsResponse,
	RecommendationsResponse,
	PartnerPlaylistResponse,
	SpotifyCanvasResponse,
	PartnerCanvasResponse,
	PartnerArtistResponse,
	PartnerSearchResponse,
	SpotifySearchResponse,
	PartnerAlbumResponse,
	SpotifyAPIRequest,
	SpotifyTopTracks,
	SpotifyFullAlbum,
	SpotifyPlaylist,
	PartnerErrors,
	SpotifyTrack,
} from "@/types/spotify.js";
import { transformRecommendationsResponse, transformTopTracksResponse, transformPlaylistResponse, transformSearchResponse, transformAlbumResponse } from "@/utils/transformers.js";
import { invalidateAccessTokenCache, getAccessToken } from "@/services/token.service.js";
import { encodeTrackMetadataRequest, readTrackIsrcs } from "@/utils/extended-metadata.js";
import { Cache } from "@/services/cache.service.js";
import { fetchWithRetry, upstreamError } from "@/utils/http.js";
import { isDynamicPlaylist } from "@/utils/playlists.js";
import { desktopUserAgent } from "@/utils/user-agent.js";
import { HTTPException } from "hono/http-exception";
import type { CacheEntry } from "@/types/cache.js";
import { config, HOUR } from "@/config/env.js";
import { tokenHandler } from "@/token/index.js";
import { logs } from "@/utils/logger.js";

const SPOTIFY_API_BASE = "https://api-partner.spotify.com/pathfinder/v2/query";
const EXTENDED_METADATA_URL = "https://spclient.wg.spotify.com/extended-metadata/v0/extended-metadata";
const WEB_PLAYER_CDN = "https://open.spotifycdn.com/cdn/build/web-player/";
const HASH_REFRESH_INTERVAL_MS = 10 * 60_000;
/* Lazy chunks of the web player holding queries the main bundle lacks: search and recommendations */
const HASH_CHUNKS = ["xpui-routes-search", "xpui-routes-track-v2"];

// Partner API (undocumented) max page size, Spotify rejects anything above
const PLAYLIST_PAGE_SIZE = 5_000;
const MAX_PLAYLIST_TRACKS = 10_000;
export const MAX_RECOMMENDATIONS = 100;
export const MAX_SEARCH_RESULTS = 50;
const MAX_ALBUM_TRACKS = 1_000;
const ISRC_BATCH_SIZE = 500;
// Mixes and radios change often: memory only, short lifetime
const DYNAMIC_TTL_MS = HOUR;

const playlistCache = new Cache<SpotifyPlaylist>("playlists");
const playlistFullCache = new Cache<SpotifyPlaylist>("playlists-full");
// Recommendations are fetched once at MAX_RECOMMENDATIONS: Spotify returns the same ranking
// for any limit, so each `limit` is a prefix of it and is served from a memory-only slice
const recommendationsCache = new Cache<RecommendationsResponse>("recommendations");
const recommendationsSliceCache = new Cache<RecommendationsResponse>("recommendations-slices", { disk: false });
const albumCache = new Cache<SpotifyFullAlbum>("albums");
const topTracksCache = new Cache<SpotifyTopTracks>("top-tracks");
const searchCache = new Cache<SpotifySearchResponse>("search", { disk: false });
const canvasCache = new Cache<SpotifyCanvasResponse>("canvas");

const hashes: Record<string, string> = config.hashes;
let hashRefresh: Promise<void> | undefined,
	lastHashRefresh = 0;

function cacheOptions(playlist: SpotifyPlaylist) {
	return isDynamicPlaylist(playlist) ? { ttl: DYNAMIC_TTL_MS, persist: false } : {};
}

function graphqlErrors(response: PartnerErrors): string | undefined {
	return response.errors?.length ? response.errors.map((error) => error.message ?? "unknown error").join(", ") : undefined;
}

/* Spotify answers 412 to a rotated hash: the hashes are read again from the web player bundle, one refresh at a time and at most every HASH_REFRESH_INTERVAL_MS */
async function refreshHash(operationName: string, rejected: string): Promise<boolean> {
	if (!hashRefresh && Date.now() - lastHashRefresh > HASH_REFRESH_INTERVAL_MS) {
		lastHashRefresh = Date.now();
		hashRefresh = (async () => {
			const label = "Spotify web player",
				init = { headers: { "User-Agent": desktopUserAgent() } },
				bundle = (await (await fetchWithRetry(label, "https://open.spotify.com/", init)).text()).match(/web-player\/(web-player\.[0-9a-f]+\.js)/);
			if (!bundle) throw new Error("web player bundle not found");

			const main = await (await fetchWithRetry(label, `${WEB_PLAYER_CDN}${bundle[1]}`, init)).text();
			let source = main;
			for (const route of HASH_CHUNKS) {
				const id = main.match(new RegExp(`(\\d+):"${route}"`)),
					chunk = id && main.match(new RegExp(`\\b${id[1]}:"([0-9a-f]{8})"`));
				if (chunk) source += await (await fetchWithRetry(label, `${WEB_PLAYER_CDN}${route}.${chunk[1]}.js`, init)).text();
			}

			for (const [, name, hash] of source.matchAll(/"(\w+)","query","([0-9a-f]{64})"/g)) {
				if (!name || !hash || !Object.hasOwn(hashes, name) || hashes[name] === hash) continue;
				hashes[name] = hash;
				logs("info", `Spotify ${name} hash updated -> ${hash}`);
			}
		})()
			.catch((err) => logs("warn", "Failed to refresh the Spotify query hashes", err))
			.finally(() => {
				hashRefresh = undefined;
			});
	}

	await hashRefresh;
	return hashes[operationName] !== rejected;
}

// Partner API call, retried once with a fresh token on 401 and once with a fresh hash on 412. `account` sends the logged-in SPOTIFY_SP_DC token
async function partnerQuery<TResponse extends PartnerErrors & { data?: unknown }>(
	operationName: keyof typeof config.hashes,
	variables: object,
	account = false,
): Promise<TResponse> {
	const label = `Spotify API ${operationName}`;
	const send = async () => {
		const token = account ? (await tokenHandler.getAccountToken()).accessToken : await getAccessToken(),
			sha256Hash = config.hashes[operationName],
			payload: SpotifyAPIRequest = { variables, operationName, extensions: { persistedQuery: { version: 1, sha256Hash } } };
		const response = await fetchWithRetry(label, SPOTIFY_API_BASE, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${token}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify(payload),
		});
		return { token, sha256Hash, response };
	};

	let sent = await send();
	if (sent.response.status === 401) {
		if (account) tokenHandler.invalidateAccount(sent.token);
		else invalidateAccessTokenCache(sent.token);
		sent = await send();
	}
	if (sent.response.status === 412 && (await refreshHash(operationName, sent.sha256Hash))) sent = await send();

	const response = sent.response;
	if (!response.ok) throw await upstreamError(label, response);

	const json: TResponse = JSON.parse(await response.text());
	// No data at all (e.g. outdated persisted query hash): fail instead of caching an empty result
	const errors = graphqlErrors(json);
	if (errors && !json.data) throw new HTTPException(502, { message: `${label} -> ${errors}` });
	return json;
}

/* The partner API carries no ISRC and the Web API counts `GET /tracks?ids=` once per id against the app quota:
the Spotify clients' extended metadata gives up to ISRC_BATCH_SIZE ISRCs per request with the anonymous token. Returns false when a batch failed */
async function fillMissingIsrcs(tracks: SpotifyTrack[]): Promise<boolean> {
	const missing = tracks.filter((track) => track.id && (!track.external_ids || !track.external_ids["isrc"]));
	const label = "Spotify extended metadata";

	for (let start = 0; start < missing.length; start += ISRC_BATCH_SIZE) {
		const batch = missing.slice(start, start + ISRC_BATCH_SIZE);
		const body = encodeTrackMetadataRequest(batch.map((track) => track.id));

		const send = async () => {
			const token = await getAccessToken();
			const response = await fetchWithRetry(label, EXTENDED_METADATA_URL, {
				method: "POST",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/protobuf",
					Accept: "application/protobuf",
				},
				body,
			});
			return { token, response };
		};

		try {
			let sent = await send();
			if (sent.response.status === 401) {
				invalidateAccessTokenCache(sent.token);
				sent = await send();
			}

			if (!sent.response.ok) throw await upstreamError(label, sent.response);

			const isrcs = readTrackIsrcs(new Uint8Array(await sent.response.arrayBuffer()));
			for (const track of batch) {
				const isrc = isrcs[track.id];
				if (isrc) track.external_ids = { ...track.external_ids, isrc };
			}
		} catch (err) {
			logs("warn", `${missing.length - start} tracks served without ISRC`, err);
			return false;
		}
	}

	return true;
}

async function loadPlaylist(playlistId: string): Promise<SpotifyPlaylist> {
	// Every page must carry content, otherwise the playlist would be cached empty or truncated
	const page = async (offset: number) => {
		const response = await partnerQuery<PartnerPlaylistResponse>("fetchPlaylist", {
			uri: `spotify:playlist:${playlistId}`,
			enableWatchFeedEntrypoint: false,
			limit: PLAYLIST_PAGE_SIZE,
			offset,
		});

		const playlist = response.data?.playlistV2;
		if (playlist?.content) return { response, content: playlist.content };

		const errors = graphqlErrors(response);
		if (errors) throw new HTTPException(502, { message: `Spotify API fetchPlaylist -> ${errors}` });
		throw new HTTPException(404, { message: `Playlist not found or private -> ${playlistId}${playlist?.__typename ? ` (${playlist.__typename})` : ""}` });
	};

	const { response: first, content } = await page(0);
	const total = Math.min(content.totalCount ?? 0, MAX_PLAYLIST_TRACKS);
	// Step on what Spotify actually returned, in case it caps the page below PLAYLIST_PAGE_SIZE
	const step = content.items?.length || PLAYLIST_PAGE_SIZE;

	const offsets: number[] = [];
	for (let offset = step; offset < total; offset += step) offsets.push(offset);

	const rest = await Promise.all(offsets.map(page));
	if (content.items) for (const next of rest) content.items.push(...(next.content.items ?? []));

	return transformPlaylistResponse(first);
}

export async function fetchPlaylist(playlistId: string): Promise<CacheEntry> {
	return playlistCache.getOrLoad(playlistId, async () => {
		const playlist = await loadPlaylist(playlistId);
		return { value: playlist, ...cacheOptions(playlist) };
	});
}

export async function fetchPlaylistFull(playlistId: string): Promise<CacheEntry> {
	return playlistFullCache.getOrLoad(playlistId, async () => {
		const playlist = playlistCache.value(await fetchPlaylist(playlistId));

		const tracks: SpotifyTrack[] = [];
		for (const item of playlist.tracks.items) {
			if (item.track) tracks.push(item.track);
		}

		const complete = await fillMissingIsrcs(tracks);

		return complete ? { value: playlist, ...cacheOptions(playlist) } : { value: playlist, ttl: DYNAMIC_TTL_MS, persist: false };
	});
}

function sliceRecommendations(recommendations: RecommendationsResponse, limit: number): RecommendationsResponse {
	const tracks = recommendations.tracks.slice(0, limit);
	const size = tracks.length;
	return {
		seeds: recommendations.seeds.map((seed) => ({ ...seed, initialPoolSize: size, afterFilteringSize: size, afterRelinkingSize: size })),
		tracks,
	};
}

async function allRecommendations(trackId: string): Promise<RecommendationsResponse> {
	const entry = await recommendationsCache.getOrLoad(trackId, async () => {
		const data = await partnerQuery<PartnerRecommendationsResponse>("internalLinkRecommenderTrack", {
			uri: `spotify:track:${trackId}`,
			limit: MAX_RECOMMENDATIONS,
		});
		const recommendations = transformRecommendationsResponse(data, trackId);
		// Empty answers are usually transient: keep them out of the disk cache
		return { value: recommendations, persist: recommendations.tracks.length > 0 };
	});
	return recommendationsCache.value(entry);
}

export async function fetchRecommendations(trackId: string, limit = 5): Promise<CacheEntry> {
	return recommendationsSliceCache.getOrLoad(`light:${trackId}_${limit}`, async () => ({
		value: sliceRecommendations(await allRecommendations(trackId), limit),
	}));
}

export async function fetchRecommendationsFull(trackId: string, limit = 5): Promise<CacheEntry> {
	return recommendationsSliceCache.getOrLoad(`full:${trackId}_${limit}`, async () => {
		const recommendations = sliceRecommendations(await allRecommendations(trackId), limit);
		const complete = await fillMissingIsrcs(recommendations.tracks);

		return complete ? { value: recommendations } : { value: recommendations, ttl: DYNAMIC_TTL_MS };
	});
}

export async function fetchAlbum(albumId: string): Promise<CacheEntry> {
	return albumCache.getOrLoad(albumId, async () => {
		const album = transformAlbumResponse(
			await partnerQuery<PartnerAlbumResponse>("getAlbum", {
				uri: `spotify:album:${albumId}`,
				locale: "",
				offset: 0,
				limit: MAX_ALBUM_TRACKS,
			}),
		);
		if (!album) throw new HTTPException(404, { message: `Album not found -> ${albumId}` });
		return { value: album };
	});
}

export async function fetchArtistTopTracks(artistId: string): Promise<CacheEntry> {
	return topTracksCache.getOrLoad(artistId, async () => {
		const topTracks = transformTopTracksResponse(await partnerQuery<PartnerArtistResponse>("queryArtistOverview", { uri: `spotify:artist:${artistId}`, locale: "" }));
		if (!topTracks) throw new HTTPException(404, { message: `Artist not found -> ${artistId}` });
		return { value: topTracks, persist: topTracks.tracks.length > 0 };
	});
}

export async function searchTracks(query: string, limit: number, offset: number): Promise<CacheEntry> {
	return searchCache.getOrLoad(`${limit}_${offset}_${query}`, async () => {
		const data = await partnerQuery<PartnerSearchResponse>("searchTracks", {
			searchTerm: query,
			offset,
			limit,
		});
		return { value: transformSearchResponse(data, query, limit, offset), ttl: HOUR };
	});
}

export async function fetchCanvas(trackId: string): Promise<SpotifyCanvasResponse["canvas"]> {
	const entry = await canvasCache.getOrLoad(trackId, async () => {
		const data = await partnerQuery<PartnerCanvasResponse>("canvas", { trackUri: `spotify:track:${trackId}` }, true);
		const canvas = (data.data && data.data.trackUnion && data.data.trackUnion.canvas) || null;
		return canvas ? { value: { canvas } } : { value: { canvas }, ttl: HOUR, persist: false };
	});
	return canvasCache.value(entry).canvas;
}
