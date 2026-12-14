-- Per-person Facebook profile link. Stored in one canonical form
-- (https://www.facebook.com/...) produced by src/lib/social.ts; '' = none.
alter table public.people add column facebook_url text not null default ''
  check (facebook_url = '' or facebook_url ~ '^https://www\.facebook\.com/\S+$');
