import { describe, it, expect } from 'vitest';
import { computeLayout, NODE_W } from '../src/lib/layout';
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
