# Changelog

## 1.5.2

### Changed

- Dependencies updated: Hono 5.0.7, its Node.js server 2.2.0, lru-cache 11.6.8 and Playwright 1.66.1. Hono fixes three security issues, none of which affects this server.
- Playwright 1.66.1 comes with a new Chromium. Without Docker, run `pnpm install:browser` after the update, or the server gets no token.

### Development

- The README is shorter. `.env.example` explains every setting, and [docs.sonarahq.dev](https://docs.sonarahq.dev/sonara-api/install.html) has the details.
- TypeScript 7.1.2, Biome 2.6.12 and pnpm 12.31.0.

## 1.5.1

### Fixed

- A cached answer expires after its TTL even when it is read often. Each read restarted the timer in memory, so an entry in steady use never expired and kept serving old data.

### Development

- The CI also runs on `dev`, the branch contributions now start from.

## 1.5.0

### Changed

- `GET /playlist/full/:id` and `GET /recommendations/full/:id` no longer call the Web API. The ISRCs come from the extended metadata the Spotify clients read,
  up to 500 tracks per request with the anonymous token. `GET /tracks?ids=` counted once per id against the app quota, and a 178-track playlist spent 178 units:
  once the quota ran out, Spotify blocked the endpoint for about 24 hours and every full playlist failed.
- Spotify-made playlists (`37i9…`), which the Web API does not serve, now get their ISRCs too, and so do recommendations.
- The tracks of the full routes are the partner API tracks with `external_ids.isrc` added. Web API only fields (`popularity`, `release_date`, `available_markets`) are no longer filled.
- `X-Client-Id` / `X-Client-Secret` (or `client_id` / `client_secret`) are no longer needed on the full routes, and are ignored when sent.
- ISRCs written with dashes by Spotify (`GB-SMU-35-43664`) are sent without them (`GBSMU3543664`).
- When the extended metadata fails, the response goes out without ISRCs and stays in memory for one hour instead of being written to disk.

### Development

- Tests for the protobuf of the extended metadata, on a real answer.
- Dependencies updated: Hono 5.0.3, `@hono/node-server` 2.1.13, Biome 2.6.11, tsx 4.23.16.

## 1.4.0

### Added

- `GET /album/:id`: Web API album with all its tracks (up to 1,000), its label, release date and type.
- `GET /artist/top-tracks/:id`: the top tracks of an artist, as Web API tracks.
- `GET /search?q=`: track search as a Web API paging object, `limit` from 1 to 50 (default 10) and `offset`. Results stay in memory for 1 hour.
- `GET /canvas/:id`, off by default (`CANVAS_ENABLED`): the short looping video of a track, as `{ canvas: { uri, type, fileId, url } }`.
  Needs `SPOTIFY_SP_DC` (`503` without it), since Spotify sent no canvas to anonymous tokens. A track without a canvas answers `404`.
- `GET /metrics`, off by default (`METRICS_ENABLED`): requests, latency, cache hits, Spotify responses, token status and memory in Prometheus format.
  It sits behind `API_KEY` and the rate limit when they are set.
- When Spotify rotates a persisted query hash and answers `412`, the server reads the current hashes from the web player and replays the request.
  It tries at most once every 10 minutes, and the `SPOTIFY_*_HASH` variables stay as a fallback.
- New settings: `CANVAS_ENABLED`, `METRICS_ENABLED`, `SPOTIFY_ALBUM_HASH`, `SPOTIFY_ARTIST_HASH`, `SPOTIFY_SEARCH_HASH` and `SPOTIFY_CANVAS_HASH`.
- Album, top tracks and search accept `?url=` like the other routes, and send an `ETag` for `304` answers. `GET /` lists the new routes.

### Changed

- The tokens captured from the browser are validated: a malformed response fails with a clear error instead of an expiry of `NaN`.
- The README lists each route with its response and error codes, the metrics, the project layout and how the query hashes work.

### Development

- Stricter TypeScript settings (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, unused, return and override checks), and no type assertions left in the code.
- Shared types live in `src/types/`: Spotify objects and partner API responses, tokens, cache.
- Tests for the album, top tracks and search parsers.

## 1.3.4

### Added

- `compose.yaml` to run the Docker image with Docker Compose. It keeps the port, the cache folder and the bundled Chromium in place even with a `.env` written for a run without Docker.

### Changed

- Less memory at rest: the token fetch runs in a short-lived child process, so Playwright is no longer loaded in the API process between refreshes (Docker container at rest: 42MB, was 73MB).
- A token fetch uses a little less memory: Chromium runs its GPU work in the browser process instead of a separate one.
- `pnpm install:browser` installs only the Chromium headless shell, like the Docker image. Run it again after updating.
- Updated hono, @hono/node-server, Playwright, Biome, Vitest, pnpm and @types/node.

## 1.3.3

### Fixed

- Playlists return their owner again: Spotify moved it to `ownerV2`, so `owner` came back empty. `added_by` is filled again for the same reason, and `owner.href` now links to the Web API user.
- `added_at` is an ISO date string again instead of an `{ isoString }` object.

## 1.3.2

### Fixed

- The anonymous tokens are refreshed once they expire instead of three times in a row, like the account token in 1.3.1: Spotify hands back the same token until then.
- Requests in the last seconds of a token no longer relaunch Chromium one after another: the token is served until 2 seconds before it expires, then requests wait for its scheduled refresh. `/health` stays `ok` meanwhile.

## 1.3.1

### Fixed

- The account token (`SPOTIFY_SP_DC`) is refreshed once it expires instead of three times in a row: Spotify hands back the same token until then.
- The Docker image runs under `tini`, which reaps the Chromium processes left behind by token fetches.

### Changed

- The Docker image installs Chromium before copying the code, so a release no longer reinstalls it when dependencies did not change.

## 1.3.0

### Added

- Docker images for `amd64` and `arm64` published on GitHub Container Registry (`ghcr.io/sonarahq/sonara-api`) for every release.
- Dependabot updates and a security policy.

### Changed

- **Node.js 24 or later is now required** (was 22.18), to run on the current LTS line and its security fixes.
- The Docker image is based on `node:24-bookworm-slim` with the Chromium headless shell only (1.2GB, was 3.8GB with the full Playwright image).

### Upgrade notes

- Without Docker: update Node.js to 24 before `pnpm install`.

## 1.2.0

### Added

- Optional API key (`API_KEY`): sent as `Authorization: Bearer`, `X-API-Key` or `?key=`. `/health` stays public.
- Optional rate limit per IP (`RATE_LIMIT_PER_MINUTE`), with `TRUST_PROXY` to read the client IP behind a reverse proxy.
- `ETag` on playlist and recommendation responses, answered with `304 Not Modified` on `If-None-Match`.
- `CACHE_MEMORY_MAX_MB`: memory budget shared by all caches, the least recently used entries are evicted first.
- `SPOTIFY_MARKET`: country code for the `/full` routes, which drops the long `available_markets` lists.
- `SPOTIFY_PLAYLIST_HASH` / `SPOTIFY_RECOMMENDATIONS_HASH` to override the persisted query hashes when Spotify rotates them.
- Graceful shutdown: in-flight requests finish (up to 8s) before the process exits.
- Dockerfile based on the official Playwright image, with a healthcheck.
- Tests (Vitest), Biome config, `lint`/`format`/`test` scripts and a CI workflow.

### Changed

- Error responses keep their real status: 404 for a missing or private playlist, 401 for invalid credentials, 429, 502, 503, 504 (was always 500).
- Calls to Spotify time out after 15s and are retried up to 3 times on network errors, 429 (honoring `Retry-After`) and 5xx.
- Playlists are fetched by pages of 5,000 tracks (was 1,000).
- Recommendations are fetched once with `limit=100` and smaller limits are served from that result.
- Access and client tokens are captured from a single Chromium launch.
- The user agent sent to Spotify follows the bundled Chromium version.
- `/spotifytoken` and `/clienttoken` answer 503 with the reason when the token is unavailable (was `500 {}`).
- Dynamic playlists (kept 1h in memory only) are detected by Spotify's generated playlist ids and by whole words: "Remix" or "Mixtape" playlists are cached normally.
- The version shown on `/` is read from `package.json`.

### Fixed

- A missing or private playlist, or an outdated persisted query hash, was cached as an empty playlist for 24h.
- A request hanging on Spotify blocked every later request for the same resource.
- Concurrent requests for the same resource could both call Spotify.
- A late 401 could discard a freshly refreshed token and relaunch Chromium.
- A crash while writing the disk cache could leave a truncated file.

### Upgrade notes

- Run `pnpm build` again before restarting with PM2.
- The recommendation cache files of 1.1.0 (`<id>_<limit>.json`) are no longer read and get pruned after `CACHE_DISK_TTL_HOURS`.
