'use client';
import Link from 'next/link';
import { DisplaySettings } from '@/components/DisplaySettings';

export default function SettingsPage() {
  return (
    <main className="max-w-xl mx-auto p-6 sm:p-10">
      <header className="mb-8 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Display settings</h1>
        <Link href="/" className="text-sm text-stone-600 underline">
          ← Trees
        </Link>
      </header>
      <p className="text-sm text-stone-600 mb-6">
        Personal to you: choose how relative names and honorifics are shown, in
        every family tree you belong to. Any combination works.
      </p>
      <DisplaySettings />
      <p className="mt-8 text-xs text-stone-500">
        Looking for members, invites, or CSV import / export? Those are per
        family — open a tree and tap <em>family settings</em>, where these
        display settings also appear.
      </p>
    </main>
  );
}
