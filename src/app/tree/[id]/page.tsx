import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { TreeView } from '@/components/TreeView';

export default async function TreePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: tree } = await supabase.from('trees').select('*').eq('id', id).maybeSingle();
  if (!tree) notFound();
  return <TreeView treeId={tree.id} treeName={tree.name} />;
}
