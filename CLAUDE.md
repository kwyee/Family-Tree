# CLAUDE.md

## Run locally

  supabase start          # local Postgres + auth + storage (Docker/OrbStack)
  npm run dev -- -p 3001  # port 3000 is taken by OrbStack Helper on this machine

Sign-in on localhost: email magic link via the landing page's "Local dev" box;
emails land in Mailpit at http://127.0.0.1:54324. Demo family:
`psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -f supabase/seed.sql`
(after first sign-in).

## Deploy

Cloud is NOT set up yet. When ready:
1. `supabase login`, `supabase projects create family-tree --org-id bnrtyruwlocutxmpbynq --db-password "$(openssl rand -base64 32)" --region us-east-1`, `supabase link`, `supabase db push`
2. Configure Google OAuth provider in Supabase (user supplies the Google Cloud client id/secret)
3. `vercel env add` NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY (and optional ANTHROPIC_API_KEY), then `vercel --prod`

Vercel project `family-tree` is already linked to team sequoiacap. Need access? Post in #epd-feedback on Slack.

## Security
- Vercel on org account (sequoiacap), never personal
- Supabase on org (bnrtyruwlocutxmpbynq) when created; RLS on all tables (see supabase/migrations/)
- .env files gitignored, no secrets in source code; local .env.local holds only Supabase's public local-dev defaults
- No service-role key in client code; storage bucket `recordings` is private, access via RLS + signed URLs
- Deployment Protection: app has its own auth (Supabase); verify Vercel SSO state at first deploy

## Notes
- `npm test` = vitest (kinship engine + layout + visibility horizon); keep these green — they encode correct Chinese honorifics and the privacy boundary
- New tables need explicit grants (see supabase/migrations/0002_grants.sql pattern)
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
