// Child process entry, forked by SpotifyBrowser for each token fetch: Playwright alone keeps ~55MB resident
// once imported, so the API process never loads it and this process exits as soon as the tokens are captured
import type { BrowserContext, LaunchOptions, Page, Response } from "playwright";
import { mobileUserAgent, setChromeVersion } from "@/utils/user-agent.js";
import { config } from "@/config/env.js";
import { chromium } from "playwright";

const LAUNCH_TIMEOUT_MS = 30_000;
const CAPTURE_TIMEOUT_MS = 15_000;

export type Cookies = Parameters<BrowserContext["addCookies"]>[0];
export type CaptureTarget = "access" | "client";
export type CaptureRequest = { targets: CaptureTarget[]; cookies: Cookies };
export type CaptureResult = { ok: true; version: string; responses: unknown[] } | { ok: false; error: string };

const MATCHERS: Record<CaptureTarget, (response: Response) => boolean> = {
	access: (response) => response.url().includes("/api/token"),
	client: (response) => response.url().includes("clienttoken.spotify.com/v1/clienttoken"),
};

const BLOCKED_TYPES = new Set(["image", "stylesheet", "font", "media", "websocket", "other"]);
const BLOCKED_PATTERNS = ["google-analytics", "doubleclick.net", "googletagmanager.com", "https://open.spotifycdn.com/cdn/images/", "https://encore.scdn.co/fonts/"];

const LAUNCH_OPTIONS: LaunchOptions = {
	headless: true,
	timeout: LAUNCH_TIMEOUT_MS,
	args: [
		"--disable-gpu",
		// No separate GPU process (~15MB less per launch on Linux), nothing is rendered anyway
		"--in-process-gpu",
		"--disable-software-rasterizer",
		"--disable-dev-shm-usage",
		"--disable-setuid-sandbox",
		"--no-sandbox",
		"--no-zygote",
		"--disable-extensions",
		"--disable-background-timer-throttling",
		"--disable-blink-features=AutomationControlled",
		"--disable-backgrounding-occluded-windows",
		"--disable-renderer-backgrounding",
		// Minimal window size to save RAM
		"--window-size=1,1",
	],
};

async function setupPage(page: Page): Promise<void> {
	await page.route("**/*", (route) => {
		const request = route.request();
		const url = request.url();

		if (BLOCKED_TYPES.has(request.resourceType()) || BLOCKED_PATTERNS.some((pattern) => url.includes(pattern))) return route.abort();
		return route.continue();
	});
}

// Loads open.spotify.com and returns the JSON of the first response matching each target, in the same order
async function capture({ targets, cookies }: CaptureRequest): Promise<CaptureResult> {
	const browser = await chromium.launch(config.browserPath ? { ...LAUNCH_OPTIONS, executablePath: config.browserPath } : LAUNCH_OPTIONS);
	try {
		const version = browser.version();
		setChromeVersion(version);
		const context = await browser.newContext({ userAgent: mobileUserAgent(), viewport: { width: 1, height: 1 } });
		if (cookies.length) await context.addCookies(cookies);
		const page = await context.newPage();
		await setupPage(page);

		// Listen before navigating so a fast response cannot be missed
		const captured = targets.map((target) => page.waitForResponse((r) => r.status() === 200 && MATCHERS[target](r), { timeout: CAPTURE_TIMEOUT_MS }));
		// Avoid unhandled rejections if goto() fails first
		for (const promise of captured) promise.catch(() => {});
		await page.goto("https://open.spotify.com/", { waitUntil: "domcontentloaded" });

		return { ok: true, version, responses: await Promise.all(captured.map(async (response) => (await response).json())) };
	} finally {
		await browser.close().catch(() => {});
	}
}

// The request comes over IPC rather than argv, so the sp_dc cookie never shows in the process list
process.once("message", async (request: CaptureRequest) => {
	let result: CaptureResult;
	try {
		result = await capture(request);
	} catch (error) {
		result = { ok: false, error: error instanceof Error ? error.message : String(error) };
	}
	process.send?.(result, () => process.exit(0));
});
