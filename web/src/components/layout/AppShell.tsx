import type { ReactNode } from "react";
import { useFeatureConfig } from "../../app/FeatureConfigContext";
import { FloatingAiAssistant } from "../../features/assistant/FloatingAiAssistant";
import { FloatingCalculator } from "../ui/FloatingCalculator";
import { ProfileCompletionBanner } from "../ui/ProfileCompletionBanner";
import { HeaderNav } from "./HeaderNav";

export function AppShell({ children }: { children: ReactNode }) {
  const { getMeta, isEnabled } = useFeatureConfig();
  const brand = getMeta("brand");
  const brandName = String(brand.display_name || "DhanSetu");
  const tagline = String(brand.tagline || "Your money. Your trust. Your control.");
  const copyright = String(brand.copyright || "© 2027 Yukti Genesis. All rights reserved.");

  const companyUrl = String(brand.company_url || "https://yuktigenesis.com/");
  const companyName = "Yukti Genesis";
  const copyrightParts = copyright.split(companyName);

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
            <span>
              {brandName} <span aria-hidden="true">·</span> {tagline}{" "}
              <span aria-hidden="true">·</span>{" "}
              <a
                className="footer-company-link"
                href="https://docs.google.com/forms/d/e/1FAIpQLSfaZq2cz_gZ7JdQI-3QuQgtv4hUh8uQTVwh51BBMm1CdyoIXw/viewform?usp=publish-editor"
                target="_blank"
                rel="noopener noreferrer"
              >
                Send feedback
              </a>
            </span>
            <span>
              {copyrightParts.length > 1 ? (
                <>
                  {copyrightParts[0]}
                  <a
                    className="footer-company-link"
                    href={companyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {companyName}
                  </a>
                  {copyrightParts.slice(1).join(companyName)}
                </>
              ) : (
                copyright
              )}
            </span>
          </div>
        </footer>
      </main>
      <FloatingCalculator />
      {isEnabled("ai_assistant") && <FloatingAiAssistant />}
    </div>
  );
}
