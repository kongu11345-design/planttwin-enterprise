# Live prototype

**Open the running prototype:** <https://11cf985c96c75553-103-98-209-254.serveousercontent.com/?serveo-skip-browser-warning=true>

| page | link |
| --- | --- |
| Dashboard | <https://11cf985c96c75553-103-98-209-254.serveousercontent.com/dashboard?serveo-skip-browser-warning=true> |
| 3D Process Simulator | <https://11cf985c96c75553-103-98-209-254.serveousercontent.com/simulator?serveo-skip-browser-warning=true> |
| 3D Plant (material replicas) | <https://11cf985c96c75553-103-98-209-254.serveousercontent.com/plant?serveo-skip-browser-warning=true> |
| Sensor health audit | <https://11cf985c96c75553-103-98-209-254.serveousercontent.com/sensor-health?serveo-skip-browser-warning=true> |
| Settings (accent colour) | <https://11cf985c96c75553-103-98-209-254.serveousercontent.com/settings?serveo-skip-browser-warning=true> |
| Landing page | <https://11cf985c96c75553-103-98-209-254.serveousercontent.com/landing?serveo-skip-browser-warning=true> |
| API docs (Swagger) | <https://11cf985c96c75553-103-98-209-254.serveousercontent.com/docs?serveo-skip-browser-warning=true> |

Public via a serveo.net tunnel from the operator's machine, last verified 2026-12-18 17:38. A resident
watchdog (`keep-live.ps1`) restarts the API, the web preview and the tunnel if any of them
stop, and rewrites this file + the README block when the tunnel URL changes. The URL rotates
when the tunnel restarts - check the README for the current one.

Notes:

- The Serveo free tunnel shows a browser warning page unless the bypass cookie is set. Every
  link above carries `?serveo-skip-browser-warning=true`, which sets the cookie and redirects
  to the clean page. If you land on **Serveo Browser Warning**, click **Continue to Site**.
- The tunnel routes to the Vite preview server on port 4173, which proxies `/api/*` to the
  FastAPI process on port 8000 (`preview.proxy` in `apps/web/vite.config.ts`), so the UI
  and the API share one origin.
- This is a tunnel from the operator's machine, not a hosting deployment. Run
  `share-public.ps1` to issue a fresh URL, or deploy the `Dockerfile` for permanent hosting.
- Everything in the app is simulated data seeded on first start; do not enter real secrets on
  the public demo instance.
