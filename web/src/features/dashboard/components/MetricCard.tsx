import type { PortfolioMetric } from "../types";

type MetricCardProps = {
  metric: PortfolioMetric;
};

export function MetricCard({ metric }: MetricCardProps) {
  return (
    <article className="metric-card">
      <div className="metric-top">
        <span>{metric.label}</span>
        <span className={`metric-icon ${metric.tone}`} aria-hidden="true">{metric.icon}</span>
      </div>
      <div className="metric-value">{metric.value}</div>
      <div className="metric-change">
        <span aria-hidden="true">↗</span> {metric.change}
        <span className="change-context">vs last month</span>
      </div>
    </article>
  );
}
