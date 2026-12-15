import { describe, it, expect } from 'vitest';
import { buildGraph } from '../src/lib/kinship/graph';
import { computeHorizon } from '../src/lib/kinship/horizon';
import type { Person, Relationship } from '../src/lib/types';

let seq = 0;
const person = (id: string): Person => ({
  id,
  tree_id: 't',
  name_en: id,
  name_zh: '',
  gender: 'male',
  nicknames: [],
  occupations: [],
  phone: '',
  email: '',
  facebook_url: '',
  birth_date: null,
  birth_place: '',
  death_date: null,
  death_date_precision: 'day',
  birth_date_estimated: false,
  birth_date_precision: 'day',
  death_place: '',
  bio_md: '',
  bio_short: '',
  photo_path: null,
  placeholder: false,
  created_by: null,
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

// me → mom → aunt (mom's sister) → aunt's husband → HIS blood family.
// Also: my wife → her mom (in-law side), and a divorced uncle-by-marriage.
const ids = [
  'me', 'wife', 'wifeMom', 'wifeBro', 'wifeBroWife',
  'mom', 'gm',
  'aunt', 'auntHusb', 'cousin',
  'auntHusbDad', 'auntHusbBro', 'auntHusbBroSon',
  'aunt2', 'aunt2ExHusb',
  'stranger',
];
const people = ids.map(person);
const rels = [
  rel('marriage', 'me', 'wife'),
  rel('parent', 'wifeMom', 'wife'),
  rel('parent', 'wifeMom', 'wifeBro'),
  rel('marriage', 'wifeBro', 'wifeBroWife'),
  rel('parent', 'mom', 'me'),
  rel('parent', 'gm', 'mom'),
  rel('parent', 'gm', 'aunt'),
  rel('parent', 'gm', 'aunt2'),
  rel('marriage', 'aunt', 'auntHusb'),
  rel('parent', 'aunt', 'cousin'),
  rel('parent', 'auntHusb', 'cousin'),
  rel('parent', 'auntHusbDad', 'auntHusb'),
  rel('parent', 'auntHusbDad', 'auntHusbBro'),
  rel('parent', 'auntHusbBro', 'auntHusbBroSon'),
  rel('marriage', 'aunt2', 'aunt2ExHusb', true), // divorced
];

const g = buildGraph(people, rels);
const h = computeHorizon(g, 'me');

describe('computeHorizon', () => {
  it('includes my blood relatives and their spouses', () => {
    for (const id of ['me', 'mom', 'gm', 'aunt', 'cousin', 'auntHusb']) {
      expect(h.has(id), id).toBe(true);
    }
  });

  it('includes my own in-laws and their spouses', () => {
    for (const id of ['wife', 'wifeMom', 'wifeBro', 'wifeBroWife']) {
      expect(h.has(id), id).toBe(true);
    }
  });

  it("excludes the blood family of a relative's spouse", () => {
    for (const id of ['auntHusbDad', 'auntHusbBro', 'auntHusbBroSon']) {
      expect(h.has(id), id).toBe(false);
    }
  });

  it('keeps divorced spouses of blood relatives', () => {
    expect(h.has('aunt2ExHusb')).toBe(true);
  });

  it('excludes disconnected people', () => {
    expect(h.has('stranger')).toBe(false);
  });

  it('is symmetric at the boundary', () => {
    // auntHusbBro can't see me, and I can't see him.
    const theirs = computeHorizon(g, 'auntHusbBro');
    expect(theirs.has('me')).toBe(false);
    expect(theirs.has('aunt')).toBe(true); // his brother's wife (terminal spouse)
    expect(theirs.has('cousin')).toBe(true); // his blood nephew's... cousin is his brother's child = blood
  });
});
