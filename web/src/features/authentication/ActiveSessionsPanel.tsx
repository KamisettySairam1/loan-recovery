import { useEffect, useState } from "react";
import { useSession } from "../../app/SessionContext";
import { useConfirmDialog } from "../../components/ui/ConfirmDialogService";
import { useCustomAlert } from "../../components/ui/CustomAlertService";
import {
  listActiveSessions,
  revokeOtherSessions,
  revokeSession,
  type ActiveSessionsResponse,
  type TrackedSession,
} from "./api";

const reasonLabels: Record<string, string> = {
  user_logout: "Signed out manually",
  remote_signout: "Signed out from another device",
  signout_all: "Signed out via sign out all",
  expired: "Auto-expired after inactivity/limit",
  suspicious_device_mismatch: "Auto-logout: device signature changed",
  suspicious_ip_change: "Auto-logout: IP subnet changed",
  replaced_limit: "Replaced by newer login (device limit)",
};

function deviceIcon(type: TrackedSession["device_type"]): string {
  if (type === "mobile") return "📱";
  if (type === "tablet") return "📲";
  return "💻";
}

function formatDateTime(value: string | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function ActiveSessionsPanel() {
  const { csrfToken, refresh } = useSession();
  const { showAlert } = useCustomAlert();
  const { confirm } = useConfirmDialog();
  const [data, setData] = useState<ActiveSessionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load(signal?: AbortSignal) {
    setLoading(true);
    try {
      setData(await listActiveSessions(signal));
    } catch {
      // handled gracefully below
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, []);

  async function handleSignOutOne(session: TrackedSession) {
    const confirmed = await confirm({
      title: session.is_current_session ? "Sign out of this device?" : "Sign out remote device?",
      message: `End the session on "${session.device_label}" (${session.ip_masked})?`,
      confirmLabel: "Sign out device",
    });
    if (!confirmed) return;
    setBusyId(session.id);
    try {
      const result = await revokeSession(session.id, csrfToken);
      if (result.signed_out_current) {
        showAlert("Signed out from this device.");
        await refresh();
      } else {
        showAlert(`Signed out ${session.device_label}.`);
        await load();
      }
    } catch (err) {
      showAlert(err instanceof Error ? err.message : "Could not sign out device.", "error");
    } finally {
      setBusyId(null);
    }
  }

  async function handleSignOutOthers() {
    const confirmed = await confirm({
      title: "Sign out all other devices?",
      message: "Every other logged-in browser or device will be signed out immediately.",
      confirmLabel: "Sign out others",
    });
    if (!confirmed) return;
    setBusyId("others");
    try {
      const res = await revokeOtherSessions(csrfToken);
      showAlert(`Signed out ${res.revoked_count} other device(s).`);
      await load();
    } catch (err) {
      showAlert(err instanceof Error ? err.message : "Could not sign out other devices.", "error");
    } finally {
      setBusyId(null);
    }
  }

  const otherActiveCount = data
    ? data.active_sessions.filter((s) => !s.is_current_session).length
    : 0;

  return (
    <section className="panel form-panel" aria-label="Active devices and sessions">
      <div className="panel-heading form-panel-heading">
        <div>
          <h2>Active devices &amp; sessions</h2>
          <p>
            Track where your account is logged in, sign out remote devices anytime, and stay protected against suspicious logins.
            {data && (
              <>
                {" "}
                <strong>
                  {data.active_count} of {data.max_devices} devices active
                </strong>{" "}
                · Auto sign-out after <strong>{data.max_age_days} day(s)</strong>.
              </>
            )}
          </p>
        </div>
        {otherActiveCount > 0 && (
          <button
            className="secondary-button"
            type="button"
            disabled={busyId !== null}
            onClick={() => void handleSignOutOthers()}
          >
            Sign out other devices
          </button>
        )}
      </div>

      {loading && <p className="approval-meta">Checking active devices…</p>}

      {!loading && data && (
        <div style={{ display: "grid", gap: 10 }}>
          {data.active_sessions.map((session) => (
            <article className="approval-card" key={session.id}>
              <div className="approval-card-header">
                <div>
                  <strong>
                    <span aria-hidden="true">{deviceIcon(session.device_type)}</span>{" "}
                    {session.device_label}
                  </strong>
                  {session.is_current_session && (
                    <span className="status-pill status-approved" style={{ marginLeft: 8 }}>
                      This device
                    </span>
                  )}
                  {session.suspicious_flag && (
                    <span className="status-pill status-rejected" style={{ marginLeft: 8 }}>
                      Verify activity
                    </span>
                  )}
                </div>
                <button
                  className="row-action-button delete"
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void handleSignOutOne(session)}
                >
                  {busyId === session.id ? "Signing out…" : "Sign out"}
                </button>
              </div>
              <p className="approval-meta">
                IP: {session.ip_masked} · Signed in: {formatDateTime(session.created_at)} · Last active:{" "}
                {formatDateTime(session.last_seen_at)} · Expires: {formatDateTime(session.expires_at)}
              </p>
              {session.suspicious_note && (
                <p className="approval-note">{session.suspicious_note}</p>
              )}
            </article>
          ))}

          {data.recent_history.length > 0 && (
            <details style={{ marginTop: 6 }}>
              <summary style={{ cursor: "pointer", fontSize: 12, fontWeight: 700 }}>
                Recent sign-out &amp; security history ({data.recent_history.length})
              </summary>
              <div style={{ display: "grid", gap: 6, marginTop: 8 }}>
                {data.recent_history.map((item) => (
                  <p className="approval-meta" key={item.id}>
                    <strong>{item.device_label}</strong> ({item.ip_masked}) —{" "}
                    {reasonLabels[item.revoked_reason] || item.revoked_reason || "Ended"} ·{" "}
                    {formatDateTime(item.revoked_at)}
                  </p>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
