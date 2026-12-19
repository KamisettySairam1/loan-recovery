import { NavLink } from "react-router-dom";
import { useSession } from "../../app/SessionContext";

const navigationItems = [
  { label: "Overview", to: "/", icon: "⌂", end: true },
  { label: "Transactions", to: "/transactions", icon: "₹" },
  { label: "Loans", to: "/loans", icon: "▤" },
  { label: "Groups", to: "/groups", icon: "♙" },
  { label: "Reports", to: "/reports", icon: "▥" },
];

export function Sidebar() {
  const { user } = useSession();
  return (
    <aside className="sidebar">
      <NavLink className="brand" to="/" aria-label="DhanSetu home">
        <span className="brand-mark">D</span>
        <span>DhanSetu</span>
      </NavLink>

      <div className="nav-caption">WORKSPACE</div>
      <nav className="main-nav" aria-label="Main navigation">
        {navigationItems.map((item) => (
          <NavLink
            className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}
            to={item.to}
            end={item.end}
            key={item.label}
          >
            <span className="nav-icon" aria-hidden="true">{item.icon}</span>
            {item.label}
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-bottom">
        <NavLink className={({ isActive }) => `nav-item${isActive ? " active" : ""}`} to="/settings">
          <span className="nav-icon" aria-hidden="true">⚙</span>
          Settings
        </NavLink>
        <div className="profile">
          <div className="avatar" aria-hidden="true">DS</div>
          <div className="profile-copy">
            <strong>{user?.display_name ?? "Personal account"}</strong>
            <span>Financial space</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
