type PageStatusProps = {
  loading: boolean;
  error: string | null;
  onRetry?: () => void;
};

export function PageStatus({ loading, error, onRetry }: PageStatusProps) {
  if (loading) {
    return <p className="page-status" role="status">Loading financial records…</p>;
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
