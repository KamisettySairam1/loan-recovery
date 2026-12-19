import { apiRequest } from "../../shared/api";

export type AuthenticatedUser = {
  authenticated: true;
  username: string;
  display_name: string;
};

export type SessionResponse =
  | AuthenticatedUser
  | { authenticated: false };

export type Credentials = {
  username: string;
  password: string;
};

export type RegistrationDetails = Credentials & {
  email: string;
};

export async function fetchCsrfToken(): Promise<string> {
  const response = await apiRequest<{ csrf_token: string }>("/auth/csrf/");
  return response.csrf_token;
}

export function fetchSession(signal?: AbortSignal): Promise<SessionResponse> {
  return apiRequest<SessionResponse>("/auth/session/", { signal });
}

export function login(
  credentials: Credentials,
  csrfToken: string,
): Promise<AuthenticatedUser> {
  return apiRequest<AuthenticatedUser>("/auth/login/", {
    method: "POST",
    body: credentials,
    csrfToken,
  });
}

export function register(
  details: RegistrationDetails,
  csrfToken: string,
): Promise<AuthenticatedUser> {
  return apiRequest<AuthenticatedUser>("/auth/register/", {
    method: "POST",
    body: details,
    csrfToken,
  });
}

export function logout(csrfToken: string): Promise<void> {
  return apiRequest<void>("/auth/logout/", { method: "POST", csrfToken });
}
