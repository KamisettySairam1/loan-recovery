import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
  type MouseEvent,
} from "react";

type ConfirmDialogOptions = {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
};
type ConfirmDialogContextValue = {
  confirm: (options: ConfirmDialogOptions) => Promise<boolean>;
};

const ConfirmDialogContext = createContext<ConfirmDialogContextValue | null>(null);

export function ConfirmDialogProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<ConfirmDialogOptions | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const resolverRef = useRef<((confirmed: boolean) => void) | null>(null);

  const confirm = useCallback((options: ConfirmDialogOptions) => new Promise<boolean>((resolve) => {
    resolverRef.current?.(false);
    resolverRef.current = resolve;
    setRequest(options);
  }), []);

  const settle = useCallback((confirmed: boolean) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setRequest(null);
    resolve?.(confirmed);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (request && !dialog.open) dialog.showModal();
    if (!request && dialog.open) dialog.close();
  }, [request]);

  useEffect(
    () => () => {
      resolverRef.current?.(false);
      resolverRef.current = null;
    },
    [],
  );

  function handleCancel(event: SyntheticEvent<HTMLDialogElement, Event>) {
    event.preventDefault();
    settle(false);
  }

  function handleBackdropClick(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) settle(false);
  }

  return (
    <ConfirmDialogContext.Provider value={{ confirm }}>
      {children}
      <dialog
        className="confirm-dialog"
        ref={dialogRef}
        role="alertdialog"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-message confirm-dialog-warning"
        onCancel={handleCancel}
        onClick={handleBackdropClick}
      >
        {request && (
          <div className="confirm-dialog-content">
            <div className="confirm-dialog-heading">
              <span className="confirm-dialog-icon" aria-hidden="true">!</span>
              <h2 id="confirm-dialog-title">{request.title}</h2>
            </div>
            <p id="confirm-dialog-message">{request.message}</p>
            <p className="confirm-dialog-warning" id="confirm-dialog-warning">
              This action cannot be undone.
            </p>
            <div className="confirm-dialog-actions">
              <button
                className="secondary-button"
                type="button"
                autoFocus
                onClick={() => settle(false)}
              >
                {request.cancelLabel ?? "Cancel"}
              </button>
              <button
                className="confirm-destructive-button"
                type="button"
                onClick={() => settle(true)}
              >
                {request.confirmLabel ?? "Confirm"}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </ConfirmDialogContext.Provider>
  );
}

export function useConfirmDialog(): ConfirmDialogContextValue {
  const context = useContext(ConfirmDialogContext);
  if (!context) throw new Error("useConfirmDialog must be used within ConfirmDialogProvider.");
  return context;
}
