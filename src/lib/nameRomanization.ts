import { pinyin } from 'pinyin-pro';
import ToJyutping from 'to-jyutping';

/** One piece of a name: a single hanzi with its reading, or a run of other text. */
export interface NameSegment {
  /** one hanzi, or a run of non-hanzi characters (Latin letters, spaces) */
  readonly text: string;
  /** pinyin or jyutping for a hanzi; '' for other text or a hanzi with no known reading */
  readonly reading: string;
}

/**
 * Cantonese surname readings that to-jyutping misses: it returns the everyday
 * reading of the character, not the one used as a family name. Only readings
 * that words.hk marks as 姓 are listed; anything else stays as to-jyutping says
 * and a voice recording covers it if it's wrong.
 *   曾 zang1 ("Tsang"), everyday cang4: https://words.hk/zidin/曾
 *   區 au1 ("Au"), everyday keoi1:      https://words.hk/zidin/區
 */
const CANTONESE_SURNAMES: Readonly<Record<string, string>> = {
  曾: 'zang1',
  區: 'au1',
  区: 'au1',
};

/**
 * Romanize a person's Chinese name, character by character: pinyin for
 * Mandarin, jyutping for Cantonese. The first character(s) get the surname
 * reading (曾 zēng not céng, 区 ōu not qū, compound surnames like 欧阳 too).
 * The name is never converted between scripts (simplified 余 must not become 餘).
 */
export function romanizeName(nameZh: string, cantonese: boolean): readonly NameSegment[] {
  const name = nameZh.trim();
  if (!name) return [];
  return cantonese ? jyutpingSegments(name) : pinyinSegments(name);
}

function pinyinSegments(name: string): NameSegment[] {
  // surname: 'head' applies surname readings to the leading surname only, so the
  // given name keeps its normal readings (余家乐 → yú jiā lè, not jiā yuè).
  const items = pinyin(name, { type: 'all', surname: 'head' });
  return toSegments(items.map((x) => [x.origin, x.isZh && x.pinyin ? x.pinyin : null] as const));
}

function jyutpingSegments(name: string): NameSegment[] {
  const items = ToJyutping.getJyutpingList(name).map(([text, reading], i) => {
    const surname = i === 0 ? CANTONESE_SURNAMES[text] : undefined;
    return [text, surname ?? reading] as const;
  });
  return toSegments(items);
}

/** Merge runs of non-hanzi text so "Ken 余" is two segments, not five. */
function toSegments(items: readonly (readonly [string, string | null])[]): NameSegment[] {
  const out: NameSegment[] = [];
  let run = '';
  for (const [text, reading] of items) {
    if (reading) {
      if (run) out.push({ text: run, reading: '' });
      run = '';
      out.push({ text, reading });
    } else {
      run += text;
    }
  }
  if (run) out.push({ text: run, reading: '' });
  return out;
}
