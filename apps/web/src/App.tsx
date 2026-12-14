import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import Landing from "./pages/Landing";
import Auth from "./pages/Auth";
import Dashboard from "./pages/Dashboard";
import Plant3D from "./pages/Plant3D";
import PidViewer from "./pages/PidViewer";
import Registers from "./pages/Registers";
import EquipmentLibrary from "./pages/EquipmentLibrary";
import DigitalThread from "./pages/DigitalThread";
import AgentCentre from "./pages/AgentCentre";
import AuditCentre from "./pages/AuditCentre";
import Revisions from "./pages/Revisions";
import Simulator from "./pages/Simulator";
import Reports from "./pages/Reports";
import Operations from "./pages/Operations";
import Settings from "./pages/Settings";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Auth />} />
      <Route element={<Layout />}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/plant" element={<Plant3D />} />
        <Route path="/pid" element={<PidViewer />} />
        <Route path="/registers" element={<Registers />} />
        <Route path="/library" element={<EquipmentLibrary />} />
        <Route path="/thread" element={<DigitalThread />} />
        <Route path="/agents" element={<AgentCentre />} />
        <Route path="/audit" element={<AuditCentre />} />
        <Route path="/revisions" element={<Revisions />} />
        <Route path="/simulator" element={<Simulator />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/ops" element={<Operations />} />
        <Route path="/settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
