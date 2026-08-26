-- Per-tree honorific word overrides: a family can replace the displayed term
-- (e.g. 外公 → 阿公) everywhere it appears in their tree. term_key is the
-- simplified form of the computed term being overridden; recordings and TTS
-- follow the override because the display/termKey switches to the new word.
create table public.honorific_overrides (
  id uuid primary key default gen_random_uuid(),
  tree_id uuid not null references public.trees(id) on delete cascade,
  term_key text not null,
  traditional text not null,
  simplified text not null,
  pinyin text not null default '',
  jyutping text not null default '',
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (tree_id, term_key)
);

alter table public.honorific_overrides enable row level security;
create policy "overrides select" on public.honorific_overrides for select
  using (public.is_tree_member(tree_id));
create policy "overrides insert" on public.honorific_overrides for insert
  with check (public.is_tree_editor(tree_id));
create policy "overrides update" on public.honorific_overrides for update
  using (public.is_tree_editor(tree_id));
create policy "overrides delete" on public.honorific_overrides for delete
  using (public.is_tree_editor(tree_id));

grant select, insert, update, delete on public.honorific_overrides to authenticated;

-- Live collaboration: broadcast row changes so open tree views refresh.
-- replica identity full so DELETE events still carry tree_id (needed for filters).
alter table public.people replica identity full;
alter table public.relationships replica identity full;
alter table public.recordings replica identity full;
alter table public.tree_members replica identity full;
alter table public.honorific_overrides replica identity full;

alter publication supabase_realtime add table
  public.people, public.relationships, public.recordings,
  public.tree_members, public.honorific_overrides;
