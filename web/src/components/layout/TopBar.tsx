export function TopBar() {
  const date = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date());

  return (
    <header className="topbar">
      <div className="breadcrumb">Workspace <span>/</span> Overview</div>
      <div className="topbar-actions">
        <button className="icon-button notification-button" type="button" aria-label="Notifications">
          ♧<span className="notification-dot" aria-hidden="true" />
        </button>
        <div className="topbar-divider" />
        <div className="topbar-date">{date}</div>
      </div>
    </header>
  );
}
