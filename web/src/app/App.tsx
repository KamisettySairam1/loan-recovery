import { useEffect } from "react";
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { AppShell } from "../components/layout/AppShell";
import { CustomAlertProvider } from "../components/ui/CustomAlertService";
import { ConfirmDialogProvider } from "../components/ui/ConfirmDialogService";
import { MoneyLoader } from "../components/ui/MoneyLoader";
import { UpdatePrompt } from "../components/ui/UpdatePrompt";
import { CommunityPage } from "../pages/CommunityPage";
import { DashboardPage } from "../pages/DashboardPage";
import { GroupsPage } from "../pages/GroupsPage";
import { LoansPage } from "../pages/LoansPage";
import { MessagesPage } from "../pages/MessagesPage";
import { NotFoundPage } from "../pages/NotFoundPage";
import { PersonalFinancePage } from "../pages/PersonalFinancePage";
import { RecoveryPage } from "../pages/RecoveryPage";
import { ReportsPage } from "../pages/ReportsPage";
import { SettingsPage } from "../pages/SettingsPage";
import { TransactionsPage } from "../pages/TransactionsPage";
import { RemindersPage } from "../pages/RemindersPage";
import { ReportProvider } from "../features/complaints/ReportModal";
import { AccessPage } from "../features/authentication/pages/AccessPage";
import { SessionProvider, useSession } from "./SessionContext";
import { FeatureConfigProvider, useFeatureConfig } from "./FeatureConfigContext";
import { ThemeProvider } from "./ThemeContext";
import { UnsavedChangesProvider } from "./UnsavedChangesContext";
import type { ReactNode } from "react";

const appMetadata = {
  loadingLabel: "Preparing your financial space…",
};

function FeatureGate({ featureKey, children }: { featureKey: string; children: ReactNode }) {
  const { isEnabled, getLabel } = useFeatureConfig();
  if (!isEnabled(featureKey)) {
    return (
      <section className="panel" style={{ maxWidth: 640, margin: "40px auto", textAlign: "center", padding: "32px 24px" }}>
        <p className="eyebrow">FEATURE UNAVAILABLE</p>
        <h1 style={{ marginTop: 8 }}>{getLabel(featureKey, "This feature")} is currently turned off</h1>
        <p className="welcome-copy" style={{ marginTop: 10 }}>
          An administrator has temporarily disabled this module in the feature configuration. Please check back later.
        </p>
      </section>
    );
  }
  return <>{children}</>;
}

function ProtectedApp() {
  const { user, loading } = useSession();
  const location = useLocation();

  if (loading) {
    return <MoneyLoader label={appMetadata.loadingLabel} variant="screen" />;
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return (
    <UnsavedChangesProvider>
      <AppShell>
        <div key={location.pathname} className="ds-page-enter">
          <Outlet />
        </div>
      </AppShell>
    </UnsavedChangesProvider>
  );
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
        <FeatureConfigProvider>
          <ThemeProvider>
            <CustomAlertProvider>
              <ConfirmDialogProvider>
                <ReportProvider>
                  <Routes>
                    <Route path="/login" element={<AccessPage mode="login" />} />
                    <Route path="/register" element={<AccessPage mode="register" />} />
                    <Route element={<ProtectedApp />}>
                      <Route path="/" element={<Navigate to="/overview" replace />} />
                      <Route path="/overview" element={<FeatureGate featureKey="overview"><DashboardPage /></FeatureGate>} />
                      <Route path="/dashboard" element={<Navigate to="/overview" replace />} />
                      <Route path="/transactions" element={<FeatureGate featureKey="transactions"><TransactionsPage /></FeatureGate>} />
                      <Route path="/finance" element={<FeatureGate featureKey="finance"><PersonalFinancePage /></FeatureGate>} />
                      <Route path="/loans" element={<FeatureGate featureKey="loans"><LoansPage /></FeatureGate>} />
                      <Route path="/recovery" element={<FeatureGate featureKey="recovery"><RecoveryPage /></FeatureGate>} />
                      <Route path="/community" element={<FeatureGate featureKey="community"><CommunityPage /></FeatureGate>} />
                      <Route path="/messages" element={<FeatureGate featureKey="messages"><MessagesPage /></FeatureGate>} />
                      <Route path="/groups" element={<FeatureGate featureKey="groups"><GroupsPage /></FeatureGate>} />
                      <Route path="/reminders" element={<FeatureGate featureKey="reminders"><RemindersPage /></FeatureGate>} />
                      <Route path="/reports" element={<FeatureGate featureKey="reports"><ReportsPage /></FeatureGate>} />
                      <Route path="/settings" element={<SettingsPage />} />
                      <Route path="*" element={<NotFoundPage />} />
                    </Route>
                  </Routes>
                  <UpdatePrompt />
                </ReportProvider>
              </ConfirmDialogProvider>
            </CustomAlertProvider>
          </ThemeProvider>
        </FeatureConfigProvider>
      </SessionProvider>
    </BrowserRouter>
  );
}

export default App;
