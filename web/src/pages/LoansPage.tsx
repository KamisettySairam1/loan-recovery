import { useEffect, useRef, useState, type FormEvent } from "react";
import { ActionIconButton } from "../components/ui/ActionIcon";
import { DataTable } from "../components/ui/DataTable";
import { ExportButtons } from "../components/ui/ExportButtons";
import { RowActionMenu, type RowMenuAction } from "../components/ui/RowActionMenu";
import { ComboField, FormField, MoneyField, SelectField } from "../components/ui/FormField";
import { FormPanel } from "../components/ui/FormPanel";
import { LifecycleFilterControls } from "../components/ui/LifecycleControls";
import { PageStatus } from "../components/ui/PageStatus";
import { useCustomAlert } from "../components/ui/CustomAlertService";
import { useConfirmDialog } from "../components/ui/ConfirmDialogService";
import { useFeatureConfig } from "../app/FeatureConfigContext";
import { useSession } from "../app/SessionContext";
import { SendNotificationModal } from "../features/communications/SendNotificationModal";
import { LoanScheduleModal } from "../features/loans/LoanScheduleModal";
import {
  bankInstitutionSuggestions,
  benchmarkSuggestions,
  CATEGORY_DEFAULT_RATES,
  estimateIndicativeRate,
  formatTenureLabel,
  interestRateTypeOptions,
  loanCategoryOptions,
  previewEmi,
  type InterestRateType,
  type LoanCategory,
} from "../features/loans/loanCatalog";
import { formatMoney } from "../shared/formatters";
import { createLoan, deleteLoan, listLoans, updateLoan } from "../features/loans/api";
import {
  loanChangeReasonSuggestions,
  loanColumns,
  loanFrequencyOptions,
  loanPage,
  loanStatusOptions,
} from "../features/loans/metadata";
import type {
  LoanDirection,
  LoanInput,
  LoanRecord,
  LoanStatus,
  RecordFrequency,
} from "../features/loans/types";
import {
  filterLifecycleRecords,
  replaceVersion,
  type LifecycleFilters,
  type LifecyclePatch,
} from "../shared/lifecycle";

const initialForm: LoanInput = {
  counterparty_name: "",
  loan_category: "home_loan",
  lender_institution: "",
  direction: "",
  principal: "",
  outstanding: "",
  interest_rate_type: "floating",
  annual_interest_rate: "",
  benchmark_name: "RBI Repo (EBLR)",
  rate_spread: "",
  frequency: "monthly",
  has_monthly_repayment: true,
  tenure_months: 240,
  start_date: "",
  monthly_emi: "",
  processing_fee: "",
  last_rate_reset_date: "",
  notes: "",
  due_date: "",
  status: "active",
  change_reason: "",
};

export function LoansPage() {
  const { csrfToken } = useSession();
  const { getMeta, isEnabled } = useFeatureConfig();
  const meta = getMeta("loans");
  const emailWhatsappEnabled = isEnabled("email_whatsapp");
  const { showAlert } = useCustomAlert();
  const { confirm } = useConfirmDialog();
  const formRef = useRef<HTMLDivElement>(null);
  const [loans, setLoans] = useState<LoanRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingLoan, setEditingLoan] = useState<LoanRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState<LoanInput>(initialForm);
  const [filters, setFilters] = useState<LifecycleFilters>({
    active: "active",
    current: "current",
  });
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [notifyLoan, setNotifyLoan] = useState<LoanRecord | null>(null);
  const [scheduleLoan, setScheduleLoan] = useState<LoanRecord | null>(null);

  async function load(signal?: AbortSignal) {
    setLoading(true);
    setLoadError(null);
    try {
      setLoans(await listLoans(signal));
    } catch (requestError) {
      if (!signal?.aborted) {
        setLoadError(requestError instanceof Error ? requestError.message : "Loans could not be loaded.");
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (showForm) formRef.current?.scrollIntoView({ block: "start" });
  }, [showForm, editingLoan]);

  function closeForm() {
    setShowForm(false);
    setEditingLoan(null);
    setForm(initialForm);
  }

  function beginEdit(loan: LoanRecord) {
    setEditingLoan(loan);
    setForm({
      counterparty_name: loan.counterparty_name,
      loan_category: loan.loan_category ?? "personal_loan",
      lender_institution: loan.lender_institution ?? "",
      direction: loan.direction,
      principal: loan.principal,
      outstanding: loan.outstanding,
      interest_rate_type: loan.interest_rate_type ?? "fixed",
      annual_interest_rate: loan.annual_interest_rate ?? "",
      benchmark_name: loan.benchmark_name ?? "",
      rate_spread: loan.rate_spread ?? "",
      frequency: loan.frequency ?? "monthly",
      has_monthly_repayment: loan.has_monthly_repayment ?? true,
      tenure_months: loan.tenure_months ?? null,
      start_date: loan.start_date ?? "",
      monthly_emi: loan.monthly_emi ?? "",
      processing_fee: loan.processing_fee && Number(loan.processing_fee) > 0 ? loan.processing_fee : "",
      last_rate_reset_date: loan.last_rate_reset_date ?? "",
      notes: loan.notes ?? "",
      due_date: loan.due_date,
      status: loan.status,
      change_reason: "",
    });
    setShowForm(true);
  }

  function handleCategoryChange(category: LoanCategory) {
    const preset = CATEGORY_DEFAULT_RATES[category];
    setForm((current) => ({
      ...current,
      loan_category: category,
      interest_rate_type: category === "informal_personal" ? "interest_free" : current.interest_rate_type,
      tenure_months: editingLoan ? current.tenure_months : preset.tenure,
      benchmark_name: editingLoan ? current.benchmark_name : (preset.benchmark || current.benchmark_name),
    }));
  }

  function handleFrequencyChange(frequency: RecordFrequency) {
    setForm((current) => ({
      ...current,
      frequency,
      has_monthly_repayment: frequency === "one_time" ? false : true,
    }));
  }

  function buildPayload(): LoanInput {
    const rateType = form.interest_rate_type ?? "fixed";
    const parsedRate =
      rateType === "interest_free"
        ? "0"
        : (form.annual_interest_rate ?? "").toString().trim() || null;
    const hasInstallments = form.frequency === "one_time" ? Boolean(form.has_monthly_repayment) : true;
    return {
      counterparty_name: form.counterparty_name.trim(),
      loan_category: form.loan_category ?? "personal_loan",
      lender_institution: (form.lender_institution ?? "").trim(),
      direction: form.direction as LoanDirection,
      principal: form.principal,
      outstanding: editingLoan ? form.outstanding || form.principal : undefined,
      interest_rate_type: rateType,
      annual_interest_rate: parsedRate,
      benchmark_name: rateType === "floating" ? (form.benchmark_name ?? "").trim() : "",
      rate_spread:
        rateType === "floating" && (form.rate_spread ?? "").toString().trim()
          ? (form.rate_spread ?? "").toString().trim()
          : null,
      frequency: form.frequency ?? "monthly",
      has_monthly_repayment: hasInstallments,
      tenure_months: hasInstallments && form.tenure_months ? Number(form.tenure_months) : null,
      start_date: (form.start_date ?? "").trim() || null,
      monthly_emi: (form.monthly_emi ?? "").toString().trim() || null,
      processing_fee: (form.processing_fee ?? "").toString().trim() || "0",
      last_rate_reset_date:
        rateType === "floating" && (form.last_rate_reset_date ?? "").trim()
          ? form.last_rate_reset_date
          : null,
      notes: (form.notes ?? "").trim(),
      due_date: form.due_date,
      status: editingLoan ? form.status ?? editingLoan.status : undefined,
      change_reason: editingLoan ? (form.change_reason ?? "").trim() : undefined,
    };
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form.direction) {
      showAlert("Please choose whether you borrowed (I owe) or lent (Owed to me).", "warning");
      return;
    }
    if (form.has_monthly_repayment && form.tenure_months !== null && form.tenure_months !== undefined) {
      if (form.tenure_months < 1 || form.tenure_months > 600) {
        showAlert("Tenure must be between 1 and 600 months (50 years).", "warning");
        return;
      }
    }
    if (editingLoan && !(form.change_reason ?? "").trim()) {
      showAlert("Please provide a short reason explaining why you are editing this loan.", "warning");
      return;
    }
    setSubmitting(true);
    try {
      const payload = buildPayload();
      if (editingLoan) {
        const updated = await updateLoan(editingLoan.id, payload, csrfToken);
        setLoans((current) =>
          replaceVersion(current, editingLoan, updated).sort((a, b) =>
            a.due_date.localeCompare(b.due_date),
          ),
        );
        showAlert("Loan updated successfully.");
      } else {
        const createdLoan = await createLoan(payload, csrfToken);
        setLoans((current) =>
          [...current, createdLoan].sort((first, second) =>
            first.due_date.localeCompare(second.due_date),
          ),
        );
        showAlert("Loan added successfully.");
      }
      closeForm();
    } catch (requestError) {
      showAlert(
        requestError instanceof Error ? requestError.message : "Loan could not be saved.",
        "error",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleLifecycle(loan: LoanRecord, patch: LifecyclePatch) {
    setUpdatingId(loan.id);
    try {
      const updated = await updateLoan(loan.id, patch, csrfToken);
      setLoans((current) => replaceVersion(current, loan, updated));
      showAlert("Loan status updated successfully.");
    } catch (requestError) {
      showAlert(
        requestError instanceof Error ? requestError.message : "Loan status could not be updated.",
        "error",
      );
    } finally {
      setUpdatingId(null);
    }
  }

  async function removeLoan(loan: LoanRecord) {
    const confirmed = await confirm({
      title: "Delete loan record?",
      message: `Remove the loan with ${loan.counterparty_name} from your active records?`,
      confirmLabel: "Delete loan",
    });
    if (!confirmed) return;
    setDeletingId(loan.id);
    try {
      await deleteLoan(loan.id, csrfToken);
      setLoans((current) => current.filter((item) => item.id !== loan.id));
      if (editingLoan?.id === loan.id) closeForm();
      showAlert("Loan deleted successfully.");
    } catch (requestError) {
      showAlert(
        requestError instanceof Error ? requestError.message : "Loan could not be removed.",
        "error",
      );
    } finally {
      setDeletingId(null);
    }
  }

  const visibleLoans = filterLifecycleRecords(loans, filters);
  const activeCurrent = loans.filter((l) => l.is_active && l.is_current && !l.is_deleted);
  const totalBorrowed = activeCurrent
    .filter((l) => l.direction === "borrowed")
    .reduce((sum, l) => sum + Number(l.outstanding), 0);
  const totalLent = activeCurrent
    .filter((l) => l.direction === "lent")
    .reduce((sum, l) => sum + Number(l.outstanding), 0);
  const totalMonthlyEmi = activeCurrent
    .filter((l) => l.direction === "borrowed" && l.has_monthly_repayment && l.loan_summary?.estimated_emi)
    .reduce((sum, l) => sum + Number(l.loan_summary?.estimated_emi ?? 0), 0);

  const indicative = estimateIndicativeRate(
    form.loan_category ?? "personal_loan",
    form.lender_institution ?? "",
    form.interest_rate_type ?? "fixed",
  );
  const userEnteredRate = (form.annual_interest_rate ?? "").toString().trim();
  const effectivePreviewRate =
    form.interest_rate_type === "interest_free"
      ? 0
      : userEnteredRate !== ""
        ? Number(userEnteredRate)
        : indicative.rate;
  const usingEstimatedPreview =
    form.interest_rate_type !== "interest_free" && userEnteredRate === "";
  const effectiveHasInstallments =
    form.frequency === "one_time" ? Boolean(form.has_monthly_repayment) : true;
  const emiPreview =
    effectiveHasInstallments && form.tenure_months && Number(form.principal) > 0
      ? previewEmi(Number(form.principal), effectivePreviewRate, Number(form.tenure_months))
      : null;

  return (
    <>
      <section className="page-heading">
        <div>
          <p className="eyebrow">{String(meta.eyebrow || loanPage.eyebrow)}</p>
          <h1>{String(meta.title || loanPage.title)}</h1>
          <p className="welcome-copy">{String(meta.subtitle || meta.description || loanPage.description)}</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <ExportButtons
            filename="dhansetu-loans"
            title="Loans & EMI Summary"
            columns={[
              { header: "Ref", value: (l) => l.reference },
              { header: "Party / Lender", value: (l) => l.counterparty_name },
              { header: "Direction", value: (l) => (l.direction === "lent" ? "Owed to me" : "I owe") },
              { header: "Principal", value: (l) => formatMoney(l.principal) },
              { header: "Outstanding", value: (l) => formatMoney(l.outstanding) },
              { header: "Rate %", value: (l) => l.annual_interest_rate ?? "—" },
              { header: "Due Date", value: (l) => l.due_date },
              { header: "Status", value: (l) => l.status },
            ]}
            rows={visibleLoans}
          />
          {!showForm && (
            <button
              className="primary-button page-action"
              type="button"
              onClick={() => {
                setEditingLoan(null);
                setForm(initialForm);
                setShowForm(true);
              }}
            >
              <span aria-hidden="true">+</span> {String(meta.create_label || loanPage.createLabel)}
            </button>
          )}
        </div>
      </section>

      {!loading && !loadError && (
        <section className="overview-metrics-grid loan-summary-strip-3" aria-label="Loan totals">
          <article className={`overview-metric health-card-${totalBorrowed > 0 ? "danger" : "safe"}`}>
            <div className="metric-label-row">
              <span>You owe (Borrowed / Bank loans)</span>
              <span className={`health-badge health-${totalBorrowed > 0 ? "danger" : "safe"}`}>
                {totalBorrowed > 0 ? "Liability" : "Clear"}
              </span>
            </div>
            <strong className={`overview-metric-value ${totalBorrowed > 0 ? "negative" : "positive"}`}>
              {formatMoney(String(totalBorrowed))}
            </strong>
            <p>Subtracted from your net position</p>
          </article>
          <article className={`overview-metric health-card-${totalMonthlyEmi > 0 ? "warning" : "neutral"}`}>
            <div className="metric-label-row">
              <span>Est. monthly EMI burden</span>
              <span className={`health-badge health-${totalMonthlyEmi > 0 ? "warning" : "neutral"}`}>
                {totalMonthlyEmi > 0 ? "Monthly" : "None"}
              </span>
            </div>
            <strong className={`overview-metric-value ${totalMonthlyEmi > 0 ? "warning" : ""}`}>
              {formatMoney(String(totalMonthlyEmi))}
            </strong>
            <p>Combined EMIs across active borrowed loans</p>
          </article>
          <article className="overview-metric health-card-safe">
            <div className="metric-label-row">
              <span>Owed to you (Lent)</span>
              <span className="health-badge health-safe">Receivable</span>
            </div>
            <strong className="overview-metric-value positive">
              {formatMoney(String(totalLent))}
            </strong>
            <p>Added to your net position</p>
          </article>
        </section>
      )}

      {loadError && !loading && <PageStatus loading={false} error={loadError} onRetry={() => void load()} />}

      {showForm && (
        <div ref={formRef}>
          <FormPanel
            title={editingLoan ? loanPage.editFormTitle : loanPage.formTitle}
            description={editingLoan ? loanPage.editFormDescription : loanPage.formDescription}
            submitLabel={editingLoan ? "Save changes" : loanPage.createLabel}
            submitting={submitting}
            onSubmit={submit}
            onCancel={closeForm}
          >
            <div className="direction-picker" style={{ gridColumn: "1 / -1" }} role="radiogroup" aria-label="Loan direction">
              <button
                type="button"
                role="radio"
                aria-checked={form.direction === "borrowed"}
                className={`direction-card borrowed${form.direction === "borrowed" ? " selected" : ""}`}
                onClick={() => setForm((current) => ({ ...current, direction: "borrowed" }))}
              >
                <span className="direction-card-title">I borrowed / took a loan</span>
                <span className="direction-card-sub">
                  Home loan, car loan, personal/education loan, or money received — <strong>money I OWE</strong>
                </span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={form.direction === "lent"}
                className={`direction-card lent${form.direction === "lent" ? " selected" : ""}`}
                onClick={() => setForm((current) => ({ ...current, direction: "lent" }))}
              >
                <span className="direction-card-title">I lent / gave money</span>
                <span className="direction-card-sub">
                  Money I gave to a friend, family, or borrower — <strong>money OWED TO ME</strong>
                </span>
              </button>
            </div>

            <SelectField
              id="loan-category"
              label="Loan type / category"
              options={loanCategoryOptions}
              value={form.loan_category ?? "home_loan"}
              onChange={(value) => handleCategoryChange(value as LoanCategory)}
              required
            />
            <ComboField
              id="loan-institution"
              label="Bank / Institution (optional)"
              tooltip="Pick a bank or type any institution in any country."
              suggestions={bankInstitutionSuggestions}
              value={form.lender_institution ?? ""}
              maxLength={120}
              placeholder="e.g. HDFC Bank, SBI, Chase, HSBC…"
              onChange={(lender_institution) =>
                setForm((current) => ({ ...current, lender_institution }))
              }
            />
            <FormField
              id="loan-person"
              label="Loan label / Name"
              tooltip="A friendly name so you recognize it (e.g. Home Loan 2026 or Car Loan)."
              placeholder="e.g. 20-Yr Home Loan or Rahul"
              value={form.counterparty_name}
              maxLength={120}
              onChange={(event) => setForm((current) => ({ ...current, counterparty_name: event.target.value }))}
              required
            />
            <MoneyField
              id="loan-principal"
              label="Principal amount (INR)"
              tooltip="Original sanctioned or borrowed/lent amount."
              placeholder="40,00,000"
              value={form.principal}
              onValueChange={(principal) => setForm((current) => ({ ...current, principal }))}
              required
            />
            {editingLoan && (
              <MoneyField
                id="loan-outstanding"
                label="Remaining outstanding (INR)"
                tooltip="Current unpaid principal balance."
                placeholder="0.00"
                value={form.outstanding ?? ""}
                onValueChange={(outstanding) => setForm((current) => ({ ...current, outstanding }))}
                required
              />
            )}

            <SelectField
              id="loan-rate-type"
              label="Interest type"
              tooltip="Choose Fixed (constant rate), Floating (linked to RBI Repo / SOFR / Prime), or Interest-free (0%)."
              options={interestRateTypeOptions}
              value={form.interest_rate_type ?? "floating"}
              onChange={(value) => {
                const nextType = value as InterestRateType;
                setForm((current) => ({
                  ...current,
                  interest_rate_type: nextType,
                  annual_interest_rate: nextType === "interest_free" ? "0" : current.annual_interest_rate,
                }));
              }}
              required
            />
            {form.interest_rate_type !== "interest_free" && (
              <div>
                <FormField
                  id="loan-annual-rate"
                  label="Annual interest rate (% p.a.)"
                  tooltip="Leave blank if you don't know yet — we'll estimate using a typical bank reference rate."
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  placeholder={`e.g. ${indicative.rate.toFixed(2)}`}
                  value={form.annual_interest_rate ?? ""}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, annual_interest_rate: event.target.value }))
                  }
                />
                {userEnteredRate === "" && (
                  <button
                    type="button"
                    className="access-link-button"
                    style={{ marginTop: 4 }}
                    onClick={() =>
                      setForm((current) => ({
                        ...current,
                        annual_interest_rate: indicative.rate.toFixed(2),
                      }))
                    }
                  >
                    Use typical estimate (~{indicative.rate.toFixed(2)}% — {indicative.sourceLabel})
                  </button>
                )}
              </div>
            )}

            {form.interest_rate_type === "floating" && (
              <>
                <ComboField
                  id="loan-benchmark"
                  label="Benchmark / Index (optional)"
                  tooltip="External rate your floating loan tracks (e.g. RBI Repo / EBLR, MCLR, SOFR, Prime)."
                  suggestions={benchmarkSuggestions}
                  value={form.benchmark_name ?? ""}
                  maxLength={64}
                  placeholder="e.g. RBI Repo (EBLR), SOFR…"
                  onChange={(benchmark_name) =>
                    setForm((current) => ({ ...current, benchmark_name }))
                  }
                />
                <FormField
                  id="loan-spread"
                  label="Bank spread / margin (% optional)"
                  tooltip="Fixed percentage added on top of the benchmark (e.g. Repo 6.5% + 2.15% spread)."
                  type="number"
                  step="0.01"
                  min="0"
                  max="30"
                  placeholder="e.g. 2.15"
                  value={form.rate_spread ?? ""}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, rate_spread: event.target.value }))
                  }
                />
                <FormField
                  id="loan-reset-date"
                  label="Last rate reset date (optional)"
                  type="date"
                  value={form.last_rate_reset_date ?? ""}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, last_rate_reset_date: event.target.value }))
                  }
                />
              </>
            )}

            <SelectField
              id="loan-frequency"
              label="Repayment schedule"
              tooltip="Choose One-time (optionally split into monthly EMIs), Daily, Monthly, or Annually."
              options={loanFrequencyOptions}
              value={form.frequency ?? "monthly"}
              onChange={(value) => handleFrequencyChange(value as RecordFrequency)}
              required
            />

            {form.frequency === "one_time" && (
              <label className="loan-checkbox-row" style={{ gridColumn: "1 / -1" }}>
                <input
                  type="checkbox"
                  checked={Boolean(form.has_monthly_repayment)}
                  onChange={(e) =>
                    setForm((current) => ({
                      ...current,
                      has_monthly_repayment: e.target.checked,
                      tenure_months: e.target.checked ? current.tenure_months || 12 : null,
                    }))
                  }
                />
                Split this one-time loan into optional monthly repayments (installments / EMI)?
              </label>
            )}

            {effectiveHasInstallments && (
              <div>
                <FormField
                  id="loan-tenure"
                  label="Tenure (months)"
                  tooltip="Total repayment duration in months (e.g. 240 months = 20 years, 60 = 5 years)."
                  type="number"
                  min="1"
                  max="600"
                  placeholder="e.g. 240"
                  value={form.tenure_months ?? ""}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      tenure_months: event.target.value ? Number(event.target.value) : null,
                    }))
                  }
                />
                {form.tenure_months ? (
                  <span className="tx-counterparty-line">
                    Duration: <strong>{formatTenureLabel(form.tenure_months)}</strong>
                  </span>
                ) : null}
              </div>
            )}

            <FormField
              id="loan-start-date"
              label="Start / Disbursal date (optional)"
              type="date"
              value={form.start_date ?? ""}
              onChange={(event) => setForm((current) => ({ ...current, start_date: event.target.value }))}
            />
            <FormField
              id="loan-due-date"
              label="Next due / Maturity date"
              type="date"
              value={form.due_date}
              onChange={(event) => setForm((current) => ({ ...current, due_date: event.target.value }))}
              required
            />
            <MoneyField
              id="loan-emi-override"
              label="Exact bank EMI override (optional)"
              tooltip="Leave blank to auto-calculate with the standard reducing-balance formula."
              placeholder="Auto-calculated"
              value={form.monthly_emi ?? ""}
              onValueChange={(monthly_emi) => setForm((current) => ({ ...current, monthly_emi }))}
            />
            <MoneyField
              id="loan-processing-fee"
              label="Processing / upfront fee (optional)"
              placeholder="0.00"
              value={form.processing_fee ?? ""}
              onValueChange={(processing_fee) => setForm((current) => ({ ...current, processing_fee }))}
            />
            <div style={{ gridColumn: "1 / -1" }}>
              <FormField
                id="loan-notes"
                label="Notes / Prepayment terms (optional)"
                placeholder="e.g. Zero prepayment penalty on floating home loan, auto-debit on 5th"
                maxLength={400}
                value={form.notes ?? ""}
                onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
              />
            </div>

            {(emiPreview || (form.direction && Number(form.principal) > 0)) && (
              <div
                className={`loan-live-preview health-banner-${form.direction === "lent" ? "safe" : "warning"}`}
                style={{ gridColumn: "1 / -1" }}
              >
                <div className="loan-live-preview-row">
                  {form.direction && (
                    <span>
                      Net position impact:{" "}
                      <strong>
                        {form.direction === "borrowed"
                          ? `You owe ${formatMoney(form.outstanding || form.principal)} (subtracts)`
                          : `Owed to you ${formatMoney(form.outstanding || form.principal)} (adds)`}
                      </strong>
                    </span>
                  )}
                  {emiPreview && (
                    <span>
                      Est. EMI: <strong>{formatMoney(String(form.monthly_emi ? Number(form.monthly_emi) : emiPreview.emi))}/mo</strong>
                      {" · "}
                      Total interest: <strong>{formatMoney(String(emiPreview.totalInterest))}</strong>
                      {" · "}
                      Rate: <strong>{effectivePreviewRate.toFixed(2)}%{usingEstimatedPreview ? " (indicative est.)" : ""}</strong>
                    </span>
                  )}
                </div>
                {form.interest_rate_type === "floating" && emiPreview && (
                  <p className="password-guidance" style={{ margin: "6px 0 0" }}>
                    Floating loan tip: Save this loan and click <strong>Schedule</strong> to view a -0.5% to +2.0% rate-shock test and full year-by-year amortization table.
                  </p>
                )}
              </div>
            )}

            {editingLoan && (
              <>
                <SelectField
                  id="loan-status"
                  label="Status"
                  options={loanStatusOptions}
                  value={form.status ?? "active"}
                  onChange={(status) =>
                    setForm((current) => ({ ...current, status: status as LoanStatus }))
                  }
                  required
                />
                <div style={{ gridColumn: "1 / -1" }}>
                  <ComboField
                    id="loan-change-reason"
                    label="Reason for change (required)"
                    tooltip="Recorded in the audit trail (e.g. Floating rate revised by bank, partial prepayment)."
                    suggestions={[
                      { value: "Floating interest rate revised by bank", label: "Floating interest rate revised by bank" },
                      ...loanChangeReasonSuggestions,
                    ]}
                    value={form.change_reason ?? ""}
                    maxLength={240}
                    placeholder="Pick a preset or type why you are updating this loan…"
                    onChange={(change_reason) =>
                      setForm((current) => ({ ...current, change_reason }))
                    }
                    required
                  />
                </div>
              </>
            )}
          </FormPanel>
        </div>
      )}

      <section className="panel data-panel">
        <div className="panel-heading data-panel-heading">
          <div><h2>Loan records</h2><p>{visibleLoans.length} of {loans.length} recorded</p></div>
        </div>
        <LifecycleFilterControls filters={filters} onChange={setFilters} />
        <PageStatus loading={loading} error={null} />
        {!loading && !loadError && (
          <DataTable
            columns={loanColumns}
            rows={visibleLoans}
            getRowKey={(loan) => loan.id}
            emptyTitle={loanPage.emptyTitle}
            emptyDescription={loanPage.emptyDescription}
            actions={{
              label: "Actions",
              render: (loan) => {
                const isBusy = updatingId !== null || deletingId !== null;
                const canToggle = loan.is_latest_version && !(loan.is_active && !loan.is_current);
                const canRemove = loan.is_latest_version && (loan.is_current || !loan.is_active);
                const menuItems: RowMenuAction[] = [
                  {
                    key: "schedule",
                    label: "View schedule & EMI",
                    icon: "calendar",
                    tone: "primary",
                    onClick: () => setScheduleLoan(loan),
                  },
                ];
                if (emailWhatsappEnabled) {
                  menuItems.push({
                    key: "remind",
                    label: "Send reminder",
                    icon: "bell",
                    onClick: () => setNotifyLoan(loan),
                  });
                }
                if (canToggle) {
                  menuItems.push({
                    key: "toggle",
                    label: loan.is_active ? "Disable" : "Enable",
                    icon: loan.is_active ? "pause" : "play",
                    tone: loan.is_active ? "default" : "success",
                    disabled: isBusy,
                    onClick: () => void toggleLifecycle(loan, { is_active: !loan.is_active }),
                  });
                }
                if (canRemove) {
                  menuItems.push({
                    key: "remove",
                    label: deletingId === loan.id ? "Removing…" : "Remove",
                    icon: "trash",
                    tone: "danger",
                    dividerBefore: true,
                    disabled: isBusy,
                    onClick: () => void removeLoan(loan),
                  });
                }
                return (
                  <div className="row-actions">
                    {loan.is_active && loan.is_current && (
                      <ActionIconButton
                        icon="pencil"
                        tooltip="Edit"
                        ariaLabel={`Edit loan ${loan.counterparty_name}`}
                        onClick={() => beginEdit(loan)}
                        disabled={isBusy}
                      />
                    )}
                    <RowActionMenu
                      items={menuItems}
                      ariaLabel={`More actions for ${loan.counterparty_name}`}
                    />
                  </div>
                );
              },
            }}
          />
        )}
      </section>

      <LoanScheduleModal loan={scheduleLoan} onClose={() => setScheduleLoan(null)} />

      <SendNotificationModal
        open={notifyLoan !== null}
        onClose={() => setNotifyLoan(null)}
        entityType="loan"
        entityId={notifyLoan?.id ?? ""}
        defaultSubject={notifyLoan ? `DhanSetu Loan Reminder (${notifyLoan.reference})` : ""}
        defaultMessage={
          notifyLoan
            ? `Hello ${notifyLoan.counterparty_name}, this is a gentle reminder regarding loan ${notifyLoan.reference} for ${formatMoney(notifyLoan.outstanding, notifyLoan.currency)} due on ${notifyLoan.due_date}.`
            : ""
        }
      />
    </>
  );
}
