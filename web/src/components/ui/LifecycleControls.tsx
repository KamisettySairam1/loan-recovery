import type { LifecycleFilters, LifecyclePatch, LifecycleRecord } from "../../shared/lifecycle";
import { ActionIconButton } from "./ActionIcon";

type LifecycleFilterControlsProps = {
  filters: LifecycleFilters;
  onChange: (filters: LifecycleFilters) => void;
};

export function LifecycleFilterControls({
  filters,
  onChange,
}: LifecycleFilterControlsProps) {
  return (
    <div className="lifecycle-filters">
      <label>
        <span>Availability</span>
        <select
          value={filters.active}
          onChange={(event) => {
            const value = event.target.value;
            if (value === "all" || value === "active" || value === "inactive") {
              onChange({ ...filters, active: value });
            }
          }}
        >
          <option value="all">All</option>
          <option value="active">Active</option>
          <option value="inactive">Disabled</option>
        </select>
      </label>
      <label>
        <span>Record period</span>
        <select
          value={filters.current}
          onChange={(event) => {
            const value = event.target.value;
            if (value === "all" || value === "current" || value === "historical") {
              onChange({ ...filters, current: value });
            }
          }}
        >
          <option value="all">Current and previous</option>
          <option value="current">Current</option>
          <option value="historical">Previous</option>
        </select>
      </label>
    </div>
  );
}

type LifecycleRowActionsProps<RecordType extends LifecycleRecord> = {
  record: RecordType;
  disabled: boolean;
  onToggle: (patch: LifecyclePatch) => void;
};

export function LifecycleRowActions<RecordType extends LifecycleRecord>({
  record,
  disabled,
  onToggle,
}: LifecycleRowActionsProps<RecordType>) {
  if (!record.is_latest_version || (record.is_active && !record.is_current)) {
    return (
      <span className="record-version-label">
        Previous version {record.version_number}
      </span>
    );
  }

  return (
    <ActionIconButton
      icon={record.is_active ? "pause" : "play"}
      tooltip={record.is_active ? "Disable" : "Enable"}
      ariaLabel={`${record.is_active ? "Disable" : "Enable"} record`}
      pressed={record.is_active}
      tone={record.is_active ? "default" : "success"}
      onClick={() => onToggle({ is_active: !record.is_active })}
      disabled={disabled}
    />
  );
}
