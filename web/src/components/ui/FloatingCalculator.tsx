import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { formatMoney, formatMoneyInput, sanitizeMoneyInput } from "../../shared/formatters";
import { AppTooltip } from "./Tooltip";

type HistoryEntry = {
  expression: string;
  result: string;
};

/**
 * Safe recursive-descent arithmetic evaluator (no eval / new Function).
 * Supports +, -, *, /, %, decimals, parentheses, and unary minus.
 */
function evaluateExpression(raw: string): number | null {
  const sanitized = raw
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-")
    .replace(/,/g, "")
    .replace(/\s+/g, "");
  if (!sanitized || !/^[0-9+\-*/.%()]+$/.test(sanitized)) return null;

  // Replace trailing percentage like 500+10% -> 500+(500*10/100) or standalone 50% -> (50/100)
  const normalized = sanitized
    .replace(/(\d+(?:\.\d+)?)([+-])(\d+(?:\.\d+)?)%/g, "($1$2($1*$3/100))")
    .replace(/(\d+(?:\.\d+)?)%/g, "($1/100)");

  let pos = 0;

  function peek(): string {
    return normalized[pos] ?? "";
  }

  function parseNumber(): number {
    const start = pos;
    if (peek() === "-") pos++;
    while (/[0-9.]/.test(peek())) pos++;
    const token = normalized.slice(start, pos);
    const num = Number(token);
    if (!Number.isFinite(num) || token === "" || token === "-" || token === ".") {
      throw new Error("Invalid number");
    }
    return num;
  }

  function parseFactor(): number {
    if (peek() === "+") {
      pos++;
      return parseFactor();
    }
    if (peek() === "-") {
      pos++;
      return -parseFactor();
    }
    if (peek() === "(") {
      pos++;
      const val = parseAddSub();
      if (peek() !== ")") throw new Error("Missing closing paren");
      pos++;
      return val;
    }
    return parseNumber();
  }

  function parseMulDiv(): number {
    let left = parseFactor();
    while (peek() === "*" || peek() === "/") {
      const op = normalized[pos++];
      const right = parseFactor();
      if (op === "*") left *= right;
      else {
        if (right === 0) throw new Error("Divide by zero");
        left /= right;
      }
    }
    return left;
  }

  function parseAddSub(): number {
    let left = parseMulDiv();
    while (peek() === "+" || peek() === "-") {
      const op = normalized[pos++];
      const right = parseMulDiv();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  try {
    const value = parseAddSub();
    if (pos !== normalized.length || !Number.isFinite(value)) return null;
    return Math.round(value * 1e10) / 1e10;
  } catch {
    return null;
  }
}

function formatCalcNumber(num: number): string {
  const fixed = Number.isInteger(num) ? String(num) : String(Number(num.toFixed(6)));
  const [intPart, decPart] = fixed.split(".");
  const sign = intPart.startsWith("-") ? "-" : "";
  const digits = intPart.replace("-", "");
  const formattedInt =
    digits.length > 3
      ? `${digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${digits.slice(-3)}`
      : digits;
  return decPart !== undefined ? `${sign}${formattedInt}.${decPart}` : `${sign}${formattedInt}`;
}

export function FloatingCalculator() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"calc" | "emi">("calc");
  const [expr, setExpr] = useState("0");
  const [justEvaluated, setJustEvaluated] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [copied, setCopied] = useState(false);

  // In-memory-only drag position (resets cleanly to bottom-left on refresh / re-sign-in)
  const [fabPos, setFabPos] = useState<{ left: number; top: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originLeft: number;
    originTop: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const fabRef = useRef<HTMLButtonElement>(null);

  const clampFabPos = useCallback((left: number, top: number) => {
    const size = 50;
    const minLeft = 8;
    const maxLeft = Math.max(minLeft, window.innerWidth - size - 8);
    const minTop = 60; // stay below the 52px fixed header
    const maxTop = Math.max(minTop, window.innerHeight - size - 36); // stay above footer
    return {
      left: Math.min(maxLeft, Math.max(minLeft, left)),
      top: Math.min(maxTop, Math.max(minTop, top)),
    };
  }, []);

  useEffect(() => {
    if (!fabPos) return;
    const onResize = () => {
      setFabPos((curr) => (curr ? clampFabPos(curr.left, curr.top) : null));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [fabPos, clampFabPos]);

  function handleFabPointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    const rect = event.currentTarget.getBoundingClientRect();
    dragStateRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originLeft: rect.left,
      originTop: rect.top,
      moved: false,
    };
    suppressClickRef.current = false;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignore unsupported capture
    }
  }

  function handleFabPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const state = dragStateRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    if (!state.moved && Math.hypot(dx, dy) < 6) return;
    if (!state.moved) {
      state.moved = true;
      setDragging(true);
    }
    setFabPos(clampFabPos(state.originLeft + dx, state.originTop + dy));
  }

  function handleFabPointerEnd(event: ReactPointerEvent<HTMLButtonElement>) {
    const state = dragStateRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore
    }
    if (state.moved) {
      suppressClickRef.current = true;
      setDragging(false);
    }
    dragStateRef.current = null;
  }

  function handleFabClick() {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    setOpen((current) => !current);
  }

  const drawerStyle = useMemo<CSSProperties | undefined>(() => {
    if (!fabPos) return undefined;
    const drawerW = Math.min(304, window.innerWidth - 28);
    const estH = 440;
    const left = Math.min(
      Math.max(12, fabPos.left),
      Math.max(12, window.innerWidth - drawerW - 12),
    );
    const openBelow = fabPos.top < estH + 24 && window.innerHeight - (fabPos.top + 58) > fabPos.top;
    if (openBelow) {
      return {
        left,
        top: Math.min(window.innerHeight - 120, fabPos.top + 58),
        bottom: "auto",
        transformOrigin: "top left",
      };
    }
    return {
      left,
      bottom: Math.max(40, window.innerHeight - fabPos.top + 10),
      top: "auto",
      transformOrigin: "bottom left",
    };
  }, [fabPos]);

  const fabStyle = useMemo<CSSProperties | undefined>(() => {
    if (!fabPos) return undefined;
    return {
      left: fabPos.left,
      top: fabPos.top,
      bottom: "auto",
      right: "auto",
    };
  }, [fabPos]);

  // Quick EMI tab state
  const [emiPrincipal, setEmiPrincipal] = useState("1000000");
  const [emiRate, setEmiRate] = useState("8.75");
  const [emiTenure, setEmiTenure] = useState("120");
  const [emiUnit, setEmiUnit] = useState<"months" | "years">("months");

  const liveValue = useMemo(() => evaluateExpression(expr), [expr]);

  const appendToken = useCallback(
    (token: string) => {
      setCopied(false);
      const isOperator = /^[+\-×÷]$/.test(token);
      setExpr((current) => {
        if (current === "Error") return isOperator ? "0" : token === "." ? "0." : token;
        if (justEvaluated && !isOperator && token !== "%") {
          return token === "." ? "0." : token === "00" ? "0" : token;
        }
        if (current === "0" && /^[0-9]$/.test(token)) return token;
        if (current === "0" && token === "00") return "0";
        if (isOperator && /[+\-×÷]$/.test(current)) {
          return current.slice(0, -1) + token;
        }
        if (token === ".") {
          const lastSeg = current.split(/[+\-×÷]/).pop() ?? "";
          if (lastSeg.includes(".")) return current;
          if (lastSeg === "") return `${current}0.`;
        }
        return current + token;
      });
      setJustEvaluated(false);
    },
    [justEvaluated],
  );

  const handleClear = useCallback(() => {
    setExpr("0");
    setJustEvaluated(false);
    setCopied(false);
  }, []);

  const handleBackspace = useCallback(() => {
    setCopied(false);
    setJustEvaluated(false);
    setExpr((current) => {
      if (current === "Error" || current.length <= 1) return "0";
      return current.slice(0, -1);
    });
  }, []);

  const handleToggleSign = useCallback(() => {
    setExpr((current) => {
      if (current === "0" || current === "Error") return current;
      if (current.startsWith("-")) return current.slice(1);
      return `-${current}`;
    });
    setJustEvaluated(false);
  }, []);

  const handleEquals = useCallback(() => {
    const val = evaluateExpression(expr);
    if (val === null) {
      setExpr("Error");
      setJustEvaluated(true);
      return;
    }
    const formatted = formatCalcNumber(val);
    const plain = Number.isInteger(val) ? String(val) : String(Number(val.toFixed(6)));
    setHistory((prev) => [{ expression: expr, result: formatted }, ...prev].slice(0, 5));
    setExpr(plain);
    setJustEvaluated(true);
  }, [expr]);

  const handleCopy = useCallback(() => {
    const text = liveValue !== null ? formatCalcNumber(liveValue) : expr;
    void navigator.clipboard?.writeText(text.replace(/,/g, "")).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    }, () => {});
  }, [liveValue, expr]);

  useEffect(() => {
    if (!open || tab !== "calc") return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (event.key === "Escape") {
        setOpen(false);
      } else if (/^[0-9.]$/.test(event.key)) {
        event.preventDefault();
        appendToken(event.key);
      } else if (event.key === "+") {
        event.preventDefault();
        appendToken("+");
      } else if (event.key === "-") {
        event.preventDefault();
        appendToken("−");
      } else if (event.key === "*") {
        event.preventDefault();
        appendToken("×");
      } else if (event.key === "/") {
        event.preventDefault();
        appendToken("÷");
      } else if (event.key === "%") {
        event.preventDefault();
        appendToken("%");
      } else if (event.key === "Enter" || event.key === "=") {
        event.preventDefault();
        handleEquals();
      } else if (event.key === "Backspace") {
        event.preventDefault();
        handleBackspace();
      } else if (event.key.toLowerCase() === "c") {
        event.preventDefault();
        handleClear();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, tab, appendToken, handleBackspace, handleClear, handleEquals]);

  const emiResult = useMemo(() => {
    const p = Number(emiPrincipal);
    const rate = Number(emiRate);
    const rawT = Number(emiTenure);
    const months = emiUnit === "years" ? Math.round(rawT * 12) : Math.round(rawT);
    if (!Number.isFinite(p) || p <= 0 || !Number.isFinite(months) || months <= 0) return null;
    if (!Number.isFinite(rate) || rate <= 0) {
      const emi = p / months;
      return { emi, totalInterest: 0, totalPayable: p, months };
    }
    const r = rate / 12 / 100;
    const f = (1 + r) ** months;
    const emi = (p * r * f) / (f - 1);
    const totalPayable = emi * months;
    return { emi, totalInterest: Math.max(0, totalPayable - p), totalPayable, months };
  }, [emiPrincipal, emiRate, emiTenure, emiUnit]);

  const prettyExpr = expr.replace(/\d+(?:\.\d+)?/g, (m) => {
    const [i, d] = m.split(".");
    const fi = i.length > 3 ? `${i.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${i.slice(-3)}` : i;
    return d !== undefined ? `${fi}.${d}` : fi;
  });

  const keys: Array<{ label: string; kind?: "fn" | "op" | "eq"; onClick: () => void }> = [
    { label: "AC", kind: "fn", onClick: handleClear },
    { label: "⌫", kind: "fn", onClick: handleBackspace },
    { label: "%", kind: "fn", onClick: () => appendToken("%") },
    { label: "÷", kind: "op", onClick: () => appendToken("÷") },
    { label: "7", onClick: () => appendToken("7") },
    { label: "8", onClick: () => appendToken("8") },
    { label: "9", onClick: () => appendToken("9") },
    { label: "×", kind: "op", onClick: () => appendToken("×") },
    { label: "4", onClick: () => appendToken("4") },
    { label: "5", onClick: () => appendToken("5") },
    { label: "6", onClick: () => appendToken("6") },
    { label: "−", kind: "op", onClick: () => appendToken("−") },
    { label: "1", onClick: () => appendToken("1") },
    { label: "2", onClick: () => appendToken("2") },
    { label: "3", onClick: () => appendToken("3") },
    { label: "+", kind: "op", onClick: () => appendToken("+") },
    { label: "±", kind: "fn", onClick: handleToggleSign },
    { label: "0", onClick: () => appendToken("0") },
    { label: ".", onClick: () => appendToken(".") },
    { label: "=", kind: "eq", onClick: handleEquals },
  ];

  return (
    <>
      {open && (
        <aside
          className="calc-drawer"
          style={drawerStyle}
          role="dialog"
          aria-label="Financial calculator"
        >
          <div className="calc-header">
            <div className="calc-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "calc"}
                className={`calc-tab${tab === "calc" ? " active" : ""}`}
                onClick={() => setTab("calc")}
              >
                Calculator
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "emi"}
                className={`calc-tab${tab === "emi" ? " active" : ""}`}
                onClick={() => setTab("emi")}
              >
                Quick EMI
              </button>
            </div>
            <button
              className="icon-close-button on-dark"
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close calculator"
              title="Close"
            >
              ×
            </button>
          </div>

          {tab === "calc" ? (
            <>
              <div className="calc-screen">
                {history.length > 0 && (
                  <div className="calc-history">
                    {history.slice(0, 2).map((item, idx) => (
                      <button
                        key={`${item.expression}-${idx}`}
                        type="button"
                        className="calc-history-row"
                        onClick={() => {
                          setExpr(item.result.replace(/,/g, ""));
                          setJustEvaluated(true);
                        }}
                        title="Click to reuse result"
                      >
                        <span>{item.expression}</span>
                        <strong>= {item.result}</strong>
                      </button>
                    ))}
                  </div>
                )}
                <div className="calc-expr" aria-live="polite">{prettyExpr}</div>
                <div className="calc-preview-row">
                  <span className="calc-preview">
                    {expr === "Error"
                      ? "Invalid expression"
                      : liveValue !== null && !justEvaluated && /[+\-×÷%]/.test(expr)
                        ? `= ${formatCalcNumber(liveValue)}`
                        : " "}
                  </span>
                  <button
                    type="button"
                    className="calc-copy-btn"
                    onClick={handleCopy}
                    title="Copy result"
                  >
                    {copied ? "Copied ✓" : "Copy"}
                  </button>
                </div>
              </div>

              <div className="calc-keypad">
                {keys.map((key) => (
                  <button
                    key={key.label}
                    type="button"
                    className={`calc-key${key.kind ? ` kind-${key.kind}` : ""}`}
                    onClick={key.onClick}
                  >
                    {key.label}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="calc-emi-body">
              <label className="calc-emi-field">
                <span>Loan amount (₹)</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={formatMoneyInput(emiPrincipal)}
                  onChange={(e) => setEmiPrincipal(sanitizeMoneyInput(e.target.value))}
                  placeholder="10,00,000"
                />
              </label>
              <label className="calc-emi-field">
                <span>Annual interest rate (% p.a.)</span>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="100"
                  value={emiRate}
                  onChange={(e) => setEmiRate(e.target.value)}
                  placeholder="8.75"
                />
              </label>
              <div className="calc-emi-field">
                <span>Tenure</span>
                <div className="calc-emi-tenure-row">
                  <input
                    type="number"
                    min="1"
                    max={emiUnit === "years" ? 50 : 600}
                    value={emiTenure}
                    onChange={(e) => setEmiTenure(e.target.value)}
                  />
                  <div className="calc-unit-toggle">
                    <button
                      type="button"
                      className={emiUnit === "months" ? "active" : ""}
                      onClick={() => {
                        if (emiUnit === "years") {
                          setEmiTenure(String(Math.max(1, Math.round(Number(emiTenure) * 12))));
                          setEmiUnit("months");
                        }
                      }}
                    >
                      Mo
                    </button>
                    <button
                      type="button"
                      className={emiUnit === "years" ? "active" : ""}
                      onClick={() => {
                        if (emiUnit === "months") {
                          setEmiTenure(String(Math.max(1, Math.round((Number(emiTenure) / 12) * 10) / 10)));
                          setEmiUnit("years");
                        }
                      }}
                    >
                      Yr
                    </button>
                  </div>
                </div>
              </div>

              {emiResult && (
                <div className="calc-emi-results">
                  <div className="calc-emi-main">
                    <span>Monthly EMI ({emiResult.months} mo)</span>
                    <strong>{formatMoney(String(Math.round(emiResult.emi * 100) / 100))}</strong>
                  </div>
                  <div className="calc-emi-sub">
                    <span>Total interest</span>
                    <strong className="amount-danger">{formatMoney(String(Math.round(emiResult.totalInterest)))}</strong>
                  </div>
                  <div className="calc-emi-sub">
                    <span>Total payable</span>
                    <strong>{formatMoney(String(Math.round(emiResult.totalPayable)))}</strong>
                  </div>
                </div>
              )}
            </div>
          )}
        </aside>
      )}

      <AppTooltip content={open || dragging ? "" : "Calculator (drag to move)"} delayMs={600}>
        <button
          ref={fabRef}
          className={`calc-fab${open ? " is-open" : ""}${dragging ? " is-dragging" : ""}`}
          style={fabStyle}
          type="button"
          onPointerDown={handleFabPointerDown}
          onPointerMove={handleFabPointerMove}
          onPointerUp={handleFabPointerEnd}
          onPointerCancel={handleFabPointerEnd}
          onClick={handleFabClick}
          aria-expanded={open}
          aria-label="Open calculator (drag to move)"
        >
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="4" y="2" width="16" height="20" rx="3" />
            <line x1="8" y1="6" x2="16" y2="6" />
            <line x1="8" y1="11" x2="8.01" y2="11" strokeWidth="2.6" />
            <line x1="12" y1="11" x2="12.01" y2="11" strokeWidth="2.6" />
            <line x1="16" y1="11" x2="16.01" y2="11" strokeWidth="2.6" />
            <line x1="8" y1="15" x2="8.01" y2="15" strokeWidth="2.6" />
            <line x1="12" y1="15" x2="12.01" y2="15" strokeWidth="2.6" />
            <line x1="16" y1="15" x2="16" y2="18" strokeWidth="2.3" />
            <line x1="8" y1="18" x2="12" y2="18" strokeWidth="2.3" />
          </svg>
        </button>
      </AppTooltip>
    </>
  );
}
