import { AttentionSummaryCard } from "../features/dashboard/components/AttentionSummaryCard";
import { CollectionProgressCard } from "../features/dashboard/components/CollectionProgressCard";
import { MetricCard } from "../features/dashboard/components/MetricCard";
import { RecentAccountsTable } from "../features/dashboard/components/RecentAccountsTable";
import {
  collectionProgress,
  followUpSummary,
  portfolioMetrics,
  sampleLoanAccounts,
} from "../features/dashboard/data/demo-data";

export function DashboardPage() {
  const today = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date());

  return (
    <>
      <section className="welcome-row">
        <div>
          <p className="eyebrow">{today.toUpperCase()}</p>
          <h1>Good morning, Alex <span className="wave" aria-hidden="true">✦</span></h1>
          <p className="welcome-copy">Here&apos;s what&apos;s happening with your loan portfolio today.</p>
        </div>
        <button className="primary-button" type="button" onClick={() => window.alert("Add account flow coming soon.")}>
          <span aria-hidden="true">+</span> Add loan account
        </button>
      </section>

      <section className="metrics-grid" aria-label="Portfolio summary">
        {portfolioMetrics.map((metric) => <MetricCard key={metric.label} metric={metric} />)}
      </section>

      <section className="content-grid" aria-label="Collection overview">
        <CollectionProgressCard progress={collectionProgress} />
        <AttentionSummaryCard summary={followUpSummary} />
      </section>

      <RecentAccountsTable accounts={sampleLoanAccounts} />
      <footer className="page-footer">Loan Agency <span>·</span> Portfolio overview</footer>
    </>
  );
}
