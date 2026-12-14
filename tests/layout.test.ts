import { describe, it, expect } from 'vitest';
import { computeLayout, NODE_W, COUPLE_GAP, LABELLED_GAP } from '../src/lib/layout';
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
});
