import { useState, type ReactNode } from "react";
import { FloatingAiAssistant } from "../../features/assistant/FloatingAiAssistant";
import { ProfileCompletionBanner } from "../ui/ProfileCompletionBanner";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";

export function AppShell({ children }: { children: ReactNode }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => window.localStorage.getItem("dhansetu-sidebar-collapsed") === "true",
  );

  function toggleSidebar() {
    setSidebarCollapsed((collapsed) => {
      const next = !collapsed;
      window.localStorage.setItem("dhansetu-sidebar-collapsed", String(next));
      return next;
    });
  }

  return (
    <div className={`app-shell${sidebarCollapsed ? " sidebar-collapsed" : ""}`}>
      <Sidebar collapsed={sidebarCollapsed} onToggle={toggleSidebar} />
      <main className="main-content">
        <TopBar />
        <div className="page-content">
          <ProfileCompletionBanner />
          {children}
        </div>
        <footer className="app-footer">
          <div className="app-footer-content">
            <span>DhanSetu <span aria-hidden="true">·</span> Your money. Your trust. Your control.</span>
            <span>© 2027 Yukti Genesis. All rights reserved.</span>
          </div>
        </footer>
      </main>
      <FloatingAiAssistant />
    </div>
  );
}
