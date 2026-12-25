import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

type AlertType = "success" | "warning" | "error";
type AlertItem = {
  id: number;
  message: string;
  type: AlertType;
};
type AlertContextValue = {
  showAlert: (message: string, type?: AlertType) => void;
};

const AlertContext = createContext<AlertContextValue | null>(null);

export function CustomAlertProvider({ children }: { children: ReactNode }) {
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const nextId = useRef(0);
  const timers = useRef(new Map<number, number>());

  const dismissAlert = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
    setAlerts((current) => current.filter((alert) => alert.id !== id));
  }, []);

  const showAlert = useCallback((message: string, type: AlertType = "success") => {
    const id = ++nextId.current;
    setAlerts((current) => [...current, { id, message, type }]);
    timers.current.set(
      id,
      window.setTimeout(() => {
        timers.current.delete(id);
        setAlerts((current) => current.filter((alert) => alert.id !== id));
      }, type === "error" ? 7000 : type === "warning" ? 5500 : 4500),
    );
  }, []);

  useEffect(
    () => () => {
      timers.current.forEach((timer) => window.clearTimeout(timer));
      timers.current.clear();
    },
    [],
  );

  return (
    <AlertContext.Provider value={{ showAlert }}>
      {children}
      <div className="custom-alert-stack">
        {alerts.map((alert) => (
          <div
            className={`custom-alert ${alert.type}`}
            key={alert.id}
            role={alert.type === "error" ? "alert" : "status"}
          >
            <span className="custom-alert-icon" aria-hidden="true">
              {alert.type === "error" ? "!" : alert.type === "warning" ? "⚠" : "✓"}
            </span>
            <p className="custom-alert-message">{alert.message}</p>
            <button
              className="custom-alert-dismiss"
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismissAlert(alert.id)}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </AlertContext.Provider>
  );
}

export function useCustomAlert(): AlertContextValue {
  const context = useContext(AlertContext);
  if (!context) throw new Error("useCustomAlert must be used within CustomAlertProvider.");
  return context;
}
