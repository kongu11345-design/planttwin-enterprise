import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { AppProvider } from "./store/AppContext";
import { LiveProvider } from "./store/LiveContext";
import { installStaticDemo } from "./demo/staticDemo";
import "./index.css";

// `vite build --mode staticdemo` sets VITE_STATIC_DEMO=1 and base
// /planttwin-enterprise/. In that build the tab answers its own /api/* calls
// (1 Hz telemetry engine + captured fixtures) so the GitHub Pages demo opens and
// ticks with no backend attached; if demo/api-base.json points at a reachable
// PlantTwin backend it is used instead, with the in-tab engine as fallback.
const staticDemo = import.meta.env.VITE_STATIC_DEMO === "1";
if (staticDemo) installStaticDemo();

const basePath = (import.meta.env.BASE_URL || "/").replace(/\/+$/, "");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter basename={basePath || undefined}>
      <AppProvider>
        <LiveProvider>
          <App />
        </LiveProvider>
      </AppProvider>
    </BrowserRouter>
  </StrictMode>,
);
