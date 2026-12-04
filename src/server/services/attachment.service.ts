import { createClient } from "@/lib/supabase/server";

/// Attachment files live at `<organizationId>/<cardId>/<uuid>-<name>`
/// (AttachmentsSection uploads them there). Storage RLS only checks the
/// first segment (the org), so the server checks the full prefix itself
/// before recording or removing a path: one card can't claim, or later
/// delete, another card's file.
export function isAttachmentPathFor(storagePath: string, organizationId: string, cardId: string): boolean {
  const prefix = `${organizationId}/${cardId}/`;
  if (!storagePath.startsWith(prefix)) return false;
  const name = storagePath.slice(prefix.length);
  return name.length > 0 && !name.includes("/") && !name.includes("..");
}

/// Removes files from the attachments bucket with the caller's own
/// session (storage RLS applies, no service-role bypass). Removing a path
/// that's already gone is not an error, so retries are safe. Never
/// throws: the caller decides what a failure means.
export async function removeAttachmentFiles(paths: string[]): Promise<{ ok: boolean }> {
  if (paths.length === 0) return { ok: true };
  try {
    const supabase = await createClient();
    const { error } = await supabase.storage.from("attachments").remove(paths);
    if (error) {
      console.error(`[attachments] storage cleanup failed for ${paths.length} file(s): ${error.message}`);
      return { ok: false };
    }
    return { ok: true };
  } catch (err) {
    console.error(`[attachments] storage cleanup failed for ${paths.length} file(s):`, (err as Error).message);
    return { ok: false };
  }
}
