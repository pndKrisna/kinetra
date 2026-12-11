/**
 * GeometriSimpang.js — Satu-satunya sumber koordinat spasial (L0) TrafficSense v2.0
 * Studi kasus: Simpang Empat Jl. Udayana – Plaza Undiksha – Gerbang Rektorat (Gde Manik)
 *
 * Sistem koordinat logis : 1600 x 900 px (rasio 16:9)
 * Aturan lalu lintas     : Lajur kiri Indonesia, tata lajur masuk asimetris 2-2-2-1
 * - UTARA   (Plaza Undiksha)   : 2 masuk (sisi kanan), 2 keluar (sisi kiri), bergeser ke timur
 * - TIMUR   (Jl. Udayana)      : 2 masuk (sisi bawah), 2 keluar (sisi atas), terpisah median
 * - BARAT   (Jl. Udayana)      : 2 masuk (sisi atas), 2 keluar (sisi bawah), terpisah median
 * - SELATAN (Gerbang Rektorat) : 1 masuk (sisi kiri), 1 keluar (sisi kanan), menyerong dari barat daya
 */

const beku = (nilai) => {
  if (nilai !== null && typeof nilai === 'object' && !Object.isFrozen(nilai)) {
    Object.values(nilai).forEach(beku);
    Object.freeze(nilai);
  }
  return nilai;
};

/**
 * Menghitung posisi titik { x, y } pada kurva Cubic Bezier untuk parameter t dalam [0, 1].
 *
 * @param {{ p0: {x: number, y: number}, p1: {x: number, y: number}, p2: {x: number, y: number}, p3: {x: number, y: number} }} kurva
 * @param {number} t
 * @returns {{ x: number, y: number }}
 */
export function hitungTitikBezier(kurva, t) {
  const u = Math.max(0, Math.min(1, t));
  const s = 1 - u;
  const s2 = s * s;
  const s3 = s2 * s;
  const u2 = u * u;
  const u3 = u2 * u;

  const { p0, p1, p2, p3 } = kurva;

  return {
    x: s3 * p0.x + 3 * s2 * u * p1.x + 3 * s * u2 * p2.x + u3 * p3.x,
    y: s3 * p0.y + 3 * s2 * u * p1.y + 3 * s * u2 * p2.y + u3 * p3.y,
  };
}

/**
 * Menghitung sudut arah hadap (heading dalam radian) dari turunan pertama Cubic Bezier pada parameter t.
 *
 * @param {{ p0: {x: number, y: number}, p1: {x: number, y: number}, p2: {x: number, y: number}, p3: {x: number, y: number} }} kurva
 * @param {number} t
 * @returns {number}
 */
export function hitungArahBezier(kurva, t) {
  const u = Math.max(0, Math.min(1, t));
  const s = 1 - u;
  const { p0, p1, p2, p3 } = kurva;

  let dx =
    3 * s * s * (p1.x - p0.x) +
    6 * s * u * (p2.x - p1.x) +
    3 * u * u * (p3.x - p2.x);
  let dy =
    3 * s * s * (p1.y - p0.y) +
    6 * s * u * (p2.y - p1.y) +
    3 * u * u * (p3.y - p2.y);

  if (Math.hypot(dx, dy) < 1e-6) {
    dx = p3.x - p0.x;
    dy = p3.y - p0.y;
  }

  return Math.atan2(dy, dx);
}

/**
 * Menghitung perkiraan panjang busur (arc length dalam piksel) kurva Cubic Bezier.
 *
 * @param {{ x: number, y: number }} p0
 * @param {{ x: number, y: number }} p1
 * @param {{ x: number, y: number }} p2
 * @param {{ x: number, y: number }} p3
 * @param {number} [segmen=32]
 * @returns {number}
 */
export function hitungPanjangBezier(p0, p1, p2, p3, segmen = 32) {
  const jumlahSegmen = Math.max(4, Math.floor(segmen));
  const kurva = { p0, p1, p2, p3 };
  let total = 0;
  let titikSebelumnya = p0;

  for (let i = 1; i <= jumlahSegmen; i += 1) {
    const titikSekarang = hitungTitikBezier(kurva, i / jumlahSegmen);
    total += Math.hypot(
      titikSekarang.x - titikSebelumnya.x,
      titikSekarang.y - titikSebelumnya.y,
    );
    titikSebelumnya = titikSekarang;
  }

  return Math.round(total * 100) / 100;
}

const buatKurva = (p0, p1, p2, p3, lenganTujuan, subLajurTujuan, titikKeluar) => ({
  p0,
  p1,
  p2,
  p3,
  panjang: hitungPanjangBezier(p0, p1, p2, p3, 36),
  lenganTujuan,
  subLajurTujuan,
  titikKeluar,
});

// Vektor satuan lengan SELATAN (menyerong rasio 1 : -5 dari barat daya ke timur laut)
const SELATAN_NORM = Math.hypot(1, -5);
const SELATAN_UX = 1 / SELATAN_NORM; //  0.196116
const SELATAN_UY = -5 / SELATAN_NORM; // -0.980581
const SELATAN_ARAH_MASUK = Math.atan2(-5, 1); // -1.373401 rad
const SELATAN_ARAH_KELUAR = Math.atan2(5, -1); //  1.768192 rad

export const DIMENSI_KANVAS = beku({
  LEBAR: 1600,
  TINGGI: 900,
  PUSAT: { x: 800, y: 450 },
});

export const GEOMETRI_LENGAN = beku({
  UTARA: {
    nama: 'UTARA',
    lebarSubLajur: 34,
    jumlahSubLajurMasuk: 2,
    jumlahSubLajurKeluar: 2,
    vektorMasuk: { x: 0, y: 1 },
    vektorKeluar: { x: 0, y: -1 },
    normalKiri: { x: 1, y: 0 },
    arahMasuk: Math.PI / 2,
    arahKeluar: -Math.PI / 2,
    garisHenti: {
      x1: 846,
      y1: 324,
      x2: 910,
      y2: 324,
      pusat: { x: 878, y: 324 },
      koordinatUtama: 324,
    },
    subLajurMasuk: {
      KIRI: {
        sumbuLateral: 895,
        spawn: { x: 895, y: -60 },
        garisHenti: { x: 895, y: 324 },
        batasMulaiSensor: { x: 895, y: 104 },
        batasAkhirSensor: { x: 895, y: 324 },
      },
      KANAN: {
        sumbuLateral: 861,
        spawn: { x: 861, y: -60 },
        garisHenti: { x: 861, y: 324 },
        batasMulaiSensor: { x: 861, y: 104 },
        batasAkhirSensor: { x: 861, y: 324 },
      },
    },
    subLajurKeluar: {
      KIRI: {
        sumbuLateral: 769,
        titikAwal: { x: 769, y: 324 },
        titikKeluar: { x: 769, y: -60 },
      },
      KANAN: {
        sumbuLateral: 803,
        titikAwal: { x: 803, y: 324 },
        titikKeluar: { x: 803, y: -60 },
      },
    },
    zonaSensor: {
      panjang: 220,
      mulai: { x: 878, y: 104 },
      akhir: { x: 878, y: 324 },
      batasSumbuMin: 104,
      batasSumbuMax: 324,
      kotak: { xMin: 844, xMax: 912, yMin: 104, yMax: 324 },
    },
    sinyalSumo: {
      tertutup: { x1: 846, y1: 324, x2: 910, y2: 324 },
      terbuka: { x1: 912, y1: 324, x2: 912, y2: 260 },
      balon: { x: 912, y: 292, arahEkor: 'KIRI' },
    },
  },

  TIMUR: {
    nama: 'TIMUR',
    lebarSubLajur: 34,
    jumlahSubLajurMasuk: 2,
    jumlahSubLajurKeluar: 2,
    vektorMasuk: { x: -1, y: 0 },
    vektorKeluar: { x: 1, y: 0 },
    normalKiri: { x: 0, y: 1 },
    arahMasuk: Math.PI,
    arahKeluar: 0,
    garisHenti: {
      x1: 968,
      y1: 470,
      x2: 968,
      y2: 534,
      pusat: { x: 968, y: 502 },
      koordinatUtama: 968,
    },
    subLajurMasuk: {
      KIRI: {
        sumbuLateral: 519,
        spawn: { x: 1660, y: 519 },
        garisHenti: { x: 968, y: 519 },
        batasMulaiSensor: { x: 1188, y: 519 },
        batasAkhirSensor: { x: 968, y: 519 },
      },
      KANAN: {
        sumbuLateral: 485,
        spawn: { x: 1660, y: 485 },
        garisHenti: { x: 968, y: 485 },
        batasMulaiSensor: { x: 1188, y: 485 },
        batasAkhirSensor: { x: 968, y: 485 },
      },
    },
    subLajurKeluar: {
      KIRI: {
        sumbuLateral: 393,
        titikAwal: { x: 968, y: 393 },
        titikKeluar: { x: 1660, y: 393 },
      },
      KANAN: {
        sumbuLateral: 427,
        titikAwal: { x: 968, y: 427 },
        titikKeluar: { x: 1660, y: 427 },
      },
    },
    zonaSensor: {
      panjang: 220,
      mulai: { x: 1188, y: 502 },
      akhir: { x: 968, y: 502 },
      batasSumbuMin: 968,
      batasSumbuMax: 1188,
      kotak: { xMin: 968, xMax: 1188, yMin: 468, yMax: 536 },
    },
    sinyalSumo: {
      tertutup: { x1: 968, y1: 470, x2: 968, y2: 534 },
      terbuka: { x1: 968, y1: 536, x2: 1032, y2: 536 },
      balon: { x: 1000, y: 536, arahEkor: 'ATAS' },
    },
  },

  SELATAN: {
    nama: 'SELATAN',
    lebarSubLajur: 38,
    jumlahSubLajurMasuk: 1,
    jumlahSubLajurKeluar: 1,
    vektorMasuk: { x: SELATAN_UX, y: SELATAN_UY },
    vektorKeluar: { x: -SELATAN_UX, y: -SELATAN_UY },
    normalKiri: { x: SELATAN_UY, y: -SELATAN_UX },
    arahMasuk: SELATAN_ARAH_MASUK,
    arahKeluar: SELATAN_ARAH_KELUAR,
    garisHenti: {
      x1: 673,
      y1: 580,
      x2: 710,
      y2: 587,
      pusat: { x: 691, y: 583 },
      koordinatUtama: 583,
    },
    subLajurMasuk: {
      TUNGGAL: {
        sumbuLateral: 691,
        spawn: { x: 616, y: 961 },
        garisHenti: { x: 691, y: 583 },
        batasMulaiSensor: { x: 648, y: 799 },
        batasAkhirSensor: { x: 691, y: 583 },
      },
    },
    subLajurKeluar: {
      TUNGGAL: {
        sumbuLateral: 729,
        titikAwal: { x: 729, y: 591 },
        titikKeluar: { x: 656, y: 961 },
      },
    },
    zonaSensor: {
      panjang: 220,
      mulai: { x: 648, y: 799 },
      akhir: { x: 691, y: 583 },
      batasSumbuMin: 583,
      batasSumbuMax: 799,
      poligon: [
        { x: 673, y: 580 },
        { x: 710, y: 587 },
        { x: 667, y: 803 },
        { x: 630, y: 796 },
      ],
    },
    sinyalSumo: {
      tertutup: { x1: 673, y1: 580, x2: 709, y2: 587 },
      terbuka: { x1: 671, y1: 580, x2: 662, y2: 625 },
      balon: { x: 666, y: 602, arahEkor: 'KANAN' },
    },
  },

  BARAT: {
    nama: 'BARAT',
    lebarSubLajur: 34,
    jumlahSubLajurMasuk: 2,
    jumlahSubLajurKeluar: 2,
    vektorMasuk: { x: 1, y: 0 },
    vektorKeluar: { x: -1, y: 0 },
    normalKiri: { x: 0, y: -1 },
    arahMasuk: 0,
    arahKeluar: Math.PI,
    garisHenti: {
      x1: 636,
      y1: 378,
      x2: 636,
      y2: 442,
      pusat: { x: 636, y: 410 },
      koordinatUtama: 636,
    },
    subLajurMasuk: {
      KIRI: {
        sumbuLateral: 393,
        spawn: { x: -60, y: 393 },
        garisHenti: { x: 636, y: 393 },
        batasMulaiSensor: { x: 416, y: 393 },
        batasAkhirSensor: { x: 636, y: 393 },
      },
      KANAN: {
        sumbuLateral: 427,
        spawn: { x: -60, y: 427 },
        garisHenti: { x: 636, y: 427 },
        batasMulaiSensor: { x: 416, y: 427 },
        batasAkhirSensor: { x: 636, y: 427 },
      },
    },
    subLajurKeluar: {
      KIRI: {
        sumbuLateral: 519,
        titikAwal: { x: 636, y: 519 },
        titikKeluar: { x: -60, y: 519 },
      },
      KANAN: {
        sumbuLateral: 485,
        titikAwal: { x: 636, y: 485 },
        titikKeluar: { x: -60, y: 485 },
      },
    },
    zonaSensor: {
      panjang: 220,
      mulai: { x: 416, y: 410 },
      akhir: { x: 636, y: 410 },
      batasSumbuMin: 416,
      batasSumbuMax: 636,
      kotak: { xMin: 416, xMax: 636, yMin: 376, yMax: 444 },
    },
    sinyalSumo: {
      tertutup: { x1: 636, y1: 378, x2: 636, y2: 442 },
      terbuka: { x1: 636, y1: 376, x2: 572, y2: 376 },
      balon: { x: 604, y: 376, arahEkor: 'BAWAH' },
    },
  },
});

export const BENTUK_JALAN = beku({
  // Poligon kontur terpadu badan jalan aspal dengan tikungan fillet dan lengan Selatan menyerong
  poligonBadanJalan: [
    // Tepi utara lengan BARAT menuju sudut barat laut
    { x: -10, y: 376 },
    { x: 702, y: 376 },
    { x: 726, y: 370 },
    { x: 742, y: 354 },
    { x: 752, y: 326 },
    // Tepi barat & timur lengan UTARA (Plaza Undiksha)
    { x: 752, y: -10 },
    { x: 912, y: -10 },
    { x: 912, y: 326 },
    // Sudut timur laut menuju lengan TIMUR
    { x: 918, y: 352 },
    { x: 936, y: 369 },
    { x: 964, y: 376 },
    { x: 1610, y: 376 },
    { x: 1610, y: 536 },
    // Tepi selatan lengan TIMUR menuju sudut tenggara
    { x: 842, y: 536 },
    { x: 804, y: 544 },
    { x: 778, y: 564 },
    { x: 760, y: 598 },
    // Tepi timur & barat lengan SELATAN (Gerbang Rektorat - menyerong barat daya)
    { x: 696, y: 910 },
    { x: 612, y: 910 },
    { x: 672, y: 596 },
    // Sudut barat daya melengkung/miring landai menuju lengan BARAT
    { x: 668, y: 568 },
    { x: 650, y: 548 },
    { x: 616, y: 536 },
    { x: -10, y: 536 },
  ],

  // Pulau taman median yang memisahkan arus berlawanan pada Jl. Udayana dan Plaza Undiksha
  pulauMedian: {
    BARAT: {
      x: -10,
      y: 444,
      lebar: 650,
      tinggi: 24,
      radius: [0, 12, 12, 0],
    },
    TIMUR: {
      x: 964,
      y: 444,
      lebar: 646,
      tinggi: 24,
      radius: [12, 0, 0, 12],
    },
    UTARA: {
      x: 820,
      y: -10,
      lebar: 24,
      tinggi: 340,
      radius: [0, 0, 12, 12],
    },
  },

  // Marka zebra cross di mulut keempat lengan (tanpa sinyal pejalan kaki)
  zebraCross: {
    UTARA: [
      { x: 756, y: 336, lebar: 60, tinggi: 28, sudut: 0, orientasi: 'VERTIKAL', jumlahGaris: 5 },
      { x: 848, y: 336, lebar: 60, tinggi: 28, sudut: 0, orientasi: 'VERTIKAL', jumlahGaris: 5 },
    ],
    TIMUR: [
      { x: 928, y: 380, lebar: 28, tinggi: 60, sudut: 0, orientasi: 'HORIZONTAL', jumlahGaris: 5 },
      { x: 928, y: 472, lebar: 28, tinggi: 60, sudut: 0, orientasi: 'HORIZONTAL', jumlahGaris: 5 },
    ],
    BARAT: [
      { x: 648, y: 380, lebar: 28, tinggi: 60, sudut: 0, orientasi: 'HORIZONTAL', jumlahGaris: 5 },
      { x: 648, y: 472, lebar: 28, tinggi: 60, sudut: 0, orientasi: 'HORIZONTAL', jumlahGaris: 5 },
    ],
    SELATAN: [
      {
        pusat: { x: 713, y: 564 },
        lebar: 72,
        tinggi: 26,
        sudut: Math.atan2(1, 5), // sejajar garis henti miring Selatan
        orientasi: 'VERTIKAL',
        jumlahGaris: 6,
      },
    ],
  },

  markaJalan: {
    // Garis putih putus-putus pembagi 2 sub-lajur pada lengan 2-lajur
    garisPutusPutus: [
      { lengan: 'BARAT', tipe: 'MASUK', x1: 0, y1: 410, x2: 632, y2: 410 },
      { lengan: 'BARAT', tipe: 'KELUAR', x1: 0, y1: 502, x2: 632, y2: 502 },
      { lengan: 'TIMUR', tipe: 'KELUAR', x1: 972, y1: 410, x2: 1600, y2: 410 },
      { lengan: 'TIMUR', tipe: 'MASUK', x1: 972, y1: 502, x2: 1600, y2: 502 },
      { lengan: 'UTARA', tipe: 'KELUAR', x1: 786, y1: 0, x2: 786, y2: 320 },
      { lengan: 'UTARA', tipe: 'MASUK', x1: 878, y1: 0, x2: 878, y2: 320 },
    ],

    // Garis kuning solid tengah pemisah 2 arah pada lengan 1-lajur SELATAN
    garisKuningTengah: [
      { lengan: 'SELATAN', x1: 710, y1: 587, x2: 647, y2: 902 },
    ],

    // Garis henti statis putih (lapisan dasar di bawah batang sinyal SUMO)
    garisHenti: [
      { lengan: 'UTARA', x1: 846, y1: 324, x2: 910, y2: 324 },
      { lengan: 'TIMUR', x1: 968, y1: 470, x2: 968, y2: 534 },
      { lengan: 'SELATAN', x1: 673, y1: 580, x2: 710, y2: 587 },
      { lengan: 'BARAT', x1: 636, y1: 378, x2: 636, y2: 442 },
    ],

    // Penanda zona sensor putus-putus tipis di kedua tepi lajur masuk (220 px sebelum garis henti)
    tepiZonaSensor: [
      // UTARA
      { lengan: 'UTARA', x1: 848, y1: 104, x2: 848, y2: 320 },
      { lengan: 'UTARA', x1: 908, y1: 104, x2: 908, y2: 320 },
      // TIMUR
      { lengan: 'TIMUR', x1: 972, y1: 472, x2: 1188, y2: 472 },
      { lengan: 'TIMUR', x1: 972, y1: 532, x2: 1188, y2: 532 },
      // BARAT
      { lengan: 'BARAT', x1: 416, y1: 380, x2: 632, y2: 380 },
      { lengan: 'BARAT', x1: 416, y1: 440, x2: 632, y2: 440 },
      // SELATAN
      { lengan: 'SELATAN', x1: 676, y1: 584, x2: 633, y2: 797 },
      { lengan: 'SELATAN', x1: 707, y1: 590, x2: 664, y2: 803 },
    ],
  },

  // Panah marka petunjuk arah belok di aspal sebelum garis henti
  panahLajur: [
    { lengan: 'UTARA', subLajur: 'KIRI', x: 895, y: 274, sudut: Math.PI / 2, tipe: 'LURUS_KIRI' },
    { lengan: 'UTARA', subLajur: 'KANAN', x: 861, y: 274, sudut: Math.PI / 2, tipe: 'LURUS_KANAN' },
    { lengan: 'TIMUR', subLajur: 'KIRI', x: 1018, y: 519, sudut: Math.PI, tipe: 'LURUS_KIRI' },
    { lengan: 'TIMUR', subLajur: 'KANAN', x: 1018, y: 485, sudut: Math.PI, tipe: 'LURUS_KANAN' },
    { lengan: 'BARAT', subLajur: 'KIRI', x: 586, y: 393, sudut: 0, tipe: 'LURUS_KIRI' },
    { lengan: 'BARAT', subLajur: 'KANAN', x: 586, y: 427, sudut: 0, tipe: 'LURUS_KANAN' },
    { lengan: 'SELATAN', subLajur: 'TUNGGAL', x: 681, y: 633, sudut: SELATAN_ARAH_MASUK, tipe: 'SEMUA_ARAH' },
  ],
});

/**
 * Tabel lengkap 15 lintasan Cubic Bezier valid:
 * - UTARA   : 4 (KIRI: LURUS, BELOK_KIRI | KANAN: LURUS, BELOK_KANAN)
 * - TIMUR   : 4 (KIRI: LURUS, BELOK_KIRI | KANAN: LURUS, BELOK_KANAN)
 * - BARAT   : 4 (KIRI: LURUS, BELOK_KIRI | KANAN: LURUS, BELOK_KANAN)
 * - SELATAN : 3 (TUNGGAL: LURUS, BELOK_KIRI, BELOK_KANAN)
 */
export const KURVA_LINTASAN = beku({
  UTARA: {
    KIRI: {
      LURUS: buatKurva(
        { x: 895, y: 324 },
        { x: 895, y: 434 },
        { x: 751, y: 483 },
        { x: 729, y: 591 },
        'SELATAN',
        'TUNGGAL',
        { x: 656, y: 961 },
      ),
      BELOK_KIRI: buatKurva(
        { x: 895, y: 324 },
        { x: 895, y: 363 },
        { x: 927, y: 393 },
        { x: 968, y: 393 },
        'TIMUR',
        'KIRI',
        { x: 1660, y: 393 },
      ),
    },
    KANAN: {
      LURUS: buatKurva(
        { x: 861, y: 324 },
        { x: 861, y: 434 },
        { x: 751, y: 483 },
        { x: 729, y: 591 },
        'SELATAN',
        'TUNGGAL',
        { x: 656, y: 961 },
      ),
      BELOK_KANAN: buatKurva(
        { x: 861, y: 324 },
        { x: 861, y: 425 },
        { x: 756, y: 485 },
        { x: 636, y: 485 },
        'BARAT',
        'KANAN',
        { x: -60, y: 485 },
      ),
    },
  },

  TIMUR: {
    KIRI: {
      LURUS: buatKurva(
        { x: 968, y: 519 },
        { x: 857, y: 519 },
        { x: 747, y: 519 },
        { x: 636, y: 519 },
        'BARAT',
        'KIRI',
        { x: -60, y: 519 },
      ),
      BELOK_KIRI: buatKurva(
        { x: 968, y: 519 },
        { x: 818, y: 519 },
        { x: 741, y: 530 },
        { x: 729, y: 591 },
        'SELATAN',
        'TUNGGAL',
        { x: 656, y: 961 },
      ),
    },
    KANAN: {
      LURUS: buatKurva(
        { x: 968, y: 485 },
        { x: 857, y: 485 },
        { x: 747, y: 485 },
        { x: 636, y: 485 },
        'BARAT',
        'KANAN',
        { x: -60, y: 485 },
      ),
      BELOK_KANAN: buatKurva(
        { x: 968, y: 485 },
        { x: 876, y: 485 },
        { x: 803, y: 414 },
        { x: 803, y: 324 },
        'UTARA',
        'KANAN',
        { x: 803, y: -60 },
      ),
    },
  },

  BARAT: {
    KIRI: {
      LURUS: buatKurva(
        { x: 636, y: 393 },
        { x: 747, y: 393 },
        { x: 857, y: 393 },
        { x: 968, y: 393 },
        'TIMUR',
        'KIRI',
        { x: 1660, y: 393 },
      ),
      BELOK_KIRI: buatKurva(
        { x: 636, y: 393 },
        { x: 722, y: 393 },
        { x: 769, y: 366 },
        { x: 769, y: 324 },
        'UTARA',
        'KIRI',
        { x: 769, y: -60 },
      ),
    },
    KANAN: {
      LURUS: buatKurva(
        { x: 636, y: 427 },
        { x: 747, y: 427 },
        { x: 857, y: 427 },
        { x: 968, y: 427 },
        'TIMUR',
        'KANAN',
        { x: 1660, y: 427 },
      ),
      BELOK_KANAN: buatKurva(
        { x: 636, y: 427 },
        { x: 726, y: 427 },
        { x: 747, y: 503 },
        { x: 729, y: 591 },
        'SELATAN',
        'TUNGGAL',
        { x: 656, y: 961 },
      ),
    },
  },

  SELATAN: {
    TUNGGAL: {
      LURUS: buatKurva(
        { x: 691, y: 583 },
        { x: 711, y: 485 },
        { x: 769, y: 424 },
        { x: 769, y: 324 },
        'UTARA',
        'KIRI',
        { x: 769, y: -60 },
      ),
      BELOK_KIRI: buatKurva(
        { x: 691, y: 583 },
        { x: 699, y: 544 },
        { x: 676, y: 519 },
        { x: 636, y: 519 },
        'BARAT',
        'KIRI',
        { x: -60, y: 519 },
      ),
      BELOK_KANAN: buatKurva(
        { x: 691, y: 583 },
        { x: 713, y: 475 },
        { x: 828, y: 427 },
        { x: 968, y: 427 },
        'TIMUR',
        'KANAN',
        { x: 1660, y: 427 },
      ),
    },
  },
});

export default beku({
  DIMENSI_KANVAS,
  GEOMETRI_LENGAN,
  BENTUK_JALAN,
  KURVA_LINTASAN,
  hitungTitikBezier,
  hitungArahBezier,
  hitungPanjangBezier,
});