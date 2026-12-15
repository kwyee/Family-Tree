-- Everyday short titles (舅舅, 表哥) instead of full kinship terms (大舅, 舅表哥).
-- On by default, existing profiles included.
alter table public.profiles add column short_titles boolean not null default true;
