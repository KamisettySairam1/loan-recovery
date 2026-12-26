import { useEffect, useState, type FormEvent } from "react";
import { useFeatureConfig } from "../app/FeatureConfigContext";
import { useTheme } from "../app/ThemeContext";
import { useSession } from "../app/SessionContext";
import { FormField, MoneyField, SelectField } from "../components/ui/FormField";
import { useCustomAlert } from "../components/ui/CustomAlertService";
import { useConfirmDialog } from "../components/ui/ConfirmDialogService";
import { MoneyLoader } from "../components/ui/MoneyLoader";
import { ActiveSessionsPanel } from "../features/authentication/ActiveSessionsPanel";
import { KycVerificationPanel } from "../features/authentication/KycVerificationPanel";
import {
  changePassword,
  deleteAccount,
  getProfile,
  updateProfile,
  type UserProfile,
} from "../features/authentication/api";
import {
  CURRENCY_OPTIONS,
  TIMEZONE_OPTIONS,
  setActiveLocalePrefs,
} from "../shared/formatters";
import { ApiError } from "../shared/api";

const page = {
  eyebrow: "PREFERENCES",
  title: "Account preferences",
  description: "Manage your profile, security, and workspace appearance.",
  profile: "Personal details",
  profileDescription: "Manage your contact details and income figures used in overview comparisons.",
  profileLoading: "Loading your account details…",
  password: "Change password",
  passwordDescription: "Confirm your current password before choosing a new one.",
  appearance: "Appearance",
  appearanceDescription: "Choose a comfortable theme for your financial workspace.",
  light: "Light",
  dark: "Dark",
  saveNote: "Changes are saved to your account.",
  saveProfile: "Save details",
  savePassword: "Update password",
  signOut: "Sign out",
};

export function SettingsPage() {
  const { theme, setTheme, error: themeError } = useTheme();
  const { getMeta, isEnabled } = useFeatureConfig();
  const meta = getMeta("settings");
  const kycEnabled = isEnabled("kyc_verification");
  const sessionSecurityEnabled = isEnabled("session_security");
  const { csrfToken, logout, refresh } = useSession();
  const { showAlert } = useCustomAlert();
  const { confirm } = useConfirmDialog();
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [savedProfile, setSavedProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileFieldErrors, setProfileFieldErrors] = useState<Record<string, string>>({});
  const [panNumber, setPanNumber] = useState("");
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSaving, setPasswordSaving] = useState(false);

  useEffect(() => {
    let active = true;
    void getProfile().then(
      (loadedProfile) => {
        if (!active) return;
        setProfile(loadedProfile);
        setSavedProfile(loadedProfile);
        setProfileLoading(false);
      },
      (requestError: unknown) => {
        if (!active) return;
        setProfileError(requestError instanceof Error ? requestError.message : "Profile could not be loaded.");
        setProfileLoading(false);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  async function signOut() {
    setLogoutError(null);
    try {
      await logout();
    } catch (requestError) {
      const msg = requestError instanceof Error ? requestError.message : "Could not sign out.";
      setLogoutError(msg);
      showAlert(msg, "error");
    }
  }

  async function handleDeleteAccount() {
    const ok = await confirm({
      title: "Delete (disable) your account?",
      message:
        "Your account will be disabled and signed out on all devices. You can recover your old account anytime with all your data intact simply by signing in again.",
      confirmLabel: "Delete account",
      cancelLabel: "Keep account",
    });
    if (!ok) return;
    setDeletingAccount(true);
    try {
      const res = await deleteAccount(csrfToken);
      showAlert(res.detail, "warning");
      await refresh();
    } catch (requestError) {
      showAlert(
        requestError instanceof Error ? requestError.message : "Could not delete account.",
        "error",
      );
    } finally {
      setDeletingAccount(false);
    }
  }

  async function saveLocalePref(nextCurrency: string, nextTimezone: string) {
    if (!profile) return;
    try {
      const updated = await updateProfile(
        {
          ...profile,
          preferred_currency: nextCurrency,
          preferred_timezone: nextTimezone,
        },
        csrfToken,
      );
      setProfile(updated);
      setSavedProfile(updated);
      setActiveLocalePrefs(updated.preferred_currency, updated.preferred_timezone);
      await refresh();
      showAlert(`Updated preferences (${nextCurrency} · ${nextTimezone}).`, "success");
    } catch (requestError) {
      showAlert(
        requestError instanceof Error ? requestError.message : "Could not update preferences.",
        "error",
      );
    }
  }

  const isProfileDirty = Boolean(
    profile &&
      savedProfile &&
      (profile.username.trim() !== savedProfile.username.trim() ||
        profile.email.trim() !== savedProfile.email.trim() ||
        profile.first_name.trim() !== savedProfile.first_name.trim() ||
        profile.last_name.trim() !== savedProfile.last_name.trim() ||
        profile.mobile_number.trim() !== savedProfile.mobile_number.trim() ||
        (profile.annual_gross_income ?? "") !== (savedProfile.annual_gross_income ?? "") ||
        (profile.monthly_take_home_income ?? "") !== (savedProfile.monthly_take_home_income ?? "") ||
        panNumber.trim() !== ""),
  );

  // Sync profile updates made on another device when this tab is active (never clobber local edits)
  useEffect(() => {
    let active = true;
    const onSync = () => {
      if (isProfileDirty || profileSaving || document.visibilityState !== "visible") return;
      void getProfile().then(
        (latest) => {
          if (!active) return;
          setSavedProfile(latest);
          setProfile((curr) =>
            curr && JSON.stringify(curr) === JSON.stringify(latest) ? curr : latest,
          );
        },
        () => {
          // Ignore transient background sync errors
        },
      );
    };
    window.addEventListener("dhansetu:sync-tick", onSync);
    return () => {
      active = false;
      window.removeEventListener("dhansetu:sync-tick", onSync);
    };
  }, [isProfileDirty, profileSaving]);

  const hasExistingPassword = profile?.has_password !== false;
  const isPasswordReady = Boolean(
    (hasExistingPassword ? currentPassword : true) && newPassword && confirmPassword,
  );

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile) return;
    if (!isProfileDirty) {
      showAlert("No changes to save. Update a field before saving.", "warning");
      return;
    }
    setProfileSaving(true);
    setProfileError(null);
    setProfileFieldErrors({});
    try {
      const updatedProfile = await updateProfile(
        {
          ...profile,
          pan_number: panNumber.trim().toUpperCase() || undefined,
        },
        csrfToken,
      );
      setProfile(updatedProfile);
      setSavedProfile(updatedProfile);
      setPanNumber("");
      showAlert("Your account details were saved.", "success");
      await refresh();
    } catch (requestError) {
      if (requestError instanceof ApiError) setProfileFieldErrors(requestError.fieldErrors);
      const msg = requestError instanceof Error ? requestError.message : "Profile could not be saved.";
      setProfileError(msg);
      showAlert(msg, "error");
    } finally {
      setProfileSaving(false);
    }
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError(null);
    if (newPassword !== confirmPassword) {
      const msg = "The new password and confirmation do not match.";
      setPasswordError(msg);
      showAlert(msg, "warning");
      return;
    }
    setPasswordSaving(true);
    try {
      const result = await changePassword(
        hasExistingPassword
          ? { current_password: currentPassword, new_password: newPassword }
          : { new_password: newPassword },
        csrfToken,
      );
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      if (!hasExistingPassword) {
        setProfile((current) =>
          current
            ? { ...current, has_password: true, auth_provider: result.auth_provider ?? "both" }
            : current,
        );
        setSavedProfile((current) =>
          current
            ? { ...current, has_password: true, auth_provider: result.auth_provider ?? "both" }
            : current,
        );
      }
      showAlert(result.detail || (hasExistingPassword ? "Your password was updated." : "Your password was set."), "success");
    } catch (requestError) {
      const msg = requestError instanceof Error ? requestError.message : "Password could not be changed.";
      setPasswordError(msg);
      showAlert(msg, "error");
    } finally {
      setPasswordSaving(false);
    }
  }

  return (
    <>
      <section className="page-heading">
        <div>
          <p className="eyebrow">{String(meta.eyebrow || page.eyebrow)}</p>
          <h1>{String(meta.title || page.title)}</h1>
          <p className="welcome-copy">{String(meta.subtitle || meta.description || page.description)}</p>
        </div>
      </section>
      {themeError && <div className="inline-alert" role="alert">{themeError}</div>}
      {logoutError && <div className="inline-alert" role="alert">{logoutError}</div>}
      <section className="panel form-panel account-profile-panel">
        <div className="panel-heading form-panel-heading">
          <div><h2>{page.profile}</h2><p>{page.profileDescription}</p></div>
        </div>
        {profileLoading && <MoneyLoader label={page.profileLoading} />}
        {profileError && <div className="inline-alert" role="alert">{profileError}</div>}
        {profile && (
          <form className="entity-form" onSubmit={(event) => void saveProfile(event)}>
            <FormField
              id="profile-username"
              label="Username"
              autoComplete="username"
              value={profile.username}
              onChange={(event) => setProfile({ ...profile, username: event.target.value })}
              error={profileFieldErrors.username}
              required
            />
            <FormField
              id="profile-email"
              label="Email address"
              type="email"
              autoComplete="email"
              value={profile.email}
              onChange={(event) => setProfile({ ...profile, email: event.target.value })}
              error={profileFieldErrors.email}
            />
            <FormField
              id="profile-first-name"
              label="First name"
              autoComplete="given-name"
              value={profile.first_name}
              onChange={(event) => setProfile({ ...profile, first_name: event.target.value })}
              error={profileFieldErrors.first_name}
            />
            <FormField
              id="profile-last-name"
              label="Last name"
              autoComplete="family-name"
              value={profile.last_name}
              onChange={(event) => setProfile({ ...profile, last_name: event.target.value })}
              error={profileFieldErrors.last_name}
            />
            <FormField
              id="profile-mobile"
              label="Mobile number"
              type="tel"
              autoComplete="tel"
              value={profile.mobile_number}
              onChange={(event) => setProfile({ ...profile, mobile_number: event.target.value })}
              error={profileFieldErrors.mobile_number}
            />
            <MoneyField
              id="profile-annual-gross-income"
              label="Annual gross income (INR)"
              value={profile.annual_gross_income ?? ""}
              onValueChange={(value) =>
                setProfile({
                  ...profile,
                  annual_gross_income: value || null,
                })
              }
              error={profileFieldErrors.annual_gross_income}
            />
            <MoneyField
              id="profile-monthly-take-home-income"
              label="Monthly take-home pay (INR)"
              value={profile.monthly_take_home_income ?? ""}
              onValueChange={(value) =>
                setProfile({
                  ...profile,
                  monthly_take_home_income: value || null,
                })
              }
              error={profileFieldErrors.monthly_take_home_income}
            />
            <div className="profile-pan-field">
              <FormField
                id="profile-pan-number"
                label="PAN number"
                type="text"
                autoComplete="off"
                autoCapitalize="characters"
                maxLength={10}
                minLength={10}
                pattern="[A-Za-z]{5}[0-9]{4}[A-Za-z]"
                value={panNumber}
                placeholder={profile.has_pan ? "Enter a new PAN to replace" : "Required to complete your profile"}
                onChange={(event) =>
                  setPanNumber(event.target.value.toUpperCase().replace(/\s/g, ""))
                }
                required={!profile.has_pan}
                error={profileFieldErrors.pan_number}
              />
              <p className="settings-note">
                {profile.has_pan
                  ? `PAN on file: ${profile.pan_masked}. The full number is encrypted and never returned.`
                  : "PAN is required to save your profile. It is encrypted before storage and only its last four characters are shown."}
              </p>
            </div>
            <div className="form-actions">
              <button
                className="secondary-button"
                type="button"
                disabled={!savedProfile || !isProfileDirty || profileSaving}
                onClick={() => {
                  if (savedProfile) setProfile(savedProfile);
                  setPanNumber("");
                  setProfileFieldErrors({});
                  setProfileError(null);
                }}
              >
                Cancel
              </button>
              <button
                className="primary-button"
                type="submit"
                disabled={!isProfileDirty || profileSaving || profileLoading}
                title={!isProfileDirty ? "Make a change before saving" : undefined}
              >
                {profileSaving ? "Saving…" : page.saveProfile}
              </button>
            </div>
          </form>
        )}
      </section>
      <section className="panel form-panel account-password-panel">
        <div className="panel-heading form-panel-heading">
          <div>
            <h2>{hasExistingPassword ? page.password : "Set a password"}</h2>
            <p>
              {hasExistingPassword
                ? page.passwordDescription
                : "Your account currently uses Google sign-in. Add a password so you can also sign in with your username or email."}
            </p>
          </div>
        </div>
        {passwordError && <div className="inline-alert" role="alert">{passwordError}</div>}
        <form className="entity-form" onSubmit={(event) => void savePassword(event)}>
          {hasExistingPassword && (
            <FormField
              id="current-password"
              label="Current password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              required
            />
          )}
          <FormField
            id="new-password"
            label="New password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            required
          />
          <FormField
            id="confirm-password"
            label="Confirm new password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            required
          />
          <div className="form-actions">
            <button
              className="primary-button"
              type="submit"
              disabled={!isPasswordReady || passwordSaving}
            >
              {passwordSaving
                ? hasExistingPassword
                  ? "Updating…"
                  : "Setting…"
                : hasExistingPassword
                  ? page.savePassword
                  : "Set password"}
            </button>
          </div>
        </form>
      </section>
      {kycEnabled && (
        <KycVerificationPanel profile={profile} onUpdated={(next) => { setProfile(next); setSavedProfile(next); }} />
      )}
      {sessionSecurityEnabled && <ActiveSessionsPanel />}
      <section className="panel settings-panel">
        <div className="settings-copy">
          <h2>{page.appearance}</h2>
          <p>{page.appearanceDescription}</p>
        </div>
        <div className="theme-choice" role="group" aria-label={page.appearance}>
          <button
            className={`theme-choice-button${theme === "light" ? " selected" : ""}`}
            type="button"
            aria-pressed={theme === "light"}
            onClick={() => setTheme("light")}
          >
            <span className="theme-preview theme-preview-light" aria-hidden="true" />
            {page.light}
          </button>
          <button
            className={`theme-choice-button${theme === "dark" ? " selected" : ""}`}
            type="button"
            aria-pressed={theme === "dark"}
            onClick={() => setTheme("dark")}
          >
            <span className="theme-preview theme-preview-dark" aria-hidden="true" />
            {page.dark}
          </button>
        </div>
        <div className="settings-locale-grid" style={{ gridColumn: "1 / -1", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12, marginTop: 6 }}>
          <SelectField
            id="pref-currency"
            label="Preferred currency"
            options={CURRENCY_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label }))}
            value={profile?.preferred_currency ?? "INR"}
            onChange={(nextCur) => {
              void saveLocalePref(nextCur, profile?.preferred_timezone ?? "Asia/Kolkata");
            }}
          />
          <SelectField
            id="pref-timezone"
            label="Preferred timezone"
            options={TIMEZONE_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label }))}
            value={profile?.preferred_timezone ?? "Asia/Kolkata"}
            onChange={(nextTz) => {
              void saveLocalePref(profile?.preferred_currency ?? "INR", nextTz);
            }}
          />
        </div>
        <p className="settings-note">{page.saveNote}</p>
      </section>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginTop: 15 }}>
        <button className="secondary-button" type="button" onClick={() => void signOut()}>
          {page.signOut}
        </button>
        <button
          className="confirm-destructive-button"
          type="button"
          disabled={deletingAccount}
          onClick={() => void handleDeleteAccount()}
        >
          {deletingAccount ? "Disabling…" : "Delete account"}
        </button>
      </div>
    </>
  );
}
