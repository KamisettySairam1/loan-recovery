import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

type CalendarPickerFieldProps = {
  id: string;
  value: string;
  includeTime?: boolean;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  error?: string;
  onChangeValue: (nextValue: string) => void;
};

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function parseIsoParts(raw: string): {
  year: number;
  month: number;
  day: number;
  hour24: number;
  minute: number;
} | null {
  if (!raw) return null;
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
  if (!match) return null;
  return {
    year: Number(match[1]),
    month: Number(match[2]) - 1,
    day: Number(match[3]),
    hour24: match[4] ? Number(match[4]) : 9,
    minute: match[5] ? Number(match[5]) : 0,
  };
}

function formatIso(year: number, month: number, day: number, includeTime: boolean, hour24: number, minute: number): string {
  const datePart = `${year}-${pad(month + 1)}-${pad(day)}`;
  return includeTime ? `${datePart}T${pad(hour24)}:${pad(minute)}` : datePart;
}

function formatDisplay(raw: string, includeTime: boolean): string {
  const parsed = parseIsoParts(raw);
  if (!parsed) return "";
  const dateObj = new Date(parsed.year, parsed.month, parsed.day);
  const dateText = dateObj.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  if (!includeTime) return dateText;
  const ampm = parsed.hour24 >= 12 ? "PM" : "AM";
  const h12 = parsed.hour24 % 12 || 12;
  return `${dateText} · ${pad(h12)}:${pad(parsed.minute)} ${ampm}`;
}

/**
 * Owl-datetime-picker-inspired modern Calendar (+ Time) popover for React 19.
 * Emits standard ISO strings (YYYY-MM-DD / YYYY-MM-DDTHH:mm) so backend contracts stay identical.
 */
export function CalendarPickerField({
  id,
  value,
  includeTime = false,
  required = false,
  disabled = false,
  placeholder,
  error,
  onChangeValue,
}: CalendarPickerFieldProps) {
  const triggerRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const now = useMemo(() => new Date(), []);
  const parsed = parseIsoParts(value);

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(parsed?.year ?? now.getFullYear());
  const [viewMonth, setViewMonth] = useState(parsed?.month ?? now.getMonth());
  const [coords, setCoords] = useState<{ top: number; left: number; openUp: boolean } | null>(null);

  useEffect(() => {
    if (!open) return;
    const p = parseIsoParts(value);
    if (p) {
      setViewYear(p.year);
      setViewMonth(p.month);
    }
    const updatePos = () => {
      const el = triggerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const popH = includeTime ? 378 : 316;
      const popW = 292;
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUp = spaceBelow < popH && rect.top > popH;
      const left = Math.min(Math.max(8, rect.left), window.innerWidth - popW - 8);
      setCoords({
        top: openUp ? rect.top - 6 : rect.bottom + 6,
        left,
        openUp,
      });
    };
    updatePos();
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || popRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onScroll = (e: Event) => {
      if (popRef.current?.contains(e.target as Node)) return;
      updatePos();
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onEsc);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onEsc);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [open, includeTime]);

  const yearOptions = useMemo(() => {
    const start = Math.min(1960, now.getFullYear() - 60);
    const end = now.getFullYear() + 55;
    const list: number[] = [];
    for (let y = start; y <= end; y++) list.push(y);
    return list;
  }, [now]);

  const daysGrid = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const mondayOffset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevDays = new Date(viewYear, viewMonth, 0).getDate();
    const cells: Array<{ year: number; month: number; day: number; outside: boolean }> = [];
    for (let i = mondayOffset - 1; i >= 0; i--) {
      const pm = viewMonth === 0 ? 11 : viewMonth - 1;
      const py = viewMonth === 0 ? viewYear - 1 : viewYear;
      cells.push({ year: py, month: pm, day: prevDays - i, outside: true });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ year: viewYear, month: viewMonth, day: d, outside: false });
    }
    while (cells.length % 7 !== 0 || cells.length < 42) {
      const nm = viewMonth === 11 ? 0 : viewMonth + 1;
      const ny = viewMonth === 11 ? viewYear + 1 : viewYear;
      const nextDay = cells.length - (mondayOffset + daysInMonth) + 1;
      cells.push({ year: ny, month: nm, day: nextDay, outside: true });
    }
    return cells;
  }, [viewYear, viewMonth]);

  function stepMonth(delta: number) {
    let m = viewMonth + delta;
    let y = viewYear;
    if (m < 0) {
      m = 11;
      y -= 1;
    } else if (m > 11) {
      m = 0;
      y += 1;
    }
    setViewMonth(m);
    setViewYear(y);
  }

  function notifyFormDirty() {
    triggerRef.current?.closest("form")?.dispatchEvent(
      new CustomEvent("ds-form-dirty", { bubbles: true }),
    );
  }

  function pickDay(cell: { year: number; month: number; day: number }) {
    const h = parsed?.hour24 ?? now.getHours();
    const min = parsed?.minute ?? now.getMinutes();
    onChangeValue(formatIso(cell.year, cell.month, cell.day, includeTime, h, min));
    notifyFormDirty();
    setViewYear(cell.year);
    setViewMonth(cell.month);
    if (!includeTime) setOpen(false);
  }

  function pickToday() {
    const d = new Date();
    onChangeValue(formatIso(d.getFullYear(), d.getMonth(), d.getDate(), includeTime, d.getHours(), d.getMinutes()));
    notifyFormDirty();
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    if (!includeTime) setOpen(false);
  }

  const currentHour24 = parsed?.hour24 ?? now.getHours();
  const currentMinute = parsed?.minute ?? 0;
  const currentAmPm = currentHour24 >= 12 ? "PM" : "AM";
  const currentHour12 = currentHour24 % 12 || 12;

  function updateTime(h12: number, min: number, ampm: "AM" | "PM") {
    const base = parsed ?? {
      year: now.getFullYear(),
      month: now.getMonth(),
      day: now.getDate(),
    };
    const h24 = (h12 % 12) + (ampm === "PM" ? 12 : 0);
    onChangeValue(formatIso(base.year, base.month, base.day, true, h24, min));
    notifyFormDirty();
  }

  return (
    <div ref={triggerRef} className={`ds-date-wrap${open ? " is-open" : ""}`}>
      <input
        id={id}
        type="text"
        readOnly
        disabled={disabled}
        required={required && !value}
        aria-invalid={Boolean(error)}
        aria-haspopup="dialog"
        aria-expanded={open}
        placeholder={placeholder ?? (includeTime ? "Select date & time…" : "Select date…")}
        value={formatDisplay(value, includeTime)}
        className="ds-date-input"
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
            e.preventDefault();
            if (!disabled) setOpen(true);
          }
        }}
      />
      <div className="ds-select-controls">
        {!required && !disabled && value && (
          <button
            type="button"
            className="ds-select-clear"
            aria-label="Clear date"
            title="Clear"
            tabIndex={-1}
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onChangeValue("");
            }}
          >
            ×
          </button>
        )}
        <button
          type="button"
          className="ds-date-icon-btn"
          aria-label="Open calendar"
          tabIndex={-1}
          disabled={disabled}
          onMouseDown={(e) => {
            e.preventDefault();
            if (!disabled) setOpen((prev) => !prev);
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="18" rx="2" />
            <line x1="16" y1="2" x2="16" y2="6" />
            <line x1="8" y1="2" x2="8" y2="6" />
            <line x1="3" y1="10" x2="21" y2="10" />
          </svg>
        </button>
      </div>

      {open && coords && createPortal(
        <div
          ref={popRef}
          role="dialog"
          aria-label="Calendar picker"
          className={`ds-cal-popover${coords.openUp ? " open-up" : ""}`}
          style={{ top: coords.top, left: coords.left }}
        >
          <div className="ds-cal-header">
            <button type="button" className="ds-cal-nav" onClick={() => stepMonth(-1)} aria-label="Previous month">‹</button>
            <div className="ds-cal-selectors">
              <select
                aria-label="Month"
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
              >
                {MONTHS.map((m, idx) => (
                  <option key={m} value={idx}>{m.slice(0, 3)}</option>
                ))}
              </select>
              <select
                aria-label="Year"
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
            <button type="button" className="ds-cal-nav" onClick={() => stepMonth(1)} aria-label="Next month">›</button>
          </div>

          <div className="ds-cal-weekdays">
            {WEEKDAYS.map((wd) => <span key={wd}>{wd}</span>)}
          </div>

          <div className="ds-cal-grid">
            {daysGrid.map((cell, idx) => {
              const isSelected =
                parsed !== null &&
                cell.year === parsed.year &&
                cell.month === parsed.month &&
                cell.day === parsed.day;
              const isToday =
                cell.year === now.getFullYear() &&
                cell.month === now.getMonth() &&
                cell.day === now.getDate();
              return (
                <button
                  key={`${cell.year}-${cell.month}-${cell.day}-${idx}`}
                  type="button"
                  className={`ds-cal-day${cell.outside ? " is-outside" : ""}${isToday ? " is-today" : ""}${isSelected ? " is-selected" : ""}`}
                  onClick={() => pickDay(cell)}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          {includeTime && (
            <div className="ds-cal-time">
              <span>Time</span>
              <div className="ds-cal-time-controls">
                <select
                  aria-label="Hour"
                  value={currentHour12}
                  onChange={(e) => updateTime(Number(e.target.value), currentMinute, currentAmPm)}
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
                    <option key={h} value={h}>{pad(h)}</option>
                  ))}
                </select>
                <span>:</span>
                <select
                  aria-label="Minute"
                  value={currentMinute}
                  onChange={(e) => updateTime(currentHour12, Number(e.target.value), currentAmPm)}
                >
                  {Array.from({ length: 60 }, (_, m) => m).map((m) => (
                    <option key={m} value={m}>{pad(m)}</option>
                  ))}
                </select>
                <select
                  aria-label="AM or PM"
                  value={currentAmPm}
                  onChange={(e) => updateTime(currentHour12, currentMinute, e.target.value as "AM" | "PM")}
                >
                  <option value="AM">AM</option>
                  <option value="PM">PM</option>
                </select>
              </div>
            </div>
          )}

          <div className="ds-cal-footer">
            <button type="button" className="ds-cal-foot-btn" onClick={pickToday}>Today</button>
            <div style={{ display: "flex", gap: 6 }}>
              {!required && (
                <button
                  type="button"
                  className="ds-cal-foot-btn muted"
                  onClick={() => {
                    onChangeValue("");
                    setOpen(false);
                  }}
                >
                  Clear
                </button>
              )}
              {includeTime && (
                <button type="button" className="ds-cal-foot-btn primary" onClick={() => setOpen(false)}>
                  Done
                </button>
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
