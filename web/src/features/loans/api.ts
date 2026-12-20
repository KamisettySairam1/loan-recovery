import { apiRequest, type PaginatedResponse } from "../../shared/api";
import type { LifecyclePatch } from "../../shared/lifecycle";
import type { LoanInput, LoanRecord } from "./types";

export async function listLoans(signal?: AbortSignal): Promise<LoanRecord[]> {
  const response = await apiRequest<PaginatedResponse<LoanRecord>>("/loans/", { signal });
  return response.results;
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
