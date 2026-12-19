# Ibadah Harian (PWA iPhone)

Aplikasi Web Progresif (PWA) luar talian untuk senarai semak ibadah harian di iPhone:

- **Zikir 33x dengan Butang Counter Besar**: Tasbih (Subhanallah), Tahmid (Alhamdulillah), Tahlil (La ilaha illallah), Takbir (Allahuakbar), serta Mod Zikir Bebas.
- **Surah Al-Mulk (30 ayat) dan Surah Al-Waqiah (96 ayat)**: Teks Arab Resam Uthmani terbina luar talian dengan fon Amiri Quran.
- **Al-Quran Minimum 2 Muka Surat**: Penjejak harian dengan penanda muka surat terakhir pilihan.
- **Reset Harian Boleh Pilih**: 12 tengah malam, Subuh atau Maghrib (pengiraan luar talian berparameter JAKIM Malaysia + pelarasan minit dan override manual).
- **Tema Menenangkan Jiwa**: Gelap Mihrab Zamrud-Emas dan Terang Krem Mushaf, dengan 4 corak latar SVG ringan.
- **Sejarah, Streak dan Sandaran JSON**: Storan peribadi IndexedDB pada peranti dengan eksport dan import fail JSON ke iPhone Files / iCloud Drive.

## Cara Pasang pada iPhone (Safari)

1. Buka pautan HTTPS aplikasi ini dalam **Safari** pada iPhone anda.
2. Ketik ikon **Kongsi (Share)** di bar bawah Safari.
3. Pilih **Tambah ke Skrin Utama (Add to Home Screen)**, kemudian ketik **Tambah**.
4. Buka aplikasi daripada ikon Skrin Utama. Selepas lencana **Sedia luar talian** muncul, aplikasi boleh digunakan sepenuhnya tanpa internet (termasuk dalam mod pesawat).

## Sumber Teks Al-Quran dan Lesen

- **Sumber primer teks**: Tanzil Quran Text (Uthmani, Version 1.1) daripada [tanzil.net](https://tanzil.net/download/), dilesenkan di bawah Creative Commons Attribution 3.0. Teks disimpan secara verbatim tanpa pengubahsuaian, dengan Basmalah dipisahkan sebagai kepala surah.
- **Semakan silang automatik**: Quran.com API v4 (`text_uthmani`, KFGQPC). Sifar perbezaan huruf asas (rasm) bagi kesemua 126 ayat (30 ayat Al-Mulk dan 96 ayat Al-Waqiah). Hash SHA-256 dikunci dalam `src/data/quran-checksums.json` dan disemak oleh ujian automatik (`npm test`).
- **Fon Arab tempatan**: Amiri Quran, dilesenkan di bawah SIL Open Font License 1.1.
- **Rekod semakan manusia**: Disyorkan pengguna menyemak paparan ayat Al-Mulk (30 ayat) dan Al-Waqiah (96 ayat) pada skrin iPhone terhadap mushaf cetak Resam Uthmani KDN sebelum kegunaan harian.

## Perintah Pembangunan

```bash
npm install
npm test
npm run build
npm run preview
```
