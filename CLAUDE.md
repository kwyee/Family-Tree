# CLAUDE.md

## Run locally

  supabase start          # local Postgres + auth + storage (Docker/OrbStack)
  npm run dev -- -p 3001  # port 3000 is taken by OrbStack Helper on this machine

Sign-in (all environments): email magic link on the landing page (Google OAuth removed
for now). On localhost set NEXT_PUBLIC_ENABLE_DEV_LOGIN=true for the Mailpit hint;
emails land in Mailpit at http://127.0.0.1:54324. Demo family:
`psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -f supabase/seed.sql`
(after first sign-in).

## Deploy

- Supabase project "Family Tree" (ref ayfxbfwdiaxlbodignzg, us-east-1), linked; schema
  changes ship with `supabase db push --remote` (dry-run first with `--dry-run`)
- Vercel project kensoft/family-tree, prod URL https://family-tree-beta-five.vercel.app;
  env vars NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY (publishable key) set for
  all environments. Never set NEXT_PUBLIC_ENABLE_DEV_LOGIN in Vercel. ANTHROPIC_API_KEY
  not set; the AI short-bio button is hidden unless NEXT_PUBLIC_ENABLE_AI_SUMMARY=true
- `/api/stats` is the ONLY route reachable without sign-in (exempted in src/middleware.ts);
  it requires `Authorization: Bearer $STATS_TOKEN` and returns aggregate counts only, using
  SUPABASE_SERVICE_ROLE_KEY server-side (Vercel env only, never NEXT_PUBLIC_). Every other
  route, /api included, must stay behind a signed-in session
- Keep-alive: .github/workflows/keepalive.yml calls /api/stats every 5 days (free Supabase
  pauses after ~7 days without DB activity); needs GitHub secret STATS_TOKEN. GitHub disables
  scheduled workflows after 60 days with no repo activity
- Supabase's built-in email only delivers to the Supabase org's own members, a few per hour:
  inviting family needs custom SMTP (Authentication > SMTP Settings)
- Supabase Auth URL config: Site URL = prod URL; redirects = prod /auth/callback and
  https://family-tree-*-kensoft.vercel.app/**

## Security
- RLS on all tables (see supabase/migrations/)
- .env files gitignored, no secrets in source code; local .env.local holds only Supabase's public local-dev defaults
- No service-role key in client code (server-only, used by /api/stats alone); storage bucket `recordings` is private, access via RLS + signed URLs
- Deployment Protection: prod URL is public (app has its own auth); per-deployment URLs require Vercel login

## Notes
- `npm test` = vitest (kinship engine + layout + visibility horizon); keep these green — they encode correct Chinese honorifics and the privacy boundary
- New tables need explicit grants (see supabase/migrations/0002_grants.sql pattern); new
  functions are NOT executable by anon/PUBLIC by default (0010_function_grants.sql)
- Honorific languages: Mandarin (default) and Cantonese via relationship.js's 广东 mode
  (registered in src/lib/kinship/honorific.ts; profile flag `use_cantonese` switches terms,
  jyutping romanization via to-jyutping, and zh-HK TTS voice preference)
- Adding a sibling to someone with no parent on record auto-creates a placeholder
  parent ("Parent of X and Y", people.placeholder=true, gender null) linking both, as
  one undoable step (ops.addRelative helperPersonRows). Placeholders render dashed/
  italic with a badge; editing the person clears the flag. Kinship stays correct
  because sibling chains collapse the parent hop (its gender is never consulted).
- Undo/redo: all tree mutations go through src/lib/ops.ts (command pattern, inverse recorded
  per op); never call supabase.from('people'|'relationships') mutations directly from
  components. Media files and membership changes are not undoable by design; replaced
  profile photos are kept in storage (like recordings) so photo_path undo stays valid.
- Visibility model (app-layer by design, per user decision — RLS only gates tree membership):
  members are permanently linked to a person at invite time (`tree_members.me_person_id`,
  never changed); each member sees `computeHorizon(me)` (src/lib/kinship/horizon.ts:
  blood via up-then-down closure + terminal spouses/co-parents + own in-law side) plus
  people they created (`people.created_by`); claimed people can't be deleted; "view as"
  is a local lens in TreeView, never a DB write
- Supabase project lives here: https://supabase.com/dashboard/project/ayfxbfwdiaxlbodignzg