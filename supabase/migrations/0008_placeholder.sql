-- Placeholder people: auto-created connectors (e.g. the shared parent added when
-- linking siblings whose parent isn't in the tree yet). Rendered distinctly in the
-- UI; the flag clears when someone edits the person with real details.
alter table public.people add column placeholder boolean not null default false;
