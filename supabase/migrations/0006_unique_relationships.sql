-- One relationship of a given type per pair (either direction).
create unique index if not exists relationships_unique_pair
  on public.relationships (tree_id, type, least(person_a, person_b), greatest(person_a, person_b));
