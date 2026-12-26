import { apiRequest, fetchAllPages } from "../../shared/api";
import type { LifecyclePatch } from "../../shared/lifecycle";
import type { ReminderInput, ReminderRecord, ReminderStatus } from "./types";

export async function listReminders(signal?: AbortSignal): Promise<ReminderRecord[]> {
  return fetchAllPages<ReminderRecord>("/reminders/", signal);
}

export function createReminder(
  reminder: ReminderInput,
  csrfToken: string,
): Promise<ReminderRecord> {
  return apiRequest<ReminderRecord>("/reminders/", {
    method: "POST",
    body: reminder,
    csrfToken,
  });
}

export function setReminderStatus(
  id: number,
  status: ReminderStatus,
  csrfToken: string,
): Promise<ReminderRecord> {
  return apiRequest<ReminderRecord>(`/reminders/${id}/`, {
    method: "PATCH",
    body: { status },
    csrfToken,
  });
}

export function updateReminder(
  id: number,
  input: Partial<ReminderInput & LifecyclePatch>,
  csrfToken: string,
): Promise<ReminderRecord> {
  return apiRequest<ReminderRecord>(`/reminders/${id}/`, {
    method: "PATCH",
    body: input,
    csrfToken,
  });
}

export function confirmReminderPayment(
  id: number,
  csrfToken: string,
): Promise<ReminderRecord> {
  return apiRequest<ReminderRecord>(`/reminders/${id}/confirm-payment/`, {
    method: "POST",
    csrfToken,
  });
}

export function deleteReminder(id: number, csrfToken: string): Promise<void> {
  return apiRequest<void>(`/reminders/${id}/`, {
    method: "DELETE",
    csrfToken,
  });
}
