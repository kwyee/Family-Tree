import { describe, it, expect } from 'vitest';
import { buildFamilyGraph, computeLayout, foldUpSet, NODE_W } from '../src/lib/layout';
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
  death_place: '',
  bio_md: '',
  bio_short: '',
  created_at: '',
  updated_at: '',
});
const rel = (type: Relationship['type'], a: string, b: string, ended = false): Relationship => ({
  id: `r${seq++}`,
  tree_id: 't',
  person_a: a,
  person_b: b,
  type,
  start_date: null,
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

  it('keeps the viewer\'s side when a leaf folds away its own family', () => {
    expect([...foldUpSet(g2, 'sze', 'ming')].sort()).toEqual(['chau', 'shu']);
  });

  it('without a viewer, keeps the largest piece as the rest of the tree', () => {
    expect([...foldUpSet(g2, 'sze')].sort()).toEqual(['chau', 'shu']);
  });

  it('folds the rest when the viewer is inside the folded family', () => {
    // Viewer chau is folded away, so no piece is anchored by them and
    // the largest remaining piece (the Chens) stays.
    expect([...foldUpSet(g2, 'sze', 'chau')].sort()).toEqual(['chau', 'shu']);
  });
});
