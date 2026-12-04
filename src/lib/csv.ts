/// Minimal RFC 4180 CSV writer for client-side exports (Epic 14).

const NUMERIC = /^-?\d+(\.\d+)?$/;
// Spreadsheet apps execute a cell starting with one of these as a
// formula ("CSV injection"); card titles and comments are user-written.
const FORMULA_TRIGGER = /^[=+\-@\t\r]/;

export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (FORMULA_TRIGGER.test(text) && !NUMERIC.test(text)) {
    text = `'${text}`;
  }
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/// Rows joined with CRLF, prefixed with a UTF-8 BOM so Excel detects the
/// encoding (otherwise non-ASCII names render as mojibake).
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return "﻿" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function downloadCsv(fileName: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
