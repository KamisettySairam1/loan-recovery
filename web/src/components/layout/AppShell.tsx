import type { ReactNode } from "react";
import { useFeatureConfig } from "../../app/FeatureConfigContext";
import { FloatingAiAssistant } from "../../features/assistant/FloatingAiAssistant";
import { ProfileCompletionBanner } from "../ui/ProfileCompletionBanner";
import { HeaderNav } from "./HeaderNav";

export function AppShell({ children }: { children: ReactNode }) {
  const { getMeta, isEnabled } = useFeatureConfig();
  const brand = getMeta("brand");
  const brandName = String(brand.display_name || "DhanSetu");
  const tagline = String(brand.tagline || "Your money. Your trust. Your control.");
  const copyright = String(brand.copyright || "© 2027 Yukti Genesis. All rights reserved.");

  return (
    <div className="app-shell fuse-shell">
      <HeaderNav />
      <main className="main-content">
        <div className="page-content">
          <ProfileCompletionBanner />
          {children}
        </div>
        <footer className="app-footer">
          <div className="app-footer-content">
            <span>{brandName} <span aria-hidden="true">·</span> {tagline}</span>
            <span>{copyright}</span>
          </div>
        </footer>
      </main>
      {isEnabled("ai_assistant") && <FloatingAiAssistant />}
    </div>
  );
}
