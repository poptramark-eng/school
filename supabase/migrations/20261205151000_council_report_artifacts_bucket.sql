-- Private storage for generated council report exports.
-- Access is performed only by authenticated application routes using the server-only Supabase secret.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'council-report-artifacts',
  'council-report-artifacts',
  false,
  33554432,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]::text[]
)
on conflict (id) do nothing;
