import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { MoneyLoader } from "../../components/ui/MoneyLoader";
import { useModalScrollLock } from "../../components/ui/useModalScrollLock";
import { formatMoney } from "../../shared/formatters";
import { fetchLoanSchedule } from "./api";
import { formatTenureLabel, loanCategoryOptions } from "./loanCatalog";
import type { LoanRecord, LoanScheduleResponse } from "./types";

export function LoanScheduleModal({
  loan,
  onClose,
}: {
  loan: LoanRecord | null;
  onClose: () => void;
}) {
  const [data, setData] = useState<LoanScheduleResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useModalScrollLock(loan !== null, onClose);

  useEffect(() => {
    if (!loan) {
      setData(null);
      setError(null);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    void fetchLoanSchedule(loan.id, controller.signal).then(
      (res) => {
        setData(res);
        setLoading(false);
      },
      (err: unknown) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Could not load repayment schedule.");
        setLoading(false);
      },
    );
    return () => controller.abort();
  }, [loan]);

  if (!loan) return null;

  const principalNum = Number(loan.principal);
  const totalInterest = data?.summary.total_interest ?? 0;
  const principalShare =
    principalNum + totalInterest > 0
      ? Math.round((principalNum / (principalNum + totalInterest)) * 100)
      : 100;
  const interestShare = 100 - principalShare;
  const categoryLabel =
    loanCategoryOptions.find((o) => o.value === loan.loan_category)?.label ?? "Loan";

  return createPortal(
    <div
      className="ds-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Loan amortization and rate schedule"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ds-modal ds-modal-wide">
        <div className="ds-modal-header">
          <div>
            <h2>{loan.counterparty_name} — Schedule &amp; Rate Analysis</h2>
            <p className="approval-meta" style={{ margin: "2px 0 0" }}>
              {loan.reference} · {categoryLabel}
              {loan.lender_institution ? ` · ${loan.lender_institution}` : ""}
            </p>
          </div>
          <button
            className="icon-close-button"
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            title="Close"
          >
            ×
          </button>
        </div>

        <div className="ds-modal-body" style={{ display: "grid", gap: 16 }}>
          {loading && <MoneyLoader label="Calculating amortization & rate scenarios…" />}
          {error && <div className="inline-alert" role="alert">{error}</div>}
          {!loading && !error && data && (
            <>
              <div className="overview-metrics-grid loan-modal-kpis">
                <article className="overview-metric">
                  <span>Monthly EMI</span>
                  <strong className="overview-metric-value">
                    {data.summary.estimated_emi !== null
                      ? formatMoney(String(data.summary.estimated_emi), data.currency)
                      : "One-time"}
                  </strong>
                  <p>{formatTenureLabel(data.tenure_months)}</p>
                </article>
                <article className="overview-metric health-card-warning">
                  <span>Effective rate</span>
                  <strong className="overview-metric-value warning">
                    {data.effective_annual_rate}% p.a.
                  </strong>
                  <p>
                    {data.interest_rate_type === "floating"
                      ? `Floating${data.benchmark_name ? ` (${data.benchmark_name})` : ""}`
                      : data.interest_rate_type === "interest_free"
                        ? "Interest-free"
                        : "Fixed rate"}
                    {data.is_rate_estimated ? " · Estimated" : ""}
                  </p>
                </article>
                <article className="overview-metric health-card-danger">
                  <span>Total interest</span>
                  <strong className="overview-metric-value negative">
                    {data.summary.total_interest !== null
                      ? formatMoney(String(data.summary.total_interest), data.currency)
                      : "—"}
                  </strong>
                  <p>{interestShare}% of total cost</p>
                </article>
                <article className="overview-metric">
                  <span>Total payable</span>
                  <strong className="overview-metric-value">
                    {formatMoney(String(data.summary.total_payable), data.currency)}
                  </strong>
                  <p>Principal + interest + fees</p>
                </article>
              </div>

              {data.is_rate_estimated && (
                <div className="access-info-box">
                  Using an <strong>indicative reference rate ({data.effective_annual_rate}% p.a.)</strong> because no exact rate was entered yet. Edit the loan whenever you check your bank statement or sanction letter.
                </div>
              )}

              {data.summary.total_interest !== null && data.summary.total_interest > 0 && (
                <div>
                  <div className="loan-split-labels">
                    <span>Principal: <strong>{formatMoney(loan.principal, data.currency)} ({principalShare}%)</strong></span>
                    <span>Interest: <strong className="amount-danger">{formatMoney(String(totalInterest), data.currency)} ({interestShare}%)</strong></span>
                  </div>
                  <div className="loan-split-bar" aria-label="Principal versus interest ratio">
                    <span className="loan-split-principal" style={{ width: `${principalShare}%` }} />
                    <span className="loan-split-interest" style={{ width: `${interestShare}%` }} />
                  </div>
                </div>
              )}

              {data.stress_test.length > 0 && (
                <section>
                  <h3 className="loan-modal-section-title">
                    {data.interest_rate_type === "floating"
                      ? "Floating Rate Shock Test (what if your bank changes the rate?)"
                      : "Rate Sensitivity Comparison"}
                  </h3>
                  <div className="table-scroll">
                    <table className="data-table loan-compact-table">
                      <thead>
                        <tr>
                          <th>Scenario</th>
                          <th>Rate</th>
                          <th style={{ textAlign: "right" }}>Monthly EMI</th>
                          <th style={{ textAlign: "right" }}>EMI Change</th>
                          <th style={{ textAlign: "right" }}>Total Interest</th>
                          <th>If EMI stays fixed</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.stress_test.map((row) => (
                          <tr key={row.label} className={row.delta_pct === 0 ? "loan-row-current" : undefined}>
                            <td>
                              <span
                                className={`health-badge health-${
                                  row.delta_pct < 0
                                    ? "safe"
                                    : row.delta_pct === 0
                                      ? "neutral"
                                      : row.delta_pct <= 0.5
                                        ? "warning"
                                        : "danger"
                                }`}
                              >
                                {row.label}
                              </span>
                            </td>
                            <td>{row.annual_rate.toFixed(2)}%</td>
                            <td style={{ textAlign: "right" }}><strong>{formatMoney(String(row.emi), data.currency)}</strong></td>
                            <td
                              style={{ textAlign: "right" }}
                              className={row.emi_delta > 0 ? "amount-danger" : row.emi_delta < 0 ? "amount-safe" : ""}
                            >
                              {row.emi_delta === 0
                                ? "—"
                                : `${row.emi_delta > 0 ? "+" : ""}${formatMoney(String(row.emi_delta), data.currency)}`}
                            </td>
                            <td style={{ textAlign: "right" }}>{formatMoney(String(row.total_interest), data.currency)}</td>
                            <td>
                              {row.same_emi_negative_amort ? (
                                <span className="amount-danger">EMI won&apos;t cover interest!</span>
                              ) : row.delta_pct === 0 ? (
                                formatTenureLabel(row.same_emi_tenure_months)
                              ) : (
                                formatTenureLabel(row.same_emi_tenure_months)
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {data.yearly_schedule.length > 0 ? (
                <section>
                  <h3 className="loan-modal-section-title">Year-by-Year Amortization Schedule</h3>
                  <div className="table-scroll">
                    <table className="data-table loan-compact-table">
                      <thead>
                        <tr>
                          <th>Year</th>
                          <th style={{ textAlign: "right" }}>Opening</th>
                          <th style={{ textAlign: "right" }}>Principal Paid</th>
                          <th style={{ textAlign: "right" }}>Interest Paid</th>
                          <th style={{ textAlign: "right" }}>Closing Balance</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.yearly_schedule.map((row) => (
                          <tr key={row.year}>
                            <td><strong>Year {row.year}</strong></td>
                            <td style={{ textAlign: "right" }}>{formatMoney(String(row.opening_balance), data.currency)}</td>
                            <td style={{ textAlign: "right" }} className="amount-safe">{formatMoney(String(row.principal_paid), data.currency)}</td>
                            <td style={{ textAlign: "right" }} className="amount-danger">{formatMoney(String(row.interest_paid), data.currency)}</td>
                            <td style={{ textAlign: "right" }}><strong>{formatMoney(String(row.closing_balance), data.currency)}</strong></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              ) : (
                <div className="access-info-box">
                  This loan does not have monthly installments or tenure set yet. Click <strong>Edit</strong> on the loan row to add a tenure (in months) and unlock the full EMI schedule and floating-rate shock test.
                </div>
              )}

              <p className="password-guidance" style={{ margin: 0 }}>{data.disclaimer}</p>
            </>
          )}
        </div>

        <div className="ds-modal-footer">
          <button className="primary-button" type="button" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
