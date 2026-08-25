'use client';
import { useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

/**
 * Records audio via the microphone (or accepts an uploaded file) and saves it
 * as a new recording for a person's name or an honorific term. History is kept
 * in the recordings table; only the latest is surfaced in the UI.
 */
export function Recorder({
  treeId,
  subject,
  label,
  onSaved,
}: {
  treeId: string;
  subject: { kind: 'person'; personId: string } | { kind: 'term'; termKey: string };
  label: string;
  onSaved: () => void;
}) {
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const save = async (blob: Blob, ext: string) => {
    setBusy(true);
    const supabase = createClient();
    const path = `${treeId}/${crypto.randomUUID()}.${ext}`;
    const { error: upErr } = await supabase.storage
      .from('recordings')
      .upload(path, blob, { contentType: blob.type });
    if (!upErr) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      await supabase.from('recordings').insert({
        tree_id: treeId,
        subject_kind: subject.kind,
        person_id: subject.kind === 'person' ? subject.personId : null,
        term_key: subject.kind === 'term' ? subject.termKey : null,
        storage_path: path,
        uploaded_by: user?.id ?? null,
      });
      onSaved();
    } else {
      alert(`Upload failed: ${upErr.message}`);
    }
    setBusy(false);
  };

  const toggleRecord = async () => {
    if (recording) {
      mediaRef.current?.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
      const rec = new MediaRecorder(stream, { mimeType: mime });
      chunksRef.current = [];
      rec.ondataavailable = (e) => chunksRef.current.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: mime });
        save(blob, mime.includes('webm') ? 'webm' : 'm4a');
      };
      rec.start();
      mediaRef.current = rec;
      setRecording(true);
    } catch {
      alert('Microphone access denied — you can upload an audio file instead.');
    }
  };

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) save(f, f.name.split('.').pop() ?? 'webm');
    e.target.value = '';
  };

  return (
    <span className="inline-flex items-center gap-1">
      <button
        onClick={toggleRecord}
        disabled={busy}
        title={`Record pronunciation for ${label}`}
        className={`rounded-full px-2 py-1 text-xs font-medium ${
          recording
            ? 'bg-red-600 text-white animate-pulse'
            : 'bg-stone-200 hover:bg-stone-300 text-stone-700'
        } disabled:opacity-40`}
      >
        {recording ? '■ Stop' : busy ? 'Saving…' : '● Rec'}
      </button>
      <label className="cursor-pointer rounded-full bg-stone-200 hover:bg-stone-300 px-2 py-1 text-xs text-stone-700">
        ↑
        <input type="file" accept="audio/*" className="hidden" onChange={onFile} />
      </label>
    </span>
  );
}
