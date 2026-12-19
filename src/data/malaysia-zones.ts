export interface MalaysiaZone {
  code: string;
  state: string;
  name: string;
  lat: number;
  lng: number;
}

// Koordinat rujukan zon JAKIM untuk pengiraan luar talian (adhan-js, parameter JAKIM 20/18 darjah)
export const MALAYSIA_ZONES: readonly MalaysiaZone[] = [
  // Sabah & Labuan
  { code: 'SBH07', state: 'Sabah', name: 'Kota Kinabalu, Ranau, Kota Belud, Tuaran, Penampang, Papar, Putatan', lat: 5.9804, lng: 116.0735 },
  { code: 'SBH08', state: 'Sabah', name: 'Pensiangan, Keningau, Tambunan, Nabawan', lat: 5.3378, lng: 116.1602 },
  { code: 'SBH09', state: 'Sabah', name: 'Beaufort, Kuala Penyu, Sipitang, Tenom, Long Pasia, Membakut, Weston', lat: 5.3473, lng: 115.7455 },
  { code: 'SBH01', state: 'Sabah', name: 'Sandakan, Bukit Garam, Semawang, Temanggong, Tambisan', lat: 5.8402, lng: 118.1179 },
  { code: 'SBH02', state: 'Sabah', name: 'Beluran, Telupid, Pinangah, Terusan, Kuamut', lat: 5.8947, lng: 117.5608 },
  { code: 'SBH03', state: 'Sabah', name: 'Lahad Datu, Silabukan, Kunak, Sahabat, Semporna, Tungku', lat: 5.0268, lng: 118.3270 },
  { code: 'SBH04', state: 'Sabah', name: 'Tawau, Balong, Merotai, Kalabakan', lat: 4.2447, lng: 117.8912 },
  { code: 'SBH05', state: 'Sabah', name: 'Kudat, Kota Marudu, Pitas, Pulau Banggi', lat: 6.8831, lng: 116.8466 },
  { code: 'SBH06', state: 'Sabah', name: 'Gunung Kinabalu', lat: 6.0753, lng: 116.5588 },
  { code: 'WLY02', state: 'WP Labuan', name: 'Labuan', lat: 5.2831, lng: 115.2308 },

  // Sarawak
  { code: 'SWK08', state: 'Sarawak', name: 'Kuching, Bau, Lundu, Samarahan', lat: 1.5533, lng: 110.3592 },
  { code: 'SWK02', state: 'Sarawak', name: 'Miri, Niah, Bekenu, Sibuti, Marudi', lat: 4.3995, lng: 113.9914 },
  { code: 'SWK04', state: 'Sarawak', name: 'Sibu, Mukah, Dalat, Song, Igan, Oya, Balingian, Kanowit, Kapit', lat: 2.2873, lng: 111.8305 },
  { code: 'SWK03', state: 'Sarawak', name: 'Bintulu, Tatau, Sebauh', lat: 3.1713, lng: 113.0419 },
  { code: 'SWK01', state: 'Sarawak', name: 'Limbang, Lawas, Sundar, Trusan', lat: 4.7501, lng: 115.0079 },

  // Wilayah Persekutuan & Selangor
  { code: 'WLY01', state: 'WP Kuala Lumpur & Putrajaya', name: 'Kuala Lumpur, Putrajaya', lat: 3.1390, lng: 101.6869 },
  { code: 'SGR01', state: 'Selangor', name: 'Gombak, Petaling, Sepang, Hulu Langat, Hulu Selangor, Shah Alam', lat: 3.0738, lng: 101.5183 },
  { code: 'SGR03', state: 'Selangor', name: 'Klang, Kuala Langat', lat: 3.0449, lng: 101.4456 },

  // Negeri-negeri Semenanjung
  { code: 'JHR02', state: 'Johor', name: 'Johor Bahru, Kota Tinggi, Mersing, Kulai', lat: 1.4927, lng: 103.7414 },
  { code: 'KDH01', state: 'Kedah', name: 'Kota Setar, Kubang Pasu, Pokok Sena', lat: 6.1248, lng: 100.3678 },
  { code: 'KTN01', state: 'Kelantan', name: 'Bachok, Kota Bharu, Machang, Pasir Mas, Pasir Puteh, Tanah Merah, Tumpat', lat: 6.1254, lng: 102.2381 },
  { code: 'MLK01', state: 'Melaka', name: 'Seluruh Negeri Melaka', lat: 2.1896, lng: 102.2501 },
  { code: 'NGS02', state: 'Negeri Sembilan', name: 'Jelebu, Kuala Pilah, Rembau, Seremban, Port Dickson', lat: 2.7297, lng: 101.9381 },
  { code: 'PHG02', state: 'Pahang', name: 'Kuantan, Pekan, Muadzam Shah', lat: 3.8077, lng: 103.3260 },
  { code: 'PRK02', state: 'Perak', name: 'Kuala Kangsar, Sg. Siput, Ipoh, Batu Gajah, Kampar', lat: 4.5975, lng: 101.0901 },
  { code: 'PLS01', state: 'Perlis', name: 'Kangar, Padang Besar, Arau', lat: 6.4414, lng: 100.1986 },
  { code: 'PNG01', state: 'Pulau Pinang', name: 'Seluruh Negeri Pulau Pinang', lat: 5.4141, lng: 100.3288 },
  { code: 'TRG01', state: 'Terengganu', name: 'Kuala Terengganu, Marang, Kuala Nerus', lat: 5.3296, lng: 103.1370 }
] as const;

export function findMalaysiaZone(code: string): MalaysiaZone {
  return MALAYSIA_ZONES.find((z) => z.code === code) ?? MALAYSIA_ZONES[0];
}
