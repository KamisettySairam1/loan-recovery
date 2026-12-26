import { apiRequest } from "../../shared/api";

export type ProfileCompletion = {
  percentage: number;
  completed_count: number;
  total_count: number;
  missing_fields: Array<{ key: string; label: string; weight: number }>;
  is_complete: boolean;
  meets_action_threshold?: boolean;
  required_for_actions?: number;
};

export type GoogleAuthConfig = {
  enabled: boolean;
  client_id: string;
};

export type AuthenticatedUser = {
  authenticated: true;
  display_id?: string;
  username: string;
  display_name: string;
  auth_provider?: string;
  has_password?: boolean;
  avatar_url?: string;
  preferred_currency?: string;
  preferred_timezone?: string;
  email_verified?: boolean;
  account_recovered?: boolean;
  recovered_message?: string;
  kyc_status?: string;
  digilocker_verified?: boolean;
  profile_completion?: ProfileCompletion;
};

export type SessionResponse =
  | AuthenticatedUser
  | {
      authenticated: false;
      session_end_reason?: string;
      session_end_message?: string;
    };

export type Credentials = {
  username: string;
  password: string;
  replace_oldest?: boolean;
};

export type TrackedSession = {
  id: string;
  device_label: string;
  browser: string;
  os_name: string;
  device_type: "desktop" | "mobile" | "tablet" | "other";
  ip_masked: string;
  is_active: boolean;
  is_current_session: boolean;
  suspicious_flag: boolean;
  suspicious_note: string;
  revoked_reason: string;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  revoked_at: string | null;
};

export type ActiveSessionsResponse = {
  max_devices: number;
  max_age_days: number;
  strict_ip: boolean;
  active_count: number;
  active_sessions: TrackedSession[];
  recent_history: TrackedSession[];
};

export type RegistrationDetails = Credentials & {
  email: string;
  email_otp?: string;
};

export type UserProfile = {
  display_id?: string;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  mobile_number: string;
  annual_gross_income: string | null;
  monthly_take_home_income: string | null;
  pan_masked: string | null;
  has_pan: boolean;
  has_profile_photo?: boolean;
  has_aadhaar_front?: boolean;
  aadhaar_masked?: string | null;
  address_preview?: string;
  city?: string;
  postal_code?: string;
  country?: string;
  kyc_status?: string;
  digilocker_verified?: boolean;
  auth_provider?: string;
  has_password?: boolean;
  avatar_url?: string;
  preferred_currency?: string;
  preferred_timezone?: string;
  email_verified?: boolean;
  profile_completion?: ProfileCompletion;
};

export type ProfileChanges = Omit<
  UserProfile,
  | "display_id"
  | "pan_masked"
  | "has_pan"
  | "has_profile_photo"
  | "has_aadhaar_front"
  | "aadhaar_masked"
  | "address_preview"
  | "kyc_status"
  | "digilocker_verified"
  | "auth_provider"
  | "has_password"
  | "avatar_url"
  | "profile_completion"
> & {
  pan_number?: string;
  address?: string;
};

export type PasswordChanges = {
  current_password?: string;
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

export function fetchGoogleAuthConfig(signal?: AbortSignal): Promise<GoogleAuthConfig> {
  return apiRequest<GoogleAuthConfig>("/auth/google/config/", { signal });
}

export function loginWithGoogle(
  credential: string,
  csrfToken: string,
  replaceOldest = false,
): Promise<AuthenticatedUser> {
  return apiRequest<AuthenticatedUser>("/auth/google/", {
    method: "POST",
    body: { credential, replace_oldest: replaceOldest },
    csrfToken,
  });
}

export function listActiveSessions(signal?: AbortSignal): Promise<ActiveSessionsResponse> {
  return apiRequest<ActiveSessionsResponse>("/auth/sessions/", { signal });
}

export function revokeSession(
  sessionId: string,
  csrfToken: string,
): Promise<{ revoked: boolean; signed_out_current: boolean }> {
  return apiRequest<{ revoked: boolean; signed_out_current: boolean }>(
    `/auth/sessions/${sessionId}/`,
    { method: "DELETE", csrfToken },
  );
}

export function revokeOtherSessions(
  csrfToken: string,
): Promise<{ revoked_count: number }> {
  return apiRequest<{ revoked_count: number }>("/auth/sessions/revoke-others/", {
    method: "POST",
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
): Promise<{ detail: string; has_password?: boolean; auth_provider?: string }> {
  return apiRequest<{ detail: string; has_password?: boolean; auth_provider?: string }>("/auth/password/", {
    method: "POST",
    body: passwords,
    csrfToken,
  });
}

export function requestPasswordResetOtp(
  email: string,
  csrfToken: string,
): Promise<{ detail: string }> {
  return apiRequest<{ detail: string }>("/auth/password/forgot/", {
    method: "POST",
    body: { email },
    csrfToken,
  });
}

export function resetPasswordWithOtp(
  payload: {
    email: string;
    otp: string;
    new_password: string;
    confirm_password: string;
  },
  csrfToken: string,
): Promise<{ detail: string }> {
  return apiRequest<{ detail: string }>("/auth/password/reset/", {
    method: "POST",
    body: payload,
    csrfToken,
  });
}

export function sendSignupEmailOtp(
  payload: { email: string; username?: string },
  csrfToken: string,
): Promise<{ detail: string; email_mode?: string }> {
  return apiRequest<{ detail: string; email_mode?: string }>("/auth/register/send-otp/", {
    method: "POST",
    body: payload,
    csrfToken,
  });
}

export function deleteAccount(csrfToken: string): Promise<{ detail: string }> {
  return apiRequest<{ detail: string }>("/auth/account/delete/", {
    method: "POST",
    csrfToken,
  });
}

export function changePasswordWithCredentials(
  payload: {
    identifier: string;
    old_password: string;
    new_password: string;
    confirm_password: string;
  },
  csrfToken: string,
): Promise<{ detail: string }> {
  return apiRequest<{ detail: string }>("/auth/password/change-with-credentials/", {
    method: "POST",
    body: payload,
    csrfToken,
  });
}
