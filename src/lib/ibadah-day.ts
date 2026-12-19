import { CalculationMethod, Coordinates, Madhab, PrayerTimes } from 'adhan';
import { findMalaysiaZone } from '../data/malaysia-zones';
import type { AppSettings, ResetMode } from '../types';

export interface PrayerBoundaries {
  subuh: Date;
  maghrib: Date;
  isManualSubuh: boolean;
  isManualMaghrib: boolean;
}

export interface NextBoundaryInfo {
  mode: ResetMode;
  labelMs: string;
  boundaryDate: Date;
  timeText: string;
}

export function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKey(dayKey: string): Date {
  const [y, m, d] = dayKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function shiftDateKey(dayKey: string, deltaDays: number): string {
  const d = parseDateKey(dayKey);
  d.setDate(d.getDate() + deltaDays);
  return formatDateKey(d);
}

export function parseManualTimeOnDate(baseDate: Date, hhmm: string | null): Date | null {
  if (!hhmm) return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate(),
    hours,
    minutes,
    0,
    0
  );
}

export function formatTime24(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatTimeMalay(date: Date): string {
  const h24 = date.getHours();
  const mm = String(date.getMinutes()).padStart(2, '0');
  const period = h24 < 12 ? 'PG' : h24 < 19 ? 'PTG' : 'MLM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${mm} ${period}`;
}

export function getPrayerBoundariesForDate(baseDate: Date, settings: AppSettings): PrayerBoundaries {
  const zone = findMalaysiaZone(settings.zoneCode);
  const coords = new Coordinates(zone.lat, zone.lng);

  // Parameter JAKIM Malaysia: Subuh 20 darjah, Isyak 18 darjah, mazhab Syafii, ihtiyat +2 minit
  const params = CalculationMethod.Singapore();
  params.fajrAngle = 20;
  params.ishaAngle = 18;
  params.madhab = Madhab.Shafi;
  params.adjustments.fajr = 2 + (Number.isFinite(settings.subuhOffsetMin) ? settings.subuhOffsetMin : 0);
  params.adjustments.maghrib = 2 + (Number.isFinite(settings.maghribOffsetMin) ? settings.maghribOffsetMin : 0);

  const localDay = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  const times = new PrayerTimes(coords, localDay, params);

  const manualSubuh = parseManualTimeOnDate(localDay, settings.manualSubuhTime);
  const manualMaghrib = parseManualTimeOnDate(localDay, settings.manualMaghribTime);

  return {
    subuh: manualSubuh ?? times.fajr,
    maghrib: manualMaghrib ?? times.maghrib,
    isManualSubuh: Boolean(manualSubuh),
    isManualMaghrib: Boolean(manualMaghrib)
  };
}

export function computeDayKeyForMode(now: Date, mode: ResetMode, settings: AppSettings): string {
  const calendarKey = formatDateKey(now);
  if (mode === 'midnight') {
    return calendarKey;
  }

  const boundaries = getPrayerBoundariesForDate(now, settings);
  if (mode === 'subuh') {
    // Sebelum Subuh hari ini masih dikira hari ibadah semalam
    return now.getTime() < boundaries.subuh.getTime()
      ? shiftDateKey(calendarKey, -1)
      : calendarKey;
  }

  // Mod Maghrib: hari Islam baharu bermula pada waktu Maghrib
  return now.getTime() >= boundaries.maghrib.getTime()
    ? shiftDateKey(calendarKey, 1)
    : calendarKey;
}

export interface ResolvedDayContext {
  dayKey: string;
  activeMode: ResetMode;
  shouldPromotePendingMode: boolean;
  nextBoundary: NextBoundaryInfo;
}

export function resolveIbadahDayContext(now: Date, settings: AppSettings): ResolvedDayContext {
  const currentModeKey = computeDayKeyForMode(now, settings.resetMode, settings);

  // Jika pengguna menukar mod reset, ia berkuat kuasa pada pertukaran hari berikutnya
  // tanpa mengelaskan semula sejarah atau hari aktif yang sedang berjalan.
  if (settings.pendingResetMode && currentModeKey > settings.pendingResetMode.effectiveAfterDayKey) {
    const newMode = settings.pendingResetMode.mode;
    const promotedSettings: AppSettings = {
      ...settings,
      resetMode: newMode,
      pendingResetMode: null
    };
    const nextKey = computeDayKeyForMode(now, newMode, promotedSettings);
    // Pastikan kunci hari tidak undur ke belakang apabila mod baharu mula berkuat kuasa
    const safeKey = nextKey <= settings.pendingResetMode.effectiveAfterDayKey
      ? shiftDateKey(settings.pendingResetMode.effectiveAfterDayKey, 1)
      : nextKey;
    return {
      dayKey: safeKey,
      activeMode: newMode,
      shouldPromotePendingMode: true,
      nextBoundary: getNextBoundaryInfo(now, promotedSettings)
    };
  }

  return {
    dayKey: currentModeKey,
    activeMode: settings.resetMode,
    shouldPromotePendingMode: false,
    nextBoundary: getNextBoundaryInfo(now, settings)
  };
}

export function getNextBoundaryInfo(now: Date, settings: AppSettings): NextBoundaryInfo {
  const mode = settings.resetMode;

  if (mode === 'midnight') {
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
    return {
      mode,
      labelMs: '12:00 tengah malam',
      boundaryDate: nextMidnight,
      timeText: '12:00 PG'
    };
  }

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const todayBounds = getPrayerBoundariesForDate(today, settings);
  const tomorrowBounds = getPrayerBoundariesForDate(tomorrow, settings);

  if (mode === 'subuh') {
    const target = now.getTime() < todayBounds.subuh.getTime() ? todayBounds.subuh : tomorrowBounds.subuh;
    return {
      mode,
      labelMs: `Subuh ${formatTimeMalay(target)}`,
      boundaryDate: target,
      timeText: formatTimeMalay(target)
    };
  }

  const target = now.getTime() < todayBounds.maghrib.getTime() ? todayBounds.maghrib : tomorrowBounds.maghrib;
  return {
    mode,
    labelMs: `Maghrib ${formatTimeMalay(target)}`,
    boundaryDate: target,
    timeText: formatTimeMalay(target)
  };
}

export function formatMalayDateLabel(dayKey: string): string {
  const date = parseDateKey(dayKey);
  const days = ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'];
  const months = [
    'Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun',
    'Jul', 'Ogos', 'Sep', 'Okt', 'Nov', 'Dis'
  ];
  return `${days[date.getDay()]}, ${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}`;
}
