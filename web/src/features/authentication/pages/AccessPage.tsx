import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useFeatureConfig } from "../../../app/FeatureConfigContext";
import { useSession } from "../../../app/SessionContext";
import { FormField } from "../../../components/ui/FormField";
import { ApiError } from "../../../shared/api";
import { fetchGoogleAuthConfig, type GoogleAuthConfig, type TrackedSession } from "../api";

type AccessPageProps = {
  mode: "login" | "register";
};

type GoogleAccountsId = {
  initialize: (config: {
    client_id: string;
    callback: (response: { credential?: string }) => void;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: Record<string, string | number>,
  ) => void;
};

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsId;
      };
    };
  }
}

const copy = {
  login: {
    eyebrow: "WELCOME BACK",
    title: "Sign in to DhanSetu",
    description: "Access your personal finances securely.",
    submit: "Sign in",
    switchText: "New to DhanSetu?",
    switchLabel: "Create an account",
    switchPath: "/register",
  },
  register: {
    eyebrow: "YOUR FINANCIAL SPACE",
    title: "Create your account",
    description: "Start managing your finances in one place.",
    submit: "Create account",
    switchText: "Already have an account?",
    switchLabel: "Sign in",
    switchPath: "/login",
  },
} satisfies Record<
  string,
  {
    eyebrow: string;
    title: string;
    description: string;
    submit: string;
    switchText: string;
    switchLabel: string;
    switchPath: string;
  }
>;

function GoogleLogo() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.5 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.45c-.28 1.5-1.13 2.77-2.4 3.62v3.01h3.88c2.27-2.09 3.57-5.17 3.57-8.84z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.88-3.01c-1.07.72-2.45 1.15-4.05 1.15-3.12 0-5.76-2.11-6.7-4.94H1.29v3.11C3.26 21.32 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.3 14.3A7.2 7.2 0 0 1 4.92 12c0-.8.14-1.57.38-2.3V6.59H1.29A11.98 11.98 0 0 0 0 12c0 1.93.46 3.76 1.29 5.41l4.01-3.11z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.68 1.29 6.59L5.3 9.7c.94-2.83 3.58-4.94 6.7-4.94z"
      />
    </svg>
  );
}

export function AccessPage({ mode }: AccessPageProps) {
  const { user, login, loginWithGoogle, register, error, loading } = useSession();
  const { getMeta, isEnabled } = useFeatureConfig();
  const brandMeta = getMeta("brand");
  const brandName = String(brandMeta.display_name || "DhanSetu");
  const brandMark = String(brandMeta.mark || brandName.slice(0, 1).toUpperCase() || "D");
  const googleAuthEnabled = isEnabled("google_auth");
  const googleAuthLabel = String(getMeta("google_auth").display_name || "Continue with Google");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [googleConfig, setGoogleConfig] = useState<GoogleAuthConfig | null>(null);
  const [deviceConflict, setDeviceConflict] = useState<{
    message: string;
    sessions: TrackedSession[];
    pendingGoogleCredential?: string;
  } | null>(null);
  const googleButtonRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const page = copy[mode];

  useEffect(() => {
    setUsername("");
    setEmail("");
    setPassword("");
    setFieldErrors({});
    setDeviceConflict(null);
  }, [mode]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchGoogleAuthConfig(controller.signal).then(
      (config) => setGoogleConfig(config),
      () => setGoogleConfig({ enabled: false, client_id: "" }),
    );
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!googleConfig?.enabled || !googleConfig.client_id || !googleButtonRef.current) {
      return;
    }

    const redirectTo = (location.state as { from?: string } | null)?.from ?? "/overview";
    let active = true;

    const renderGoogleButton = () => {
      if (!active || !googleButtonRef.current || !window.google?.accounts?.id) return;
      googleButtonRef.current.innerHTML = "";
      window.google.accounts.id.initialize({
        client_id: googleConfig.client_id,
        callback: (response) => {
          if (!response.credential) return;
          const cred = response.credential;
          setSubmitting(true);
          setDeviceConflict(null);
          void loginWithGoogle(cred).then(
            () => navigate(redirectTo, { replace: true }),
            (requestError: unknown) => {
              if (
                requestError instanceof ApiError &&
                requestError.status === 409 &&
                typeof requestError.payload === "object" &&
                requestError.payload !== null &&
                (requestError.payload as { code?: string }).code === "max_devices_reached"
              ) {
                const payload = requestError.payload as { active_sessions?: TrackedSession[] };
                setDeviceConflict({
                  message: requestError.message,
                  sessions: payload.active_sessions ?? [],
                  pendingGoogleCredential: cred,
                });
              }
              setSubmitting(false);
            },
          );
        },
      });
      window.google.accounts.id.renderButton(googleButtonRef.current, {
        theme: "outline",
        size: "large",
        shape: "rectangular",
        text: "continue_with",
        width: 340,
      });
    };

    if (window.google?.accounts?.id) {
      renderGoogleButton();
      return () => {
        active = false;
      };
    }

    const existingScript = document.getElementById("google-gsi-client");
    if (existingScript) {
      existingScript.addEventListener("load", renderGoogleButton);
      return () => {
        active = false;
        existingScript.removeEventListener("load", renderGoogleButton);
      };
    }

    const script = document.createElement("script");
    script.id = "google-gsi-client";
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = renderGoogleButton;
    document.head.appendChild(script);

    return () => {
      active = false;
      script.onload = null;
    };
  }, [googleConfig, location.state, loginWithGoogle, navigate]);

  if (!loading && user) return <Navigate to="/overview" replace />;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setFieldErrors({});
    setDeviceConflict(null);
    try {
      if (mode === "login") {
        await login({ username, password });
      } else {
        await register({ username, email, password });
      }
      const redirectTo = (location.state as { from?: string } | null)?.from ?? "/overview";
      navigate(redirectTo, { replace: true });
    } catch (requestError) {
      if (requestError instanceof ApiError) {
        setFieldErrors(requestError.fieldErrors);
        if (
          requestError.status === 409 &&
          typeof requestError.payload === "object" &&
          requestError.payload !== null &&
          (requestError.payload as { code?: string }).code === "max_devices_reached"
        ) {
          const payload = requestError.payload as { active_sessions?: TrackedSession[] };
          setDeviceConflict({
            message: requestError.message,
            sessions: payload.active_sessions ?? [],
          });
        }
      }
      setSubmitting(false);
    }
  }

  async function replaceOldestAndContinue() {
    if (!deviceConflict) return;
    setSubmitting(true);
    const redirectTo = (location.state as { from?: string } | null)?.from ?? "/overview";
    try {
      if (deviceConflict.pendingGoogleCredential) {
        await loginWithGoogle(deviceConflict.pendingGoogleCredential, true);
      } else {
        await login({ username, password, replace_oldest: true });
      }
      setDeviceConflict(null);
      navigate(redirectTo, { replace: true });
    } catch {
      setSubmitting(false);
    }
  }

  return (
    <main className="access-page">
      <section className="access-card ds-fade-up">
        <Link className="brand access-brand" to="/overview">
          <span className="brand-mark">{brandMark}</span>
          <span>{brandName}</span>
        </Link>
        <p className="eyebrow">{page.eyebrow}</p>
        <h1>{mode === "login" ? `Sign in to ${brandName}` : page.title}</h1>
        <p className="access-description">{page.description}</p>
        {error && <div className="inline-alert" role="alert">{error}</div>}
        {deviceConflict && (
          <div className="approval-card" style={{ marginBottom: 14 }}>
            <strong>Active device limit reached</strong>
            <p className="approval-meta">{deviceConflict.message}</p>
            {deviceConflict.sessions.map((item) => (
              <p className="approval-meta" key={item.id}>
                • <strong>{item.device_label}</strong> ({item.ip_masked})
              </p>
            ))}
            <button
              className="primary-button"
              type="button"
              disabled={submitting}
              onClick={() => void replaceOldestAndContinue()}
            >
              Sign out oldest device &amp; continue
            </button>
          </div>
        )}
        <form
          className="access-form"
          autoComplete="off"
          onSubmit={(event) => void handleSubmit(event)}
        >
          <FormField
            id="username"
            label="Username"
            autoComplete="off"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            error={fieldErrors.username}
            required
          />
          {mode === "register" && (
            <FormField
              id="email"
              label="Email address"
              type="email"
              autoComplete="off"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              error={fieldErrors.email}
              required
            />
          )}
          <FormField
            id="password"
            label="Password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={fieldErrors.password}
            minLength={8}
            required
          />
          {mode === "register" && (
            <p className="password-guidance">
              Use at least 8 characters and avoid a commonly used password.
            </p>
          )}
          <button
            className="primary-button access-submit"
            type="submit"
            disabled={submitting || loading}
          >
            {submitting ? "Please wait…" : page.submit}
          </button>
        </form>

        {googleAuthEnabled && (
          <>
            <div className="auth-divider" aria-hidden="true">or</div>
            <div className="google-signin-section">
              {googleConfig?.enabled ? (
                <div className="google-button-container" ref={googleButtonRef} />
              ) : (
                <>
                  <button
                    className="google-fallback-button"
                    type="button"
                    disabled
                    title="Configure GOOGLE_OAUTH_CLIENT_ID on the API to enable Google sign-in."
                  >
                    <GoogleLogo />
                    <span>{googleAuthLabel}</span>
                  </button>
                  <p className="google-setup-hint">
                    Google sign-in activates once <code>GOOGLE_OAUTH_CLIENT_ID</code> is set in the API environment.
                  </p>
                </>
              )}
            </div>
          </>
        )}

        <p className="access-switch">
          {mode === "login" ? `New to ${brandName}?` : page.switchText} <Link to={page.switchPath}>{page.switchLabel}</Link>
        </p>
      </section>
    </main>
  );
}
