import { useEffect, useState, type FormEvent } from "react";
import { FormField } from "../components/ui/FormField";
import { PageStatus } from "../components/ui/PageStatus";
import { useSession } from "../app/SessionContext";
import {
  createReminder,
  deleteReminder,
  listReminders,
  setReminderStatus,
} from "../features/reminders/api";
import { reminderPage } from "../features/reminders/metadata";
import type { ReminderInput, ReminderRecord } from "../features/reminders/types";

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
  const [reminders, setReminders] = useState<ReminderRecord[]>([]);
  const [form, setForm] = useState<ReminderInput>({
    title: "",
    notes: "",
    due_at: getDefaultDueAt(),
  });
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  async function load(signal?: AbortSignal) {
    setLoading(true);
    setError(null);
    try {
      setReminders(await listReminders(signal));
    } catch (requestError) {
      if (!signal?.aborted) {
        setError(requestError instanceof Error ? requestError.message : "Reminders could not be loaded.");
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
    setError(null);
    try {
      await createReminder(
        { ...form, due_at: new Date(form.due_at).toISOString() },
        csrfToken,
      );
      setForm({ title: "", notes: "", due_at: getDefaultDueAt() });
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Reminder could not be saved.");
    } finally {
      setSubmitting(false);
    }
  }

  async function completeReminder(reminder: ReminderRecord) {
    setError(null);
    try {
      const updated = await setReminderStatus(reminder.id, "completed", csrfToken);
      setReminders((current) => current.map((item) => item.id === updated.id ? updated : item));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Reminder could not be updated.");
    }
  }

  async function removeReminder(reminder: ReminderRecord) {
    setError(null);
    try {
      await deleteReminder(reminder.id, csrfToken);
      setReminders((current) => current.filter((item) => item.id !== reminder.id));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Reminder could not be deleted.");
    }
  }

  const dueCount = reminders.filter(
    (reminder) => reminder.status === "open" && Date.parse(reminder.due_at) <= now,
  ).length;
  const upcomingCount = reminders.filter(
    (reminder) => reminder.status === "open" && Date.parse(reminder.due_at) > now,
  ).length;

  return (
    <>
      <section className="page-heading">
        <div>
          <p className="eyebrow">{reminderPage.eyebrow}</p>
          <h1>{reminderPage.title}</h1>
          <p className="welcome-copy">{reminderPage.description}</p>
        </div>
      </section>
      {dueCount > 0 && (
        <div className="reminder-alert" role="status" aria-live="polite">
          {dueCount} {dueCount === 1 ? "reminder is" : "reminders are"} due and need your attention.
        </div>
      )}
      {error && <div className="inline-alert" role="alert">{error}</div>}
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
            <p>{dueCount} due · {upcomingCount} upcoming · {reminders.length - dueCount - upcomingCount} completed</p>
          </div>
        </div>
        <PageStatus loading={loading} error={null} />
        {!loading && !error && reminders.length === 0 && (
          <div className="table-empty-state">
            <strong>{reminderPage.emptyTitle}</strong>
            <p>{reminderPage.emptyDescription}</p>
          </div>
        )}
        {!loading && !error && reminders.length > 0 && (
          <ul className="reminder-list">
            {reminders.map((reminder) => {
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
                    {!isCompleted && (
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => void completeReminder(reminder)}
                      >
                        Mark complete
                      </button>
                    )}
                    <button
                      className="text-button"
                      type="button"
                      onClick={() => void removeReminder(reminder)}
                      aria-label={`Delete reminder: ${reminder.title}`}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
