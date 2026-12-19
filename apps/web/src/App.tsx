import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import Landing from "./pages/Landing";
import Auth from "./pages/Auth";
import Dashboard from "./pages/Dashboard";
import LiveData from "./pages/LiveData";
import Plant3D from "./pages/Plant3D";
import ProcessSimulator from "./pages/ProcessSimulator";
import Loops from "./pages/Loops";
import Alarms from "./pages/Alarms";
import PidViewer from "./pages/PidViewer";
import Registers from "./pages/Registers";
import EquipmentLibrary from "./pages/EquipmentLibrary";
import DigitalThread from "./pages/DigitalThread";
import Revisions from "./pages/Revisions";
import Documents from "./pages/Documents";
import Commissioning from "./pages/Commissioning";
import Plc from "./pages/Plc";
import Calibration from "./pages/Calibration";
import SensorHealth from "./pages/SensorHealth";
import CauseEffect from "./pages/CauseEffect";
import ProcessFlow from "./pages/ProcessFlow";
import Replay from "./pages/Replay";
import Efficiency from "./pages/Efficiency";
import AgentCentre from "./pages/AgentCentre";
import AuditCentre from "./pages/AuditCentre";
import Maintenance from "./pages/Maintenance";
import Training from "./pages/Training";
import Reports from "./pages/Reports";
import Operations from "./pages/Operations";
import Settings from "./pages/Settings";

export default function App() {
  return (
    <Routes>
      {/* Root goes straight into the twin. The marketing landing still exists at
          /landing, but opening the prototype URL should land on the prototype,
          not on a sign-in pitch. */}
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/landing" element={<Landing />} />
      <Route path="/login" element={<Auth />} />
      <Route element={<Layout />}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/live-data" element={<LiveData />} />
        <Route path="/plant" element={<Plant3D />} />
        <Route path="/simulator" element={<ProcessSimulator />} />
        <Route path="/loops" element={<Loops />} />
        <Route path="/alarms" element={<Alarms />} />

        <Route path="/pid" element={<PidViewer />} />
        <Route path="/registers" element={<Registers />} />
        <Route path="/library" element={<EquipmentLibrary />} />
        <Route path="/thread" element={<DigitalThread />} />
        <Route path="/revisions" element={<Revisions />} />
        <Route path="/documents" element={<Documents />} />

        <Route path="/commissioning" element={<Commissioning />} />
        <Route path="/plc" element={<Plc />} />
        <Route path="/calibration" element={<Calibration />} />
        <Route path="/sensor-health" element={<SensorHealth />} />
        <Route path="/cause-effect" element={<CauseEffect />} />
        <Route path="/flow" element={<ProcessFlow />} />
        <Route path="/replay" element={<Replay />} />
        <Route path="/efficiency" element={<Efficiency />} />

        <Route path="/agents" element={<AgentCentre />} />
        <Route path="/audit" element={<AuditCentre />} />
        <Route path="/maintenance" element={<Maintenance />} />
        <Route path="/training" element={<Training />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/ops" element={<Operations />} />
        <Route path="/settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
