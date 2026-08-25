-- Family tree schema
create table public.trees (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.people (
  id uuid primary key default gen_random_uuid(),
  tree_id uuid not null references public.trees(id) on delete cascade,
  name_en text not null default '',
  name_zh text not null default '',
  gender text check (gender in ('male','female')),
  nicknames text[] not null default '{}',
  phone text not null default '',
  email text not null default '',
  birth_date date,
  birth_place text not null default '',
  death_date date,
  death_place text not null default '',
  bio_md text not null default '',
  bio_short text not null default '' check (char_length(bio_short) <= 140),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index people_tree_idx on public.people(tree_id);

create table public.tree_members (
  id uuid primary key default gen_random_uuid(),
  tree_id uuid not null references public.trees(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  invited_email text,
  role text not null default 'editor' check (role in ('owner','editor','viewer')),
  me_person_id uuid references public.people(id) on delete set null,
  created_at timestamptz not null default now(),
  unique(tree_id, user_id)
);
create index tree_members_user_idx on public.tree_members(user_id);
create index tree_members_tree_idx on public.tree_members(tree_id);

create table public.relationships (
  id uuid primary key default gen_random_uuid(),
  tree_id uuid not null references public.trees(id) on delete cascade,
  -- for type 'parent'/'adoptive_parent': person_a is the parent, person_b the child
  person_a uuid not null references public.people(id) on delete cascade,
  person_b uuid not null references public.people(id) on delete cascade,
  type text not null check (type in ('parent','adoptive_parent','marriage','partner')),
  start_date date,
  ended boolean not null default false,
  end_date date,
  desc_short text not null default '' check (char_length(desc_short) <= 140),
  desc_md text not null default '',
  created_at timestamptz not null default now(),
  check (person_a <> person_b)
);
create index relationships_tree_idx on public.relationships(tree_id);

create table public.recordings (
  id uuid primary key default gen_random_uuid(),
  tree_id uuid not null references public.trees(id) on delete cascade,
  subject_kind text not null check (subject_kind in ('person','term')),
  person_id uuid references public.people(id) on delete cascade,
  term_key text,
  storage_path text not null,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((subject_kind = 'person' and person_id is not null) or (subject_kind = 'term' and term_key is not null))
);
create index recordings_tree_idx on public.recordings(tree_id);

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  show_pinyin boolean not null default true,
  show_traditional boolean not null default true,
  show_simplified boolean not null default false,
  show_cousin_removed boolean not null default true
);

-- Membership helpers (security definer so RLS on tree_members doesn't recurse)
create or replace function public.is_tree_member(t uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists(select 1 from tree_members where tree_id = t and user_id = auth.uid());
$$;

create or replace function public.is_tree_editor(t uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists(select 1 from tree_members where tree_id = t and user_id = auth.uid() and role in ('owner','editor'));
$$;

create or replace function public.is_tree_owner(t uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists(select 1 from tree_members where tree_id = t and user_id = auth.uid() and role = 'owner');
$$;

-- Auto-add owner membership when a tree is created
create or replace function public.handle_new_tree() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into tree_members (tree_id, user_id, role) values (new.id, new.owner_id, 'owner');
  return new;
end;
$$;
create trigger on_tree_created after insert on public.trees
  for each row execute function public.handle_new_tree();

-- Claim pending invites for the signed-in user (called by the app after login)
create or replace function public.claim_invites() returns void
language plpgsql security definer set search_path = public as $$
begin
  update tree_members
    set user_id = auth.uid(), invited_email = null
    where user_id is null
      and lower(invited_email) = lower(coalesce(auth.jwt()->>'email',''))
      and not exists (
        select 1 from tree_members m2
        where m2.tree_id = tree_members.tree_id and m2.user_id = auth.uid()
      );
end;
$$;

-- RLS
alter table public.trees enable row level security;
alter table public.people enable row level security;
alter table public.tree_members enable row level security;
alter table public.relationships enable row level security;
alter table public.recordings enable row level security;
alter table public.profiles enable row level security;

create policy "trees select" on public.trees for select
  using (owner_id = auth.uid() or public.is_tree_member(id));
create policy "trees insert" on public.trees for insert
  with check (owner_id = auth.uid());
create policy "trees update" on public.trees for update
  using (public.is_tree_owner(id));
create policy "trees delete" on public.trees for delete
  using (public.is_tree_owner(id));

create policy "members select" on public.tree_members for select
  using (public.is_tree_member(tree_id));
create policy "members insert" on public.tree_members for insert
  with check (public.is_tree_owner(tree_id));
create policy "members update self" on public.tree_members for update
  using (user_id = auth.uid() or public.is_tree_owner(tree_id));
create policy "members delete" on public.tree_members for delete
  using (user_id = auth.uid() or public.is_tree_owner(tree_id));

create policy "people select" on public.people for select
  using (public.is_tree_member(tree_id));
create policy "people write" on public.people for insert
  with check (public.is_tree_editor(tree_id));
create policy "people update" on public.people for update
  using (public.is_tree_editor(tree_id));
create policy "people delete" on public.people for delete
  using (public.is_tree_editor(tree_id));

create policy "relationships select" on public.relationships for select
  using (public.is_tree_member(tree_id));
create policy "relationships insert" on public.relationships for insert
  with check (public.is_tree_editor(tree_id));
create policy "relationships update" on public.relationships for update
  using (public.is_tree_editor(tree_id));
create policy "relationships delete" on public.relationships for delete
  using (public.is_tree_editor(tree_id));

create policy "recordings select" on public.recordings for select
  using (public.is_tree_member(tree_id));
create policy "recordings insert" on public.recordings for insert
  with check (public.is_tree_editor(tree_id));
create policy "recordings delete" on public.recordings for delete
  using (public.is_tree_editor(tree_id));

create policy "profiles all" on public.profiles for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Private storage bucket for voice recordings; paths are <tree_id>/<uuid>.webm
insert into storage.buckets (id, name, public) values ('recordings', 'recordings', false)
on conflict (id) do nothing;

create policy "recordings storage read" on storage.objects for select
  using (bucket_id = 'recordings' and public.is_tree_member(((storage.foldername(name))[1])::uuid));
create policy "recordings storage insert" on storage.objects for insert
  with check (bucket_id = 'recordings' and public.is_tree_editor(((storage.foldername(name))[1])::uuid));
create policy "recordings storage delete" on storage.objects for delete
  using (bucket_id = 'recordings' and public.is_tree_editor(((storage.foldername(name))[1])::uuid));
