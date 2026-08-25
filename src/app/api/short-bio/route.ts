import { NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json(
      { error: 'AI summarization is not configured (missing ANTHROPIC_API_KEY).' },
      { status: 501 }
    );
  }

  const { bio } = await request.json();
  if (typeof bio !== 'string' || !bio.trim()) {
    return NextResponse.json({ error: 'No biography provided' }, { status: 400 });
  }

  const anthropic = new Anthropic();
  const msg = await anthropic.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 200,
    messages: [
      {
        role: 'user',
        content: `Summarize this person's biography into a single warm sentence of at most 140 characters. Match the language of the biography. Return ONLY the sentence.\n\n${bio.slice(0, 8000)}`,
      },
    ],
  });
  const text = msg.content[0]?.type === 'text' ? msg.content[0].text.trim() : '';
  return NextResponse.json({ short: text.slice(0, 140) });
}
