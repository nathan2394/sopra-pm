import "@/App.css";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "@/lib/AuthContext";
import ProtectedRoute from "@/components/ProtectedRoute";
import Layout from "@/components/Layout";
import Login from "@/pages/Login";
import ExternalRegister from "@/pages/ExternalRegister";
import Dashboard from "@/pages/Dashboard";
import Backlog from "@/pages/Backlog";
import DailyTasks from "@/pages/DailyTasks";
import WeeklySummary from "@/pages/WeeklySummary";
import WeeklyPresenter from "@/pages/WeeklyPresenter";
import Deployments from "@/pages/Deployments";
import PublicWeeklyReport from "@/pages/PublicWeeklyReport";
import SprintBoard from "@/pages/SprintBoard";
import Sprints from "@/pages/Sprints";
import Team from "@/pages/Team";
import Roadmap from "@/pages/Roadmap";
import Projects from "@/pages/Projects";
import ProjectDetail from "@/pages/ProjectDetail";
import QaFindings from "@/pages/QaFindings";
import ExternalReporters from "@/pages/ExternalReporters";
import Ideas from "@/pages/Ideas";
import ExternalPortal from "@/pages/portal/ExternalPortal";

// cek device mobile
import useIsMobile from "@/lib/useIsMobile";
import MobileShell from "@/components/mobile/MobileShell";
import MobileHome from "@/pages/mobile/MobileHome";
import MobileReport from "@/pages/mobile/MobileReport";
import MobileTickets from "@/pages/mobile/MobileTickets";
import MobileTicket from "@/pages/mobile/MobileTicket";
import MobileNotifications from "@/pages/mobile/MobileNotifications";

import { Toaster } from "@/components/ui/sonner";

/** On a phone, / and /quality open the mobile app instead of the desktop shell. */
function MobileGate({ children }) {
  const mobile = useIsMobile();
  return mobile ? <Navigate to="/m" replace /> : children;
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<ExternalRegister />} />
          <Route path="/portal" element={<ExternalPortal />} />
          {/* Shared with management: no sign-in, no navigation chrome. */}
          <Route path="/report/weekly" element={<PublicWeeklyReport />} />
          <Route element={<ProtectedRoute />}>
            <Route path="/m" element={<MobileShell />}>
              <Route index element={<MobileHome />} />
              <Route path="lapor" element={<MobileReport />} />
              <Route path="tiket" element={<MobileTickets />} />
              <Route path="tiket/:id" element={<MobileTicket />} />
              <Route path="notifikasi" element={<MobileNotifications />} />
            </Route>
            <Route element={<Layout />}>
              <Route
                path="/"
                element={
                  <MobileGate>
                    <Dashboard />
                  </MobileGate>
                }
              />
              <Route path="/projects" element={<Projects />} />
              <Route path="/projects/:id" element={<ProjectDetail />} />
              <Route path="/backlog" element={<Backlog />} />
              <Route path="/daily" element={<DailyTasks />} />
              <Route path="/weekly" element={<WeeklySummary />} />
              <Route path="/presenters" element={<WeeklyPresenter />} />
              <Route path="/deployments" element={<Deployments />} />
              <Route path="/board" element={<SprintBoard />} />
              <Route path="/sprints" element={<Sprints />} />
              <Route path="/roadmap" element={<Roadmap />} />
              <Route path="/team" element={<Team />} />
              <Route path="/external" element={<ExternalReporters />} />
              <Route path="/ideas" element={<Ideas />} />
              <Route
                path="/quality"
                element={
                  <MobileGate>
                    <QaFindings />
                  </MobileGate>
                }
              />
              <Route path="/quality/:projectId" element={<QaFindings />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Route>
        </Routes>
        <Toaster position="top-right" richColors />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
