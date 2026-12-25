import { useCallback, useEffect, useState } from "react";

const CHECK_INTERVAL_MS = 2 * 60 * 1000; // Every 2 minutes

type VersionPayload = {
  buildId?: string;
  builtAt?: string;
};

function getRunningBuildId(): string | null {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="app-build-id"]');
  const value = meta?.content?.trim();
  return value ? value : null;
}

/**
 * Checks /version.json on load, every 2 minutes, on tab visibility change,
 * and on window focus. When a newer deployment buildId is detected, shows a
 * clear, non-blocking floating card so the user can refresh or continue.
 */
export function UpdatePrompt() {
  const [availableBuildId, setAvailableBuildId] = useState<string | null>(null);
  const [dismissedBuildId, setDismissedBuildId] = useState<string | null>(null);

  const checkForUpdate = useCallback(async () => {
    const currentBuildId = getRunningBuildId();
    if (!currentBuildId) return;

    try {
      const response = await fetch(`/version.json?t=${Date.now()}`, {
        cache: "no-store",
      });
      if (!response.ok) return;
      const contentType = response.headers.get("content-type") ?? "";
      if (!contentType.includes("json")) return;
      const data = (await response.json()) as VersionPayload;
      const latestBuildId = data?.buildId?.trim();
      if (latestBuildId && latestBuildId !== currentBuildId) {
        setAvailableBuildId(latestBuildId);
      }
    } catch {
      // Ignore transient network errors silently.
    }
  }, []);

  useEffect(() => {
    void checkForUpdate();
    const timer = window.setInterval(() => {
      void checkForUpdate();
    }, CHECK_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void checkForUpdate();
      }
    };
    const handleFocus = () => {
      void checkForUpdate();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleFocus);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleFocus);
    };
  }, [checkForUpdate]);

  if (!availableBuildId || availableBuildId === dismissedBuildId) {
    return null;
  }

  return (
    <aside
      className="update-prompt"
      role="alert"
      aria-live="assertive"
      aria-label="New deployment available"
    >
      <div className="update-prompt-row">
        <span className="update-prompt-icon" aria-hidden="true">↻</span>
        <div className="update-prompt-copy">
          <strong>New update available</strong>
          <p>A new version of DhanSetu has been deployed. Refresh to load the latest changes.</p>
        </div>
      </div>
      <div className="update-prompt-actions">
        <button
          className="secondary-button update-prompt-btn"
          type="button"
          onClick={() => setDismissedBuildId(availableBuildId)}
        >
          Continue
        </button>
        <button
          className="primary-button update-prompt-btn"
          type="button"
          onClick={() => window.location.reload()}
        >
          Refresh now
        </button>
      </div>
    </aside>
  );
}
