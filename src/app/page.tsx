import { createClient } from '@/lib/supabase/server';
import { SignInButton, SignOutButton } from '@/components/AuthButtons';
import { TreeList } from '@/components/TreeList';

export default async function Home() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-6 p-8 text-center">
        <h1 className="text-5xl font-semibold tracking-tight">
          家譜 <span className="text-stone-500">Family Tree</span>
        </h1>
        <p className="max-w-md text-stone-600">
          Build your family tree, and learn how to address every relative in
          Chinese — 爺爺, 外婆, 堂哥, 表妹 — from your own point of view.
        </p>
        <SignInButton />
        <a href="/references" className="text-xs text-stone-400 underline hover:text-stone-600">
          References 參考資料
        </a>
      </main>
    );
  }

  return (
    <main className="max-w-2xl mx-auto p-6 sm:p-10">
      <header className="flex items-center justify-between mb-8">
        <h1 className="text-2xl font-semibold">家譜 Family Tree</h1>
        <div className="flex items-center gap-3 text-sm">
          <a href="/references" className="text-stone-600 hover:text-stone-900 underline">
            References
          </a>
          <a href="/settings" className="text-stone-600 hover:text-stone-900 underline">
            Settings
          </a>
          <SignOutButton />
        </div>
      </header>
      <TreeList userEmail={user.email ?? ''} />
    </main>
  );
}
