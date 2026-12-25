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
 * Checks /version.json every 2 minutes and whenever the browser tab becomes visible.
 * When a newer deployment buildId is detected, shows a non-blocking banner letting
 * the user either refresh immediately or continue without reloading.
 */
export function UpdatePrompt() {
  const [availableBuildId, setAvailableBuildId] = useState<string | null>(null);
  const [dismissedBuildId, setDismissedBuildId] = useState<string | null>(null);

  const checkForUpdate = useCallback(async () => {
    if (import.meta.env.DEV) return;
    const currentBuildId = getRunningBuildId();
    if (!currentBuildId) return;

    try {
      const response = await fetch(`/version.json?t=${Date.now()}`, {
        cache: "no-store",
        headers: {
          "Cache-Control": "no-cache",
          Pragma: "no-cache",
        },
      });
      if (!response.ok) return;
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
    if (import.meta.env.DEV) return;

    void checkForUpdate();
    const timer = window.setInterval(() => {
      void checkForUpdate();
    }, CHECK_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void checkForUpdate();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [checkForUpdate]);

  if (!availableBuildId || availableBuildId === dismissedBuildId) {
    return null;
  }

  return (
    <aside
      className="update-prompt"
      role="alert"
      aria-live="polite"
      aria-label="New deployment available"
    >
      <div className="update-prompt-copy">
        <strong>New update available</strong>
        <p>A new version has been deployed. Refresh to see the latest changes.</p>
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
          Refresh
        </button>
      </div>
    </aside>
  );
}
