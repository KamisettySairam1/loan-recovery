import { useCallback, useEffect, useState } from "react";
import { useModalScrollLock } from "./useModalScrollLock";

const CHECK_INTERVAL_MS = 2 * 60 * 1000; // Every 2 minutes
const SEEN_BUILD_KEY = "dhansetu-seen-build-id";

type VersionPayload = {
  buildId?: string;
  builtAt?: string;
};

function getRunningBuildId(): string | null {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="app-build-id"]');
  const value = meta?.content?.trim();
  return value ? value : null;
}

function getSeenBuildId(): string | null {
  try {
    return window.sessionStorage.getItem(SEEN_BUILD_KEY);
  } catch {
    return null;
  }
}

function setSeenBuildId(buildId: string) {
  try {
    window.sessionStorage.setItem(SEEN_BUILD_KEY, buildId);
  } catch {
    // Ignore storage errors in private/restricted browsers
  }
}

/**
 * Simple, predictable deployment update checker:
 * 1. Polls /version.json every 2 minutes, on tab visibility change (returning
 *    to this tab), and on window focus.
 * 2. Compares the server's buildId against this tab's running buildId
 *    (<meta name="app-build-id">).
 * 3. If it differs AND we have not already prompted for this buildId in this
 *    tab, shows a centered popup modal with "Continue" and "Refresh" (clicking
 *    outside the popup acts as "Continue") and records this buildId as seen so
 *    subsequent polls/refreshes will not re-show the same notification.
 */
export function UpdatePrompt() {
  const [popupBuildId, setPopupBuildId] = useState<string | null>(null);

  // Clean up temporary ?_v= cache-bust param after clicking Refresh.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("_v")) {
      url.searchParams.delete("_v");
      window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    }
  }, []);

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
      if (!latestBuildId) return;

      // Matches our running build: record as seen and stay silent.
      if (latestBuildId === currentBuildId) {
        setSeenBuildId(latestBuildId);
        return;
      }

      // Already notified (or refreshed into) this exact build: don't show again.
      if (latestBuildId === getSeenBuildId()) {
        return;
      }

      // New deployment detected: mark as seen immediately so future polls won't
      // repeat the same popup, and display the centered modal.
      setSeenBuildId(latestBuildId);
      setPopupBuildId(latestBuildId);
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

  const isOpen = popupBuildId !== null;

  const handleContinue = useCallback(() => {
    setPopupBuildId(null);
  }, []);

  const handleRefresh = useCallback(() => {
    if (popupBuildId) {
      setSeenBuildId(popupBuildId);
    }
    const url = new URL(window.location.href);
    if (popupBuildId) {
      url.searchParams.set("_v", popupBuildId);
    }
    window.location.replace(url.toString());
  }, [popupBuildId]);

  useModalScrollLock(isOpen, handleContinue);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="ds-modal-backdrop update-prompt-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-prompt-title"
      aria-describedby="update-prompt-desc"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          handleContinue();
        }
      }}
    >
      <div className="ds-modal update-prompt-modal">
        <div className="ds-modal-header">
          <div className="update-prompt-title-row">
            <span className="update-prompt-icon" aria-hidden="true">↻</span>
            <h2 id="update-prompt-title">New update available</h2>
          </div>
          <button
            className="icon-close-button"
            type="button"
            aria-label="Continue without refreshing"
            title="Continue"
            onClick={handleContinue}
          >
            ×
          </button>
        </div>
        <div className="ds-modal-body">
          <p className="update-prompt-message" id="update-prompt-desc">
            A new version of DhanSetu has been deployed. Refresh to see the latest changes, or click Continue to keep working without reloading.
          </p>
        </div>
        <div className="ds-modal-footer">
          <button
            className="secondary-button"
            type="button"
            onClick={handleContinue}
          >
            Continue
          </button>
          <button
            className="primary-button"
            type="button"
            onClick={handleRefresh}
          >
            Refresh
          </button>
        </div>
      </div>
    </div>
  );
}
