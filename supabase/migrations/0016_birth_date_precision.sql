-- Birth dates may be known only to the year or month, like death dates (0014).
-- birth_date stays a real date, normalized to the first day of the known period;
-- birth_date_precision says how much of it is known (src/lib/partialDate.ts reads and
-- writes both). birth_date_estimated ("~1920") is unchanged and independent.
alter table public.people
  add column birth_date_precision text not null default 'day'
    check (birth_date_precision in ('year', 'month', 'day'));

alter table public.people add constraint people_birth_date_normalized check (
  birth_date is null
  or birth_date_precision = 'day'
  or (birth_date_precision = 'month' and extract(day from birth_date) = 1)
  or (
    birth_date_precision = 'year'
    and extract(day from birth_date) = 1
    and extract(month from birth_date) = 1
  )
);
