import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useSession } from "../../app/SessionContext";

const DISMISS_KEY = "dhansetu-profile-banner-dismissed";

export function ProfileCompletionBanner() {
  const { user } = useSession();
  const { pathname } = useLocation();
  const [dismissed, setDismissed] = useState(
    () => window.sessionStorage.getItem(DISMISS_KEY) === "true",
  );

  const completion = user?.profile_completion;
  if (!completion || completion.is_complete || pathname === "/settings") {
    return null;
  }
  if (dismissed && pathname !== "/") {
    return null;
  }

  return (
    <section
      className="profile-completion-banner"
      aria-label="Profile completion progress"
    >
      <div className="profile-completion-top">
        <div className="profile-completion-copy">
          <h3>Complete your profile to unlock full trust</h3>
          <p>
            {completion.completed_count} of {completion.total_count} profile items completed.
            Finish the remaining details for accurate overview comparisons and PAN security.
          </p>
        </div>
        <div className="profile-completion-actions">
          <span className="profile-completion-percent">{completion.percentage}%</span>
          <Link className="primary-button" to="/settings">
            Complete profile →
          </Link>
          {pathname !== "/" && (
            <button
              className="secondary-button"
              type="button"
              onClick={() => {
                window.sessionStorage.setItem(DISMISS_KEY, "true");
                setDismissed(true);
              }}
            >
              Later
            </button>
          )}
        </div>
      </div>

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

      {completion.missing_fields.length > 0 && (
        <div className="profile-missing-chips" aria-label="Missing profile fields">
          {completion.missing_fields.map((field) => (
            <span className="profile-missing-chip" key={field.key}>
              + {field.label} ({field.weight}%)
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
