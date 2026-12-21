import SvgIcon from "@mui/material/SvgIcon";
import { NavLink } from "react-router-dom";
import { useSession } from "../../app/SessionContext";

const navigationItems = [
  { label: "Overview", to: "/", icon: "⌂", end: true },
  { label: "My finance", to: "/finance", icon: "◉" },
  { label: "Transactions", to: "/transactions", icon: "₹" },
  { label: "Loans", to: "/loans", icon: "▤" },
  { label: "Community", to: "/community", icon: "◈" },
  { label: "Groups", to: "/groups", icon: "♙" },
  { label: "Reminders", to: "/reminders", icon: "◷" },
  { label: "Reports", to: "/reports", icon: "▥" },
];

type SidebarProps = {
  collapsed: boolean;
  onToggle: () => void;
};

export function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const { user } = useSession();
  const today = new Date();
  const dateTime = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");
  const date = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(today);

  return (
    <aside className={`sidebar${collapsed ? " collapsed" : ""}`}>
      <div className="sidebar-brand-row">
        <NavLink className="brand" to="/" aria-label="DhanSetu home">
          <span className="brand-mark">D</span>
          <span>DhanSetu</span>
        </NavLink>
        <button
          className="sidebar-toggle"
          type="button"
          onClick={onToggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          <SvgIcon aria-hidden="true" viewBox="0 0 24 24">
            <path
              d={
                collapsed
                  ? "m6.59 16.59 1.41 1.41 6-6-6-6-1.41 1.41L11.17 12zm7 0L15 18l6-6-6-6-1.41 1.41L18.17 12z"
                  : "m17.41 7.41-1.41-1.41-6 6 6 6 1.41-1.41L12.83 12zm-7 0L9 6l-6 6 6 6 1.41-1.41L5.83 12z"
              }
            />
          </SvgIcon>
        </button>
      </div>

      <div className="nav-caption">WORKSPACE</div>
      <nav className="main-nav" aria-label="Main navigation">
        {navigationItems.map((item) => (
          <NavLink
            className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}
            to={item.to}
            end={item.end}
            key={item.label}
            title={item.label}
          >
            <span className="nav-icon" aria-hidden="true">{item.icon}</span>
            <span className="nav-label">{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-bottom">
        <NavLink
          className={({ isActive }) => `profile${isActive ? " active" : ""}`}
          to="/settings"
          title="Account preferences"
        >
          <div className="avatar" aria-hidden="true">
            {(user?.display_name ?? "U").slice(0, 1).toUpperCase()}
          </div>
          <div className="profile-copy">
            <strong>{user?.display_name ?? "Personal account"}</strong>
            <span>Account preferences</span>
            <time className="profile-date" dateTime={dateTime}>{date}</time>
          </div>
        </NavLink>
      </div>
    </aside>
  );
}
