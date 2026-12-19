const navigationItems = [
  { label: "Overview", href: "#overview", icon: "▦", active: true },
  { label: "Loan accounts", href: "#accounts", icon: "▤", count: "12" },
  { label: "Payments", href: "#payments", icon: "↗" },
  { label: "Customers", href: "#customers", icon: "♙" },
  { label: "Reports", href: "#reports", icon: "▥" },
];

export function Sidebar() {
  return (
    <aside className="sidebar">
      <a className="brand" href="#overview" aria-label="Loan Agency home">
        <span className="brand-mark">L</span>
        <span>Loan Agency</span>
      </a>

      <div className="nav-caption">WORKSPACE</div>
      <nav className="main-nav" aria-label="Main navigation">
        {navigationItems.map((item) => (
          <a
            className={`nav-item${item.active ? " active" : ""}`}
            href={item.href}
            aria-current={item.active ? "page" : undefined}
            key={item.label}
          >
            <span className="nav-icon" aria-hidden="true">{item.icon}</span>
            {item.label}
            {item.count && <span className="nav-count">{item.count}</span>}
          </a>
        ))}
      </nav>

      <div className="sidebar-bottom">
        <a className="nav-item" href="#settings">
          <span className="nav-icon" aria-hidden="true">⚙</span>
          Settings
        </a>
        <div className="profile">
          <div className="avatar" aria-hidden="true">AM</div>
          <div className="profile-copy">
            <strong>Alex Morgan</strong>
            <span>Administrator</span>
          </div>
          <span className="profile-menu" aria-hidden="true">···</span>
        </div>
      </div>
    </aside>
  );
}
