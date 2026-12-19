import { apiRequest, type PaginatedResponse } from "../../shared/api";
import type { FinancialGroup, GroupInput } from "./types";

export async function listGroups(signal?: AbortSignal): Promise<FinancialGroup[]> {
  const response = await apiRequest<PaginatedResponse<FinancialGroup>>("/groups/", { signal });
  return response.results;
}

export function createGroup(
  input: GroupInput,
  csrfToken: string,
): Promise<FinancialGroup> {
  return apiRequest<FinancialGroup>("/groups/", {
    method: "POST",
    body: input,
    csrfToken,
  });
}
