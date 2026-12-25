import { apiRequest } from "../../shared/api";

export type NotificationItem = {
  id: string;
  seq_id: number;
  display_id: string;
  kind: string;
  title: string;
  message: string;
  action_path: string;
  entity_type: string;
  entity_display_id: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
};

export type NotificationListResponse = {
  unread_count: number;
  results: NotificationItem[];
};

export function listNotifications(signal?: AbortSignal): Promise<NotificationListResponse> {
  return apiRequest<NotificationListResponse>("/notifications/", { signal });
}

export function markNotificationRead(
  id: string,
  csrfToken: string,
): Promise<{ notification: NotificationItem; unread_count: number }> {
  return apiRequest(`/notifications/${id}/read/`, { method: "POST", csrfToken });
}

export function markAllNotificationsRead(
  csrfToken: string,
): Promise<{ marked_count: number; unread_count: number }> {
  return apiRequest("/notifications/mark-all-read/", { method: "POST", csrfToken });
}
