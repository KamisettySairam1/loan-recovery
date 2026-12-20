import { apiRequest, type PaginatedResponse } from "../../shared/api";
import type { LifecyclePatch } from "../../shared/lifecycle";
import type {
  FinanceAccountInput,
  FinanceAccountRecord,
  TransactionInput,
  TransactionRecord,
} from "./types";

export async function listTransactions(
  signal?: AbortSignal,
): Promise<TransactionRecord[]> {
  const response = await apiRequest<PaginatedResponse<TransactionRecord>>(
    "/finance/transactions/",
    { signal },
  );
  return response.results;
}

export function createTransaction(
  input: TransactionInput,
  csrfToken: string,
): Promise<TransactionRecord> {
  return apiRequest<TransactionRecord>("/finance/transactions/", {
    method: "POST",
    body: input,
    csrfToken,
  });
}

export function updateTransaction(
  id: string,
  input: Partial<TransactionInput & LifecyclePatch>,
  csrfToken: string,
): Promise<TransactionRecord> {
  return apiRequest<TransactionRecord>(`/finance/transactions/${id}/`, {
    method: "PATCH",
    body: input,
    csrfToken,
  });
}

export function updateAccount(
  id: string,
  input: Partial<FinanceAccountInput & LifecyclePatch>,
  csrfToken: string,
): Promise<FinanceAccountRecord> {
  return apiRequest<FinanceAccountRecord>(`/finance/accounts/${id}/`, {
    method: "PATCH",
    body: input,
    csrfToken,
  });
}

export function deleteTransaction(
  id: string,
  csrfToken: string,
): Promise<void> {
  return apiRequest<void>(`/finance/transactions/${id}/`, {
    method: "DELETE",
    csrfToken,
  });
}

export async function listAccounts(
  signal?: AbortSignal,
): Promise<FinanceAccountRecord[]> {
  const response = await apiRequest<PaginatedResponse<FinanceAccountRecord>>(
    "/finance/accounts/",
    { signal },
  );
  return response.results;
}

export function createAccount(
  input: FinanceAccountInput,
  csrfToken: string,
): Promise<FinanceAccountRecord> {
  return apiRequest<FinanceAccountRecord>("/finance/accounts/", {
    method: "POST",
    body: input,
    csrfToken,
  });
}
