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
          await audio.play();
          audio.onended = () => setPlaying(false);
          return;
        }
      }
      speak(text, voiceGender, cantonese, () => setPlaying(false));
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

export function speak(
  text: string,
  gender: Gender | null = null,
  cantonese = false,
  onEnd?: () => void
) {
  if (typeof speechSynthesis === 'undefined') {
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
  if (onEnd) utter.onend = onEnd;
  speechSynthesis.speak(utter);
}
