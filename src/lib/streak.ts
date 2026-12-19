import { shiftDateKey } from './ibadah-day';
import { ZIKIR_LIST, type DayRecord } from '../types';

export type DayCompletionStatus = 'full' | 'partial' | 'empty';

export interface DayProgressSummary {
  completedItems: number;
  totalItems: number;
  percent: number;
  status: DayCompletionStatus;
  zikirDoneCount: number;
  isComplete: boolean;
}

export const TOTAL_CORE_ITEMS = 7; // 4 zikir (33x) + Al-Mulk + Al-Waqiah + 2 muka surat Al-Quran

export function getDayProgress(record: DayRecord | undefined): DayProgressSummary {
  if (!record) {
    return {
      completedItems: 0,
      totalItems: TOTAL_CORE_ITEMS,
      percent: 0,
      status: 'empty',
      zikirDoneCount: 0,
      isComplete: false
    };
  }

  let zikirDoneCount = 0;
  let anyZikirActivity = false;
  for (const def of ZIKIR_LIST) {
    const count = record.zikir[def.id] ?? 0;
    if (count > 0) anyZikirActivity = true;
    if (count >= def.target) zikirDoneCount += 1;
  }

  let completedItems = zikirDoneCount;
  if (record.surahAlMulk) completedItems += 1;
  if (record.surahAlWaqiah) completedItems += 1;
  if (record.quranPages >= 2) completedItems += 1;

  const hasAnyActivity =
    anyZikirActivity ||
    record.surahAlMulk ||
    record.surahAlWaqiah ||
    record.quranPages > 0 ||
    record.freeZikir.count > 0;

  const isComplete = completedItems === TOTAL_CORE_ITEMS;
  const status: DayCompletionStatus = isComplete
    ? 'full'
    : hasAnyActivity
      ? 'partial'
      : 'empty';

  return {
    completedItems,
    totalItems: TOTAL_CORE_ITEMS,
    percent: Math.round((completedItems / TOTAL_CORE_ITEMS) * 100),
    status,
    zikirDoneCount,
    isComplete
  };
}

export function isDayComplete(record: DayRecord | undefined): boolean {
  return getDayProgress(record).isComplete;
}

export interface StreakStats {
  currentStreak: number;
  bestStreak: number;
  totalFullDays: number;
  totalPartialDays: number;
}

export function calculateStreakStats(
  recordsMap: Map<string, DayRecord>,
  currentDayKey: string
): StreakStats {
  // Streak semasa: jika hari ini sudah lengkap, kira bermula hari ini;
  // jika hari ini belum tamat, kira bermula semalam supaya hari sedang berjalan tidak memutuskan streak.
  let cursor = isDayComplete(recordsMap.get(currentDayKey))
    ? currentDayKey
    : shiftDateKey(currentDayKey, -1);

  let currentStreak = 0;
  while (isDayComplete(recordsMap.get(cursor))) {
    currentStreak += 1;
    cursor = shiftDateKey(cursor, -1);
    if (currentStreak > 3650) break;
  }

  // Kira rekod terbaik dan jumlah hari penuh/separa
  const sortedKeys = Array.from(recordsMap.keys()).sort();
  let totalFullDays = 0;
  let totalPartialDays = 0;
  let bestStreak = 0;
  let running = 0;
  let prevFullKey: string | null = null;

  for (const key of sortedKeys) {
    const progress = getDayProgress(recordsMap.get(key));
    if (progress.status === 'full') {
      totalFullDays += 1;
      if (prevFullKey && shiftDateKey(prevFullKey, 1) === key) {
        running += 1;
      } else {
        running = 1;
      }
      if (running > bestStreak) bestStreak = running;
      prevFullKey = key;
    } else if (progress.status === 'partial') {
      totalPartialDays += 1;
    }
  }

  if (currentStreak > bestStreak) bestStreak = currentStreak;

  return {
    currentStreak,
    bestStreak,
    totalFullDays,
    totalPartialDays
  };
}

export interface CalendarCell {
  dayKey: string;
  dayOfMonth: number;
  isToday: boolean;
  status: DayCompletionStatus;
  completedItems: number;
}

export function buildHistoryGrid(
  recordsMap: Map<string, DayRecord>,
  currentDayKey: string,
  totalDays = 35
): CalendarCell[] {
  const cells: CalendarCell[] = [];
  for (let offset = -(totalDays - 1); offset <= 0; offset++) {
    const key = shiftDateKey(currentDayKey, offset);
    const progress = getDayProgress(recordsMap.get(key));
    const dayOfMonth = Number(key.slice(8, 10));
    cells.push({
      dayKey: key,
      dayOfMonth,
      isToday: offset === 0,
      status: progress.status,
      completedItems: progress.completedItems
    });
  }
  return cells;
}
