import {
  createContext,
  useContext,
  useEffect,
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

type SessionContextValue = {
  user: AuthenticatedUser | null;
  csrfToken: string;
  loading: boolean;
  error: string | null;
  login: (credentials: Credentials) => Promise<void>;
  loginWithGoogle: (credential: string, replaceOldest?: boolean) => Promise<void>;
  register: (details: RegistrationDetails) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [csrfToken, setCsrfToken] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    const [csrf, session] = await Promise.all([
      fetchCsrfToken(),
      fetchSession(),
    ]);
    setCsrfToken(csrf);
    if (session.authenticated) {
      setUser(session);
    } else {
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
        setUser(session.authenticated ? session : null);
        if (!session.authenticated && session.session_end_message) {
          setError(session.session_end_message);
        }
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
      setUser(authenticatedUser);
    } catch (requestError) {
      const message = requestError instanceof Error
        ? requestError.message
        : "Your request could not be completed.";
      setError(message);
      throw requestError;
    }
  }

  async function login(credentials: Credentials) {
    await authenticate((token) => loginRequest(credentials, token));
  }

  async function loginWithGoogle(credential: string, replaceOldest = false) {
    await authenticate((token) => loginWithGoogleRequest(credential, token, replaceOldest));
  }

  async function register(details: RegistrationDetails) {
    await authenticate((token) => registerRequest(details, token));
  }

  async function logout() {
    setError(null);
    await logoutRequest(csrfToken);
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
