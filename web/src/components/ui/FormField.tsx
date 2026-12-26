import { useState, type ChangeEvent, type InputHTMLAttributes, type ReactNode } from "react";
import { formatMoneyInput, sanitizeMoneyInput } from "../../shared/formatters";
import { CalendarPickerField } from "./CalendarPickerField";
import { SearchableSelect } from "./SearchableSelect";
import { AppTooltip } from "./Tooltip";

function EyeIcon({ visible }: { visible: boolean }) {
  if (visible) {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a21.77 21.77 0 0 1 5.06-5.94" />
        <path d="M9.9 4.24A10.46 10.46 0 0 1 12 4c7 0 11 8 11 8a21.84 21.84 0 0 1-2.16 3.19" />
        <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
        <line x1="1" y1="1" x2="23" y2="23" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

type FormFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id"> & {
  id: string;
  label: string;
  tooltip?: string;
  error?: string;
  children?: ReactNode;
};

export function FormField({
  id,
  label,
  tooltip,
  error,
  children,
  ...inputProps
}: FormFieldProps) {
  const isPasswordField = inputProps.type === "password" && !children;
  const isDateField =
    !children && (inputProps.type === "date" || inputProps.type === "datetime-local");
  const [passwordVisible, setPasswordVisible] = useState(false);

  return (
    <div className="form-field">
      <label className="form-field-label" htmlFor={id}>
        <AppTooltip content={tooltip}>
          <span className={tooltip ? "field-label-tooltip" : undefined}>{label}</span>
        </AppTooltip>
        {inputProps.required && <span aria-hidden="true" className="required-mark"> *</span>}
      </label>
      {children ?? (
        isPasswordField ? (
          <div className="password-field-wrap">
            <input
              {...inputProps}
              type={passwordVisible ? "text" : "password"}
              id={id}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? `${id}-error` : undefined}
            />
            <button
              className="password-eye-toggle"
              type="button"
              onClick={() => setPasswordVisible((current) => !current)}
              aria-label={passwordVisible ? "Hide password" : "Show password"}
              aria-pressed={passwordVisible}
              title={passwordVisible ? "Hide password" : "Show password"}
            >
              <EyeIcon visible={passwordVisible} />
            </button>
          </div>
        ) : isDateField ? (
          <CalendarPickerField
            id={id}
            value={String(inputProps.value ?? "")}
            includeTime={inputProps.type === "datetime-local"}
            required={inputProps.required}
            disabled={inputProps.disabled}
            placeholder={inputProps.placeholder}
            error={error}
            onChangeValue={(nextValue) => {
              if (inputProps.onChange) {
                const synthetic = {
                  target: { value: nextValue, id, name: inputProps.name ?? id },
                  currentTarget: { value: nextValue, id, name: inputProps.name ?? id },
                } as ChangeEvent<HTMLInputElement>;
                inputProps.onChange(synthetic);
              }
            }}
          />
        ) : (
          <input {...inputProps} id={id} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} />
        )
      )}
      {error && <span className="form-field-error" id={`${id}-error`}>{error}</span>}
    </div>
  );
}

export type SelectOption = {
  value: string;
  label: string;
};

type SelectFieldProps = {
  id: string;
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  tooltip?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  clearable?: boolean;
};

/** Searchable, clearable dropdown (ng-select-style UX built natively for React 19). */
export function SelectField({
  id,
  label,
  value,
  options,
  onChange,
  tooltip,
  placeholder,
  required,
  disabled,
  clearable = true,
}: SelectFieldProps) {
  return (
    <FormField id={id} label={label} tooltip={tooltip} required={required}>
      <SearchableSelect
        id={id}
        value={value}
        options={options}
        onChange={onChange}
        placeholder={placeholder ?? "Select or search…"}
        required={required}
        disabled={disabled}
        clearable={clearable && !required}
      />
    </FormField>
  );
}

type ComboFieldProps = {
  id: string;
  label: string;
  value: string;
  suggestions: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  tooltip?: string;
  maxLength?: number;
  required?: boolean;
  disabled?: boolean;
};

/** Searchable free-text input with clear button & portal suggestions (never restricts custom values). */
export function ComboField({
  id,
  label,
  value,
  suggestions,
  onChange,
  placeholder,
  tooltip,
  maxLength,
  required,
  disabled,
}: ComboFieldProps) {
  return (
    <FormField id={id} label={label} tooltip={tooltip} required={required}>
      <SearchableSelect
        id={id}
        value={value}
        options={suggestions}
        onChange={onChange}
        placeholder={placeholder ?? "Type or pick…"}
        freeSolo
        maxLength={maxLength}
        required={required}
        disabled={disabled}
        clearable
      />
    </FormField>
  );
}

type MoneyFieldProps = {
  id: string;
  label: string;
  value: string;
  onValueChange: (numericValue: string) => void;
  placeholder?: string;
  tooltip?: string;
  error?: string;
  required?: boolean;
};

/** Monetary input that displays Indian commas (e.g. 10,000) while storing raw decimal text. */
export function MoneyField({
  id,
  label,
  value,
  onValueChange,
  placeholder = "0.00",
  tooltip,
  error,
  required,
}: MoneyFieldProps) {
  return (
    <FormField
      id={id}
      label={label}
      tooltip={tooltip}
      error={error}
      type="text"
      inputMode="decimal"
      placeholder={placeholder}
      value={formatMoneyInput(value)}
      required={required}
      onChange={(event) => onValueChange(sanitizeMoneyInput(event.target.value))}
    />
  );
}
