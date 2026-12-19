export function getApiBaseUrl(): string {
  const configuredApiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim();
  if (configuredApiBaseUrl) return configuredApiBaseUrl.replace(/\/+$/, "");
  if (import.meta.env.DEV) return "/api/v1";

  throw new Error("VITE_API_BASE_URL must be set for deployed API requests.");
}
