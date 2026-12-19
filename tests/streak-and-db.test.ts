import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  exportBackup,
  importBackup,
  loadAllRecords,
  loadSettings,
  mutateDayRecord,
  resetDbConnectionForTests,
  saveSettings,
  validateBackupPayload
} from '../src/lib/db';
import { buildHistoryGrid, calculateStreakStats, getDayProgress } from '../src/lib/streak';
import { DEFAULT_SETTINGS, createEmptyDayRecord, type DayRecord } from '../src/types';

function makeFullDay(dayKey: string): DayRecord {
  return {
    ...createEmptyDayRecord(dayKey),
    zikir: { tasbih: 33, tahmid: 33, tahlil: 33, takbir: 33 },
    surahAlMulk: true,
    surahAlWaqiah: true,
    quranPages: 2
  };
}

describe('Streak, Kalendar Sejarah dan Transaksi IndexedDB', () => {
  beforeEach(async () => {
    resetDbConnectionForTests();
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('ibadah-harian-db');
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  });

  it('mengira kemajuan harian dan status penuh/separa/kosong dengan tepat', () => {
    const empty = createEmptyDayRecord('2026-12-19');
    expect(getDayProgress(empty).status).toBe('empty');

    const partial: DayRecord = { ...empty, zikir: { ...empty.zikir, tasbih: 33 }, quranPages: 1 };
    const p = getDayProgress(partial);
    expect(p.status).toBe('partial');
    expect(p.completedItems).toBe(1);
    expect(p.isComplete).toBe(false);

    const full = makeFullDay('2026-12-19');
    const f = getDayProgress(full);
    expect(f.status).toBe('full');
    expect(f.completedItems).toBe(7);
    expect(f.isComplete).toBe(true);
  });

  it('streak tidak putus apabila hari semasa sedang berjalan, dan mengira rekod terbaik', () => {
    const map = new Map<string, DayRecord>([
      ['2026-12-14', makeFullDay('2026-12-14')],
      ['2026-12-15', makeFullDay('2026-12-15')],
      ['2026-12-16', makeFullDay('2026-12-16')],
      ['2026-12-18', makeFullDay('2026-12-18')]
    ]);

    // Hari ini 2026-12-19 belum selesai -> streak semasa masih 1 (semalam), terbaik 3
    const statsBefore = calculateStreakStats(map, '2026-12-19');
    expect(statsBefore.currentStreak).toBe(1);
    expect(statsBefore.bestStreak).toBe(3);
    expect(statsBefore.totalFullDays).toBe(4);

    // Apabila hari ini 2026-12-19 selesai -> streak semasa naik ke 2
    map.set('2026-12-19', makeFullDay('2026-12-19'));
    const statsAfter = calculateStreakStats(map, '2026-12-19');
    expect(statsAfter.currentStreak).toBe(2);

    const grid = buildHistoryGrid(map, '2026-12-19', 35);
    expect(grid).toHaveLength(35);
    expect(grid[34].isToday).toBe(true);
    expect(grid[34].status).toBe('full');
  });

  it('IndexedDB menyimpan tindakan secara atomik dan menyokong eksport/import sandaran berversi', async () => {
    await saveSettings({ ...DEFAULT_SETTINGS, theme: 'light', zoneCode: 'SBH07' });

    const r1 = await mutateDayRecord('2026-12-19', null, (rec) => ({
      ...rec,
      zikir: { ...rec.zikir, tasbih: 33 },
      surahAlMulk: true,
      quranPages: 3,
      lastQuranPage: 120
    }));
    expect(r1.zikir.tasbih).toBe(33);
    expect(r1.surahAlMulk).toBe(true);
    expect(r1.quranPages).toBe(3);

    const backup = await exportBackup();
    expect(backup.schema).toBe('ibadah-harian-backup');
    expect(backup.version).toBe(1);
    expect(backup.records).toHaveLength(1);
    expect(backup.settings.theme).toBe('light');

    // Simulasi pemasangan baharu dan pulihkan sandaran
    await mutateDayRecord('2026-12-19', null, (rec) => ({ ...rec, quranPages: 0, surahAlMulk: false }));
    const imported = await importBackup(validateBackupPayload(backup));
    expect(imported.recordsCount).toBe(1);

    const restoredRecords = await loadAllRecords();
    const restoredSettings = await loadSettings();
    expect(restoredSettings.theme).toBe('light');
    expect(restoredRecords.get('2026-12-19')?.quranPages).toBe(3);
    expect(restoredRecords.get('2026-12-19')?.lastQuranPage).toBe(120);
  });

  it('menolak fail sandaran yang rosak atau skema tidak sah', () => {
    expect(() => validateBackupPayload({ schema: 'salah', version: 1, records: [] })).toThrow();
    expect(() =>
      validateBackupPayload({
        schema: 'ibadah-harian-backup',
        version: 1,
        records: [{ dayKey: 'bukan-tarikh' }]
      })
    ).toThrow();
  });
});
