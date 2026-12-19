import { apiRequest } from "../../shared/api";
import type { FinancialSummary } from "./types";

export function getFinancialSummary(signal?: AbortSignal): Promise<FinancialSummary> {
  return apiRequest<FinancialSummary>("/reports/summary/", { signal });
}
