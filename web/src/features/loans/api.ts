import { apiRequest, type PaginatedResponse } from "../../shared/api";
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
