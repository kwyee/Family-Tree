'use client';
import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';

export function SignInButton() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const devLogin = process.env.NEXT_PUBLIC_ENABLE_DEV_LOGIN === 'true';

  const signIn = async () => {
    const supabase = createClient();
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${location.origin}/auth/callback?next=/` },
    });
  };

  const sendMagicLink = async () => {
    if (!email.includes('@')) return;
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: `${location.origin}/auth/callback?next=/` },
    });
    if (error) alert(error.message);
    else setSent(true);
  };

  return (
    <div className="flex flex-col items-center gap-4">
      <button
        onClick={signIn}
        className="rounded-full bg-stone-900 text-white px-6 py-3 text-sm font-medium hover:bg-stone-700 transition-colors"
      >
        Sign in with Google
      </button>
      {devLogin && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-stone-300 p-4">
          <p className="text-xs text-stone-500">
            Local dev: email sign-in link (arrives in Mailpit at{' '}
            <a className="underline" href="http://127.0.0.1:54324" target="_blank">
              127.0.0.1:54324
            </a>
            )
          </p>
          {sent ? (
            <p className="text-sm text-emerald-700">Link sent — check Mailpit.</p>
          ) : (
            <div className="flex gap-2">
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && sendMagicLink()}
                placeholder="you@example.com"
                className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
              <button
                onClick={sendMagicLink}
                className="rounded-lg bg-stone-200 px-4 py-2 text-sm font-medium hover:bg-stone-300"
              >
                Email link
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function SignOutButton() {
  const router = useRouter();
  const signOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.refresh();
  };
  return (
    <button onClick={signOut} className="text-stone-600 hover:text-stone-900 underline">
      Sign out
    </button>
  );
}
