-- anon (signed-out visitors, publishable key) never reads or writes tables: signed-out
-- pages only check the session. Remove all table access so local (Docker grants anon
-- everything) and hosted (leftover TRUNCATE/REFERENCES/TRIGGER) databases match.
-- RLS stays on regardless; this is defence in depth.

revoke all on all tables in schema public from anon;

-- Future tables: no anon access unless granted explicitly.
alter default privileges for role postgres in schema public revoke all on tables from anon;
