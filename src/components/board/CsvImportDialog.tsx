"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, FileUp, X } from "lucide-react";
import { trpc } from "@/trpc/client";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { parseCsv } from "@/lib/csv";
import {
  IMPORT_FIELDS,
  MAX_IMPORT_ROWS,
  guessField,
  type ImportField,
  type ImportRow,
} from "@/lib/csvImport";

const FIELD_LABEL: Record<ImportField, string> = {
  title: "Title (required)",
  status: "Status",
  type: "Type",
  workstream: "Workstream",
  priority: "Priority",
  owner: "Owner",
  assignees: "Assignees / collaborators",
  labels: "Labels",
  startDate: "Start date",
  dueDate: "Due date",
  blocked: "Blocked",
  blockedReason: "Blocked reason",
  location: "Location",
  description: "Description",
};

const MAX_FILE_BYTES = 2 * 1024 * 1024;

type Report = { valid: number; errors: { row: number; message: string }[] };

/// CSV import (roadmap 2.8): pick a file → map its columns → check → import.
/// The server validates again and imports all rows or none.
export function CsvImportDialog({
  boardId,
  onClose,
  onImported,
}: {
  boardId: string;
  onClose: () => void;
  onImported: (count: number) => void;
}) {
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [data, setData] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Partial<Record<ImportField, number>>>(
    {},
  );
  const [report, setReport] = useState<Report | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const importCsv = trpc.card.importCsv.useMutation();

  async function onFile(file: File | undefined) {
    setReport(null);
    setFileError(null);
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setFileError("That file is larger than 2 MB.");
      return;
    }
    const rows = parseCsv(await file.text());
    if (rows.length < 2) {
      setFileError("The file needs a header row and at least one task.");
      return;
    }
    const [head, ...body] = rows;
    if (body.length > MAX_IMPORT_ROWS) {
      setFileError(
        `The file has ${body.length} tasks. Import up to ${MAX_IMPORT_ROWS} at a time.`,
      );
      return;
    }
    const guessed: Partial<Record<ImportField, number>> = {};
    head.forEach((h, i) => {
      const field = guessField(h);
      if (field && guessed[field] === undefined) guessed[field] = i;
    });
    setFileName(file.name);
    setHeaders(head);
    setData(body);
    setMapping(guessed);
  }

  function rows(): ImportRow[] {
    return data.map((cells) => {
      const row: ImportRow = {};
      for (const field of IMPORT_FIELDS) {
        const i = mapping[field];
        if (i !== undefined) row[field] = cells[i] ?? "";
      }
      return row;
    });
  }

  async function run(dryRun: boolean) {
    try {
      const res = await importCsv.mutateAsync({
        boardId,
        dryRun,
        rows: rows(),
      });
      if (!dryRun && res.created.length > 0) {
        onImported(res.created.length);
        return;
      }
      setReport({ valid: res.valid, errors: res.errors });
    } catch (err) {
      setReport({
        valid: 0,
        errors: [
          {
            row: 0,
            message: err instanceof Error ? err.message : "Import failed.",
          },
        ],
      });
    }
  }

  const titleMapped = mapping.title !== undefined;
  const ready =
    report && report.errors.length === 0 && report.valid === data.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/30 p-4 pt-16"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="csv-import-title"
        className="w-full max-w-2xl rounded-lg border border-line bg-surface p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2
            id="csv-import-title"
            className="text-base font-semibold text-ink"
          >
            Import tasks from CSV
          </h2>
          <button
            onClick={onClose}
            className="rounded p-1 text-ink-muted hover:bg-line/50"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mb-3 text-sm text-ink-muted">
          Up to {MAX_IMPORT_ROWS} tasks per file. Statuses, types, labels and
          people must already exist on this board; nothing is created
          automatically. Every task gets a new ID. Imports don&apos;t send
          assignment notifications.
        </p>

        <label className="mb-4 flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-line px-3 py-3 text-sm text-ink hover:border-accent/50">
          <FileUp className="h-4 w-4 text-ink-muted" />
          {fileName || "Choose a .csv file"}
          <input
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            aria-label="CSV file"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </label>
        {fileError && <p className="mb-3 text-sm text-danger">{fileError}</p>}

        {headers.length > 0 && (
          <>
            <h3 className="mb-2 text-sm font-semibold text-ink">
              Match columns{" "}
              <span className="font-normal text-ink-muted">
                ({data.length} task{data.length === 1 ? "" : "s"})
              </span>
            </h3>
            <div className="mb-4 grid gap-2 sm:grid-cols-2">
              {IMPORT_FIELDS.map((field) => (
                <label
                  key={field}
                  className="flex items-center justify-between gap-2 text-sm text-ink"
                >
                  <span className="min-w-0 flex-1">{FIELD_LABEL[field]}</span>
                  <div className="w-40 shrink-0">
                    <Select
                      aria-label={`Column for ${FIELD_LABEL[field]}`}
                      value={mapping[field] ?? ""}
                      className="w-full"
                      onChange={(e) => {
                        setReport(null);
                        setMapping((m) => ({
                          ...m,
                          [field]:
                            e.target.value === ""
                              ? undefined
                              : Number(e.target.value),
                        }));
                      }}
                    >
                      <option value="">Don&apos;t import</option>
                      {headers.map((h, i) => (
                        <option key={i} value={i}>
                          {h || `Column ${i + 1}`}
                        </option>
                      ))}
                    </Select>
                  </div>
                </label>
              ))}
            </div>
          </>
        )}

        {report && (
          <div
            role="status"
            className={`mb-4 rounded-md border px-3 py-2 text-sm ${report.errors.length ? "border-danger/40" : "border-success/40"}`}
          >
            {report.errors.length === 0 ? (
              <p className="flex items-center gap-1.5 text-success">
                <CheckCircle2 className="h-4 w-4" />
                {report.valid === 1 ? "The task is" : `All ${report.valid} tasks are`} ready to import.
              </p>
            ) : (
              <>
                <p className="mb-1 flex items-center gap-1.5 font-medium text-danger">
                  <AlertTriangle className="h-4 w-4" /> Fix these in the file,
                  then choose it again. Nothing has been imported.
                </p>
                <ul className="max-h-48 list-disc overflow-y-auto pl-5 text-ink">
                  {report.errors.slice(0, 50).map((e, i) => (
                    <li key={i}>
                      {e.row > 0 && (
                        <span className="text-ink-muted">Row {e.row}: </span>
                      )}
                      {e.message}
                    </li>
                  ))}
                </ul>
                {report.errors.length > 50 && (
                  <p className="mt-1 text-ink-muted">
                    …and {report.errors.length - 50} more.
                  </p>
                )}
              </>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          {ready ? (
            <Button
              type="button"
              onClick={() => void run(false)}
              disabled={importCsv.isPending}
            >
              {importCsv.isPending
                ? "Importing…"
                : `Import ${report.valid} task${report.valid === 1 ? "" : "s"}`}
            </Button>
          ) : (
            <Button
              type="button"
              onClick={() => void run(true)}
              disabled={!titleMapped || importCsv.isPending}
            >
              {importCsv.isPending ? "Checking…" : "Check file"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
