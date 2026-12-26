import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  fetchCsrfToken,
  fetchSession,
  login as loginRequest,
  loginWithGoogle as loginWithGoogleRequest,
  logout as logoutRequest,
  register as registerRequest,
  type AuthenticatedUser,
  type Credentials,
  type RegistrationDetails,
} from "../features/authentication/api";
import { ApiError } from "../shared/api";
import { setActiveLocalePrefs } from "../shared/formatters";

type SessionContextValue = {
  user: AuthenticatedUser | null;
  csrfToken: string;
  loading: boolean;
  error: string | null;
  login: (credentials: Credentials) => Promise<AuthenticatedUser>;
  loginWithGoogle: (credential: string, replaceOldest?: boolean) => Promise<AuthenticatedUser>;
  register: (details: RegistrationDetails) => Promise<AuthenticatedUser>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [csrfToken, setCsrfToken] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const userFingerprintRef = useRef<string>("");
  const lastSyncAtRef = useRef<number>(0);
  const syncInFlightRef = useRef<boolean>(false);

  const applySession = useCallback((session: AuthenticatedUser) => {
    setActiveLocalePrefs(session.preferred_currency, session.preferred_timezone);
    const nextFingerprint = JSON.stringify({
      ...session,
      account_recovered: undefined,
      recovered_message: undefined,
    });
    if (nextFingerprint !== userFingerprintRef.current) {
      userFingerprintRef.current = nextFingerprint;
      setUser(session);
    }
  }, []);

  async function refresh() {
    const [csrf, session] = await Promise.all([
      fetchCsrfToken(),
      fetchSession(),
    ]);
    setCsrfToken(csrf);
    if (session.authenticated) {
      applySession(session);
    } else {
      userFingerprintRef.current = "";
      setUser(null);
      if (session.session_end_message) {
        setError(session.session_end_message);
      }
    }
  }

  useEffect(() => {
    let active = true;
    void Promise.all([fetchCsrfToken(), fetchSession()]).then(
      ([csrf, session]) => {
        if (!active) return;
        setCsrfToken(csrf);
        if (session.authenticated) {
          applySession(session);
        } else {
          userFingerprintRef.current = "";
          setUser(null);
        }
        if (!session.authenticated && session.session_end_message) {
          setError(session.session_end_message);
        }
        lastSyncAtRef.current = Date.now();
        setLoading(false);
      },
      (error: unknown) => {
        if (!active) return;
        setError(error instanceof Error ? error.message : "Could not connect to your account.");
        setLoading(false);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    function handleSessionEnded(event: Event) {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      const message =
        detail?.message ||
        "Your session has expired or was signed out from another device. Please sign in again.";
      setUser((current) => {
        if (current) {
          setError(message);
        }
        return null;
      });
    }
    window.addEventListener("dhansetu:session-ended", handleSessionEnded);
    return () => window.removeEventListener("dhansetu:session-ended", handleSessionEnded);
  }, []);

  // Multi-device active-tab live sync: polls every 25s ONLY while tab is visible,
  // and syncs immediately when returning to the tab or focusing the window (4s throttle).
  useEffect(() => {
    if (!user) return;
    let active = true;

    const runSync = async (force = false) => {
      if (!active || document.visibilityState !== "visible") return;
      if (syncInFlightRef.current) return;
      const now = Date.now();
      if (!force && now - lastSyncAtRef.current < 4_000) return;

      syncInFlightRef.current = true;
      lastSyncAtRef.current = now;
      try {
        const session = await fetchSession();
        if (!active) return;
        if (session.authenticated) {
          applySession(session);
          window.dispatchEvent(new CustomEvent("dhansetu:sync-tick"));
        } else {
          userFingerprintRef.current = "";
          setUser(null);
          if (session.session_end_message) {
            setError(session.session_end_message);
          }
        }
      } catch {
        // Ignore transient network hiccups during background sync
      } finally {
        syncInFlightRef.current = false;
      }
    };

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void runSync(true);
      }
    }, 25_000);

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void runSync(false);
      }
    };

    const onFocus = () => {
      void runSync(false);
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("focus", onFocus);

    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("focus", onFocus);
    };
  }, [user?.username, applySession]);

  async function authenticate(
    action: (token: string) => Promise<AuthenticatedUser>,
  ) {
    setError(null);
    try {
      let authenticatedUser: AuthenticatedUser;
      try {
        authenticatedUser = await action(csrfToken);
      } catch (requestError) {
        if (!(requestError instanceof ApiError) || requestError.status !== 403) {
          throw requestError;
        }
        const freshCsrfToken = await fetchCsrfToken();
        setCsrfToken(freshCsrfToken);
        authenticatedUser = await action(freshCsrfToken);
      }
      const refreshedCsrfToken = await fetchCsrfToken();
      setCsrfToken(refreshedCsrfToken);
      applySession(authenticatedUser);
      return authenticatedUser;
    } catch (requestError) {
      const message = requestError instanceof Error
        ? requestError.message
        : "Your request could not be completed.";
      setError(message);
      throw requestError;
    }
  }

  async function login(credentials: Credentials) {
    return authenticate((token) => loginRequest(credentials, token));
  }

  async function loginWithGoogle(credential: string, replaceOldest = false) {
    return authenticate((token) => loginWithGoogleRequest(credential, token, replaceOldest));
  }

  async function register(details: RegistrationDetails) {
    return authenticate((token) => registerRequest(details, token));
  }

  async function logout() {
    setError(null);
    await logoutRequest(csrfToken);
    userFingerprintRef.current = "";
    setUser(null);
    setCsrfToken(await fetchCsrfToken());
  }

  return (
    <SessionContext.Provider
      value={{ user, csrfToken, loading, error, login, loginWithGoogle, register, logout, refresh }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) throw new Error("useSession must be used within SessionProvider.");
  return context;
}
