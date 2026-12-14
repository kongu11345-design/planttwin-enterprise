import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useApp } from "../store/AppContext";

export default function Auth() {
  const { operator, setOperator } = useApp();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState(operator);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("Instrument Engineer");
  const nav = useNavigate();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setOperator(name.trim() || "demo.engineer");
    nav("/dashboard");
  }

  return (
    <div className="min-h-full grid place-items-center px-6">
      <div className="w-full max-w-md">
        <Link to="/" className="flex items-center gap-2 justify-center mb-6">
          <div className="w-9 h-9 rounded bg-cyanx-500/15 border border-cyanx-500/40 grid place-items-center text-cyanx-400 font-bold">P</div>
          <div className="text-lg font-bold">PlantTwin Enterprise</div>
        </Link>
        <div className="panel p-6">
          <div className="flex gap-1 mb-5 bg-navy-800 p-1 rounded">
            {(["login", "register"] as const).map((m) => (
              <button key={m} onClick={() => setMode(m)}
                className={`flex-1 py-1.5 text-sm rounded ${mode === m ? "bg-cyanx-500 text-navy-950 font-semibold" : "text-slate-400"}`}>
                {m === "login" ? "Sign in" : "Register"}
              </button>
            ))}
          </div>
          <form onSubmit={submit} className="space-y-3">
            <label className="block text-xs text-slate-400">Operator name
              <input value={name} onChange={(e) => setName(e.target.value)} required
                className="mt-1 w-full bg-navy-800 border border-slate-700 rounded px-3 py-2 text-sm text-slate-100" />
            </label>
            {mode === "register" && (
              <label className="block text-xs text-slate-400">Email
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full bg-navy-800 border border-slate-700 rounded px-3 py-2 text-sm text-slate-100" />
              </label>
            )}
            <label className="block text-xs text-slate-400">Role
              <select value={role} onChange={(e) => setRole(e.target.value)}
                className="mt-1 w-full bg-navy-800 border border-slate-700 rounded px-3 py-2 text-sm text-slate-100">
                {["Instrument Engineer", "Process Engineer", "Piping Engineer", "Control Engineer", "Reviewer", "Administrator"].map((r) => <option key={r}>{r}</option>)}
              </select>
            </label>
            <button type="submit" className="btn btn-primary w-full py-2.5">
              {mode === "login" ? "Sign in to workspace" : "Create account"}
            </button>
          </form>
          <p className="mt-4 text-[11px] text-slate-500">
            Demonstration identity gate. No password is stored; the operator name is recorded on corrections and mappings.
          </p>
        </div>
      </div>
    </div>
  );
}
