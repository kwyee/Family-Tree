import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isAuthorizedStatsRequest } from '@/lib/stats-auth';

// The only route that skips sign-in (see src/middleware.ts). It is gated by
// STATS_TOKEN instead, and reads aggregate counts only: no rows, no names.
// Called every few days by .github/workflows/keepalive.yml, which also keeps the
// free Supabase project from pausing (each count is a real database query).

export const dynamic = 'force-dynamic';

const TABLES = ['trees', 'people', 'relationships', 'tree_members', 'recordings'] as const;
type Table = (typeof TABLES)[number];

const noStore = { 'Cache-Control': 'no-store' } as const;

export async function GET(request: Request): Promise<NextResponse> {
  if (!isAuthorizedStatsRequest(request.headers.get('authorization'), process.env.STATS_TOKEN)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: noStore });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return NextResponse.json({ error: 'Stats not configured' }, { status: 503, headers: noStore });
  }

  // Service-role client: bypasses RLS, so this route must only ever count.
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const results = await Promise.all(
    TABLES.map(async (table) => {
      const { count, error, status } = await admin
        .from(table)
        .select('*', { count: 'exact', head: true });
      return { table, count, error, status };
    })
  );

  const failed = results.filter((r) => r.error);
  if (failed.length > 0) {
    // HEAD requests carry no response body, so message is often empty: log status and code too.
    console.error(
      'stats: count failed',
      failed.map(
        (r) =>
          `${r.table}: HTTP ${r.status} code=${r.error?.code ?? '-'} ${r.error?.message ?? ''}`.trim()
      )
    );
    return NextResponse.json({ error: 'Database query failed' }, { status: 502, headers: noStore });
  }

  const counts: Record<Table, number> = Object.fromEntries(
    results.map((r) => [r.table, r.count ?? 0])
  ) as Record<Table, number>;

  return NextResponse.json(
    {
      trees: counts.trees,
      people: counts.people,
      relationships: counts.relationships,
      members: counts.tree_members,
      recordings: counts.recordings,
      checkedAt: new Date().toISOString(),
    },
    { headers: noStore }
  );
}
