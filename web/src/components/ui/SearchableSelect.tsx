import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";

export type PickerOption = {
  value: string;
  label: string;
};

type SearchableSelectProps = {
  id: string;
  value: string;
  options: PickerOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  freeSolo?: boolean;
  maxLength?: number;
  required?: boolean;
  disabled?: boolean;
  clearable?: boolean;
  error?: string;
};

type MenuCoords = {
  top: number;
  left: number;
  width: number;
  openUp: boolean;
};

/**
 * ng-select-inspired searchable, clearable dropdown for React 19.
 * Uses a viewport portal so it never clips inside modals or scrolling tables.
 */
export function SearchableSelect({
  id,
  value,
  options,
  onChange,
  placeholder = "Select or search…",
  freeSolo = false,
  maxLength,
  required = false,
  disabled = false,
  clearable = true,
  error,
}: SearchableSelectProps) {
  const triggerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [coords, setCoords] = useState<MenuCoords | null>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

  const displayText = open
    ? freeSolo
      ? value
      : query
    : selectedOption
      ? selectedOption.label
      : value;

  const filtered = useMemo(() => {
    const q = (freeSolo ? value : query).trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) || opt.value.toLowerCase().includes(q),
    );
  }, [options, query, value, freeSolo]);

  function updateCoords() {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const estimatedHeight = Math.min(248, Math.max(88, filtered.length * 36 + 16));
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < estimatedHeight && rect.top > estimatedHeight;
    setCoords({
      top: openUp ? rect.top - 4 : rect.bottom + 4,
      left: rect.left,
      width: rect.width,
      openUp,
    });
  }

  useEffect(() => {
    if (!open) return;
    updateCoords();
    const handleOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target)) return;
      if (listRef.current?.contains(target)) return;
      setOpen(false);
      setQuery("");
    };
    const handleScrollOrResize = (event: Event) => {
      if (listRef.current?.contains(event.target as Node)) return;
      updateCoords();
    };
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [open, filtered.length]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  function commitOption(nextValue: string) {
    onChange(nextValue);
    triggerRef.current?.closest("form")?.dispatchEvent(
      new CustomEvent("ds-form-dirty", { bubbles: true }),
    );
    setQuery("");
    setOpen(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      setOpen(true);
      return;
    }
    if (event.key === "Escape") {
      setOpen(false);
      setQuery("");
      return;
    }
    if (!open) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((idx) => (filtered.length === 0 ? 0 : (idx + 1) % filtered.length));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((idx) =>
        filtered.length === 0 ? 0 : (idx - 1 + filtered.length) % filtered.length,
      );
    } else if (event.key === "Enter") {
      if (filtered[activeIndex]) {
        event.preventDefault();
        commitOption(filtered[activeIndex].value);
      } else if (freeSolo) {
        setOpen(false);
      }
    }
  }

  const showClear = clearable && !disabled && Boolean(value);

  return (
    <div
      ref={triggerRef}
      className={`ds-select-wrap${open ? " is-open" : ""}${disabled ? " is-disabled" : ""}`}
    >
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        aria-controls={`${id}-listbox`}
        aria-invalid={Boolean(error)}
        autoComplete="off"
        maxLength={maxLength}
        placeholder={open && !freeSolo ? (selectedOption?.label || "Type to search…") : placeholder}
        value={displayText}
        disabled={disabled}
        required={required && !value}
        className="ds-select-input"
        onFocus={() => {
          if (disabled) return;
          setOpen(true);
          if (!freeSolo) setQuery("");
        }}
        onClick={() => {
          if (!disabled && !open) setOpen(true);
        }}
        onChange={(event) => {
          const next = event.target.value;
          if (!open) setOpen(true);
          if (freeSolo) {
            onChange(next);
          } else {
            setQuery(next);
          }
        }}
        onKeyDown={handleKeyDown}
      />

      <div className="ds-select-controls">
        {showClear && (
          <button
            type="button"
            className="ds-select-clear"
            aria-label="Clear selection"
            title="Clear"
            tabIndex={-1}
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onChange("");
              setQuery("");
              inputRef.current?.focus();
            }}
          >
            ×
          </button>
        )}
        <button
          type="button"
          className="ds-select-chevron"
          aria-label={open ? "Close options" : "Open options"}
          tabIndex={-1}
          disabled={disabled}
          onMouseDown={(e) => {
            e.preventDefault();
            if (disabled) return;
            setOpen((prev) => {
              const next = !prev;
              if (next) inputRef.current?.focus();
              else setQuery("");
              return next;
            });
          }}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>
      </div>

      {open && coords && createPortal(
        <div
          ref={listRef}
          id={`${id}-listbox`}
          role="listbox"
          className={`ds-select-menu${coords.openUp ? " open-up" : ""}`}
          style={{
            top: coords.top,
            left: coords.left,
            width: Math.max(coords.width, 180),
          }}
        >
          {filtered.length === 0 ? (
            freeSolo && value.trim() ? (
              <button
                type="button"
                className="ds-select-option is-active"
                onMouseDown={(e) => {
                  e.preventDefault();
                  commitOption(value.trim());
                }}
              >
                <span>Use &ldquo;{value.trim()}&rdquo;</span>
              </button>
            ) : (
              <div className="ds-select-empty">No matching options</div>
            )
          ) : (
            filtered.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isActive = idx === activeIndex;
              return (
                <button
                  key={`${opt.value}-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`ds-select-option${isSelected ? " is-selected" : ""}${isActive ? " is-active" : ""}`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    commitOption(opt.value);
                  }}
                >
                  <span className="ds-select-option-label">{opt.label}</span>
                  {isSelected && (
                    <svg className="ds-select-check" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  )}
                </button>
              );
            })
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}
