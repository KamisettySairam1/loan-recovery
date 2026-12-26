import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { useModalScrollLock } from "../components/ui/useModalScrollLock";

type PendingAction =
  | { type: "route"; to: string }
  | { type: "history-back" }
  | { type: "callback"; run: () => void };

type UnsavedChangesContextValue = {
  hasUnsavedChanges: boolean;
  clearDirty: () => void;
  requestLeave: (action: () => void, targetForm?: HTMLFormElement | null) => void;
};

const UnsavedChangesContext = createContext<UnsavedChangesContextValue | null>(null);

const IGNORED_FORM_SELECTOR = [
  "[data-ignore-unsaved='true']",
  ".ai-composer",
  ".chat-composer",
  ".community-toolbar",
  ".lifecycle-filters",
].join(", ");

function isTrackableForm(form: HTMLFormElement | null): form is HTMLFormElement {
  if (!form || !form.isConnected) return false;
  if (form.matches(IGNORED_FORM_SELECTOR)) return false;
  // Ignore forms inside auth screens or outside app workspace
  if (!form.closest(".main-content") && !form.closest(".ds-modal")) return false;
  return true;
}

function formHasError(form: HTMLFormElement | null): boolean {
  if (!form || !form.isConnected) return false;
  if (form.querySelector(".form-field-error, .inline-alert, [aria-invalid='true']")) {
    return true;
  }
  const panel = form.closest(".panel, .ds-modal");
  if (panel?.querySelector(".inline-alert")) {
    return true;
  }
  return false;
}

export function UnsavedChangesProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const dirtyFormRef = useRef<HTMLFormElement | null>(null);
  const guardActiveRef = useRef(false);
  const skipNextPopRef = useRef(false);
  const pendingActionRef = useRef<PendingAction | null>(null);
  const [dirty, setDirty] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [savingFromDialog, setSavingFromDialog] = useState(false);

  const pushGuardSentinel = useCallback(() => {
    if (guardActiveRef.current) return;
    try {
      const currentState =
        typeof window.history.state === "object" && window.history.state !== null
          ? window.history.state
          : {};
      window.history.pushState({ ...currentState, __dsUnsavedGuard: true }, "", window.location.href);
      guardActiveRef.current = true;
    } catch {
      // Ignore restricted history APIs
    }
  }, []);

  const clearDirty = useCallback((popSentinel = false) => {
    dirtyFormRef.current = null;
    setDirty(false);
    setSavingFromDialog(false);
    if (popSentinel && guardActiveRef.current) {
      guardActiveRef.current = false;
      const state = window.history.state as { __dsUnsavedGuard?: boolean } | null;
      if (state?.__dsUnsavedGuard) {
        skipNextPopRef.current = true;
        window.history.back();
      }
    } else if (!popSentinel) {
      guardActiveRef.current = false;
    }
  }, []);

  const markDirty = useCallback(
    (form: HTMLFormElement) => {
      if (!isTrackableForm(form)) return;
      dirtyFormRef.current = form;
      setDirty(true);
      pushGuardSentinel();
    },
    [pushGuardSentinel],
  );

  const executePendingAction = useCallback(
    (action: PendingAction | null) => {
      if (!action) return;
      if (action.type === "route") {
        // Clear sentinel first if present, or just navigate directly
        if (guardActiveRef.current) {
          guardActiveRef.current = false;
        }
        navigate(action.to);
      } else if (action.type === "history-back") {
        guardActiveRef.current = false;
        window.history.back();
      } else {
        clearDirty(true);
        action.run();
      }
    },
    [clearDirty, navigate],
  );

  const closeKeepEditing = useCallback(() => {
    setDialogOpen(false);
    const pending = pendingActionRef.current;
    pendingActionRef.current = null;
    if (pending?.type === "history-back" && dirtyFormRef.current?.isConnected) {
      // User canceled Back navigation; restore sentinel so next Back is caught again
      guardActiveRef.current = false;
      pushGuardSentinel();
    }
  }, [pushGuardSentinel]);

  useModalScrollLock(dialogOpen, closeKeepEditing);

  const handleDiscard = useCallback(() => {
    const pending = pendingActionRef.current;
    pendingActionRef.current = null;
    setDialogOpen(false);
    dirtyFormRef.current = null;
    setDirty(false);
    setSavingFromDialog(false);
    executePendingAction(pending);
  }, [executePendingAction]);

  const handleSaveAndLeave = useCallback(() => {
    const form = dirtyFormRef.current;
    const pending = pendingActionRef.current;
    if (!form || !form.isConnected) {
      handleDiscard();
      return;
    }
    setDialogOpen(false);
    if (!form.checkValidity()) {
      form.reportValidity();
      if (pending?.type === "history-back") {
        guardActiveRef.current = false;
        pushGuardSentinel();
      }
      pendingActionRef.current = null;
      return;
    }

    setSavingFromDialog(true);
    try {
      form.requestSubmit();
    } catch {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    }

    // Wait briefly for React/API submit cycle to either unmount the form, disable-then-enable submit, or show an error
    let ticks = 0;
    const maxTicks = 18; // ~2.7s max wait
    const poll = window.setInterval(() => {
      ticks += 1;
      const submitBtn = form.querySelector<HTMLButtonElement>("button[type='submit']");
      const stillSubmitting = Boolean(submitBtn?.disabled);

      if (!form.isConnected) {
        window.clearInterval(poll);
        pendingActionRef.current = null;
        dirtyFormRef.current = null;
        setDirty(false);
        setSavingFromDialog(false);
        executePendingAction(pending);
        return;
      }

      if (ticks >= 3 && !stillSubmitting) {
        window.clearInterval(poll);
        setSavingFromDialog(false);
        if (formHasError(form)) {
          // Validation or API error happened — stay right on the form!
          if (pending?.type === "history-back") {
            guardActiveRef.current = false;
            pushGuardSentinel();
          }
          pendingActionRef.current = null;
          return;
        }
        // Saved cleanly in place (e.g. Settings / KYC)
        pendingActionRef.current = null;
        dirtyFormRef.current = null;
        setDirty(false);
        executePendingAction(pending);
        return;
      }

      if (ticks >= maxTicks) {
        window.clearInterval(poll);
        setSavingFromDialog(false);
        pendingActionRef.current = null;
      }
    }, 150);
  }, [executePendingAction, handleDiscard, pushGuardSentinel]);

  const requestLeave = useCallback(
    (action: () => void, targetForm?: HTMLFormElement | null) => {
      const activeForm = dirtyFormRef.current;
      const matchesForm =
        Boolean(activeForm && activeForm.isConnected) &&
        (!targetForm || activeForm === targetForm);
      if (!matchesForm) {
        action();
        return;
      }
      pendingActionRef.current = { type: "callback", run: action };
      setDialogOpen(true);
    },
    [],
  );

  // Clear stale dirty ref if the user arrived at a new route cleanly
  useEffect(() => {
    if (dirtyFormRef.current && !dirtyFormRef.current.isConnected) {
      dirtyFormRef.current = null;
      setDirty(false);
      guardActiveRef.current = false;
    }
  }, [location.pathname]);

  // Global listeners for real user edits, form submits/resets, link clicks, popstate & tab close
  useEffect(() => {
    const onInputOrChange = (event: Event) => {
      if (!event.isTrusted) return;
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target instanceof HTMLInputElement && target.type === "search") return;
      const form = target.closest("form");
      if (!isTrackableForm(form)) return;
      markDirty(form);
    };

    const onCustomDirty = (event: Event) => {
      const target = event.target as HTMLElement | null;
      const form = target?.closest?.("form") ?? null;
      if (!isTrackableForm(form)) return;
      markDirty(form);
    };

    const onReset = (event: Event) => {
      const form = event.target as HTMLFormElement | null;
      if (form && form === dirtyFormRef.current) {
        clearDirty(true);
      }
    };

    const onSubmit = (event: Event) => {
      const form = event.target as HTMLFormElement | null;
      if (!form || form !== dirtyFormRef.current) return;
      // If user clicked the form's own Save button (not from dialog), clear dirty after checking no errors
      if (pendingActionRef.current) return;
      window.setTimeout(() => {
        if (dirtyFormRef.current !== form) return;
        if (!form.isConnected || !formHasError(form)) {
          const submitBtn = form.querySelector<HTMLButtonElement>("button[type='submit']");
          if (!submitBtn?.disabled) {
            clearDirty(true);
          }
        }
      }, 280);
    };

    const onDocumentClick = (event: MouseEvent) => {
      const form = dirtyFormRef.current;
      if (!form || !form.isConnected) return;
      if (event.defaultPrevented) return;
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      let nextUrl: URL;
      try {
        nextUrl = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (nextUrl.origin !== window.location.origin) return;
      const currentKey = `${window.location.pathname}${window.location.search}`;
      const nextKey = `${nextUrl.pathname}${nextUrl.search}`;
      if (currentKey === nextKey) return;

      event.preventDefault();
      event.stopPropagation();
      pendingActionRef.current = { type: "route", to: `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}` };
      setDialogOpen(true);
    };

    const onPopState = () => {
      if (skipNextPopRef.current) {
        skipNextPopRef.current = false;
        return;
      }
      const form = dirtyFormRef.current;
      if (!form || !form.isConnected) {
        guardActiveRef.current = false;
        setDirty(false);
        return;
      }
      guardActiveRef.current = false;
      pendingActionRef.current = { type: "history-back" };
      setDialogOpen(true);
    };

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirtyFormRef.current || !dirtyFormRef.current.isConnected) return;
      event.preventDefault();
      event.returnValue = "";
    };

    document.addEventListener("input", onInputOrChange, true);
    document.addEventListener("change", onInputOrChange, true);
    document.addEventListener("ds-form-dirty", onCustomDirty, true);
    document.addEventListener("reset", onReset, true);
    document.addEventListener("submit", onSubmit, true);
    document.addEventListener("click", onDocumentClick, true);
    window.addEventListener("popstate", onPopState);
    window.addEventListener("beforeunload", onBeforeUnload);

    return () => {
      document.removeEventListener("input", onInputOrChange, true);
      document.removeEventListener("change", onInputOrChange, true);
      document.removeEventListener("ds-form-dirty", onCustomDirty, true);
      document.removeEventListener("reset", onReset, true);
      document.removeEventListener("submit", onSubmit, true);
      document.removeEventListener("click", onDocumentClick, true);
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [clearDirty, markDirty]);

  return (
    <UnsavedChangesContext.Provider
      value={{
        hasUnsavedChanges: dirty,
        clearDirty: () => clearDirty(true),
        requestLeave,
      }}
    >
      {children}
      {dialogOpen &&
        createPortal(
          <div
            className="ds-modal-backdrop unsaved-dialog-backdrop"
            role="presentation"
            onClick={(event) => {
              if (event.target === event.currentTarget) closeKeepEditing();
            }}
          >
            <div
              className="ds-modal unsaved-dialog-modal"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="unsaved-dialog-title"
              aria-describedby="unsaved-dialog-message"
            >
              <div className="ds-modal-header">
                <div className="unsaved-dialog-heading">
                  <span className="unsaved-dialog-icon" aria-hidden="true">!</span>
                  <h2 id="unsaved-dialog-title">Unsaved changes</h2>
                </div>
                <button
                  className="icon-close-button"
                  type="button"
                  aria-label="Keep editing"
                  onClick={closeKeepEditing}
                >
                  ×
                </button>
              </div>
              <div className="ds-modal-body unsaved-dialog-body">
                <p id="unsaved-dialog-message">
                  You have modified this form. If you go back now, your unsaved changes may be lost or reverted.
                </p>
                <p className="unsaved-dialog-hint">
                  Save your changes before leaving, discard them, or stay on this form to keep editing.
                </p>
              </div>
              <div className="ds-modal-footer unsaved-dialog-footer">
                <button
                  className="secondary-button"
                  type="button"
                  onClick={closeKeepEditing}
                  disabled={savingFromDialog}
                >
                  Keep editing
                </button>
                <button
                  className="confirm-destructive-button"
                  type="button"
                  onClick={handleDiscard}
                  disabled={savingFromDialog}
                >
                  Discard changes
                </button>
                <button
                  className="primary-button"
                  type="button"
                  onClick={handleSaveAndLeave}
                  disabled={savingFromDialog}
                  autoFocus
                >
                  {savingFromDialog ? "Saving…" : "Save changes"}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </UnsavedChangesContext.Provider>
  );
}

export function useUnsavedChanges() {
  return useContext(UnsavedChangesContext);
}
