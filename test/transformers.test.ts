import { transformRecommendationsResponse, transformTopTracksResponse, transformPlaylistResponse, transformSearchResponse, transformAlbumResponse } from "@/utils/transformers.js";
import type { PartnerPlaylistResponse, PartnerRecommendationsResponse, PartnerTrackData } from "@/types/spotify.js";
import { describe, expect, it } from "vitest";

const track = (id: string): PartnerTrackData => ({
	__typename: "Track",
	uri: `spotify:track:${id}`,
	name: `Song ${id}`,
	discNumber: 1,
	trackNumber: 2,
	trackDuration: { totalMilliseconds: 180_000 },
	contentRating: { label: "EXPLICIT" },
	playability: { playable: true },
	artists: { items: [{ uri: "spotify:artist:artist1", profile: { name: "Artist" } }] },
	albumOfTrack: { uri: "spotify:album:album1", name: "Album", coverArt: { sources: [{ url: "https://i.scdn.co/cover", width: 640, height: 640 }] } },
});

describe("transformPlaylistResponse", () => {
	const response: PartnerPlaylistResponse = {
		data: {
			playlistV2: {
				__typename: "Playlist",
				uri: "spotify:playlist:playlist1",
				name: "My playlist",
				description: "A description",
				images: [{ url: "https://i.scdn.co/playlist" }],
				ownerV2: { data: { __typename: "User", name: "Owner", uri: "spotify:user:owner1", username: "owner1" } },
				followers: { total: 42 },
				content: {
					totalCount: 3,
					items: [
						{
							addedAt: { isoString: "2026-01-01T00:00:00Z" },
							addedBy: { data: { __typename: "User", name: "Adder", uri: "spotify:user:adder1", username: "adder1" } },
							itemV2: { data: track("track1") },
						},
						{ itemV2: { data: { __typename: "Episode", uri: "spotify:episode:episode1" } } },
						{ addedBy: null, itemV2: { data: track("track2") } },
					],
				},
			},
		},
	};

	const playlist = transformPlaylistResponse(response);

	it("maps the playlist metadata to the Web API shape", () => {
		expect(playlist).toMatchObject({
			id: "playlist1",
			name: "My playlist",
			description: "A description",
			type: "playlist",
			uri: "spotify:playlist:playlist1",
			external_urls: { spotify: "https://open.spotify.com/playlist/playlist1" },
			followers: { total: 42 },
			owner: {
				id: "owner1",
				display_name: "Owner",
				uri: "spotify:user:owner1",
				href: "https://api.spotify.com/v1/users/owner1",
				external_urls: { spotify: "https://open.spotify.com/user/owner1" },
			},
			images: [{ url: "https://i.scdn.co/playlist", width: null, height: null }],
		});
	});

	it("keeps only tracks, in order, without pagination", () => {
		expect(playlist.tracks.items.map((item) => item.track?.id)).toEqual(["track1", "track2"]);
		expect(playlist.tracks).toMatchObject({ total: 2, offset: 0, next: null, previous: null });
	});

	it("maps the track fields", () => {
		const [first, second] = playlist.tracks.items;
		expect(first?.added_at).toBe("2026-01-01T00:00:00Z");
		expect(first?.added_by).toMatchObject({ id: "adder1", display_name: "Adder" });
		expect(second?.added_by).toBeNull();
		expect(first?.track).toMatchObject({
			name: "Song track1",
			duration_ms: 180_000,
			explicit: true,
			disc_number: 1,
			track_number: 2,
			popularity: null,
			artists: [{ id: "artist1", name: "Artist", type: "artist" }],
			album: { id: "album1", name: "Album", images: [{ url: "https://i.scdn.co/cover", width: 640, height: 640 }] },
		});
	});

	it("returns an empty playlist for an empty response", () => {
		expect(transformPlaylistResponse({}).tracks.items).toEqual([]);
	});
});

describe("transformRecommendationsResponse", () => {
	it("reads `internalLinkRecommenderTrack` items wrapped in `content`", () => {
		const response: PartnerRecommendationsResponse = {
			data: { internalLinkRecommenderTrack: { items: [{ content: { data: track("track1") } }, { content: { data: track("track2") } }] } },
		};
		const result = transformRecommendationsResponse(response, "seed1");

		expect(result.tracks.map((t) => t.id)).toEqual(["track1", "track2"]);
		expect(result.tracks[0]?.is_playable).toBe(true);
		expect(result.seeds).toEqual([
			{ id: "seed1", type: "track", href: "https://api.spotify.com/v1/tracks/seed1", initialPoolSize: 2, afterFilteringSize: 2, afterRelinkingSize: 2 },
		]);
	});

	it("falls back to `seoRecommendedTrack` items", () => {
		const response: PartnerRecommendationsResponse = { data: { seoRecommendedTrack: { items: [{ data: track("track3") }] } } };
		expect(transformRecommendationsResponse(response, "seed1").tracks.map((t) => t.id)).toEqual(["track3"]);
	});

	it("returns no seeds and no tracks without recommendations", () => {
		expect(transformRecommendationsResponse({}, "seed1")).toEqual({ seeds: [], tracks: [] });
	});
});

describe("transformAlbumResponse", () => {
	const { albumOfTrack, trackDuration, ...albumTrack } = track("track1");
	const album = transformAlbumResponse({
		data: {
			albumUnion: {
				__typename: "Album",
				uri: "spotify:album:album1",
				name: "Album",
				type: "EP",
				label: "Label",
				date: { isoString: "2001-03-12T00:00:00Z", precision: "YEAR" },
				artists: { items: [{ uri: "spotify:artist:artist1", profile: { name: "Artist" } }] },
				coverArt: { sources: [{ url: "https://i.scdn.co/cover", width: 640, height: 640 }] },
				tracksV2: { totalCount: 2, items: [{ track: { ...albumTrack, duration: { totalMilliseconds: 200_000 } } }, {}] },
			},
		},
	});

	it("maps the album to the Web API shape", () => {
		expect(album).toMatchObject({
			id: "album1",
			album_type: "single",
			label: "Label",
			release_date: "2001",
			release_date_precision: "year",
			total_tracks: 2,
			artists: [{ id: "artist1", name: "Artist" }],
			images: [{ url: "https://i.scdn.co/cover", width: 640, height: 640 }],
		});
	});

	it("reads the track duration from `duration` and leaves the album out of the tracks", () => {
		expect(album && album.tracks.items).toEqual([expect.objectContaining({ id: "track1", duration_ms: 200_000, artists: [expect.objectContaining({ id: "artist1" })] })]);
		expect(album && album.tracks.items[0]).not.toHaveProperty("album");
	});

	it("returns null for a missing album", () => {
		expect(transformAlbumResponse({ data: { albumUnion: { __typename: "NotFound" } } })).toBeNull();
	});
});

describe("transformTopTracksResponse", () => {
	it("maps the top tracks, which carry no __typename", () => {
		const { __typename, ...topTrack } = track("track1");
		const result = transformTopTracksResponse({ data: { artistUnion: { __typename: "Artist", discography: { topTracks: { items: [{ track: topTrack }] } } } } });
		expect(result && result.tracks.map((t) => t.id)).toEqual(["track1"]);
	});

	it("returns null for a missing artist", () => {
		expect(transformTopTracksResponse({ data: { artistUnion: { __typename: "NotFound" } } })).toBeNull();
	});
});

describe("transformSearchResponse", () => {
	const result = transformSearchResponse(
		{ data: { searchV2: { tracksV2: { totalCount: 25, items: [{ item: { data: track("track1") } }, { item: { data: { __typename: "RestrictedContent" } } }] } } } },
		"daft punk",
		10,
		10,
	);

	it("keeps only tracks", () => {
		expect(result.tracks.items.map((t) => t.id)).toEqual(["track1"]);
	});

	it("builds the paging links", () => {
		expect(result.tracks).toMatchObject({
			total: 25,
			limit: 10,
			offset: 10,
			next: "https://api.spotify.com/v1/search?query=daft%20punk&type=track&limit=10&offset=20",
			previous: "https://api.spotify.com/v1/search?query=daft%20punk&type=track&limit=10&offset=0",
		});
	});
});
