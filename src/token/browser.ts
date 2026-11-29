import type { CaptureRequest, CaptureResult, CaptureTarget, Cookies } from "@/token/capture.js";
import type { SpotifyToken, SpotifyClientToken, ClientTokenResponse } from "@/types/token.js";
import { type ChildProcess, fork } from "node:child_process";
import { setChromeVersion } from "@/utils/user-agent.js";
import { Semaphore } from "@/utils/semaphore.js";
import { logs } from "@/utils/logger.js";

// Above the launch, navigation and capture timeouts of the worker: only reached if it hangs
const WORKER_TIMEOUT_MS = 90_000;
// capture.ts under tsx (pnpm dev), which needs its loader flags passed on. Once built, the worker
// gets none of the parent's flags: an inherited --inspect or heap size would break or bloat it
const FROM_SOURCE = import.meta.url.endsWith(".ts");
const WORKER = new URL(`./capture${FROM_SOURCE ? ".ts" : ".js"}`, import.meta.url);
const WORKER_EXEC_ARGV = FROM_SOURCE ? process.execArgv : [];

export class SpotifyBrowser {
	private lock = new Semaphore();
	private worker: ChildProcess | undefined;

	// Runs the capture in a short-lived child process: neither Playwright nor Chromium stay in memory between refreshes
	private async capture(label: string, targets: CaptureTarget[], cookies: Cookies = []): Promise<unknown[]> {
		const release = await this.lock.acquire();
		try {
			const result = await this.runWorker({ targets, cookies });
			if (!result.ok) throw new Error(result.error);
			setChromeVersion(result.version);
			return result.responses;
		} catch (error) {
			logs("error", `Failed to fetch ${label}: ${error}`);
			throw error;
		} finally {
			release();
		}
	}

	private runWorker(request: CaptureRequest): Promise<CaptureResult> {
		return new Promise((resolve, reject) => {
			const worker = fork(WORKER, { execArgv: WORKER_EXEC_ARGV });
			this.worker = worker;
			let settled = false;

			const settle = (finish: () => void) => {
				if (settled) return;
				settled = true;
				clearTimeout(timer);
				finish();
			};
			// SIGTERM lets Playwright close Chromium before the worker exits
			const timer = setTimeout(() => {
				worker.kill();
				settle(() => reject(new Error(`Token worker timed out after ${WORKER_TIMEOUT_MS}ms`)));
			}, WORKER_TIMEOUT_MS);

			worker.once("message", (result: CaptureResult) => settle(() => resolve(result)));
			worker.once("error", (error) => settle(() => reject(error)));
			worker.once("exit", (code, signal) => {
				if (this.worker === worker) this.worker = undefined;
				settle(() => reject(new Error(`Token worker exited before answering (${signal ?? `code ${code}`})`)));
			});
			worker.send(request);
		});
	}

	// One page load yields both anonymous tokens
	public async fetchAnonymousTokens(): Promise<{ access: SpotifyToken; client: SpotifyClientToken }> {
		const [access, client] = await this.capture("anonymous tokens", ["access", "client"]);
		return { access: toAccessToken(access as SpotifyToken), client: toClientToken(client as ClientTokenResponse) };
	}

	// Logs the web player in with the account's sp_dc cookie, so the token can read lyrics
	public async fetchAccountToken(spDc: string): Promise<SpotifyToken> {
		const [json] = await this.capture(
			"account token",
			["access"],
			[{ name: "sp_dc", value: spDc, domain: ".spotify.com", path: "/", httpOnly: true, secure: true, sameSite: "Lax" }],
		);
		const token = toAccessToken(json as SpotifyToken);
		if (token.isAnonymous !== false) throw new Error("Spotify returned an anonymous token: SPOTIFY_SP_DC is missing, invalid or expired");
		return token;
	}

	// A fetch still running on shutdown would leave its worker and Chromium behind
	public async close(): Promise<void> {
		this.worker?.kill();
	}
}

function toAccessToken(json: SpotifyToken): SpotifyToken {
	delete json._notes;
	return json;
}

function toClientToken(json: ClientTokenResponse): SpotifyClientToken {
	if (!json?.granted_token) throw new Error("Missing granted_token in client token response");

	const granted = json.granted_token;
	const now = Date.now();

	return {
		raw: json,
		accessToken: granted.token,
		accessTokenExpirationTimestampMs: now + Number(granted.expires_after_seconds) * 1000,
		refreshAfterTimestampMs: granted.refresh_after_seconds ? now + Number(granted.refresh_after_seconds) * 1000 : undefined,
	};
}
