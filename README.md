# 家譜 Family Tree

A mobile + desktop web app for overseas Chinese families: build your family tree,
and learn how to address every relative in Chinese — 爺爺, 外婆, 堂哥, 姨妹 — from
your own point of view, with pronunciation.

## Features

- **Google sign-in** (Supabase Auth), shared trees: invite family by email as editor/viewer
- **Tree canvas**: drag to pan, pinch/scroll to zoom; cards simplify to compact cards and
  dots as you zoom out; collapse any person's descendants
- **People**: Chinese + English names, nicknames, contact info, birth/death date & place,
  markdown biography, 140-char short bio (hand-written or AI-generated)
- **Relationships**: parent/adoptive/marriage/partner, dates, descriptions; ended
  relationships (divorce) draw as faded dashed lines
- **Per-member visibility**: every member is permanently linked to a person in the tree
  (set when they're invited); they see their own *kinship horizon* — blood relatives,
  those relatives' spouses (incl. divorced), and their own in-laws — plus anyone they
  added themselves. Your cousin's other side of the family stays out of your view, and
  you stay out of theirs. "Add relative" still offers hidden people for linking, so
  branches don't create duplicates.
- **"View tree as"**: temporarily see honorifics from any relative's perspective
  (visibility stays your own); every node shows the Chinese honorific
  (powered by [relationship.js](https://github.com/mumuy/relationship)),
  in traditional / simplified / pinyin (any combination, per-user setting)
- **English kinship**: "first cousin once removed" style phrasing (toggleable)
- **Pronunciation**: browser TTS for any term, or record/upload a family member's own
  voice (history kept, latest plays)
- **Search** by name or honorific in English, traditional, simplified, or pinyin
- **CSV import/export**: `people.csv` + `relationships.csv`, round-trip safe

## Stack

Next.js (App Router) · Supabase (Postgres + Auth + Storage, RLS on everything) ·
React Flow · relationship.js · pinyin-pro · opencc-js · Tailwind

## Run on localhost (no cloud accounts needed)

Requires Docker (OrbStack/Docker Desktop). The full stack runs locally: Postgres,
auth, and storage via Supabase local; sign-in via email magic links caught by the
local mail viewer.

```bash
npm install
supabase start          # local Postgres + auth + storage (applies migrations)
npm run dev -- -p 3001  # http://localhost:3001
```

Sign in: enter any email in the "Local dev" box on the landing page, then open
**http://127.0.0.1:54324** (Mailpit) and click the link in the email.

Demo data: after your first sign-in, load a 4-generation demo family with

```bash
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -f supabase/seed.sql
```

`.env.local` already points at the local stack (the keys are Supabase's public
local-dev defaults). `supabase stop` shuts it down; data persists across restarts.
`npm test` runs the kinship + layout unit tests.

## Setup (one-time)

1. `supabase login`, then create a project under the org and link it
2. `supabase db push` to apply `supabase/migrations/`
3. Configure the Google auth provider in Supabase (Google Cloud OAuth client,
   redirect URL `https://<ref>.supabase.co/auth/v1/callback`)
4. Fill `.env.local`, push the same env vars to Vercel, `vercel --prod`
5. Optional: `supabase/seed.sql` loads a demo 4-generation family (after first sign-in)
