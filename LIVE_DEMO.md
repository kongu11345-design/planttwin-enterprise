# Live prototype

**Permanent live demo (GitHub Pages, opens independently, no tunnel required):** <https://kongu11345-design.github.io/planttwin-enterprise/>

**Full live backend via the current tunnel:** <https://solving-revisions-absolutely-intervention.trycloudflare.com/>

| page | permanent demo | live backend (current tunnel) |
| --- | --- | --- |
| Dashboard | <https://kongu11345-design.github.io/planttwin-enterprise/dashboard/> | <https://solving-revisions-absolutely-intervention.trycloudflare.com/dashboard> |
| Live data (all 34 instruments, 1 Hz) | <https://kongu11345-design.github.io/planttwin-enterprise/live-data/> | <https://solving-revisions-absolutely-intervention.trycloudflare.com/live-data> |
| 3D Process Simulator | <https://kongu11345-design.github.io/planttwin-enterprise/simulator/> | <https://solving-revisions-absolutely-intervention.trycloudflare.com/simulator> |
| 3D Plant (material replicas) | <https://kongu11345-design.github.io/planttwin-enterprise/plant/> | <https://solving-revisions-absolutely-intervention.trycloudflare.com/plant> |
| Sensor health audit | <https://kongu11345-design.github.io/planttwin-enterprise/sensor-health/> | <https://solving-revisions-absolutely-intervention.trycloudflare.com/sensor-health> |
| Settings (accent colour) | <https://kongu11345-design.github.io/planttwin-enterprise/settings/> | <https://solving-revisions-absolutely-intervention.trycloudflare.com/settings> |
| Landing page | <https://kongu11345-design.github.io/planttwin-enterprise/landing/> | <https://solving-revisions-absolutely-intervention.trycloudflare.com/landing> |
| API docs (Swagger) | - | <https://solving-revisions-absolutely-intervention.trycloudflare.com/docs> |

The GitHub Pages demo is a static build with a browser-side 1 Hz telemetry engine and bundled
API fixtures. It opens and keeps ticking with no backend attached, and connects to the live
FastAPI backend automatically whenever the tunnel below is reachable (it reads the current
tunnel URL from gh-pages pi-base.json, which the watchdog updates on every rotation).

The full live backend is public via a Cloudflare quick tunnel from the operator's machine, last
verified 2026-12-20 17:07. A resident watchdog (`keep-live.ps1`) restarts the API, the web preview and
the tunnel if any of them stop, and rewrites this file + the README block + `gh-pages`
`api-base.json` when the tunnel URL changes. The URL rotates when the tunnel restarts - check
the README for the current one.

Notes:

- The tunnel routes to the Vite preview server on port 4173, which proxies `/api/*` to the
  FastAPI process on port 8000 (`preview.proxy` in `apps/web/vite.config.ts`), so the UI
  and the API share one origin.
- The permanent demo is served from the `gh-pages` branch of
  `kongu11345-design/planttwin-enterprise`, built with `npm run build:static` in
  `apps/web` (base `/planttwin-enterprise/`, deep links via `404.html` and the 29
  published SPA route directories).
- Everything in the app is simulated data seeded on first start; do not enter real secrets on
  the public demo instance.
