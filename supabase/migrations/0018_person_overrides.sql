-- Honorific overrides may target one person (e.g. the eldest of several 姑外婆 is
-- 大姑婆). person_id null = everyone with that term, as before; a person's own row
-- wins over the tree-wide one. term_key stays part of the key because the computed
-- term depends on who is looking: an override only applies to viewers who would
-- otherwise see that term.
alter table public.honorific_overrides
  add column person_id uuid references public.people(id) on delete cascade;

-- nulls not distinct: still at most one tree-wide row per term.
alter table public.honorific_overrides
  drop constraint honorific_overrides_tree_id_term_key_key,
  add constraint honorific_overrides_tree_term_person_key
    unique nulls not distinct (tree_id, term_key, person_id);
