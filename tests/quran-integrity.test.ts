import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import alMulk from '../src/data/surah-al-mulk.json';
import alWaqiah from '../src/data/surah-al-waqiah.json';
import checksums from '../src/data/quran-checksums.json';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function sha256File(relPath: string): string {
  const buf = fs.readFileSync(path.join(ROOT, relPath));
  return crypto.createHash('sha256').update(buf).digest('hex');
}

describe('Integriti Teks Al-Quran dan Fon Tempatan', () => {
  it('Surah Al-Mulk mempunyai tepat 30 ayat, Basmalah berasingan dan tanpa aksara rosak', () => {
    expect(alMulk.surahNumber).toBe(67);
    expect(alMulk.verseCount).toBe(30);
    expect(alMulk.verses).toHaveLength(30);
    expect(alMulk.basmalah.length).toBeGreaterThan(10);
    // Pastikan ayat 1 bermula dengan Tabaraka (bukan Basmalah)
    expect(alMulk.verses[0].text.startsWith(alMulk.basmalah)).toBe(false);
    expect(alMulk.verses[0].text).toContain('تَبَٰرَكَ');

    alMulk.verses.forEach((v, idx) => {
      expect(v.ayah).toBe(idx + 1);
      expect(v.text.trim().length).toBeGreaterThan(0);
      expect(v.text).not.toContain('\uFFFD');
      expect(v.text).toBe(v.text.normalize('NFC'));
    });
  });

  it('Surah Al-Waqiah mempunyai tepat 96 ayat, Basmalah berasingan dan tanpa aksara rosak', () => {
    expect(alWaqiah.surahNumber).toBe(56);
    expect(alWaqiah.verseCount).toBe(96);
    expect(alWaqiah.verses).toHaveLength(96);
    expect(alWaqiah.basmalah.length).toBeGreaterThan(10);
    // Pastikan ayat 1 bermula dengan Idha waqa'atil waqi'ah (bukan Basmalah)
    expect(alWaqiah.verses[0].text.startsWith(alWaqiah.basmalah)).toBe(false);
    expect(alWaqiah.verses[0].text).toContain('إِذَا');

    alWaqiah.verses.forEach((v, idx) => {
      expect(v.ayah).toBe(idx + 1);
      expect(v.text.trim().length).toBeGreaterThan(0);
      expect(v.text).not.toContain('\uFFFD');
      expect(v.text).toBe(v.text.normalize('NFC'));
    });
  });

  it('semakan silang Tanzil vs KFGQPC mencatat sifar perbezaan rasm huruf asas', () => {
    expect(checksums.auditSummary['al-mulk'].rasmOrOrthographyDiffs).toBe(0);
    expect(checksums.auditSummary['al-waqiah'].rasmOrOrthographyDiffs).toBe(0);
  });

  it('hash SHA-256 semua fail data surah dan fon Amiri Quran sepadan dengan kunci', () => {
    for (const [relPath, expectedHash] of Object.entries(checksums.files)) {
      expect(sha256File(relPath)).toBe(expectedHash);
    }
  });
});
