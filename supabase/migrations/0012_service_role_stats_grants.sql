-- service_role (the secret API key) is used by exactly one thing: /api/stats, which
-- counts rows. Give it SELECT on the counted tables and nothing else, so local and
-- hosted databases match. (Local Docker grants it everything by default; hosted
-- projects grant it TRUNCATE/REFERENCES/TRIGGER but no reads, so the counts got 403.)

revoke all on all tables in schema public from service_role;

grant select on
  public.trees,
  public.people,
  public.relationships,
  public.tree_members,
  public.recordings
to service_role;

-- Future tables: no service_role access unless granted explicitly.
alter default privileges for role postgres in schema public revoke all on tables from service_role;
