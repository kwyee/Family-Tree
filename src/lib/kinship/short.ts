/**
 * "Short titles": the everyday words a family actually says, in place of the
 * fully qualified terms relationship.js returns (大舅 → 舅舅, 舅表哥 → 表哥).
 *
 * Mandarin and Cantonese differ in their colloquial words, so each has its own
 * table. Both follow Off the Great Wall's hand-drawn family trees (2013):
 *   Mandarin:  https://www.youtube.com/watch?v=nCFRoILS1jY
 *   Cantonese: https://www.youtube.com/watch?v=A1HaZ4WLo50
 * A few rows extend the video's rule to relatives it didn't draw; those are
 * marked "(rule)". Keys and values are simplified Chinese, as relationship.js
 * returns them; the traditional form and romanization are derived later.
 *
 * Each table is applied once to the computed term (never chained), so a term
 * can be both a key and another key's value: in Mandarin 外公 → 公公 while a
 * husband's father, also 公公 to relationship.js, → 老爷.
 */
export const MANDARIN_SHORT: Readonly<Record<string, string>> = {
  // mom's parents (the video uses the southern 公公/婆婆)
  外公: '公公',
  外婆: '婆婆',
  // parents' siblings and their spouses: no 大/小 birth-order prefix
  伯父: '伯伯',
  伯母: '伯娘',
  大姑: '姑妈',
  小姑: '姑姑',
  大姑丈: '姑丈',
  小姑丈: '姑丈',
  大舅: '舅舅',
  小舅: '舅舅',
  大舅妈: '舅母',
  小舅妈: '舅母',
  大姨: '姨妈',
  小姨: '阿姨',
  大姨丈: '姨丈',
  小姨丈: '姨丈',
  // mom's-side cousins are plain 表…; dad's sister's children keep 姑表…
  舅表哥: '表哥',
  舅表弟: '表弟',
  舅表姐: '表姐',
  舅表妹: '表妹',
  姨哥: '表哥',
  姨弟: '表弟',
  姨姐: '表姐',
  姨妹: '表妹',
  舅表嫂: '表嫂', // (rule)
  舅表弟媳: '表弟媳', // (rule)
  舅表姐夫: '表姐夫', // (rule)
  舅表妹夫: '表妹夫', // (rule)
  姨嫂: '表嫂', // (rule)
  姨弟媳: '表弟媳', // (rule)
  姨姐夫: '表姐夫', // (rule)
  姨妹夫: '表妹夫', // (rule)
  堂哥: '堂兄',
  // siblings' spouses and children
  嫂子: '嫂',
  弟妹: '弟妇',
  侄子: '侄仔',
  // spouse's family
  公公: '老爷',
  婆婆: '奶奶',
  大伯子: '大伯',
  小叔子: '小叔',
  大姑子: '大姑',
  小姑子: '小姑',
  大舅子: '大舅',
  小舅子: '小舅',
  大姨子: '大姨',
  小姨子: '小姨',
  // descendants
  儿媳: '媳妇',
  外孙: '外孙子',
  曾孙: '曾孙儿',
  外曾外孙: '外曾孙儿',
  外曾外孙女: '外曾孙女',
};

export const CANTONESE_SHORT: Readonly<Record<string, string>> = {
  // parents and grandparents
  老窦: '爸爸',
  老母: '妈妈',
  阿爷: '爷爷',
  阿嫲: '嫲嫲',
  阿公: '公公',
  阿婆: '婆婆',
  太公: '太爷',
  // grandparents' siblings
  姑奶奶: '姑婆',
  姑爷爷: '姑丈公',
  舅外公: '舅公',
  舅外婆: '舅婆',
  姨外婆: '姨婆',
  姨外公: '姨丈公',
  // parents' siblings and their spouses
  伯伯: '伯父',
  姑母: '姑妈',
  大姑丈: '姑丈',
  小姑丈: '姑丈',
  舅仔: '舅父',
  大舅妈: '舅母',
  小舅妈: '舅母',
  姨仔: '阿姨',
  大姨丈: '姨丈',
  小姨丈: '姨丈',
  // every 表 cousin is plain 表…, including dad's sister's children
  姑表哥: '表哥',
  姑表弟: '表弟',
  姑表姐: '表姐',
  姑表妹: '表妹',
  舅表哥: '表哥',
  舅表弟: '表弟',
  舅表姐: '表姐',
  舅表妹: '表妹',
  姨哥: '表哥',
  姨弟: '表弟',
  姨姐: '表姐',
  姨妹: '表妹',
  姑表嫂: '表嫂',
  姑表弟媳: '表弟媳', // (rule)
  姑表姐夫: '表姐夫', // (rule)
  姑表妹夫: '表妹夫', // (rule)
  舅表嫂: '表嫂', // (rule)
  舅表弟媳: '表弟媳', // (rule)
  舅表姐夫: '表姐夫', // (rule)
  舅表妹夫: '表妹夫', // (rule)
  姨嫂: '表嫂', // (rule)
  姨弟媳: '表弟媳', // (rule)
  姨姐夫: '表姐夫', // (rule)
  姨妹夫: '表妹夫', // (rule)
  姑表侄男: '表侄仔',
  姑表侄女: '表侄女',
  舅表侄男: '表侄仔', // (rule)
  舅表侄女: '表侄女', // (rule)
  姨侄男: '表侄仔', // (rule)
  姨侄女: '表侄女', // (rule)
  堂侄: '堂侄仔',
  // siblings and their children
  阿妹: '细妹',
  侄子: '侄仔',
  // spouse's family
  岳父: '外父',
  岳母: '外母',
  大舅子: '大舅',
  小舅子: '舅仔',
  大姨子: '大姨',
  小姨子: '姨仔',
  公公: '老爷',
  婆婆: '奶奶',
  大伯子: '大伯',
  小叔子: '叔仔',
  大姑子: '姑奶',
  小姑子: '姑仔',
  // descendants
  新妇: '新抱',
  孙: '孙仔',
  孙新妇: '孙新抱',
  息仔: '息孙',
  息女: '息孙',
};

/** The short title for a computed (simplified) term, or the term itself if it has none. */
export function shortTitle(simplified: string, cantonese: boolean): string {
  const table = cantonese ? CANTONESE_SHORT : MANDARIN_SHORT;
  return Object.hasOwn(table, simplified) ? (table[simplified] ?? simplified) : simplified;
}
