import type { FormEvent, ReactNode } from "react";

type FormPanelProps = {
  title: string;
  description: string;
  submitLabel: string;
  submitting?: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
  children: ReactNode;
};

export function FormPanel({
  title,
  description,
  submitLabel,
  submitting = false,
  onSubmit,
  onCancel,
  children,
}: FormPanelProps) {
  return (
    <section className="panel form-panel">
      <div className="panel-heading form-panel-heading">
        <div><h2>{title}</h2><p>{description}</p></div>
      </div>
      <form className="entity-form" onSubmit={onSubmit}>
        {children}
        <div className="form-actions">
          <button className="secondary-button" type="button" onClick={onCancel}>Cancel</button>
          <button className="primary-button" type="submit" disabled={submitting}>
            {submitting ? "Saving…" : submitLabel}
          </button>
        </div>
      </form>
    </section>
  );
}
