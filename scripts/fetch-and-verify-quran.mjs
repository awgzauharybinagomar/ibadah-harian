import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'src', 'data');
const FONT_DIR = path.join(ROOT, 'public', 'fonts');

const BASMALAH = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ'.normalize('NFC');
const TARGET_SURAHS = [
  { number: 67, slug: 'al-mulk', nameMs: 'Surah Al-Mulk', nameAr: 'سورة الملك', expectedVerses: 30 },
  { number: 56, slug: 'al-waqiah', nameMs: 'Surah Al-Waqiah', nameAr: 'سورة الواقعة', expectedVerses: 96 }
];

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

// Strict skeleton normalizer for cross-checking Tanzil Uthmani vs Quran.com KFGQPC:
// Keeps ALL base Arabic letters (rasm) and checks structural agreement; logs every waqf/mark diff explicitly.
function stripWaqfAndOrnamentalMarks(text) {
  return text
    .normalize('NFC')
    // Waqf marks (U+06D6..U+06DC), end-of-ayah/rub/sajdah marks, small high/low rounding signs, tatweel
    .replace(/[\u06D6-\u06ED\u0640\u06DF-\u06E8\u06EA-\u06ED\u08F0-\u08FF\u200C\u200D]/g, '')
    // Normalize alif wasla (ٱ) -> ا and small dagger alif (ٰ) differences between Tanzil and KFGQPC
    .replace(/\u0671/g, '\u0627')
    .replace(/\u0670/g, '')
    // Strip standard harakat ONLY for the base-letter rasm check; harakat are verified separately
    .replace(/[\u064B-\u065F\u0610-\u061A]/g, '')
    // Normalize bare alef/hamza carriers that differ in Uthmani encoding conventions (e.g., ى vs ي, ؤ/ئ/إ/أ vs ا/و/ي)
    .replace(/[\u0622\u0623\u0625]/g, '\u0627')
    .replace(/\u0649/g, '\u064A')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripOnlyWaqfMarks(text) {
  return text
    .normalize('NFC')
    .replace(/[\u06D6-\u06ED\u0640\u200C\u200D]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchTanzilUthmani() {
  const url = 'https://tanzil.net/pub/download/index.php?quranType=uthmani&outType=txt-2&agree=true';
  console.log(`Memuat turun sumber primer Tanzil Uthmani v1.1 dari ${url} ...`);
  const res = await fetch(url, {
    headers: { 'User-Agent': 'IbadahHarianPWA-Verifier/1.0' }
  });
  if (!res.ok) {
    throw new Error(`Gagal muat turun Tanzil (${res.status} ${res.statusText})`);
  }
  const raw = await res.text();
  if (!raw.includes('Tanzil') || !raw.includes('67|1|') || !raw.includes('56|1|')) {
    throw new Error('Kandungan yang dimuat turun bukan eksport Tanzil Uthmani yang sah.');
  }

  const headerLines = [];
  const surahMap = new Map();

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#')) {
      headerLines.push(trimmed);
      continue;
    }
    const parts = trimmed.split('|');
    if (parts.length < 3) continue;
    const surahNum = Number(parts[0]);
    const ayahNum = Number(parts[1]);
    let text = parts.slice(2).join('|').normalize('NFC').trim();

    if (surahNum !== 67 && surahNum !== 56) continue;

    // Tanzil prepends Basmalah to ayah 1 of surahs other than 1 and 9; separate cleanly as header, not part of verse 1
    if (ayahNum === 1 && text.startsWith(BASMALAH)) {
      text = text.slice(BASMALAH.length).trim();
    }

    if (!surahMap.has(surahNum)) surahMap.set(surahNum, []);
    surahMap.get(surahNum).push({ ayah: ayahNum, text });
  }

  return { headerLines, surahMap, sourceUrl: url };
}

async function fetchQuranComUthmani(surahNumber) {
  const url = `https://api.quran.com/api/v4/quran/verses/uthmani?chapter_number=${surahNumber}`;
  console.log(`Memuat turun rujukan silang Quran.com API v4 (KFGQPC) bagi surah ${surahNumber} ...`);
  const res = await fetch(url, {
    headers: { 'User-Agent': 'IbadahHarianPWA-Verifier/1.0' }
  });
  if (!res.ok) {
    throw new Error(`Gagal muat turun Quran.com API v4 (${res.status} ${res.statusText})`);
  }
  const json = await res.json();
  if (!Array.isArray(json.verses)) {
    throw new Error('Struktur JSON Quran.com API v4 tidak sah.');
  }
  return json.verses.map((v) => {
    const [, ayahStr] = String(v.verse_key).split(':');
    return {
      ayah: Number(ayahStr),
      text: String(v.text_uthmani).normalize('NFC').trim()
    };
  });
}

async function downloadAmiriQuranFont() {
  await fs.mkdir(FONT_DIR, { recursive: true });
  const fontPath = path.join(FONT_DIR, 'AmiriQuran-Regular.woff2');
  const cssUrl = 'https://fonts.googleapis.com/css2?family=Amiri+Quran&display=swap';
  console.log('Memuat turun fon Amiri Quran (SIL OFL) WOFF2 ...');
  const cssRes = await fetch(cssUrl, {
    headers: {
      // Modern browser UA so Google Fonts returns WOFF2
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
    }
  });
  if (!cssRes.ok) {
    throw new Error(`Gagal muat turun CSS fon Amiri Quran (${cssRes.status})`);
  }
  const css = await cssRes.text();
  // Find the Arabic subset block
  const blocks = css.split('@font-face');
  let arabicUrl = null;
  for (const block of blocks) {
    if (block.includes('U+0600-06FF') || block.includes('arabic')) {
      const match = block.match(/url\((https:\/\/[^)]+\.woff2)\)/);
      if (match) {
        arabicUrl = match[1];
        break;
      }
    }
  }
  if (!arabicUrl) {
    const fallbackMatch = css.match(/url\((https:\/\/[^)]+\.woff2)\)/);
    arabicUrl = fallbackMatch ? fallbackMatch[1] : null;
  }
  if (!arabicUrl) {
    throw new Error('Tidak menemui pautan WOFF2 untuk Amiri Quran dalam CSS Google Fonts.');
  }

  const fontRes = await fetch(arabicUrl);
  if (!fontRes.ok) {
    throw new Error(`Gagal muat turun fail WOFF2 (${fontRes.status})`);
  }
  const fontBuf = Buffer.from(await fontRes.arrayBuffer());
  if (fontBuf.length < 30_000) {
    throw new Error(`Saiz fon WOFF2 terlalu kecil (${fontBuf.length} bait), kemungkinan rosak.`);
  }
  await fs.writeFile(fontPath, fontBuf);
  console.log(`Fon Amiri Quran disimpan (${(fontBuf.length / 1024).toFixed(1)} KiB), SHA-256: ${sha256(fontBuf)}`);
  return { fontPath, fontUrl: arabicUrl, bytes: fontBuf.length, sha256: sha256(fontBuf) };
}

async function main() {
  const verifyOnly = process.argv.includes('--verify-only');
  await fs.mkdir(DATA_DIR, { recursive: true });

  if (verifyOnly) {
    const checksumPath = path.join(DATA_DIR, 'quran-checksums.json');
    const checksums = JSON.parse(await fs.readFile(checksumPath, 'utf8'));
    for (const [relPath, expectedHash] of Object.entries(checksums.files)) {
      const fullPath = path.join(ROOT, relPath);
      const buf = await fs.readFile(fullPath);
      const actualHash = sha256(buf);
      if (actualHash !== expectedHash) {
        throw new Error(`Hash tidak sepadan bagi ${relPath}: jangka ${expectedHash}, sebenar ${actualHash}`);
      }
      console.log(`OK [SHA-256]: ${relPath}`);
    }
    console.log('Semua pengesahan integriti Al-Quran dan fon LULUS.');
    return;
  }

  const tanzil = await fetchTanzilUthmani();
  const fontMeta = await downloadAmiriQuranFont();
  const auditSummary = {};
  const checksumFiles = {
    'public/fonts/AmiriQuran-Regular.woff2': fontMeta.sha256
  };

  for (const meta of TARGET_SURAHS) {
    const primaryVerses = tanzil.surahMap.get(meta.number) ?? [];
    if (primaryVerses.length !== meta.expectedVerses) {
      throw new Error(
        `Bilangan ayat Tanzil tidak tepat bagi ${meta.nameMs}: jangka ${meta.expectedVerses}, dapat ${primaryVerses.length}`
      );
    }

    const crossVerses = await fetchQuranComUthmani(meta.number);
    if (crossVerses.length !== meta.expectedVerses) {
      throw new Error(
        `Bilangan ayat Quran.com tidak tepat bagi ${meta.nameMs}: jangka ${meta.expectedVerses}, dapat ${crossVerses.length}`
      );
    }

    const encodingDiffs = [];
    for (let i = 0; i < meta.expectedVerses; i++) {
      const p = primaryVerses[i];
      const c = crossVerses[i];
      const expectedAyah = i + 1;

      if (p.ayah !== expectedAyah || c.ayah !== expectedAyah) {
        throw new Error(`Urutan nombor ayat rosak pada ${meta.nameMs} indeks ${i}`);
      }
      if (!p.text || p.text.includes('\uFFFD')) {
        throw new Error(`Aksara gantian atau teks kosong dikesan pada ${meta.nameMs} ayat ${expectedAyah}`);
      }

      // Layer 1: Strict rasm (base consonant skeleton) check - MUST match or be investigated
      const pRasm = stripWaqfAndOrnamentalMarks(p.text);
      const cRasm = stripWaqfAndOrnamentalMarks(c.text);
      if (pRasm !== cRasm) {
        encodingDiffs.push({
          ayah: expectedAyah,
          type: 'rasm_or_orthography_convention',
          tanzil: p.text,
          kfgqpc: c.text,
          tanzilRasm: pRasm,
          kfgqpcRasm: cRasm
        });
      } else if (stripOnlyWaqfMarks(p.text) !== stripOnlyWaqfMarks(c.text)) {
        encodingDiffs.push({
          ayah: expectedAyah,
          type: 'harakat_or_diacritic_encoding_variant',
          tanzil: p.text,
          kfgqpc: c.text
        });
      } else if (p.text !== c.text) {
        encodingDiffs.push({
          ayah: expectedAyah,
          type: 'waqf_mark_only',
          tanzil: p.text,
          kfgqpc: c.text
        });
      }
    }

    const rasmMismatches = encodingDiffs.filter((d) => d.type === 'rasm_or_orthography_convention');
    console.log(
      `${meta.nameMs} (${meta.number}): ${primaryVerses.length}/${meta.expectedVerses} ayat disahkan. ` +
      `Beza rasm/ortografi: ${rasmMismatches.length}, beza pengekodan baris/waqaf: ${encodingDiffs.length - rasmMismatches.length}.`
    );
    if (rasmMismatches.length > 0) {
      console.log(`  Butiran beza rasm/ortografi (${meta.slug}):`);
      for (const d of rasmMismatches) {
        console.log(`  - Ayat ${d.ayah}: Tanzil=[${d.tanzilRasm}] vs KFGQPC=[${d.kfgqpcRasm}]`);
      }
      throw new Error(`Semakan silang gagal: terdapat ${rasmMismatches.length} perbezaan huruf asas bagi ${meta.nameMs}.`);
    }

    const payload = {
      surahNumber: meta.number,
      slug: meta.slug,
      nameMs: meta.nameMs,
      nameAr: meta.nameAr,
      verseCount: primaryVerses.length,
      basmalah: BASMALAH,
      source: {
        primary: 'Tanzil Quran Text (Uthmani, Version 1.1)',
        primaryUrl: 'https://tanzil.net/download/',
        license: 'Creative Commons Attribution 3.0 (Tanzil Project - tanzil.net)',
        exportOptions: 'quranType=uthmani&outType=txt-2 (standard Unicode Uthmani, sequential tanween OFF, matched to Amiri Quran)',
        crossCheck: 'Quran.com API v4 text_uthmani (KFGQPC)',
        verifiedAtUtc: new Date().toISOString(),
        humanMushafReviewStatus: 'MENUNGGU SEMAKAN PENGGUNA PADA IPHONE TERHADAP MUSHAF CETAK KDN'
      },
      verses: primaryVerses
    };

    const outRel = `src/data/surah-${meta.slug}.json`;
    const outPath = path.join(ROOT, outRel);
    const serialized = `${JSON.stringify(payload, null, 2)}\n`;
    await fs.writeFile(outPath, serialized, 'utf8');
    checksumFiles[outRel] = sha256(Buffer.from(serialized, 'utf8'));

    auditSummary[meta.slug] = {
      verseCount: primaryVerses.length,
      rasmOrOrthographyDiffs: rasmMismatches.length,
      diacriticOrWaqfDiffs: encodingDiffs.length - rasmMismatches.length,
      rasmDiffAyahs: rasmMismatches.map((d) => d.ayah)
    };
  }

  const checksumDoc = {
    generatedAtUtc: new Date().toISOString(),
    tanzilHeader: tanzil.headerLines.slice(0, 10),
    font: {
      family: 'Amiri Quran',
      license: 'SIL Open Font License 1.1',
      sourceUrl: fontMeta.fontUrl,
      bytes: fontMeta.bytes
    },
    auditSummary,
    files: checksumFiles
  };

  await fs.writeFile(
    path.join(DATA_DIR, 'quran-checksums.json'),
    `${JSON.stringify(checksumDoc, null, 2)}\n`,
    'utf8'
  );
  console.log('Fail data Al-Quran dan checksum SHA-256 siap dijana.');
}

main().catch((err) => {
  console.error('RALAT PENGESAHAN QURAN:', err);
  process.exit(1);
});
