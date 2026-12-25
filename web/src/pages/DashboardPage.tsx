import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useFeatureConfig } from "../app/FeatureConfigContext";
import { useSession } from "../app/SessionContext";
import { DataTable } from "../components/ui/DataTable";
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
import type { FinancialSummary } from "../features/reports/types";
import { transactionColumns } from "../features/transactions/metadata";
import { reportPage } from "../features/reports/metadata";
import { formatMoney } from "../shared/formatters";
import {
  cashFlowHealth,
  debtLoadHealth,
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

function Metric({ label, value, note, tone = "", health }: {
  label: string;
  value: string;
  note: string;
  tone?: "positive" | "negative" | "";
  health?: HealthMeta;
}) {
  const effectiveTone =
    tone ||
    (health?.tone === "safe"
      ? "positive"
      : health?.tone === "danger"
        ? "negative"
        : "");
  return (
    <article className={`overview-metric${health ? ` health-card-${health.tone}` : ""}`}>
      <div className="metric-label-row">
        <span>{label}</span>
        {health && (
          <span className={`health-badge health-${health.tone}`}>{health.label}</span>
        )}
      </div>
      <strong
        className={
          effectiveTone
            ? `overview-metric-value ${effectiveTone}`
            : health?.tone === "warning"
              ? "overview-metric-value warning"
              : "overview-metric-value"
        }
      >
        {value}
      </strong>
      <p>{note}</p>
    </article>
  );
}

export function DashboardPage() {
  const { csrfToken } = useSession();
  const { showAlert } = useCustomAlert();
  const { getMeta } = useFeatureConfig();
  const meta = getMeta("overview");
  const [summary, setSummary] = useState<FinancialSummary | null>(null);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [extraIncomeOpen, setExtraIncomeOpen] = useState(false);
  const [extraAmount, setExtraAmount] = useState("");
  const [extraCategory, setExtraCategory] = useState("bonus");
  const [extraDescription, setExtraDescription] = useState("");
  const [extraDate, setExtraDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [savingExtra, setSavingExtra] = useState(false);

  const closeExtraIncome = useCallback(() => {
    setExtraIncomeOpen(false);
    setExtraAmount("");
    setExtraCategory("bonus");
    setExtraDescription("");
    setExtraDate(new Date().toISOString().slice(0, 10));
  }, []);
  useModalScrollLock(extraIncomeOpen, closeExtraIncome);

  async function load(signal?: AbortSignal) {
    setLoading(true);
    setError(null);
    try {
      const [financialSummary, transactionRecords] = await Promise.all([
        getFinancialSummary(signal),
        listTransactions(signal),
      ]);
      setSummary(financialSummary);
      setTransactions(transactionRecords.slice(0, 5));
    } catch (requestError) {
      if (!signal?.aborted) {
        setError(requestError instanceof Error ? requestError.message : "Overview could not be loaded.");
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
      showAlert("Extra income added to this month's total.", "success");
      closeExtraIncome();
      await load();
    } catch (requestError) {
      showAlert(
        requestError instanceof Error ? requestError.message : "Could not save extra income.",
        "error",
      );
    } finally {
      setSavingExtra(false);
    }
  }

  const chartPoints: ChartPoint[] = (summary?.monthly_cash_flow ?? []).map((month) => ({
    label: month.month,
    values: { income: Number(month.income), expenses: Number(month.expenses) },
  }));
  const cashFlowNum = Number(summary?.cash_flow ?? 0);
  const incomeNum = Number(summary?.income ?? 0);
  const savingsRateNum = Number(summary?.savings_rate ?? 0);
  const netPositionNum = Number(summary?.net_position ?? 0);
  const borrowedNum = Number(summary?.borrowed ?? 0);
  const baseMonthlyNum = Number(summary?.base_monthly_income ?? summary?.monthly_take_home_income ?? 0);
  const additionalIncomeNum = Number(summary?.additional_income ?? 0);
  const netHealth = netPositionHealth(netPositionNum);
  const cashHealth = cashFlowHealth(cashFlowNum, incomeNum);
  const rateHealth = savingsRateHealth(savingsRateNum, incomeNum > 0);
  const debtHealth = debtLoadHealth(borrowedNum, incomeNum);
  const surplusNum = summary?.estimated_monthly_surplus !== null && summary?.estimated_monthly_surplus !== undefined
    ? Number(summary.estimated_monthly_surplus)
    : null;
  const surplusHealth = surplusNum !== null ? cashFlowHealth(surplusNum, incomeNum) : undefined;
  const monthlyIncomeNote =
    baseMonthlyNum > 0 && additionalIncomeNum > 0
      ? `${formatMoney(String(baseMonthlyNum))} profile pay + ${formatMoney(String(additionalIncomeNum))} extra`
      : baseMonthlyNum > 0
        ? "Recurring from your profile monthly pay"
        : additionalIncomeNum > 0
          ? "Extra income recorded this month"
          : "Set monthly pay in Profile or add extra income";

  return (
    <>
      <section className="overview-header">
        <div>
          <p className="eyebrow">{String(meta.eyebrow || "YOUR FINANCIAL PICTURE")}</p>
          <h1>{String(meta.title || "Your money, at a glance")}</h1>
          <p className="welcome-copy">{String(meta.description || "A clear view of your monthly activity, what you own, and what you owe.")}</p>
        </div>
        <div className="overview-actions">
          <Link className="secondary-button" to="/reports">View reports</Link>
          <Link className="primary-button" to="/transactions"><span aria-hidden="true">+</span> Add transaction</Link>
        </div>
      </section>

      <PageStatus loading={loading} error={error} onRetry={() => void load()} />
      {summary && !error && (
        <>
          <section className={`overview-net-position reportable-card net-health-${netHealth.tone}`} aria-label="Tracked net position">
            <ReportHoverButton
              targetType="calculation"
              targetDisplayId="NET_POSITION"
              defaultCategory="calculation_error"
              defaultSubject="Question about Tracked Net Position calculation"
              label="Report calculation discrepancy"
            />
            <div className="overview-net-copy">
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <p className="overview-kicker" style={{ margin: 0 }}>YOUR TRACKED NET POSITION</p>
                <span className={`health-badge health-${netHealth.tone}`}>{netHealth.label}</span>
              </div>
              <h2>{formatMoney(summary.net_position)}</h2>
              <p>Accounts and recorded assets, plus money lent, minus liabilities and money borrowed.</p>
            </div>
            <div className="overview-net-breakdown">
              <span>Accounts <strong>{formatMoney(summary.balance)}</strong></span>
              <span>Assets <strong>{formatMoney(summary.assets)}</strong></span>
              <span>Money owed to you <strong>{formatMoney(summary.lent)}</strong></span>
              <span>Liabilities <strong>{formatMoney(summary.liabilities)}</strong></span>
              <span>Money you owe <strong>{formatMoney(summary.borrowed)}</strong></span>
            </div>
          </section>

          <section className="overview-section" aria-labelledby="monthly-heading">
            <div className="overview-section-heading">
              <div><p className="overview-kicker">MONTHLY PULSE</p><h2 id="monthly-heading">This month so far</h2></div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => setExtraIncomeOpen(true)}
                >
                  <span aria-hidden="true">+</span> Add extra income
                </button>
                <Link className="text-link" to="/transactions">Review transactions <span aria-hidden="true">→</span></Link>
              </div>
            </div>
            <div className="overview-metrics-grid monthly-metrics">
              <Metric label="Monthly income" value={formatMoney(summary.income)} note={monthlyIncomeNote} tone="positive" health={incomeNum > 0 ? { tone: "safe", label: "Active" } : { tone: "warning", label: "Set pay" }} />
              <Metric label="Expenses recorded" value={formatMoney(summary.expenses)} note="Expense transactions this month" tone="negative" health={Number(summary.expenses) === 0 ? { tone: "safe", label: "Low" } : incomeNum > 0 && Number(summary.expenses) > incomeNum ? { tone: "danger", label: "Over" } : incomeNum > 0 && Number(summary.expenses) >= incomeNum * 0.8 ? { tone: "warning", label: "Near cap" } : { tone: "neutral", label: "Tracked" }} />
              <Metric label="Net cash flow" value={formatMoney(summary.cash_flow)} note="Monthly income minus expenses" health={cashHealth} />
              <Metric label="Savings rate" value={`${summary.savings_rate}%`} note="Target 20%+ for a comfortable buffer" health={rateHealth} />
            </div>
          </section>

          <div className="overview-chart-grid overview-primary-charts">
            <LineChart title={reportPage.chartTitle} description={reportPage.chartDescription} points={chartPoints} series={chartSeries} emptyDescription={reportPage.emptyChartDescription} />
            <BarChart title="Where spending went" description="Recorded expenses by category this month." items={summary.category_breakdown.map((item) => ({ label: item.category, value: item.amount }))} emptyDescription="Expense categories will appear here as you record spending." />
          </div>

          <section className="overview-section" aria-labelledby="position-heading">
            <div className="overview-section-heading">
              <div><p className="overview-kicker">ACCOUNTS & OBLIGATIONS</p><h2 id="position-heading">What you have and what you owe</h2></div>
              <Link className="text-link" to="/finance">Manage your finance <span aria-hidden="true">→</span></Link>
            </div>
            <div className="overview-metrics-grid position-metrics">
              <Metric label="Account balances" value={formatMoney(summary.balance)} note="Cash, bank, and savings accounts" />
              <Metric label="Recorded assets" value={formatMoney(summary.assets)} note="Assets tracked outside accounts" />
              <Metric label="Recorded liabilities" value={formatMoney(summary.liabilities)} note="Obligations tracked outside loans" />
              <Metric label="Money owed to you" value={formatMoney(summary.lent)} note="Outstanding loans you have lent" health={Number(summary.lent) > 0 ? { tone: "safe", label: "Receivable" } : undefined} />
              <Metric label="Money you owe" value={formatMoney(summary.borrowed)} note="Outstanding loans you have borrowed" health={debtHealth} />
            </div>
          </section>

          <section className="overview-section income-context" aria-labelledby="income-heading">
            <div className="overview-section-heading">
              <div><p className="overview-kicker">YOUR INCOME CONTEXT</p><h2 id="income-heading">Profile income and monthly additions</h2></div>
              <Link className="text-link" to="/settings">Update monthly pay <span aria-hidden="true">→</span></Link>
            </div>
            <div className="overview-metrics-grid income-metrics">
              <Metric label="Annual gross income" value={summary.annual_gross_income === null ? "Not set" : formatMoney(summary.annual_gross_income)} note="Profile-reported amount before deductions" />
              <Metric label="Base monthly take-home" value={summary.monthly_take_home_income === null ? "Not set" : formatMoney(summary.monthly_take_home_income)} note="Applies every month until you update for a hike" />
              <Metric label="Additional income (this month)" value={formatMoney(String(additionalIncomeNum))} note="Bonuses, freelance, or one-time income added" tone="positive" />
              <Metric label="Estimated remaining" value={summary.estimated_monthly_surplus === null ? "Add take-home pay" : formatMoney(summary.estimated_monthly_surplus)} note="Base pay + extra income minus expenses" health={surplusHealth} />
            </div>
            <p className="overview-footnote">Your base monthly take-home applies automatically every month until you update it in Profile (e.g. after a hike or promotion). Use “+ Add extra income” for one-time bonuses or side income.</p>
          </section>
        </>
      )}

      <section className="panel transactions-panel overview-transactions">
        <div className="panel-heading data-panel-heading">
          <div><h2>Recent transactions</h2><p>Your latest recorded financial activity.</p></div>
          <Link className="text-link" to="/transactions">View all <span aria-hidden="true">→</span></Link>
        </div>
        {loading || error ? null : <DataTable columns={transactionColumns} rows={transactions} getRowKey={(transaction) => transaction.id} emptyTitle="No activity yet" emptyDescription="Your transactions will appear here as you record them." />}
      </section>

      {extraIncomeOpen && (
        <div
          className="ds-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Add extra income for this month"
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
