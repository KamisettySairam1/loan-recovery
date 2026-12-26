import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useSession } from "../../app/SessionContext";
import { getFinancialSummary } from "../../features/reports/api";
import { createTransaction } from "../../features/transactions/api";
import { formatMoney, formatMoneyInput, sanitizeMoneyInput } from "../../shared/formatters";
import { useCustomAlert } from "./CustomAlertService";
import { useModalScrollLock } from "./useModalScrollLock";

type PlannedSpend = {
  id: number;
  label: string;
  amount: string;
  enabled: boolean;
};

const QUICK_SPEND_CHIPS = [
  { label: "Dinner out", amount: "1200" },
  { label: "Shopping / Clothes", amount: "3000" },
  { label: "Weekend trip", amount: "5000" },
  { label: "Gadget / Upgrade", amount: "12000" },
  { label: "Gift / Family", amount: "2500" },
];

type LifestyleSimulatorModalProps = {
  open: boolean;
  onClose: () => void;
};

export function LifestyleSimulatorModal({
  open,
  onClose,
}: LifestyleSimulatorModalProps) {
  const { csrfToken } = useSession();
  const { showAlert } = useCustomAlert();

  const [monthlyIncome, setMonthlyIncome] = useState("25000");
  const [extraIncome, setExtraIncome] = useState("2000");
  const [extraSource, setExtraSource] = useState("bonus / side income");
  const [alreadySpent, setAlreadySpent] = useState("20000");
  const [upcomingBills, setUpcomingBills] = useState("0");
  const [plannedItems, setPlannedItems] = useState<PlannedSpend[]>([
    { id: 1, label: "New purchase", amount: "3000", enabled: true },
  ]);
  const [nextId, setNextId] = useState(2);
  const [syncing, setSyncing] = useState(false);
  const [syncedOnce, setSyncedOnce] = useState(false);
  const [savingExpense, setSavingExpense] = useState(false);

  useModalScrollLock(open, onClose);

  async function syncFromLiveSummary(silent = false) {
    setSyncing(true);
    try {
      const summary = await getFinancialSummary();
      const base = Number(summary.base_monthly_income ?? summary.monthly_take_home_income ?? 0);
      const extra = Number(summary.additional_income ?? 0);
      const spent = Number(summary.expenses ?? 0);
      if (base > 0) setMonthlyIncome(String(Math.round(base)));
      if (extra >= 0) setExtraIncome(String(Math.round(extra)));
      if (spent >= 0) setAlreadySpent(String(Math.round(spent)));
      setSyncedOnce(true);
      if (!silent) showAlert("Synced with your live Overview numbers.", "success");
    } catch {
      if (!silent) showAlert("Could not sync live numbers right now — you can type freely.", "warning");
    } finally {
      setSyncing(false);
    }
  }

  useEffect(() => {
    if (!open || syncedOnce) return;
    void syncFromLiveSummary(true);
  }, [open, syncedOnce]);

  const calc = useMemo(() => {
    const base = Math.max(0, Number(monthlyIncome) || 0);
    const extra = Math.max(0, Number(extraIncome) || 0);
    const totalIncome = base + extra;
    const spent = Math.max(0, Number(alreadySpent) || 0);
    const bills = Math.max(0, Number(upcomingBills) || 0);
    const plannedTotal = plannedItems
      .filter((item) => item.enabled)
      .reduce((sum, item) => sum + Math.max(0, Number(item.amount) || 0), 0);

    const availableBefore = totalIncome - spent - bills;
    const leftAfter = availableBefore - plannedTotal;
    const leftPct = totalIncome > 0 ? (leftAfter / totalIncome) * 100 : 0;

    const today = new Date();
    const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
    const remainingDays = Math.max(1, daysInMonth - today.getDate() + 1);
    const safeDaily = leftAfter > 0 ? leftAfter / remainingDays : 0;

    // Work-days reality check based on ~22 working days/month
    const dailyIncome = base > 0 ? base / 22 : totalIncome > 0 ? totalIncome / 22 : 0;
    const workDaysCost = dailyIncome > 0 ? plannedTotal / dailyIncome : 0;

    const targetBuffer = totalIncome * 0.2;
    const trimNeeded = leftAfter < targetBuffer ? targetBuffer - leftAfter : 0;

    let verdict: "safe" | "warning" | "danger" = "safe";
    let verdictTitle = "Safe — Go ahead comfortably";
    let verdictNote =
      "You stay well above the healthy 20% monthly buffer even after this spend.";

    if (totalIncome <= 0) {
      verdict = "warning";
      verdictTitle = "Enter your monthly income";
      verdictNote = "Type how much you earn each month to check if this spend is safe.";
    } else if (leftAfter < 0) {
      verdict = "danger";
      verdictTitle = "Risky — Over budget!";
      verdictNote = `You'd fall short by ${formatMoney(String(Math.abs(leftAfter)))}. Delaying or lowering this avoids dipping into savings or debt.`;
    } else if (leftPct < 20) {
      verdict = "warning";
      verdictTitle = "Caution — Tight buffer left";
      verdictNote = `You'll have ${leftPct.toFixed(1)}% left. Trimming about ${formatMoney(String(Math.round(trimNeeded)))} gets you back to a comfortable 20% buffer.`;
    }

    const barDenom = Math.max(totalIncome, spent + bills + plannedTotal, 1);
    const spentPct = (spent / barDenom) * 100;
    const billsPct = (bills / barDenom) * 100;
    const plannedPct = (plannedTotal / barDenom) * 100;
    const remainPct = Math.max(0, (Math.max(0, leftAfter) / barDenom) * 100);

    return {
      totalIncome,
      spent,
      bills,
      plannedTotal,
      availableBefore,
      leftAfter,
      leftPct,
      remainingDays,
      safeDaily,
      workDaysCost,
      verdict,
      verdictTitle,
      verdictNote,
      spentPct,
      billsPct,
      plannedPct,
      remainPct,
    };
  }, [monthlyIncome, extraIncome, alreadySpent, upcomingBills, plannedItems]);

  if (!open) return null;

  function addPlannedItem(label = "", amount = "") {
    setPlannedItems((prev) => [
      ...prev,
      { id: nextId, label, amount, enabled: true },
    ]);
    setNextId((id) => id + 1);
  }

  function updatePlannedItem(id: number, patch: Partial<PlannedSpend>) {
    setPlannedItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  }

  function removePlannedItem(id: number) {
    setPlannedItems((prev) => (prev.length <= 1 ? prev : prev.filter((item) => item.id !== id)));
  }

  async function saveFirstEnabledAsExpense() {
    const activeItems = plannedItems.filter(
      (item) => item.enabled && Number(item.amount) > 0,
    );
    if (activeItems.length === 0) {
      showAlert("Enter a planned spend amount greater than ₹0 first.", "warning");
      return;
    }
    setSavingExpense(true);
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      for (const item of activeItems) {
        await createTransaction(
          {
            kind: "expense",
            amount: item.amount,
            category: "lifestyle",
            description: item.label.trim() || "Planned lifestyle spend",
            frequency: "one_time",
            transaction_date: todayIso,
          },
          csrfToken,
        );
      }
      showAlert(
        activeItems.length === 1
          ? `Recorded "${activeItems[0].label || "Planned spend"}" as an expense.`
          : `Recorded ${activeItems.length} planned items as expenses.`,
        "success",
      );
      setAlreadySpent((prev) => String(Math.round((Number(prev) || 0) + calc.plannedTotal)));
      setPlannedItems([{ id: nextId, label: "", amount: "", enabled: true }]);
      setNextId((n) => n + 1);
    } catch (err) {
      showAlert(err instanceof Error ? err.message : "Could not record expense.", "error");
    } finally {
      setSavingExpense(false);
    }
  }

  return createPortal(
    <div
      className="ds-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Monthly Lifestyle Spend Check"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ds-modal ds-modal-wide ls-modal">
        <div className="ds-modal-header">
          <div>
            <h2>Monthly Lifestyle Spend Check</h2>
            <p className="approval-meta" style={{ margin: "2px 0 0" }}>
              Test any spend before you buy — every number updates live.
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              className="secondary-button ls-sync-btn"
              type="button"
              disabled={syncing}
              onClick={() => void syncFromLiveSummary(false)}
            >
              {syncing ? "Syncing…" : "↻ Sync live"}
            </button>
            <button
              className="icon-close-button"
              type="button"
              onClick={onClose}
              aria-label="Close spend check"
              title="Close"
            >
              ×
            </button>
          </div>
        </div>

        <div className="ds-modal-body ls-body">
          {/* Interactive fill-in-the-blank natural language sentence */}
          <div className="ls-story-card">
            <p className="ls-sentence">
              I earn{" "}
              <span className="ls-blank">
                <span className="ls-currency">₹</span>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="Monthly income"
                  value={formatMoneyInput(monthlyIncome)}
                  onChange={(e) => setMonthlyIncome(sanitizeMoneyInput(e.target.value))}
                  placeholder="25,000"
                />
              </span>{" "}
              every month, plus{" "}
              <span className="ls-blank is-green">
                <span className="ls-currency">₹</span>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="Extra income"
                  value={formatMoneyInput(extraIncome)}
                  onChange={(e) => setExtraIncome(sanitizeMoneyInput(e.target.value))}
                  placeholder="0"
                />
              </span>{" "}
              extra from{" "}
              <span className="ls-blank is-text">
                <input
                  type="text"
                  aria-label="Extra income source"
                  value={extraSource}
                  onChange={(e) => setExtraSource(e.target.value)}
                  placeholder="bonus / side hustle"
                />
              </span>
              .
            </p>

            <p className="ls-sentence">
              So far I&apos;ve already spent{" "}
              <span className="ls-blank is-amber">
                <span className="ls-currency">₹</span>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="Already spent this month"
                  value={formatMoneyInput(alreadySpent)}
                  onChange={(e) => setAlreadySpent(sanitizeMoneyInput(e.target.value))}
                  placeholder="0"
                />
              </span>
              , and have{" "}
              <span className="ls-blank is-amber">
                <span className="ls-currency">₹</span>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="Upcoming fixed bills or EMIs"
                  value={formatMoneyInput(upcomingBills)}
                  onChange={(e) => setUpcomingBills(sanitizeMoneyInput(e.target.value))}
                  placeholder="0"
                />
              </span>{" "}
              upcoming bills / EMIs left.
            </p>
          </div>

          {/* Planned Purchases Stacker */}
          <div className="ls-planned-section">
            <div className="ls-planned-header">
              <strong>Now I&apos;m thinking of spending on…</strong>
              <button
                type="button"
                className="access-link-button"
                onClick={() => addPlannedItem("", "")}
              >
                + Add another item
              </button>
            </div>

            <div className="ls-chips">
              {QUICK_SPEND_CHIPS.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  className="ls-chip"
                  onClick={() => {
                    if (plannedItems.length === 1 && !plannedItems[0].amount) {
                      updatePlannedItem(plannedItems[0].id, {
                        label: chip.label,
                        amount: chip.amount,
                        enabled: true,
                      });
                    } else {
                      updatePlannedItem(plannedItems[0].id, {
                        label: chip.label,
                        amount: chip.amount,
                        enabled: true,
                      });
                    }
                  }}
                >
                  {chip.label} · ₹{formatMoneyInput(chip.amount)}
                </button>
              ))}
            </div>

            <div className="ls-items-list">
              {plannedItems.map((item) => (
                <div className={`ls-item-row${item.enabled ? "" : " is-muted"}`} key={item.id}>
                  <input
                    type="checkbox"
                    checked={item.enabled}
                    aria-label={`Include ${item.label || "planned item"}`}
                    onChange={(e) => updatePlannedItem(item.id, { enabled: e.target.checked })}
                  />
                  <input
                    type="text"
                    className="ls-item-name"
                    placeholder="What are you buying? (e.g. Shoes, Dinner, Trip)"
                    value={item.label}
                    onChange={(e) => updatePlannedItem(item.id, { label: e.target.value })}
                  />
                  <div className="ls-item-amount-wrap">
                    <span>₹</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="3,000"
                      value={formatMoneyInput(item.amount)}
                      onChange={(e) =>
                        updatePlannedItem(item.id, { amount: sanitizeMoneyInput(e.target.value) })
                      }
                    />
                  </div>
                  {plannedItems.length > 1 && (
                    <button
                      type="button"
                      className="ls-item-remove"
                      onClick={() => removePlannedItem(item.id)}
                      aria-label="Remove item"
                      title="Remove"
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Instant High-Level Verdict Card */}
          <div className={`ls-verdict-card verdict-${calc.verdict}`} role="status" aria-live="polite">
            <div className="ls-verdict-top">
              <div>
                <span className={`health-badge health-${calc.verdict}`}>
                  {calc.verdict === "safe" ? "SAFE TO SPEND" : calc.verdict === "warning" ? "CAUTION" : "HOLD ON"}
                </span>
                <h3>{calc.verdictTitle}</h3>
                <p>{calc.verdictNote}</p>
              </div>
              <div className="ls-left-hero">
                <span>Left after spend</span>
                <strong>{formatMoney(String(Math.round(calc.leftAfter)))}</strong>
              </div>
            </div>

            {/* Visual Allocation Bar */}
            <div className="ls-meter-wrap">
              <div className="ls-meter-bar" aria-label="Monthly budget allocation">
                <span className="ls-seg spent" style={{ width: `${calc.spentPct}%` }} title={`Spent: ${formatMoney(String(calc.spent))}`} />
                <span className="ls-seg bills" style={{ width: `${calc.billsPct}%` }} title={`Upcoming bills: ${formatMoney(String(calc.bills))}`} />
                <span className={`ls-seg planned ${calc.verdict}`} style={{ width: `${calc.plannedPct}%` }} title={`This spend: ${formatMoney(String(calc.plannedTotal))}`} />
                <span className="ls-seg remain" style={{ width: `${calc.remainPct}%` }} title={`Buffer left: ${formatMoney(String(Math.max(0, calc.leftAfter)))}`} />
              </div>
              <div className="ls-meter-legend">
                <span><i className="dot spent" /> Spent ({formatMoney(String(calc.spent))})</span>
                {calc.bills > 0 && <span><i className="dot bills" /> Bills ({formatMoney(String(calc.bills))})</span>}
                <span><i className={`dot planned ${calc.verdict}`} /> Planned ({formatMoney(String(calc.plannedTotal))})</span>
                <span><i className="dot remain" /> Buffer ({formatMoney(String(Math.max(0, calc.leftAfter)))})</span>
              </div>
            </div>

            {/* 4 Key Decision Metrics */}
            <div className="ls-stats-grid">
              <div className="ls-stat">
                <span>Total income</span>
                <strong>{formatMoney(String(calc.totalIncome))}</strong>
              </div>
              <div className="ls-stat">
                <span>Available before</span>
                <strong>{formatMoney(String(calc.availableBefore))}</strong>
              </div>
              <div className="ls-stat">
                <span>Safe daily ({calc.remainingDays}d left)</span>
                <strong>{formatMoney(String(Math.round(calc.safeDaily)))}/day</strong>
              </div>
              <div className="ls-stat">
                <span>Worth-it check</span>
                <strong>
                  {calc.plannedTotal <= 0
                    ? "—"
                    : calc.workDaysCost < 0.2
                      ? `${(calc.workDaysCost * 8).toFixed(1)} work hrs`
                      : `${calc.workDaysCost.toFixed(1)} work days`}
                </strong>
              </div>
            </div>
          </div>
        </div>

        <div className="ds-modal-footer">
          <button
            className="secondary-button"
            type="button"
            disabled={savingExpense || calc.plannedTotal <= 0}
            onClick={() => void saveFirstEnabledAsExpense()}
          >
            {savingExpense ? "Recording…" : "Decided to buy · Log as Expense"}
          </button>
          <button className="primary-button" type="button" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
