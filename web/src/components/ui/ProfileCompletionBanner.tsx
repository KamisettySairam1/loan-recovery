import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useSession } from "../../app/SessionContext";

export function ProfileCompletionBanner() {
  const { user } = useSession();
  const { pathname } = useLocation();
  const [dismissed, setDismissed] = useState(false);
  const prevPathRef = useRef(pathname);

  // Show the banner again whenever the user returns to the overview dashboard.
  useEffect(() => {
    const isDashboard = pathname === "/overview" || pathname === "/";
    const wasDashboard = prevPathRef.current === "/overview" || prevPathRef.current === "/";
    if (isDashboard && !wasDashboard) {
      setDismissed(false);
    }
    prevPathRef.current = pathname;
  }, [pathname]);

  const completion = user?.profile_completion;
  if (!completion || completion.is_complete || pathname === "/settings" || dismissed) {
    return null;
  }

  const missingLabels = completion.missing_fields.map((field) => field.label);
  const missingSummary =
    missingLabels.length > 0
      ? missingLabels.length <= 2
        ? missingLabels.join(", ")
        : `${missingLabels.slice(0, 2).join(", ")} +${missingLabels.length - 2}`
      : "";

  return (
    <section
      className="profile-completion-banner"
      aria-label="Profile completion progress"
    >
      <div className="profile-completion-inline">
        <div className="profile-completion-copy">
          <strong>Profile {completion.percentage}%</strong>
          <div
            className="profile-completion-track"
            role="progressbar"
            aria-label="Profile completion percentage"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={completion.percentage}
          >
            <span
              className="profile-completion-fill"
              style={{ width: `${completion.percentage}%` }}
            />
          </div>
          {missingSummary && (
            <span
              className="profile-missing-hint"
              title={`Missing: ${missingLabels.join(", ")}`}
            >
              Missing: {missingSummary}
            </span>
          )}
        </div>

        <div className="profile-completion-actions">
          <Link className="profile-completion-cta" to="/settings">
            Complete →
          </Link>
          <button
            className="icon-close-button profile-completion-close"
            type="button"
            aria-label="Dismiss profile completion banner"
            title="Close"
            onClick={() => setDismissed(true)}
          >
            ×
          </button>
        </div>
      </div>
    </section>
  );
}
