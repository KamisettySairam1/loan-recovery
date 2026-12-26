import { apiRequest } from "../../shared/api";

export type ReportRecord = {
  id: string;
  seq_id: number;
  display_id: string;
  category: string;
  severity: "low" | "medium" | "high" | "critical";
  target_type: string;
  target_id: string;
  target_display_id: string;
  subject: string;
  description_text: string;
  additional_points: string[];
  status: string;
  created_at: string;
};

export function submitReport(
  payload: {
    category: string;
    severity: "low" | "medium" | "high" | "critical";
    target_type: string;
    target_id?: string;
    target_display_id?: string;
    subject: string;
    description: string;
    additional_points?: string[];
  },
  csrfToken: string,
): Promise<ReportRecord> {
  return apiRequest<ReportRecord>("/complaints/", {
    method: "POST",
    body: payload,
    csrfToken,
  });
}

export function listMyReports(signal?: AbortSignal): Promise<ReportRecord[]> {
  return apiRequest<ReportRecord[]>("/complaints/", { signal });
}
