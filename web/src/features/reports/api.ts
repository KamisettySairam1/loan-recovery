import { apiRequest } from "../../shared/api";
import type { FinancialSummary, SummaryPeriod } from "./types";

export function getFinancialSummary(
  signal?: AbortSignal,
  period: SummaryPeriod = "month",
): Promise<FinancialSummary> {
  const query = period === "year" ? "?period=year" : "?period=month";
  return apiRequest<FinancialSummary>(`/reports/summary/${query}`, { signal });
}
