import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useModalScrollLock } from "../components/ui/useModalScrollLock";
import { useFeatureConfig } from "../app/FeatureConfigContext";
import { useSession } from "../app/SessionContext";
import { useCustomAlert } from "../components/ui/CustomAlertService";
import { FormField } from "../components/ui/FormField";
import { FormPanel } from "../components/ui/FormPanel";
import { PageStatus } from "../components/ui/PageStatus";
import { ReportHoverButton } from "../features/complaints/ReportModal";
import { apiRequest } from "../shared/api";
import { formatMoney } from "../shared/formatters";

type RecoveryRequest = {
  id: string;
  display_id: string;
  requester_username: string;
  requester_display_name: string;
  requester_display_id: string;
  is_requester: boolean;
  title: string;
  borrower_name_masked: string;
  amount_due: string;
  currency: string;
  commission_percent: string | null;
  fixed_fee_amount: string | null;
  region: string;
  description: string;
  status: string;
  applications_count: number;
  created_at: string;
};

type RecoveryAgreement = {
  id: string;
  display_id: string;
  request_display_id: string;
  request_title: string;
  amount_due: string;
  requester_username: string;
  requester_display_id: string;
  agent_username: string;
  agent_display_name: string;
  agent_display_id: string;
  agreed_commission_percent: string | null;
  agreed_fixed_fee: string | null;
  pitch: string;
  terms: string;
  status_note: string;
  status: string;
  is_requester: boolean;
  is_agent: boolean;
};

type AgentProfile = {
  id: string;
  display_id: string;
  username: string;
  display_name: string;
  customer_display_id: string;
  headline: string;
  service_regions: string;
  experience_years: number;
  default_commission_percent: string;
  bio: string;
  is_available: boolean;
  is_verified: boolean;
  completed_cases: number;
};

export function RecoveryPage() {
  const { csrfToken, user } = useSession();
  const { getMeta } = useFeatureConfig();
  const meta = getMeta("recovery");
  const kycMinPct = Number(getMeta("kyc_verification").min_completion_pct) || 90;
  const { showAlert } = useCustomAlert();
  const [tab, setTab] = useState<"requests" | "agreements" | "agent">("requests");
  const [requests, setRequests] = useState<RecoveryRequest[]>([]);
  const [agreements, setAgreements] = useState<RecoveryAgreement[]>([]);
  const [agentProfile, setAgentProfile] = useState<AgentProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [applyTarget, setApplyTarget] = useState<RecoveryRequest | null>(null);
  const [applyPitch, setApplyPitch] = useState("");
  const [applyComm, setApplyComm] = useState("2.50");

  const closeApplyModal = useCallback(() => setApplyTarget(null), []);
  useModalScrollLock(applyTarget !== null, closeApplyModal);

  const [form, setForm] = useState({
    title: "",
    borrower_name_masked: "",
    amount_due: "",
    commission_percent: "3.00",
    fixed_fee_amount: "",
    region: "",
    description: "",
  });

  async function loadAll(signal?: AbortSignal) {
    setLoading(true);
    setError(null);
    try {
      const [reqs, agrs, prof] = await Promise.all([
        apiRequest<RecoveryRequest[]>("/recovery/requests/", { signal }),
        apiRequest<RecoveryAgreement[]>("/recovery/agreements/", { signal }),
        apiRequest<AgentProfile>("/recovery/agent-profile/", { signal }),
      ]);
      setRequests(reqs);
      setAgreements(agrs);
      setAgentProfile(prof);
    } catch (err) {
      if (!signal?.aborted) {
        setError(err instanceof Error ? err.message : "Could not load recovery module.");
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void loadAll(controller.signal);
    return () => controller.abort();
  }, []);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    try {
      const created = await apiRequest<RecoveryRequest>("/recovery/requests/", {
        method: "POST",
        body: {
          title: form.title.trim(),
          borrower_name_masked: form.borrower_name_masked.trim(),
          amount_due: form.amount_due,
          commission_percent: form.commission_percent || null,
          fixed_fee_amount: form.fixed_fee_amount || null,
          region: form.region.trim(),
          description: form.description.trim(),
        },
        csrfToken,
      });
      setRequests((curr) => [created, ...curr]);
      setShowCreate(false);
      setForm({
        title: "",
        borrower_name_masked: "",
        amount_due: "",
        commission_percent: "3.00",
        fixed_fee_amount: "",
        region: "",
        description: "",
      });
      showAlert(`Recovery request ${created.display_id} published.`);
    } catch (err) {
      showAlert(err instanceof Error ? err.message : "Could not post request.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleApply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!applyTarget) return;
    setSubmitting(true);
    try {
      const agr = await apiRequest<RecoveryAgreement>(
        `/recovery/requests/${applyTarget.id}/apply/`,
        {
          method: "POST",
          body: {
            agreed_commission_percent: applyComm || null,
            pitch: applyPitch.trim(),
          },
          csrfToken,
        },
      );
      setAgreements((curr) => [agr, ...curr]);
      setApplyTarget(null);
      setApplyPitch("");
      setTab("agreements");
      showAlert(`Proposal ${agr.display_id} sent to requester.`);
    } catch (err) {
      showAlert(err instanceof Error ? err.message : "Could not submit proposal.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  async function updateAgreementStatus(agreementId: string, nextStatus: string) {
    try {
      const updated = await apiRequest<RecoveryAgreement>(
        `/recovery/agreements/${agreementId}/status/`,
        { method: "POST", body: { status: nextStatus }, csrfToken },
      );
      setAgreements((curr) => curr.map((a) => (a.id === agreementId ? updated : a)));
      showAlert(`Agreement updated to ${nextStatus.replace("_", " ")}.`);
      void loadAll();
    } catch (err) {
      showAlert(err instanceof Error ? err.message : "Could not update status.", "error");
    }
  }

  async function saveAgentProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!agentProfile) return;
    setSubmitting(true);
    try {
      const updated = await apiRequest<AgentProfile>("/recovery/agent-profile/", {
        method: "PATCH",
        body: {
          headline: agentProfile.headline,
          service_regions: agentProfile.service_regions,
          experience_years: agentProfile.experience_years,
          default_commission_percent: agentProfile.default_commission_percent,
          bio: agentProfile.bio,
          is_available: agentProfile.is_available,
        },
        csrfToken,
      });
      setAgentProfile(updated);
      showAlert(`Recovery agent profile ${updated.display_id} saved.`);
    } catch (err) {
      showAlert(err instanceof Error ? err.message : "Could not save agent profile.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  const completionPct = user?.profile_completion?.percentage ?? 0;

  return (
    <>
      <section className="page-heading">
        <div>
          <p className="eyebrow">{String(meta.eyebrow || "ASSISTED RECOVERY & AGREEMENTS")}</p>
          <h1>{String(meta.title || "Recovery Agents")}</h1>
          <p className="welcome-copy">
            {String(meta.subtitle || meta.description || "Connect with verified recovery assistants, set commission terms (e.g. 2–3%), sign mutual in-app agreements, and track recovery status safely.")}
          </p>
        </div>
        {tab === "requests" && !showCreate && (
          <button
            className="primary-button page-action"
            type="button"
            onClick={() => setShowCreate(true)}
          >
            <span aria-hidden="true">+</span> {String(meta.create_label || "Post recovery request")}
          </button>
        )}
      </section>

      {completionPct < kycMinPct && (
        <div className="disclaimer-banner" role="note">
          <strong>Strict KYC gate:</strong> Posting a recovery request or entering an agreement requires at least <strong>{kycMinPct}% profile completion</strong> (currently <strong>{completionPct}%</strong>). Complete your photo, PAN, Aadhaar front proof &amp; address in Account settings.
        </div>
      )}

      <nav className="finance-section-tabs" aria-label="Recovery sections" role="tablist">
        {(
          [
            { id: "requests", label: `Open Requests (${requests.length})` },
            { id: "agreements", label: `Agreements & Tracking (${agreements.length})` },
            { id: "agent", label: "My Agent Profile" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            className={`finance-section-tab${tab === item.id ? " active" : ""}`}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <PageStatus loading={loading} error={error} onRetry={() => void loadAll()} />

      {!loading && !error && tab === "requests" && (
        <>
          {showCreate && (
            <FormPanel
              title="Post a recovery request"
              description="Offer a percentage commission or fixed fee so recovery agents can propose assistance."
              submitLabel="Publish request"
              submitting={submitting}
              onSubmit={handleCreate}
              onCancel={() => setShowCreate(false)}
            >
              <FormField
                id="rr-title"
                label="Title"
                placeholder="e.g. Assistance recovering ₹50,000 personal loan"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                required
              />
              <FormField
                id="rr-amount"
                label="Amount due (INR)"
                type="number"
                min="1"
                step="0.01"
                value={form.amount_due}
                onChange={(e) => setForm({ ...form, amount_due: e.target.value })}
                required
              />
              <FormField
                id="rr-comm"
                label="Commission offered (%)"
                type="number"
                min="0"
                max="50"
                step="0.1"
                value={form.commission_percent}
                onChange={(e) => setForm({ ...form, commission_percent: e.target.value })}
              />
              <FormField
                id="rr-fixed"
                label="Fixed fee (INR, optional)"
                type="number"
                min="0"
                step="0.01"
                value={form.fixed_fee_amount}
                onChange={(e) => setForm({ ...form, fixed_fee_amount: e.target.value })}
              />
              <FormField
                id="rr-region"
                label="City / Region"
                placeholder="e.g. Hyderabad, Telangana"
                value={form.region}
                onChange={(e) => setForm({ ...form, region: e.target.value })}
              />
              <FormField
                id="rr-borrower"
                label="Borrower label (masked)"
                placeholder="e.g. Mr. R. (do not post private Aadhaar/PAN)"
                value={form.borrower_name_masked}
                onChange={(e) => setForm({ ...form, borrower_name_masked: e.target.value })}
              />
              <div className="form-field" style={{ gridColumn: "1 / -1" }}>
                <label htmlFor="rr-desc">Case details &amp; expected support</label>
                <textarea
                  id="rr-desc"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  required
                  style={{ width: "100%", minHeight: 80, padding: 10, borderRadius: 8, border: "1px solid #d5dfea", font: "inherit" }}
                />
              </div>
            </FormPanel>
          )}

          {requests.length === 0 ? (
            <section className="panel table-empty-state">
              <strong>No recovery requests yet</strong>
              <p>Post a case with commission terms when you need help recovering an overdue loan.</p>
            </section>
          ) : (
            <div className="post-grid">
              {requests.map((req) => (
                <article className="post-card reportable-card" key={req.id}>
                  <ReportHoverButton
                    targetType="recovery"
                    targetId={req.id}
                    targetDisplayId={req.display_id}
                    defaultSubject={`Issue with recovery request ${req.display_id}`}
                    label={`Report ${req.display_id}`}
                  />
                  <div className="post-card-top">
                    <span className="display-id-pill">{req.display_id}</span>
                    <span className={`status-pill status-${req.status}`}>{req.status.replace("_", " ")}</span>
                  </div>
                  <h3>{req.title}</h3>
                  <p>{req.description}</p>
                  <div className="post-stats">
                    <span className="post-stat-pill">{formatMoney(req.amount_due, req.currency)}</span>
                    {req.commission_percent && (
                      <span className="post-stat-pill">{req.commission_percent}% fee</span>
                    )}
                    {req.region && <span className="post-stat-pill">{req.region}</span>}
                  </div>
                  <div className="post-footer">
                    <span className="post-author">
                      By <strong>{req.requester_display_name}</strong> ({req.requester_display_id})
                    </span>
                    {!req.is_requester && req.status === "open" && (
                      <button
                        className="primary-button"
                        type="button"
                        onClick={() => {
                          setApplyTarget(req);
                          setApplyComm(req.commission_percent ?? "2.50");
                        }}
                      >
                        Approach &amp; Apply
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {!loading && !error && tab === "agreements" && (
        <div className="post-grid">
          {agreements.length === 0 ? (
            <section className="panel table-empty-state" style={{ gridColumn: "1 / -1" }}>
              <strong>No agreements yet</strong>
              <p>Apply to an open request or accept an agent proposal to start tracking an agreement.</p>
            </section>
          ) : (
            agreements.map((agr) => (
              <article className="post-card reportable-card" key={agr.id}>
                <ReportHoverButton
                  targetType="recovery_agreement"
                  targetId={agr.id}
                  targetDisplayId={agr.display_id}
                  defaultSubject={`Dispute on agreement ${agr.display_id}`}
                />
                <div className="post-card-top">
                  <span className="display-id-pill">{agr.display_id}</span>
                  <span className={`status-pill status-${agr.status}`}>{agr.status.replace("_", " ")}</span>
                </div>
                <h3>{agr.request_title} ({agr.request_display_id})</h3>
                <p className="approval-meta">
                  Amount: <strong>{formatMoney(agr.amount_due)}</strong> · Agent:{" "}
                  <strong>{agr.agent_display_name}</strong> ({agr.agent_display_id}) · Commission:{" "}
                  <strong>{agr.agreed_commission_percent ?? "—"}%</strong>
                </p>
                {agr.pitch && <p className="approval-note">{agr.pitch}</p>}
                <div className="post-actions">
                  {agr.is_requester && agr.status === "proposed" && (
                    <>
                      <button className="primary-button" type="button" onClick={() => void updateAgreementStatus(agr.id, "accepted")}>
                        Accept agreement
                      </button>
                      <button className="secondary-button" type="button" onClick={() => void updateAgreementStatus(agr.id, "rejected")}>
                        Reject
                      </button>
                    </>
                  )}
                  {(agr.is_requester || agr.is_agent) && agr.status === "accepted" && (
                    <button className="primary-button" type="button" onClick={() => void updateAgreementStatus(agr.id, "in_progress")}>
                      Start tracking
                    </button>
                  )}
                  {(agr.is_requester || agr.is_agent) && agr.status === "in_progress" && (
                    <button className="primary-button" type="button" onClick={() => void updateAgreementStatus(agr.id, "recovered")}>
                      Mark recovered
                    </button>
                  )}
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {!loading && !error && tab === "agent" && agentProfile && (
        <section className="portfolio-card">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <div>
              <h2>My Recovery Agent Profile</h2>
              <p className="welcome-copy">
                Completed cases: <strong>{agentProfile.completed_cases}</strong> · Status:{" "}
                {agentProfile.is_verified ? "Verified" : "Standard"}
              </p>
            </div>
            <span className="display-id-pill">{agentProfile.display_id}</span>
          </div>
          <form className="entity-form" onSubmit={(e) => void saveAgentProfile(e)}>
            <FormField
              id="ag-headline"
              label="Headline"
              value={agentProfile.headline}
              onChange={(e) => setAgentProfile({ ...agentProfile, headline: e.target.value })}
            />
            <FormField
              id="ag-regions"
              label="Service regions"
              placeholder="Hyderabad, Bengaluru, Remote"
              value={agentProfile.service_regions}
              onChange={(e) => setAgentProfile({ ...agentProfile, service_regions: e.target.value })}
            />
            <FormField
              id="ag-years"
              label="Experience (years)"
              type="number"
              min="0"
              value={String(agentProfile.experience_years)}
              onChange={(e) =>
                setAgentProfile({ ...agentProfile, experience_years: Number(e.target.value) || 0 })
              }
            />
            <FormField
              id="ag-comm"
              label="Default commission (%)"
              type="number"
              min="0"
              max="50"
              step="0.1"
              value={agentProfile.default_commission_percent}
              onChange={(e) =>
                setAgentProfile({ ...agentProfile, default_commission_percent: e.target.value })
              }
            />
            <div className="form-field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="ag-bio">How I assist with ethical recovery</label>
              <textarea
                id="ag-bio"
                value={agentProfile.bio}
                onChange={(e) => setAgentProfile({ ...agentProfile, bio: e.target.value })}
                style={{ width: "100%", minHeight: 80, padding: 10, borderRadius: 8, border: "1px solid #d5dfea", font: "inherit" }}
              />
            </div>
            <div className="form-actions">
              <button className="primary-button" type="submit" disabled={submitting}>
                {submitting ? "Saving…" : "Save agent profile"}
              </button>
            </div>
          </form>
        </section>
      )}

      {applyTarget && (
        <div className="ds-modal-backdrop" role="dialog" aria-modal="true" aria-label="Apply as recovery agent">
          <div className="ds-modal">
            <div className="ds-modal-header">
              <h2>Apply for {applyTarget.display_id}</h2>
              <button className="icon-close-button" type="button" onClick={() => setApplyTarget(null)} aria-label="Close" title="Close">
                ×
              </button>
            </div>
            <form className="ds-modal-form" onSubmit={(e) => void handleApply(e)}>
              <div className="ds-modal-body">
                <FormField
                  id="apply-comm"
                  label="Proposed commission (%)"
                  type="number"
                  min="0"
                  max="50"
                  step="0.1"
                  value={applyComm}
                  onChange={(e) => setApplyComm(e.target.value)}
                />
                <div className="form-field">
                  <label className="form-field-label" htmlFor="apply-pitch">Proposal message (encrypted)</label>
                  <textarea
                    id="apply-pitch"
                    value={applyPitch}
                    onChange={(e) => setApplyPitch(e.target.value)}
                    placeholder="Share your ethical follow-up plan and availability…"
                    required
                  />
                </div>
              </div>
              <div className="ds-modal-footer">
                <button className="secondary-button" type="button" onClick={() => setApplyTarget(null)}>Cancel</button>
                <button className="primary-button" type="submit" disabled={submitting}>Send proposal</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
