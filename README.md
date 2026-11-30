# Sonara-API

[![CI](https://github.com/SonaraHQ/Sonara-API/actions/workflows/ci.yml/badge.svg)](https://github.com/SonaraHQ/Sonara-API/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Self-hosted Spotify resolver API: playlists, albums, artist top tracks, search, recommendations and lyrics,
with built-in anonymous token generation.

- **No developer account needed**: playlists (up to 10,000 tracks), albums, search and recommendations run on anonymous tokens.
- **Web API compatible** responses, with optional full track details through your own Spotify app credentials.
- **Token endpoint for [LavaSrc](https://github.com/topi314/LavaSrc)/Lavalink**, refreshed in the background.
- **Built to be exposed**: memory and disk cache, retries, optional API key, rate limit and Prometheus metrics, Docker image.

## Quick start

Requires Node.js 24 or later. [nvm](https://github.com/nvm-sh/nvm) ([nvm-windows](https://github.com/coreybutler/nvm-windows) on Windows)
installs and switches Node.js versions: `nvm install 24`.

```bash
corepack enable        # installs the pnpm version set in package.json
pnpm install
pnpm install:browser   # Chromium headless shell, fetches the tokens
cp .env.example .env
pnpm build && pnpm start:prod
```

The API listens on `http://localhost:1500`. With PM2: `pm2 start ecosystem.config.cjs`.

On Linux, Chromium needs system libraries. If the token fetch fails on a fresh server, install them with
`npx playwright install-deps chromium` (as root).

### Updating

```bash
git pull
pnpm install --frozen-lockfile
pnpm install:browser
pnpm build
pm2 restart Sonara-API
```

Run `pnpm install:browser` after each update: a new Playwright version needs its own Chromium build,
and without it the server can't fetch tokens.

### Docker

Images for `amd64` and `arm64` are published on GitHub Container Registry, with the matching Chromium inside:

```bash
docker run -d -p 1500:1500 --env-file .env -v sonara-cache:/app/cache ghcr.io/sonarahq/sonara-api:latest
```

With Docker Compose, copy [`compose.yaml`](compose.yaml) next to your `.env`, then `docker compose up -d`.

- Update: `docker compose pull && docker compose up -d`, or `docker pull` then recreate the container.
- Build it yourself: `docker build -t sonara-api .`

## Configuration

Every setting is optional. [`.env.example`](.env.example) explains each one.

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `1500` | HTTP port |
| `API_KEY` | unset | Require a key on every route except `/health` |
| `RATE_LIMIT_PER_MINUTE` | `0` | Requests per minute and per IP, `0` to disable |
| `TRUST_PROXY` | `false` | Read the client IP from proxy headers, only behind a reverse proxy |
| `SPOTIFY_SP_DC` | unset | `sp_dc` cookie of a Spotify account, needed by `/lyrics` and `/canvas` |
| `SPOTIFY_MARKET` | unset | Country code for the `/full` routes, makes their responses lighter |
| `CANVAS_ENABLED` | `false` | Register `/canvas` |
| `METRICS_ENABLED` | `false` | Register `/metrics` |
| `CACHE_DIR` | `cache` | Disk cache folder |
| `CACHE_MEMORY_MAX_MB` | `200` | Memory cache size, all caches together |
| `CACHE_MEMORY_TTL_HOURS` | `12` | Memory cache lifetime |
| `CACHE_DISK_TTL_HOURS` | `24` | Disk cache lifetime, `0` = never expires |
| `BROWSER_PATH` | unset | Chromium executable to use instead of the one from `pnpm install:browser` |
| `SPOTIFY_*_HASH` | built in | Persisted query hashes, see [Persisted query hashes](#persisted-query-hashes) |

## API

| Route | Response |
| --- | --- |
| `GET /playlist/:id` | Web API [playlist](https://developer.spotify.com/documentation/web-api/reference/get-playlist) with all its tracks |
| `GET /playlist/full/:id` | Same, with full track details ¹ |
| `GET /album/:id` | Web API [album](https://developer.spotify.com/documentation/web-api/reference/get-an-album) with all its tracks |
| `GET /artist/top-tracks/:id` | `{ tracks }`, the artist's top [tracks](https://developer.spotify.com/documentation/web-api/reference/get-track) |
| `GET /search?q=&limit=10&offset=0` | `{ tracks }` page of a [search](https://developer.spotify.com/documentation/web-api/reference/search), `limit` from 1 to 50 |
| `GET /recommendations/:id?limit=5` | `{ seeds, tracks }` for a track, `limit` from 1 to 100 |
| `GET /recommendations/full/:id?limit=5` | Same, with full track details ¹ |
| `GET /lyrics/:id` | `{ lyrics }`, synced lines when Spotify has them ² |
| `GET /canvas/:id` | `{ canvas: { uri, type, fileId, url } }`, the short looping video of a track ² ³ |
| `GET /spotifytoken` | Anonymous access token |
| `GET /clienttoken` | Spotify client token |
| `GET /health` | Token status, makes no outbound call, safe to poll |
| `GET /metrics` | Prometheus metrics ³ |
| `GET /` | Version and route list |

- Every `:id` route also takes `?url=` with an open.spotify.com link or a `spotify:` URI.
- Playlist, album, top tracks, search and recommendation responses carry an `ETag` and answer `304` to a matching `If-None-Match`.
- Errors come back as `{ "error": "<message>" }` with a matching status: `400` bad input, `404` unknown id, `429` Spotify rate limit, `502` or `504` Spotify failure,
  `503` token or account not available.

¹ Requires the credentials of an app from the [Spotify developer dashboard](https://developer.spotify.com/dashboard),
sent as `X-Client-Id` / `X-Client-Secret` headers (or `client_id` / `client_secret` query params).

² Requires `SPOTIFY_SP_DC`: in the browser dev tools on open.spotify.com while logged in, Application, Cookies.
Use a dedicated account. Spotify may cap how many lyrics a Free account views per month, so prefer Premium if you rely on lyrics.
Spotify sent no canvas to anonymous tokens in testing.

³ Off by default: `CANVAS_ENABLED` and `METRICS_ENABLED`. `/metrics` sits behind `API_KEY` and the rate limit when they are set.

### Authentication

When `API_KEY` is set, send it as `Authorization: Bearer <key>`, `X-API-Key: <key>` or `?key=<key>`.

### LavaSrc

```yaml
spotify:
  preferAnonymousToken: true
  customTokenEndpoint: "http://localhost:1500/spotifytoken"
```

Append `?key=<key>` to the URL when `API_KEY` is set.

### Metrics

| Series | Labels |
| --- | --- |
| `sonara_http_requests_total`, `sonara_http_request_duration_seconds_total` | `method`, `route`, `status` |
| `sonara_cache_requests_total` | `cache`, `result` (`memory`, `disk` or `miss`) |
| `sonara_upstream_responses_total` | `call`, `status` (HTTP code, `timeout` or `error`) |
| `sonara_token_ready` | `token` (`access`, `client`, `account`) |
| `sonara_cache_memory_bytes`, `process_resident_memory_bytes`, `process_uptime_seconds` | none |

`route` holds the route pattern (`/playlist/:id?`), and unknown paths share the catch-all one, so scanners can't inflate the series count.
Average latency of a route: `rate(sonara_http_request_duration_seconds_total[5m]) / rate(sonara_http_requests_total[5m])`.

## Development

Use Node.js 24 (`.nvmrc`). CI runs these steps in order:

```bash
pnpm install --frozen-lockfile
pnpm typecheck   # tsc on src and test
pnpm lint        # Biome lint and formatting check
pnpm test        # Vitest
pnpm build
```

`pnpm dev` starts the server in watch mode. Run `pnpm install:browser` once before, the token fetch needs Chromium.
Passing tests don't prove a route still works against Spotify: call the routes you changed on the running server.

| Path | Content |
| --- | --- |
| `src/index.ts` | App, middleware order, `/health`, `/metrics`, graceful shutdown |
| `src/routes/` | HTTP routes |
| `src/services/` | Spotify calls, lyrics, Web API tokens, cache, metrics |
| `src/token/` | Anonymous and account tokens, fetched by Chromium in a short-lived child process |
| `src/utils/transformers.ts` | Spotify partner API responses to Web API objects |
| `src/types/` | Shared types: Spotify objects and partner API responses, tokens, cache |
| `src/config/env.ts` | Every environment variable |
| `test/` | Vitest tests |

[AGENTS.md](AGENTS.md) lists the contribution rules, [CHANGELOG.md](CHANGELOG.md) the release notes.

### Persisted query hashes

Playlists, albums, top tracks, search, recommendations and canvas go through Spotify's partner API (`pathfinder`),
which only accepts the persisted query hashes of the current web player. `config.hashes` in `src/config/env.ts` holds one per operation.

When Spotify rotates a hash, it answers `412`. The server then downloads open.spotify.com, reads the `web-player.*.js` bundle
and the `xpui-routes-search` and `xpui-routes-track-v2` chunks, picks up every `"<operation>","query","<hash>"` entry,
and replays the request once. It tries at most once every 10 minutes and logs each hash it changes.
If that fails, set the matching `SPOTIFY_*_HASH` variable.

To add an operation, find its hash in those files, add it to `config.hashes` with its `SPOTIFY_*_HASH` variable,
and add its chunk to `HASH_CHUNKS` in `src/services/spotify.service.ts` when the main bundle lacks it.

## Credits

Token generation is based on [devoxin/anonify](https://github.com/devoxin/anonify) ([license](LICENSE.accessify)).

## License

[MIT](LICENSE)
