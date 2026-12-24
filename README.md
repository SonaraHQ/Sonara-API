# Sonara-API

[![CI](https://github.com/SonaraHQ/Sonara-API/actions/workflows/ci.yml/badge.svg)](https://github.com/SonaraHQ/Sonara-API/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Self-hosted Spotify API for [SonaraSrc](https://github.com/SonaraHQ/SonaraSrc) and [LavaSrc](https://github.com/topi314/LavaSrc):
playlists, albums, artist top tracks, search, recommendations and lyrics. It needs no Spotify developer account.

> For educational purposes only. Using it is your responsibility under Spotify's terms of use.

Full documentation: **[docs.sonarahq.dev](https://docs.sonarahq.dev/sonara-api/install.html)**

## Install

The API listens on `http://localhost:1500`. Every setting is optional and explained in [`.env.example`](.env.example).

### Docker

Put [`compose.yaml`](compose.yaml) in a folder, with your `.env` if you have one, then:

```bash
docker compose up -d
```

To update: `docker compose pull && docker compose up -d`.

### Node.js

Requires Node.js 24 or later.

```bash
corepack enable
pnpm install
pnpm install:browser   # Chromium, fetches the tokens
cp .env.example .env
pnpm build && pnpm start:prod
```

On Linux, if no token arrives, run `npx playwright install-deps chromium` as root.

To update: `git pull`, then run the `pnpm` commands again. Don't skip `pnpm install:browser`, a new version can need its own Chromium.

## Routes

| Route | Response |
| --- | --- |
| `GET /playlist/:id` | Playlist with all its tracks |
| `GET /playlist/full/:id` | Same, with the ISRC of every track |
| `GET /album/:id` | Album with all its tracks |
| `GET /artist/top-tracks/:id` | Top tracks of an artist |
| `GET /search?q=&limit=10&offset=0` | Tracks matching a search |
| `GET /recommendations/:id?limit=5` | Tracks similar to a track |
| `GET /recommendations/full/:id?limit=5` | Same, with the ISRC of every track |
| `GET /lyrics/:id` | Lyrics, needs `SPOTIFY_SP_DC` |
| `GET /canvas/:id` | Looping video of a track, needs `SPOTIFY_SP_DC` and `CANVAS_ENABLED` |
| `GET /spotifytoken` | Anonymous access token, for LavaSrc |
| `GET /clienttoken` | Spotify client token |
| `GET /health` | Token status |
| `GET /metrics` | Prometheus metrics, needs `METRICS_ENABLED` |

The API key, errors, LavaSrc setup and metrics are on the [routes page](https://docs.sonarahq.dev/sonara-api/routes.html).

## Contributing

Start from the `dev` branch and open your pull request against it.

## Credits

Token generation is based on [devoxin/anonify](https://github.com/devoxin/anonify) ([license](LICENSE.accessify)).

## License

[MIT](LICENSE)
