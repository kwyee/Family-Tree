import Papa from 'papaparse';
import type { Person, Relationship } from './types';
import { normalizeFacebookUrl } from './social';
import { isDatePrecision, parsePartialDate } from './partialDate';

const PEOPLE_COLUMNS = [
  'id',
  'name_en',
  'name_zh',
  'gender',
  'nicknames',
  'occupations',
  'phone',
  'email',
  'facebook',
  'birth_date',
  'birth_date_precision',
  'birth_date_estimated',
  'birth_place',
  'death_date',
  'death_date_precision',
  'death_place',
  'bio_short',
  'bio_md',
  'photo_path',
  'placeholder',
] as const;

const REL_COLUMNS = [
  'id',
  'person_a',
  'person_b',
  'type',
  'start_date',
  'ended',
  'end_date',
  'desc_short',
  'desc_md',
] as const;

export function peopleToCsv(people: Person[]): string {
  return Papa.unparse({
    fields: [...PEOPLE_COLUMNS],
    data: people.map((p) => [
      p.id,
      p.name_en,
      p.name_zh,
      p.gender ?? '',
      p.nicknames.join(';'),
      p.occupations.join(';'),
      p.phone,
      p.email,
      p.facebook_url,
      p.birth_date ?? '',
      p.birth_date_precision,
      p.birth_date_estimated ? 'true' : '',
      p.birth_place,
      p.death_date ?? '',
      p.death_date_precision,
      p.death_place,
      p.bio_short,
      p.bio_md,
      p.photo_path ?? '',
      p.placeholder ? 'true' : '',
    ]),
  });
}

export function relationshipsToCsv(rels: Relationship[]): string {
  return Papa.unparse({
    fields: [...REL_COLUMNS],
    data: rels.map((r) => [
      r.id,
      r.person_a,
      r.person_b,
      r.type,
      r.start_date ?? '',
      r.ended ? 'true' : 'false',
      r.end_date ?? '',
      r.desc_short,
      r.desc_md,
    ]),
  });
}

export interface ParsedImport {
  people: Partial<Person>[];
  relationships: Partial<Relationship>[];
  errors: string[];
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const nul = (s: string) => (s.trim() === '' ? null : s.trim());

export function parsePeopleCsv(csv: string, treeId: string): ParsedImport['people'] {
  const { data } = Papa.parse<Record<string, string>>(csv.trim(), {
    header: true,
    skipEmptyLines: true,
  });
  return data.map((row) => {
    // '1990' / '1990-05' set the precision themselves; an explicit column can coarsen
    // a full date. Unparseable text passes through so the DB rejects it, as before.
    const parse = (text: string | undefined, precision: string | undefined) => {
      const p = (precision ?? '').trim();
      return parsePartialDate(text ?? '', isDatePrecision(p) ? p : undefined);
    };
    const birth = parse(row.birth_date, row.birth_date_precision);
    const death = parse(row.death_date, row.death_date_precision);
    return {
      id: UUID_RE.test(row.id ?? '') ? row.id : crypto.randomUUID(),
      tree_id: treeId,
      name_en: row.name_en ?? '',
      name_zh: row.name_zh ?? '',
      gender: row.gender === 'male' || row.gender === 'female' ? row.gender : null,
      nicknames: (row.nicknames ?? '').split(';').map((s) => s.trim()).filter(Boolean),
      occupations: (row.occupations ?? '').split(';').map((s) => s.trim()).filter(Boolean),
      phone: row.phone ?? '',
      email: row.email ?? '',
      // invalid links are dropped rather than failing the whole import on the DB check
      facebook_url: normalizeFacebookUrl(row.facebook ?? '') ?? '',
      birth_date: birth === 'invalid' ? nul(row.birth_date ?? '') : (birth?.date ?? null),
      birth_date_precision: birth === 'invalid' || !birth ? 'day' : birth.precision,
      birth_date_estimated:
        !!nul(row.birth_date ?? '') && (row.birth_date_estimated ?? '').toLowerCase() === 'true',
      birth_place: row.birth_place ?? '',
      death_date: death === 'invalid' ? nul(row.death_date ?? '') : (death?.date ?? null),
      death_date_precision: death === 'invalid' || !death ? 'day' : death.precision,
      death_place: row.death_place ?? '',
      bio_short: (row.bio_short ?? '').slice(0, 140),
      bio_md: row.bio_md ?? '',
      photo_path: nul(row.photo_path ?? ''),
      placeholder: (row.placeholder ?? '').toLowerCase() === 'true',
    };
  });
}

export function parseRelationshipsCsv(
  csv: string,
  treeId: string,
  validPersonIds: Set<string>
): { rows: Partial<Relationship>[]; errors: string[] } {
  const { data } = Papa.parse<Record<string, string>>(csv.trim(), {
    header: true,
    skipEmptyLines: true,
  });
  const errors: string[] = [];
  const rows: Partial<Relationship>[] = [];
  data.forEach((row, i) => {
    const type = row.type as Relationship['type'];
    if (!['parent', 'adoptive_parent', 'marriage', 'partner'].includes(type)) {
      errors.push(`Row ${i + 2}: unknown type "${row.type}"`);
      return;
    }
    const { person_a, person_b } = row;
    if (!person_a || !person_b || !validPersonIds.has(person_a) || !validPersonIds.has(person_b)) {
      errors.push(`Row ${i + 2}: person_a/person_b not found in people.csv`);
      return;
    }
    rows.push({
      id: UUID_RE.test(row.id ?? '') ? row.id : crypto.randomUUID(),
      tree_id: treeId,
      person_a,
      person_b,
      type,
      start_date: nul(row.start_date ?? ''),
      ended: (row.ended ?? '').toLowerCase() === 'true',
      end_date: nul(row.end_date ?? ''),
      desc_short: (row.desc_short ?? '').slice(0, 140),
      desc_md: row.desc_md ?? '',
    });
  });
  return { rows, errors };
}

export function downloadText(filename: string, text: string) {
  const blob = new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
