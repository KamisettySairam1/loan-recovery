import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { DataTable } from "../components/ui/DataTable";
import { BarChart } from "../components/ui/BarChart";
import { LineChart, type ChartPoint, type ChartSeries } from "../components/ui/LineChart";
import { PageStatus } from "../components/ui/PageStatus";
import { listTransactions } from "../features/transactions/api";
import type { TransactionRecord } from "../features/transactions/types";
import { getFinancialSummary } from "../features/reports/api";
import type { FinancialSummary } from "../features/reports/types";
import { transactionColumns } from "../features/transactions/metadata";
import { reportPage } from "../features/reports/metadata";
import { formatMoney } from "../shared/formatters";

const page = {
  eyebrow: "YOUR FINANCIAL PICTURE",
  title: "Your financial overview",
  description: "See what came in, what went out and what you have set aside.",
  transactionsTitle: "Recent transactions",
  transactionsDescription: "Your latest recorded financial activity.",
  transactionsAction: "View all",
  emptyTitle: "No activity yet",
  emptyDescription: "Your transactions will appear here as you record them.",
  addAction: "Add transaction",
  metrics: [
    {
      key: "net_position",
      label: "Tracked net position",
      description: "Accounts + recorded assets + lent − borrowed − recorded liabilities.",
      tone: "blue",
      icon: "Σ",
    },
    {
      key: "balance",
      label: "Account balances",
      description: "Total across your tracked cash, bank, and savings accounts.",
      tone: "blue",
      icon: "₹",
    },
    {
      key: "assets",
      label: "Recorded assets",
      description: "Additional assets recorded outside account balances.",
      tone: "blue",
      icon: "◇",
    },
    {
      key: "liabilities",
      label: "Recorded liabilities",
      description: "Outstanding obligations recorded outside personal loans.",
      tone: "blue",
      icon: "−",
    },
    {
      key: "income",
      label: "Income this month",
      description: "Income recorded since the start of this month.",
      tone: "mint",
      icon: "↗",
    },
    {
      key: "annual_gross_income",
      label: "Annual gross income",
      description: "Your profile-reported yearly income before deductions.",
      tone: "blue",
      icon: "₹",
    },
    {
      key: "monthly_take_home_income",
      label: "Monthly take-home pay",
      description: "Your profile-reported monthly amount after deductions.",
      tone: "blue",
      icon: "₹",
    },
    {
      key: "expenses",
      label: "Expenses this month",
      description: "Spending recorded since the start of this month.",
      tone: "loss",
      icon: "↘",
    },
    {
      key: "lent",
      label: "Money owed to you",
      description: "Outstanding amount you have lent to others.",
      tone: "blue",
      icon: "↗",
    },
    {
      key: "borrowed",
      label: "Money you owe",
      description: "Outstanding amount you have borrowed.",
      tone: "blue",
      icon: "↘",
    },
  ],
} as const;

const chartSeries: ChartSeries[] = reportPage.series.map((series) => ({ ...series }));

export function DashboardPage() {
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
  const metricValues = summary;

  return (
    <>
      <section className="welcome-row">
        <div>
          <p className="eyebrow">{page.eyebrow}</p>
          <h1>{page.title}</h1>
          <p className="welcome-copy">{page.description}</p>
        </div>
        <Link className="primary-button" to="/transactions">
          <span aria-hidden="true">+</span> {page.addAction}
        </Link>
      </section>

      <PageStatus loading={loading} error={error} onRetry={() => void load()} />
      {metricValues && (
        <section className="metrics-grid finance-metrics" aria-label="Financial overview">
          {page.metrics.map((metric) => {
            const value = metricValues[metric.key];
            return (
              <article className="metric-card" key={metric.key}>
                <div className="metric-top">
                  <span>{metric.label}</span>
                  <span className={`metric-icon ${metric.tone}`} aria-hidden="true">{metric.icon}</span>
                </div>
                <div className="metric-value">
                  {value === null ? "Not set" : formatMoney(value)}
                </div>
                <p className="metric-description">{metric.description}</p>
              </article>
            );
          })}
        </section>
      )}

      {!loading && !error && summary && (
        <>
          <section className="overview-insights" aria-label="Monthly performance">
            <div className="overview-insight">
              <span>Net cash flow this month</span>
              <strong className={summary.cash_flow.startsWith("-") ? "loss-value" : "positive-value"}>
                {formatMoney(summary.cash_flow)}
              </strong>
              <p>Income minus expenses recorded this month.</p>
            </div>
            <div className="overview-insight">
              <span>Savings rate</span>
              <strong className={summary.savings_rate.startsWith("-") ? "loss-value" : "positive-value"}>
                {summary.savings_rate}%
              </strong>
              <p>Share of this month’s income remaining after expenses.</p>
            </div>
            <div className="overview-insight">
              <span>Estimated take-home remaining</span>
              <strong className={
                summary.estimated_monthly_surplus?.startsWith("-")
                  ? "loss-value"
                  : "positive-value"
              }>
                {summary.estimated_monthly_surplus === null
                  ? "Add take-home pay"
                  : formatMoney(summary.estimated_monthly_surplus)}
              </strong>
              <p>
                Monthly take-home pay minus expenses recorded this month.
                {!summary.monthly_take_home_income && " Add it in Account preferences to see this estimate."}
              </p>
            </div>
          </section>
          <div className="overview-chart-grid">
            <LineChart
              title={reportPage.chartTitle}
              description={reportPage.chartDescription}
              points={chartPoints}
              series={chartSeries}
              emptyDescription={reportPage.emptyChartDescription}
            />
            <BarChart
              title="Where spending went"
              description="Your spending by category this month."
              items={summary.category_breakdown.map((item) => ({
                label: item.category,
                value: item.amount,
              }))}
              emptyDescription="Expense categories will appear here as you record spending."
            />
          </div>
        </>
      )}

      <section className="panel transactions-panel">
        <div className="panel-heading data-panel-heading">
          <div><h2>{page.transactionsTitle}</h2><p>{page.transactionsDescription}</p></div>
          <Link className="text-link" to="/transactions">{page.transactionsAction} <span>→</span></Link>
        </div>
        {loading || error ? null : (
          <DataTable
            columns={transactionColumns}
            rows={transactions}
            getRowKey={(transaction) => transaction.id}
            emptyTitle={page.emptyTitle}
            emptyDescription={page.emptyDescription}
          />
        )}
      </section>
    </>
  );
}
