import { formatCurrency } from "../../../shared/formatters";
import type { CollectionProgress } from "../types";
import { Panel } from "../../../components/ui/Panel";

type CollectionProgressCardProps = {
  progress: CollectionProgress;
};

export function CollectionProgressCard({ progress }: CollectionProgressCardProps) {
  const percentage = progress.goal > 0
    ? Math.min(Math.max((progress.collected / progress.goal) * 100, 0), 100)
    : 0;

  return (
    <Panel
      className="collection-panel"
      title="Collection progress"
      description="Monthly recovery goal"
      action={<button className="select-button" type="button">This month <span>⌄</span></button>}
    >
      <div className="progress-summary">
        <div>
          <span className="summary-label">Collected so far</span>
          <strong>{formatCurrency(progress.collected)}</strong>
        </div>
        <span className="goal-label">{percentage.toFixed(1)}% of {formatCurrency(progress.goal)}</span>
      </div>
      <div
        className="progress-track"
        role="progressbar"
        aria-label="Monthly recovery goal"
        aria-valuenow={Math.round(percentage)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="progress-fill" style={{ width: `${percentage}%` }} />
      </div>
      <div className="progress-foot">
        <span>{formatCurrency(0)}</span>
        <span>{formatCurrency(progress.goal)} goal</span>
      </div>
      <div className="chart-placeholder" aria-label="Weekly collections trend">
        <div className="chart-y-labels"><span>$12k</span><span>$8k</span><span>$4k</span><span>$0</span></div>
        <div className="chart-area">
          <div className="chart-gridline line-one" />
          <div className="chart-gridline line-two" />
          <div className="chart-gridline line-three" />
          <svg viewBox="0 0 500 112" preserveAspectRatio="none" role="img" aria-label="Collections have trended upward this month">
            <defs>
              <linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#38a889" stopOpacity=".17" />
                <stop offset="100%" stopColor="#38a889" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d="M0 88 C30 83 42 91 72 77 S115 65 144 73 S184 55 215 61 S257 41 287 51 S330 39 358 44 S401 18 429 34 S470 20 500 11 L500 112 L0 112 Z" fill="url(#chartFill)" />
            <path d="M0 88 C30 83 42 91 72 77 S115 65 144 73 S184 55 215 61 S257 41 287 51 S330 39 358 44 S401 18 429 34 S470 20 500 11" fill="none" stroke="#38a889" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
          </svg>
          <div className="chart-x-labels"><span>Dec 1</span><span>Dec 5</span><span>Dec 10</span><span>Dec 15</span><span>Dec 19</span></div>
        </div>
      </div>
    </Panel>
  );
}
