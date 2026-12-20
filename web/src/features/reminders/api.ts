import { apiRequest, type PaginatedResponse } from "../../shared/api";
import type { LifecyclePatch } from "../../shared/lifecycle";
import type { ReminderInput, ReminderRecord, ReminderStatus } from "./types";

export async function listReminders(signal?: AbortSignal): Promise<ReminderRecord[]> {
  const response = await apiRequest<PaginatedResponse<ReminderRecord>>(
    "/reminders/",
    { signal },
  );
  return response.results;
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

export function deleteReminder(id: number, csrfToken: string): Promise<void> {
  return apiRequest<void>(`/reminders/${id}/`, {
    method: "DELETE",
    csrfToken,
  });
}
