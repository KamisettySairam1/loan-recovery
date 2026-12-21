import type { InputHTMLAttributes, ReactNode } from "react";
import { AppTooltip } from "./Tooltip";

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
  return (
    <label className="form-field" htmlFor={id}>
      <span className="form-field-label">
        <AppTooltip content={tooltip}>
          <span className={tooltip ? "field-label-tooltip" : undefined}>{label}</span>
        </AppTooltip>
        {inputProps.required && <span aria-hidden="true" className="required-mark"> *</span>}
      </span>
      {children ?? <input {...inputProps} id={id} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} />}
      {error && <span className="form-field-error" id={`${id}-error`}>{error}</span>}
    </label>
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
  required?: boolean;
};

export function SelectField({
  id,
  label,
  value,
  options,
  onChange,
  tooltip,
  required,
}: SelectFieldProps) {
  return (
    <FormField id={id} label={label} tooltip={tooltip} required={required}>
      <select id={id} value={value} required={required} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option value={option.value} key={option.value}>{option.label}</option>
        ))}
      </select>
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
};

/** Generic text input backed by datalist suggestions so users are never restricted to presets. */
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
}: ComboFieldProps) {
  const listId = `${id}-suggestions`;
  return (
    <FormField id={id} label={label} tooltip={tooltip} required={required}>
      <input
        id={id}
        type="text"
        list={listId}
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        required={required}
        onChange={(event) => onChange(event.target.value)}
      />
      <datalist id={listId}>
        {suggestions.map((option) => (
          <option value={option.value} key={option.value}>{option.label}</option>
        ))}
      </datalist>
    </FormField>
  );
}
