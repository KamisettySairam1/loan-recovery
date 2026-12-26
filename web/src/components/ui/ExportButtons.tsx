import { downloadCsv, downloadPdf, type ExportColumn } from "../../shared/exportUtils";
import { useCustomAlert } from "./CustomAlertService";
import { AppTooltip } from "./Tooltip";

type ExportButtonsProps<T> = {
  filename: string;
  title: string;
  subtitle?: string;
  columns: ExportColumn<T>[];
  rows: T[];
  disabled?: boolean;
};

export function ExportButtons<T>({
  filename,
  title,
  subtitle,
  columns,
  rows,
  disabled = false,
}: ExportButtonsProps<T>) {
  const { showAlert } = useCustomAlert();

  function handleCsv() {
    if (rows.length === 0) {
      showAlert("No records available to export yet.", "warning");
      return;
    }
    downloadCsv(filename, columns, rows);
    showAlert(`Downloaded ${filename}.csv (${rows.length} rows).`, "success");
  }

  function handlePdf() {
    if (rows.length === 0) {
      showAlert("No records available to export yet.", "warning");
      return;
    }
    downloadPdf(title, columns, rows, subtitle);
  }

  return (
    <div className="ds-export-group" role="group" aria-label={`Export ${title}`}>
      <AppTooltip content="Download as CSV (Excel)" delayMs={600}>
        <button
          className="secondary-button ds-export-btn"
          type="button"
          disabled={disabled || rows.length === 0}
          onClick={handleCsv}
        >
          ↓ CSV
        </button>
      </AppTooltip>
      <AppTooltip content="Export / Print as PDF" delayMs={600}>
        <button
          className="secondary-button ds-export-btn"
          type="button"
          disabled={disabled || rows.length === 0}
          onClick={handlePdf}
        >
          ↓ PDF
        </button>
      </AppTooltip>
    </div>
  );
}
