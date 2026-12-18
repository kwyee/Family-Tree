import { describe, it, expect } from 'vitest';
import { computeLayout } from '../src/lib/layout';
import {
  buildEdges,
  exBadges,
  type CoupleEdgeData,
  type ParentChildEdgeData,
} from '../src/lib/treeEdges';
import type { Person, Relationship } from '../src/lib/types';

const person = (
  id: string,
  birth: string,
  extra: Partial<Person> = {}
): Person => ({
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
  birth_date_estimated: false,
  birth_date_precision: 'day',
  birth_place: '',
  death_date: null,
  death_date_precision: 'day',
  death_place: '',
  bio_md: '',
  bio_short: '',
  created_at: '',
  updated_at: '',
  ...extra,
});
const rel = (
  id: string,
  type: Relationship['type'],
  a: string,
  b: string,
  extra: Partial<Relationship> = {}
): Relationship => ({
  id,
  tree_id: 't',
  person_a: a,
  person_b: b,
  type,
  start_date: null,
  ended: false,
  end_date: null,
  desc_short: '',
  desc_md: '',
  created_at: '',
  ...extra,
});

const edgesFor = (people: Person[], rels: Relationship[]) =>
  buildEdges(people, rels, computeLayout(people, rels, new Set()));
const couple = (edges: ReturnType<typeof edgesFor>, id: string): CoupleEdgeData =>
  edges.find((e) => e.id === id)!.data as CoupleEdgeData;

describe('buildEdges', () => {
  it('hangs a couple’s child from one union line, not one line per parent', () => {
    const people = [person('a', '1960-01-01'), person('b', '1962-01-01'), person('c', '1990-01-01')];
    const rels = [
      rel('m', 'marriage', 'a', 'b'),
      rel('pa', 'parent', 'a', 'c'),
      rel('pb', 'parent', 'b', 'c'),
    ];
    const edges = edgesFor(people, rels);
    const toChild = edges.filter((e) => e.target === 'c');
    expect(toChild).toHaveLength(1);
    expect(toChild[0]!.type).toBe('unionChild');
    expect(couple(edges, 'm').status).toBe('current');
    // plain couple's narrow gap carries no labels
    expect(couple(edges, 'm').labels).toEqual([]);
  });

  it('keeps per-parent lines when the parents are not a couple', () => {
    const people = [person('a', '1960-01-01'), person('b', '1962-01-01'), person('c', '1990-01-01')];
    const rels = [rel('pa', 'parent', 'a', 'c'), rel('pb', 'parent', 'b', 'c')];
    expect(edgesFor(people, rels).filter((e) => e.target === 'c')).toHaveLength(2);
  });

  it('raises one of two single parents\' runs when their children interleave', () => {
    // Cards placed by hand: p1's children sit either side of p2's, so their
    // horizontal runs overlap and would read as one family at the same height.
    const people = ['p1', 'p2', 'k1', 'k2', 'k3', 'k4', 'q'].map((id) => person(id, '1960-01-01'));
    const rels = [
      rel('a1', 'parent', 'p1', 'k1'),
      rel('a4', 'parent', 'p1', 'k4'),
      rel('b2', 'parent', 'p2', 'k2'),
      rel('b3', 'parent', 'p2', 'k3'),
      rel('c', 'parent', 'q', 'k1'), // q isn't p1's partner: k1 keeps one line per parent
    ];
    const at = (x: number, y: number) => ({ x, y });
    const positions = new Map([
      ['p1', at(0, 0)],
      ['p2', at(300, 0)],
      ['q', at(-600, 0)],
      ['k1', at(0, 236)],
      ['k2', at(250, 236)],
      ['k3', at(500, 236)],
      ['k4', at(750, 236)],
    ]);
    const edges = buildEdges(people, rels, { positions, unions: new Map() });
    const lift = (id: string): number => {
      const e = edges.find((x) => x.id === id)!;
      expect(e.type).toBe('parentChild');
      return (e.data as ParentChildEdgeData).lift;
    };
    expect(lift('a1')).toBe(lift('a4'));
    expect(lift('b2')).toBe(lift('b3'));
    expect(lift('a1')).not.toBe(lift('b2'));
    expect(lift('c')).toBe(0); // q's run is clear of the others
  });

  it('labels a divorce with both years', () => {
    const people = [person('a', '1960-01-01'), person('b', '1962-01-01', { gender: 'female' })];
    const rels = [
      rel('m', 'marriage', 'a', 'b', { ended: true, start_date: '1990-05-05', end_date: '2005-09-09' }),
    ];
    const d = couple(edgesFor(people, rels), 'm');
    expect(d.status).toBe('divorced');
    expect(d.labels).toEqual(['m. 1990', '离婚 div. 2005']);
  });

  it('marks widowed only when the survivor remarried', () => {
    const h = person('h', '1920-01-01');
    const w1 = person('w1', '1922-01-01', { gender: 'female', death_date: '1960-01-01', death_date_precision: 'year' });
    const w2 = person('w2', '1930-01-01', { gender: 'female' });
    const m1 = rel('m1', 'marriage', 'h', 'w1', { start_date: '1945-01-01' });
    const m2 = rel('m2', 'marriage', 'h', 'w2', { start_date: '1962-01-01' });

    const remarried = edgesFor([h, w1, w2], [m1, m2]);
    expect(couple(remarried, 'm1').status).toBe('widowed');
    expect(couple(remarried, 'm1').labels).toEqual(['m. 1945', 'widowed 1960']);
    expect(couple(remarried, 'm2').status).toBe('current');

    // Same death, no second marriage: an ordinary marriage line.
    expect(couple(edgesFor([h, w1], [m1]), 'm1').status).toBe('current');
  });

  it('widowed uses the first death when both spouses have died', () => {
    const h = person('h', '1920-01-01', { death_date: '1995-01-01' });
    const w1 = person('w1', '1922-01-01', { death_date: '1960-01-01' });
    const w2 = person('w2', '1930-01-01');
    const edges = edgesFor(
      [h, w1, w2],
      [rel('m1', 'marriage', 'h', 'w1'), rel('m2', 'marriage', 'h', 'w2')]
    );
    expect(couple(edges, 'm1').labels).toEqual(['widowed 1960']);
  });
});

describe('exBadges', () => {
  it('badges ex-partners who have no current marriage', () => {
    const h = person('h', '1960-01-01');
    const w1 = person('w1', '1962-01-01', { gender: 'female' });
    const w2 = person('w2', '1965-01-01', { gender: 'female' });
    const x = person('x', '1965-01-01', { gender: null });
    const badges = exBadges(
      [h, w1, w2, x],
      [
        rel('m1', 'marriage', 'h', 'w1', { ended: true }),
        rel('m2', 'marriage', 'h', 'w2'),
        rel('p', 'partner', 'w2', 'x', { ended: true }),
      ]
    );
    expect(badges.get('w1')).toBe('前妻');
    expect(badges.has('h')).toBe(false); // remarried
    expect(badges.has('w2')).toBe(false); // currently married
    expect(badges.get('x')).toBe('前任');
  });

  it('badges both sides of a divorce when neither remarried', () => {
    const badges = exBadges(
      [person('a', '1960-01-01'), person('b', '1962-01-01', { gender: 'female' })],
      [rel('m', 'marriage', 'a', 'b', { ended: true })]
    );
    expect(badges.get('a')).toBe('前夫');
    expect(badges.get('b')).toBe('前妻');
  });
});
