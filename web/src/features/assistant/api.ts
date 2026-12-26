import { apiRequest } from "../../shared/api";

export type AssistantAlert = {
  severity: "info" | "warning" | "danger";
  title: string;
  message: string;
  action_label: string;
  action_path: string;
};

export type AssistantInsights = {
  health_score: number;
  summary: {
    net_position: string;
    monthly_cash_flow: string;
    savings_rate: string;
    assets_total: string;
    pending_approvals: number;
    overdue_reminders: number;
    overdue_loans: number;
    active_posts: number;
  };
  alerts: AssistantAlert[];
  alert_count: number;
  llm_configured: boolean;
};

export type AssistantMessageRecord = {
  id: string;
  prompt: string;
  reply: string;
  engine: string;
  created_at: string;
};

export function getAssistantInsights(signal?: AbortSignal): Promise<AssistantInsights> {
  return apiRequest<AssistantInsights>("/assistant/insights/", { signal });
}

export function getAssistantHistory(signal?: AbortSignal): Promise<AssistantMessageRecord[]> {
  return apiRequest<AssistantMessageRecord[]>("/assistant/history/", { signal });
}

export function askAssistant(
  question: string,
  csrfToken: string,
): Promise<AssistantMessageRecord> {
  return apiRequest<AssistantMessageRecord>("/assistant/ask/", {
    method: "POST",
    body: { question },
    csrfToken,
  });
}
