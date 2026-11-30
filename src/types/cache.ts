export interface CacheEntry {
	body: string;
	etag: string;
}

export interface CacheOptions {
	disk?: boolean;
}

export interface SetOptions {
	ttl?: number;
	persist?: boolean;
}
