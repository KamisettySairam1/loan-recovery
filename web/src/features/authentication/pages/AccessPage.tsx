import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useSession } from "../../../app/SessionContext";
import { FormField } from "../../../components/ui/FormField";
import { ApiError } from "../../../shared/api";

type AccessPageProps = {
  mode: "login" | "register";
};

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
} satisfies Record<string, {
  eyebrow: string;
  title: string;
  description: string;
  submit: string;
  switchText: string;
  switchLabel: string;
  switchPath: string;
}>;

export function AccessPage({ mode }: AccessPageProps) {
  const { user, login, register, error, loading } = useSession();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const navigate = useNavigate();
  const location = useLocation();
  const page = copy[mode];

  if (!loading && user) return <Navigate to="/" replace />;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setFieldErrors({});
    try {
      if (mode === "login") {
        await login({ username, password });
      } else {
        await register({ username, email, password });
      }
      const redirectTo = (location.state as { from?: string } | null)?.from ?? "/";
      navigate(redirectTo, { replace: true });
    } catch (requestError) {
      if (requestError instanceof ApiError) {
        setFieldErrors(requestError.fieldErrors);
      }
      setSubmitting(false);
    }
  }

  return (
    <main className="access-page">
      <section className="access-card">
        <Link className="brand access-brand" to="/">
          <span className="brand-mark">D</span><span>DhanSetu</span>
        </Link>
        <p className="eyebrow">{page.eyebrow}</p>
        <h1>{page.title}</h1>
        <p className="access-description">{page.description}</p>
        {error && <div className="inline-alert" role="alert">{error}</div>}
        <form className="access-form" onSubmit={handleSubmit}>
          <FormField
            id="username"
            label="Username"
            autoComplete="username"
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
              autoComplete="email"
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
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={fieldErrors.password}
            minLength={8}
            required
          />
          {mode === "register" && (
            <p className="password-guidance">Use at least 8 characters and avoid a commonly used password.</p>
          )}
          <button className="primary-button access-submit" type="submit" disabled={submitting || loading}>
            {submitting ? "Please wait…" : page.submit}
          </button>
        </form>
        <p className="access-switch">
          {page.switchText} <Link to={page.switchPath}>{page.switchLabel}</Link>
        </p>
      </section>
    </main>
  );
}
