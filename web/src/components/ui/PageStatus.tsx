import { MoneyLoader } from "./MoneyLoader";

const pageStatusMetadata = {
  loadingLabel: "Loading your financial records…",
};

type PageStatusProps = {
  loading: boolean;
  error: string | null;
  onRetry?: () => void;
};

export function PageStatus({ loading, error, onRetry }: PageStatusProps) {
  if (loading) {
    return (
      <div className="page-status-loading" aria-busy="true">
        <MoneyLoader label={pageStatusMetadata.loadingLabel} variant="area" />
      </div>
    );
  }
  if (error) {
    return (
      <div className="page-status page-error" role="alert">
        <span>{error}</span>
        {onRetry && <button className="text-link" type="button" onClick={onRetry}>Try again</button>}
      </div>
    );
  }
  return null;
}
