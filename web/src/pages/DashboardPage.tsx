import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useFeatureConfig } from "../app/FeatureConfigContext";
import { useSession } from "../app/SessionContext";
import { DataTable } from "../components/ui/DataTable";
import { ExportButtons } from "../components/ui/ExportButtons";
import { BarChart } from "../components/ui/BarChart";
import { useCustomAlert } from "../components/ui/CustomAlertService";
import { ComboField, FormField, MoneyField } from "../components/ui/FormField";
import { LineChart, type ChartPoint, type ChartSeries } from "../components/ui/LineChart";
import { PageStatus } from "../components/ui/PageStatus";
import { useModalScrollLock } from "../components/ui/useModalScrollLock";
import { ReportHoverButton } from "../features/complaints/ReportModal";
import { createTransaction, listTransactions } from "../features/transactions/api";
import type { TransactionRecord } from "../features/transactions/types";
import { getFinancialSummary } from "../features/reports/api";
import type { FinancialSummary, SummaryPeriod } from "../features/reports/types";
import { transactionColumns } from "../features/transactions/metadata";
import { reportPage } from "../features/reports/metadata";
import { formatMoney } from "../shared/formatters";
import {
  cashFlowHealth,
  netPositionHealth,
  savingsRateHealth,
  type HealthMeta,
} from "../shared/health";

const chartSeries: ChartSeries[] = reportPage.series.map((series) => ({ ...series }));

const extraIncomeCategories = [
  { value: "bonus", label: "Bonus" },
  { value: "freelance", label: "Freelance" },
  { value: "incentive", label: "Incentive" },
  { value: "rental-income", label: "Rental income" },
  { value: "investment-return", label: "Investment return" },
  { value: "refund", label: "Refund / Cashback" },
  { value: "other-income", label: "Other extra income" },
];

function KpiCard({
  label,
  value,
  note,
  tone = "",
  health,
  action,
}: {
  label: string;
  value: string;
  note: string;
  tone?: "positive" | "negative" | "";
  health?: HealthMeta;
  action?: { label: string; onClick?: () => void; to?: string };
}) {
  const effectiveTone =
    tone ||
    (health?.tone === "safe"
      ? "positive"
      : health?.tone === "danger"
        ? "negative"
        : "");
  return (
    <article className={`ov-kpi-card${health ? ` health-card-${health.tone}` : ""}`}>
      <div className="metric-label-row">
        <span>{label}</span>
        {health && (
          <span className={`health-badge health-${health.tone}`}>{health.label}</span>
        )}
      </div>
      <strong
        className={
          effectiveTone
            ? `ov-kpi-value ${effectiveTone}`
            : health?.tone === "warning"
              ? "ov-kpi-value warning"
              : "ov-kpi-value"
        }
      >
        {value}
      </strong>
      <div className="ov-kpi-foot">
        <p>{note}</p>
        {action &&
          (action.to ? (
            <Link className="ov-kpi-link" to={action.to}>
              {action.label}
            </Link>
          ) : (
            <button className="ov-kpi-link" type="button" onClick={action.onClick}>
              {action.label}
            </button>
          ))}
      </div>
    </article>
  );
}

export function DashboardPage() {
  const { csrfToken } = useSession();
  const { showAlert } = useCustomAlert();
  const { getMeta } = useFeatureConfig();
  const meta = getMeta("overview");

  const [period, setPeriod] = useState<SummaryPeriod>("month");
  const [summary, setSummary] = useState<FinancialSummary | null>(null);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [extraIncomeOpen, setExtraIncomeOpen] = useState(false);
  const [extraAmount, setExtraAmount] = useState("");
  const [extraCategory, setExtraCategory] = useState("bonus");
  const [extraDescription, setExtraDescription] = useState("");
  const [extraDate, setExtraDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [savingExtra, setSavingExtra] = useState(false);
  const [guideDismissed, setGuideDismissed] = useState(false);

  const closeExtraIncome = useCallback(() => {
    setExtraIncomeOpen(false);
    setExtraAmount("");
    setExtraCategory("bonus");
    setExtraDescription("");
    setExtraDate(new Date().toISOString().slice(0, 10));
  }, []);
  useModalScrollLock(extraIncomeOpen, closeExtraIncome);

  const load = useCallback(
    async (targetPeriod: SummaryPeriod, signal?: AbortSignal, silent = false) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const [financialSummary, transactionRecords] = await Promise.all([
          getFinancialSummary(signal, targetPeriod),
          listTransactions(signal),
        ]);
        setSummary(financialSummary);
        setTransactions(transactionRecords.slice(0, 5));
      } catch (requestError) {
        if (!signal?.aborted) {
          setError(
            requestError instanceof Error ? requestError.message : "Overview could not be loaded.",
          );
        }
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(period, controller.signal, summary !== null);
    return () => controller.abort();
  }, [period, load]);

  useEffect(() => {
    const onSync = () => {
      if (document.visibilityState !== "visible") return;
      void Promise.all([getFinancialSummary(undefined, period), listTransactions()]).then(
        ([financialSummary, transactionRecords]) => {
          setSummary((curr) =>
            curr && JSON.stringify(curr) === JSON.stringify(financialSummary)
              ? curr
              : financialSummary,
          );
          const topFive = transactionRecords.slice(0, 5);
          setTransactions((curr) =>
            JSON.stringify(curr) === JSON.stringify(topFive) ? curr : topFive,
          );
        },
        () => {
          // Ignore transient background sync hiccups
        },
      );
    };

    window.addEventListener("dhansetu:sync-tick", onSync);
    return () => {
      window.removeEventListener("dhansetu:sync-tick", onSync);
    };
  }, [period]);

  async function handleSaveExtraIncome(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const numeric = Number(extraAmount);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      showAlert("Enter a valid positive amount for your extra income.", "warning");
      return;
    }
    if (!extraDescription.trim()) {
      showAlert("Please add a short description (e.g. Q4 Bonus).", "warning");
      return;
    }
    setSavingExtra(true);
    try {
      await createTransaction(
        {
          kind: "income",
          amount: extraAmount,
          category: extraCategory.trim() || "bonus",
          description: extraDescription.trim(),
          transaction_date: extraDate,
        },
        csrfToken,
      );
      showAlert("Extra income added successfully.", "success");
      closeExtraIncome();
      await load(period, undefined, true);
    } catch (requestError) {
      showAlert(
        requestError instanceof Error ? requestError.message : "Could not save extra income.",
        "error",
      );
    } finally {
      setSavingExtra(false);
    }
  }

  const today = new Date();
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const fallbackLabel =
    period === "year"
      ? `${today.getFullYear()} YTD (${today.getMonth() + 1} mo)`
      : `${monthNames[today.getMonth()]} ${today.getFullYear()}`;
  const isYear = period === "year";
  const periodLabel = summary?.period_label || fallbackLabel;
  const periodMonths = summary?.period_months ?? (isYear ? today.getMonth() + 1 : 1);

  const baseMonthlyNum = Number(summary?.base_monthly_income ?? summary?.monthly_take_home_income ?? 0);
  const basePeriodNum = Number(
    summary?.base_period_income ?? (isYear ? baseMonthlyNum * periodMonths : baseMonthlyNum),
  );
  const additionalIncomeNum = Number(summary?.additional_income ?? 0);
  const totalIncomeNum = Number(summary?.income ?? basePeriodNum + additionalIncomeNum);
  const expensesNum = Number(summary?.expenses ?? 0);
  const leftOverNum = Number(summary?.cash_flow ?? totalIncomeNum - expensesNum);
  const savingsRateNum = Number(
    summary?.savings_rate ?? (totalIncomeNum > 0 ? ((leftOverNum / totalIncomeNum) * 100).toFixed(1) : 0),
  );

  const balanceNum = Number(summary?.balance ?? 0);
  const assetsNum = Number(summary?.assets ?? 0);
  const lentNum = Number(summary?.lent ?? 0);
  const borrowedNum = Number(summary?.borrowed ?? 0);
  const liabilitiesNum = Number(summary?.liabilities ?? 0);
  const totalOwnedNum = Number(summary?.total_owned ?? balanceNum + assetsNum + lentNum);
  const totalOwedNum = Number(summary?.total_owed ?? borrowedNum + liabilitiesNum);
  const netPositionNum = Number(summary?.net_position ?? totalOwnedNum - totalOwedNum);

  const netHealth = netPositionHealth(netPositionNum);
  const cashHealth = cashFlowHealth(leftOverNum, totalIncomeNum);
  const rateHealth = savingsRateHealth(savingsRateNum, totalIncomeNum > 0);
  const spendHealth: HealthMeta =
    expensesNum === 0
      ? { tone: "safe", label: "Low" }
      : totalIncomeNum > 0 && expensesNum > totalIncomeNum
        ? { tone: "danger", label: "Over" }
        : totalIncomeNum > 0 && expensesNum >= totalIncomeNum * 0.8
          ? { tone: "warning", label: "Near cap" }
          : { tone: "neutral", label: "Tracked" };

  const chartPoints: ChartPoint[] = (summary?.monthly_cash_flow ?? []).map((month) => ({
    label: month.month,
    values: { income: Number(month.income), expenses: Number(month.expenses) },
  }));

  const ownedBarPct =
    totalOwnedNum + totalOwedNum > 0 ? (totalOwnedNum / (totalOwnedNum + totalOwedNum)) * 100 : 50;

  return (
    <>
      {/* 1. Compact Header Row + Period Switcher (minimal text, max room for numbers) */}
      <section className="overview-header ov-top-bar">
        <div className="ov-title-row">
          <h1>{String(meta.display_name || "Overview")}</h1>
          <span className="ov-period-pill">{periodLabel}</span>
        </div>

        <div className="ov-top-controls">
          <div className="ov-period-switch" role="group" aria-label="Overview period">
            <button
              type="button"
              className={`ov-period-btn${period === "month" ? " active" : ""}`}
              aria-pressed={period === "month"}
              onClick={() => setPeriod("month")}
            >
              Monthly
            </button>
            <button
              type="button"
              className={`ov-period-btn${period === "year" ? " active" : ""}`}
              aria-pressed={period === "year"}
              onClick={() => setPeriod("year")}
            >
              Yearly
            </button>
          </div>
          <div className="overview-actions">
            <button
              className="secondary-button"
              type="button"
              onClick={() => setExtraIncomeOpen(true)}
            >
              <span aria-hidden="true">+</span> Extra income
            </button>
            <Link className="secondary-button" to="/reports">Reports</Link>
            <Link className="primary-button" to="/transactions">
              <span aria-hidden="true">+</span> Add transaction
            </Link>
          </div>
        </div>
      </section>

      <PageStatus loading={loading} error={error} onRetry={() => void load(period)} />

      {summary && !error && (
        <div className={`ov-flow${refreshing ? " is-refreshing" : ""}`}>
          {/* First-time user quick-start checklist (shown only when account is mostly empty) */}
          {!guideDismissed &&
            (baseMonthlyNum === 0 ||
              (balanceNum === 0 &&
                assetsNum === 0 &&
                borrowedNum === 0 &&
                lentNum === 0 &&
                transactions.length === 0)) && (
              <section className="panel ov-onboarding-card" aria-label="Getting started">
                <div className="ov-onboarding-head">
                  <div>
                    <strong>Quick start — set up your workspace in 60 seconds</strong>
                    <p>Complete these 3 steps so your charts, cash flow &amp; AI insights come alive.</p>
                  </div>
                  <button
                    className="icon-close-button"
                    type="button"
                    aria-label="Dismiss quick start"
                    onClick={() => setGuideDismissed(true)}
                  >
                    ×
                  </button>
                </div>
                <div className="ov-onboarding-steps">
                  <Link className={`ov-onboarding-step${baseMonthlyNum > 0 ? " is-done" : ""}`} to="/settings">
                    <span aria-hidden="true">{baseMonthlyNum > 0 ? "✓" : "1"}</span>
                    <div>
                      <strong>Set monthly pay</strong>
                      <small>Carries forward every month automatically</small>
                    </div>
                  </Link>
                  <Link className={`ov-onboarding-step${balanceNum > 0 || assetsNum > 0 ? " is-done" : ""}`} to="/finance">
                    <span aria-hidden="true">{balanceNum > 0 || assetsNum > 0 ? "✓" : "2"}</span>
                    <div>
                      <strong>Add bank balance or asset</strong>
                      <small>Calculates your real net worth</small>
                    </div>
                  </Link>
                  <Link className={`ov-onboarding-step${transactions.length > 0 || borrowedNum > 0 || lentNum > 0 ? " is-done" : ""}`} to="/loans">
                    <span aria-hidden="true">{transactions.length > 0 || borrowedNum > 0 || lentNum > 0 ? "✓" : "3"}</span>
                    <div>
                      <strong>Record a loan or transaction</strong>
                      <small>Track EMIs, bills &amp; savings rate</small>
                    </div>
                  </Link>
                </div>
              </section>
            )}
          {/* 2. PRIORITY #1 — Cash Flow KPIs strictly for the selected period */}
          <section className="overview-section ov-kpi-section" aria-label={isYear ? "Yearly cash flow" : "Monthly cash flow"}>
            <div className="ov-kpi-grid">
              <KpiCard
                label={isYear ? "Regular income (YTD)" : "Monthly regular pay"}
                value={formatMoney(String(basePeriodNum))}
                note={
                  baseMonthlyNum > 0
                    ? isYear
                      ? `${formatMoney(String(baseMonthlyNum))}/mo × ${periodMonths} mo`
                      : "Recurring from your profile pay"
                    : "Not set yet in Profile"
                }
                tone={baseMonthlyNum > 0 ? "positive" : ""}
                health={baseMonthlyNum > 0 ? { tone: "safe", label: "Active" } : { tone: "warning", label: "Set pay" }}
                action={{ label: "Update pay →", to: "/settings" }}
              />
              <KpiCard
                label={isYear ? "Extra sources (YTD)" : "Extra income sources"}
                value={formatMoney(String(additionalIncomeNum))}
                note={
                  additionalIncomeNum > 0
                    ? isYear
                      ? "Bonuses, freelance & one-time inflows this year"
                      : "Bonuses, freelance & side income this month"
                    : isYear
                      ? "No extra income recorded this year"
                      : "No extra income recorded this month"
                }
                tone={additionalIncomeNum > 0 ? "positive" : ""}
                health={additionalIncomeNum > 0 ? { tone: "safe", label: "Bonus" } : { tone: "neutral", label: "Optional" }}
                action={{ label: "+ Add extra", onClick: () => setExtraIncomeOpen(true) }}
              />
              <KpiCard
                label={isYear ? "Total spent (YTD)" : "Expenses recorded"}
                value={formatMoney(String(expensesNum))}
                note={
                  totalIncomeNum > 0
                    ? `${Math.round((expensesNum / totalIncomeNum) * 100)}% of total ${isYear ? "yearly" : "monthly"} income`
                    : `Recorded expenses this ${isYear ? "year" : "month"}`
                }
                tone="negative"
                health={spendHealth}
                action={{ label: "View spend →", to: "/transactions" }}
              />
              <KpiCard
                label={isYear ? "Left over (YTD)" : "Left over this month"}
                value={formatMoney(String(leftOverNum))}
                note={`Savings rate: ${savingsRateNum.toFixed(1)}% (target 20%+)`}
                health={totalIncomeNum > 0 ? cashHealth : rateHealth}
              />
            </div>

            {/* Crisp 1-line equation strip so anyone understands the exact calculation immediately */}
            <div className="ov-equation-bar" aria-label="Cash flow calculation breakdown">
              <span className="ov-eq-chip">
                <small>Regular</small>
                <strong>{formatMoney(String(basePeriodNum))}</strong>
              </span>
              <span className="ov-eq-op" aria-hidden="true">+</span>
              <span className="ov-eq-chip">
                <small>Extra</small>
                <strong>{formatMoney(String(additionalIncomeNum))}</strong>
              </span>
              <span className="ov-eq-op" aria-hidden="true">−</span>
              <span className="ov-eq-chip is-spend">
                <small>Spent</small>
                <strong>{formatMoney(String(expensesNum))}</strong>
              </span>
              <span className="ov-eq-op" aria-hidden="true">=</span>
              <span className={`ov-eq-chip is-result tone-${cashHealth.tone}`}>
                <small>{leftOverNum >= 0 ? "Remaining" : "Shortfall"}</small>
                <strong>{formatMoney(String(leftOverNum))}</strong>
              </span>
            </div>
          </section>

          {/* 3. Charts strictly matching selected period */}
          <div className="overview-chart-grid overview-primary-charts">
            <LineChart
              title={isYear ? "Cash flow trend (this year)" : reportPage.chartTitle}
              description={
                isYear
                  ? `Monthly income and expenses from Jan through ${monthNames[today.getMonth()]} ${today.getFullYear()}.`
                  : reportPage.chartDescription
              }
              points={chartPoints}
              series={chartSeries}
              emptyDescription={reportPage.emptyChartDescription}
            />
            <BarChart
              title="Where spending went"
              description={
                isYear
                  ? `Recorded expenses by category for ${periodLabel}.`
                  : "Recorded expenses by category this month."
              }
              items={summary.category_breakdown.map((item) => ({
                label: item.category,
                value: item.amount,
              }))}
              emptyDescription="Expense categories will appear here as you record spending."
            />
          </div>

          {/* 4. Clearly separated All-Time Net Worth Balance Sheet */}
          <section className="ov-networth-panel reportable-card" aria-labelledby="networth-heading">
            <ReportHoverButton
              targetType="calculation"
              targetDisplayId="NET_POSITION"
              defaultCategory="calculation_error"
              defaultSubject="Question about Net Worth calculation"
              label="Report calculation discrepancy"
            />
            <div className="ov-nw-header">
              <div className="ov-nw-title-row">
                <h2 id="networth-heading">Net Worth</h2>
                <span className="ov-period-pill">All-time</span>
              </div>
              <div className={`ov-nw-total tone-${netHealth.tone}`}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
                  <span>Net Worth</span>
                  <span className={`health-badge health-${netHealth.tone}`}>{netHealth.label}</span>
                </div>
                <strong>{formatMoney(String(netPositionNum))}</strong>
              </div>
            </div>

            <div className="ov-nw-ratio-bar" aria-hidden="true">
              <span className="ov-nw-ratio-own" style={{ width: `${Math.max(4, Math.min(96, ownedBarPct))}%` }} />
            </div>

            <div className="ov-nw-columns">
              <div className="ov-nw-col is-owned">
                <div className="ov-nw-col-head">
                  <strong>What you own</strong>
                  <span className="amount-safe">{formatMoney(String(totalOwnedNum))}</span>
                </div>
                <div className="ov-nw-row">
                  <span>Bank &amp; cash accounts</span>
                  <strong>{formatMoney(summary.balance)}</strong>
                </div>
                <div className="ov-nw-row">
                  <span>Assets &amp; investments</span>
                  <strong>{formatMoney(summary.assets)}</strong>
                </div>
                <div className="ov-nw-row">
                  <span>Loans owed to you (Lent)</span>
                  <strong>{formatMoney(summary.lent)}</strong>
                </div>
                <Link className="text-link ov-nw-link" to="/finance">
                  Manage accounts &amp; assets →
                </Link>
              </div>

              <div className="ov-nw-col is-owed">
                <div className="ov-nw-col-head">
                  <strong>What you owe</strong>
                  <span className="amount-danger">{formatMoney(String(totalOwedNum))}</span>
                </div>
                <div className="ov-nw-row">
                  <span>Loans you owe (Borrowed)</span>
                  <strong>{formatMoney(summary.borrowed)}</strong>
                </div>
                <div className="ov-nw-row">
                  <span>Other liabilities</span>
                  <strong>{formatMoney(summary.liabilities)}</strong>
                </div>
                <div className="ov-nw-row ov-nw-note-row">
                  <span>Formula: Owned − Owed = Net Worth</span>
                </div>
                <Link className="text-link ov-nw-link" to="/loans">
                  Manage loans &amp; EMIs →
                </Link>
              </div>
            </div>

            <div className="ov-profile-strip">
              <span>
                <strong>Profile salary baseline:</strong>{" "}
                Annual gross {summary.annual_gross_income === null ? "not set" : formatMoney(summary.annual_gross_income)} · Monthly take-home{" "}
                {summary.monthly_take_home_income === null ? "not set" : formatMoney(summary.monthly_take_home_income)}
              </span>
              <Link className="text-link" to="/settings">Update monthly pay →</Link>
            </div>
          </section>
        </div>
      )}

      {/* 5. Recent Transactions */}
      <section className="panel transactions-panel overview-transactions">
        <div className="panel-heading data-panel-heading">
          <div>
            <h2>Recent transactions</h2>
            <p>Your latest recorded financial activity.</p>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <ExportButtons
              filename={`dhansetu-overview-${period}`}
              title={`DhanSetu Overview (${periodLabel})`}
              subtitle={`Net Worth: ${summary ? formatMoney(String(netPositionNum)) : "—"}`}
              columns={[
                { header: "Date", value: (t) => t.transaction_date },
                { header: "Ref", value: (t) => t.display_id || t.id.slice(0, 8) },
                { header: "Type", value: (t) => t.kind },
                { header: "Category", value: (t) => t.category },
                { header: "Description", value: (t) => t.description },
                { header: "Amount", value: (t) => formatMoney(t.amount) },
              ]}
              rows={transactions}
            />
            <Link className="text-link" to="/transactions">View all <span aria-hidden="true">→</span></Link>
          </div>
        </div>
        {loading || error ? null : (
          <DataTable
            columns={transactionColumns}
            rows={transactions}
            getRowKey={(transaction) => transaction.id}
            emptyTitle="No activity yet"
            emptyDescription="Your transactions will appear here as you record them."
          />
        )}
      </section>

      {extraIncomeOpen && (
        <div
          className="ds-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Add extra income"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeExtraIncome();
          }}
        >
          <div className="ds-modal">
            <div className="ds-modal-header">
              <h2>Add extra income</h2>
              <button
                className="icon-close-button"
                type="button"
                onClick={closeExtraIncome}
                aria-label="Close dialog"
                title="Close"
              >
                ×
              </button>
            </div>
            <form className="ds-modal-form" onSubmit={(event) => void handleSaveExtraIncome(event)}>
              <div className="ds-modal-body" style={{ display: "grid", gap: 12 }}>
                <p className="approval-meta">
                  Record a bonus, freelance payout, incentive, or any one-time income on top of your recurring monthly pay. To permanently change your regular salary (e.g. after a promotion), update <strong>Monthly take-home pay</strong> in Profile.
                </p>
                <MoneyField
                  id="extra-income-amount"
                  label="Extra income amount (INR)"
                  placeholder="15,000"
                  value={extraAmount}
                  onValueChange={setExtraAmount}
                  required
                />
                <ComboField
                  id="extra-income-category"
                  label="Source / Category"
                  suggestions={extraIncomeCategories}
                  value={extraCategory}
                  maxLength={64}
                  placeholder="e.g. bonus, freelance, incentive"
                  onChange={setExtraCategory}
                  required
                />
                <FormField
                  id="extra-income-description"
                  label="Description"
                  placeholder="e.g. Q4 Performance Bonus"
                  maxLength={240}
                  value={extraDescription}
                  onChange={(event) => setExtraDescription(event.target.value)}
                  required
                />
                <FormField
                  id="extra-income-date"
                  label="Date received"
                  type="date"
                  value={extraDate}
                  onChange={(event) => setExtraDate(event.target.value)}
                  required
                />
              </div>
              <div className="ds-modal-footer">
                <button className="secondary-button" type="button" onClick={closeExtraIncome}>
                  Cancel
                </button>
                <button
                  className="primary-button"
                  type="submit"
                  disabled={savingExtra || !extraAmount || !extraDescription.trim()}
                >
                  {savingExtra ? "Saving…" : "Add extra income"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
