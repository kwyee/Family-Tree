-- Lock down SECURITY DEFINER functions (Supabase security advisor lints 0028/0029).
-- Postgres grants EXECUTE on new functions to PUBLIC by default, and Supabase also
-- grants it to anon, so both have to be revoked.

-- Membership helpers: called by RLS policies as the querying role, and
-- claim_invites by the app after sign-in. Signed-in users only.
revoke execute on function
  public.is_tree_member(uuid),
  public.is_tree_editor(uuid),
  public.is_tree_owner(uuid),
  public.claim_invites()
from public, anon;
grant execute on function
  public.is_tree_member(uuid),
  public.is_tree_editor(uuid),
  public.is_tree_owner(uuid),
  public.claim_invites()
to authenticated;

-- Trigger functions are never called directly; triggers still fire without EXECUTE.
revoke execute on function public.handle_new_tree() from public, anon, authenticated;

-- rls_auto_enable is created by Supabase on hosted projects only (event trigger).
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end $$;

-- Future functions: not callable by signed-out users unless granted explicitly.
alter default privileges in schema public revoke execute on functions from public, anon;
