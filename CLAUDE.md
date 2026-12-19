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
  changes ship with `supabase db push --remote` (dry-run first with `--dry-run`); see
  Database migrations below
- Vercel project kensoft/family-tree, prod URL https://family-tree.kensoft.ca (Cloudflare DNS);
  https://family-tree-beta-five.vercel.app still serves prod (keepalive.yml calls it); env vars NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY (publishable key) set for
  all environments. Never set NEXT_PUBLIC_ENABLE_DEV_LOGIN in Vercel. ANTHROPIC_API_KEY
  not set; the AI short-bio button is hidden unless NEXT_PUBLIC_ENABLE_AI_SUMMARY=true
- `/api/stats` is the ONLY route reachable without sign-in (exempted in src/middleware.ts);
  it requires `Authorization: Bearer $STATS_TOKEN` and returns aggregate counts only, using
  SUPABASE_SERVICE_ROLE_KEY server-side (Vercel env only, never NEXT_PUBLIC_). Every other
  route, /api included, must stay behind a signed-in session
- Keep-alive: .github/workflows/keepalive.yml calls /api/stats every 5 days (free Supabase
  pauses after ~7 days without DB activity); needs GitHub secret STATS_TOKEN. GitHub disables
  scheduled workflows after 60 days with no repo activity
- Auth email (magic links, invites) goes through Postmark SMTP: smtp.postmarkapp.com:587,
  Server API token as user and password, default transactional stream `outbound`, sender
  no-reply@kensoft.ca. Free plan = 100 emails/month with no overage (next tier $15/mo).
  Postmark only sends outside verified domains once the account is approved
- kensoft.ca DNS is on Cloudflare: DKIM TXT 20261215033226pm._domainkey, Return-Path CNAME
  pm-bounces -> pm.mtasv.net (DNS only, never proxied), DMARC p=none. Cloudflare Email
  Routing handles inbound mail. Supabase email rate limit: Auth > Rate Limits (30/h)
- Supabase Auth URL config: Site URL = prod URL; redirects = /auth/callback on both prod
  hostnames and https://family-tree-*-kensoft.vercel.app/**. A host missing from the list
  falls back to Site URL as `/?code=…`, which `/` ignores: sign-in silently fails

## Database migrations
- One shared local stack: every worktree under .claude/worktrees/ uses the same Docker
  database and migration history. A migration applied from one worktree counts as applied
  for all, and `supabase migration up` then fails in a checkout without that file ("Remote
  migration versions not found in local migrations directory"). Never `supabase migration
  repair` another session's version; apply your own SQL with psql and, if needed, insert
  its version into `supabase_migrations.schema_migrations`
- Picking a number: check origin/master and other branches/worktrees first
  (`git fetch && git ls-tree --name-only origin/master supabase/migrations/`,
  `ls .claude/worktrees/*/supabase/migrations/`); two branches once both took 0011
- Merging a branch with a migration: Vercel deploys master on every push, so apply it to
  the cloud right after merging (`supabase db push --remote --dry-run`, then without
  `--dry-run`). PR #2 once shipped code reading people.facebook_url before the column existed
- Out of order (merged number older than the newest applied in the cloud): add
  `--include-all` to both the dry run and the real push
- Grants: `anon` has no table access (0013). `authenticated` gets select/insert/update/
  delete on new tables by default (0002); RLS still gates rows. `service_role` (secret key,
  /api/stats only) has SELECT on trees, people, relationships, tree_members and recordings
  only (0012): grant it SELECT on a new table only if /api/stats should count it. New
  functions are executable by authenticated (0002) but not anon/PUBLIC (0010)

## Security
- RLS on all tables (see supabase/migrations/)
- .env files gitignored, no secrets in source code; local .env.local holds only Supabase's public local-dev defaults
- No service-role key in client code (server-only, used by /api/stats alone); storage bucket `recordings` is private, access via RLS + signed URLs
- Deployment Protection: prod URL is public (app has its own auth); per-deployment URLs require Vercel login

## Notes
- `npm test` = vitest (kinship engine + layout + visibility horizon); keep these green — they encode correct Chinese honorifics and the privacy boundary
- Honorific languages: Mandarin (default) and Cantonese via relationship.js's 广东 mode
  (registered in src/lib/kinship/honorific.ts; profile flag `use_cantonese` switches terms,
  jyutping romanization via to-jyutping, and zh-HK TTS voice preference)
- Honorific overrides (`honorific_overrides`): keyed by computed full term plus optional
  `person_id` (null = everyone with that term); a person's own row wins
  (src/lib/kinship/overrides.ts). The term stays in the key so an override never changes
  what a viewer with a different computed term sees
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