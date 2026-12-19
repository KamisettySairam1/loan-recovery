import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { DataTable } from "../components/ui/DataTable";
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
    { key: "income", label: "Income this month", tone: "mint", icon: "↗" },
    { key: "expenses", label: "Expenses this month", tone: "peach", icon: "↘" },
    { key: "balance", label: "Account balances", tone: "blue", icon: "₹" },
    { key: "lent", label: "Money lent", tone: "mint", icon: "↗" },
    { key: "borrowed", label: "Money borrowed", tone: "peach", icon: "↘" },
    { key: "cash_flow", label: "Cash flow this month", tone: "blue", icon: "≈" },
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
          {page.metrics.map((metric) => (
            <article className="metric-card" key={metric.key}>
              <div className="metric-top">
                <span>{metric.label}</span>
                <span className={`metric-icon ${metric.tone}`} aria-hidden="true">{metric.icon}</span>
              </div>
              <div className="metric-value">{formatMoney(metricValues[metric.key])}</div>
            </article>
          ))}
        </section>
      )}

      {!loading && !error && summary && (
        <LineChart
          title={reportPage.chartTitle}
          description={reportPage.chartDescription}
          points={chartPoints}
          series={chartSeries}
          emptyDescription={reportPage.emptyChartDescription}
        />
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
      <footer className="page-footer">DhanSetu <span>·</span> Your money. Your trust. Your control.</footer>
    </>
  );
}
