# Live prototype

**Open the running prototype:** <https://leaf-motels-powered-diy.trycloudflare.com/>

| page | link |
| --- | --- |
| Dashboard | <https://leaf-motels-powered-diy.trycloudflare.com/dashboard> |
| 3D Process Simulator | <https://leaf-motels-powered-diy.trycloudflare.com/simulator> |
| 3D Plant (material replicas) | <https://leaf-motels-powered-diy.trycloudflare.com/plant> |
| Sensor health audit | <https://leaf-motels-powered-diy.trycloudflare.com/sensor-health> |
| Settings (accent colour) | <https://leaf-motels-powered-diy.trycloudflare.com/settings> |
| Landing page | <https://leaf-motels-powered-diy.trycloudflare.com/landing> |
| API docs (Swagger) | <https://leaf-motels-powered-diy.trycloudflare.com/docs> |

Public via a Cloudflare quick tunnel from the operator's machine, last verified 2026-12-18 20:22. A resident
watchdog (`keep-live.ps1`) restarts the API, the web preview and the tunnel if any of them
stop, and rewrites this file + the README block when the tunnel URL changes. The URL rotates
when the tunnel restarts - check the README for the current one.

Notes:

- The tunnel routes to the Vite preview server on port 4173, which proxies `/api/*` to the
  FastAPI process on port 8000 (`preview.proxy` in `apps/web/vite.config.ts`), so the UI
  and the API share one origin.
- This is a tunnel from the operator's machine, not a hosting deployment. Run
  `share-public.ps1` to issue a fresh URL, or deploy the `Dockerfile` for permanent hosting.
- Everything in the app is simulated data seeded on first start; do not enter real secrets on
  the public demo instance.
