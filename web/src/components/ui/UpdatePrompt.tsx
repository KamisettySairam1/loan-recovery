import { useCallback, useEffect, useRef, useState } from "react";
import { useModalScrollLock } from "./useModalScrollLock";

const CHECK_INTERVAL_MS = 2 * 60 * 1000; // Every 2 minutes while tab is active
const SEEN_TS_KEY = "dhansetu-seen-build-ts";

type VersionPayload = {
  timestamp?: number;
  builtAt?: string;
};

function getRunningBuildTimestamp(): number | null {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="app-build-timestamp"]');
  const raw = meta?.content?.trim();
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function getSeenTimestamp(): number {
  try {
    const parsed = Number(window.sessionStorage.getItem(SEEN_TS_KEY));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function setSeenTimestamp(ts: number) {
  try {
    window.sessionStorage.setItem(SEEN_TS_KEY, String(ts));
  } catch {
    // Ignore storage errors in private/restricted browsers
  }
}

function extractTimestamp(payload: VersionPayload): number | null {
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
 * Single-source deployment detector using 13-digit Unix epoch ms timestamps.
 *
 * Truth table (comparing server /version.json against <meta name="app-build-timestamp">):
 * - latestTs <= currentTs : up to date or older CDN node -> sync seenTs, stay silent
 * - latestTs <= seenTs    : already prompted / refreshed for this deploy -> stay silent
 * - latestTs > currentTs && latestTs > seenTs : new deploy live!
 *     -> set seenTs = latestTs immediately, show centered popup modal
 *
 * Polling rules:
 * - Runs ONLY while document.visibilityState === "visible" (zero polling on inactive tabs)
 * - Checks every 2 minutes while active
 * - Checks immediately once when returning to the tab (visibilitychange) or window focus
 * - Never fires abruptly on the initial page load right after user pressed Refresh
 * - Throttled (2s) with an in-flight lock so tab switches trigger at most 1 request
 */
export function UpdatePrompt() {
  const [popupTs, setPopupTs] = useState<number | null>(null);
  const lastCheckAtRef = useRef(0);
  const checkingRef = useRef(false);

  // Strip temporary ?_v= cache-bust parameter after clicking Refresh.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("_v")) {
      url.searchParams.delete("_v");
      window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    }
  }, []);

  const checkForUpdate = useCallback(async () => {
    if (document.visibilityState !== "visible") return;
    if (checkingRef.current) return;

    const now = Date.now();
    if (now - lastCheckAtRef.current < 2000) return;

    const currentTs = getRunningBuildTimestamp();
    if (!currentTs) return;

    lastCheckAtRef.current = now;
    checkingRef.current = true;

    try {
      const response = await fetch(`/version.json?t=${now}`, {
        cache: "no-store",
      });
      if (!response.ok) return;
      if (!(response.headers.get("content-type") ?? "").includes("json")) return;

      const data = (await response.json()) as VersionPayload;
      const latestTs = extractTimestamp(data);
      if (!latestTs) return;

      const seenTs = getSeenTimestamp();

      // Up to date (or stale edge response older than current tab): stay silent.
      if (latestTs <= currentTs) {
        if (currentTs > seenTs) setSeenTimestamp(currentTs);
        return;
      }

      // Already prompted/refreshed for this exact deployment timestamp: stay silent.
      if (latestTs <= seenTs) {
        return;
      }

      // New deployment detected: mark seen immediately so future checks won't repeat.
      setSeenTimestamp(latestTs);
      setPopupTs(latestTs);
    } catch {
      // Ignore transient network errors silently.
    } finally {
      checkingRef.current = false;
    }
  }, []);

  useEffect(() => {
    // Sync seen baseline to the running build on mount (do NOT pop up right after load/F5).
    const currentTs = getRunningBuildTimestamp();
    if (currentTs && currentTs > getSeenTimestamp()) {
      setSeenTimestamp(currentTs);
    }

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void checkForUpdate();
      }
    }, CHECK_INTERVAL_MS);

    const handleReturnToTab = () => {
      if (document.visibilityState === "visible") {
        void checkForUpdate();
      }
    };

    document.addEventListener("visibilitychange", handleReturnToTab);
    window.addEventListener("focus", handleReturnToTab);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleReturnToTab);
      window.removeEventListener("focus", handleReturnToTab);
    };
  }, [checkForUpdate]);

  const isOpen = popupTs !== null;

  const handleContinue = useCallback(() => {
    setPopupTs(null);
  }, []);

  const handleRefresh = useCallback(() => {
    const token = popupTs ? String(popupTs) : String(Date.now());
    if (popupTs) setSeenTimestamp(popupTs);
    const url = new URL(window.location.href);
    url.searchParams.set("_v", token);
    window.location.replace(url.toString());
  }, [popupTs]);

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
        // Clicking outside the popup card acts as Continue.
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
