import { Link } from "react-router-dom";

export function NotFoundPage() {
  return (
    <section className="not-found-page">
      <p className="eyebrow">PAGE NOT FOUND</p>
      <h1>This page isn’t here</h1>
      <p className="welcome-copy">The address may have changed or may be incorrect.</p>
      <Link className="primary-button not-found-link" to="/overview">Return to overview</Link>
    </section>
  );
}
