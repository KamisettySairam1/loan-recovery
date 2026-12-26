export type ExportColumn<T> = {
  header: string;
  value: (row: T) => string | number | null | undefined;
};

function escapeCsvCell(raw: string | number | null | undefined): string {
  const text = String(raw ?? "");
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function escapeHtml(raw: string | number | null | undefined): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function downloadCsv<T>(
  filename: string,
  columns: ExportColumn<T>[],
  rows: T[],
): void {
  const headerLine = columns.map((c) => escapeCsvCell(c.header)).join(",");
  const dataLines = rows.map((row) =>
    columns.map((c) => escapeCsvCell(c.value(row))).join(","),
  );
  // Prepend UTF-8 BOM so Excel renders ₹ and accented characters cleanly
  const csvContent = `\uFEFF${[headerLine, ...dataLines].join("\r\n")}`;
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Opens a clean, print-ready DhanSetu report styled for instant "Save as PDF".
 * Supports Unicode symbols (₹, €, £) crisply with zero heavy third-party PDF bundle.
 */
export function downloadPdf<T>(
  title: string,
  columns: ExportColumn<T>[],
  rows: T[],
  subtitle?: string,
): void {
  const win = window.open("", "_blank", "width=960,height=720");
  if (!win) {
    window.print();
    return;
  }
  const timestamp = new Date().toLocaleString();
  const thHtml = columns.map((c) => `<th>${escapeHtml(c.header)}</th>`).join("");
  const trHtml =
    rows.length === 0
      ? `<tr><td colspan="${columns.length}" style="text-align:center;color:#64748b;padding:20px;">No records to export.</td></tr>`
      : rows
          .map(
            (row, idx) =>
              `<tr class="${idx % 2 === 1 ? "alt" : ""}">${columns
                .map((c) => `<td>${escapeHtml(c.value(row))}</td>`)
                .join("")}</tr>`,
          )
          .join("");

  win.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)} — DhanSetu</title>
  <style>
    body { font-family: "Segoe UI", Arial, sans-serif; color: #1e293b; margin: 28px; }
    .hdr { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f203d; padding-bottom: 12px; margin-bottom: 16px; }
    .brand { font-size: 11px; font-weight: 800; letter-spacing: 1px; color: #2563eb; text-transform: uppercase; }
    h1 { margin: 4px 0 2px; font-size: 20px; color: #0f203d; }
    .sub { margin: 0; font-size: 11.5px; color: #64748b; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th { background: #0f203d; color: #ffffff; text-align: left; padding: 8px 9px; font-weight: 700; }
    td { padding: 7px 9px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
    tr.alt td { background: #f8fafc; }
    .ftr { margin-top: 18px; font-size: 10px; color: #64748b; display: flex; justify-content: space-between; }
    @media print { body { margin: 12mm; } }
  </style>
</head>
<body>
  <div class="hdr">
    <div>
      <div class="brand">DhanSetu · Financial Statement</div>
      <h1>${escapeHtml(title)}</h1>
      ${subtitle ? `<p class="sub">${escapeHtml(subtitle)}</p>` : ""}
    </div>
    <div style="text-align:right;font-size:10.5px;color:#64748b;">
      Generated<br/><strong>${escapeHtml(timestamp)}</strong><br/>${rows.length} record(s)
    </div>
  </div>
  <table>
    <thead><tr>${thHtml}</tr></thead>
    <tbody>${trHtml}</tbody>
  </table>
  <div class="ftr">
    <span>DhanSetu · Your money. Your trust. Your control.</span>
    <span>Yukti Genesis · dhansetu.amplify.app</span>
  </div>
  <script>
    window.onload = function() {
      setTimeout(function() { window.print(); }, 180);
    };
  </script>
</body>
</html>`);
  win.document.close();
}
