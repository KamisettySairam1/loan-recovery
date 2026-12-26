import type { ReactNode } from "react";
import { AppTooltip } from "./Tooltip";

export type DataColumn<Row> = {
  key: string;
  label: string;
  tooltip?: string;
  render: (row: Row) => ReactNode;
  align?: "left" | "right";
  priority?: "primary" | "secondary";
};

type DataTableProps<Row> = {
  columns: DataColumn<Row>[];
  rows: Row[];
  getRowKey: (row: Row) => string;
  emptyTitle: string;
  emptyDescription: string;
  actions?: {
    label: string;
    render: (row: Row) => ReactNode;
  };
};

export function DataTable<Row>({
  columns,
  rows,
  getRowKey,
  emptyTitle,
  emptyDescription,
  actions,
}: DataTableProps<Row>) {
  if (rows.length === 0) {
    return (
      <div className="table-empty-state">
        <strong>{emptyTitle}</strong>
        <p>{emptyDescription}</p>
      </div>
    );
  }

  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={`align-${column.align ?? "left"} priority-${column.priority ?? "primary"}`}
              >
                <AppTooltip content={column.tooltip}>
                  <span className={column.tooltip ? "table-heading-tooltip" : undefined}>
                    {column.label}
                  </span>
                </AppTooltip>
              </th>
            ))}
            {actions && (
              <th scope="col" className="sticky-actions-col align-right">
                {actions.label}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={getRowKey(row)}>
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={`align-${column.align ?? "left"} priority-${column.priority ?? "primary"}`}
                >
                  {column.render(row)}
                </td>
              ))}
              {actions && (
                <td className="row-actions-cell sticky-actions-col">
                  {actions.render(row)}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
