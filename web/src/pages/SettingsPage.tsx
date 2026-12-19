import { useState } from "react";
import { useTheme } from "../app/ThemeContext";
import { useSession } from "../app/SessionContext";

const page = {
  eyebrow: "PREFERENCES",
  title: "Settings",
  description: "Make DhanSetu work the way you prefer.",
  appearance: "Appearance",
  appearanceDescription: "Choose a comfortable theme for your financial workspace.",
  light: "Light",
  dark: "Dark",
  saveNote: "Changes are saved to your account.",
  signOut: "Sign out",
};

export function SettingsPage() {
  const { theme, setTheme, error: themeError } = useTheme();
  const { logout, error: sessionError } = useSession();
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const error = themeError ?? sessionError;

  async function signOut() {
    setLogoutError(null);
    try {
      await logout();
    } catch (requestError) {
      setLogoutError(requestError instanceof Error ? requestError.message : "Could not sign out.");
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
      {error && <div className="inline-alert" role="alert">{error}</div>}
      {logoutError && <div className="inline-alert" role="alert">{logoutError}</div>}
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
