export interface SpotifyAPIRequest {
	variables: object;
	operationName: string;
	extensions: {
		persistedQuery: {
			version: number;
			sha256Hash: string;
		};
	};
}

export interface SpotifyExternalUrl {
	spotify: string;
}

export interface SpotifyImage {
	height?: number | null;
	width?: number | null;
	url: string;
}

export interface SpotifyArtist {
	external_urls: SpotifyExternalUrl;
	type: "artist";
	name: string;
	href: string;
	uri: string;
	id: string;
}

export interface SpotifyAlbum {
	album_type: string;
	artists?: SpotifyArtist[];
	available_markets?: string[];
	external_urls: SpotifyExternalUrl;
	href: string;
	id: string;
	images: SpotifyImage[];
	name: string;
	release_date: string | null;
	release_date_precision: "day" | "month" | "year" | null;
	total_tracks: number | null;
	type: "album";
	uri: string;
}

export interface SpotifyTrack {
	album: SpotifyAlbum;
	artists: SpotifyArtist[];
	available_markets?: string[];
	disc_number?: number | undefined;
	duration_ms?: number | undefined;
	explicit: boolean;
	external_ids?: Record<string, unknown>;
	external_urls: SpotifyExternalUrl;
	href: string;
	id: string;
	is_local: boolean;
	is_playable?: boolean;
	name: string;
	popularity: number | null;
	preview_url: string | null;
	track_number?: number | undefined;
	type: "track";
	uri: string;
}

export interface SpotifyUser {
	display_name?: string | null;
	external_urls?: SpotifyExternalUrl;
	href?: string | null;
	id?: string | null;
	type?: string | null;
	uri?: string | null;
}

export interface SpotifyPlaylistTrackItem {
	added_at?: string | null;
	added_by?: SpotifyUser | null;
	is_local?: boolean;
	primary_color?: string | null;
	track?: SpotifyTrack | null;
	video_thumbnail?: { url?: string | null };
}

export interface SpotifyPlaylist {
	collaborative: boolean;
	description: string | null;
	external_urls: SpotifyExternalUrl;
	followers: { href: string | null; total: number | null };
	href: string;
	id: string;
	images: SpotifyImage[];
	name: string;
	owner: SpotifyUser;
	primary_color?: string | null;
	public?: boolean | null;
	snapshot_id?: string | null;
	tracks: {
		href: string;
		items: SpotifyPlaylistTrackItem[];
		limit?: number;
		next?: string | null;
		offset?: number;
		previous?: string | null;
		total?: number;
	};
	type: "playlist";
	uri: string;
}

export interface SpotifyPaging<T> {
	href: string;
	items: T[];
	limit: number;
	next: string | null;
	offset: number;
	previous: string | null;
	total: number;
}

export interface SpotifyFullAlbum extends SpotifyAlbum {
	label: string | null;
	tracks: SpotifyPaging<Omit<SpotifyTrack, "album">>;
}

export interface SpotifySearchResponse {
	tracks: SpotifyPaging<SpotifyTrack>;
}

export interface SpotifyTopTracks {
	tracks: SpotifyTrack[];
}

export interface SpotifyCanvas {
	fileId?: string;
	type?: string;
	uri?: string;
	url?: string;
}

export interface RecommendationSeed {
	afterFilteringSize: number;
	afterRelinkingSize: number;
	href: string;
	id: string;
	initialPoolSize: number;
	type: "track";
}

export interface RecommendationsResponse {
	seeds: RecommendationSeed[];
	tracks: SpotifyTrack[];
}
export interface PartnerImage {
	url?: string;
	width?: number;
	height?: number;
}

export interface PartnerProfile {
	name?: string;
}

export interface PartnerArtist {
	uri?: string;
	profile?: PartnerProfile;
}

export interface PartnerAlbum {
	uri?: string;
	coverArt?: {
		sources?: PartnerImage[];
	};
	name?: string;
}

export interface PartnerContentRating {
	label?: string;
}

export interface PartnerTrackDuration {
	totalMilliseconds?: number;
}

export interface PartnerPlayability {
	playable?: boolean;
}

export interface PartnerArtistCollection {
	items?: PartnerArtist[];
}

export interface PartnerTrackData {
	__typename?: string;
	albumOfTrack?: PartnerAlbum;
	artists?: PartnerArtistCollection;
	discNumber?: number;
	trackDuration?: PartnerTrackDuration;
	duration?: PartnerTrackDuration;
	contentRating?: PartnerContentRating;
	uri?: string;
	name?: string;
	trackNumber?: number;
	playability?: PartnerPlayability;
}

export interface PartnerPlaylistItem {
	itemV2?: {
		data?: PartnerTrackData;
	};

	addedAt?: { isoString?: string };
	added_at?: string;
	// null on editorial playlists
	addedBy?: PartnerUser | null;
}

export interface PartnerUser {
	data?: {
		__typename?: string;
		name?: string;
		uri?: string;
		username?: string;
	};
}

// GraphQL errors, sent with a 200 (unknown persisted query hash, invalid variables...)
export interface PartnerErrors {
	errors?: { message?: string }[];
}

export interface PartnerPlaylistResponse extends PartnerErrors {
	data?: {
		playlistV2?: {
			// "Playlist", or an error type such as "GenericError" when the playlist is private or deleted
			__typename?: string;
			content?: {
				items?: PartnerPlaylistItem[];
				totalCount?: number;
			};
			uri?: string;
			name?: string;
			description?: string;
			images?: PartnerImage[];
			ownerV2?: PartnerUser;
			followers?: { total?: number };
			public?: boolean;
			snapshotId?: string;
			collaborative?: boolean;
		};
	};
}

export interface PartnerRecommendationItem {
	// Depending on the persisted query, items are `{ content: { data } }` or `{ data }`
	content?: {
		data?: PartnerTrackData;
	};
	data?: PartnerTrackData;
}

export interface PartnerRecommendationsResponse extends PartnerErrors {
	data?: {
		internalLinkRecommenderTrack?: {
			items?: PartnerRecommendationItem[];
		};
		// Returned instead of `internalLinkRecommenderTrack` by some persisted queries
		seoRecommendedTrack?: {
			items?: PartnerRecommendationItem[];
		};
	};
}

export interface PartnerAlbumResponse extends PartnerErrors {
	data?: {
		albumUnion?: {
			__typename?: string;
			artists?: PartnerArtistCollection;
			coverArt?: { sources?: PartnerImage[] };
			date?: { isoString?: string; precision?: string };
			label?: string;
			name?: string;
			tracksV2?: { items?: { track?: PartnerTrackData }[]; totalCount?: number };
			type?: string;
			uri?: string;
		};
	};
}

export interface PartnerArtistResponse extends PartnerErrors {
	data?: {
		artistUnion?: {
			__typename?: string;
			discography?: { topTracks?: { items?: { track?: PartnerTrackData }[] } };
		};
	};
}

export interface PartnerSearchResponse extends PartnerErrors {
	data?: {
		searchV2?: {
			tracksV2?: { items?: { item?: { data?: PartnerTrackData } }[]; totalCount?: number };
		};
	};
}

export interface PartnerCanvasResponse extends PartnerErrors {
	data?: {
		trackUnion?: { canvas?: SpotifyCanvas | null };
	};
}

export type SpotifyKind = "playlist" | "track" | "album" | "artist";

export interface MappedTrack {
	artists: SpotifyArtist[];
	album: Omit<SpotifyAlbum, "release_date_precision">;
	track: Omit<SpotifyTrack, "album" | "artists">;
}

export interface SpotifyCanvasResponse {
	canvas: SpotifyCanvas | null;
}

export interface LyricsResult {
	found: boolean;
	// Spotify's `lyrics` object: syncType, lines[{ startTimeMs, words, endTimeMs }], provider, providerDisplayName, language
	lyrics?: unknown;
}

export interface WebApiTracksResponse {
	tracks?: (SpotifyTrack | null)[];
}
