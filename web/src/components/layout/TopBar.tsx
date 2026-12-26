import SvgIcon from "@mui/material/SvgIcon";
import { useLocation } from "react-router-dom";
import { AppTooltip } from "../ui/Tooltip";
import { useTheme } from "../../app/ThemeContext";

const pageTitles: Record<string, string> = {
  "/": "Overview",
  "/finance": "My finance",
  "/transactions": "Transactions",
  "/loans": "Loans",
  "/community": "Community",
  "/groups": "Groups",
  "/reminders": "Reminders",
  "/reports": "Reports",
  "/settings": "Account",
};

const themeMetadata = {
  switchToDark: "Switch to dark theme",
  switchToLight: "Switch to light theme",
};

export function TopBar() {
  const { pathname } = useLocation();
  const { theme, toggleTheme } = useTheme();
  const title = pageTitles[pathname] ?? "Overview";

  return (
    <header className="topbar">
      <div className="breadcrumb">Workspace <span>/</span> {title}</div>
      <div className="topbar-actions">
        <AppTooltip content={theme === "light" ? themeMetadata.switchToDark : themeMetadata.switchToLight}>
          <button
            className="icon-button theme-toggle"
            type="button"
            aria-label={theme === "light" ? themeMetadata.switchToDark : themeMetadata.switchToLight}
            onClick={toggleTheme}
          >
            {theme === "light" ? (
              <SvgIcon aria-hidden="true" viewBox="0 0 24 24">
                <path d="M9.37 5.51c-.18.62-.28 1.3-.28 1.99 0 4.06 3.3 7.36 7.36 7.36.68 0 1.34-.09 1.97-.27-1.15 2.13-3.39 3.59-5.97 3.59-3.86 0-7-3.14-7-7 0-2.58 1.45-4.83 3.92-5.67zM12 2C6.48 2 2 6.48 2 12s4.48 10 10 10c4.92 0 9.02-3.56 9.84-8.25A7.5 7.5 0 0 1 12 2z" />
              </SvgIcon>
            ) : (
              <SvgIcon aria-hidden="true" viewBox="0 0 24 24">
                <path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm-1-5h2v3h-2zm0 17h2v3h-2zM2 11h3v2H2zm17 0h3v2h-3zM4.93 4.93l1.41-1.41 2.12 2.12-1.41 1.41zm10.61 10.61 1.41-1.41 2.12 2.12-1.41 1.41zM3.52 18.07l2.12-2.12 1.41 1.41-2.12 2.12zm10.61-10.61 2.12-2.12 1.41 1.41-2.12 2.12z" />
              </SvgIcon>
            )}
          </button>
        </AppTooltip>
      </div>
    </header>
  );
}
