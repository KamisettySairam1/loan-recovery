import { useCallback, useEffect, useRef, useState } from "react";
import { getApiBaseUrl } from "../../shared/apiBaseUrl";
import { useModalScrollLock } from "./useModalScrollLock";

const CHECK_INTERVAL_MS = 2 * 60 * 1000; // Every 2 minutes
const SEEN_TS_KEY = "dhansetu-seen-build-ts";
const SEEN_COMMIT_KEY = "dhansetu-seen-build-commit";

type VersionPayload = {
  timestamp?: number;
  buildId?: string;
  commit?: string;
  builtAt?: string;
};

function getMetaContent(name: string): string {
  const meta = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  return meta?.content?.trim() ?? "";
}

function getRunningBuildTimestamp(): number | null {
  const raw = getMetaContent("app-build-timestamp");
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
    // Ignore storage errors
  }
}

function getSeenCommit(): string {
  try {
    return window.sessionStorage.getItem(SEEN_COMMIT_KEY) ?? "";
  } catch {
    return "";
  }
}

function setSeenCommit(commit: string) {
  try {
    window.sessionStorage.setItem(SEEN_COMMIT_KEY, commit);
  } catch {
    // Ignore storage errors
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
 * Dual-source deployment detector immune to CloudFront static JSON caching:
 * 1. Checks /version.json (13-digit Unix epoch ms timestamp).
 * 2. Also checks un-cached API /features/version/ (Render's live RENDER_GIT_COMMIT
 *    + optional DB brand.config.app_version_ts) with Cache-Control: no-store.
 *
 * Polls on load, every 2 minutes, on tab visibilitychange, and on window focus.
 * Shows a centered popup modal with "Continue" and "Refresh". Clicking outside
 * the modal (or pressing Escape / x) acts as "Continue".
 */
export function UpdatePrompt() {
  const [popupVersion, setPopupVersion] = useState<string | null>(null);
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

  const checkForUpdate = useCallback(async (force = false) => {
    const now = Date.now();
    if (checkingRef.current) return;
    if (!force && now - lastCheckAtRef.current < 1500) return;
    lastCheckAtRef.current = now;
    checkingRef.current = true;

    const currentTs = getRunningBuildTimestamp();
    const currentCommit = getMetaContent("app-build-commit");
    if (!currentTs && !currentCommit) {
      checkingRef.current = false;
      return;
    }

    const seenTs = getSeenTimestamp();
    const seenCommit = getSeenCommit();

    try {
      // 1. Check frontend /version.json (strict 13-digit epoch ms comparison)
      try {
        const response = await fetch(`/version.json?t=${Date.now()}`, {
          cache: "no-store",
        });
        if (response.ok && (response.headers.get("content-type") ?? "").includes("json")) {
          const data = (await response.json()) as VersionPayload;
          const latestTs = extractTimestamp(data);
          if (latestTs && currentTs) {
            if (latestTs <= currentTs) {
              if (currentTs > seenTs) setSeenTimestamp(currentTs);
            } else if (latestTs > seenTs) {
              setSeenTimestamp(latestTs);
              if (data.commit) setSeenCommit(data.commit);
              setPopupVersion(String(latestTs));
              return;
            }
          }
        }
      } catch {
        // Fall through to un-cached API check below.
      }

      // 2. Check un-cached API endpoint (bypasses Amplify CloudFront cache!)
      if (currentCommit) {
        try {
          const apiBase = getApiBaseUrl();
          const apiRes = await fetch(`${apiBase}/features/version/?t=${Date.now()}`, {
            cache: "no-store",
          });
          if (apiRes.ok && (apiRes.headers.get("content-type") ?? "").includes("json")) {
            const apiData = (await apiRes.json()) as VersionPayload;
            const latestCommit = apiData.commit?.trim() ?? "";
            if (latestCommit && latestCommit !== currentCommit && latestCommit !== seenCommit) {
              setSeenCommit(latestCommit);
              setPopupVersion(latestCommit);
            }
          }
        } catch {
          // Ignore transient network errors silently.
        }
      }
    } finally {
      checkingRef.current = false;
    }
  }, []);

  useEffect(() => {
    void checkForUpdate(true);

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void checkForUpdate();
      }
    }, CHECK_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void checkForUpdate();
      }
    };
    const handleFocus = () => {
      if (document.visibilityState === "visible") {
        void checkForUpdate();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleFocus);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleFocus);
    };
  }, [checkForUpdate]);

  const isOpen = popupVersion !== null;

  const handleContinue = useCallback(() => {
    setPopupVersion(null);
  }, []);

  const handleRefresh = useCallback(() => {
    const token = popupVersion ?? String(Date.now());
    const url = new URL(window.location.href);
    url.searchParams.set("_v", token);
    window.location.replace(url.toString());
  }, [popupVersion]);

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
