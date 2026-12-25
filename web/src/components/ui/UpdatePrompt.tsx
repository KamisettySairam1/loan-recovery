import { useCallback, useEffect, useState } from "react";
import { useModalScrollLock } from "./useModalScrollLock";

const CHECK_INTERVAL_MS = 2 * 60 * 1000; // Every 2 minutes
const SEEN_TS_KEY = "dhansetu-seen-build-ts";

type VersionPayload = {
  timestamp?: number;
  buildId?: string;
  builtAt?: string;
};

function getRunningBuildTimestamp(): number | null {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="app-build-timestamp"]');
  const raw = meta?.content?.trim();
  if (raw) {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

function getSeenBuildTimestamp(): number {
  try {
    const raw = window.sessionStorage.getItem(SEEN_TS_KEY);
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function setSeenBuildTimestamp(ts: number) {
  try {
    window.sessionStorage.setItem(SEEN_TS_KEY, String(ts));
  } catch {
    // Ignore storage errors in private/restricted browsers
  }
}

function extractServerTimestamp(payload: VersionPayload): number | null {
  if (typeof payload.timestamp === "number" && Number.isFinite(payload.timestamp) && payload.timestamp > 0) {
    return payload.timestamp;
  }
  if (typeof payload.builtAt === "string") {
    const parsed = Date.parse(payload.builtAt);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

/**
 * Deployment update detector using 13-digit Unix epoch timestamps (ms):
 * 1. Polls /version.json?t=<now> on load, every 2 minutes, when returning to
 *    the tab (visibilitychange), and on window focus.
 * 2. Strictly checks latestTs > currentTs && latestTs > seenTs so an older
 *    cached response can NEVER trigger a false popup.
 * 3. Once shown, immediately stores seenTs = latestTs so subsequent polls or
 *    refreshes do not repeat the popup for the same deployment.
 */
export function UpdatePrompt() {
  const [popupTimestamp, setPopupTimestamp] = useState<number | null>(null);

  // Strip temporary ?_v= cache-bust parameter after clicking Refresh.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("_v")) {
      url.searchParams.delete("_v");
      window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    }
  }, []);

  const checkForUpdate = useCallback(async () => {
    const currentTs = getRunningBuildTimestamp();
    if (!currentTs) return;

    try {
      const response = await fetch(`/version.json?t=${Date.now()}`, {
        cache: "no-store",
      });
      if (!response.ok) return;
      const contentType = response.headers.get("content-type") ?? "";
      if (!contentType.includes("json")) return;
      const data = (await response.json()) as VersionPayload;
      const latestTs = extractServerTimestamp(data);
      if (!latestTs) return;

      const seenTs = getSeenBuildTimestamp();

      // Up to date (or server response is older): sync baseline and stay silent.
      if (latestTs <= currentTs) {
        if (currentTs > seenTs) setSeenBuildTimestamp(currentTs);
        return;
      }

      // Already notified (or refreshed) for this timestamp: do not repeat.
      if (latestTs <= seenTs) {
        return;
      }

      // Newer deployment detected: update seen timestamp immediately and open popup.
      setSeenBuildTimestamp(latestTs);
      setPopupTimestamp(latestTs);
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

  const isOpen = popupTimestamp !== null;

  const handleContinue = useCallback(() => {
    setPopupTimestamp(null);
  }, []);

  const handleRefresh = useCallback(() => {
    if (popupTimestamp) {
      setSeenBuildTimestamp(popupTimestamp);
    }
    const url = new URL(window.location.href);
    if (popupTimestamp) {
      url.searchParams.set("_v", String(popupTimestamp));
    }
    window.location.replace(url.toString());
  }, [popupTimestamp]);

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
