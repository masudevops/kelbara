-- Board-level access for attachment files (roadmap S3/M8). Replaces the
-- org-only storage policies from 004 (same names, applied after it): a file
-- at <org>/<card>/<name> is readable only if its card is readable, and can
-- be uploaded or deleted only by someone who can edit that card's board.
-- Signed URLs are minted under these rules and expire quickly (AttachmentsSection).

drop policy if exists "org members can read attachments" on storage.objects;
create policy "org members can read attachments"
on storage.objects for select
using (
  bucket_id = 'attachments'
  and (storage.foldername(name))[1] = any (select app.current_org_ids())
  and exists (
    select 1 from public.cards c
    where c.id = (storage.foldername(name))[2]
      and c.organization_id = (storage.foldername(name))[1]
      and c.board_id = any (select app.readable_board_ids())
  )
);

drop policy if exists "org members can upload attachments" on storage.objects;
create policy "org members can upload attachments"
on storage.objects for insert
with check (
  bucket_id = 'attachments'
  and (storage.foldername(name))[1] = any (select app.current_org_ids())
  and exists (
    select 1 from public.cards c
    where c.id = (storage.foldername(name))[2]
      and c.organization_id = (storage.foldername(name))[1]
      and c.board_id = any (select app.editable_board_ids())
  )
);

drop policy if exists "org members can delete attachments" on storage.objects;
create policy "org members can delete attachments"
on storage.objects for delete
using (
  bucket_id = 'attachments'
  and (storage.foldername(name))[1] = any (select app.current_org_ids())
  and exists (
    select 1 from public.cards c
    where c.id = (storage.foldername(name))[2]
      and c.organization_id = (storage.foldername(name))[1]
      and c.board_id = any (select app.editable_board_ids())
  )
);
