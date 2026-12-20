import { apiRequest, type PaginatedResponse } from "../../shared/api";
import type { LifecyclePatch } from "../../shared/lifecycle";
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

export function updateGroup(
  id: string,
  input: Partial<GroupInput & LifecyclePatch>,
  csrfToken: string,
): Promise<FinancialGroup> {
  return apiRequest<FinancialGroup>(`/groups/${id}/`, {
    method: "PATCH",
    body: input,
    csrfToken,
  });
}

export function deleteGroup(id: string, csrfToken: string): Promise<void> {
  return apiRequest<void>(`/groups/${id}/`, {
    method: "DELETE",
    csrfToken,
  });
}
