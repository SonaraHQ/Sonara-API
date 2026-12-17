import { tokenHandler } from "@/token/index.js";

export async function getAccessToken(): Promise<string> {
	return (await tokenHandler.getToken()).accessToken;
}

export function invalidateAccessTokenCache(accessToken: string) {
	tokenHandler.invalidate(accessToken);
}
