import './styles/app.css';
import { registerSW } from 'virtual:pwa-register';
import { renderBackdropSvg } from './components/backdrop';
import { ICONS } from './components/icons';
import { MALAYSIA_ZONES, findMalaysiaZone } from './data/malaysia-zones';
import { playTargetCompleteChime, playTasbihClick, unlockAudioOnGesture } from './lib/audio';
import {
  exportBackup,
  importBackup,
  loadAllRecords,
  loadSettings,
  mutateDayRecord,
  requestPersistentStorage,
  saveSettings,
  validateBackupPayload
} from './lib/db';
import {
  formatMalayDateLabel,
  formatTimeMalay,
  getPrayerBoundariesForDate,
  resolveIbadahDayContext
} from './lib/ibadah-day';
import { buildHistoryGrid, calculateStreakStats, getDayProgress } from './lib/streak';
import {
  SURAH_DATA,
  formatAyahEndMark,
  isWakeLockActive,
  isWakeLockSupported,
  reacquireWakeLockIfNeeded,
  setReadingWakeLock
} from './lib/surah-store';
import {
  DEFAULT_SETTINGS,
  ZIKIR_LIST,
  createEmptyDayRecord,
  type AppSettings,
  type AppView,
  type BackdropPattern,
  type DayRecord,
  type FontSizeKey,
  type ResetMode,
  type SurahSlug,
  type ThemeMode,
  type ZikirId,
  type ZikirTabId
} from './types';

interface AppState {
  settings: AppSettings;
  records: Map<string, DayRecord>;
  currentDayKey: string;
  nextBoundaryLabel: string;
  activeView: AppView;
  activeZikirTab: ZikirTabId;
  activeSurah: SurahSlug;
  selectedHistoryDayKey: string;
  offlineReady: boolean;
  updateAvailable: boolean;
  persistentStorageGranted: boolean | null;
  zikirCooldownUntil: number;
  liveAnnouncement: string;
  toastMessage: string | null;
  wakeLockEnabled: boolean;
}

const state: AppState = {
  settings: { ...DEFAULT_SETTINGS },
  records: new Map(),
  currentDayKey: '',
  nextBoundaryLabel: '',
  activeView: 'zikir',
  activeZikirTab: 'tasbih',
  activeSurah: 'al-mulk',
  selectedHistoryDayKey: '',
  offlineReady: false,
  updateAvailable: false,
  persistentStorageGranted: null,
  zikirCooldownUntil: 0,
  liveAnnouncement: '',
  toastMessage: null,
  wakeLockEnabled: false
};

let updateSwCallback: ((reloadPage?: boolean) => Promise<void>) | null = null;
let toastTimer: number | null = null;
let autoAdvanceTimer: number | null = null;
let writeChain: Promise<unknown> = Promise.resolve();

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message: string): void {
  state.toastMessage = message;
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  renderToastOnly();
  toastTimer = window.setTimeout(() => {
    state.toastMessage = null;
    renderToastOnly();
  }, 2800);
}

function renderToastOnly(): void {
  const existing = document.getElementById('app-toast');
  if (existing) existing.remove();
  if (!state.toastMessage) return;
  const el = document.createElement('div');
  el.id = 'app-toast';
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.textContent = state.toastMessage;
  document.body.appendChild(el);
}

function isRunningStandalone(): boolean {
  const mq = window.matchMedia?.('(display-mode: standalone)').matches;
  const iosStandalone = Boolean((navigator as unknown as { standalone?: boolean }).standalone);
  return Boolean(mq || iosStandalone);
}

function applyThemeAndBackdrop(): void {
  document.documentElement.setAttribute('data-theme', state.settings.theme);
  const metaTheme = document.getElementById('meta-theme-color');
  if (metaTheme) {
    metaTheme.setAttribute('content', state.settings.theme === 'light' ? '#faf4e6' : '#061b14');
  }
  const backdropEl = document.getElementById('backdrop-layer');
  if (backdropEl) {
    backdropEl.innerHTML = renderBackdropSvg(state.settings.backdrop);
  }
}

function getTodayRecord(): DayRecord {
  const existing = state.records.get(state.currentDayKey);
  if (existing) return existing;
  return createEmptyDayRecord(state.currentDayKey, state.settings.lastQuranPageBookmark);
}

async function refreshDayContext(persistPromotion = true): Promise<boolean> {
  const now = new Date();
  const resolved = resolveIbadahDayContext(now, state.settings);
  const changedDay = resolved.dayKey !== state.currentDayKey;

  if (resolved.shouldPromotePendingMode && state.settings.pendingResetMode) {
    state.settings = {
      ...state.settings,
      resetMode: resolved.activeMode,
      pendingResetMode: null
    };
    if (persistPromotion) {
      await saveSettings(state.settings);
    }
  }

  state.currentDayKey = resolved.dayKey;
  state.nextBoundaryLabel = resolved.nextBoundary.labelMs;
  if (!state.selectedHistoryDayKey || changedDay) {
    state.selectedHistoryDayKey = resolved.dayKey;
  }
  return changedDay;
}

function enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
  const next = writeChain.then(task, task);
  writeChain = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

async function updateTodayRecord(updater: (rec: DayRecord) => DayRecord): Promise<DayRecord> {
  return enqueueWrite(async () => {
    await refreshDayContext(true);
    const updated = await mutateDayRecord(
      state.currentDayKey,
      state.settings.lastQuranPageBookmark,
      updater
    );
    state.records.set(updated.dayKey, updated);
    return updated;
  });
}

async function persistSettings(patch: Partial<AppSettings>): Promise<void> {
  await enqueueWrite(async () => {
    state.settings = await saveSettings({ ...state.settings, ...patch });
    applyThemeAndBackdrop();
    await refreshDayContext(false);
  });
}

function getNextZikirTab(current: ZikirId): ZikirId | null {
  const idx = ZIKIR_LIST.findIndex((z) => z.id === current);
  if (idx >= 0 && idx < ZIKIR_LIST.length - 1) {
    return ZIKIR_LIST[idx + 1].id;
  }
  return null;
}

function cancelAutoAdvance(): void {
  if (autoAdvanceTimer !== null) {
    window.clearTimeout(autoAdvanceTimer);
    autoAdvanceTimer = null;
  }
}

function animateCounterFeedback(): void {
  const btn = document.getElementById('zikir-counter-btn');
  const ripple = document.getElementById('counter-ripple');
  if (btn) {
    btn.classList.remove('pulse');
    void btn.offsetWidth;
    btn.classList.add('pulse');
    window.setTimeout(() => btn.classList.remove('pulse'), 180);
  }
  if (ripple) {
    ripple.classList.remove('animate');
    void ripple.offsetWidth;
    ripple.classList.add('animate');
  }
}

async function handleZikirTap(): Promise<void> {
  unlockAudioOnGesture();
  cancelAutoAdvance();

  const nowMs = Date.now();
  if (nowMs < state.zikirCooldownUntil) return;

  const tab = state.activeZikirTab;
  const currentRec = getTodayRecord();

  if (tab === 'bebas') {
    const nextCount = currentRec.freeZikir.count + 1;
    const hitTarget =
      currentRec.freeZikir.target !== null && nextCount === currentRec.freeZikir.target;

    if (hitTarget) {
      playTargetCompleteChime(state.settings.soundEnabled);
      state.liveAnnouncement = `Sasaran zikir bebas ${nextCount} dicapai.`;
      showToast(`Sasaran ${nextCount} zikir bebas dicapai.`);
    } else {
      playTasbihClick(state.settings.soundEnabled);
      state.liveAnnouncement = `Zikir bebas ${nextCount}.`;
    }

    await updateTodayRecord((rec) => ({
      ...rec,
      freeZikir: { ...rec.freeZikir, count: rec.freeZikir.count + 1 }
    }));
    renderApp();
    animateCounterFeedback();
    return;
  }

  const def = ZIKIR_LIST.find((z) => z.id === tab)!;
  const currentCount = currentRec.zikir[tab];

  // Kunci pada 33 supaya ketukan pantas tidak terlajak masuk zikir berikutnya
  if (currentCount >= def.target) {
    state.liveAnnouncement = `${def.nameMs} sudah lengkap ${def.target}. Tekan butang Seterusnya.`;
    renderApp();
    return;
  }

  const nextCount = Math.min(def.target, currentCount + 1);
  const justCompleted = nextCount === def.target;

  if (justCompleted) {
    state.zikirCooldownUntil = nowMs + 600;
    playTargetCompleteChime(state.settings.soundEnabled);
    state.liveAnnouncement = `${def.nameMs} selesai ${def.target} daripada ${def.target}.`;
  } else {
    playTasbihClick(state.settings.soundEnabled);
    state.liveAnnouncement = `${def.nameMs} ${nextCount} daripada ${def.target}.`;
  }

  await updateTodayRecord((rec) => ({
    ...rec,
    zikir: { ...rec.zikir, [tab]: Math.min(def.target, rec.zikir[tab] + 1) }
  }));

  renderApp();
  animateCounterFeedback();

  if (justCompleted && state.settings.autoAdvanceZikir) {
    const nextTab = getNextZikirTab(tab);
    if (nextTab) {
      autoAdvanceTimer = window.setTimeout(() => {
        state.activeZikirTab = nextTab;
        renderApp();
      }, 950);
    }
  }
}

async function handleZikirUndo(): Promise<void> {
  cancelAutoAdvance();
  const tab = state.activeZikirTab;
  if (tab === 'bebas') {
    await updateTodayRecord((rec) => ({
      ...rec,
      freeZikir: { ...rec.freeZikir, count: Math.max(0, rec.freeZikir.count - 1) }
    }));
  } else {
    await updateTodayRecord((rec) => ({
      ...rec,
      zikir: { ...rec.zikir, [tab]: Math.max(0, rec.zikir[tab] - 1) }
    }));
  }
  renderApp();
}

async function handleZikirReset(): Promise<void> {
  cancelAutoAdvance();
  const tab = state.activeZikirTab;
  const label =
    tab === 'bebas'
      ? getTodayRecord().freeZikir.label
      : ZIKIR_LIST.find((z) => z.id === tab)?.nameMs ?? tab;

  if (!window.confirm(`Tetapkan semula kiraan ${label} hari ini kepada 0?`)) {
    return;
  }

  if (tab === 'bebas') {
    await updateTodayRecord((rec) => ({
      ...rec,
      freeZikir: { ...rec.freeZikir, count: 0 }
    }));
  } else {
    await updateTodayRecord((rec) => ({
      ...rec,
      zikir: { ...rec.zikir, [tab]: 0 }
    }));
  }
  showToast(`Kiraan ${label} ditetapkan semula.`);
  renderApp();
}

function renderHeader(): string {
  const dateLabel = formatMalayDateLabel(state.currentDayKey);
  const soundOn = state.settings.soundEnabled;
  const isDark = state.settings.theme === 'dark';

  return `
    <header class="app-header">
      <div class="header-title-group">
        <h1 class="header-title">Ibadah Harian</h1>
        <div class="header-subtitle">
          <span>${escapeHtml(dateLabel)}</span>
          ${state.offlineReady ? '<span class="offline-dot">Sedia luar talian</span>' : ''}
        </div>
      </div>
      <div class="header-actions">
        <button
          type="button"
          class="pill-toggle"
          data-action="toggle-sound"
          aria-pressed="${soundOn ? 'true' : 'false'}"
          aria-label="${soundOn ? 'Matikan bunyi tasbih' : 'Hidupkan bunyi tasbih'}"
        >
          ${soundOn ? ICONS.soundOn : ICONS.soundOff}
          <span>${soundOn ? 'Bunyi: Hidup' : 'Bunyi: Mati'}</span>
        </button>
        <button
          type="button"
          class="icon-btn"
          data-action="toggle-theme"
          aria-label="${isDark ? 'Tukar ke tema terang mushaf' : 'Tukar ke tema gelap mihrab'}"
          title="${isDark ? 'Tema Terang' : 'Tema Gelap'}"
        >
          ${isDark ? ICONS.sun : ICONS.moon}
        </button>
      </div>
    </header>
  `;
}

function renderBanners(): string {
  const banners: string[] = [];

  if (state.updateAvailable) {
    banners.push(`
      <div class="info-banner" role="status">
        <span>Versi baharu aplikasi tersedia.</span>
        <div class="info-banner-actions">
          <button type="button" class="btn-xs" data-action="apply-sw-update">Muat semula</button>
        </div>
      </div>
    `);
  }

  if (!isRunningStandalone() && !state.settings.dismissedInstallTip) {
    banners.push(`
      <div class="info-banner">
        <span>Pasang di iPhone: ketik ikon <strong>Kongsi</strong> di Safari, kemudian pilih <strong>Tambah ke Skrin Utama</strong> untuk simpanan data yang lebih stabil.</span>
        <div class="info-banner-actions">
          <button type="button" class="btn-xs ghost" data-action="dismiss-install-tip" aria-label="Tutup panduan pasang">Tutup</button>
        </div>
      </div>
    `);
  }

  if (banners.length === 0) return '';
  return `<div class="banner-stack">${banners.join('')}</div>`;
}

function renderZikirView(): string {
  const rec = getTodayRecord();
  const tab = state.activeZikirTab;

  const tabsHtml = [
    ...ZIKIR_LIST.map((def) => {
      const count = rec.zikir[def.id];
      const done = count >= def.target;
      return `
        <button
          type="button"
          class="zikir-tab ${tab === def.id ? 'active' : ''} ${done ? 'done' : ''}"
          data-action="select-zikir-tab"
          data-tab="${def.id}"
          aria-pressed="${tab === def.id ? 'true' : 'false'}"
        >
          <span>${def.nameMs}</span>
          <span class="zikir-tab-count">${count}/${def.target}</span>
        </button>
      `;
    }),
    `
      <button
        type="button"
        class="zikir-tab ${tab === 'bebas' ? 'active' : ''}"
        data-action="select-zikir-tab"
        data-tab="bebas"
        aria-pressed="${tab === 'bebas' ? 'true' : 'false'}"
      >
        <span>Bebas</span>
        <span class="zikir-tab-count">${rec.freeZikir.count}</span>
      </button>
    `
  ].join('');

  const radius = 118;
  const circumference = 2 * Math.PI * radius;

  if (tab === 'bebas') {
    const { count, label, target } = rec.freeZikir;
    const progress = target ? Math.min(1, count / target) : (count % 33) / 33;
    const dashOffset = circumference * (1 - progress);
    const complete = target !== null && count >= target;
    const presetTargets: Array<number | null> = [null, 33, 99, 100, 1000];

    return `
      <section class="zikir-stage" aria-label="Pengira Zikir Bebas">
        <div class="zikir-tabs" role="tablist">${tabsHtml}</div>

        <div class="zikir-phrase-card">
          <p class="zikir-translit">${escapeHtml(label)}</p>
          <p class="zikir-meaning">${target ? `Sasaran pilihan: ${target} kali` : 'Mod zikir bebas tanpa had'}</p>
        </div>

        <div class="counter-zone">
          <div class="counter-wrap ${complete ? 'complete' : ''}">
            <svg class="counter-ring" viewBox="0 0 260 260" aria-hidden="true">
              <circle class="counter-ring-track" cx="130" cy="130" r="${radius}" />
              <circle
                class="counter-ring-fill"
                cx="130"
                cy="130"
                r="${radius}"
                stroke-dasharray="${circumference.toFixed(2)}"
                stroke-dashoffset="${dashOffset.toFixed(2)}"
              />
            </svg>
            <button
              type="button"
              id="zikir-counter-btn"
              class="counter-btn"
              data-action="zikir-tap"
              aria-label="Kira ${escapeHtml(label)}. Jumlah semasa ${count}${target ? ` daripada ${target}` : ''}."
            >
              <span id="counter-ripple" class="counter-ripple" aria-hidden="true"></span>
              <span class="counter-number">${count}</span>
              <span class="counter-target">${target ? `daripada ${target}` : 'zikir bebas'}</span>
              <span class="counter-hint">Ketik untuk kira</span>
            </button>
          </div>
        </div>

        <div class="zikir-controls-row">
          <button type="button" class="btn-secondary" data-action="zikir-undo" ${count === 0 ? 'disabled' : ''}>Undur (-1)</button>
          <button type="button" class="btn-secondary btn-danger" data-action="zikir-reset" ${count === 0 ? 'disabled' : ''}>Reset</button>
        </div>

        <div class="card free-config-bar">
          <div>
            <label class="field-label" for="free-label-input">Label Zikir Bebas (contoh: Istighfar, Selawat)</label>
            <input
              id="free-label-input"
              class="text-input"
              type="text"
              maxlength="60"
              value="${escapeHtml(label)}"
              data-action="free-label-change"
              placeholder="Zikir Bebas"
            />
          </div>
          <div>
            <span class="field-label">Sasaran Pilihan</span>
            <div class="free-target-pills">
              ${presetTargets
                .map((val) => {
                  const active = target === val;
                  return `<button type="button" class="chip ${active ? 'active' : ''}" data-action="free-target-set" data-target="${val === null ? 'none' : val}">${val === null ? 'Tiada had' : `${val}x`}</button>`;
                })
                .join('')}
            </div>
          </div>
        </div>
      </section>
    `;
  }

  const def = ZIKIR_LIST.find((z) => z.id === tab)!;
  const count = rec.zikir[tab];
  const complete = count >= def.target;
  const dashOffset = circumference * (1 - Math.min(1, count / def.target));
  const nextTab = getNextZikirTab(tab);
  const nextDef = nextTab ? ZIKIR_LIST.find((z) => z.id === nextTab) : null;
  const allFourDone = ZIKIR_LIST.every((z) => rec.zikir[z.id] >= z.target);

  return `
    <section class="zikir-stage" aria-label="Pengira Zikir Harian">
      <div class="zikir-tabs" role="tablist">${tabsHtml}</div>

      <div class="zikir-phrase-card">
        <p class="zikir-arabic" lang="ar" dir="rtl">${def.arabic}</p>
        <p class="zikir-translit">${def.nameMs} (${def.transliteration})</p>
        <p class="zikir-meaning">${def.meaningMs}</p>
      </div>

      <div class="counter-zone">
        <div class="counter-wrap ${complete ? 'complete' : ''}">
          <svg class="counter-ring" viewBox="0 0 260 260" aria-hidden="true">
            <circle class="counter-ring-track" cx="130" cy="130" r="${radius}" />
            <circle
              class="counter-ring-fill"
              cx="130"
              cy="130"
              r="${radius}"
              stroke-dasharray="${circumference.toFixed(2)}"
              stroke-dashoffset="${dashOffset.toFixed(2)}"
            />
          </svg>
          <button
            type="button"
            id="zikir-counter-btn"
            class="counter-btn"
            data-action="zikir-tap"
            aria-label="Kira ${def.nameMs}. Semasa ${count} daripada ${def.target}."
          >
            <span id="counter-ripple" class="counter-ripple" aria-hidden="true"></span>
            <span class="counter-number">${count}</span>
            <span class="counter-target">daripada ${def.target}</span>
            <span class="counter-hint">${complete ? 'Selesai 33/33' : 'Ketik untuk kira'}</span>
          </button>
        </div>
      </div>

      ${
        complete
          ? `
            <div class="complete-callout" role="status">
              <span class="complete-callout-text">
                ${allFourDone ? 'Alhamdulillah, semua 4 zikir 33x selesai.' : `${def.nameMs} 33/33 selesai.`}
              </span>
              ${
                nextDef
                  ? `<button type="button" class="btn-primary" data-action="select-zikir-tab" data-tab="${nextDef.id}">Seterusnya: ${nextDef.nameMs}</button>`
                  : `<button type="button" class="btn-primary" data-action="go-view" data-view="semak">Lihat Senarai Semak</button>`
              }
            </div>
          `
          : ''
      }

      <div class="zikir-controls-row">
        <button type="button" class="btn-secondary" data-action="zikir-undo" ${count === 0 ? 'disabled' : ''}>Undur (-1)</button>
        <span class="muted-text">Reset seterusnya: ${escapeHtml(state.nextBoundaryLabel)}</span>
        <button type="button" class="btn-secondary btn-danger" data-action="zikir-reset" ${count === 0 ? 'disabled' : ''}>Reset</button>
      </div>
    </section>
  `;
}

function renderChecklistView(): string {
  const rec = getTodayRecord();
  const progress = getDayProgress(rec);
  const stats = calculateStreakStats(state.records, state.currentDayKey);

  const zikirRows = ZIKIR_LIST.map((def) => {
    const count = rec.zikir[def.id];
    const done = count >= def.target;
    return `
      <div class="check-item ${done ? 'done' : ''}">
        <div class="check-item-left">
          <span class="check-badge" aria-hidden="true">${done ? '✓' : ''}</span>
          <div>
            <div class="check-item-title">${def.nameMs} (${def.transliteration})</div>
            <div class="check-item-sub">${count} / ${def.target} kali</div>
          </div>
        </div>
        <div class="check-item-actions">
          <button type="button" class="btn-secondary" data-action="open-zikir-from-checklist" data-tab="${def.id}">
            ${done ? 'Lihat' : 'Kira'}
          </button>
        </div>
      </div>
    `;
  }).join('');

  const quranDone = rec.quranPages >= 2;
  const bookmarkVal = rec.lastQuranPage ?? state.settings.lastQuranPageBookmark ?? '';

  return `
    <section class="checklist-list" aria-label="Senarai Semak Ibadah Harian">
      <div class="card">
        <div class="progress-summary">
          <div>
            <h2 class="card-title" style="margin:0;">Kemajuan Hari Ini</h2>
            <p class="muted-text" style="margin:3px 0 0;">${progress.completedItems} daripada ${progress.totalItems} ibadah teras selesai (${progress.percent}%)</p>
          </div>
          <span class="chip active">Streak ${stats.currentStreak} hari</span>
        </div>
        <div class="progress-bar-track" role="progressbar" aria-valuenow="${progress.percent}" aria-valuemin="0" aria-valuemax="100">
          <div class="progress-bar-fill" style="width:${progress.percent}%"></div>
        </div>
        <p class="muted-text" style="margin:10px 0 0;">Hari baharu seterusnya: <strong>${escapeHtml(state.nextBoundaryLabel)}</strong></p>
      </div>

      ${zikirRows}

      <div class="check-item ${rec.surahAlMulk ? 'done' : ''}">
        <div class="check-item-left">
          <span class="check-badge" aria-hidden="true">${rec.surahAlMulk ? '✓' : ''}</span>
          <div>
            <div class="check-item-title">Surah Al-Mulk</div>
            <div class="check-item-sub">30 ayat · ${rec.surahAlMulk ? 'Sudah dibaca hari ini' : 'Belum ditanda'}</div>
          </div>
        </div>
        <div class="check-item-actions">
          <button type="button" class="btn-secondary" data-action="open-surah" data-surah="al-mulk">Baca</button>
          <button type="button" class="btn-xs ${rec.surahAlMulk ? 'ghost' : ''}" data-action="toggle-surah-done" data-surah="al-mulk">
            ${rec.surahAlMulk ? 'Batal' : 'Tanda'}
          </button>
        </div>
      </div>

      <div class="check-item ${rec.surahAlWaqiah ? 'done' : ''}">
        <div class="check-item-left">
          <span class="check-badge" aria-hidden="true">${rec.surahAlWaqiah ? '✓' : ''}</span>
          <div>
            <div class="check-item-title">Surah Al-Waqiah</div>
            <div class="check-item-sub">96 ayat · ${rec.surahAlWaqiah ? 'Sudah dibaca hari ini' : 'Belum ditanda'}</div>
          </div>
        </div>
        <div class="check-item-actions">
          <button type="button" class="btn-secondary" data-action="open-surah" data-surah="al-waqiah">Baca</button>
          <button type="button" class="btn-xs ${rec.surahAlWaqiah ? 'ghost' : ''}" data-action="toggle-surah-done" data-surah="al-waqiah">
            ${rec.surahAlWaqiah ? 'Batal' : 'Tanda'}
          </button>
        </div>
      </div>

      <div class="card" style="${quranDone ? 'border-color: rgba(88, 201, 150, 0.48);' : ''}">
        <div class="check-item-left">
          <span class="check-badge" style="${quranDone ? 'border-color:var(--success);background:var(--success);color:#061b14;' : ''}" aria-hidden="true">${quranDone ? '✓' : ''}</span>
          <div>
            <div class="check-item-title">Baca Al-Quran (Minimum 2 Muka Surat)</div>
            <div class="check-item-sub">${quranDone ? `Sasaran tercapai (${rec.quranPages} muka surat hari ini)` : `Lagi ${2 - rec.quranPages} muka surat untuk capai sasaran minimum`}</div>
          </div>
        </div>

        <div class="quran-pages-row">
          <span class="muted-text">Bilangan muka surat hari ini</span>
          <div class="stepper">
            <button type="button" class="stepper-btn" data-action="quran-pages-delta" data-delta="-1" aria-label="Kurangkan 1 muka surat" ${rec.quranPages <= 0 ? 'disabled' : ''}>-</button>
            <span class="stepper-val">${rec.quranPages} ms</span>
            <button type="button" class="stepper-btn" data-action="quran-pages-delta" data-delta="1" aria-label="Tambah 1 muka surat">+</button>
          </div>
        </div>

        <div class="bookmark-row">
          <label for="last-quran-page-input">Penanda muka surat terakhir (pilihan):</label>
          <input
            id="last-quran-page-input"
            class="bookmark-input"
            type="number"
            inputmode="numeric"
            min="1"
            max="9999"
            placeholder="cth: 142"
            value="${bookmarkVal}"
            data-action="bookmark-page-change"
          />
        </div>
      </div>
    </section>
  `;
}

function renderSurahView(): string {
  const slug = state.activeSurah;
  const surah = SURAH_DATA[slug];
  const rec = getTodayRecord();
  const isDone = slug === 'al-mulk' ? rec.surahAlMulk : rec.surahAlWaqiah;
  const sizes: Array<{ key: FontSizeKey; label: string }> = [
    { key: 'sm', label: 'Kecil' },
    { key: 'md', label: 'Sederhana' },
    { key: 'lg', label: 'Besar' },
    { key: 'xl', label: 'Sangat Besar' }
  ];

  const versesHtml = surah.verses
    .map(
      (v) => `
        <span class="verse-item">
          <span>${escapeHtml(v.text)}</span>
          <span class="ayah-mark" aria-label="Ayat ${v.ayah}">${formatAyahEndMark(v.ayah)}</span>
        </span>
      `
    )
    .join('');

  return `
    <section style="display:flex;flex-direction:column;gap:12px;" aria-label="Bacaan Surah">
      <div class="surah-switcher" role="tablist">
        <button type="button" class="surah-tab ${slug === 'al-mulk' ? 'active' : ''}" data-action="select-surah" data-surah="al-mulk">
          Al-Mulk (30 ayat) ${rec.surahAlMulk ? '✓' : ''}
        </button>
        <button type="button" class="surah-tab ${slug === 'al-waqiah' ? 'active' : ''}" data-action="select-surah" data-surah="al-waqiah">
          Al-Waqiah (96 ayat) ${rec.surahAlWaqiah ? '✓' : ''}
        </button>
      </div>

      <div class="reader-toolbar">
        <div class="font-size-group" role="group" aria-label="Saiz tulisan Arab">
          ${sizes
            .map(
              (s) => `
                <button
                  type="button"
                  class="chip ${state.settings.fontSize === s.key ? 'active' : ''}"
                  data-action="set-font-size"
                  data-size="${s.key}"
                >${s.label}</button>
              `
            )
            .join('')}
        </div>
        ${
          isWakeLockSupported()
            ? `<button type="button" class="chip ${state.wakeLockEnabled ? 'active' : ''}" data-action="toggle-wakelock">
                ${state.wakeLockEnabled && isWakeLockActive() ? 'Skrin Cerah: Aktif' : 'Kekalkan Skrin Cerah'}
              </button>`
            : ''
        }
      </div>

      <article class="mushaf-sheet">
        <header class="mushaf-header">
          <h2 class="mushaf-surah-ar" lang="ar" dir="rtl">${surah.nameAr}</h2>
          <p class="mushaf-meta">${surah.nameMs} · ${surah.verseCount} ayat · Resam Uthmani</p>
          <p class="mushaf-basmalah" lang="ar" dir="rtl">${escapeHtml(surah.basmalah)}</p>
        </header>

        <div class="mushaf-verses size-${state.settings.fontSize}" lang="ar" dir="rtl">
          ${versesHtml}
        </div>

        <footer class="mushaf-footer">
          <button
            type="button"
            class="${isDone ? 'btn-secondary' : 'btn-primary'}"
            data-action="toggle-surah-done"
            data-surah="${slug}"
          >
            ${isDone ? `Sudah Dibaca Hari Ini ✓ (Ketik untuk batal)` : `Tandakan ${surah.nameMs} Sudah Dibaca`}
          </button>
          <p class="source-note">
            Sumber teks: ${escapeHtml(surah.source.primary)} (${escapeHtml(surah.source.license)}), disemak silang automatik dengan ${escapeHtml(surah.source.crossCheck)}. Fon: Amiri Quran (SIL OFL). Disarankan menyemak paparan pada iPhone anda bersama mushaf cetak KDN sebelum kegunaan harian.
          </p>
        </footer>
      </article>
    </section>
  `;
}

function renderHistoryView(): string {
  const stats = calculateStreakStats(state.records, state.currentDayKey);
  const grid = buildHistoryGrid(state.records, state.currentDayKey, 35);
  const selectedRec = state.records.get(state.selectedHistoryDayKey);
  const selectedProg = getDayProgress(selectedRec);

  return `
    <section style="display:flex;flex-direction:column;gap:12px;" aria-label="Sejarah dan Streak">
      <div class="stats-grid">
        <div class="stat-box">
          <div class="stat-value">${stats.currentStreak}</div>
          <div class="stat-label">Streak Semasa</div>
        </div>
        <div class="stat-box">
          <div class="stat-value">${stats.bestStreak}</div>
          <div class="stat-label">Rekod Terbaik</div>
        </div>
        <div class="stat-box">
          <div class="stat-value">${stats.totalFullDays}</div>
          <div class="stat-label">Hari Penuh</div>
        </div>
      </div>

      <div class="card">
        <h2 class="card-title">Kalendar 35 Hari Terakhir</h2>
        <div class="heatmap-grid">
          ${grid
            .map(
              (cell) => `
                <button
                  type="button"
                  class="heatmap-cell status-${cell.status} ${cell.isToday ? 'today' : ''} ${cell.dayKey === state.selectedHistoryDayKey ? 'selected' : ''}"
                  data-action="select-history-day"
                  data-day="${cell.dayKey}"
                  aria-label="${formatMalayDateLabel(cell.dayKey)}: ${cell.completedItems} daripada 7 selesai"
                >
                  ${cell.dayOfMonth}
                </button>
              `
            )
            .join('')}
        </div>
        <div class="legend-row">
          <span><span class="legend-dot" style="background:var(--success);"></span>Penuh (7/7)</span>
          <span><span class="legend-dot" style="background:var(--partial);"></span>Separa</span>
          <span><span class="legend-dot" style="background:var(--surface-solid);border:1px solid var(--border-strong);"></span>Kosong</span>
        </div>
      </div>

      <div class="card">
        <h2 class="card-title">${escapeHtml(formatMalayDateLabel(state.selectedHistoryDayKey))}</h2>
        <p class="muted-text" style="margin:0 0 10px;">
          Status: <strong>${selectedProg.status === 'full' ? 'Lengkap Penuh (7/7)' : selectedProg.status === 'partial' ? `Separa (${selectedProg.completedItems}/7)` : 'Tiada rekod (0/7)'}</strong>
        </p>
        ${
          selectedRec
            ? `
              <div class="muted-text" style="display:grid;gap:4px;">
                <div>Tasbih: ${selectedRec.zikir.tasbih}/33 · Tahmid: ${selectedRec.zikir.tahmid}/33</div>
                <div>Tahlil: ${selectedRec.zikir.tahlil}/33 · Takbir: ${selectedRec.zikir.takbir}/33</div>
                <div>Surah Al-Mulk: ${selectedRec.surahAlMulk ? 'Selesai ✓' : 'Belum'} · Surah Al-Waqiah: ${selectedRec.surahAlWaqiah ? 'Selesai ✓' : 'Belum'}</div>
                <div>Al-Quran: ${selectedRec.quranPages} muka surat${selectedRec.lastQuranPage ? ` (muka surat terakhir: ${selectedRec.lastQuranPage})` : ''}</div>
                ${selectedRec.freeZikir.count > 0 ? `<div>Zikir bebas (${escapeHtml(selectedRec.freeZikir.label)}): ${selectedRec.freeZikir.count} kali</div>` : ''}
              </div>
            `
            : '<p class="muted-text" style="margin:0;">Tiada catatan ibadah pada hari ini.</p>'
        }
      </div>
    </section>
  `;
}

function renderSettingsView(): string {
  const s = state.settings;
  const todayBounds = getPrayerBoundariesForDate(new Date(), s);
  const activeZone = findMalaysiaZone(s.zoneCode);
  const selectedModeDisplay = s.pendingResetMode ? s.pendingResetMode.mode : s.resetMode;

  const backdrops: Array<{ id: BackdropPattern; label: string }> = [
    { id: 'mihrab', label: 'Mihrab Tenang' },
    { id: 'geometry', label: 'Geometri Islam' },
    { id: 'mushaf', label: 'Bingkai Mushaf' },
    { id: 'plain', label: 'Polos Tenang' }
  ];

  const resetModes: Array<{ id: ResetMode; label: string }> = [
    { id: 'midnight', label: '12 Malam' },
    { id: 'subuh', label: 'Waktu Subuh' },
    { id: 'maghrib', label: 'Waktu Maghrib' }
  ];

  return `
    <section style="display:flex;flex-direction:column;gap:12px;" aria-label="Tetapan Aplikasi">
      <div class="card setting-group">
        <h2 class="card-title">Tema & Latar Belakang</h2>
        <div class="choice-grid">
          <button type="button" class="choice-btn ${s.theme === 'dark' ? 'active' : ''}" data-action="set-theme" data-theme="dark">
            Gelap Mihrab (Zamrud & Emas)
          </button>
          <button type="button" class="choice-btn ${s.theme === 'light' ? 'active' : ''}" data-action="set-theme" data-theme="light">
            Terang Lembut (Krem Mushaf)
          </button>
        </div>
        <span class="field-label" style="margin-top:4px;">Corak Latar Menenangkan Jiwa</span>
        <div class="choice-grid">
          ${backdrops
            .map(
              (b) => `
                <button type="button" class="choice-btn ${s.backdrop === b.id ? 'active' : ''}" data-action="set-backdrop" data-backdrop="${b.id}">
                  ${b.label}
                </button>
              `
            )
            .join('')}
        </div>
      </div>

      <div class="card setting-group">
        <h2 class="card-title">Pengira Zikir & Bunyi</h2>
        <div class="setting-row">
          <div>
            <div style="font-size:0.88rem;font-weight:600;">Bunyi tasbih lembut</div>
            <div class="muted-text">Senyap secara lalai untuk adab di masjid.</div>
          </div>
          <button type="button" class="chip ${s.soundEnabled ? 'active' : ''}" data-action="toggle-sound">
            ${s.soundEnabled ? 'Hidup' : 'Mati'}
          </button>
        </div>
        <div class="setting-row">
          <div>
            <div style="font-size:0.88rem;font-weight:600;">Auto-maju selepas 33</div>
            <div class="muted-text">Lalai: kunci pada 33 dan tekan Seterusnya.</div>
          </div>
          <button type="button" class="chip ${s.autoAdvanceZikir ? 'active' : ''}" data-action="toggle-autoadvance">
            ${s.autoAdvanceZikir ? 'Hidup' : 'Mati'}
          </button>
        </div>
      </div>

      <div class="card setting-group">
        <h2 class="card-title">Waktu Mula Hari Baharu (Reset Harian)</h2>
        <div class="choice-grid three">
          ${resetModes
            .map(
              (m) => `
                <button type="button" class="choice-btn ${selectedModeDisplay === m.id ? 'active' : ''}" data-action="set-reset-mode" data-mode="${m.id}">
                  ${m.label}
                </button>
              `
            )
            .join('')}
        </div>
        <p class="muted-text" style="margin:0;">
          Reset seterusnya: <strong>${escapeHtml(state.nextBoundaryLabel)}</strong>.
          ${
            s.pendingResetMode
              ? `<br />Mod baharu (<strong>${s.pendingResetMode.mode}</strong>) akan mula berkuat kuasa pada pertukaran hari berikutnya tanpa mengubah sejarah lalu.`
              : ''
          }
        </p>

        <div>
          <label class="field-label" for="zone-select">Zon Waktu Solat Malaysia (Luar Talian, Parameter JAKIM)</label>
          <select id="zone-select" class="select-input" data-action="set-zone">
            ${MALAYSIA_ZONES.map(
              (z) => `<option value="${z.code}" ${z.code === s.zoneCode ? 'selected' : ''}>${z.state} · ${z.code} (${z.name})</option>`
            ).join('')}
          </select>
          <p class="muted-text" style="margin:6px 0 0;">
            Anggaran hari ini (${escapeHtml(activeZone.code)}): Subuh <strong>${formatTimeMalay(todayBounds.subuh)}</strong>${todayBounds.isManualSubuh ? ' (manual)' : ''} · Maghrib <strong>${formatTimeMalay(todayBounds.maghrib)}</strong>${todayBounds.isManualMaghrib ? ' (manual)' : ''}.
          </p>
        </div>

        <div class="inline-two">
          <div>
            <label class="field-label" for="subuh-offset">Pelarasan Subuh (minit)</label>
            <input id="subuh-offset" class="text-input" type="number" min="-30" max="30" value="${s.subuhOffsetMin}" data-action="set-subuh-offset" />
          </div>
          <div>
            <label class="field-label" for="maghrib-offset">Pelarasan Maghrib (minit)</label>
            <input id="maghrib-offset" class="text-input" type="number" min="-30" max="30" value="${s.maghribOffsetMin}" data-action="set-maghrib-offset" />
          </div>
        </div>

        <div class="inline-two">
          <div>
            <label class="field-label" for="manual-subuh">Tetap Manual Subuh (pilihan)</label>
            <input id="manual-subuh" class="text-input" type="time" value="${s.manualSubuhTime ?? ''}" data-action="set-manual-subuh" />
          </div>
          <div>
            <label class="field-label" for="manual-maghrib">Tetap Manual Maghrib (pilihan)</label>
            <input id="manual-maghrib" class="text-input" type="time" value="${s.manualMaghribTime ?? ''}" data-action="set-manual-maghrib" />
          </div>
        </div>
      </div>

      <div class="card setting-group">
        <h2 class="card-title">Sandaran Data & Perlindungan iPhone</h2>
        <p class="muted-text" style="margin:0;">
          Semua rekod disimpan secara peribadi pada peranti (IndexedDB). Storan tab Safari berasingan daripada aplikasi Skrin Utama; simpan sandaran JSON ke Files atau iCloud Drive secara berkala.
          ${state.persistentStorageGranted === true ? '<br />Status storan persisten: <strong>Aktif</strong>.' : ''}
        </p>
        <div class="choice-grid">
          <button type="button" class="btn-primary" data-action="export-backup">Eksport Sandaran JSON</button>
          <button type="button" class="btn-secondary" data-action="trigger-import-backup">Import Sandaran JSON</button>
        </div>
        <input id="import-backup-file" type="file" accept="application/json,.json" hidden />
      </div>

      <div class="card setting-group">
        <h2 class="card-title">Sumber Teks & Semakan</h2>
        <p class="source-note" style="margin:0;">
          Teks Surah Al-Mulk (30 ayat) dan Surah Al-Waqiah (96 ayat) bersumberkan Tanzil Quran Text (Uthmani v1.1, CC-BY 3.0) dan disemak silang automatik dengan Quran.com API v4 (KFGQPC), dipadankan dengan fon Amiri Quran (SIL OFL). Pengiraan waktu Subuh dan Maghrib luar talian menggunakan pustaka adhan (parameter sudut JAKIM 20/18 darjah) khusus untuk sempadan reset senarai semak, bukan penentu waktu sah solat rasmi.
        </p>
      </div>
    </section>
  `;
}

function renderBottomNav(): string {
  const items: Array<{ id: AppView; label: string; icon: string }> = [
    { id: 'zikir', label: 'Zikir', icon: ICONS.zikir },
    { id: 'semak', label: 'Semak', icon: ICONS.semak },
    { id: 'surah', label: 'Surah', icon: ICONS.surah },
    { id: 'sejarah', label: 'Sejarah', icon: ICONS.sejarah },
    { id: 'tetapan', label: 'Tetapan', icon: ICONS.tetapan }
  ];

  return `
    <nav class="bottom-nav" aria-label="Navigasi utama">
      <div class="bottom-nav-inner">
        ${items
          .map(
            (item) => `
              <button
                type="button"
                class="nav-item ${state.activeView === item.id ? 'active' : ''}"
                data-action="go-view"
                data-view="${item.id}"
                aria-current="${state.activeView === item.id ? 'page' : 'false'}"
              >
                ${item.icon}
                <span>${item.label}</span>
              </button>
            `
          )
          .join('')}
      </div>
    </nav>
  `;
}

function renderApp(): void {
  const root = document.getElementById('app');
  if (!root) return;

  let mainContent = '';
  if (state.activeView === 'zikir') mainContent = renderZikirView();
  else if (state.activeView === 'semak') mainContent = renderChecklistView();
  else if (state.activeView === 'surah') mainContent = renderSurahView();
  else if (state.activeView === 'sejarah') mainContent = renderHistoryView();
  else mainContent = renderSettingsView();

  root.innerHTML = `
    ${renderHeader()}
    ${renderBanners()}
    <main class="app-main">${mainContent}</main>
    ${renderBottomNav()}
    <div class="sr-only" aria-live="polite" aria-atomic="true">${escapeHtml(state.liveAnnouncement)}</div>
  `;
  renderToastOnly();
}

async function handleExportBackup(): Promise<void> {
  const payload = await exportBackup();
  const json = JSON.stringify(payload, null, 2);
  const fileName = `ibadah-harian-sandaran-${state.currentDayKey}.json`;
  const blob = new Blob([json], { type: 'application/json' });

  // Cuba Web Share API dengan fail (sangat lancar pada iOS Safari untuk simpan ke Files / iCloud Drive)
  try {
    const file = new File([blob], fileName, { type: 'application/json' });
    const nav = navigator as unknown as {
      canShare?: (data: { files: File[] }) => boolean;
      share?: (data: { files: File[]; title: string }) => Promise<void>;
    };
    if (nav.canShare && nav.share && nav.canShare({ files: [file] })) {
      await nav.share({ files: [file], title: 'Sandaran Ibadah Harian' });
      showToast('Sandaran JSON sedia disimpan.');
      return;
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return;
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`Sandaran dimuat turun (${fileName}).`);
}

async function handleImportFile(file: File): Promise<void> {
  try {
    const text = await file.text();
    const parsed = JSON.parse(text) as unknown;
    const validated = validateBackupPayload(parsed);

    const existingCount = state.records.size;
    const warning =
      existingCount > 0
        ? `Anda sudah mempunyai ${existingCount} rekod harian pada peranti ini. Disarankan eksport sandaran dahulu sebelum menggantikannya.\n\nTeruskan import ${validated.records.length} rekod daripada sandaran bertarikh ${validated.exportedAt.slice(0, 10)}?`
        : `Import ${validated.records.length} rekod harian daripada fail sandaran ini?`;

    if (!window.confirm(warning)) return;

    const result = await importBackup(validated);
    state.settings = result.settings;
    state.records = await loadAllRecords();
    applyThemeAndBackdrop();
    await refreshDayContext(false);
    showToast(`Import berjaya (${result.recordsCount} rekod dipulihkan).`);
    renderApp();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Fail sandaran tidak sah.';
    showToast(`Gagal import: ${msg}`);
  }
}

function attachGlobalListeners(): void {
  const root = document.getElementById('app');
  if (!root) return;

  root.addEventListener('click', (e) => {
    const target = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-action]');
    if (!target) return;
    const action = target.dataset.action;

    if (action === 'zikir-tap') {
      void handleZikirTap();
      return;
    }
    if (action === 'zikir-undo') {
      void handleZikirUndo();
      return;
    }
    if (action === 'zikir-reset') {
      void handleZikirReset();
      return;
    }
    if (action === 'select-zikir-tab') {
      cancelAutoAdvance();
      state.activeZikirTab = (target.dataset.tab as ZikirTabId) || 'tasbih';
      renderApp();
      return;
    }
    if (action === 'go-view') {
      const nextView = (target.dataset.view as AppView) || 'zikir';
      if (state.activeView === 'surah' && nextView !== 'surah' && state.wakeLockEnabled) {
        state.wakeLockEnabled = false;
        void setReadingWakeLock(false);
      }
      state.activeView = nextView;
      window.scrollTo({ top: 0, behavior: 'auto' });
      renderApp();
      return;
    }
    if (action === 'open-zikir-from-checklist') {
      state.activeZikirTab = (target.dataset.tab as ZikirTabId) || 'tasbih';
      state.activeView = 'zikir';
      renderApp();
      return;
    }
    if (action === 'open-surah') {
      state.activeSurah = (target.dataset.surah as SurahSlug) || 'al-mulk';
      state.activeView = 'surah';
      window.scrollTo({ top: 0, behavior: 'auto' });
      renderApp();
      return;
    }
    if (action === 'select-surah') {
      state.activeSurah = (target.dataset.surah as SurahSlug) || 'al-mulk';
      window.scrollTo({ top: 0, behavior: 'auto' });
      renderApp();
      return;
    }
    if (action === 'toggle-surah-done') {
      const slug = (target.dataset.surah as SurahSlug) || 'al-mulk';
      void updateTodayRecord((rec) =>
        slug === 'al-mulk'
          ? { ...rec, surahAlMulk: !rec.surahAlMulk }
          : { ...rec, surahAlWaqiah: !rec.surahAlWaqiah }
      ).then((updated) => {
        const done = slug === 'al-mulk' ? updated.surahAlMulk : updated.surahAlWaqiah;
        const label = slug === 'al-mulk' ? 'Surah Al-Mulk' : 'Surah Al-Waqiah';
        showToast(done ? `${label} ditandakan selesai.` : `Tanda ${label} dibatalkan.`);
        renderApp();
      });
      return;
    }
    if (action === 'quran-pages-delta') {
      const delta = Number(target.dataset.delta || '0');
      void updateTodayRecord((rec) => ({
        ...rec,
        quranPages: Math.max(0, Math.min(604, rec.quranPages + delta))
      })).then(() => renderApp());
      return;
    }
    if (action === 'set-font-size') {
      const size = (target.dataset.size as FontSizeKey) || 'md';
      void persistSettings({ fontSize: size }).then(() => renderApp());
      return;
    }
    if (action === 'toggle-wakelock') {
      const next = !state.wakeLockEnabled;
      void setReadingWakeLock(next).then((active) => {
        state.wakeLockEnabled = active;
        showToast(active ? 'Skrin kekal cerah diaktifkan.' : 'Skrin kekal cerah dimatikan.');
        renderApp();
      });
      return;
    }
    if (action === 'toggle-sound') {
      unlockAudioOnGesture();
      const next = !state.settings.soundEnabled;
      void persistSettings({ soundEnabled: next }).then(() => {
        if (next) playTasbihClick(true);
        showToast(next ? 'Bunyi tasbih dihidupkan.' : 'Bunyi tasbih dimatikan.');
        renderApp();
      });
      return;
    }
    if (action === 'toggle-theme') {
      const next: ThemeMode = state.settings.theme === 'dark' ? 'light' : 'dark';
      void persistSettings({ theme: next }).then(() => renderApp());
      return;
    }
    if (action === 'set-theme') {
      const next = (target.dataset.theme as ThemeMode) || 'dark';
      void persistSettings({ theme: next }).then(() => renderApp());
      return;
    }
    if (action === 'set-backdrop') {
      const next = (target.dataset.backdrop as BackdropPattern) || 'mihrab';
      void persistSettings({ backdrop: next }).then(() => renderApp());
      return;
    }
    if (action === 'toggle-autoadvance') {
      void persistSettings({ autoAdvanceZikir: !state.settings.autoAdvanceZikir }).then(() =>
        renderApp()
      );
      return;
    }
    if (action === 'set-reset-mode') {
      const nextMode = (target.dataset.mode as ResetMode) || 'midnight';
      if (nextMode === state.settings.resetMode) {
        void persistSettings({ pendingResetMode: null }).then(() => {
          showToast('Mod reset semasa dikekalkan.');
          renderApp();
        });
        return;
      }
      // Jika hari ini masih kosong sepenuhnya, boleh guna terus; jika sudah ada rekod,
      // tangguhkan ke pertukaran hari berikutnya supaya sejarah tidak dikelaskan semula.
      const todayProg = getDayProgress(state.records.get(state.currentDayKey));
      if (todayProg.status === 'empty' && state.records.size === 0) {
        void persistSettings({ resetMode: nextMode, pendingResetMode: null }).then(() => {
          showToast('Waktu mula hari baharu dikemas kini.');
          renderApp();
        });
      } else {
        void persistSettings({
          pendingResetMode: { mode: nextMode, effectiveAfterDayKey: state.currentDayKey }
        }).then(() => {
          showToast('Mod baharu berkuat kuasa pada pertukaran hari berikutnya.');
          renderApp();
        });
      }
      return;
    }
    if (action === 'free-target-set') {
      const raw = target.dataset.target;
      const val = raw === 'none' ? null : Number(raw);
      void updateTodayRecord((rec) => ({
        ...rec,
        freeZikir: { ...rec.freeZikir, target: val }
      })).then(() => renderApp());
      return;
    }
    if (action === 'select-history-day') {
      const day = target.dataset.day;
      if (day) {
        state.selectedHistoryDayKey = day;
        renderApp();
      }
      return;
    }
    if (action === 'export-backup') {
      void handleExportBackup();
      return;
    }
    if (action === 'trigger-import-backup') {
      const input = document.getElementById('import-backup-file') as HTMLInputElement | null;
      if (input) {
        input.value = '';
        input.click();
      }
      return;
    }
    if (action === 'dismiss-install-tip') {
      void persistSettings({ dismissedInstallTip: true }).then(() => renderApp());
      return;
    }
    if (action === 'apply-sw-update') {
      if (updateSwCallback) {
        void updateSwCallback(true);
      }
    }
  });

  root.addEventListener('change', (e) => {
    const target = e.target as HTMLInputElement | HTMLSelectElement | null;
    if (!target) return;

    if (target.id === 'import-backup-file') {
      const file = (target as HTMLInputElement).files?.[0];
      if (file) void handleImportFile(file);
      return;
    }

    const action = target.dataset.action;
    if (action === 'free-label-change') {
      const val = target.value.trim() || 'Zikir Bebas';
      void updateTodayRecord((rec) => ({
        ...rec,
        freeZikir: { ...rec.freeZikir, label: val }
      })).then(() => renderApp());
      return;
    }
    if (action === 'bookmark-page-change') {
      const parsed = target.value.trim() === '' ? null : Math.max(1, Math.min(9999, Number(target.value) || 1));
      void persistSettings({ lastQuranPageBookmark: parsed }).then(() =>
        updateTodayRecord((rec) => ({ ...rec, lastQuranPage: parsed }))
      );
      return;
    }
    if (action === 'set-zone') {
      void persistSettings({ zoneCode: target.value }).then(() => {
        showToast(`Zon waktu solat ditukar ke ${target.value}.`);
        renderApp();
      });
      return;
    }
    if (action === 'set-subuh-offset') {
      const n = Math.max(-30, Math.min(30, Number(target.value) || 0));
      void persistSettings({ subuhOffsetMin: n }).then(() => renderApp());
      return;
    }
    if (action === 'set-maghrib-offset') {
      const n = Math.max(-30, Math.min(30, Number(target.value) || 0));
      void persistSettings({ maghribOffsetMin: n }).then(() => renderApp());
      return;
    }
    if (action === 'set-manual-subuh') {
      const val = target.value.trim() || null;
      void persistSettings({ manualSubuhTime: val }).then(() => renderApp());
      return;
    }
    if (action === 'set-manual-maghrib') {
      const val = target.value.trim() || null;
      void persistSettings({ manualMaghribTime: val }).then(() => renderApp());
    }
  });

  // Semak semula hari ibadah secara deterministik setiap kali pengguna kembali ke aplikasi
  const onResume = (): void => {
    if (document.visibilityState === 'visible') {
      void refreshDayContext(true).then((changed) => {
        if (changed) showToast('Hari ibadah baharu telah bermula.');
        renderApp();
      });
      void reacquireWakeLockIfNeeded();
    }
  };
  document.addEventListener('visibilitychange', onResume);
  window.addEventListener('focus', () => {
    void refreshDayContext(true).then((changed) => {
      if (changed) renderApp();
    });
  });

  // Pemasa ringan 60 saat semasa aplikasi terbuka untuk mengesan pertukaran sempadan hari
  window.setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    void refreshDayContext(true).then((changed) => {
      if (changed) {
        showToast('Hari ibadah baharu telah bermula.');
        renderApp();
      }
    });
  }, 60_000);
}

async function bootstrap(): Promise<void> {
  try {
    state.settings = await loadSettings();
    state.records = await loadAllRecords();
  } catch (err) {
    console.error('Gagal memuatkan storan setempat:', err);
    showToast('Amaran: Storan setempat tidak dapat dibaca sepenuhnya.');
  }

  applyThemeAndBackdrop();
  await refreshDayContext(true);
  attachGlobalListeners();
  renderApp();

  // Pohon storan persisten secara latar tanpa menyekat UI
  void requestPersistentStorage().then((granted) => {
    state.persistentStorageGranted = granted;
  });

  // Daftarkan Service Worker PWA (registerType: 'prompt')
  try {
    updateSwCallback = registerSW({
      immediate: true,
      onOfflineReady() {
        state.offlineReady = true;
        renderApp();
      },
      onNeedRefresh() {
        state.updateAvailable = true;
        renderApp();
      }
    });
  } catch {
    // Abaikan dalam persekitaran tanpa sokongan SW
  }
}

void bootstrap();
