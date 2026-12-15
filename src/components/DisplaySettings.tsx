'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { DEFAULT_PROFILE, type Profile } from '@/lib/types';
import { scriptOf, type Script } from '@/lib/format';

type Prefs = Omit<Profile, 'user_id'>;
type Language = 'mandarin' | 'cantonese';

/** Hint text that depends on the chosen language (and, for hanzi, the script). */
const LANGUAGE_HINT: Readonly<Record<Language, Readonly<Record<Script, string>>>> = {
  mandarin: {
    traditional: '爺爺 · 舅舅 · 姑姑 · 哥哥 · 妹妹 — with pinyin and a Mandarin voice',
    simplified: '爷爷 · 舅舅 · 姑姑 · 哥哥 · 妹妹 — with pinyin and a Mandarin voice',
  },
  cantonese: {
    traditional: '嫲嫲 · 舅父 · 姑媽 · 大佬 · 細妹 — with jyutping and a Cantonese voice',
    simplified: '嫲嫲 · 舅父 · 姑妈 · 大佬 · 细妹 — with jyutping and a Cantonese voice',
  },
};

const ROMANIZATION: Readonly<Record<Language, { name: string; hint: string }>> = {
  mandarin: { name: 'pinyin', hint: 'wài pó · táng gē' },
  cantonese: { name: 'jyutping', hint: 'maa4 maa4 · biu2 go1' },
};

/** Short titles from src/lib/kinship/short.ts; identical in both scripts. */
const SHORT_HINT: Readonly<Record<Language, string>> = {
  mandarin: '舅舅 · 姨丈 · 表哥 instead of 大舅 · 大姨丈 · 舅表哥',
  cantonese: '姑丈 · 姨丈 · 表哥 instead of 大姑丈 · 大姨丈 · 姑表哥',
};

/** Personal display preferences (profiles table). Shared by /settings and
 *  each family's settings page — same rows, saved per user, not per tree. */
export function DisplaySettings() {
  const [profile, setProfile] = useState<Prefs>(DEFAULT_PROFILE);
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState(false);
  // Browser-only: avoids needing Supabase env vars during static prerender.
  const supabase = useMemo(
    () => (typeof window === 'undefined' ? null! : createClient()),
    []
  );

  useEffect(() => {
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle();
      if (data) {
        const rest = { ...data } as Partial<Profile>;
        delete rest.user_id;
        setProfile({ ...DEFAULT_PROFILE, ...rest });
      }
      setLoaded(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async (patch: Partial<Prefs>) => {
    const next = { ...profile, ...patch };
    setProfile(next);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    await supabase.from('profiles').upsert({ user_id: user.id, ...next });
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };

  if (!loaded) return <p className="text-sm text-stone-500">Loading…</p>;

  const language: Language = profile.use_cantonese ? 'cantonese' : 'mandarin';
  const script = scriptOf(profile);
  const romanization = ROMANIZATION[language];

  return (
    <div>
      <ul className="space-y-3">
        <li>
          <Choice
            legend="Terms and pronunciation"
            hint={LANGUAGE_HINT[language][script]}
            value={language}
            options={[
              { value: 'mandarin', label: 'Mandarin 普通話' },
              { value: 'cantonese', label: 'Cantonese 廣東話' },
            ]}
            onChange={(v) => save({ use_cantonese: v === 'cantonese' })}
          />
        </li>
        <li>
          <Choice
            legend="Chinese characters"
            hint={script === 'traditional' ? '爺爺 · 舅媽 · 孫女' : '爷爷 · 舅妈 · 孙女'}
            value={script}
            options={[
              { value: 'traditional', label: 'Traditional 繁體' },
              { value: 'simplified', label: 'Simplified 简体' },
            ]}
            onChange={(v) =>
              save({ show_traditional: v === 'traditional', show_simplified: v === 'simplified' })
            }
          />
        </li>
        <li>
          <Toggle
            checked={profile.show_pinyin}
            onChange={() => save({ show_pinyin: !profile.show_pinyin })}
            label={`Romanization (${romanization.name})`}
            hint={romanization.hint}
          />
        </li>
        <li>
          <Toggle
            checked={profile.short_titles}
            onChange={() => save({ short_titles: !profile.short_titles })}
            label="Short titles 簡稱"
            hint={`${SHORT_HINT[language]}; hover for the full title`}
          />
        </li>
        <li>
          <Toggle
            checked={profile.show_cousin_removed}
            onChange={() => save({ show_cousin_removed: !profile.show_cousin_removed })}
            label='English kinship ("first cousin once removed")'
            hint="Shown under the Chinese honorific"
          />
        </li>
      </ul>
      <p className={`mt-3 text-xs text-emerald-600 transition-opacity ${saved ? 'opacity-100' : 'opacity-0'}`}>
        Saved
      </p>
      <p className="text-xs text-stone-500">
        Curious where these terms come from?{' '}
        <Link href="/references" className="underline">
          References 參考資料
        </Link>
      </p>
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
  hint: string;
}) {
  return (
    <label className="flex items-start gap-3 rounded-xl border border-stone-200 bg-white p-4 cursor-pointer hover:border-stone-300">
      <input
        type="checkbox"
        checked={checked}
        onChange={onChange}
        className="mt-1 h-4 w-4 accent-stone-900"
      />
      <span>
        <span className="block font-medium text-sm">{label}</span>
        <span className="block text-xs text-stone-500">{hint}</span>
      </span>
    </label>
  );
}

/** Pick exactly one of two or more options, as a segmented control. */
function Choice<T extends string>({
  legend,
  hint,
  value,
  options,
  onChange,
}: {
  legend: string;
  hint: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="rounded-xl border border-stone-200 bg-white p-4">
      <legend className="sr-only">{legend}</legend>
      <span aria-hidden className="block font-medium text-sm">
        {legend}
      </span>
      <div className="mt-2 inline-flex rounded-lg border border-stone-300 p-0.5">
        {options.map((o) => (
          <label
            key={o.value}
            className={`cursor-pointer rounded-md px-3 py-1 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-stone-400 ${
              value === o.value ? 'bg-stone-900 text-white' : 'text-stone-700 hover:bg-stone-100'
            }`}
          >
            <input
              type="radio"
              name={legend}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              className="sr-only"
            />
            {o.label}
          </label>
        ))}
      </div>
      <span className="mt-2 block text-xs text-stone-500">{hint}</span>
    </fieldset>
  );
}
