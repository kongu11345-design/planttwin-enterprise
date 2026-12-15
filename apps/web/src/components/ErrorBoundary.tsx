/** Error boundary — one bad value must not take the whole twin down.
 *
 * React unmounts the entire tree on an uncaught render error, so a single
 * undefined field in one panel blanked every page behind it. This catches the
 * throw, keeps the shell and navigation alive, and shows what actually broke
 * instead of an empty screen.
 */
import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props { children: ReactNode }
interface State { error: Error | null; info: string }

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, info: "" };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Kept on screen, not only in the console: this build has no remote logger
    // and a blank page tells an operator nothing.
    this.setState({ info: (info.componentStack ?? "").split("\n").slice(0, 4).join("\n") });
    console.error("[PlantTwin] render error", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="min-h-[60vh] grid place-items-center p-8">
        <div className="max-w-2xl w-full panel p-6" style={{ borderColor: "rgb(var(--signal-trip))" }}>
          <div className="text-sm font-semibold text-signal-trip mb-1">
            This view stopped rendering
          </div>
          <p className="text-xs text-slate-400 mb-3">
            The rest of the application is still running — the failure is confined to this page.
            Nothing was sent to a PLC; every value on this bench is simulated.
          </p>
          <pre className="text-2xs font-mono text-slate-300 bg-slate-900 rounded p-3 overflow-auto whitespace-pre-wrap">
            {this.state.error.message}
            {this.state.info ? `\n${this.state.info}` : ""}
          </pre>
          <div className="flex gap-2 mt-4">
            <button className="btn btn-primary text-xs" onClick={() => this.setState({ error: null, info: "" })}>
              Retry this view
            </button>
            <button className="btn text-xs" onClick={() => { window.location.href = "/dashboard"; }}>
              Back to dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }
}
