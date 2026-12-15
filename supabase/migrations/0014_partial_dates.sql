-- Death dates may be known only to the year or month. death_date stays a real date,
-- normalized to the first day of the known period; death_date_precision says how much
-- of it is known (src/lib/partialDate.ts reads and writes both). Any death_date, even
-- year-only, marks the person deceased.
-- Birth dates stay exact but can be flagged as a guess (shown as "~1920").
alter table public.people
  add column death_date_precision text not null default 'day'
    check (death_date_precision in ('year', 'month', 'day')),
  add column birth_date_estimated boolean not null default false;

alter table public.people add constraint people_death_date_normalized check (
  death_date is null
  or death_date_precision = 'day'
  or (death_date_precision = 'month' and extract(day from death_date) = 1)
  or (
    death_date_precision = 'year'
    and extract(day from death_date) = 1
    and extract(month from death_date) = 1
  )
);
