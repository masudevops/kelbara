"use client";

import { useEffect, useRef, useState } from "react";
import { File, X, Upload } from "lucide-react";
import { trpc } from "@/trpc/client";
import { createClient } from "@/lib/supabase/client";

const MAX_SIZE_BYTES = 20 * 1024 * 1024; // 20MB, matches the server-side schema ceiling

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9.\-_]/g, "_");
}

const PREVIEW_URL_SECONDS = 120;
const OPEN_URL_SECONDS = 60;

/// Opens an attachment with a freshly minted signed URL. The tab is opened
/// synchronously (so popup blockers allow it) and pointed at the URL once
/// it's ready.
async function openAttachment(storagePath: string) {
  const tab = window.open("", "_blank");
  if (tab) tab.opener = null;
  const { data } = await createClient().storage.from("attachments").createSignedUrl(storagePath, OPEN_URL_SECONDS);
  if (data?.signedUrl && tab) tab.location.href = data.signedUrl;
  else tab?.close();
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function AttachmentsSection({
  cardId,
  organizationId,
}: {
  cardId: string;
  organizationId: string;
}) {
  const utils = trpc.useUtils();
  const { data: attachments } = trpc.attachment.list.useQuery({ cardId });
  const createAttachment = trpc.attachment.create.useMutation({
    onSuccess: () => utils.attachment.list.invalidate({ cardId }),
  });
  const deleteAttachment = trpc.attachment.delete.useMutation({
    onSuccess: () => utils.attachment.list.invalidate({ cardId }),
  });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});

  // Private bucket — attachments have no permanent public URL. Previews use
  // short-lived signed URLs (a loaded image stays cached); opening a file
  // mints a fresh one at click time, so revoked access stops working within
  // about two minutes without breaking a panel left open (board access).
  useEffect(() => {
    if (!attachments || attachments.length === 0) return;
    let cancelled = false;

    async function loadSignedUrls() {
      const supabase = createClient();
      const entries = await Promise.all(
        attachments!.map(async (a) => {
          const { data } = await supabase.storage
            .from("attachments")
            .createSignedUrl(a.storagePath, PREVIEW_URL_SECONDS);
          return [a.id, data?.signedUrl ?? ""] as const;
        }),
      );
      if (!cancelled) {
        setSignedUrls(Object.fromEntries(entries));
      }
    }

    loadSignedUrls();
    return () => {
      cancelled = true;
    };
  }, [attachments]);

  async function handleFileSelected(file: File) {
    setError(null);
    if (file.size > MAX_SIZE_BYTES) {
      setError("File is too large (max 20MB).");
      return;
    }

    setUploading(true);
    try {
      const supabase = createClient();
      const path = `${organizationId}/${cardId}/${crypto.randomUUID()}-${sanitizeFileName(file.name)}`;

      const { error: uploadError } = await supabase.storage
        .from("attachments")
        .upload(path, file, { contentType: file.type || "application/octet-stream" });

      if (uploadError) {
        setError(uploadError.message);
        return;
      }

      try {
        await createAttachment.mutateAsync({
          cardId,
          fileName: file.name,
          storagePath: path,
          mimeType: file.type || "application/octet-stream",
          sizeBytes: file.size,
        });
      } catch (err) {
        // The server refused to record it (e.g. the card was archived
        // meanwhile): don't leave the uploaded file behind unreferenced.
        await supabase.storage.from("attachments").remove([path]);
        setError((err as Error).message);
      }
    } finally {
      setUploading(false);
    }
  }

  return (
    <div>
      {attachments?.length === 0 && (
        <p className="mb-2 text-sm text-ink-muted">No attachments yet.</p>
      )}
      <div className="space-y-2">
        {attachments?.map((attachment) => {
          const url = signedUrls[attachment.id];
          const isImage = attachment.mimeType.startsWith("image/");
          return (
            <div
              key={attachment.id}
              className="flex items-center gap-3 rounded-md border border-line bg-subtle p-2"
            >
              {isImage && url ? (
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0"
                  onClick={(e) => {
                    e.preventDefault();
                    void openAttachment(attachment.storagePath);
                  }}
                >
                  <img
                    src={url}
                    alt={attachment.fileName}
                    className="h-12 w-12 rounded object-cover"
                  />
                </a>
              ) : (
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded bg-line text-ink-muted">
                  <File className="h-5 w-5" />
                </span>
              )}
              <div className="min-w-0 flex-1">
                {url ? (
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => {
                      e.preventDefault();
                      void openAttachment(attachment.storagePath);
                    }}
                    className="block truncate text-sm font-medium text-accent hover:underline"
                  >
                    {attachment.fileName}
                  </a>
                ) : (
                  <span className="block truncate text-sm font-medium text-ink">
                    {attachment.fileName}
                  </span>
                )}
                <span className="text-xs text-ink-muted">
                  {formatSize(attachment.sizeBytes)} ·{" "}
                  {attachment.uploadedBy.fullName ?? attachment.uploadedBy.email}
                </span>
              </div>
              <button
                onClick={() => deleteAttachment.mutate({ attachmentId: attachment.id })}
                aria-label="Delete attachment"
                className="shrink-0 text-ink-muted hover:text-danger"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>

      {error && <p className="mt-2 text-sm text-danger">{error}</p>}

      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFileSelected(file);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        disabled={uploading}
        className="mt-2 flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-ink-muted hover:bg-line/50 disabled:opacity-50"
      >
        <Upload className="h-4 w-4" />
        {uploading ? "Uploading..." : "Add attachment"}
      </button>
    </div>
  );
}
