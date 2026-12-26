import { formatMoney } from "../../shared/formatters";

export type BarChartItem = {
  label: string;
  value: string;
};

type BarChartProps = {
  title: string;
  description: string;
  items: BarChartItem[];
  emptyDescription: string;
};

export function BarChart({
  title,
  description,
  items,
  emptyDescription,
}: BarChartProps) {
  const maximum = Math.max(...items.map((item) => Number(item.value)), 0);

  return (
    <section className="panel bar-chart-card" aria-label={title}>
      <div className="panel-heading bar-chart-heading">
        <div><h2>{title}</h2><p>{description}</p></div>
      </div>
      {items.length === 0 ? (
        <p className="bar-chart-empty">{emptyDescription}</p>
      ) : (
        <ul className="bar-chart-list">
          {items.map((item) => {
            const value = Number(item.value);
            const percentage = maximum > 0 ? (value / maximum) * 100 : 0;
            return (
              <li className="bar-chart-item" key={item.label}>
                <div className="bar-chart-label">
                  <span>{item.label}</span>
                  <strong>{formatMoney(item.value)}</strong>
                </div>
                <div
                  className="bar-chart-track"
                  role="progressbar"
                  aria-label={`${item.label} spending`}
                  aria-valuemin={0}
                  aria-valuemax={maximum}
                  aria-valuenow={value}
                >
                  <span className="bar-chart-fill" style={{ width: `${percentage}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
