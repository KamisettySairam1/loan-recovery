export type LifecycleRecord = {
  record_id: string;
  version_number: number;
  is_latest_version: boolean;
  is_active: boolean;
  is_current: boolean;
  is_deleted: boolean;
};

export type LifecyclePatch = Pick<LifecycleRecord, "is_active">;

export type LifecycleFilters = {
  active: "all" | "active" | "inactive";
  current: "all" | "current" | "historical";
};

export type IdentifiedLifecycleRecord = LifecycleRecord & {
  id: number | string;
};

export function replaceVersion<RecordType extends IdentifiedLifecycleRecord>(
  records: RecordType[],
  previous: RecordType,
  next: RecordType,
): RecordType[] {
  if (previous.id === next.id) {
    return records.map((record) => (record.id === previous.id ? next : record));
  }
  return [
    next,
    ...records.map((record) =>
      record.id === previous.id ? { ...record, is_current: false } : record,
    ),
  ];
}

export function filterLifecycleRecords<RecordType extends LifecycleRecord>(
  records: RecordType[],
  filters: LifecycleFilters,
): RecordType[] {
  return records.filter((record) => {
    const activeMatches =
      filters.active === "all" ||
      record.is_active === (filters.active === "active");
    const currentMatches =
      filters.current === "all" ||
      record.is_current === (filters.current === "current");
    return !record.is_deleted && activeMatches && currentMatches;
  });
}
