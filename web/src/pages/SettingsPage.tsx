import { useEffect, useState, type FormEvent } from "react";
import { useTheme } from "../app/ThemeContext";
import { useSession } from "../app/SessionContext";
import { FormField } from "../components/ui/FormField";
import { MoneyLoader } from "../components/ui/MoneyLoader";
import {
  changePassword,
  getProfile,
  updateProfile,
  type UserProfile,
} from "../features/authentication/api";
import { ApiError } from "../shared/api";

const page = {
  eyebrow: "PREFERENCES",
  title: "Account preferences",
  description: "Manage your profile, security, and workspace appearance.",
  profile: "Personal details",
  profileDescription: "Keep your account information up to date.",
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
  const { csrfToken, logout, refresh } = useSession();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [savedProfile, setSavedProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileFieldErrors, setProfileFieldErrors] = useState<Record<string, string>>({});
  const [profileSaved, setProfileSaved] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSaved, setPasswordSaved] = useState(false);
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
      setLogoutError(requestError instanceof Error ? requestError.message : "Could not sign out.");
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile) return;
    setProfileSaving(true);
    setProfileError(null);
    setProfileFieldErrors({});
    setProfileSaved(false);
    try {
      const updatedProfile = await updateProfile(profile, csrfToken);
      setProfile(updatedProfile);
      setSavedProfile(updatedProfile);
      setProfileSaved(true);
      await refresh();
    } catch (requestError) {
      if (requestError instanceof ApiError) setProfileFieldErrors(requestError.fieldErrors);
      setProfileError(requestError instanceof Error ? requestError.message : "Profile could not be saved.");
    } finally {
      setProfileSaving(false);
    }
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError(null);
    setPasswordSaved(false);
    if (newPassword !== confirmPassword) {
      setPasswordError("The new password and confirmation do not match.");
      return;
    }
    setPasswordSaving(true);
    try {
      await changePassword(
        { current_password: currentPassword, new_password: newPassword },
        csrfToken,
      );
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSaved(true);
    } catch (requestError) {
      setPasswordError(requestError instanceof Error ? requestError.message : "Password could not be changed.");
    } finally {
      setPasswordSaving(false);
    }
  }

  return (
    <>
      <section className="page-heading">
        <div>
          <p className="eyebrow">{page.eyebrow}</p>
          <h1>{page.title}</h1>
          <p className="welcome-copy">{page.description}</p>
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
        {profileSaved && <p className="success-message" role="status">Your account details were saved.</p>}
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
            <div className="form-actions">
              <button
                className="secondary-button"
                type="button"
                disabled={!savedProfile || profileSaving}
                onClick={() => {
                  if (savedProfile) setProfile(savedProfile);
                  setProfileFieldErrors({});
                  setProfileError(null);
                  setProfileSaved(false);
                }}
              >
                Cancel
              </button>
              <button className="primary-button" type="submit" disabled={profileSaving || profileLoading}>
                {profileSaving ? "Saving…" : page.saveProfile}
              </button>
            </div>
          </form>
        )}
      </section>
      <section className="panel form-panel account-password-panel">
        <div className="panel-heading form-panel-heading">
          <div><h2>{page.password}</h2><p>{page.passwordDescription}</p></div>
        </div>
        {passwordError && <div className="inline-alert" role="alert">{passwordError}</div>}
        {passwordSaved && <p className="success-message" role="status">Your password was updated.</p>}
        <form className="entity-form" onSubmit={(event) => void savePassword(event)}>
          <FormField
            id="current-password"
            label="Current password"
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            required
          />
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
              disabled={passwordSaving}
            >
              {passwordSaving ? "Updating…" : page.savePassword}
            </button>
          </div>
        </form>
      </section>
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
        <p className="settings-note">{page.saveNote}</p>
      </section>
      <button className="secondary-button sign-out-button" type="button" onClick={() => void signOut()}>
        {page.signOut}
      </button>
    </>
  );
}
