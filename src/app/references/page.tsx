import Link from 'next/link';

const SECTIONS: { title: string; items: { name: string; by?: string; url: string; note?: string }[] }[] = [
  {
    title: 'Guides to Chinese kinship terms',
    items: [
      {
        name: 'Addressing Family Members in Chinese',
        by: 'Glossika',
        url: 'https://ai.glossika.com/blog/addressing-family-members-in-chinese',
        note: 'The guide this app’s Mandarin honorifics were checked against.',
      },
      {
        name: 'Chinese kinship',
        by: 'Wikipedia',
        url: 'https://en.wikipedia.org/wiki/Chinese_kinship',
        note: 'The full system: paternal vs maternal (堂/表, 內/外), generation, and relative age.',
      },
      {
        name: 'The Chinese Family Tree — why you have 8 kinds of cousins',
        by: 'LTL Language School',
        url: 'https://ltl-school.com/complicated-chinese-family-tree/',
      },
      {
        name: 'Family words in Mandarin',
        by: 'Omniglot',
        url: 'https://www.omniglot.com/language/kinship/mandarin.htm',
        note: 'Side-by-side kinship terms across Chinese languages, including Cantonese.',
      },
    ],
  },
  {
    title: 'Videos',
    items: [
      {
        name: 'The Complicated Chinese Family Tree — Cantonese Version!',
        by: 'Off the Great Wall',
        url: 'https://www.youtube.com/watch?v=A1HaZ4WLo50',
        note: 'Cantonese terms — 阿爺, 阿嫲, 阿公, 阿婆, 舅父… (see the Cantonese option in Settings).',
      },
      {
        name: 'How to Address Family Members in Mandarin Chinese',
        by: 'Glossika',
        url: 'https://www.youtube.com/watch?v=-LY6SuE2H1M',
      },
      {
        name: 'The Insane World of Chinese Family Titles (Know Your Relatives)',
        by: 'Maxxie from China',
        url: 'https://www.youtube.com/watch?v=GSOPrUajG3Y',
      },
    ],
  },
  {
    title: 'Data & tools this app is built on',
    items: [
      {
        name: 'relationship.js 中国亲戚关系计算器',
        by: 'mumuy (MIT)',
        url: 'https://github.com/mumuy/relationship',
        note: 'The kinship calculator powering the honorifics, including the 广东 (Cantonese) mode.',
      },
      {
        name: 'pinyin-pro',
        url: 'https://github.com/zh-lx/pinyin-pro',
        note: 'Mandarin pinyin with tone marks.',
      },
      {
        name: 'to-jyutping',
        url: 'https://github.com/CanCLID/to-jyutping',
        note: 'Cantonese jyutping romanization.',
      },
      {
        name: 'opencc-js',
        url: 'https://github.com/nk2028/opencc-js',
        note: 'Traditional ↔ simplified script conversion.',
      },
    ],
  },
];

export default function ReferencesPage() {
  return (
    <main className="mx-auto max-w-2xl p-6 sm:p-10">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">References 參考資料</h1>
        <Link href="/" className="text-sm text-stone-600 underline">
          ← Home
        </Link>
      </header>
      <p className="mb-8 text-sm text-stone-600">
        Sources used to build this app&apos;s honorific system, and good starting points for
        learning more about how Chinese families address each other.
      </p>
      {SECTIONS.map((s) => (
        <section key={s.title} className="mb-8">
          <h2 className="mb-3 font-semibold">{s.title}</h2>
          <ul className="space-y-3">
            {s.items.map((item) => (
              <li key={item.url} className="rounded-xl border border-stone-200 bg-white p-4">
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium underline decoration-stone-300 hover:decoration-stone-600"
                >
                  {item.name}
                </a>
                {item.by && <span className="ml-2 text-sm text-stone-500">— {item.by}</span>}
                {item.note && <p className="mt-1 text-sm text-stone-500">{item.note}</p>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
