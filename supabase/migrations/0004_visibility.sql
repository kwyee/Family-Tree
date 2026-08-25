-- Track who added each person: disconnected people are visible only to their creator.
alter table public.people add column created_by uuid references auth.users(id) on delete set null default auth.uid();

-- Backfill existing rows to the tree owner.
update public.people p set created_by = t.owner_id
  from public.trees t where t.id = p.tree_id and p.created_by is null;
