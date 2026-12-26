import { useState } from "react";
import { formatMoney } from "../../shared/formatters";
import { formatCompactInr } from "../../shared/health";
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

function niceMaxValue(rawMax: number): number {
  if (rawMax <= 0) return 10_000;
  const magnitude = 10 ** Math.floor(Math.log10(rawMax));
  const normalized = rawMax / magnitude;
  if (normalized <= 1) return magnitude;
  if (normalized <= 2) return 2 * magnitude;
  if (normalized <= 5) return 5 * magnitude;
  return 10 * magnitude;
}

const chartWidth = 680;
const chartHeight = 250;
const chartPadding = { top: 20, right: 20, bottom: 38, left: 66 };

export function LineChart({
  title,
  description,
  points,
  series,
  emptyDescription,
}: LineChartProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const allValues = points.flatMap((point) =>
    series.map((item) => Math.max(0, point.values[item.key] ?? 0)),
  );
  const rawMax = Math.max(...allValues, 0);
  const maxValue = niceMaxValue(rawMax);
  const innerWidth = chartWidth - chartPadding.left - chartPadding.right;
  const innerHeight = chartHeight - chartPadding.top - chartPadding.bottom;
  const tickFractions = [0, 0.25, 0.5, 0.75, 1];

  const getX = (index: number) =>
    points.length <= 1
      ? chartPadding.left + innerWidth / 2
      : chartPadding.left + (index / (points.length - 1)) * innerWidth;
  const getY = (value: number) =>
    chartPadding.top + innerHeight - (Math.max(0, value) / maxValue) * innerHeight;

  const hoveredPoint = hoveredIndex !== null ? points[hoveredIndex] : null;
  const hoveredIncome = hoveredPoint?.values.income;
  const hoveredExpenses = hoveredPoint?.values.expenses;
  const hoveredNet =
    hoveredIncome !== undefined && hoveredExpenses !== undefined
      ? hoveredIncome - hoveredExpenses
      : null;

  return (
    <section className="chart-card" aria-label={title}>
      <div className="chart-heading">
        <div>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
        <div className="chart-legend">
          {series.map((item) => (
            <AppTooltip key={item.key} content={item.tooltip}>
              <span className="chart-legend-item">
                <span
                  className="chart-legend-swatch"
                  style={{ backgroundColor: item.color }}
                  aria-hidden="true"
                />
                {item.label}
              </span>
            </AppTooltip>
          ))}
        </div>
      </div>

      {points.length < 2 ? (
        <div className="chart-empty-state">{emptyDescription}</div>
      ) : (
        <div className="chart-plot" onMouseLeave={() => setHoveredIndex(null)}>
          {hoveredPoint && hoveredIndex !== null && (
            <div
              className="chart-tooltip"
              style={{
                left: `${Math.min(82, Math.max(18, (getX(hoveredIndex) / chartWidth) * 100))}%`,
              }}
              role="status"
            >
              <strong>{hoveredPoint.label}</strong>
              {series.map((item) => (
                <div className="chart-tooltip-row" key={item.key}>
                  <span>
                    <span
                      className="chart-legend-swatch"
                      style={{ backgroundColor: item.color }}
                      aria-hidden="true"
                    />
                    {item.label}
                  </span>
                  <strong>{formatMoney(String(hoveredPoint.values[item.key] ?? 0))}</strong>
                </div>
              ))}
              {hoveredNet !== null && (
                <div className="chart-tooltip-row chart-tooltip-net">
                  <span>Net flow</span>
                  <strong style={{ color: hoveredNet < 0 ? "#dc2626" : hoveredNet === 0 ? "#d97706" : "#16a34a" }}>
                    {formatMoney(String(hoveredNet))}
                  </strong>
                </div>
              )}
            </div>
          )}

          <svg
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
            role="img"
            aria-label={`${title}. ${description}`}
          >
            <defs>
              {series.map((item) => (
                <linearGradient id={`ds-area-${item.key}`} x1="0" y1="0" x2="0" y2="1" key={item.key}>
                  <stop offset="0%" stopColor={item.color} stopOpacity="0.18" />
                  <stop offset="100%" stopColor={item.color} stopOpacity="0.01" />
                </linearGradient>
              ))}
            </defs>

            {tickFractions.map((fraction) => {
              const tickVal = maxValue * (1 - fraction);
              const y = chartPadding.top + innerHeight * fraction;
              return (
                <g key={fraction}>
                  <line
                    x1={chartPadding.left}
                    x2={chartWidth - chartPadding.right}
                    y1={y}
                    y2={y}
                    className={fraction === 1 ? "chart-axis-baseline" : "chart-grid-line"}
                    strokeDasharray={fraction === 1 ? undefined : "4 4"}
                  />
                  <text
                    x={chartPadding.left - 10}
                    y={y + 4}
                    textAnchor="end"
                    className="chart-axis-label chart-y-label"
                  >
                    {formatCompactInr(tickVal)}
                  </text>
                </g>
              );
            })}

            {hoveredIndex !== null && (
              <line
                x1={getX(hoveredIndex)}
                x2={getX(hoveredIndex)}
                y1={chartPadding.top}
                y2={chartPadding.top + innerHeight}
                className="chart-hover-guide"
              />
            )}

            {series.map((item) => {
              const linePath = points
                .map((point, index) => `${index === 0 ? "M" : "L"} ${getX(index)} ${getY(point.values[item.key] ?? 0)}`)
                .join(" ");
              const areaPath = `${linePath} L ${getX(points.length - 1)} ${chartPadding.top + innerHeight} L ${getX(0)} ${chartPadding.top + innerHeight} Z`;
              return (
                <g key={item.key}>
                  <path d={areaPath} fill={`url(#ds-area-${item.key})`} />
                  <path
                    d={linePath}
                    fill="none"
                    stroke={item.color}
                    strokeWidth="2.6"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                  {points.map((point, index) => (
                    <circle
                      key={`${item.key}-${point.label}`}
                      cx={getX(index)}
                      cy={getY(point.values[item.key] ?? 0)}
                      r={hoveredIndex === index ? 5 : 3.2}
                      fill="#fff"
                      stroke={item.color}
                      strokeWidth="2.2"
                    />
                  ))}
                </g>
              );
            })}

            {points.map((point, index) => (
              <g key={`x-${point.label}`}>
                <text
                  x={getX(index)}
                  y={chartHeight - 12}
                  textAnchor="middle"
                  className="chart-axis-label"
                >
                  {point.label}
                </text>
                <rect
                  x={
                    index === 0
                      ? chartPadding.left
                      : (getX(index - 1) + getX(index)) / 2
                  }
                  y={chartPadding.top}
                  width={
                    points.length === 1
                      ? innerWidth
                      : index === 0
                        ? (getX(1) - getX(0)) / 2
                        : index === points.length - 1
                          ? (getX(index) - getX(index - 1)) / 2
                          : (getX(index + 1) - getX(index - 1)) / 2
                  }
                  height={innerHeight + 28}
                  fill="transparent"
                  style={{ cursor: "crosshair" }}
                  onMouseEnter={() => setHoveredIndex(index)}
                  onFocus={() => setHoveredIndex(index)}
                />
              </g>
            ))}
          </svg>

          {rawMax === 0 && (
            <p className="chart-zero-note">
              No income or expenses recorded in this 6-month window yet. Add your monthly pay in Profile or record transactions to populate this trend.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
