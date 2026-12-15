import { describe, it, expect } from 'vitest';
import { buildGraph } from '../src/lib/kinship/graph';
import {
  computeHonorifics,
  fillHonorificForms,
  shortenHonorifics,
  applyHonorificOverride,
  toHonorific,
} from '../src/lib/kinship/honorific';
import { MANDARIN_SHORT, CANTONESE_SHORT } from '../src/lib/kinship/short';
import { formatHonorific } from '../src/lib/format';
import { englishKinship } from '../src/lib/kinship/english';
import type { Person, Relationship } from '../src/lib/types';

let seq = 0;
function person(id: string, gender: 'male' | 'female', birth: string | null): Person {
  return {
    id,
    tree_id: 't',
    name_en: id,
    name_zh: '',
    gender,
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
  };
}
function rel(type: Relationship['type'], a: string, b: string, ended = false): Relationship {
  return {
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
  };
}

// 4-generation fixture family, "me" is a man born 1990.
const people: Person[] = [
  person('me', 'male', '1990-01-01'),
  person('wife', 'female', '1991-01-01'),
  person('bro', 'male', '1988-01-01'), // older brother
  person('sis', 'female', '1993-01-01'), // younger sister
  person('broSon', 'male', '2015-01-01'),
  person('sisSon', 'male', '2016-01-01'),
  person('dad', 'male', '1960-01-01'),
  person('mom', 'female', '1962-01-01'),
  person('uncleP', 'male', '1955-01-01'), // dad's older brother 伯父
  person('unclePwife', 'female', '1957-01-01'),
  person('auntP', 'female', '1965-01-01'), // dad's younger sister 姑姑
  person('auntPhusb', 'male', '1963-01-01'),
  person('cousinP', 'male', '1985-01-01'), // 堂哥
  person('cousinPdau', 'female', '2012-01-01'), // cousin's daughter
  person('uncleM', 'male', '1958-01-01'), // mom's older brother 舅舅
  person('uncleMwife', 'female', '1959-01-01'), // 舅妈
  person('auntM', 'female', '1966-01-01'), // mom's younger sister
  person('cousinM', 'female', '1992-01-01'), // 表妹
  person('gfP', 'male', '1930-01-01'),
  person('gmP', 'female', '1932-01-01'),
  person('gfM', 'male', '1934-01-01'),
  person('gmM', 'female', '1936-01-01'),
  person('ggfP', 'male', '1905-01-01'),
  person('wifeMom', 'female', '1965-01-01'),
  person('dadWife2', 'female', '1970-01-01'), // dad's second wife — NOT my mother
  person('auntPhusbDad', 'male', '1935-01-01'), // aunt's husband's father
];

const rels: Relationship[] = [
  rel('marriage', 'me', 'wife'),
  rel('parent', 'dad', 'me'),
  rel('parent', 'mom', 'me'),
  rel('parent', 'dad', 'bro'),
  rel('parent', 'mom', 'bro'),
  rel('parent', 'dad', 'sis'),
  rel('parent', 'mom', 'sis'),
  rel('parent', 'bro', 'broSon'),
  rel('parent', 'sis', 'sisSon'),
  rel('marriage', 'dad', 'mom'),
  rel('parent', 'gfP', 'dad'),
  rel('parent', 'gmP', 'dad'),
  rel('parent', 'gfP', 'uncleP'),
  rel('parent', 'gmP', 'uncleP'),
  rel('parent', 'gfP', 'auntP'),
  rel('parent', 'gmP', 'auntP'),
  rel('marriage', 'gfP', 'gmP'),
  rel('marriage', 'uncleP', 'unclePwife'),
  rel('marriage', 'auntP', 'auntPhusb', true), // divorced
  rel('parent', 'uncleP', 'cousinP'),
  rel('parent', 'unclePwife', 'cousinP'),
  rel('parent', 'cousinP', 'cousinPdau'),
  rel('parent', 'gfM', 'mom'),
  rel('parent', 'gmM', 'mom'),
  rel('parent', 'gfM', 'uncleM'),
  rel('parent', 'gfM', 'auntM'),
  rel('marriage', 'gfM', 'gmM'),
  rel('marriage', 'uncleM', 'uncleMwife'),
  rel('parent', 'auntM', 'cousinM'),
  rel('parent', 'ggfP', 'gfP'),
  rel('parent', 'wifeMom', 'wife'),
  rel('marriage', 'dad', 'dadWife2'),
  rel('parent', 'auntPhusbDad', 'auntPhusb'),
];

const g = buildGraph(people, rels);

function zh(target: string): string[] {
  return computeHonorifics(g, 'me', target).map((h) => h.simplified);
}

describe('Chinese honorifics from "me"', () => {
  it('immediate family', () => {
    expect(zh('dad')).toContain('爸爸');
    expect(zh('mom')).toContain('妈妈');
    expect(zh('bro')).toEqual(['哥哥']);
    expect(zh('sis')).toEqual(['妹妹']);
    expect(zh('wife')).toContain('老婆');
  });

  it('grandparents distinguish paternal vs maternal', () => {
    expect(zh('gfP')).toContain('爷爷');
    expect(zh('gmP')).toContain('奶奶');
    expect(zh('gfM')).toContain('外公');
    expect(zh('gmM')).toContain('外婆');
    expect(zh('ggfP')).toContain('曾祖父');
  });

  it('aunts and uncles', () => {
    expect(zh('uncleP')).toContain('伯父');
    expect(zh('auntP')[0]).toMatch(/姑/);
    expect(zh('uncleM')[0]).toMatch(/舅/); // 大舅 (mom's older brother)
    expect(zh('uncleMwife')[0]).toMatch(/舅妈|舅母/);
    expect(zh('auntM')[0]).toMatch(/姨/);
    expect(zh('auntPhusb')[0]).toMatch(/姑丈|姑父/);
  });

  it('cousins use 堂/表 and age', () => {
    expect(zh('cousinP')).toEqual(['堂哥']);
    expect(zh('cousinM')[0]).toMatch(/[表姨]妹/); // 姨(表)妹: maternal aunt's younger daughter
  });

  it('nephews distinguish brother vs sister side', () => {
    expect(zh('broSon')[0]).toMatch(/侄/);
    expect(zh('sisSon')[0]).toMatch(/外甥/);
  });

  it('in-laws through spouse', () => {
    expect(zh('wifeMom')).toContain('岳母');
  });

  it("a parent's spouse who is not my parent is 继母/继父, never 妈妈", () => {
    expect(zh('dadWife2')).toEqual(['继母']);
    expect(zh('mom')).toContain('妈妈'); // the real mother is unaffected
  });

  it('override form auto-fill derives script + romanizations from one hanzi form', () => {
    const fromTrad = fillHonorificForms({ traditional: '阿公' });
    expect(fromTrad.simplified).toBe('阿公');
    expect(fromTrad.pinyin.replace(/\s/g, '')).toBe('āgōng');
    expect(fromTrad.jyutping).toBe('aa3 gung1');
    const fromSimp = fillHonorificForms({ simplified: '外婆' });
    expect(fromSimp.traditional).toBe('外婆');
    expect(fromSimp.jyutping).toBe('ngoi6 po4');
  });

  it('Cantonese mode uses 广东话 terms with jyutping', () => {
    const zhHK = (target: string) =>
      computeHonorifics(g, 'me', target, undefined, true).map((h) => h.traditional);
    expect(zhHK('gfP')[0]).toBe('阿爺');
    expect(zhHK('gmP')[0]).toBe('阿嫲');
    expect(zhHK('gfM')[0]).toBe('阿公');
    expect(zhHK('gmM')[0]).toBe('阿婆');
    expect(zhHK('uncleM')[0]).toBe('舅父');
    const h = computeHonorifics(g, 'me', 'gfP', undefined, true)[0];
    expect(h?.pinyin).toBe('aa3 je4'); // jyutping, not pinyin
  });

  it('traditional + pinyin renderings', () => {
    const h = computeHonorifics(g, 'me', 'gfM')[0];
    expect(h?.traditional).toBe('外公');
    expect(h?.pinyin.replace(/\s/g, '')).toBe('wàigōng');
    const h2 = computeHonorifics(g, 'me', 'cousinP')[0];
    expect(h2?.traditional).toBe('堂哥');
  });
});

describe('siblings linked via a genderless placeholder parent', () => {
  const ph = { ...person('ph', 'male', null), gender: null, placeholder: true };
  const g2 = buildGraph(
    [person('a', 'male', '1990-01-01'), person('b', 'female', '1993-01-01'), ph],
    [rel('parent', 'ph', 'a'), rel('parent', 'ph', 'b')]
  );

  it('sibling honorifics work (parent hop is collapsed, its gender unused)', () => {
    expect(computeHonorifics(g2, 'a', 'b').map((h) => h.simplified)).toEqual(['妹妹']);
    expect(computeHonorifics(g2, 'b', 'a').map((h) => h.simplified)).toEqual(['哥哥']);
    expect(englishKinship(g2, 'a', 'b')).toBe('sister');
  });

  it('the placeholder itself gets no honorific while its gender is unknown', () => {
    expect(computeHonorifics(g2, 'a', 'ph')).toEqual([]);
  });
});

describe('older/younger with year-only birth dates', () => {
  const at = (p: Person, birth_date_precision: Person['birth_date_precision']): Person => ({
    ...p,
    birth_date_precision,
  });
  const zhOf = (g2: ReturnType<typeof buildGraph>, me: string, t: string) =>
    computeHonorifics(g2, me, t).map((h) => h.simplified);
  const siblings = (bro: Person) =>
    buildGraph(
      [person('dad', 'male', '1960-01-01'), person('me', 'male', '1990-05-03'), bro],
      [rel('parent', 'dad', 'me'), rel('parent', 'dad', bro.id)]
    );

  it('a different year still decides it', () => {
    const g2 = siblings(at(person('bro', 'male', '1988-01-01'), 'year'));
    expect(zhOf(g2, 'me', 'bro')).toEqual(['哥哥']);
    expect(zhOf(g2, 'bro', 'me')).toEqual(['弟弟']);
  });

  it('the same year is not read as Jan 1 (would wrongly make him older)', () => {
    const g2 = siblings(at(person('bro', 'male', '1990-01-01'), 'year'));
    expect(zhOf(g2, 'me', 'bro').sort()).toEqual(['哥哥', '弟弟'].sort());
  });

  it('same month at month precision is undecided, a different month decides', () => {
    expect(zhOf(siblings(at(person('bro', 'male', '1990-05-01'), 'month')), 'me', 'bro').sort())
      .toEqual(['哥哥', '弟弟'].sort());
    expect(zhOf(siblings(at(person('bro', 'male', '1990-03-01'), 'month')), 'me', 'bro'))
      .toEqual(['哥哥']);
  });

  it('cousins: same year-only birth year leaves both 堂哥 and 堂弟', () => {
    const cousins = (cousin: Person) =>
      buildGraph(
        [
          person('gf', 'male', '1930-01-01'),
          person('dad', 'male', '1960-01-01'),
          person('uncle', 'male', '1955-01-01'),
          person('me', 'male', '1990-05-03'),
          cousin,
        ],
        [
          rel('parent', 'gf', 'dad'),
          rel('parent', 'gf', 'uncle'),
          rel('parent', 'dad', 'me'),
          rel('parent', 'uncle', cousin.id),
        ]
      );
    const same = zhOf(cousins(at(person('cousin', 'male', '1990-01-01'), 'year')), 'me', 'cousin');
    expect(same).toEqual(expect.arrayContaining(['堂哥', '堂弟']));
    expect(zhOf(cousins(at(person('cousin', 'male', '1985-01-01'), 'year')), 'me', 'cousin'))
      .toEqual(['堂哥']);
  });
});

describe('English kinship phrasing', () => {
  const en = (t: string) => englishKinship(g, 'me', t);

  it('direct line and siblings', () => {
    expect(en('dad')).toBe('father');
    expect(en('gfM')).toBe('grandfather');
    expect(en('ggfP')).toBe('great-grandfather');
    expect(en('bro')).toBe('brother');
  });

  it('aunts, uncles, nephews', () => {
    expect(en('uncleP')).toBe('uncle');
    expect(en('auntM')).toBe('aunt');
    expect(en('broSon')).toBe('nephew');
  });

  it('cousins and removed', () => {
    expect(en('cousinP')).toBe('first cousin');
    expect(en('cousinM')).toBe('first cousin');
    expect(en('cousinPdau')).toBe('first cousin once removed');
  });

  it('affinal phrasing', () => {
    expect(en('unclePwife')).toBe("uncle's wife");
    expect(en('wifeMom')).toBe("wife's mother");
  });

  it('own spouse is "your wife/husband", not "wife\'s you"', () => {
    expect(en('wife')).toBe('your wife');
    expect(englishKinship(g, 'wife', 'me')).toBe('your husband');
  });

  it('multi-hop affinal chains compose', () => {
    expect(en('dadWife2')).toBe("father's wife");
    expect(en('auntPhusbDad')).toBe("aunt's husband's father");
  });
});

describe('short titles (follow the Off the Great Wall trees per language)', () => {
  const short = (target: string, cantonese = false) =>
    shortenHonorifics(computeHonorifics(g, 'me', target, undefined, cantonese), cantonese);
  const zhShort = (target: string) => short(target).map((h) => h.simplified);
  const hkShort = (target: string) => short(target, true).map((h) => h.traditional);

  it('Mandarin drops 大/小 prefixes and uses everyday words', () => {
    expect(zhShort('uncleM')).toEqual(['舅舅']); // 大舅
    expect(zhShort('uncleMwife')).toEqual(['舅母']); // 大舅妈
    expect(zhShort('auntM')).toEqual(['阿姨']); // 小姨
    expect(zhShort('auntP')).toEqual(['姑姑']); // 小姑
    expect(zhShort('uncleP')).toEqual(['伯伯']); // 伯父
    expect(zhShort('gfM')).toEqual(['公公']); // 外公
    expect(zhShort('cousinM')).toEqual(['表妹']); // 姨妹
    expect(zhShort('cousinP')).toEqual(['堂兄']); // 堂哥
  });

  it('Cantonese uses its own colloquial words', () => {
    expect(hkShort('gfP')).toEqual(['爺爺']); // 阿爺
    expect(hkShort('gmP')).toEqual(['嫲嫲']); // 阿嫲
    expect(hkShort('gfM')).toEqual(['公公']); // 阿公
    expect(hkShort('ggfP')).toEqual(['太爺']); // 太公
    expect(hkShort('uncleP')).toEqual(['伯父']); // 伯伯 — the opposite way from Mandarin
    expect(hkShort('uncleM')).toEqual(['舅父']); // unchanged
    expect(hkShort('uncleMwife')).toEqual(['舅母']); // 大舅妈
    expect(hkShort('wifeMom')).toEqual(['外母']); // 岳母
    expect(hkShort('cousinM')).toEqual(['表妹']); // 姨妹
  });

  it("dad's sister's children: 姑表哥 in Mandarin, 表哥 in Cantonese", () => {
    const people2 = [
      person('me', 'male', '1990-01-01'),
      person('dad', 'male', '1960-01-01'),
      person('gf', 'male', '1930-01-01'),
      person('aunt', 'female', '1958-01-01'),
      person('cousin', 'male', '1985-01-01'),
    ];
    const g2 = buildGraph(people2, [
      rel('parent', 'dad', 'me'),
      rel('parent', 'gf', 'dad'),
      rel('parent', 'gf', 'aunt'),
      rel('parent', 'aunt', 'cousin'),
    ]);
    const s = (cantonese: boolean) =>
      shortenHonorifics(computeHonorifics(g2, 'me', 'cousin', undefined, cantonese), cantonese);
    expect(s(false).map((h) => h.simplified)).toEqual(['姑表哥']);
    expect(s(false)[0]?.full).toBeUndefined();
    expect(s(true).map((h) => h.simplified)).toEqual(['表哥']);
    expect(s(true)[0]?.full?.map((f) => f.simplified)).toEqual(['姑表哥']);
  });

  it('keeps the full term, romanized in the right language', () => {
    const [m] = short('uncleM');
    expect(m?.full?.map((f) => f.simplified)).toEqual(['大舅']);
    expect(m?.pinyin.replace(/\s/g, '')).toBe('jiùjiu');
    const [c] = short('uncleP', true);
    expect(c?.pinyin).toBe('baak3 fu6'); // jyutping for 伯父
    expect(c?.full?.[0]?.traditional).toBe('伯伯');
  });

  it('terms that shorten to the same word merge, listing both full terms', () => {
    const merged = shortenHonorifics([toHonorific('大舅'), toHonorific('小舅')], false);
    expect(merged.map((h) => h.simplified)).toEqual(['舅舅']);
    expect(merged[0]?.full?.map((f) => f.simplified)).toEqual(['大舅', '小舅']);
    const display = formatHonorific(merged[0]!, {
      show_traditional: true,
      show_simplified: false,
      show_pinyin: false,
    });
    expect(display.full).toBe('大舅 / 小舅');
  });

  it('a term that is already short is left alone', () => {
    const [h] = shortenHonorifics([toHonorific('叔叔')], false);
    expect(h?.simplified).toBe('叔叔');
    expect(h?.full).toBeUndefined();
  });

  it("family overrides stay keyed by the full term", () => {
    const [h] = short('uncleM');
    const custom = { simplified: '大舅父', traditional: '大舅父', pinyin: 'dà jiù fù', jyutping: '' };
    const shown = applyHonorificOverride(h!, custom, false);
    expect(shown.origKey).toBe('大舅');
    expect(shown.simplified).toBe('大舅父');
    expect(applyHonorificOverride(h!, undefined, false).origKey).toBe('大舅');
  });

  it('tables never map a term to itself or to nothing', () => {
    for (const table of [MANDARIN_SHORT, CANTONESE_SHORT]) {
      for (const [from, to] of Object.entries(table)) {
        expect(to).not.toBe('');
        expect(to).not.toBe(from);
      }
    }
  });
});
