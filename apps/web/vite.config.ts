import type { Plugin } from "vite";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// preview.proxy is what makes a single public tunnel work: the preview server on
// 4173 forwards /api/* to the FastAPI process on 8000, so a tunnel to 4173 serves
// both the SPA and the API on one origin. allowedHosts: true is required because
// Vite blocks unknown Host headers (tunnel domains) with HTTP 403 by default.
//
// ECONNRESET guards (tunnel -> preview -> API):
// * agent: false disables Node's keep-alive socket pool on the proxy hop. Node
//   19+ keeps proxy sockets alive by default while uvicorn closes idle ones
//   after ~5 s; reusing a half-closed socket surfaced as sporadic 502 /
//   ECONNRESET on /api/* calls. One fresh loopback socket per proxied request
//   costs microseconds and cannot race a server-side close.
// * target is the explicit IPv4 loopback (never ::1 via "localhost").
// * The preview/HTTP server keep-alive window is raised above cloudflared's
//   edge idle window so the tunnel edge never writes to a socket Node is
//   closing under it.
const apiProxy = {
  "/api": {
    target: "http://127.0.0.1:8000",
    changeOrigin: true,
    agent: false as const,
    timeout: 30000,
    proxyTimeout: 30000,
  },
};

const tunnelKeepAlive: Plugin = {
  name: "planttwin-keepalive",
  configureServer(server) {
    const s = server.httpServer;
    if (s) {
      s.keepAliveTimeout = 120_000;
      s.headersTimeout = 125_000;
      s.requestTimeout = 0;
    }
  },
  configurePreviewServer(server) {
    const s = server.httpServer;
    if (s) {
      s.keepAliveTimeout = 120_000;
      s.headersTimeout = 125_000;
      s.requestTimeout = 0;
    }
  },
};

export default defineConfig({
  plugins: [react(), tunnelKeepAlive],
  server: {
    port: 5173,
    proxy: apiProxy,
  },
  preview: {
    port: 4173,
    host: "127.0.0.1",
    allowedHosts: true,
    proxy: apiProxy,
  },
  build: { chunkSizeWarningLimit: 2000 },
});
