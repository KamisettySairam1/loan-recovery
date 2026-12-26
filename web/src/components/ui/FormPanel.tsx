import { useRef, type FormEvent, type ReactNode } from "react";
import { useUnsavedChanges } from "../../app/UnsavedChangesContext";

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
  const formRef = useRef<HTMLFormElement>(null);
  const unsaved = useUnsavedChanges();

  function handleCancelClick() {
    if (unsaved) {
      unsaved.requestLeave(onCancel, formRef.current);
    } else {
      onCancel();
    }
  }

  return (
    <section className="panel form-panel">
      <div className="panel-heading form-panel-heading">
        <div><h2>{title}</h2><p>{description}</p></div>
        <button
          className="icon-close-button"
          type="button"
          onClick={handleCancelClick}
          aria-label="Close form"
          title="Close"
        >
          ×
        </button>
      </div>
      <form className="entity-form" ref={formRef} onSubmit={onSubmit}>
        {children}
        <div className="form-actions">
          <button className="secondary-button" type="button" onClick={handleCancelClick}>Cancel</button>
          <button className="primary-button" type="submit" disabled={submitting}>
            {submitting ? "Saving…" : submitLabel}
          </button>
        </div>
      </form>
    </section>
  );
}
