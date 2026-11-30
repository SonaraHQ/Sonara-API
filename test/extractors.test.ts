import { extractId } from "@/utils/extractors.js";
import { describe, expect, it } from "vitest";

const PLAYLIST_ID = "7epfU4cGVZ1xHWQbQJl7km";
const TRACK_ID = "4uLU6hMCjMI75M1A2tKUQC";

describe("extractId for a playlist", () => {
	it.each([
		[PLAYLIST_ID],
		[`https://open.spotify.com/playlist/${PLAYLIST_ID}`],
		[`https://open.spotify.com/playlist/${PLAYLIST_ID}?si=abc123`],
		[`https://open.spotify.com/intl-fr/playlist/${PLAYLIST_ID}/`],
		[`spotify:playlist:${PLAYLIST_ID}`],
		[`${PLAYLIST_ID}&limit=5`],
		[`  ${PLAYLIST_ID}#fragment `],
		[encodeURIComponent(`https://open.spotify.com/playlist/${PLAYLIST_ID}`)],
	])("extracts the id from %s", (input) => {
		expect(extractId(input, "playlist")).toBe(PLAYLIST_ID);
	});

	it("does not take a track URL for a playlist", () => {
		expect(extractId(`https://open.spotify.com/track/${TRACK_ID}`, "playlist")).toBe(`https://open.spotify.com/track/${TRACK_ID}`);
	});
});

describe("extractId for a track", () => {
	it.each([[TRACK_ID], [`https://open.spotify.com/track/${TRACK_ID}?si=x`], [`spotify:track:${TRACK_ID}`]])("extracts the id from %s", (input) => {
		expect(extractId(input, "track")).toBe(TRACK_ID);
	});

	it("returns unparsable input unchanged", () => {
		expect(extractId("not an id", "track")).toBe("not an id");
		expect(extractId("", "track")).toBe("");
	});
});
