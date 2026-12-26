import { useEffect, useState, type FormEvent } from "react";
import { ActionIconButton } from "../components/ui/ActionIcon";
import { ExportButtons } from "../components/ui/ExportButtons";
import { FormField } from "../components/ui/FormField";
import {
  LifecycleFilterControls,
  LifecycleRowActions,
} from "../components/ui/LifecycleControls";
import { PageStatus } from "../components/ui/PageStatus";
import { useCustomAlert } from "../components/ui/CustomAlertService";
import { useConfirmDialog } from "../components/ui/ConfirmDialogService";
import { useFeatureConfig } from "../app/FeatureConfigContext";
import { useSession } from "../app/SessionContext";
import { getProfile, type UserProfile } from "../features/authentication/api";
import { SendNotificationModal } from "../features/communications/SendNotificationModal";
import {
  createReminder,
  deleteReminder,
  listReminders,
  setReminderStatus,
  updateReminder,
} from "../features/reminders/api";
import { reminderPage } from "../features/reminders/metadata";
import type { ReminderInput, ReminderRecord } from "../features/reminders/types";
import {
  filterLifecycleRecords,
  replaceVersion,
  type LifecycleFilters,
  type LifecyclePatch,
} from "../shared/lifecycle";

function getDefaultDueAt(): string {
  const date = new Date(Date.now() + 60 * 60 * 1000);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function formatDueAt(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function emptyForm(): ReminderInput {
  return {
    title: "",
    notes: "",
    due_at: getDefaultDueAt(),
    recipient_type: "self",
    recipient_name: "",
    recipient_email: "",
    recipient_phone: "",
  };
}

export function RemindersPage() {
  const { csrfToken } = useSession();
  const { getMeta, isEnabled } = useFeatureConfig();
  const meta = getMeta("reminders");
  const emailWhatsappEnabled = isEnabled("email_whatsapp");
  const { showAlert } = useCustomAlert();
  const { confirm } = useConfirmDialog();
  const [reminders, setReminders] = useState<ReminderRecord[]>([]);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [form, setForm] = useState<ReminderInput>(emptyForm);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [filters, setFilters] = useState<LifecycleFilters>({
    active: "active",
    current: "current",
  });
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [notifyTarget, setNotifyTarget] = useState<ReminderRecord | null>(null);

  async function load(signal?: AbortSignal) {
    setLoading(true);
    setLoadError(null);
    try {
      setReminders(await listReminders(signal));
    } catch (requestError) {
      if (!signal?.aborted) {
        setLoadError(requestError instanceof Error ? requestError.message : "Reminders could not be loaded.");
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    void getProfile(controller.signal).then(setProfile, () => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  async function submitReminder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (form.recipient_type === "other") {
      if (!(form.recipient_name ?? "").trim()) {
        showAlert("Enter the recipient's name for this reminder.", "warning");
        return;
      }
      if (!(form.recipient_email ?? "").trim() && !(form.recipient_phone ?? "").trim()) {
        showAlert("Provide at least an email address or mobile number for the recipient.", "warning");
        return;
      }
    }
    setSubmitting(true);
    try {
      await createReminder(
        {
          title: form.title.trim(),
          notes: form.notes.trim(),
          due_at: new Date(form.due_at).toISOString(),
          recipient_type: form.recipient_type,
          recipient_name: form.recipient_type === "other" ? (form.recipient_name ?? "").trim() : undefined,
          recipient_email: form.recipient_type === "other" ? (form.recipient_email ?? "").trim() : undefined,
          recipient_phone: form.recipient_type === "other" ? (form.recipient_phone ?? "").trim() : undefined,
        },
        csrfToken,
      );
      setForm(emptyForm());
      showAlert(
        form.recipient_type === "self"
          ? "Personal reminder added using your account details."
          : "Reminder added for recipient.",
      );
      await load();
    } catch (requestError) {
      showAlert(requestError instanceof Error ? requestError.message : "Reminder could not be saved.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  async function completeReminder(reminder: ReminderRecord) {
    try {
      const updated = await setReminderStatus(reminder.id, "completed", csrfToken);
      setReminders((current) => replaceVersion(current, reminder, updated));
      showAlert("Reminder completed successfully.");
    } catch (requestError) {
      showAlert(requestError instanceof Error ? requestError.message : "Reminder could not be updated.", "error");
    }
  }

  async function removeReminder(reminder: ReminderRecord) {
    const confirmed = await confirm({
      title: "Delete reminder?",
      message: `Remove "${reminder.title}" from your active reminders?`,
      confirmLabel: "Delete reminder",
    });
    if (!confirmed) return;
    try {
      await deleteReminder(reminder.id, csrfToken);
      setReminders((current) => current.filter((item) => item.id !== reminder.id));
      showAlert("Reminder deleted successfully.");
    } catch (requestError) {
      showAlert(requestError instanceof Error ? requestError.message : "Reminder could not be deleted.", "error");
    }
  }

  async function toggleLifecycle(
    reminder: ReminderRecord,
    patch: LifecyclePatch,
  ) {
    setUpdatingId(reminder.id);
    try {
      const updated = await updateReminder(reminder.id, patch, csrfToken);
      setReminders((current) => replaceVersion(current, reminder, updated));
      showAlert("Reminder status updated successfully.");
    } catch (requestError) {
      showAlert(requestError instanceof Error ? requestError.message : "Reminder status could not be updated.", "error");
    } finally {
      setUpdatingId(null);
    }
  }

  const currentReminders = reminders.filter(
    (reminder) => reminder.is_active && reminder.is_current,
  );
  const visibleReminders = filterLifecycleRecords(reminders, filters);
  const dueCount = currentReminders.filter(
    (reminder) => reminder.status === "open" && Date.parse(reminder.due_at) <= now,
  ).length;
  const upcomingCount = currentReminders.filter(
    (reminder) => reminder.status === "open" && Date.parse(reminder.due_at) > now,
  ).length;

  return (
    <>
      <section className="page-heading">
        <div>
          <p className="eyebrow">{String(meta.eyebrow || reminderPage.eyebrow)}</p>
          <h1>{String(meta.title || reminderPage.title)}</h1>
          <p className="welcome-copy">{String(meta.subtitle || meta.description || reminderPage.description)}</p>
        </div>
      </section>
      {dueCount > 0 && (
        <div className="reminder-alert" role="status" aria-live="polite">
          {dueCount} {dueCount === 1 ? "reminder is" : "reminders are"} due and need your attention.
        </div>
      )}
      {loadError && <div className="inline-alert" role="alert">{loadError}</div>}
      <section className="panel form-panel">
        <div className="panel-heading form-panel-heading">
          <div>
            <h2>{reminderPage.formTitle}</h2>
            <p>{reminderPage.formDescription}</p>
          </div>
        </div>
        <form className="entity-form" onSubmit={(event) => void submitReminder(event)}>
          <div className="direction-picker" style={{ gridColumn: "1 / -1" }} role="radiogroup" aria-label="Who is this reminder for?">
            <button
              type="button"
              role="radio"
              aria-checked={form.recipient_type === "self"}
              className={`direction-card lent${form.recipient_type === "self" ? " selected" : ""}`}
              onClick={() => setForm({ ...form, recipient_type: "self" })}
            >
              <span className="direction-card-title">For me</span>
              <span className="direction-card-sub">
                {profile?.email
                  ? `Uses your profile automatically (${profile.email}${profile.mobile_number ? ` · ${profile.mobile_number}` : ""})`
                  : "Uses your account email & mobile — no need to re-enter"}
              </span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={form.recipient_type === "other"}
              className={`direction-card borrowed${form.recipient_type === "other" ? " selected" : ""}`}
              onClick={() => setForm({ ...form, recipient_type: "other" })}
            >
              <span className="direction-card-title">For someone else</span>
              <span className="direction-card-sub">
                Remind a friend, borrower, tenant, or client via email / WhatsApp
              </span>
            </button>
          </div>

          <FormField
            id="reminder-title"
            label="Reminder"
            placeholder={form.recipient_type === "self" ? "e.g. Pay electricity bill / Home loan EMI" : "e.g. Follow up on repayment"}
            value={form.title}
            onChange={(event) => setForm({ ...form, title: event.target.value })}
            maxLength={120}
            required
          />
          <FormField
            id="reminder-due-at"
            label="Date and time"
            type="datetime-local"
            value={form.due_at}
            onChange={(event) => setForm({ ...form, due_at: event.target.value })}
            required
          />

          {form.recipient_type === "other" && (
            <>
              <FormField
                id="reminder-recipient-name"
                label="Recipient name"
                placeholder="e.g. Rahul Sharma"
                value={form.recipient_name ?? ""}
                onChange={(event) => setForm({ ...form, recipient_name: event.target.value })}
                maxLength={120}
                required
              />
              <FormField
                id="reminder-recipient-email"
                label="Recipient email (optional if phone set)"
                type="email"
                placeholder="rahul@example.com"
                value={form.recipient_email ?? ""}
                onChange={(event) => setForm({ ...form, recipient_email: event.target.value })}
              />
              <FormField
                id="reminder-recipient-phone"
                label="Recipient WhatsApp / mobile (optional)"
                type="tel"
                placeholder="e.g. 919876543210"
                value={form.recipient_phone ?? ""}
                onChange={(event) => setForm({ ...form, recipient_phone: event.target.value })}
                maxLength={32}
              />
            </>
          )}

          <FormField
            id="reminder-notes"
            label="Notes"
            value={form.notes}
            onChange={(event) => setForm({ ...form, notes: event.target.value })}
            maxLength={500}
          />
          <div className="form-actions">
            <button className="primary-button" type="submit" disabled={submitting}>
              {submitting ? "Saving…" : reminderPage.submitLabel}
            </button>
          </div>
        </form>
      </section>
      <section className="panel reminder-list-panel">
        <div className="panel-heading data-panel-heading">
          <div>
            <h2>{reminderPage.listTitle}</h2>
            <p>{dueCount} due · {upcomingCount} upcoming · {currentReminders.length - dueCount - upcomingCount} completed</p>
          </div>
          <ExportButtons
            filename="dhansetu-reminders"
            title="Reminders List"
            columns={[
              { header: "Title", value: (r) => r.title },
              { header: "Due At", value: (r) => formatDueAt(r.due_at) },
              { header: "Recipient", value: (r) => (r.recipient_type === "other" ? r.recipient_name || "Other" : "For me") },
              { header: "Status", value: (r) => r.status },
              { header: "Notes", value: (r) => r.notes },
            ]}
            rows={visibleReminders}
          />
        </div>
        <LifecycleFilterControls filters={filters} onChange={setFilters} />
        <PageStatus loading={loading} error={null} />
        {!loading && !loadError && visibleReminders.length === 0 && (
          <div className="table-empty-state">
            <strong>{reminderPage.emptyTitle}</strong>
            <p>{reminderPage.emptyDescription}</p>
          </div>
        )}
        {!loading && !loadError && visibleReminders.length > 0 && (
          <ul className="reminder-list">
            {visibleReminders.map((reminder) => {
              const isCompleted = reminder.status === "completed";
              const isDue = !isCompleted && Date.parse(reminder.due_at) <= now;
              const isOther = reminder.recipient_type === "other";
              return (
                <li className={`reminder-item${isCompleted ? " completed" : ""}`} key={reminder.id}>
                  <div className="reminder-copy">
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                      <span className={`reminder-status${isDue ? " due" : ""}`}>
                        {isCompleted ? reminderPage.completedLabel : isDue ? reminderPage.overdueLabel : reminderPage.upcomingLabel}
                      </span>
                      <span className={`health-badge health-${isOther ? "warning" : "safe"}`}>
                        {isOther ? `For ${reminder.recipient_name || "other"}` : "For me"}
                      </span>
                    </div>
                    <h3>{reminder.title}</h3>
                    {reminder.notes && <p>{reminder.notes}</p>}
                    {isOther && (reminder.recipient_email || reminder.recipient_phone) && (
                      <p className="tx-counterparty-line">
                        {[reminder.recipient_email, reminder.recipient_phone].filter(Boolean).join(" · ")}
                      </p>
                    )}
                    <time dateTime={reminder.due_at}>{formatDueAt(reminder.due_at)}</time>
                  </div>
                  <div className="reminder-actions row-actions">
                    <LifecycleRowActions
                      record={reminder}
                      disabled={updatingId !== null}
                      onToggle={(patch) => void toggleLifecycle(reminder, patch)}
                    />
                    {emailWhatsappEnabled && (
                      <ActionIconButton
                        icon="bell"
                        tooltip="Send via Email / WhatsApp"
                        tone="primary"
                        onClick={() => setNotifyTarget(reminder)}
                      />
                    )}
                    {!isCompleted && reminder.is_active && reminder.is_current && isDue && (
                      <button
                        className="secondary-button"
                        type="button"
                        style={{ minHeight: 30, padding: "0 10px", fontSize: 11 }}
                        onClick={() => {
                          setUpdatingId(reminder.id);
                          void import("../features/reminders/api")
                            .then(({ confirmReminderPayment }) => confirmReminderPayment(reminder.id, csrfToken))
                            .then((saved) => {
                              setReminders((curr) => replaceVersion(curr, reminder, saved));
                              showAlert("Payment confirmed and reminder marked complete.", "success");
                            })
                            .catch((err: unknown) => {
                              showAlert(
                                err instanceof Error ? err.message : "Could not confirm payment.",
                                "error",
                              );
                            })
                            .finally(() => setUpdatingId(null));
                        }}
                        disabled={updatingId !== null}
                      >
                        ✓ Confirm paid
                      </button>
                    )}
                    {!isCompleted && reminder.is_active && reminder.is_current && (
                      <ActionIconButton
                        icon="check"
                        tooltip="Mark complete"
                        tone="success"
                        onClick={() => void completeReminder(reminder)}
                        disabled={updatingId !== null}
                      />
                    )}
                    {reminder.is_latest_version && (reminder.is_current || !reminder.is_active) && (
                      <ActionIconButton
                        icon="trash"
                        tooltip="Delete"
                        ariaLabel={`Delete reminder: ${reminder.title}`}
                        tone="danger"
                        onClick={() => void removeReminder(reminder)}
                        disabled={updatingId !== null}
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <SendNotificationModal
        open={notifyTarget !== null}
        onClose={() => setNotifyTarget(null)}
        entityType="reminder"
        entityId={notifyTarget ? String(notifyTarget.id) : ""}
        defaultRecipientType={notifyTarget?.recipient_type ?? "self"}
        defaultEmail={notifyTarget?.recipient_email || profile?.email || ""}
        defaultPhone={notifyTarget?.recipient_phone || profile?.mobile_number || ""}
        defaultSubject={notifyTarget ? `DhanSetu Reminder: ${notifyTarget.title}` : ""}
        defaultMessage={
          notifyTarget
            ? `Reminder from DhanSetu: ${notifyTarget.title}\nDue: ${formatDueAt(notifyTarget.due_at)}${notifyTarget.notes ? `\nNotes: ${notifyTarget.notes}` : ""}`
            : ""
        }
      />
    </>
  );
}
