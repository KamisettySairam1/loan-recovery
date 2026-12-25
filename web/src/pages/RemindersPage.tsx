import { useEffect, useState, type FormEvent } from "react";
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

export function RemindersPage() {
  const { csrfToken } = useSession();
  const { getMeta, isEnabled } = useFeatureConfig();
  const meta = getMeta("reminders");
  const emailWhatsappEnabled = isEnabled("email_whatsapp");
  const { showAlert } = useCustomAlert();
  const { confirm } = useConfirmDialog();
  const [reminders, setReminders] = useState<ReminderRecord[]>([]);
  const [form, setForm] = useState<ReminderInput>({
    title: "",
    notes: "",
    due_at: getDefaultDueAt(),
  });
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
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  async function submitReminder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    try {
      await createReminder(
        { ...form, due_at: new Date(form.due_at).toISOString() },
        csrfToken,
      );
      setForm({ title: "", notes: "", due_at: getDefaultDueAt() });
      showAlert("Reminder added successfully.");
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
          <FormField
            id="reminder-title"
            label="Reminder"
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
              return (
                <li className={`reminder-item${isCompleted ? " completed" : ""}`} key={reminder.id}>
                  <div className="reminder-copy">
                    <span className={`reminder-status${isDue ? " due" : ""}`}>
                      {isCompleted ? reminderPage.completedLabel : isDue ? reminderPage.overdueLabel : reminderPage.upcomingLabel}
                    </span>
                    <h3>{reminder.title}</h3>
                    {reminder.notes && <p>{reminder.notes}</p>}
                    <time dateTime={reminder.due_at}>{formatDueAt(reminder.due_at)}</time>
                  </div>
                  <div className="reminder-actions">
                    <LifecycleRowActions
                      record={reminder}
                      disabled={updatingId !== null}
                      onToggle={(patch) => void toggleLifecycle(reminder, patch)}
                    />
                    {emailWhatsappEnabled && (
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => setNotifyTarget(reminder)}
                      >
                        Email / WhatsApp
                      </button>
                    )}
                    {!isCompleted && reminder.is_active && reminder.is_current && (
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => void completeReminder(reminder)}
                        disabled={updatingId !== null}
                      >
                        Mark complete
                      </button>
                    )}
                    {reminder.is_latest_version &&
                      (reminder.is_current || !reminder.is_active) && <button
                      className="text-button"
                      type="button"
                      onClick={() => void removeReminder(reminder)}
                      disabled={updatingId !== null}
                      aria-label={`Delete reminder: ${reminder.title}`}
                    >
                      Delete
                    </button>}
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
