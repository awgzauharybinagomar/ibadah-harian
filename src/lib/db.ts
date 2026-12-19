import {
  DEFAULT_SETTINGS,
  createEmptyDayRecord,
  type AppSettings,
  type BackupPayload,
  type DayRecord
} from '../types';

const DB_NAME = 'ibadah-harian-db';
const DB_VERSION = 1;
const STORE_RECORDS = 'records';
const STORE_META = 'meta';
const SETTINGS_KEY = 'app-settings';
const THEME_LOCAL_KEY = 'ibadah-harian-theme';

let dbPromise: Promise<IDBDatabase> | null = null;

export function resetDbConnectionForTests(): void {
  if (dbPromise) {
    dbPromise.then((db) => db.close()).catch(() => {});
  }
  dbPromise = null;
}

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_RECORDS)) {
        db.createObjectStore(STORE_RECORDS, { keyPath: 'dayKey' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };

    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('Gagal membuka IndexedDB.'));
    };
  });

  return dbPromise;
}

function normalizeSettings(raw: Partial<AppSettings> | undefined): AppSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...(raw ?? {})
  };
}

function normalizeDayRecord(raw: Partial<DayRecord>, fallbackDayKey: string): DayRecord {
  const base = createEmptyDayRecord(raw.dayKey ?? fallbackDayKey);
  return {
    dayKey: raw.dayKey ?? fallbackDayKey,
    zikir: {
      tasbih: Math.max(0, Math.min(33, Number(raw.zikir?.tasbih ?? 0) || 0)),
      tahmid: Math.max(0, Math.min(33, Number(raw.zikir?.tahmid ?? 0) || 0)),
      tahlil: Math.max(0, Math.min(33, Number(raw.zikir?.tahlil ?? 0) || 0)),
      takbir: Math.max(0, Math.min(33, Number(raw.zikir?.takbir ?? 0) || 0))
    },
    freeZikir: {
      count: Math.max(0, Number(raw.freeZikir?.count ?? 0) || 0),
      label: typeof raw.freeZikir?.label === 'string' && raw.freeZikir.label.trim()
        ? raw.freeZikir.label.trim().slice(0, 60)
        : 'Zikir Bebas',
      target:
        raw.freeZikir?.target === null || raw.freeZikir?.target === undefined
          ? null
          : Math.max(1, Math.min(100000, Number(raw.freeZikir.target) || 100))
    },
    surahAlMulk: Boolean(raw.surahAlMulk),
    surahAlWaqiah: Boolean(raw.surahAlWaqiah),
    quranPages: Math.max(0, Math.min(604, Number(raw.quranPages ?? 0) || 0)),
    lastQuranPage:
      raw.lastQuranPage === null || raw.lastQuranPage === undefined
        ? null
        : Math.max(1, Math.min(9999, Number(raw.lastQuranPage) || 1)),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : base.updatedAt
  };
}

export function syncThemeHint(theme: AppSettings['theme']): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(THEME_LOCAL_KEY, theme);
    }
  } catch {
    // Abaikan jika localStorage disekat
  }
}

export async function loadSettings(): Promise<AppSettings> {
  const db = await openDatabase();
  return new Promise<AppSettings>((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readonly');
    const store = tx.objectStore(STORE_META);
    const req = store.get(SETTINGS_KEY);
    req.onsuccess = () => {
      const row = req.result as { key: string; value: Partial<AppSettings> } | undefined;
      const settings = normalizeSettings(row?.value);
      syncThemeHint(settings.theme);
      resolve(settings);
    };
    req.onerror = () => reject(req.error ?? new Error('Gagal membaca tetapan.'));
  });
}

export async function saveSettings(settings: AppSettings): Promise<AppSettings> {
  const normalized = normalizeSettings(settings);
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put({ key: SETTINGS_KEY, value: normalized });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Gagal menyimpan tetapan.'));
    tx.onabort = () => reject(tx.error ?? new Error('Transaksi tetapan dibatalkan.'));
  });
  syncThemeHint(normalized.theme);
  return normalized;
}

export async function loadAllRecords(): Promise<Map<string, DayRecord>> {
  const db = await openDatabase();
  return new Promise<Map<string, DayRecord>>((resolve, reject) => {
    const tx = db.transaction(STORE_RECORDS, 'readonly');
    const req = tx.objectStore(STORE_RECORDS).getAll();
    req.onsuccess = () => {
      const map = new Map<string, DayRecord>();
      const rows = (req.result ?? []) as Partial<DayRecord>[];
      for (const row of rows) {
        if (row.dayKey && /^\d{4}-\d{2}-\d{2}$/.test(row.dayKey)) {
          map.set(row.dayKey, normalizeDayRecord(row, row.dayKey));
        }
      }
      resolve(map);
    };
    req.onerror = () => reject(req.error ?? new Error('Gagal memuatkan rekod sejarah.'));
  });
}

// Satu tindakan pengguna = satu transaksi atomik baca-ubah-tulis IndexedDB
export async function mutateDayRecord(
  dayKey: string,
  defaultBookmark: number | null,
  updater: (current: DayRecord) => DayRecord
): Promise<DayRecord> {
  const db = await openDatabase();
  return new Promise<DayRecord>((resolve, reject) => {
    const tx = db.transaction(STORE_RECORDS, 'readwrite');
    const store = tx.objectStore(STORE_RECORDS);
    const getReq = store.get(dayKey);
    let updated: DayRecord | null = null;

    getReq.onsuccess = () => {
      const existing = getReq.result
        ? normalizeDayRecord(getReq.result as Partial<DayRecord>, dayKey)
        : createEmptyDayRecord(dayKey, defaultBookmark);
      const next = normalizeDayRecord(updater(existing), dayKey);
      next.updatedAt = new Date().toISOString();
      updated = next;
      store.put(next);
    };

    getReq.onerror = () => reject(getReq.error ?? new Error('Gagal membaca rekod hari.'));
    tx.oncomplete = () => {
      if (updated) resolve(updated);
      else reject(new Error('Rekod tidak berjaya dikemas kini.'));
    };
    tx.onerror = () => reject(tx.error ?? new Error('Gagal menyimpan rekod hari.'));
    tx.onabort = () => reject(tx.error ?? new Error('Transaksi simpanan dibatalkan.'));
  });
}

export async function exportBackup(): Promise<BackupPayload> {
  const [settings, recordsMap] = await Promise.all([loadSettings(), loadAllRecords()]);
  const records = Array.from(recordsMap.values()).sort((a, b) => a.dayKey.localeCompare(b.dayKey));
  return {
    schema: 'ibadah-harian-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings,
    records
  };
}

export function validateBackupPayload(raw: unknown): BackupPayload {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Fail sandaran bukan objek JSON yang sah.');
  }
  const obj = raw as Record<string, unknown>;
  if (obj.schema !== 'ibadah-harian-backup' || obj.version !== 1) {
    throw new Error('Format atau versi fail sandaran tidak dikenali.');
  }
  if (!Array.isArray(obj.records)) {
    throw new Error('Senarai rekod dalam fail sandaran tiada atau rosak.');
  }
  const settings = normalizeSettings(obj.settings as Partial<AppSettings> | undefined);
  const records: DayRecord[] = [];
  for (const item of obj.records) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<DayRecord>;
    if (typeof rec.dayKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(rec.dayKey)) {
      throw new Error(`Tarikh rekod tidak sah dalam sandaran: ${String(rec.dayKey)}`);
    }
    records.push(normalizeDayRecord(rec, rec.dayKey));
  }
  return {
    schema: 'ibadah-harian-backup',
    version: 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    settings,
    records
  };
}

// Ganti semua data secara atomik dalam satu transaksi
export async function importBackup(payload: BackupPayload): Promise<{ settings: AppSettings; recordsCount: number }> {
  const validated = validateBackupPayload(payload);
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_RECORDS, STORE_META], 'readwrite');
    const recStore = tx.objectStore(STORE_RECORDS);
    const metaStore = tx.objectStore(STORE_META);
    recStore.clear();
    for (const rec of validated.records) {
      recStore.put(rec);
    }
    metaStore.put({ key: SETTINGS_KEY, value: validated.settings });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Gagal mengimport sandaran.'));
    tx.onabort = () => reject(tx.error ?? new Error('Import sandaran dibatalkan.'));
  });
  syncThemeHint(validated.settings.theme);
  return { settings: validated.settings, recordsCount: validated.records.length };
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.persist === 'function') {
      return await navigator.storage.persist();
    }
  } catch {
    // Abaikan jika browser tidak menyokong persist()
  }
  return false;
}
