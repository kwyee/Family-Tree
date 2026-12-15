'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { DEFAULT_PROFILE, type Profile } from '@/lib/types';

const OPTIONS: { key: keyof Omit<Profile, 'user_id'>; label: string; hint: string }[] = [
  { key: 'show_traditional', label: 'Traditional Chinese 繁體', hint: '外婆 · 堂哥' },
  { key: 'show_simplified', label: 'Simplified Chinese 简体', hint: '外婆 · 堂哥' },
  { key: 'show_pinyin', label: 'Romanization (pinyin / jyutping)', hint: 'wài pó · táng gē' },
  {
    key: 'use_cantonese',
    label: 'Cantonese honorifics 廣東話稱謂',
    hint: '嫲嫲 · 舅父 · 姑媽 · 大佬 · 細妹 — with jyutping and a Cantonese voice',
  },
  {
    key: 'short_titles',
    label: 'Short titles 簡稱',
    hint: '舅舅 · 姨丈 · 表哥 instead of 大舅 · 大姨丈 · 舅表哥 — follows Mandarin or Cantonese; hover for the full title',
  },
  {
    key: 'show_cousin_removed',
    label: 'English kinship ("first cousin once removed")',
    hint: 'Shown under the Chinese honorific',
  },
];

/** Personal display preferences (profiles table). Shared by /settings and
 *  each family's settings page — same rows, saved per user, not per tree. */
export function DisplaySettings() {
  const [profile, setProfile] = useState<Omit<Profile, 'user_id'>>(DEFAULT_PROFILE);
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

  const toggle = async (key: keyof Omit<Profile, 'user_id'>) => {
    const next = { ...profile, [key]: !profile[key] };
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

  return (
    <div>
      <ul className="space-y-3">
        {OPTIONS.map((o) => (
          <li key={o.key}>
            <label className="flex items-start gap-3 rounded-xl border border-stone-200 bg-white p-4 cursor-pointer hover:border-stone-300">
              <input
                type="checkbox"
                checked={profile[o.key]}
                onChange={() => toggle(o.key)}
                className="mt-1 h-4 w-4 accent-stone-900"
              />
              <span>
                <span className="block font-medium text-sm">{o.label}</span>
                <span className="block text-xs text-stone-500">{o.hint}</span>
              </span>
            </label>
          </li>
        ))}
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
