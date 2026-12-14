import { Link } from "react-router-dom";

const FEATURES = [
  ["3D Digital Twin", "A plant-scale, tag-addressed 3D model: tanks, pumps, valves, transmitters, filter vessels and automation cabinets with recognizable geometry."],
  ["P&ID Intelligence", "Upload multi-page P&IDs. Native text and OCR candidates are extracted with page and bounding-box evidence; uncertain reads are flagged."],
  ["Engineering Digital Thread", "Bidirectional navigation between drawing location, register record, manufacturer product, 3D object, process link and audit finding."],
  ["Seven-Agent Audit", "Extraction, classification, matching, consistency, mapping, revision and reporting agents with deterministic validation and human approval gates."],
  ["Process Simulation", "Normal, valve-stuck, transmitter-drift, pump-trip and filter-clogging scenarios update the twin — every value labelled simulated."],
  ["Production Operations", "Health endpoints, structured request logs, measured latency percentiles, mapping coverage and audit findings."],
];

export default function Landing() {
  return (
    <div className="min-h-full">
      <header className="flex items-center justify-between px-8 py-4 border-b border-slate-800/80">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded bg-cyanx-500/15 border border-cyanx-500/40 grid place-items-center text-cyanx-400 font-bold">P</div>
          <div>
            <div className="text-sm font-bold">PlantTwin Enterprise</div>
            <div className="text-[10px] uppercase tracking-widest text-cyanx-400/80">P&ID Intelligence 3.0</div>
          </div>
        </div>
        <nav className="flex items-center gap-2 text-sm">
          <Link to="/login" className="btn">Sign in</Link>
          <Link to="/dashboard" className="btn btn-primary">Open platform</Link>
        </nav>
      </header>

      <section className="max-w-6xl mx-auto px-8 pt-20 pb-16">
        <div className="text-cyanx-400 text-xs uppercase tracking-[0.3em] mb-4">Industrial Digital Engineering</div>
        <h1 className="text-5xl font-black leading-tight max-w-4xl">
          From P&ID to Reality.
          <span className="text-cyanx-400"> Intelligent engineering</span> for the next generation of industrial plants.
        </h1>
        <p className="mt-5 text-slate-400 max-w-2xl">
          PlantTwin Enterprise turns engineering drawings into a traceable digital plant. Every tag is connected to its
          drawing location, register record, verified manufacturer reference, 3D object, process relationship, simulation
          data and audit findings.
        </p>
        <div className="mt-8 flex gap-3">
          <Link to="/plant" className="btn btn-primary px-6 py-2.5">Explore the 3D plant</Link>
          <Link to="/dashboard" className="btn px-6 py-2.5">View engineering dashboard</Link>
        </div>

        <div className="mt-16 grid grid-cols-1 md:grid-cols-3 gap-4">
          {FEATURES.map(([title, body]) => (
            <div key={title} className="panel p-5">
              <div className="text-cyanx-400 text-sm font-semibold">{title}</div>
              <p className="text-sm text-slate-400 mt-2 leading-relaxed">{body}</p>
            </div>
          ))}
        </div>

        <div className="mt-10 panel p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-slate-300">
            Reference facility: <span className="text-cyanx-300">WTP-001 Industrial Water Treatment Demonstration Plant</span>
          </div>
          <div className="text-xs text-amber-300 border border-amber-500/40 rounded px-2 py-1">
            Synthetic demonstration data — not a real operating plant
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-800/80 px-8 py-6 text-xs text-slate-500 text-center">
        PlantTwin Enterprise · decision-support and engineering documentation · does not certify safety
      </footer>
    </div>
  );
}
