import alMulkJson from '../data/surah-al-mulk.json';
import alWaqiahJson from '../data/surah-al-waqiah.json';
import type { SurahData, SurahSlug } from '../types';

const ARABIC_INDIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'] as const;

export const SURAH_DATA: Record<SurahSlug, SurahData> = {
  'al-mulk': alMulkJson as SurahData,
  'al-waqiah': alWaqiahJson as SurahData
};

export function toArabicIndic(num: number): string {
  return String(num)
    .split('')
    .map((ch) => {
      const d = Number(ch);
      return Number.isInteger(d) && d >= 0 && d <= 9 ? ARABIC_INDIC_DIGITS[d] : ch;
    })
    .join('');
}

export function formatAyahEndMark(ayahNumber: number): string {
  // Simbol rasmi akhir ayat Unicode (\u06DD) diikuti angka Arab-Indik
  return `\u06DD${toArabicIndic(ayahNumber)}`;
}

// Screen Wake Lock API (Safari 16.4+) untuk kekalkan skrin cerah semasa membaca surah;
// jatuh balik secara senyap jika tidak disokong dalam mod standalone.
interface WakeLockSentinelLike {
  released: boolean;
  release(): Promise<void>;
  addEventListener?(type: 'release', listener: () => void): void;
}

let wakeLockSentinel: WakeLockSentinelLike | null = null;
let wakeLockDesired = false;

export function isWakeLockSupported(): boolean {
  return typeof navigator !== 'undefined' && 'wakeLock' in navigator;
}

export function isWakeLockActive(): boolean {
  return Boolean(wakeLockSentinel && !wakeLockSentinel.released);
}

export async function setReadingWakeLock(enable: boolean): Promise<boolean> {
  wakeLockDesired = enable;
  if (!isWakeLockSupported()) return false;

  if (!enable) {
    if (wakeLockSentinel && !wakeLockSentinel.released) {
      try {
        await wakeLockSentinel.release();
      } catch {
        // Abaikan ralat pelepasan
      }
    }
    wakeLockSentinel = null;
    return false;
  }

  try {
    const nav = navigator as unknown as {
      wakeLock: { request(type: 'screen'): Promise<WakeLockSentinelLike> };
    };
    wakeLockSentinel = await nav.wakeLock.request('screen');
    wakeLockSentinel.addEventListener?.('release', () => {
      wakeLockSentinel = null;
    });
    return true;
  } catch {
    wakeLockSentinel = null;
    return false;
  }
}

export async function reacquireWakeLockIfNeeded(): Promise<void> {
  if (wakeLockDesired && typeof document !== 'undefined' && document.visibilityState === 'visible') {
    await setReadingWakeLock(true);
  }
}
