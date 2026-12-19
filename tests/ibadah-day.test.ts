import { describe, expect, it } from 'vitest';
import {
  computeDayKeyForMode,
  getNextBoundaryInfo,
  getPrayerBoundariesForDate,
  resolveIbadahDayContext
} from '../src/lib/ibadah-day';
import { DEFAULT_SETTINGS, type AppSettings } from '../src/types';

function makeSettings(patch: Partial<AppSettings> = {}): AppSettings {
  return { ...DEFAULT_SETTINGS, ...patch };
}

describe('Logik Sempadan Hari Ibadah (Tengah Malam, Subuh, Maghrib)', () => {
  it('mod tengah malam mengikut tarikh kalendar tempatan termasuk peralihan tahun', () => {
    const settings = makeSettings({ resetMode: 'midnight' });
    expect(computeDayKeyForMode(new Date(2026, 11, 31, 23, 59, 0), 'midnight', settings)).toBe('2026-12-31');
    expect(computeDayKeyForMode(new Date(2027, 0, 1, 0, 0, 0), 'midnight', settings)).toBe('2027-01-01');
  });

  it('mod Subuh mengekalkan hari semalam sebelum waktu Subuh dan bertukar pada waktu Subuh', () => {
    const settings = makeSettings({
      resetMode: 'subuh',
      zoneCode: 'SBH07',
      manualSubuhTime: '05:10'
    });
    expect(computeDayKeyForMode(new Date(2026, 11, 19, 5, 9, 59), 'subuh', settings)).toBe('2026-12-18');
    expect(computeDayKeyForMode(new Date(2026, 11, 19, 5, 10, 0), 'subuh', settings)).toBe('2026-12-19');
    expect(computeDayKeyForMode(new Date(2026, 11, 19, 23, 30, 0), 'subuh', settings)).toBe('2026-12-19');
  });

  it('mod Maghrib memulakan hari baharu pada waktu Maghrib termasuk sempadan hujung tahun', () => {
    const settings = makeSettings({
      resetMode: 'maghrib',
      zoneCode: 'SBH07',
      manualMaghribTime: '18:12'
    });
    expect(computeDayKeyForMode(new Date(2026, 11, 31, 18, 11, 59), 'maghrib', settings)).toBe('2026-12-31');
    expect(computeDayKeyForMode(new Date(2026, 11, 31, 18, 12, 0), 'maghrib', settings)).toBe('2027-01-01');
  });

  it('pengiraan luar talian adhan-js JAKIM untuk Kota Kinabalu (SBH07) menghasilkan waktu Subuh dan Maghrib munasabah', () => {
    const settings = makeSettings({ zoneCode: 'SBH07' });
    const bounds = getPrayerBoundariesForDate(new Date(2026, 11, 19), settings);
    expect(bounds.isManualSubuh).toBe(false);
    expect(bounds.isManualMaghrib).toBe(false);
    // Nilaikan dalam zon masa Asia/Kuala_Lumpur supaya ujian bebas daripada zon masa pelayan CI (UTC)
    const toMytMinutes = (d: Date): number => {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kuala_Lumpur',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      }).formatToParts(d);
      const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
      const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
      return h * 60 + m;
    };
    const subuhMinutes = toMytMinutes(bounds.subuh);
    const maghribMinutes = toMytMinutes(bounds.maghrib);
    expect(subuhMinutes).toBeGreaterThanOrEqual(4 * 60 + 30);
    expect(subuhMinutes).toBeLessThanOrEqual(6 * 60);
    expect(maghribMinutes).toBeGreaterThanOrEqual(17 * 60 + 30);
    expect(maghribMinutes).toBeLessThanOrEqual(19 * 60);
  });

  it('pelarasan minit Subuh dan Maghrib menganjakkan masa secara tepat', () => {
    const base = getPrayerBoundariesForDate(new Date(2026, 11, 19), makeSettings({ zoneCode: 'SBH07' }));
    const shifted = getPrayerBoundariesForDate(
      new Date(2026, 11, 19),
      makeSettings({ zoneCode: 'SBH07', subuhOffsetMin: 4, maghribOffsetMin: -3 })
    );
    expect(Math.round((shifted.subuh.getTime() - base.subuh.getTime()) / 60000)).toBe(4);
    expect(Math.round((shifted.maghrib.getTime() - base.maghrib.getTime()) / 60000)).toBe(-3);
  });

  it('pertukaran mod reset berkuat kuasa pada pertukaran hari berikutnya tanpa mengubah hari semasa', () => {
    const settings = makeSettings({
      resetMode: 'midnight',
      pendingResetMode: { mode: 'maghrib', effectiveAfterDayKey: '2026-12-19' },
      manualMaghribTime: '18:15'
    });

    // Masih 19 Disember: kekalkan hari 2026-12-19, belum dinaikkan
    const duringToday = resolveIbadahDayContext(new Date(2026, 11, 19, 20, 0, 0), settings);
    expect(duringToday.dayKey).toBe('2026-12-19');
    expect(duringToday.shouldPromotePendingMode).toBe(false);

    // Masuk 20 Disember: mod baharu (maghrib) mula berkuat kuasa
    const nextDay = resolveIbadahDayContext(new Date(2026, 11, 20, 8, 0, 0), settings);
    expect(nextDay.shouldPromotePendingMode).toBe(true);
    expect(nextDay.activeMode).toBe('maghrib');
    expect(nextDay.dayKey).toBe('2026-12-20');
  });

  it('getNextBoundaryInfo sentiasa memulangkan masa sempadan masa hadapan', () => {
    const settings = makeSettings({ resetMode: 'maghrib', manualMaghribTime: '18:10' });
    const before = new Date(2026, 11, 19, 17, 0, 0);
    const infoBefore = getNextBoundaryInfo(before, settings);
    expect(infoBefore.boundaryDate.getTime()).toBeGreaterThan(before.getTime());
    expect(infoBefore.boundaryDate.getDate()).toBe(19);

    const after = new Date(2026, 11, 19, 19, 0, 0);
    const infoAfter = getNextBoundaryInfo(after, settings);
    expect(infoAfter.boundaryDate.getTime()).toBeGreaterThan(after.getTime());
    expect(infoAfter.boundaryDate.getDate()).toBe(20);
  });
});
