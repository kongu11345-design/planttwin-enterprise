# Live prototype

**Open the running prototype:** <https://bf137123c17bf9c6-103-170-161-9.serveousercontent.com/?serveo-skip-browser-warning=true>

The link opens the full PlantTwin Enterprise 3.0 application — React frontend, FastAPI
backend and the seeded SQLite database — served through a public tunnel from the operator's
workstation. The first load downloads the 3D bundle (~420 KB gzip); after that navigation is
instant.

| page | link |
| --- | --- |
| Dashboard | <https://bf137123c17bf9c6-103-170-161-9.serveousercontent.com/dashboard?serveo-skip-browser-warning=true> |
| 3D Process Simulator | <https://bf137123c17bf9c6-103-170-161-9.serveousercontent.com/simulator?serveo-skip-browser-warning=true> |
| 3D Plant (material replicas) | <https://bf137123c17bf9c6-103-170-161-9.serveousercontent.com/plant?serveo-skip-browser-warning=true> |
| Sensor health audit | <https://bf137123c17bf9c6-103-170-161-9.serveousercontent.com/sensor-health?serveo-skip-browser-warning=true> |
| Settings (accent colour) | <https://bf137123c17bf9c6-103-170-161-9.serveousercontent.com/settings?serveo-skip-browser-warning=true> |
| Landing page | <https://bf137123c17bf9c6-103-170-161-9.serveousercontent.com/landing?serveo-skip-browser-warning=true> |
| API docs (Swagger) | <https://bf137123c17bf9c6-103-170-161-9.serveousercontent.com/docs?serveo-skip-browser-warning=true> |

Notes:

- The Serveo free tunnel shows a browser warning page unless the bypass cookie is set. Every
  link above carries `?serveo-skip-browser-warning=true`, which sets the cookie and redirects
  to the clean page. If you land on **Serveo Browser Warning**, click **Continue to Site**.
- The tunnel routes to the Vite preview server on port 4173, which proxies `/api/*` to the
  FastAPI process on port 8000 (`preview.proxy` in `apps/web/vite.config.ts`), so the UI and
  the API share one origin.
- This is a tunnel from the operator's machine, not a hosting deployment. It is live while
  the machine and the tunnel process stay up; a free tunnel hostname changes when it
  restarts. Run `share-public.ps1` to issue a fresh URL, update `README.md` / this file and
  push (set `GITHUB_TOKEN`), or deploy the `Dockerfile` for permanent hosting.
- Everything in the app is simulated data seeded on first start; do not enter real secrets on
  the public demo instance.
