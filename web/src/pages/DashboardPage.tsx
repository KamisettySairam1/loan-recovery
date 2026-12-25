import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useFeatureConfig } from "../app/FeatureConfigContext";
import { DataTable } from "../components/ui/DataTable";
import { BarChart } from "../components/ui/BarChart";
import { LineChart, type ChartPoint, type ChartSeries } from "../components/ui/LineChart";
import { PageStatus } from "../components/ui/PageStatus";
import { ReportHoverButton } from "../features/complaints/ReportModal";
import { listTransactions } from "../features/transactions/api";
import type { TransactionRecord } from "../features/transactions/types";
import { getFinancialSummary } from "../features/reports/api";
import type { FinancialSummary } from "../features/reports/types";
import { transactionColumns } from "../features/transactions/metadata";
import { reportPage } from "../features/reports/metadata";
import { formatMoney } from "../shared/formatters";

const chartSeries: ChartSeries[] = reportPage.series.map((series) => ({ ...series }));

function Metric({ label, value, note, tone = "" }: {
  label: string;
  value: string;
  note: string;
  tone?: "positive" | "negative" | "";
}) {
  return (
    <article className="overview-metric">
      <span>{label}</span>
      <strong className={tone ? `overview-metric-value ${tone}` : "overview-metric-value"}>{value}</strong>
      <p>{note}</p>
    </article>
  );
}

export function DashboardPage() {
  const { getMeta } = useFeatureConfig();
  const meta = getMeta("overview");
  const [summary, setSummary] = useState<FinancialSummary | null>(null);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  const chartPoints: ChartPoint[] = (summary?.monthly_cash_flow ?? []).map((month) => ({
    label: month.month,
    values: { income: Number(month.income), expenses: Number(month.expenses) },
  }));
  const cashFlowIsNegative = summary?.cash_flow.startsWith("-") ?? false;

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
          <section className="overview-net-position reportable-card" aria-label="Tracked net position">
            <ReportHoverButton
              targetType="calculation"
              targetDisplayId="NET_POSITION"
              defaultCategory="calculation_error"
              defaultSubject="Question about Tracked Net Position calculation"
              label="Report calculation discrepancy"
            />
            <div className="overview-net-copy">
              <p className="overview-kicker">YOUR TRACKED NET POSITION</p>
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
              <Link className="text-link" to="/transactions">Review transactions <span aria-hidden="true">→</span></Link>
            </div>
            <div className="overview-metrics-grid monthly-metrics">
              <Metric label="Income recorded" value={formatMoney(summary.income)} note="Income transactions this month" tone="positive" />
              <Metric label="Expenses recorded" value={formatMoney(summary.expenses)} note="Expense transactions this month" tone="negative" />
              <Metric label="Net cash flow" value={formatMoney(summary.cash_flow)} note="Recorded income minus expenses" tone={cashFlowIsNegative ? "negative" : "positive"} />
              <Metric label="Savings rate" value={`${summary.savings_rate}%`} note="Share of recorded income left after expenses" tone={summary.savings_rate.startsWith("-") ? "negative" : "positive"} />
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
              <Metric label="Money owed to you" value={formatMoney(summary.lent)} note="Outstanding loans you have lent" />
              <Metric label="Money you owe" value={formatMoney(summary.borrowed)} note="Outstanding loans you have borrowed" />
            </div>
          </section>

          <section className="overview-section income-context" aria-labelledby="income-heading">
            <div className="overview-section-heading">
              <div><p className="overview-kicker">YOUR INCOME CONTEXT</p><h2 id="income-heading">Profile income and estimated remainder</h2></div>
              <Link className="text-link" to="/settings">Update income details <span aria-hidden="true">→</span></Link>
            </div>
            <div className="overview-metrics-grid income-metrics">
              <Metric label="Annual gross income" value={summary.annual_gross_income === null ? "Not set" : formatMoney(summary.annual_gross_income)} note="Profile-reported amount before deductions" />
              <Metric label="Monthly take-home pay" value={summary.monthly_take_home_income === null ? "Not set" : formatMoney(summary.monthly_take_home_income)} note="Profile-reported amount after deductions" />
              <Metric label="Estimated take-home remaining" value={summary.estimated_monthly_surplus === null ? "Add take-home pay" : formatMoney(summary.estimated_monthly_surplus)} note="Take-home pay minus expenses recorded this month" tone={summary.estimated_monthly_surplus?.startsWith("-") ? "negative" : "positive"} />
            </div>
            <p className="overview-footnote">Estimated remaining uses profile take-home pay and recorded expenses. It is a snapshot, not a forecast.</p>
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
    </>
  );
}
