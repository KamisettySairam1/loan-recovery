import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import SvgIcon from "@mui/material/SvgIcon";
import { useFeatureConfig } from "../../app/FeatureConfigContext";
import { useSession } from "../../app/SessionContext";
import { useTheme } from "../../app/ThemeContext";
import { useModalScrollLock } from "../ui/useModalScrollLock";
import { LifestyleSimulatorModal } from "../ui/LifestyleSimulatorModal";
import { AppTooltip } from "../ui/Tooltip";
import { useReport } from "../../features/complaints/ReportModal";
import { NotificationsMenu } from "../../features/notifications/NotificationsMenu";

type NavEntry = {
  key: string;
  label: string;
  to: string;
  icon: string;
  description: string;
};

type ModuleGroup = {
  id: string;
  label: string;
  icon: string;
  order: number;
  items: NavEntry[];
};

const MODULE_ORDER = ["finance", "lending", "community", "tools"];
const DEFAULT_MODULE_LABELS: Record<string, string> = {
  finance: "Finance",
  lending: "Lending & Recovery",
  community: "Community",
  tools: "Tools",
};
const DEFAULT_MODULE_ICONS: Record<string, string> = {
  finance: "₹",
  lending: "▤",
  community: "◈",
  tools: "◷",
};

const FEEDBACK_FORM_URL =
  "https://docs.google.com/forms/d/e/1FAIpQLSfaZq2cz_gZ7JdQI-3QuQgtv4hUh8uQTVwh51BBMm1CdyoIXw/viewform?usp=publish-editor";

export function HeaderNav() {
  const { user, logout } = useSession();
  const { features, isEnabled, getMeta, getLabel } = useFeatureConfig();
  const { theme, toggleTheme } = useTheme();
  const { openReport } = useReport();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [lifestyleOpen, setLifestyleOpen] = useState(false);
  const navRef = useRef<HTMLElement>(null);

  const closeMobile = useCallback(() => setMobileOpen(false), []);
  useModalScrollLock(mobileOpen, closeMobile);

  const brandMeta = getMeta("brand");
  const brandName = String(brandMeta.display_name || "DhanSetu");
  const brandMark = String(brandMeta.mark || brandName.slice(0, 1).toUpperCase() || "D");
  const overviewMeta = getMeta("overview");
  const overviewLabel = getLabel("overview", "Overview");
  const overviewRoute = String(overviewMeta.route || "/overview");
  const overviewIcon = String(overviewMeta.icon || "⌂");
  const settingsMeta = getMeta("settings");
  const complaintsMeta = getMeta("complaints");
  const complaintsEnabled = isEnabled("complaints");
  const notificationsEnabled = isEnabled("notifications");

  const moduleGroups = useMemo<ModuleGroup[]>(() => {
    const groups = new Map<string, ModuleGroup>();
    const entries = Object.values(features)
      .filter(
        (item) =>
          item.is_enabled &&
          MODULE_ORDER.includes(item.module_key) &&
          typeof item.config.route === "string" &&
          item.config.route.trim().length > 0,
      )
      .sort((a, b) => a.sort_order - b.sort_order);

    for (const entry of entries) {
      const groupId = entry.module_key;
      const existing = groups.get(groupId);
      const navItem: NavEntry = {
        key: entry.feature_key,
        label: String(entry.config.display_name || entry.feature_key),
        to: String(entry.config.route),
        icon: String(entry.config.icon || "•"),
        description: String(entry.config.description || ""),
      };
      if (existing) {
        existing.items.push(navItem);
      } else {
        groups.set(groupId, {
          id: groupId,
          label: String(entry.config.module_label || DEFAULT_MODULE_LABELS[groupId] || groupId),
          icon: String(entry.config.module_icon || DEFAULT_MODULE_ICONS[groupId] || "•"),
          order: MODULE_ORDER.indexOf(groupId),
          items: [navItem],
        });
      }
    }

    return Array.from(groups.values()).sort((a, b) => a.order - b.order);
  }, [features]);

  useEffect(() => {
    setOpenMenu(null);
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onDocClick = (event: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  async function handleSignOut() {
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch {
      // handled cleanly by context
    }
  }

  return (
    <>
      <header className="fuse-header" ref={navRef}>
      <div className="fuse-header-left">
        <button
          className="header-icon-btn fuse-mobile-toggle"
          type="button"
          aria-label="Toggle navigation menu"
          onClick={() => setMobileOpen((curr) => !curr)}
        >
          {mobileOpen ? "×" : "☰"}
        </button>

        <NavLink className="fuse-brand" to={overviewRoute} aria-label={`${brandName} home`}>
          <span className="brand-mark">{brandMark}</span>
          <span>{brandName}</span>
        </NavLink>

        <nav className="fuse-nav" aria-label="Main navigation">
          {isEnabled("overview") && (
            <NavLink
              className={({ isActive }) => `fuse-nav-link${isActive ? " active" : ""}`}
              to={overviewRoute}
              end
            >
              <span className="fuse-nav-icon" aria-hidden="true">{overviewIcon}</span>
              <span>{overviewLabel}</span>
            </NavLink>
          )}

          {moduleGroups.map((group) => {
            const isGroupActive = group.items.some((item) => pathname.startsWith(item.to));
            const isOpen = openMenu === group.id;
            return (
              <div className="fuse-module-wrap" key={group.id}>
                <button
                  type="button"
                  className={`fuse-module-trigger${isGroupActive ? " active" : ""}${isOpen ? " open" : ""}`}
                  aria-expanded={isOpen}
                  onClick={() => setOpenMenu((curr) => (curr === group.id ? null : group.id))}
                >
                  <span className="fuse-nav-icon" aria-hidden="true">{group.icon}</span>
                  <span>{group.label}</span>
                  <span className="fuse-chevron" aria-hidden="true">▾</span>
                </button>
                {isOpen && (
                  <div className="fuse-dropdown" role="menu">
                    {group.items.map((item) => (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        role="menuitem"
                        className={({ isActive }) => `fuse-dropdown-item${isActive ? " active" : ""}`}
                      >
                        <span className="fuse-dropdown-icon" aria-hidden="true">{item.icon}</span>
                        <span className="fuse-dropdown-copy">
                          <strong>{item.label}</strong>
                          <span>{item.description}</span>
                        </span>
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </div>

      <div className="fuse-header-right">
        <AppTooltip content="Lifestyle Spend Check" delayMs={600}>
          <button
            className="header-icon-btn header-lifestyle-btn"
            type="button"
            aria-label="Open Monthly Lifestyle Spend Check"
            onClick={() => {
              setOpenMenu(null);
              setLifestyleOpen(true);
            }}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.95" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
              <path d="M21 12h-6a2 2 0 0 0 0 4h6v-4Z" />
              <path d="M8 10h4" />
              <path d="M8 14h2" />
            </svg>
          </button>
        </AppTooltip>

        {notificationsEnabled && <NotificationsMenu />}

        <button
          className="header-icon-btn"
          type="button"
          aria-label={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
          title={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
          onClick={toggleTheme}
        >
          {theme === "light" ? (
            <SvgIcon aria-hidden="true" viewBox="0 0 24 24" style={{ width: 17, height: 17 }}>
              <path d="M9.37 5.51c-.18.62-.28 1.3-.28 1.99 0 4.06 3.3 7.36 7.36 7.36.68 0 1.34-.09 1.97-.27-1.15 2.13-3.39 3.59-5.97 3.59-3.86 0-7-3.14-7-7 0-2.58 1.45-4.83 3.92-5.67zM12 2C6.48 2 2 6.48 2 12s4.48 10 10 10c4.92 0 9.02-3.56 9.84-8.25A7.5 7.5 0 0 1 12 2z" />
            </SvgIcon>
          ) : (
            <SvgIcon aria-hidden="true" viewBox="0 0 24 24" style={{ width: 17, height: 17 }}>
              <path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm-1-5h2v3h-2zm0 17h2v3h-2zM2 11h3v2H2zm17 0h3v2h-3zM4.93 4.93l1.41-1.41 2.12 2.12-1.41 1.41zm10.61 10.61 1.41-1.41 2.12 2.12-1.41 1.41zM3.52 18.07l2.12-2.12 1.41 1.41-2.12 2.12zm10.61-10.61 2.12-2.12 1.41 1.41-2.12 2.12z" />
            </SvgIcon>
          )}
        </button>

        <div className="fuse-module-wrap">
          <button
            className="header-profile-btn"
            type="button"
            aria-expanded={openMenu === "profile"}
            onClick={() => setOpenMenu((curr) => (curr === "profile" ? null : "profile"))}
          >
            <span className="header-avatar" aria-hidden="true">
              {user?.avatar_url ? (
                <img src={user.avatar_url} alt="" />
              ) : (
                (user?.display_name ?? "U").slice(0, 1).toUpperCase()
              )}
            </span>
            <span className="header-profile-name">{user?.display_name ?? "Account"}</span>
            <span className="fuse-chevron" aria-hidden="true">▾</span>
          </button>

          {openMenu === "profile" && (
            <div className="fuse-dropdown right" role="menu">
              <div style={{ padding: "8px 10px", borderBottom: "1px solid #e8eef6", marginBottom: 4 }}>
                <strong style={{ display: "block", fontSize: 12.5 }}>{user?.display_name}</strong>
                <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 4 }}>
                  {user?.display_id && <span className="display-id-pill">{user.display_id}</span>}
                  {user?.profile_completion && (
                    <span className="approval-meta">
                      Profile {user.profile_completion.percentage}%
                    </span>
                  )}
                </div>
              </div>
              <NavLink className="fuse-dropdown-item" to={String(settingsMeta.route || "/settings")} role="menuitem">
                <span className="fuse-dropdown-icon" aria-hidden="true">{String(settingsMeta.icon || "⚙")}</span>
                <span className="fuse-dropdown-copy">
                  <strong>{getLabel("settings", "Account & KYC Verification")}</strong>
                  <span>{String(settingsMeta.description || "Profile, Aadhaar, PAN & active devices")}</span>
                </span>
              </NavLink>
              {complaintsEnabled && (
                <button
                  className="fuse-dropdown-item"
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenMenu(null);
                    openReport({ targetType: "header" });
                  }}
                >
                  <span className="fuse-dropdown-icon" aria-hidden="true">{String(complaintsMeta.icon || "⚑")}</span>
                  <span className="fuse-dropdown-copy">
                    <strong>{getLabel("complaints", "File a Report / Complaint")}</strong>
                    <span>{String(complaintsMeta.description || "Flag fraud, disputes, or bugs")}</span>
                  </span>
                </button>
              )}
              <a
                className="fuse-dropdown-item"
                href={FEEDBACK_FORM_URL}
                target="_blank"
                rel="noopener noreferrer"
                role="menuitem"
                onClick={() => setOpenMenu(null)}
              >
                <span className="fuse-dropdown-icon" aria-hidden="true">💬</span>
                <span className="fuse-dropdown-copy">
                  <strong>Share Beta Feedback</strong>
                  <span>Help us improve DhanSetu (anonymous)</span>
                </span>
              </a>
              <button
                className="fuse-dropdown-item"
                type="button"
                role="menuitem"
                onClick={() => void handleSignOut()}
              >
                <span className="fuse-dropdown-icon" aria-hidden="true">↪</span>
                <span className="fuse-dropdown-copy">
                  <strong>Sign out</strong>
                  <span>End this device session safely</span>
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>

      {mobileOpen &&
        createPortal(
          <>
            <div
              className="fuse-mobile-backdrop"
              aria-hidden="true"
              onClick={closeMobile}
            />
            <nav className="fuse-mobile-menu" aria-label="Mobile navigation">
              <div className="fuse-mobile-header">
                <NavLink className="fuse-brand" to={overviewRoute} onClick={closeMobile}>
                  <span className="brand-mark">{brandMark}</span>
                  <span>{brandName}</span>
                </NavLink>
                <button
                  className="icon-close-button fuse-mobile-close"
                  type="button"
                  aria-label="Close navigation menu"
                  onClick={closeMobile}
                >
                  ×
                </button>
              </div>
              {isEnabled("overview") && (
                <NavLink
                  className={({ isActive }) => `fuse-dropdown-item${isActive ? " active" : ""}`}
                  to={overviewRoute}
                  end
                  onClick={closeMobile}
                >
                  <span className="fuse-dropdown-icon" aria-hidden="true">{overviewIcon}</span>
                  <span className="fuse-dropdown-copy">
                    <strong>{overviewLabel}</strong>
                    <span>{String(overviewMeta.description || "Dashboard summary")}</span>
                  </span>
                </NavLink>
              )}
              <button
                className="fuse-dropdown-item"
                type="button"
                onClick={() => {
                  closeMobile();
                  setLifestyleOpen(true);
                }}
              >
                <span className="fuse-dropdown-icon" aria-hidden="true">₹</span>
                <span className="fuse-dropdown-copy">
                  <strong>Lifestyle Spend Check</strong>
                  <span>Test if a spend is safe before you buy</span>
                </span>
              </button>
              {moduleGroups.map((group) => (
                <div key={group.id} style={{ display: "grid", gap: 4 }}>
                  <div className="nav-caption fuse-mobile-group-title">
                    <span aria-hidden="true">{group.icon}</span>
                    <span>{group.label}</span>
                  </div>
                  {group.items.map((item) => (
                    <NavLink
                      className={({ isActive }) => `fuse-dropdown-item${isActive ? " active" : ""}`}
                      key={item.to}
                      to={item.to}
                      onClick={closeMobile}
                    >
                      <span className="fuse-dropdown-icon" aria-hidden="true">{item.icon}</span>
                      <span className="fuse-dropdown-copy">
                        <strong>{item.label}</strong>
                        <span>{item.description}</span>
                      </span>
                    </NavLink>
                  ))}
                </div>
              ))}
              <a
                className="fuse-dropdown-item"
                href={FEEDBACK_FORM_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={closeMobile}
              >
                <span className="fuse-dropdown-icon" aria-hidden="true">💬</span>
                <span className="fuse-dropdown-copy">
                  <strong>Share Beta Feedback</strong>
                  <span>Help us improve DhanSetu</span>
                </span>
              </a>
            </nav>
          </>,
          document.body,
        )}
      <LifestyleSimulatorModal open={lifestyleOpen} onClose={() => setLifestyleOpen(false)} />
    </>
  );
}
