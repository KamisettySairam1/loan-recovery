import type { FollowUpSummary } from "../types";
import { Panel } from "../../../components/ui/Panel";

type AttentionSummaryCardProps = {
  summary: FollowUpSummary;
};

export function AttentionSummaryCard({ summary }: AttentionSummaryCardProps) {
  const total = summary.overduePayments + summary.promisesDue + summary.uncontactedAccounts;

  return (
    <Panel
      className="attention-panel"
      title="Needs attention"
      description="Accounts to follow up"
      action={<a className="text-link" href="#accounts">View all</a>}
    >
      <div className="attention-total">
        <div className="attention-icon" aria-hidden="true">!</div>
        <div><strong>{total} accounts</strong><span>Require follow-up today</span></div>
      </div>
      <div className="attention-list">
        <div className="attention-row">
          <span className="attention-dot overdue" aria-hidden="true" />
          <span>Past due payments</span><strong>{summary.overduePayments}</strong>
        </div>
        <div className="attention-row">
          <span className="attention-dot promises" aria-hidden="true" />
          <span>Promises due today</span><strong>{summary.promisesDue}</strong>
        </div>
        <div className="attention-row">
          <span className="attention-dot review" aria-hidden="true" />
          <span>Uncontacted accounts</span><strong>{summary.uncontactedAccounts}</strong>
        </div>
      </div>
      <a className="follow-up-link" href="#accounts">Review follow-ups <span>→</span></a>
    </Panel>
  );
}
