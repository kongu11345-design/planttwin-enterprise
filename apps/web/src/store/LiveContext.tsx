/** Shared 1 Hz live telemetry feed.
 *
 * One poller for the whole app: `GET /api/projects/{id}/twin/live` returns a
 * current reading for every instrument and transducer on the project (value,
 * unit, loop current, raw PLC count, quality and alarm state) from the same
 * plant the 3D simulator steps. Every page reads the same snapshot through
 * `useLive()`, so the header counter, sensor table and PLC channel table can
 * never disagree with each other.
 *
 * Polling is a self-scheduling timeout rather than setInterval: the next scan
 * is requested one second after the previous one finished, so a slow response
 * cannot pile requests up and a hidden tab resumes with an immediate scan.
 */
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { twin as twinApi, type TLive, type TLiveInstrument } from "../api/client";
import { useApp } from "./AppContext";

const POLL_MS = 1000;
const STALE_MS = 4000;

interface LiveCtxValue {
  live: TLive | null;
  byTag: Record<string, TLiveInstrument>;
  /** Scan counter from the server; bumped on every successful scan. */
  tick: number;
  /** Local timestamp (ms) when the last scan arrived. */
  receivedAt: number;
  error: string;
  stale: boolean;
}

const Ctx = createContext<LiveCtxValue | null>(null);

export function LiveProvider({ children }: { children: ReactNode }) {
  const { projectId } = useApp();
  const [live, setLive] = useState<TLive | null>(null);
  const [receivedAt, setReceivedAt] = useState(0);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const timer = useRef<number | null>(null);
  const lastOk = useRef(0);

  useEffect(() => {
    if (!projectId) {
      setLive(null);
      setReceivedAt(0);
      return;
    }
    let cancelled = false;
    lastOk.current = 0;
    setLive(null);
    setReceivedAt(0);
    setError("");
    setStale(false);

    const schedule = (delay: number) => {
      if (cancelled) return;
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(poll, delay);
    };

    const poll = async () => {
      if (cancelled) return;
      const started = performance.now();
      try {
        const snap = await twinApi.live(projectId);
        if (cancelled) return;
        setLive(snap);
        const now = Date.now();
        lastOk.current = now;
        setReceivedAt(now);
        setError("");
        setStale(false);
      } catch (e) {
        if (cancelled) return;
        setError(String((e as Error).message || e));
      }
      // If a scan is overdue (hung request or throttled background tab), mark
      // it stale and try again immediately instead of waiting for the reply.
      if (lastOk.current && Date.now() - lastOk.current > STALE_MS) setStale(true);
      const elapsed = performance.now() - started;
      schedule(Math.max(200, POLL_MS - elapsed));
    };

    // A hung fetch must not stop the cadence: the timeout below re-checks the
    // age of the last good scan and, if overdue, starts a fresh poll in parallel.
    const guard = window.setInterval(() => {
      if (cancelled || !lastOk.current) return;
      if (Date.now() - lastOk.current > STALE_MS) {
        setStale(true);
        if (timer.current) {
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(poll, 0);
        }
      }
    }, 1000);

    const onVisible = () => {
      if (document.visibilityState === "visible") schedule(0);
    };
    document.addEventListener("visibilitychange", onVisible);
    poll();

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(guard);
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = null;
    };
  }, [projectId]);

  const byTag = useMemo(() => {
    const map: Record<string, TLiveInstrument> = {};
    for (const row of live?.instruments ?? []) map[row.tag] = row;
    return map;
  }, [live]);

  const value = useMemo<LiveCtxValue>(
    () => ({ live, byTag, tick: live?.scan ?? 0, receivedAt, error, stale }),
    [live, byTag, receivedAt, error, stale],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLive(): LiveCtxValue {
  const c = useContext(Ctx);
  if (!c) throw new Error("useLive outside LiveProvider");
  return c;
}

/** Compact label for the live quality state. */
export function qualityLabel(q: string): string {
  if (q === "under_range") return "under range";
  if (q === "over_range") return "over range";
  if (q === "local") return "local gauge";
  return "good";
}
