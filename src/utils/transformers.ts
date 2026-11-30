import type {
	PartnerRecommendationsResponse,
	RecommendationsResponse,
	PartnerArtistResponse,
	PartnerSearchResponse,
	SpotifySearchResponse,
	PartnerAlbumResponse,
	SpotifyTopTracks,
	SpotifyFullAlbum,
	MappedTrack,
	PartnerArtist,
	PartnerImage,
	PartnerPlaylistItem,
	PartnerPlaylistResponse,
	PartnerTrackData,
	PartnerUser,
	SpotifyArtist,
	SpotifyImage,
	SpotifyPlaylist,
	SpotifyPlaylistTrackItem,
	SpotifyTrack,
	SpotifyUser,
} from "@/types/spotify.js";

// "spotify:track:abc" -> "abc"
function idFromUri(uri?: string): string | undefined {
	return uri?.split(":")[2];
}

function mapImages(images: unknown): SpotifyImage[] {
	return (Array.isArray(images) ? images : []).map((img: PartnerImage) => ({
		url: img.url ?? "",
		width: img.width ?? null,
		height: img.height ?? null,
	}));
}

function mapArtist(artist: PartnerArtist): SpotifyArtist {
	const id = idFromUri(artist.uri);
	return {
		external_urls: { spotify: `https://open.spotify.com/artist/${id}` },
		href: `https://api.spotify.com/v1/artists/${id}`,
		id: id ?? "",
		name: artist.profile?.name ?? "",
		type: "artist",
		uri: artist.uri ?? "",
	};
}

function mapUser(user: PartnerUser | null | undefined): SpotifyUser {
	const data = user?.data;
	const id = data?.username ?? idFromUri(data?.uri);
	return {
		display_name: data?.name ?? null,
		external_urls: { spotify: id ? `https://open.spotify.com/user/${id}` : "" },
		href: id ? `https://api.spotify.com/v1/users/${id}` : null,
		id: id ?? null,
		type: "user",
		uri: data?.uri ?? null,
	};
}

// Track fields shared by playlists and recommendations
function mapTrack(trackData: PartnerTrackData): MappedTrack {
	const album = trackData.albumOfTrack;
	const artists = (trackData.artists?.items ?? []).map(mapArtist);
	const albumId = idFromUri(album?.uri) ?? "";
	const trackId = idFromUri(trackData.uri) ?? "";
	const duration = trackData.trackDuration ?? trackData.duration;

	return {
		artists,
		album: {
			album_type: "album",
			artists,
			external_urls: { spotify: `https://open.spotify.com/album/${albumId}` },
			href: `https://api.spotify.com/v1/albums/${albumId}`,
			id: albumId,
			images: mapImages(album?.coverArt?.sources),
			name: album?.name ?? "",
			release_date: null,
			total_tracks: null,
			type: "album",
			uri: album?.uri ?? "",
		},
		track: {
			disc_number: trackData.discNumber,
			duration_ms: duration && duration.totalMilliseconds,
			explicit: trackData.contentRating?.label !== "NONE",
			external_urls: { spotify: `https://open.spotify.com/track/${trackId}` },
			href: `https://api.spotify.com/v1/tracks/${trackId}`,
			id: trackId,
			is_local: false,
			name: trackData.name ?? "",
			popularity: null,
			preview_url: null,
			track_number: trackData.trackNumber,
			type: "track",
			uri: trackData.uri ?? "",
		},
	};
}

function mapPlaylistItem(item: PartnerPlaylistItem): SpotifyPlaylistTrackItem | null {
	const trackData = item.itemV2?.data;
	if (trackData?.__typename !== "Track") return null;

	const { artists, album, track } = mapTrack(trackData);

	return {
		added_at: item.addedAt?.isoString ?? item.added_at ?? null,
		added_by: item.addedBy?.data ? mapUser(item.addedBy) : null,
		is_local: false,
		primary_color: null,
		track: { ...track, album: { ...album, release_date_precision: "day" }, artists },
		video_thumbnail: { url: null },
	};
}

export function transformPlaylistResponse(data: PartnerPlaylistResponse): SpotifyPlaylist {
	const playlistData = data?.data?.playlistV2;
	const rawItems = playlistData?.content?.items;
	const contentItems = Array.isArray(rawItems) ? rawItems : rawItems ? [rawItems] : [];

	const items: SpotifyPlaylistTrackItem[] = [];
	for (const item of contentItems) {
		const mapped = mapPlaylistItem(item);
		if (mapped) items.push(mapped);
	}

	const playlistId = idFromUri(playlistData?.uri) ?? "";

	return {
		collaborative: !!(playlistData?.collaborative ?? false),
		description: playlistData?.description ?? null,
		external_urls: { spotify: `https://open.spotify.com/playlist/${playlistId}` },
		followers: { href: null, total: playlistData?.followers?.total ?? null },
		href: `https://api.spotify.com/v1/playlists/${playlistId}`,
		id: playlistId,
		images: mapImages(playlistData?.images),
		name: playlistData?.name ?? "",
		owner: mapUser(playlistData?.ownerV2),
		primary_color: null,
		public: playlistData?.public ?? null,
		snapshot_id: playlistData?.snapshotId ?? null,
		tracks: {
			href: `https://api.spotify.com/v1/playlists/${playlistId}/tracks?offset=0&limit=${items.length}`,
			items,
			limit: items.length,
			next: null,
			offset: 0,
			previous: null,
			total: items.length,
		},
		type: "playlist",
		uri: playlistData?.uri ?? `spotify:playlist:${playlistId}`,
	};
}

function mapFullTrack(trackData: PartnerTrackData): SpotifyTrack {
	const { artists, album, track } = mapTrack(trackData);

	return {
		...track,
		album: { ...album, available_markets: [], release_date_precision: "year" },
		artists,
		available_markets: [],
		external_ids: {},
		is_playable: trackData.playability?.playable || false,
	};
}

export function transformRecommendationsResponse(data: PartnerRecommendationsResponse, seedTrackId: string): RecommendationsResponse {
	const recommendations = data?.data?.internalLinkRecommenderTrack?.items ?? data?.data?.seoRecommendedTrack?.items;
	if (!recommendations) return { seeds: [], tracks: [] };

	const tracks: SpotifyTrack[] = [];
	for (const item of recommendations) {
		const trackData = item.content?.data ?? item.data;
		if (trackData?.__typename === "Track") tracks.push(mapFullTrack(trackData));
	}

	return {
		seeds: [
			{
				afterFilteringSize: tracks.length,
				afterRelinkingSize: tracks.length,
				href: `https://api.spotify.com/v1/tracks/${seedTrackId}`,
				id: seedTrackId,
				initialPoolSize: tracks.length,
				type: "track",
			},
		],
		tracks,
	};
}

export function transformAlbumResponse(data: PartnerAlbumResponse): SpotifyFullAlbum | null {
	const album = data.data && data.data.albumUnion;
	if (!album || album.__typename !== "Album") return null;

	const id = idFromUri(album.uri) ?? "",
		isoDate = album.date && album.date.isoString,
		precision = album.date && album.date.precision,
		tracks = album.tracksV2,
		items: Omit<SpotifyTrack, "album">[] = [];

	for (const item of (tracks && tracks.items) || []) {
		if (!item.track) continue;
		const { artists, track } = mapTrack(item.track);
		items.push({ ...track, artists });
	}

	return {
		album_type: album.type === "COMPILATION" ? "compilation" : album.type === "SINGLE" || album.type === "EP" ? "single" : "album",
		artists: ((album.artists && album.artists.items) || []).map(mapArtist),
		external_urls: { spotify: `https://open.spotify.com/album/${id}` },
		href: `https://api.spotify.com/v1/albums/${id}`,
		id,
		images: mapImages(album.coverArt && album.coverArt.sources),
		label: album.label || null,
		name: album.name ?? "",
		release_date: isoDate ? isoDate.slice(0, precision === "YEAR" ? 4 : precision === "MONTH" ? 7 : 10) : null,
		release_date_precision: !isoDate ? null : precision === "YEAR" ? "year" : precision === "MONTH" ? "month" : "day",
		total_tracks: (tracks && tracks.totalCount) ?? items.length,
		tracks: {
			href: `https://api.spotify.com/v1/albums/${id}/tracks?offset=0&limit=${items.length}`,
			items,
			limit: items.length,
			next: null,
			offset: 0,
			previous: null,
			total: items.length,
		},
		type: "album",
		uri: album.uri ?? `spotify:album:${id}`,
	};
}

export function transformTopTracksResponse(data: PartnerArtistResponse): SpotifyTopTracks | null {
	const artist = data.data && data.data.artistUnion;
	if (!artist || artist.__typename !== "Artist") return null;

	const tracks: SpotifyTrack[] = [],
		topTracks = artist.discography && artist.discography.topTracks;
	for (const item of (topTracks && topTracks.items) || []) if (item.track) tracks.push(mapFullTrack(item.track));

	return { tracks };
}

export function transformSearchResponse(data: PartnerSearchResponse, query: string, limit: number, offset: number): SpotifySearchResponse {
	const results = data.data && data.data.searchV2 && data.data.searchV2.tracksV2,
		items: SpotifyTrack[] = [];
	for (const result of (results && results.items) || []) {
		const trackData = result.item && result.item.data;
		if (trackData && trackData.__typename === "Track") items.push(mapFullTrack(trackData));
	}

	const total = (results && results.totalCount) ?? items.length,
		href = `https://api.spotify.com/v1/search?query=${encodeURIComponent(query)}&type=track&limit=${limit}&offset=`;

	return {
		tracks: {
			href: `${href}${offset}`,
			items,
			limit,
			next: offset + limit < total ? `${href}${offset + limit}` : null,
			offset,
			previous: offset > 0 ? `${href}${Math.max(offset - limit, 0)}` : null,
			total,
		},
	};
}
