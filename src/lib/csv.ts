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

/// RFC 4180 reader for imports (roadmap 2.8): quoted fields, doubled
/// quotes, commas and line breaks inside quotes, CRLF or LF, an optional
/// UTF-8 BOM. Fully blank lines are skipped. A leading apostrophe that
/// csvCell added to neutralise a formula is removed again, so exported
/// files round-trip.
export function parseCsv(text: string): string[][] {
  const src = text.startsWith("﻿") ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let i = 0;
  const endField = () => {
    row.push(/^'[=+\-@\t\r]/.test(field) && !NUMERIC.test(field.slice(1)) ? field.slice(1) : field);
    field = "";
  };
  const endRow = () => {
    endField();
    if (row.some((cell) => cell.trim() !== "")) rows.push(row);
    row = [];
  };
  while (i < src.length) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
      } else {
        field += ch;
      }
      i++;
      continue;
    }
    if (ch === '"' && field === "") quoted = true;
    else if (ch === ",") endField();
    else if (ch === "\n" || ch === "\r") {
      endRow();
      if (ch === "\r" && src[i + 1] === "\n") i++;
    } else field += ch;
    i++;
  }
  if (field !== "" || row.length > 0) endRow();
  return rows;
}
