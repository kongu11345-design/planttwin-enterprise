import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// preview.proxy is what makes a single public tunnel work: the preview server on
// 4173 forwards /api/* to the FastAPI process on 8000, so a tunnel to 4173 serves
// both the SPA and the API on one origin. allowedHosts: true is required because
// Vite blocks unknown Host headers (tunnel domains) with HTTP 403 by default.
const apiProxy = {
  "/api": { target: "http://localhost:8000", changeOrigin: true },
};

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: apiProxy,
  },
  preview: {
    port: 4173,
    allowedHosts: true,
    proxy: apiProxy,
  },
  build: { chunkSizeWarningLimit: 2000 },
});
