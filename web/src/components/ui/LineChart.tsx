import { AppTooltip } from "./Tooltip";

export type ChartPoint = {
  label: string;
  values: Record<string, number>;
};

export type ChartSeries = {
  key: string;
  label: string;
  color: string;
  tooltip: string;
};

type LineChartProps = {
  title: string;
  description: string;
  points: ChartPoint[];
  series: ChartSeries[];
  emptyDescription: string;
};

const chartWidth = 720;
const chartHeight = 220;
const chartPadding = { top: 16, right: 12, bottom: 32, left: 12 };

export function LineChart({
  title,
  description,
  points,
  series,
  emptyDescription,
}: LineChartProps) {
  const values = points.flatMap((point) => series.map((item) => point.values[item.key] ?? 0));
  const maxValue = Math.max(...values, 1);
  const innerWidth = chartWidth - chartPadding.left - chartPadding.right;
  const innerHeight = chartHeight - chartPadding.top - chartPadding.bottom;

  return (
    <section className="chart-card" aria-label={title}>
      <div className="chart-heading">
        <div><h2>{title}</h2><p>{description}</p></div>
        <div className="chart-legend">
          {series.map((item) => (
            <AppTooltip key={item.key} content={item.tooltip}>
              <span className="chart-legend-item">
                <span className="chart-legend-swatch" style={{ backgroundColor: item.color }} aria-hidden="true" />
                {item.label}
              </span>
            </AppTooltip>
          ))}
        </div>
      </div>
      {points.length < 2 ? (
        <div className="chart-empty-state">{emptyDescription}</div>
      ) : (
        <div className="chart-plot">
          <svg
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
            role="img"
            aria-label={`${title}. ${description}`}
            preserveAspectRatio="none"
          >
            {[0, 0.5, 1].map((fraction) => {
              const y = chartPadding.top + innerHeight * fraction;
              return <line key={fraction} x1={chartPadding.left} x2={chartWidth - chartPadding.right} y1={y} y2={y} className="chart-grid-line" />;
            })}
            {series.map((item) => {
              const path = points.map((point, index) => {
                const x = chartPadding.left + (index / (points.length - 1)) * innerWidth;
                const y = chartPadding.top + innerHeight -
                  ((point.values[item.key] ?? 0) / maxValue) * innerHeight;
                return `${index === 0 ? "M" : "L"} ${x} ${y}`;
              }).join(" ");
              return <path key={item.key} d={path} fill="none" stroke={item.color} strokeWidth="3" vectorEffect="non-scaling-stroke" />;
            })}
            {points.map((point, index) => (
              <text
                key={point.label}
                x={chartPadding.left + (index / (points.length - 1)) * innerWidth}
                y={chartHeight - 8}
                textAnchor="middle"
                className="chart-axis-label"
              >
                {point.label}
              </text>
            ))}
          </svg>
        </div>
      )}
    </section>
  );
}
