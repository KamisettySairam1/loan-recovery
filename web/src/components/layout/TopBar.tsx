import { useLocation } from "react-router-dom";
import { AppTooltip } from "../ui/Tooltip";
import { useTheme } from "../../app/ThemeContext";

const pageTitles: Record<string, string> = {
  "/": "Overview",
  "/transactions": "Transactions",
  "/loans": "Loans",
  "/groups": "Groups",
  "/reports": "Reports",
  "/settings": "Settings",
};

const themeMetadata = {
  switchToDark: "Switch to dark theme",
  switchToLight: "Switch to light theme",
};

export function TopBar() {
  const { pathname } = useLocation();
  const { theme, toggleTheme } = useTheme();
  const title = pageTitles[pathname] ?? "Overview";
  const date = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date());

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
            {theme === "light" ? "☾" : "☀"}
          </button>
        </AppTooltip>
        <div className="topbar-divider" />
        <div className="topbar-date">{date}</div>
      </div>
    </header>
  );
}
