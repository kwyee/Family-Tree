-- Profile photos (passport-style headshots), one per person; paths are <tree_id>/<uuid>.jpg
alter table public.people add column photo_path text;

insert into storage.buckets (id, name, public) values ('photos', 'photos', false)
on conflict (id) do nothing;

create policy "photos storage read" on storage.objects for select
  using (bucket_id = 'photos' and public.is_tree_member(((storage.foldername(name))[1])::uuid));
create policy "photos storage insert" on storage.objects for insert
  with check (bucket_id = 'photos' and public.is_tree_editor(((storage.foldername(name))[1])::uuid));
create policy "photos storage delete" on storage.objects for delete
  using (bucket_id = 'photos' and public.is_tree_editor(((storage.foldername(name))[1])::uuid));
