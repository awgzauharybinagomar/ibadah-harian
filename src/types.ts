export type ZikirId = 'tasbih' | 'tahmid' | 'tahlil' | 'takbir';
export type ZikirTabId = ZikirId | 'bebas';
export type ThemeMode = 'dark' | 'light';
export type BackdropPattern = 'mihrab' | 'geometry' | 'mushaf' | 'plain';
export type ResetMode = 'midnight' | 'subuh' | 'maghrib';
export type FontSizeKey = 'sm' | 'md' | 'lg' | 'xl';
export type AppView = 'zikir' | 'semak' | 'surah' | 'sejarah' | 'tetapan';
export type SurahSlug = 'al-mulk' | 'al-waqiah';

export interface ZikirDefinition {
  id: ZikirId;
  nameMs: string;
  arabic: string;
  transliteration: string;
  meaningMs: string;
  target: number;
}

export const ZIKIR_LIST: readonly ZikirDefinition[] = [
  {
    id: 'tasbih',
    nameMs: 'Tasbih',
    arabic: 'سُبْحَانَ ٱللَّهِ',
    transliteration: 'Subhanallah',
    meaningMs: 'Maha Suci Allah',
    target: 33
  },
  {
    id: 'tahmid',
    nameMs: 'Tahmid',
    arabic: 'ٱلْحَمْدُ لِلَّهِ',
    transliteration: 'Alhamdulillah',
    meaningMs: 'Segala puji bagi Allah',
    target: 33
  },
  {
    id: 'tahlil',
    nameMs: 'Tahlil',
    arabic: 'لَا إِلَٰهَ إِلَّا ٱللَّهُ',
    transliteration: 'La ilaha illallah',
    meaningMs: 'Tiada tuhan melainkan Allah',
    target: 33
  },
  {
    id: 'takbir',
    nameMs: 'Takbir',
    arabic: 'ٱللَّهُ أَكْبَرُ',
    transliteration: 'Allahuakbar',
    meaningMs: 'Allah Maha Besar',
    target: 33
  }
] as const;

export interface FreeZikirState {
  count: number;
  label: string;
  target: number | null;
}

export interface DayRecord {
  dayKey: string;
  zikir: Record<ZikirId, number>;
  freeZikir: FreeZikirState;
  surahAlMulk: boolean;
  surahAlWaqiah: boolean;
  quranPages: number;
  lastQuranPage: number | null;
  updatedAt: string;
}

export interface PendingResetMode {
  mode: ResetMode;
  effectiveAfterDayKey: string;
}

export interface AppSettings {
  theme: ThemeMode;
  backdrop: BackdropPattern;
  soundEnabled: boolean;
  autoAdvanceZikir: boolean;
  resetMode: ResetMode;
  pendingResetMode: PendingResetMode | null;
  zoneCode: string;
  subuhOffsetMin: number;
  maghribOffsetMin: number;
  manualSubuhTime: string | null;
  manualMaghribTime: string | null;
  fontSize: FontSizeKey;
  lastQuranPageBookmark: number | null;
  dismissedInstallTip: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  backdrop: 'mihrab',
  soundEnabled: false,
  autoAdvanceZikir: false,
  resetMode: 'midnight',
  pendingResetMode: null,
  zoneCode: 'SBH07',
  subuhOffsetMin: 0,
  maghribOffsetMin: 0,
  manualSubuhTime: null,
  manualMaghribTime: null,
  fontSize: 'md',
  lastQuranPageBookmark: null,
  dismissedInstallTip: false
};

export function createEmptyDayRecord(dayKey: string, lastQuranPageBookmark: number | null = null): DayRecord {
  return {
    dayKey,
    zikir: {
      tasbih: 0,
      tahmid: 0,
      tahlil: 0,
      takbir: 0
    },
    freeZikir: {
      count: 0,
      label: 'Zikir Bebas',
      target: null
    },
    surahAlMulk: false,
    surahAlWaqiah: false,
    quranPages: 0,
    lastQuranPage: lastQuranPageBookmark,
    updatedAt: new Date().toISOString()
  };
}

export interface SurahVerse {
  ayah: number;
  text: string;
}

export interface SurahData {
  surahNumber: number;
  slug: SurahSlug;
  nameMs: string;
  nameAr: string;
  verseCount: number;
  basmalah: string;
  source: {
    primary: string;
    primaryUrl: string;
    license: string;
    exportOptions: string;
    crossCheck: string;
    verifiedAtUtc: string;
    humanMushafReviewStatus: string;
  };
  verses: SurahVerse[];
}

export interface BackupPayload {
  schema: 'ibadah-harian-backup';
  version: 1;
  exportedAt: string;
  settings: AppSettings;
  records: DayRecord[];
}
