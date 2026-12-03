-- Private source-file storage for school assessment XLSX imports.
-- Uploaded objects are scoped to the authenticated user's own folder:
-- <auth.uid>/<school UUID>/<assessment UUID>/<random UUID>.xlsx

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'school-assessment-imports',
  'school-assessment-imports',
  false,
  8388608,
  array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']::text[]
);

create policy "school_import_upload_own_folder"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'school-assessment-imports'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
  and cardinality(storage.foldername(name)) = 3
  and (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and (storage.foldername(name))[3] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
);

create policy "school_import_read_own_folder"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'school-assessment-imports'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);

create policy "school_import_delete_own_folder"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'school-assessment-imports'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);
