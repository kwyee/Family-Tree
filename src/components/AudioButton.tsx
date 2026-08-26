'use client';
import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { Gender } from '@/lib/types';

/**
 * Speaker button: plays the latest uploaded recording when one exists,
 * otherwise falls back to browser TTS (Mandarin voice). `voiceGender` matches
 * the voice to the speaker — the "view as" person saying the honorific.
 */
export function AudioButton({
  text,
  recordingPath,
  voiceGender = null,
  cantonese = false,
  size = 'md',
}: {
  text: string;
  recordingPath?: string | null;
  voiceGender?: Gender | null;
  cantonese?: boolean;
  size?: 'sm' | 'md';
}) {
  const [playing, setPlaying] = useState(false);

  const play = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (playing) return;
    setPlaying(true);
    try {
      if (recordingPath) {
        const supabase = createClient();
        const { data } = await supabase.storage
          .from('recordings')
          .createSignedUrl(recordingPath, 3600);
        if (data?.signedUrl) {
          const audio = new Audio(data.signedUrl);
          audio.onended = () => setPlaying(false);
          audio.onerror = () => setPlaying(false);
          await audio.play();
          return;
        }
      }
      await speak(text, voiceGender, cantonese, () => setPlaying(false));
    } catch {
      setPlaying(false);
    }
  };

  return (
    <button
      onClick={play}
      title={recordingPath ? 'Play recording' : 'Pronounce (TTS)'}
      className={`inline-flex items-center justify-center rounded-full transition-colors ${
        size === 'sm' ? 'h-6 w-6 text-xs' : 'h-8 w-8 text-sm'
      } ${playing ? 'bg-amber-200' : 'bg-stone-200 hover:bg-stone-300'} ${
        recordingPath ? 'ring-1 ring-amber-400' : ''
      }`}
    >
      {recordingPath ? '🎙️' : '🔊'}
    </button>
  );
}

// Common Chinese voice names by gender across macOS / iOS / Windows / Chrome.
const FEMALE_VOICES = /tingting|ting-ting|meijia|mei-jia|sinji|sin-ji|xiaoxiao|xiaoyi|hiugaai|hiujin|hanhan|yaoyao|huihui|female/i;
const MALE_VOICES = /yunxi|yunyang|yunjian|yunfeng|kangkang|wanlung|danny|zhiwei|liang|male/i;

// Chrome loads voices asynchronously — wait briefly for them on the first call.
let voicesReady: Promise<void> | null = null;
function ensureVoices(): Promise<void> {
  if (voicesReady) return voicesReady;
  voicesReady = new Promise((resolve) => {
    if (speechSynthesis.getVoices().length) return resolve();
    const done = () => resolve();
    speechSynthesis.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, 1200); // give up quietly — some browsers never fire it
  });
  return voicesReady;
}

let warnedNoVoices = false;

export async function speak(
  text: string,
  gender: Gender | null = null,
  cantonese = false,
  onEnd?: () => void
) {
  if (typeof speechSynthesis === 'undefined') {
    if (!warnedNoVoices) {
      warnedNoVoices = true;
      alert('Text-to-speech is not available in this browser. You can add a voice recording instead (● Rec).');
    }
    onEnd?.();
    return;
  }
  await ensureVoices();
  if (!speechSynthesis.getVoices().length) {
    if (!warnedNoVoices) {
      warnedNoVoices = true;
      alert('No text-to-speech voices are installed in this browser. You can add a voice recording instead (● Rec).');
    }
    onEnd?.();
    return;
  }
  speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  const zhVoices = speechSynthesis
    .getVoices()
    .filter((v) => v.lang.startsWith('zh'))
    .sort((a, b) => {
      const pref = (l: string) =>
        cantonese
          ? l === 'zh-HK'
            ? 0
            : 1
          : l === 'zh-TW'
            ? 0
            : l === 'zh-CN'
              ? 1
              : 2;
      return pref(a.lang) - pref(b.lang);
    });
  const wanted = gender === 'male' ? MALE_VOICES : gender === 'female' ? FEMALE_VOICES : null;
  const voice = (wanted && zhVoices.find((v) => wanted.test(v.name))) ?? zhVoices[0];
  if (voice) utter.voice = voice;
  utter.lang = voice?.lang ?? (cantonese ? 'zh-HK' : 'zh-TW');
  utter.rate = 0.85;
  // Most platforms only ship female Mandarin voices; approximate a male voice
  // with a lower pitch when no genuinely male voice is available.
  if (gender === 'male' && voice && !MALE_VOICES.test(voice.name)) utter.pitch = 0.6;
  if (gender === 'female' && voice && MALE_VOICES.test(voice.name)) utter.pitch = 1.3;
  if (onEnd) {
    // Some engines never fire onend/onerror — make sure the button unsticks.
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        onEnd();
      }
    };
    utter.onend = finish;
    utter.onerror = finish;
    setTimeout(finish, 3000 + text.length * 400);
  }
  speechSynthesis.speak(utter);
}
