-- Demo family for testing: run AFTER the first user has signed in.
-- Creates a 4-generation tree owned by the earliest-created auth user.
-- Safe to re-run: fixed UUIDs, upserts.

do $$
declare
  v_owner uuid;
  v_tree uuid := '11111111-1111-1111-1111-111111111111';
begin
  select id into v_owner from auth.users order by created_at limit 1;
  if v_owner is null then
    raise notice 'No auth users yet — skipping demo seed. Sign in once, then run this file again.';
    return;
  end if;

  insert into trees (id, name, owner_id) values (v_tree, '陳家 Demo Family', v_owner)
  on conflict (id) do nothing;

  insert into people (id, tree_id, name_zh, name_en, gender, birth_date, birth_place, death_date, bio_short) values
    ('00000000-0000-0000-0000-000000000001', v_tree, '陳偉明', 'Ming Chen',      'male',   '1990-03-15', 'San Francisco', null, 'Software engineer, loves dim sum.'),
    ('00000000-0000-0000-0000-000000000002', v_tree, '林小玉', 'Jade Lin',       'female', '1991-07-02', 'Vancouver',     null, ''),
    ('00000000-0000-0000-0000-000000000003', v_tree, '陳偉強', 'Keung Chen',     'male',   '1988-01-20', 'Hong Kong',     null, 'Older brother.'),
    ('00000000-0000-0000-0000-000000000004', v_tree, '陳美儀', 'Mei Chen',       'female', '1993-11-08', 'San Francisco', null, 'Younger sister.'),
    ('00000000-0000-0000-0000-000000000005', v_tree, '陳志豪', 'Chi-Ho Chen',    'male',   '1960-05-01', 'Guangzhou',     null, 'Dad. Retired chef.'),
    ('00000000-0000-0000-0000-000000000006', v_tree, '黃麗華', 'Lai-Wah Wong',   'female', '1962-09-12', 'Taishan',       null, 'Mom.'),
    ('00000000-0000-0000-0000-000000000007', v_tree, '陳志偉', 'Chi-Wai Chen',   'male',   '1955-02-14', 'Guangzhou',     null, 'Dad''s older brother (伯父).'),
    ('00000000-0000-0000-0000-000000000008', v_tree, '梁淑芬', 'Sook-Fan Leung', 'female', '1957-06-30', 'Guangzhou',     null, ''),
    ('00000000-0000-0000-0000-000000000009', v_tree, '陳志美', 'Chi-Mei Chen',   'female', '1965-12-25', 'Guangzhou',     null, 'Dad''s younger sister (姑姑). Divorced.'),
    ('00000000-0000-0000-0000-00000000000a', v_tree, '何國強', 'Kwok Ho',        'male',   '1963-04-18', 'Hong Kong',     null, 'Former 姑丈 (divorced).'),
    ('00000000-0000-0000-0000-00000000000b', v_tree, '陳家俊', 'Ka-Chun Chen',   'male',   '1985-08-08', 'Guangzhou',     null, '堂哥 — paternal cousin.'),
    ('00000000-0000-0000-0000-00000000000c', v_tree, '陳恩琪', 'Yan-Ki Chen',    'female', '2012-05-05', 'Shenzhen',      null, 'Cousin''s daughter.'),
    ('00000000-0000-0000-0000-00000000000d', v_tree, '黃建國', 'Kin-Kwok Wong',  'male',   '1958-10-01', 'Taishan',       null, 'Mom''s older brother (舅舅).'),
    ('00000000-0000-0000-0000-00000000000e', v_tree, '周雅婷', 'Nga-Ting Chau',  'female', '1959-03-03', 'Taishan',       null, '舅媽.'),
    ('00000000-0000-0000-0000-00000000000f', v_tree, '黃麗珍', 'Lai-Chun Wong',  'female', '1966-06-06', 'Taishan',       null, 'Mom''s younger sister (阿姨).'),
    ('00000000-0000-0000-0000-000000000010', v_tree, '黃詩雅', 'Sze-Nga Wong',   'female', '1992-09-09', 'Toronto',       null, '姨表妹 — maternal cousin.'),
    ('00000000-0000-0000-0000-000000000011', v_tree, '陳伯年', 'Pak-Nin Chen',   'male',   '1930-01-01', 'Taishan',       '2015-06-01', '爺爺.'),
    ('00000000-0000-0000-0000-000000000012', v_tree, '李秀英', 'Sau-Ying Lee',   'female', '1933-02-02', 'Taishan',       null, '奶奶.'),
    ('00000000-0000-0000-0000-000000000013', v_tree, '黃樹森', 'Shu-Sum Wong',   'male',   '1934-03-03', 'Taishan',       '2020-01-15', '外公.'),
    ('00000000-0000-0000-0000-000000000014', v_tree, '吳金鳳', 'Kam-Fung Ng',    'female', '1936-04-04', 'Taishan',       null, '外婆.')
  on conflict (id) do nothing;

  insert into relationships (id, tree_id, person_a, person_b, type, ended, start_date, end_date) values
    ('20000000-0000-0000-0000-000000000001', v_tree, '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'marriage', false, '2018-06-16', null),
    ('20000000-0000-0000-0000-000000000002', v_tree, '00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000001', 'parent', false, null, null),
    ('20000000-0000-0000-0000-000000000003', v_tree, '00000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000001', 'parent', false, null, null),
    ('20000000-0000-0000-0000-000000000004', v_tree, '00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000003', 'parent', false, null, null),
    ('20000000-0000-0000-0000-000000000005', v_tree, '00000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000003', 'parent', false, null, null),
    ('20000000-0000-0000-0000-000000000006', v_tree, '00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000004', 'parent', false, null, null),
    ('20000000-0000-0000-0000-000000000007', v_tree, '00000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000004', 'parent', false, null, null),
    ('20000000-0000-0000-0000-000000000008', v_tree, '00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000006', 'marriage', false, '1985-01-01', null),
    ('20000000-0000-0000-0000-000000000009', v_tree, '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000005', 'parent', false, null, null),
    ('20000000-0000-0000-0000-00000000000a', v_tree, '00000000-0000-0000-0000-000000000012', '00000000-0000-0000-0000-000000000005', 'parent', false, null, null),
    ('20000000-0000-0000-0000-00000000000b', v_tree, '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000007', 'parent', false, null, null),
    ('20000000-0000-0000-0000-00000000000c', v_tree, '00000000-0000-0000-0000-000000000012', '00000000-0000-0000-0000-000000000007', 'parent', false, null, null),
    ('20000000-0000-0000-0000-00000000000d', v_tree, '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000009', 'parent', false, null, null),
    ('20000000-0000-0000-0000-00000000000e', v_tree, '00000000-0000-0000-0000-000000000012', '00000000-0000-0000-0000-000000000009', 'parent', false, null, null),
    ('20000000-0000-0000-0000-00000000000f', v_tree, '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000012', 'marriage', false, null, null),
    ('20000000-0000-0000-0000-000000000010', v_tree, '00000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000008', 'marriage', false, null, null),
    ('20000000-0000-0000-0000-000000000011', v_tree, '00000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-00000000000a', 'marriage', true, '1990-05-05', '2005-09-09'),
    ('20000000-0000-0000-0000-000000000012', v_tree, '00000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-00000000000b', 'parent', false, null, null),
    ('20000000-0000-0000-0000-000000000013', v_tree, '00000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-00000000000b', 'parent', false, null, null),
    ('20000000-0000-0000-0000-000000000014', v_tree, '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000c', 'parent', false, null, null),
    ('20000000-0000-0000-0000-000000000015', v_tree, '00000000-0000-0000-0000-000000000013', '00000000-0000-0000-0000-000000000006', 'parent', false, null, null),
    ('20000000-0000-0000-0000-000000000016', v_tree, '00000000-0000-0000-0000-000000000014', '00000000-0000-0000-0000-000000000006', 'parent', false, null, null),
    ('20000000-0000-0000-0000-000000000017', v_tree, '00000000-0000-0000-0000-000000000013', '00000000-0000-0000-0000-00000000000d', 'parent', false, null, null),
    ('20000000-0000-0000-0000-000000000018', v_tree, '00000000-0000-0000-0000-000000000014', '00000000-0000-0000-0000-00000000000d', 'parent', false, null, null),
    ('20000000-0000-0000-0000-000000000019', v_tree, '00000000-0000-0000-0000-000000000013', '00000000-0000-0000-0000-00000000000f', 'parent', false, null, null),
    ('20000000-0000-0000-0000-00000000001a', v_tree, '00000000-0000-0000-0000-000000000014', '00000000-0000-0000-0000-00000000000f', 'parent', false, null, null),
    ('20000000-0000-0000-0000-00000000001b', v_tree, '00000000-0000-0000-0000-000000000013', '00000000-0000-0000-0000-000000000014', 'marriage', false, null, null),
    ('20000000-0000-0000-0000-00000000001c', v_tree, '00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000e', 'marriage', false, null, null),
    ('20000000-0000-0000-0000-00000000001d', v_tree, '00000000-0000-0000-0000-00000000000f', '00000000-0000-0000-0000-000000000010', 'parent', false, null, null)
  on conflict (id) do nothing;

  -- Remarried widower: 爺爺's first wife died young (only the year is known, birth is a
  -- guess); he then married 奶奶. Exercises the middle-seat layout and "widowed" label.
  insert into people (id, tree_id, name_zh, name_en, gender, birth_date, birth_date_estimated, birth_place, death_date, death_date_precision, bio_short) values
    ('00000000-0000-0000-0000-000000000015', v_tree, '張玉蘭', 'Yuk-Lan Cheung', 'female', '1931-01-01', true,  'Taishan', '1953-01-01', 'year', '爺爺''s first wife.'),
    ('00000000-0000-0000-0000-000000000016', v_tree, '陳志光', 'Chi-Kwong Chen', 'male',   '1951-08-08', false, 'Taishan', null,         'day',  'Dad''s half-brother.')
  on conflict (id) do nothing;

  insert into relationships (id, tree_id, person_a, person_b, type, ended, start_date, end_date) values
    ('20000000-0000-0000-0000-00000000001e', v_tree, '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000015', 'marriage', false, '1950-01-01', null),
    ('20000000-0000-0000-0000-00000000001f', v_tree, '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000016', 'parent', false, null, null),
    ('20000000-0000-0000-0000-000000000020', v_tree, '00000000-0000-0000-0000-000000000015', '00000000-0000-0000-0000-000000000016', 'parent', false, null, null)
  on conflict (id) do nothing;
  -- 爺爺 and 奶奶 married after his first wife's death.
  update relationships set start_date = '1954-01-01'
    where id = '20000000-0000-0000-0000-00000000000f' and start_date is null;

  -- Point the owner's "me" at 陳偉明
  update tree_members set me_person_id = '00000000-0000-0000-0000-000000000001'
    where tree_id = v_tree and user_id = v_owner;
end $$;
