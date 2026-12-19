import { apiRequest } from "../../shared/api";

export type ThemePreference = {
  theme: "light" | "dark";
};

export function getThemePreference(signal?: AbortSignal): Promise<ThemePreference> {
  return apiRequest<ThemePreference>("/preferences/theme/", { signal });
}

export function updateThemePreference(
  theme: ThemePreference["theme"],
  csrfToken: string,
): Promise<ThemePreference> {
  return apiRequest<ThemePreference>("/preferences/theme/", {
    method: "PATCH",
    body: { theme },
    csrfToken,
  });
}
