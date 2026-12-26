import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSession } from "../../app/SessionContext";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationItem,
} from "./api";

export function NotificationsMenu() {
  const { csrfToken } = useSession();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const ref = useRef<HTMLDivElement>(null);

  async function refresh(signal?: AbortSignal) {
    try {
      const data = await listNotifications(signal);
      setUnreadCount(data.unread_count);
      setItems(data.results);
    } catch {
      // ignore transient errors
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    const onSync = () => {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    };
    window.addEventListener("dhansetu:sync-tick", onSync);
    return () => {
      controller.abort();
      window.removeEventListener("dhansetu:sync-tick", onSync);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    void refresh();
    const onDocClick = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  async function handleSelect(item: NotificationItem) {
    if (!item.is_read) {
      try {
        const res = await markNotificationRead(item.id, csrfToken);
        setUnreadCount(res.unread_count);
        setItems((curr) =>
          curr.map((n) => (n.id === item.id ? { ...n, is_read: true } : n)),
        );
      } catch {
        // ignore
      }
    }
    setOpen(false);
    if (item.action_path) navigate(item.action_path);
  }

  async function handleMarkAll() {
    try {
      await markAllNotificationsRead(csrfToken);
      setUnreadCount(0);
      setItems((curr) => curr.map((n) => ({ ...n, is_read: true })));
    } catch {
      // ignore
    }
  }

  return (
    <div className="fuse-module-wrap" ref={ref}>
      <button
        className="header-icon-btn"
        type="button"
        aria-label={`Notifications (${unreadCount} unread)`}
        title="Notifications"
        onClick={() => setOpen((curr) => !curr)}
      >
        <span aria-hidden="true">🔔</span>
        {unreadCount > 0 && <span className="header-badge">{unreadCount > 99 ? "99+" : unreadCount}</span>}
      </button>

      {open && (
        <div className="fuse-dropdown right notif-dropdown" role="region" aria-label="Notifications">
          <div className="notif-header">
            <strong>Notifications ({unreadCount} unread)</strong>
            {unreadCount > 0 && (
              <button className="text-link" type="button" onClick={() => void handleMarkAll()}>
                Mark all seen
              </button>
            )}
          </div>
          <div className="notif-list">
            {items.length === 0 ? (
              <p className="approval-meta" style={{ padding: "18px 14px" }}>
                You&apos;re all caught up — no notifications yet.
              </p>
            ) : (
              items.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className={`notif-item${item.is_read ? "" : " unread"}`}
                  onClick={() => void handleSelect(item)}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                    <strong>{item.title}</strong>
                    {item.display_id && <span className="display-id-pill">{item.display_id}</span>}
                  </div>
                  {item.message && <p>{item.message}</p>}
                  <time dateTime={item.created_at}>
                    {new Date(item.created_at).toLocaleString()}
                  </time>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
