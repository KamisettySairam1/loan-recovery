type MoneyLoaderProps = {
  label: string;
  variant?: "screen" | "inline" | "area";
};

const loaderMetadata = {
  brand: "DhanSetu",
  tagline: "Your Money. Your Trust. Your Control.",
};

function MoneyIllustration() {
  return (
    <svg
      className="money-loader-visual"
      viewBox="0 0 110 90"
      aria-hidden="true"
    >
      <ellipse className="money-loader-shadow" cx="55" cy="79" rx="35" ry="4" />
      <ellipse className="money-loader-orbit" cx="55" cy="45" rx="43" ry="30" />
      <g className="money-loader-note-back">
        <g transform="rotate(-16 38 49)">
          <rect x="12" y="34" width="52" height="30" rx="5" />
          <rect className="money-loader-note-frame" x="16" y="38" width="44" height="22" rx="3" />
          <text className="money-loader-note-symbol" x="38" y="55" textAnchor="middle">₹</text>
        </g>
      </g>
      <g className="money-loader-note-front">
        <g transform="rotate(8 47 50)">
          <rect x="20" y="36" width="53" height="31" rx="5" />
          <rect className="money-loader-note-frame" x="24" y="40" width="45" height="23" rx="3" />
          <text className="money-loader-note-symbol" x="46" y="57" textAnchor="middle">₹</text>
        </g>
      </g>
      <g className="money-loader-coin">
        <circle className="money-loader-coin-shadow" cx="72" cy="49" r="23" />
        <circle className="money-loader-coin-face" cx="72" cy="46" r="21" />
        <circle className="money-loader-coin-ring" cx="72" cy="46" r="16" />
        <text className="money-loader-coin-symbol" x="72" y="53" textAnchor="middle">₹</text>
      </g>
      <circle className="money-loader-spark money-loader-spark-one" cx="23" cy="20" r="2.5" />
      <circle className="money-loader-spark money-loader-spark-two" cx="94" cy="65" r="2" />
    </svg>
  );
}

export function MoneyLoader({ label, variant = "inline" }: MoneyLoaderProps) {
  if (variant === "screen") {
    return (
      <main className="money-loader-screen" aria-busy="true">
        <div className="money-loader-card" role="status" aria-live="polite" aria-label={label}>
          <MoneyIllustration />
          <span className="money-loader-brand">{loaderMetadata.brand}</span>
          <p className="money-loader-tagline">{loaderMetadata.tagline}</p>
          <p className="money-loader-label">{label}</p>
          <span className="money-loader-track" aria-hidden="true">
            <span />
          </span>
        </div>
      </main>
    );
  }

  if (variant === "area") {
    return (
      <div className="money-loader-area" role="status" aria-live="polite" aria-label={label}>
        <MoneyIllustration />
        <p className="money-loader-label">{label}</p>
        <span className="money-loader-track" aria-hidden="true"><span /></span>
      </div>
    );
  }

  return (
    <div className="money-loader-inline-wrap" aria-busy="true">
      <div className="money-loader-inline" role="status" aria-live="polite" aria-label={label}>
        <MoneyIllustration />
        <span className="money-loader-inline-copy">
          <span className="money-loader-label">{label}</span>
          <span className="money-loader-track" aria-hidden="true">
            <span />
          </span>
        </span>
      </div>
    </div>
  );
}
