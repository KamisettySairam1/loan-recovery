import { createContext, useCallback, useContext, useState, type FormEvent, type ReactNode } from "react";
import { useModalScrollLock } from "../../components/ui/useModalScrollLock";
import { useSession } from "../../app/SessionContext";
import { useCustomAlert } from "../../components/ui/CustomAlertService";
import { FormField, SelectField } from "../../components/ui/FormField";
import { submitReport } from "./api";

type ReportTarget = {
  targetType: string;
  targetId?: string;
  targetDisplayId?: string;
  defaultSubject?: string;
  defaultCategory?: string;
};

type ReportContextValue = {
  openReport: (target?: ReportTarget) => void;
};

const ReportContext = createContext<ReportContextValue | null>(null);

const categoryOptions = [
  { value: "fraud_scam", label: "Fraud / Scam" },
  { value: "calculation_error", label: "Calculation discrepancy" },
  { value: "misleading_post", label: "Misleading post" },
  { value: "harassment", label: "Harassment / Abuse" },
  { value: "impersonation", label: "Impersonation / Fake KYC" },
  { value: "payment_dispute", label: "Payment / Settlement dispute" },
  { value: "privacy_security", label: "Privacy / Security issue" },
  { value: "bug_technical", label: "Technical bug" },
  { value: "other", label: "Other" },
];

const severityOptions = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "critical", label: "Critical" },
];

export function ReportProvider({ children }: { children: ReactNode }) {
  const { csrfToken } = useSession();
  const { showAlert } = useCustomAlert();
  const [target, setTarget] = useState<ReportTarget | null>(null);
  const [category, setCategory] = useState("other");
  const [severity, setSeverity] = useState<"low" | "medium" | "high" | "critical">("medium");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [pointsText, setPointsText] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const closeReport = useCallback(() => setTarget(null), []);
  useModalScrollLock(target !== null, closeReport);

  function openReport(next: ReportTarget = { targetType: "general" }) {
    setTarget(next);
    setCategory(next.defaultCategory ?? "other");
    setSeverity("medium");
    setSubject(next.defaultSubject ?? "");
    setDescription("");
    setPointsText("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target) return;
    setSubmitting(true);
    try {
      const created = await submitReport(
        {
          category,
          severity,
          target_type: target.targetType,
          target_id: target.targetId ?? "",
          target_display_id: target.targetDisplayId ?? "",
          subject: subject.trim(),
          description: description.trim(),
          additional_points: pointsText
            .split("\n")
            .map((p) => p.trim())
            .filter(Boolean),
        },
        csrfToken,
      );
      showAlert(`Report ${created.display_id} received. We'll review it shortly.`);
      setTarget(null);
    } catch (err) {
      showAlert(err instanceof Error ? err.message : "Could not submit report.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ReportContext.Provider value={{ openReport }}>
      {children}
      {target && (
        <div className="ds-modal-backdrop" role="dialog" aria-modal="true" aria-label="Report an issue">
          <div className="ds-modal">
            <div className="ds-modal-header">
              <div>
                <h2>Report / Complaint</h2>
                {target.targetDisplayId && (
                  <span className="display-id-pill">Target: {target.targetDisplayId}</span>
                )}
              </div>
              <button
                className="icon-close-button"
                type="button"
                onClick={() => setTarget(null)}
                aria-label="Close report dialog"
                title="Close"
              >
                ×
              </button>
            </div>
            <form className="ds-modal-form" onSubmit={(e) => void handleSubmit(e)}>
              <div className="ds-modal-body">
                <SelectField
                  id="report-category"
                  label="Category"
                  options={categoryOptions}
                  value={category}
                  onChange={setCategory}
                  required
                />
                <SelectField
                  id="report-severity"
                  label="Severity"
                  options={severityOptions}
                  value={severity}
                  onChange={(v) => setSeverity(v as "low" | "medium" | "high" | "critical")}
                />
                <FormField
                  id="report-subject"
                  label="Subject"
                  value={subject}
                  maxLength={160}
                  placeholder="Brief summary of the issue"
                  onChange={(e) => setSubject(e.target.value)}
                  required
                />
                <div className="form-field">
                  <label className="form-field-label" htmlFor="report-description">Description / Comments</label>
                  <textarea
                    id="report-description"
                    value={description}
                    maxLength={2500}
                    placeholder="Describe what happened, what looks wrong, or any evidence details…"
                    onChange={(e) => setDescription(e.target.value)}
                    required
                  />
                </div>
                <div className="form-field">
                  <label className="form-field-label" htmlFor="report-points">Additional points (one per line, optional)</label>
                  <textarea
                    id="report-points"
                    value={pointsText}
                    style={{ minHeight: 64 }}
                    placeholder="Transaction date or amount&#10;Steps to reproduce"
                    onChange={(e) => setPointsText(e.target.value)}
                  />
                </div>
                <p className="password-guidance">
                  Your complaint description is encrypted at rest and assigned a unique tracking ID (RP…).
                </p>
              </div>
              <div className="ds-modal-footer">
                <button className="secondary-button" type="button" onClick={closeReport}>
                  Cancel
                </button>
                <button className="primary-button" type="submit" disabled={submitting}>
                  {submitting ? "Submitting…" : "Submit report"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </ReportContext.Provider>
  );
}

export function useReport(): ReportContextValue {
  const ctx = useContext(ReportContext);
  if (!ctx) throw new Error("useReport must be used within ReportProvider.");
  return ctx;
}

export function ReportHoverButton(props: ReportTarget & { label?: string }) {
  const { openReport } = useReport();
  return (
    <button
      className="report-hover-btn"
      type="button"
      title={props.label ?? "Report this item"}
      aria-label={props.label ?? "Report this item"}
      onClick={(event) => {
        event.stopPropagation();
        openReport(props);
      }}
    >
      ⚑
    </button>
  );
}
