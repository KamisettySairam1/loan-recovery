import { useCallback, useEffect, useRef, useState } from "react";
import { useModalScrollLock } from "./useModalScrollLock";

const CHECK_INTERVAL_MS = 2 * 60 * 1000; // Every 2 minutes
const RELOADED_BUILD_KEY = "dhansetu-reloaded-build-id";

type VersionPayload = {
  buildId?: string;
  builtAt?: string;
};

function getRunningBuildId(): string | null {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="app-build-id"]');
  const value = meta?.content?.trim();
  return value ? value : null;
}

function getLastReloadedBuildId(): string | null {
  try {
    return window.sessionStorage.getItem(RELOADED_BUILD_KEY);
  } catch {
    return null;
  }
}

function setLastReloadedBuildId(buildId: string | null) {
  try {
    if (buildId) {
      window.sessionStorage.setItem(RELOADED_BUILD_KEY, buildId);
    } else {
      window.sessionStorage.removeItem(RELOADED_BUILD_KEY);
    }
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

function reloadWithCacheBust(buildId: string) {
  setLastReloadedBuildId(buildId);
  const url = new URL(window.location.href);
  url.searchParams.set("_v", buildId);
  window.location.replace(url.toString());
}

/**
 * Detects new deployments by comparing <meta name="app-build-id"> against
 * /version.json?t=<timestamp> (bypassing CDN cache).
 *
 * - On initial page load/refresh: if a CDN briefly served stale index.html,
 *   silently refreshes once with ?_v=<buildId> instead of showing a confusing
 *   popup right after the user just refreshed.
 * - While the user is actively using the app (every 2 minutes, on tab switch,
 *   or on window focus): shows a centered popup modal with "Continue" and
 *   "Refresh". Clicking outside the popup acts as "Continue".
 */
export function UpdatePrompt() {
  const [availableBuildId, setAvailableBuildId] = useState<string | null>(null);
  const [dismissedBuildId, setDismissedBuildId] = useState<string | null>(null);
  const baselineBuildRef = useRef<string | null>(null);

  // Strip temporary cache-busting ?_v= parameter after a Refresh reload.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("_v")) {
      url.searchParams.delete("_v");
      window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    }
  }, []);

  const checkForUpdate = useCallback(async (isInitialCheck = false) => {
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

      if (latestBuildId === currentBuildId) {
        baselineBuildRef.current = latestBuildId;
        setLastReloadedBuildId(null);
        setAvailableBuildId(null);
        return;
      }

      // Guard against infinite loops if a CDN serves stale HTML briefly.
      if (latestBuildId === getLastReloadedBuildId()) {
        return;
      }

      if (isInitialCheck) {
        // The user just opened or refreshed the page and received a stale cached
        // HTML shell while a newer build is live. Fetch the fresh build silently once.
        reloadWithCacheBust(latestBuildId);
        return;
      }

      // User was actively using the app when a newer deployment went live: prompt them!
      if (baselineBuildRef.current !== latestBuildId) {
        setAvailableBuildId(latestBuildId);
      }
    } catch {
      // Ignore transient network errors silently.
    }
  }, []);

  useEffect(() => {
    baselineBuildRef.current = getRunningBuildId();
    void checkForUpdate(true);

    const timer = window.setInterval(() => {
      void checkForUpdate(false);
    }, CHECK_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void checkForUpdate(false);
      }
    };
    const handleFocus = () => {
      void checkForUpdate(false);
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleFocus);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleFocus);
    };
  }, [checkForUpdate]);

  const isOpen = Boolean(availableBuildId && availableBuildId !== dismissedBuildId);

  const handleContinue = useCallback(() => {
    if (availableBuildId) {
      setDismissedBuildId(availableBuildId);
    }
  }, [availableBuildId]);

  const handleRefresh = useCallback(() => {
    if (!availableBuildId) return;
    reloadWithCacheBust(availableBuildId);
  }, [availableBuildId]);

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
        // Clicking outside the popup card counts as Continue.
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
