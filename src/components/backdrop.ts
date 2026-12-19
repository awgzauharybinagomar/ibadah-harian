import type { BackdropPattern } from '../types';

// Latar belakang vektor Islamik ringan (< 6 KB): tiada ayat Al-Quran sebagai hiasan latar (menjaga adab).
export function renderBackdropSvg(pattern: BackdropPattern): string {
  if (pattern === 'plain') {
    return `
      <svg class="backdrop-svg" viewBox="0 0 430 932" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="plainGlow" cx="50%" cy="32%" r="60%">
            <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.11" />
            <stop offset="100%" stop-color="var(--accent)" stop-opacity="0" />
          </radialGradient>
        </defs>
        <rect width="430" height="932" fill="url(#plainGlow)" />
      </svg>
    `;
  }

  if (pattern === 'mihrab') {
    return `
      <svg class="backdrop-svg" viewBox="0 0 430 932" preserveAspectRatio="xMidYMin meet" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="mihrabHalo" cx="50%" cy="36%" r="52%">
            <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.18" />
            <stop offset="60%" stop-color="var(--accent)" stop-opacity="0.05" />
            <stop offset="100%" stop-color="var(--accent)" stop-opacity="0" />
          </radialGradient>
        </defs>
        <rect width="430" height="932" fill="url(#mihrabHalo)" />
        <!-- Gerbang Mihrab Luar -->
        <path
          d="M 38 932 L 38 330 C 38 200, 128 118, 215 62 C 302 118, 392 200, 392 330 L 392 932"
          fill="var(--backdrop-fill)"
          stroke="var(--backdrop-stroke)"
          stroke-width="1.5"
        />
        <!-- Gerbang Mihrab Dalam -->
        <path
          d="M 62 932 L 62 342 C 62 224, 140 148, 215 96 C 290 148, 368 224, 368 342 L 368 932"
          fill="none"
          stroke="var(--backdrop-stroke)"
          stroke-width="1.2"
        />
        <!-- Gerbang Ketiga Halus -->
        <path
          d="M 86 932 L 86 355 C 86 248, 152 178, 215 130 C 278 178, 344 248, 344 355 L 344 932"
          fill="none"
          stroke="var(--backdrop-stroke)"
          stroke-width="0.9"
          stroke-dasharray="4 6"
        />
        <!-- Pelita Mihrab (Qandil) Minimalis -->
        <line x1="215" y1="62" x2="215" y2="146" stroke="var(--backdrop-stroke)" stroke-width="1.2" />
        <path
          d="M 205 146 L 225 146 L 221 162 C 228 168, 228 182, 215 190 C 202 182, 202 168, 209 162 Z"
          fill="var(--backdrop-fill)"
          stroke="var(--backdrop-stroke)"
          stroke-width="1.2"
        />
        <circle cx="215" cy="173" r="4" fill="var(--accent)" opacity="0.35" />
        <!-- Bintang 8 Penjuru Halus di Puncak -->
        <g transform="translate(215 40)" stroke="var(--backdrop-stroke)" fill="none" stroke-width="1">
          <rect x="-8" y="-8" width="16" height="16" />
          <rect x="-8" y="-8" width="16" height="16" transform="rotate(45)" />
        </g>
      </svg>
    `;
  }

  if (pattern === 'geometry') {
    return `
      <svg class="backdrop-svg" viewBox="0 0 430 932" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <pattern id="girihTile" width="80" height="80" patternUnits="userSpaceOnUse">
            <g stroke="var(--backdrop-stroke)" fill="none" stroke-width="0.9">
              <rect x="24" y="24" width="32" height="32" />
              <rect x="24" y="24" width="32" height="32" transform="rotate(45 40 40)" />
              <circle cx="40" cy="40" r="8" />
              <path d="M0 40 L18 40 M62 40 L80 40 M40 0 L40 18 M40 62 L40 80" />
            </g>
          </pattern>
          <radialGradient id="geoFade" cx="50%" cy="42%" r="60%">
            <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.14" />
            <stop offset="100%" stop-color="var(--accent)" stop-opacity="0" />
          </radialGradient>
        </defs>
        <rect width="430" height="932" fill="url(#girihTile)" opacity="0.72" />
        <rect width="430" height="932" fill="url(#geoFade)" />
      </svg>
    `;
  }

  // mushaf: bingkai klasik helaian mushaf (hiasan geometri dan bucu sahaja, tanpa teks Quran)
  return `
    <svg class="backdrop-svg" viewBox="0 0 430 932" preserveAspectRatio="xMidYMin meet" xmlns="http://www.w3.org/2000/svg">
      <rect x="14" y="14" width="402" height="904" rx="22" fill="none" stroke="var(--backdrop-stroke)" stroke-width="1.6" />
      <rect x="22" y="22" width="386" height="888" rx="16" fill="none" stroke="var(--backdrop-stroke)" stroke-width="0.9" />
      <!-- Ornamen Bucu Atas -->
      <path d="M22 72 Q46 46 72 22" fill="none" stroke="var(--backdrop-stroke)" stroke-width="1.2" />
      <path d="M408 72 Q384 46 358 22" fill="none" stroke="var(--backdrop-stroke)" stroke-width="1.2" />
      <!-- Ornamen Bucu Bawah -->
      <path d="M22 860 Q46 886 72 910" fill="none" stroke="var(--backdrop-stroke)" stroke-width="1.2" />
      <path d="M408 860 Q384 886 358 910" fill="none" stroke="var(--backdrop-stroke)" stroke-width="1.2" />
      <!-- Medallion Sisi Halus -->
      <circle cx="22" cy="466" r="10" fill="var(--backdrop-fill)" stroke="var(--backdrop-stroke)" stroke-width="1" />
      <circle cx="408" cy="466" r="10" fill="var(--backdrop-fill)" stroke="var(--backdrop-stroke)" stroke-width="1" />
    </svg>
  `;
}
