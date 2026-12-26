import { apiRequest, fetchAllPages } from "../../shared/api";
import type { LifecyclePatch } from "../../shared/lifecycle";
import type { LoanInput, LoanRecord, LoanScheduleResponse } from "./types";

export async function listLoans(signal?: AbortSignal): Promise<LoanRecord[]> {
  return fetchAllPages<LoanRecord>("/loans/", signal);
}

export function fetchLoanSchedule(
  id: string,
  signal?: AbortSignal,
): Promise<LoanScheduleResponse> {
  return apiRequest<LoanScheduleResponse>(`/loans/${id}/schedule/`, { signal });
}

export function createLoan(input: LoanInput, csrfToken: string): Promise<LoanRecord> {
  return apiRequest<LoanRecord>("/loans/", {
    method: "POST",
    body: input,
    csrfToken,
  });
}

export function updateLoan(
  id: string,
  input: Partial<LoanInput & LifecyclePatch>,
  csrfToken: string,
): Promise<LoanRecord> {
  return apiRequest<LoanRecord>(`/loans/${id}/`, {
    method: "PATCH",
    body: input,
    csrfToken,
  });
}

export function deleteLoan(id: string, csrfToken: string): Promise<void> {
  return apiRequest<void>(`/loans/${id}/`, {
    method: "DELETE",
    csrfToken,
  });
}
