import { describe, it, expect } from 'vitest';
import {
  buildFamilyGraph,
  computeLayout,
  foldDownSet,
  foldUpSet,
  viewerChain,
  NODE_W,
  COUPLE_GAP,
  LABELLED_GAP,
} from '../src/lib/layout';
import type { Person, Relationship } from '../src/lib/types';

let seq = 0;
const person = (id: string, birth: string): Person => ({
  id,
  tree_id: 't',
  name_en: id,
  name_zh: '',
  gender: 'male',
  nicknames: [],
  occupations: [],
  photo_path: null,
  placeholder: false,
  created_by: null,
  phone: '',
  email: '',
  facebook_url: '',
  birth_date: birth,
  birth_place: '',
  death_date: null,
  death_date_precision: 'day',
  birth_date_estimated: false,
  birth_date_precision: 'day',
  death_place: '',
  bio_md: '',
  bio_short: '',
  created_at: '',
  updated_at: '',
});
const rel = (
  type: Relationship['type'],
  a: string,
  b: string,
  ended = false,
  start_date: string | null = null,
  id = `r${seq++}`
): Relationship => ({
  id,
  tree_id: 't',
  person_a: a,
  person_b: b,
  type,
  start_date,
  ended,
  end_date: null,
  desc_short: '',
  desc_md: '',
  created_at: '',
});

const people = [
  person('gf', '1930-01-01'),
  person('gm', '1932-01-01'),
  person('dad', '1960-01-01'),
  person('uncle', '1955-01-01'),
  person('mom', '1962-01-01'),
  person('me', '1990-01-01'),
  person('bro', '1988-01-01'),
  person('cousin', '1985-01-01'),
];
const rels = [
  rel('marriage', 'gf', 'gm'),
  rel('parent', 'gf', 'dad'),
  rel('parent', 'gm', 'dad'),
  rel('parent', 'gf', 'uncle'),
  rel('marriage', 'dad', 'mom'),
  rel('parent', 'dad', 'me'),
  rel('parent', 'mom', 'me'),
  rel('parent', 'dad', 'bro'),
  rel('parent', 'uncle', 'cousin'),
];

describe('computeLayout', () => {
  it('positions everyone with finite coordinates', () => {
    const { positions, hidden } = computeLayout(people, rels, new Set());
    expect(hidden.size).toBe(0);
    for (const p of people) {
      const pos = positions.get(p.id);
      expect(pos, p.id).toBeDefined();
      expect(Number.isFinite(pos!.x)).toBe(true);
      expect(Number.isFinite(pos!.y)).toBe(true);
    }
  });

  it('stacks generations top-down and keeps spouses on the same row', () => {
    const { positions } = computeLayout(people, rels, new Set());
    const y = (id: string) => positions.get(id)!.y;
    expect(y('gf')).toBeLessThan(y('dad'));
    expect(y('dad')).toBeLessThan(y('me'));
    expect(y('gf')).toBe(y('gm'));
    expect(y('dad')).toBe(y('mom'));
    expect(y('me')).toBe(y('cousin'));
  });

  it('does not overlap nodes within a generation', () => {
    const { positions } = computeLayout(people, rels, new Set());
    const rows = new Map<number, number[]>();
    for (const { x, y } of positions.values()) rows.set(y, [...(rows.get(y) ?? []), x]);
    for (const xs of rows.values()) {
      xs.sort((a, b) => a - b);
      // NaN (a missing neighbour) fails the comparison rather than passing silently.
      xs.slice(1).forEach((x, i) => expect(x - (xs[i] ?? NaN)).toBeGreaterThanOrEqual(NODE_W));
    }
  });

  it('collapse hides descendants and their spouses', () => {
    const { positions, hidden } = computeLayout(people, rels, new Set(['gf']));
    expect(hidden.has('dad')).toBe(true);
    expect(hidden.has('mom')).toBe(true); // spouse of hidden descendant
    expect(hidden.has('me')).toBe(true);
    expect(hidden.has('cousin')).toBe(true);
    expect(positions.has('gf')).toBe(true);
    expect(positions.has('gm')).toBe(true);
    expect(positions.has('dad')).toBe(false);
  });
});

describe('fold up (family of origin)', () => {
  // Ken (kdad+kmom's son) married Mei (mdad+mmom's daughter, mgf's granddaughter).
  // Mei's sister Lin married Ken's brother Tom. Mei's brother Hao married Hwife,
  // whose father Hwp is also on record.
  const fam = [
    'kdad', 'kmom', 'ken', 'tom', 'mgf', 'mdad', 'mmom', 'mei', 'lin', 'hao',
    'hwife', 'hwp', 'hk', 'jia', 'jspouse', 'lt',
  ].map((id, i) => person(id, `19${String(10 + i * 5).padStart(2, '0')}-01-01`));
  const famRels = [
    rel('marriage', 'kdad', 'kmom'),
    rel('parent', 'kdad', 'ken'),
    rel('parent', 'kmom', 'ken'),
    rel('parent', 'kdad', 'tom'),
    rel('parent', 'mgf', 'mdad'),
    rel('marriage', 'mdad', 'mmom'),
    ...['mei', 'lin', 'hao'].flatMap((c) => [rel('parent', 'mdad', c), rel('parent', 'mmom', c)]),
    rel('marriage', 'ken', 'mei'),
    rel('parent', 'ken', 'jia'),
    rel('parent', 'mei', 'jia'),
    rel('marriage', 'jia', 'jspouse'),
    rel('marriage', 'lin', 'tom'),
    rel('parent', 'lin', 'lt'),
    rel('parent', 'tom', 'lt'),
    rel('marriage', 'hao', 'hwife'),
    rel('parent', 'hwp', 'hwife'),
    rel('parent', 'hao', 'hk'),
  ];
  const g = buildFamilyGraph(fam, famRels);
  const sorted = (s: Set<string>): string[] => [...s].sort();

  it('hides ancestors, siblings and stranded in-laws, keeping the sister linked elsewhere', () => {
    expect(sorted(foldUpSet(g, 'mei'))).toEqual(
      ['hao', 'hk', 'hwife', 'hwp', 'mdad', 'mgf', 'mmom'].sort()
    );
  });

  it('never hides the person, their spouse or their descendants', () => {
    const set = foldUpSet(g, 'mei');
    for (const id of ['mei', 'ken', 'jia', 'jspouse']) expect(set.has(id), id).toBe(false);
  });

  it('keeps the linked sister, her husband and their child, but folds her parents', () => {
    const set = foldUpSet(g, 'mei');
    for (const id of ['lin', 'tom', 'lt']) expect(set.has(id), id).toBe(false);
    expect(set.has('mdad')).toBe(true);
  });

  it('is empty for someone with no parents on record', () => {
    expect(foldUpSet(g, 'kdad').size).toBe(0);
    expect(foldUpSet(g, 'hwp').size).toBe(0);
  });

  it('folds everyone but me in the base fixture', () => {
    const set = foldUpSet(buildFamilyGraph(people, rels), 'me');
    expect(sorted(set)).toEqual(['bro', 'cousin', 'dad', 'gf', 'gm', 'mom', 'uncle']);
  });

  it('computeLayout drops folded people and reports them per owner', () => {
    const { positions, hidden, hiddenBy } = computeLayout(fam, famRels, new Set(), new Set(['mei']));
    expect(positions.has('mdad')).toBe(false);
    expect(positions.has('lin')).toBe(true);
    expect(hidden.has('hwp')).toBe(true);
    expect(hiddenBy.get('mei')?.size).toBe(7);
  });

  it('counts both directions when a person is folded up and collapsed down', () => {
    const { hiddenBy } = computeLayout(fam, famRels, new Set(['mei']), new Set(['mei']));
    // 7 family of origin + jia and her spouse
    expect(hiddenBy.get('mei')?.size).toBe(9);
  });

  it('hides a collapsed person who sits inside someone else\'s upward fold', () => {
    const { hidden } = computeLayout(fam, famRels, new Set(['hao']), new Set(['mei']));
    expect(hidden.has('hao')).toBe(true);
  });
});

describe('fold up splitting the tree', () => {
  // Leaf niece Sze (no spouse, no children) whose aunt Wah married into the
  // big Chen family where the viewer, Ming, lives.
  const ps = ['shu', 'chau', 'wah', 'sze', 'pak', 'ho', 'ming', 'ming2'].map((id) =>
    person(id, '1950-01-01')
  );
  const rs = [
    rel('parent', 'shu', 'chau'),
    rel('parent', 'shu', 'wah'),
    rel('parent', 'chau', 'sze'),
    rel('parent', 'pak', 'ho'),
    rel('marriage', 'ho', 'wah'),
    rel('parent', 'ho', 'ming'),
    rel('parent', 'wah', 'ming'),
    rel('parent', 'ho', 'ming2'),
  ];
  const g2 = buildFamilyGraph(ps, rs);

  it('keeps the line to a viewer on the far side, so the fold bridges instead of stranding', () => {
    // sze → chau → shu → wah → ming: everyone the fold hid is on that line.
    expect([...foldUpSet(g2, 'sze', 'ming')].sort()).toEqual([]);
  });

  it('without a viewer, keeps the largest piece as the rest of the tree', () => {
    expect([...foldUpSet(g2, 'sze')].sort()).toEqual(['chau', 'shu']);
  });

  it('keeps a viewer inside the folded family and folds the rest', () => {
    // Viewer chau stays as sze's line; the largest other piece (the Chens) stays too.
    expect([...foldUpSet(g2, 'sze', 'chau')].sort()).toEqual(['shu']);
  });
});

describe('folds keep the viewer\'s line', () => {
  const sorted = (s: Set<string>): string[] => [...s].sort();
  const base = buildFamilyGraph(people, rels);

  it('collapsing an ancestor keeps the line down to the viewer, with both parents', () => {
    // gf → dad → me; mom comes along as me's other parent.
    expect(sorted(foldDownSet(base, 'gf', 'me'))).toEqual(['bro', 'cousin', 'uncle']);
    expect(sorted(foldDownSet(base, 'gf'))).toEqual(
      ['bro', 'cousin', 'dad', 'me', 'mom', 'uncle']
    );
  });

  it('folding up keeps the line across to a cousin, grandparents as a couple', () => {
    // me → dad → gf → uncle → cousin, plus mom and gm as the other parents.
    expect(sorted(foldUpSet(base, 'me', 'cousin'))).toEqual(['bro']);
  });

  it('changes nothing when the viewer is outside the fold', () => {
    // gf reaches dad without crossing anyone dad's collapse hides.
    expect(sorted(foldDownSet(base, 'dad', 'gf'))).toEqual(['bro', 'me']);
    expect(viewerChain(base, 'gf', 'gf', new Set(['dad']))).toEqual(new Set());
  });

  it('computeLayout shows the line and counts only who is really hidden', () => {
    const { hidden, hiddenBy } = computeLayout(people, rels, new Set(['gf']), new Set(['gf']), 'me');
    for (const id of ['dad', 'mom', 'me']) expect(hidden.has(id), id).toBe(false);
    expect(sorted(hiddenBy.get('gf') ?? new Set())).toEqual(['bro', 'cousin', 'uncle']);
  });

  it('keeps the viewer\'s current spouse but not an ex', () => {
    const ps = [...people, person('wife', '1991-01-01'), person('ex', '1989-01-01')];
    const rs = [...rels, rel('marriage', 'me', 'wife'), rel('marriage', 'me', 'ex', true)];
    const g4 = buildFamilyGraph(ps, rs);
    expect(sorted(foldDownSet(g4, 'gf', 'me'))).toEqual(['bro', 'cousin', 'ex', 'uncle']);
    const { hidden } = computeLayout(ps, rs, new Set(['gf']), new Set(['gf']), 'me');
    expect(hidden.has('wife')).toBe(false);
    expect(hidden.has('ex')).toBe(true);
  });

  it('breaks a tie between equal lines toward the father\'s side', () => {
    // Double cousin dc: dad's sister aunt married mom's brother muncle.
    const female = (id: string): Person => ({ ...person(id, '1950-01-01'), gender: 'female' });
    const male = (id: string): Person => person(id, '1950-01-01');
    // mom listed before dad, so the tie isn't won by record order.
    const ps = [
      male('gf'), female('gm'), male('mgf'), female('mgm'), female('mom'), male('dad'),
      female('aunt'), male('muncle'), male('me'), male('dc'),
    ];
    const rs = [
      rel('marriage', 'gf', 'gm'),
      rel('marriage', 'mgf', 'mgm'),
      ...['dad', 'aunt'].flatMap((c) => [rel('parent', 'gf', c), rel('parent', 'gm', c)]),
      ...['mom', 'muncle'].flatMap((c) => [rel('parent', 'mgm', c), rel('parent', 'mgf', c)]),
      rel('marriage', 'dad', 'mom'),
      rel('parent', 'mom', 'me'),
      rel('parent', 'dad', 'me'),
      rel('marriage', 'aunt', 'muncle'),
      rel('parent', 'muncle', 'dc'),
      rel('parent', 'aunt', 'dc'),
    ];
    const g3 = buildFamilyGraph(ps, rs);
    // me → dad → gf → aunt → dc; mom's parents stay folded.
    expect(sorted(viewerChain(g3, 'me', 'dc', new Set(ps.map((p) => p.id))))).toEqual(
      ['aunt', 'dad', 'dc', 'gf', 'gm', 'mom', 'muncle']
    );
  });
});

describe('spouse rows', () => {
  const xOf = (r: ReturnType<typeof computeLayout>, id: string) => r.positions.get(id)!.x;
  const order = (r: ReturnType<typeof computeLayout>, ids: string[]) =>
    [...ids].sort((a, b) => xOf(r, a) - xOf(r, b));

  it('plain couple sits COUPLE_GAP apart with the union point between them', () => {
    const r = computeLayout(
      [person('a', '1960-01-01'), person('b', '1962-01-01')],
      [rel('marriage', 'a', 'b', false, null, 'm')],
      new Set()
    );
    expect(xOf(r, 'b') - xOf(r, 'a')).toBe(NODE_W + COUPLE_GAP);
    expect(r.unions.get('m')).toEqual({
      x: xOf(r, 'a') + NODE_W + COUPLE_GAP / 2,
      y: r.positions.get('a')!.y + 48,
      adjacent: true,
    });
  });

  it('divorced couple gets the wide, labelled gap', () => {
    const r = computeLayout(
      [person('a', '1960-01-01'), person('b', '1962-01-01')],
      [rel('marriage', 'a', 'b', true)],
      new Set()
    );
    expect(xOf(r, 'b') - xOf(r, 'a')).toBe(NODE_W + LABELLED_GAP);
  });

  it('remarried widower sits between his wives, children under each marriage', () => {
    // First wife is the younger, so birth order alone would put her last.
    const people = [
      person('h', '1920-01-01'),
      person('w1', '1931-01-01'),
      person('w2', '1925-01-01'),
      person('k1', '1950-01-01'),
      person('k2', '1965-01-01'),
    ];
    const rels = [
      rel('marriage', 'h', 'w1', false, '1945-01-01', 'm1'),
      rel('marriage', 'h', 'w2', false, '1962-01-01', 'm2'),
      rel('parent', 'h', 'k1'),
      rel('parent', 'w1', 'k1'),
      rel('parent', 'h', 'k2'),
      rel('parent', 'w2', 'k2'),
    ];
    const r = computeLayout(people, rels, new Set());
    expect(order(r, ['h', 'w1', 'w2'])).toEqual(['w1', 'h', 'w2']);
    const u1 = r.unions.get('m1')!;
    const u2 = r.unions.get('m2')!;
    expect(u1.adjacent && u2.adjacent).toBe(true);
    expect(u1.x).toBeLessThan(xOf(r, 'h'));
    expect(u2.x).toBeGreaterThan(xOf(r, 'h') + NODE_W);
    // each child is centred under its own marriage's union point
    expect(xOf(r, 'k1') + NODE_W / 2).toBeCloseTo(u1.x, 0);
    expect(xOf(r, 'k2') + NODE_W / 2).toBeCloseTo(u2.x, 0);
  });

  it('chains remarriages left to right', () => {
    // h0 – w – h: the widow w married h0 first, then h.
    const r = computeLayout(
      [person('h0', '1915-01-01'), person('w', '1920-01-01'), person('h', '1918-01-01')],
      [rel('marriage', 'h0', 'w', false, '1940-01-01'), rel('marriage', 'w', 'h', false, '1960-01-01')],
      new Set()
    );
    expect(order(r, ['h0', 'w', 'h'])).toEqual(['h0', 'w', 'h']);
  });

  it('third marriage: union point sits beside the farther spouse', () => {
    const r = computeLayout(
      [person('h', '1920-01-01'), person('a', '1922-01-01'), person('b', '1924-01-01'), person('c', '1926-01-01')],
      [
        rel('marriage', 'h', 'c', false, '1970-01-01', 'mc'),
        rel('marriage', 'h', 'a', false, '1940-01-01', 'ma'),
        rel('marriage', 'h', 'b', false, '1955-01-01', 'mb'),
      ],
      new Set()
    );
    expect(order(r, ['h', 'a', 'b', 'c'])).toEqual(['a', 'h', 'b', 'c']);
    const uc = r.unions.get('mc')!;
    expect(uc.adjacent).toBe(false);
    expect(uc.x).toBeGreaterThan(xOf(r, 'b') + NODE_W);
    expect(uc.x).toBeLessThan(xOf(r, 'c'));
  });

  // Two single mothers' families joined by one marriage (Chens on one side, Hsus on
  // the other). Each spouse must sit on their own family's side, whichever one the
  // ids or birth dates would have put first, so the two families' lines don't cross.
  it.each([
    ['hsu', 'chen'],
    ['chen', 'hsu'],
  ])('couple turns to face each spouse\'s own family (%s first by id)', (first, second) => {
    const husband = `${first === 'hsu' ? 'a' : 'b'}_david`;
    const wife = `${second === 'chen' ? 'b' : 'a'}_tina`;
    const people = [
      person('popo', '1920-01-01'),
      person('nainai', '1920-01-01'),
      person('peter', '1945-01-01'),
      person('ahyi', '1946-01-01'),
      person(wife, '1947-01-01'),
      person(husband, '1947-01-01'),
      person('stacy', '1950-01-01'),
      person('chiente', '1967-01-01'),
    ];
    const rels = [
      ...['peter', 'ahyi', wife].map((c) => rel('parent', 'popo', c)),
      ...[husband, 'stacy', 'chiente'].map((c) => rel('parent', 'nainai', c)),
      rel('marriage', husband, wife),
    ];
    const r = computeLayout(people, rels, new Set());
    const chens = ['peter', 'ahyi', wife];
    const hsus = [husband, 'stacy', 'chiente'];
    const chenSpan = chens.map((id) => xOf(r, id));
    const hsuSpan = hsus.map((id) => xOf(r, id));
    // The families don't interleave: all Chens on one side, all Hsus on the other.
    const chensLeft = Math.max(...chenSpan) < Math.min(...hsuSpan);
    const hsusLeft = Math.max(...hsuSpan) < Math.min(...chenSpan);
    expect(chensLeft || hsusLeft).toBe(true);
  });
});
