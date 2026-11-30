import type { BrowserContext } from "playwright";

export interface SpotifyToken {
	accessToken: string;
	accessTokenExpirationTimestampMs: number;
	clientId?: string;
	isAnonymous?: boolean;
	[key: string]: unknown;
}

export interface SpotifyClientToken extends SpotifyToken {
	raw: unknown;
	refreshAfterTimestampMs?: number;
}

export interface AnonymousTokens {
	access: SpotifyToken;
	client: SpotifyClientToken;
}

export interface TokenStatus {
	access: boolean;
	client: boolean;
	account?: boolean;
}

export interface WebApiTokenResponse {
	access_token: string;
	expires_in: number;
}

export type Cookies = Parameters<BrowserContext["addCookies"]>[0];
export type CaptureTarget = "access" | "client";
export type CaptureRequest = { targets: CaptureTarget[]; cookies: Cookies };
export type CaptureResult = { ok: true; version: string; responses: unknown[] } | { ok: false; error: string };
