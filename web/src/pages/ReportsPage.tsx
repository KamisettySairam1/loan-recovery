import { useEffect, useState } from "react";
import { useFeatureConfig } from "../app/FeatureConfigContext";
import { LineChart, type ChartPoint, type ChartSeries } from "../components/ui/LineChart";
import { ExportButtons } from "../components/ui/ExportButtons";
import { PageStatus } from "../components/ui/PageStatus";
import { reportPage } from "../features/reports/metadata";
import { getFinancialSummary } from "../features/reports/api";
import type { FinancialSummary } from "../features/reports/types";
import { formatMoney } from "../shared/formatters";

export function ReportsPage() {
  const { getMeta } = useFeatureConfig();
  const meta = getMeta("reports");
  const [summary, setSummary] = useState<FinancialSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load(signal?: AbortSignal) {
    setLoading(true);
    setError(null);
    try {
      setSummary(await getFinancialSummary(signal));
    } catch (requestError) {
      if (!signal?.aborted) setError(requestError instanceof Error ? requestError.message : "Reports could not be loaded.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, []);

  const points: ChartPoint[] = (summary?.monthly_cash_flow ?? []).map((month) => ({
    label: month.month,
    values: { income: Number(month.income), expenses: Number(month.expenses) },
  }));
  const series: ChartSeries[] = reportPage.series.map((item) => ({ ...item }));

  return (
    <>
      <section className="page-heading">
        <div>
          <p className="eyebrow">{String(meta.eyebrow || reportPage.eyebrow)}</p>
          <h1>{String(meta.title || reportPage.title)}</h1>
          <p className="welcome-copy">{String(meta.subtitle || meta.description || reportPage.description)}</p>
        </div>
        {summary && !loading && !error && (
          <ExportButtons
            filename="dhansetu-reports-cashflow"
            title="Monthly Cash Flow Report"
            subtitle={`Net Position: ${formatMoney(summary.net_position)} · Savings Rate: ${summary.savings_rate}%`}
            columns={[
              { header: "Month", value: (m) => m.month },
              { header: "Income", value: (m) => formatMoney(m.income) },
              { header: "Expenses", value: (m) => formatMoney(m.expenses) },
              {
                header: "Net Cash Flow",
                value: (m) => formatMoney(String((Number(m.income) - Number(m.expenses)).toFixed(2))),
              },
            ]}
            rows={summary.monthly_cash_flow}
          />
        )}
      </section>

      <PageStatus loading={loading} error={error} onRetry={() => void load()} />
      {summary && !loading && !error && (
        <>
          <section className="report-metrics" aria-label={reportPage.summaryTitle}>
            {reportPage.metrics.map((metric) => (
              <article className="metric-card" key={metric.key}>
                <div className="metric-top">
                  <span>{metric.label}</span>
                  <span className={`metric-icon ${metric.tone}`} aria-hidden="true">{metric.icon}</span>
                </div>
                <div className="metric-value">{formatMoney(summary[metric.key])}</div>
                <p className="metric-description">{metric.description}</p>
              </article>
            ))}
          </section>
          <LineChart
            title={reportPage.chartTitle}
            description={reportPage.chartDescription}
            points={points}
            series={series}
            emptyDescription={reportPage.emptyChartDescription}
          />
        </>
      )}
    </>
  );
}
