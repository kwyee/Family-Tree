'use client';
import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';

export function SignInButton(): React.JSX.Element {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const devLogin = process.env.NEXT_PUBLIC_ENABLE_DEV_LOGIN === 'true';

  const sendMagicLink = async (): Promise<void> => {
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
    <div className="flex flex-col items-center gap-3">
      {sent ? (
        <p className="text-sm text-emerald-700">
          Link sent — check {devLogin ? 'Mailpit' : 'your email'}.
        </p>
      ) : (
        <div className="flex gap-2">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void sendMagicLink();
            }}
            placeholder="you@example.com"
            className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
          />
          <button
            onClick={() => void sendMagicLink()}
            className="rounded-full bg-stone-900 text-white px-5 py-2 text-sm font-medium hover:bg-stone-700 transition-colors"
          >
            Email me a sign-in link
          </button>
        </div>
      )}
      {devLogin && (
        <p className="text-xs text-stone-500">
          Local dev: the link arrives in Mailpit at{' '}
          <a className="underline" href="http://127.0.0.1:54324" target="_blank">
            127.0.0.1:54324
          </a>
        </p>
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
