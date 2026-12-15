import { describe, it, expect } from 'vitest';
import { buildFamilyGraph } from '../src/lib/layout';
import {
  addFold,
  canFold,
  foldSet,
  foldsHiding,
  parseFolds,
  sanitizeFolds,
  serializeFolds,
} from '../src/lib/folds';
import type { Person, Relationship } from '../src/lib/types';

const person = (id: string): Person => ({
  id, tree_id: 't', name_en: id, name_zh: '', gender: 'male', nicknames: [], occupations: [],
  photo_path: null, placeholder: false, created_by: null, phone: '', email: '', facebook_url: '',
  birth_date: null, birth_date_precision: 'day', birth_date_estimated: false, birth_place: '',
  death_date: null,
  death_date_precision: 'day', death_place: '', bio_md: '', bio_short: '',
  created_at: '', updated_at: '',
});
let seq = 0;
const rel = (type: Relationship['type'], a: string, b: string): Relationship => ({
  id: `r${seq++}`, tree_id: 't', person_a: a, person_b: b, type, start_date: null, ended: false,
  end_date: null, desc_short: '', desc_md: '', created_at: '',
});

// gf → dad (married mom) → me (married wife) → kid; dad → bro. loner has no family.
const g = buildFamilyGraph(
  ['gf', 'dad', 'mom', 'me', 'bro', 'wife', 'kid', 'loner'].map(person),
  [
    rel('parent', 'gf', 'dad'),
    rel('marriage', 'dad', 'mom'),
    rel('parent', 'dad', 'me'),
    rel('parent', 'mom', 'me'),
    rel('parent', 'dad', 'bro'),
    rel('marriage', 'me', 'wife'),
    rel('parent', 'me', 'kid'),
  ]
);

describe('folds', () => {
  it('a fold hides family of origin and descendants together', () => {
    expect([...foldSet(g, 'me')].sort()).toEqual(['bro', 'dad', 'gf', 'kid', 'mom']);
  });

  it('canFold is false only when there is no parent or child', () => {
    expect(canFold(g, 'me')).toBe(true);
    expect(canFold(g, 'gf')).toBe(true); // has a child
    expect(canFold(g, 'wife')).toBe(false); // spouse only
    expect(canFold(g, 'loner')).toBe(false);
  });

  it('addFold drops folds whose owner the new fold hides', () => {
    expect([...addFold(g, new Set(['dad']), 'me')]).toEqual(['me']);
    expect([...addFold(g, new Set(['loner']), 'me')].sort()).toEqual(['loner', 'me']);
  });

  it('sanitizeFolds drops unknown, unfoldable and already-hidden owners', () => {
    expect([...sanitizeFolds(g, ['ghost', 'wife', 'me', 'dad'])]).toEqual(['me']);
  });

  it('foldsHiding names every fold that hides someone', () => {
    const hiddenBy = new Map([
      ['a', new Set(['x', 'y'])],
      ['b', new Set(['y'])],
    ]);
    expect(foldsHiding(hiddenBy, 'y')).toEqual(['a', 'b']);
    expect(foldsHiding(hiddenBy, 'z')).toEqual([]);
  });

  it('round-trips storage and rejects malformed data', () => {
    expect(parseFolds(serializeFolds(['a', 'b']))).toEqual(['a', 'b']);
    expect(parseFolds(null)).toEqual([]);
    expect(parseFolds('not json')).toEqual([]);
    expect(parseFolds('{"v":2,"ids":["a"]}')).toEqual([]);
    expect(parseFolds('{"v":1,"ids":["a",3,null]}')).toEqual(['a']);
  });
});
