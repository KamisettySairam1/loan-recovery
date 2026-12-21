import { useEffect } from "react";
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { AppShell } from "../components/layout/AppShell";
import { CustomAlertProvider } from "../components/ui/CustomAlertService";
import { ConfirmDialogProvider } from "../components/ui/ConfirmDialogService";
import { MoneyLoader } from "../components/ui/MoneyLoader";
import { CommunityPage } from "../pages/CommunityPage";
import { DashboardPage } from "../pages/DashboardPage";
import { GroupsPage } from "../pages/GroupsPage";
import { LoansPage } from "../pages/LoansPage";
import { NotFoundPage } from "../pages/NotFoundPage";
import { PersonalFinancePage } from "../pages/PersonalFinancePage";
import { ReportsPage } from "../pages/ReportsPage";
import { SettingsPage } from "../pages/SettingsPage";
import { TransactionsPage } from "../pages/TransactionsPage";
import { RemindersPage } from "../pages/RemindersPage";
import { AccessPage } from "../features/authentication/pages/AccessPage";
import { SessionProvider, useSession } from "./SessionContext";
import { ThemeProvider } from "./ThemeContext";

const appMetadata = {
  loadingLabel: "Preparing your financial space…",
};

function ProtectedApp() {
  const { user, loading } = useSession();
  const location = useLocation();

  if (loading) {
    return <MoneyLoader label={appMetadata.loadingLabel} variant="screen" />;
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <AppShell><Outlet /></AppShell>;
}

function App() {
  useEffect(() => {
    const markPointerInput = () => {
      document.documentElement.dataset.inputMode = "pointer";
    };
    const markKeyboardInput = (event: KeyboardEvent) => {
      if (["Tab", "Enter", " ", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) {
        document.documentElement.dataset.inputMode = "keyboard";
      }
    };

    document.addEventListener("pointerdown", markPointerInput);
    document.addEventListener("keydown", markKeyboardInput);
    return () => {
      document.removeEventListener("pointerdown", markPointerInput);
      document.removeEventListener("keydown", markKeyboardInput);
      delete document.documentElement.dataset.inputMode;
    };
  }, []);

  return (
    <BrowserRouter>
      <SessionProvider>
        <ThemeProvider>
          <CustomAlertProvider>
            <ConfirmDialogProvider>
              <Routes>
                <Route path="/login" element={<AccessPage mode="login" />} />
                <Route path="/register" element={<AccessPage mode="register" />} />
                <Route element={<ProtectedApp />}>
                  <Route path="/" element={<DashboardPage />} />
                  <Route path="/transactions" element={<TransactionsPage />} />
                  <Route path="/finance" element={<PersonalFinancePage />} />
                  <Route path="/loans" element={<LoansPage />} />
                  <Route path="/community" element={<CommunityPage />} />
                  <Route path="/groups" element={<GroupsPage />} />
                  <Route path="/reminders" element={<RemindersPage />} />
                  <Route path="/reports" element={<ReportsPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/overview" element={<Navigate to="/" replace />} />
                  <Route path="*" element={<NotFoundPage />} />
                </Route>
              </Routes>
            </ConfirmDialogProvider>
          </CustomAlertProvider>
        </ThemeProvider>
      </SessionProvider>
    </BrowserRouter>
  );
}

export default App;
