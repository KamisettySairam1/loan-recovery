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

export type UserProfile = {
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  mobile_number: string;
  annual_gross_income: string | null;
  monthly_take_home_income: string | null;
  pan_masked: string | null;
  has_pan: boolean;
};

export type ProfileChanges = Omit<UserProfile, "pan_masked" | "has_pan"> & {
  pan_number?: string;
};

export type PasswordChanges = {
  current_password: string;
  new_password: string;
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

export function getProfile(signal?: AbortSignal): Promise<UserProfile> {
  return apiRequest<UserProfile>("/auth/profile/", { signal });
}

export function updateProfile(
  profile: ProfileChanges,
  csrfToken: string,
): Promise<UserProfile> {
  return apiRequest<UserProfile>("/auth/profile/", {
    method: "PATCH",
    body: profile,
    csrfToken,
  });
}

export function changePassword(
  passwords: PasswordChanges,
  csrfToken: string,
): Promise<{ detail: string }> {
  return apiRequest<{ detail: string }>("/auth/password/", {
    method: "POST",
    body: passwords,
    csrfToken,
  });
}
