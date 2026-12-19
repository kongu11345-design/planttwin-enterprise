import { copyFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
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

// `vite build --mode staticdemo` produces the standalone GitHub Pages site in
// a SEPARATE output folder (`dist-static`, never overwriting the normal `dist`
// that `vite preview` serves through the tunnel): files are emitted under
// /planttwin-enterprise/ and three static-hosting companions land next to
// index.html:
//   * 404.html      - copy of index.html so deep links like /dashboard resolve
//                     to the SPA on GitHub Pages;
//   * .nojekyll     - stop Jekyll from touching the hashed asset folder;
//   * api-base.json - optional { url } the in-tab demo probes for a live
//                     backend (the operator's tunnel). Empty = pure standalone.
const STATIC_OUT_DIR = "dist-static";

const staticDemoOutputs = (enabled: boolean): Plugin => ({
  name: "planttwin-static-demo-outputs",
  apply: "build",
  closeBundle() {
    if (!enabled) return;
    const dist = resolve(process.cwd(), STATIC_OUT_DIR);
    copyFileSync(resolve(dist, "index.html"), resolve(dist, "404.html"));
    writeFileSync(resolve(dist, ".nojekyll"), "");
    const backend = (process.env.DEMO_API_BASE ?? "").trim().replace(/\/+$/, "");
    writeFileSync(resolve(dist, "api-base.json"), `${JSON.stringify({ url: backend })}\n`);
  },
});

export default defineConfig(({ mode }) => {
  const demo = mode === "staticdemo";
  return {
    base: demo ? "/planttwin-enterprise/" : "/",
    plugins: [react(), tunnelKeepAlive, staticDemoOutputs(demo)],
    server: {
      port: 5173,
      proxy: apiProxy,
      // Vite 6 answers CORS preflights itself unless cors is disabled. The
      // GitHub Pages demo (https://kongu11345-design.github.io) calls /api/*
      // cross-origin through the tunnel, so OPTIONS must reach FastAPI's
      // CORSMiddleware instead of being answered without Allow-Origin here.
      cors: false,
    },
    preview: {
      port: 4173,
      host: "127.0.0.1",
      allowedHosts: true,
      cors: false,
      proxy: apiProxy,
    },
    build: { chunkSizeWarningLimit: 2000, ...(demo ? { outDir: STATIC_OUT_DIR, emptyOutDir: true } : {}) },
  };
});
