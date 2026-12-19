# Live prototype

**Permanent live demo (GitHub Pages, opens independently, no tunnel required):** <https://kongu11345-design.github.io/planttwin-enterprise/>

**Live data page (all 34 instruments, 1 Hz):** <https://kongu11345-design.github.io/planttwin-enterprise/live-data/>

**Full live backend via the current tunnel:** <https://travelling-instructors-moses-revenue.trycloudflare.com/>

| page | permanent demo | live backend (current tunnel) |
| --- | --- | --- |
| Dashboard | <https://kongu11345-design.github.io/planttwin-enterprise/dashboard/> | <https://travelling-instructors-moses-revenue.trycloudflare.com/dashboard> |
| Live data (all 34 instruments, 1 Hz) | <https://kongu11345-design.github.io/planttwin-enterprise/live-data/> | <https://travelling-instructors-moses-revenue.trycloudflare.com/live-data> |
| 3D Process Simulator | <https://kongu11345-design.github.io/planttwin-enterprise/simulator/> | <https://travelling-instructors-moses-revenue.trycloudflare.com/simulator> |
| 3D Plant (material replicas) | <https://kongu11345-design.github.io/planttwin-enterprise/plant/> | <https://travelling-instructors-moses-revenue.trycloudflare.com/plant> |
| Sensor health audit | <https://kongu11345-design.github.io/planttwin-enterprise/sensor-health/> | <https://travelling-instructors-moses-revenue.trycloudflare.com/sensor-health> |
| Settings (accent colour) | <https://kongu11345-design.github.io/planttwin-enterprise/settings/> | <https://travelling-instructors-moses-revenue.trycloudflare.com/settings> |
| Landing page | <https://kongu11345-design.github.io/planttwin-enterprise/landing/> | <https://travelling-instructors-moses-revenue.trycloudflare.com/landing> |
| API docs (Swagger) | - | <https://travelling-instructors-moses-revenue.trycloudflare.com/docs> |

The GitHub Pages demo is a static build with a browser-side 1 Hz telemetry engine and bundled
API fixtures. It opens and keeps ticking with no backend attached, and connects to the live
FastAPI backend automatically whenever the tunnel below is reachable (it reads the current
tunnel URL from gh-pages api-base.json, which the watchdog updates on every rotation).
Live values are always on screen: a header ticker (six key instruments + deltas, on every route)
and a scan counter update every second, and `/live-data` lists all 34 instruments with per-scan
deltas, 24-scan trends and a scan log.

The full live backend is public via a Cloudflare quick tunnel from the operator's machine, last
verified 2026-12-19 15:35. A resident watchdog (`keep-live.ps1`) restarts the API, the web preview and
the tunnel if any of them stop, and rewrites this file + the README block + `gh-pages`
`api-base.json` when the tunnel URL changes. The URL rotates when the tunnel restarts - check
the README for the current one.

Notes:

- The tunnel routes to the Vite preview server on port 4173, which proxies `/api/*` to the
  FastAPI process on port 8000 (`preview.proxy` in `apps/web/vite.config.ts`), so the UI
  and the API share one origin.
- The permanent demo is served from the `gh-pages` branch of
  `kongu11345-design/planttwin-enterprise`, built with `npm run build:static` in
  `apps/web` into `dist-static/` (base `/planttwin-enterprise/`, deep links via `404.html`).
  The normal `npm run build` goes to `dist/` and is what the preview server behind the tunnel
  serves, so a Pages publish never overwrites the full app bundle.
- Backend attach: the Pages demo probes `api-base.json` -> `/api/health` with a 4 s timeout and
  retries every 4/8/15/30 s until the FastAPI backend answers; the sidebar reports
  `backend: attached` (with the host) or `backend: in-tab · retrying`. Attached live polls are
  forwarded to the API, which mirrors each scan into MongoDB Atlas `rikash.live_scans`
  (`MONGODB_TELEMETRY_ENABLED=true` in `apps/api/.env`).
- Everything in the app is simulated data seeded on first start; do not enter real secrets on
  the public demo instance.
