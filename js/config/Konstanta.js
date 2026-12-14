/**
 * Konstanta.js — Konfigurasi domain lalu lintas TrafficSense v2.0
 * Studi kasus: Simpang Empat Jl. Udayana – Plaza Undiksha – Gerbang Rektorat (Gde Manik)
 *
 * Catatan: Koordinat geometris detail (titik spawn, garis henti, zona sensor, dan
 * titik kontrol kurva Bezier) dipisahkan ke js/config/GeometriSimpang.js.
 */

const beku = (nilai) => {
  if (nilai !== null && typeof nilai === 'object' && !Object.isFrozen(nilai)) {
    Object.values(nilai).forEach(beku);
    Object.freeze(nilai);
  }
  return nilai;
};

export const URUTAN_ROTASI = beku(['UTARA', 'TIMUR', 'SELATAN', 'BARAT']);

export const KONFIG_JALUR = beku({
  UTARA: {
    nama: 'UTARA',
    label: 'Utara (Plaza Undiksha)',
    jumlahSubLajurMasuk: 2,
    daftarSubLajur: ['KIRI', 'KANAN'],
    sumbuUtama: 'y',
    tandaGerak: 1,
    arahMasuk: Math.PI / 2,
  },
  TIMUR: {
    nama: 'TIMUR',
    label: 'Timur (Jl. Udayana)',
    jumlahSubLajurMasuk: 2,
    daftarSubLajur: ['KIRI', 'KANAN'],
    sumbuUtama: 'x',
    tandaGerak: -1,
    arahMasuk: Math.PI,
  },
  SELATAN: {
    nama: 'SELATAN',
    label: 'Selatan (Gerbang Rektorat)',
    jumlahSubLajurMasuk: 1,
    daftarSubLajur: ['TUNGGAL'],
    sumbuUtama: 'y',
    tandaGerak: -1,
    arahMasuk: -Math.PI / 2,
  },
  BARAT: {
    nama: 'BARAT',
    label: 'Barat (Jl. Udayana)',
    jumlahSubLajurMasuk: 2,
    daftarSubLajur: ['KIRI', 'KANAN'],
    sumbuUtama: 'x',
    tandaGerak: 1,
    arahMasuk: 0,
  },
});

export const ARAH_BELOK = beku({
  LURUS: 'LURUS',
  BELOK_KIRI: 'BELOK_KIRI',
  BELOK_KANAN: 'BELOK_KANAN',
});

export const ATURAN_SUBLAJUR = beku({
  UTARA: {
    KIRI: [ARAH_BELOK.BELOK_KIRI],
    KANAN: [ARAH_BELOK.LURUS, ARAH_BELOK.BELOK_KANAN],
  },
  TIMUR: {
    KIRI: [ARAH_BELOK.LURUS, ARAH_BELOK.BELOK_KIRI],
    KANAN: [ARAH_BELOK.LURUS, ARAH_BELOK.BELOK_KANAN],
  },
  SELATAN: {
    TUNGGAL: [ARAH_BELOK.LURUS, ARAH_BELOK.BELOK_KIRI, ARAH_BELOK.BELOK_KANAN],
  },
  BARAT: {
    KIRI: [ARAH_BELOK.LURUS, ARAH_BELOK.BELOK_KIRI],
    KANAN: [ARAH_BELOK.LURUS, ARAH_BELOK.BELOK_KANAN],
  },
});

export const SPEK_KENDARAAN = beku({
  MOTOR: {
    jenis: 'MOTOR',
    lebar: 14,
    panjang: 26,
    kecepatanMaks: 155,
    kecepatanBelokMaks: 85,
    akselerasi: 110,
    deselerasi: 200,
    bobotSmp: 0.5,
    bobotSpawn: 0.45,
  },
  MOBIL: {
    jenis: 'MOBIL',
    lebar: 24,
    panjang: 44,
    kecepatanMaks: 135,
    kecepatanBelokMaks: 72,
    akselerasi: 85,
    deselerasi: 170,
    bobotSmp: 1.0,
    bobotSpawn: 0.40,
  },
  TRUK: {
    jenis: 'TRUK',
    lebar: 28,
    panjang: 68,
    kecepatanMaks: 100,
    kecepatanBelokMaks: 52,
    akselerasi: 55,
    deselerasi: 135,
    bobotSmp: 2.5,
    bobotSpawn: 0.15,
  },
  AMBULANS: {
    jenis: 'AMBULANS',
    lebar: 26,
    panjang: 48,
    kecepatanMaks: 175,
    kecepatanBelokMaks: 95,
    akselerasi: 120,
    deselerasi: 210,
    bobotSmp: 1.0,
    bobotSpawn: 0,
  },
});

export const KINEMATIKA = beku({
  GAP_MIN: 14,
  SPAWN_GUARD_MIN: 24,
  JARAK_AMAN_ANTAR_KENDARAAN: 20,
  CELAH_AMAN_GARIS_HENTI: 6,
  MARGIN_SPAWN_LAYAR: 60,
  AMBANG_BERHENTI: 5,
  MAX_DELTA_TIME: 0.05,
  COOLDOWN_AMBULANS: 3.0,
  MOTOR_SEJAJAR: {
    aktif: true,
    offsetLateral: 4,
    ambangKecepatan: 30,
    toleransiLongitudinal: 10,
  },
});

export const JARAK_AMAN_ANTAR_KENDARAAN = 20;
export const KAPASITAS_JALUR_TERLIHAT = 22;

export const TIMER_LAMPU = beku({
  STATIS_HIJAU: 15.0,
  STATIS_KUNING: 2.5,
  STATIS_ALL_RED: 1.0,
  RESPONSIF_HIJAU_DASAR: 6.0,
  RESPONSIF_PER_SMP: 1.6,
  RESPONSIF_HIJAU_MIN: 6.0,
  RESPONSIF_HIJAU_MAKS: 24.0,
  RESPONSIF_EARLY_CUTOFF_MIN: 5.0,
  RESPONSIF_STARVATION_MAKS: 45.0,
  RESPONSIF_KUNING: 2.5,
  RESPONSIF_ALL_RED: 1.0,
  DARURAT_KUNING: 2.0,
  DARURAT_ALL_RED: 0.8,
});

export const SKENARIO_KAMPUS = beku({
  HARI_KULIAH_NORMAL: {
    id: 'HARI_KULIAH_NORMAL',
    nama: 'Hari Kuliah Normal',
    deskripsi: 'Arus rutin harian Jl. Udayana dengan dominasi motor mahasiswa dari Plaza Undiksha dan Gerbang Rektorat.',
    arusPerJalur: {
      UTARA: {
        spawnRate: 0.15,
        distribusiKendaraan: { MOTOR: 0.85, MOBIL: 0.15, TRUK: 0.00 },
        distribusiArah: { LURUS: 0.30, BELOK_KIRI: 0.35, BELOK_KANAN: 0.35 },
      },
      TIMUR: {
        spawnRate: 0.35,
        distribusiKendaraan: { MOTOR: 0.70, MOBIL: 0.25, TRUK: 0.05 },
        distribusiArah: { LURUS: 0.75, BELOK_KIRI: 0.15, BELOK_KANAN: 0.10 },
      },
      SELATAN: {
        spawnRate: 0.10,
        distribusiKendaraan: { MOTOR: 0.80, MOBIL: 0.20, TRUK: 0.00 },
        distribusiArah: { LURUS: 0.20, BELOK_KIRI: 0.40, BELOK_KANAN: 0.40 },
      },
      BARAT: {
        spawnRate: 0.35,
        distribusiKendaraan: { MOTOR: 0.70, MOBIL: 0.25, TRUK: 0.05 },
        distribusiArah: { LURUS: 0.75, BELOK_KIRI: 0.15, BELOK_KANAN: 0.10 },
      },
    },
  },
  KEDATANGAN_WISUDA: {
    id: 'KEDATANGAN_WISUDA',
    nama: 'Kedatangan Wisuda',
    deskripsi: 'Lonjakan mobil keluarga dan tamu dari arah Jl. Udayana menuju Gerbang Rektorat dan Plaza Undiksha pada pagi hari.',
    arusPerJalur: {
      UTARA: {
        spawnRate: 0.20,
        distribusiKendaraan: { MOTOR: 0.50, MOBIL: 0.50, TRUK: 0.00 },
        distribusiArah: { LURUS: 0.40, BELOK_KIRI: 0.30, BELOK_KANAN: 0.30 },
      },
      TIMUR: {
        spawnRate: 0.65,
        distribusiKendaraan: { MOTOR: 0.35, MOBIL: 0.60, TRUK: 0.05 },
        distribusiArah: { LURUS: 0.40, BELOK_KIRI: 0.40, BELOK_KANAN: 0.20 },
      },
      SELATAN: {
        spawnRate: 0.10,
        distribusiKendaraan: { MOTOR: 0.40, MOBIL: 0.60, TRUK: 0.00 },
        distribusiArah: { LURUS: 0.20, BELOK_KIRI: 0.40, BELOK_KANAN: 0.40 },
      },
      BARAT: {
        spawnRate: 0.65,
        distribusiKendaraan: { MOTOR: 0.35, MOBIL: 0.60, TRUK: 0.05 },
        distribusiArah: { LURUS: 0.40, BELOK_KIRI: 0.20, BELOK_KANAN: 0.40 },
      },
    },
  },
  BUBARAN_WISUDA: {
    id: 'BUBARAN_WISUDA',
    nama: 'Bubaran Wisuda',
    deskripsi: 'Arus keluar padat didominasi mobil dari lajur tunggal Gerbang Rektorat menuju Jl. Udayana usai upacara wisuda.',
    arusPerJalur: {
      UTARA: {
        spawnRate: 0.25,
        distribusiKendaraan: { MOTOR: 0.55, MOBIL: 0.45, TRUK: 0.00 },
        distribusiArah: { LURUS: 0.30, BELOK_KIRI: 0.35, BELOK_KANAN: 0.35 },
      },
      TIMUR: {
        spawnRate: 0.40,
        distribusiKendaraan: { MOTOR: 0.45, MOBIL: 0.50, TRUK: 0.05 },
        distribusiArah: { LURUS: 0.70, BELOK_KIRI: 0.15, BELOK_KANAN: 0.15 },
      },
      SELATAN: {
        spawnRate: 0.75,
        distribusiKendaraan: { MOTOR: 0.35, MOBIL: 0.65, TRUK: 0.00 },
        distribusiArah: { LURUS: 0.10, BELOK_KIRI: 0.45, BELOK_KANAN: 0.45 },
      },
      BARAT: {
        spawnRate: 0.40,
        distribusiKendaraan: { MOTOR: 0.45, MOBIL: 0.50, TRUK: 0.05 },
        distribusiArah: { LURUS: 0.70, BELOK_KIRI: 0.15, BELOK_KANAN: 0.15 },
      },
    },
  },
  PKKMB_MAHASISWA_BARU: {
    id: 'PKKMB_MAHASISWA_BARU',
    nama: 'PKKMB Mahasiswa Baru',
    deskripsi: 'Gelombang tinggi sepeda motor mahasiswa baru memadati Jl. Udayana dan akses masuk Plaza Undiksha serta Rektorat.',
    arusPerJalur: {
      UTARA: {
        spawnRate: 0.35,
        distribusiKendaraan: { MOTOR: 0.90, MOBIL: 0.10, TRUK: 0.00 },
        distribusiArah: { LURUS: 0.35, BELOK_KIRI: 0.35, BELOK_KANAN: 0.30 },
      },
      TIMUR: {
        spawnRate: 0.60,
        distribusiKendaraan: { MOTOR: 0.85, MOBIL: 0.12, TRUK: 0.03 },
        distribusiArah: { LURUS: 0.45, BELOK_KIRI: 0.35, BELOK_KANAN: 0.20 },
      },
      SELATAN: {
        spawnRate: 0.25,
        distribusiKendaraan: { MOTOR: 0.85, MOBIL: 0.15, TRUK: 0.00 },
        distribusiArah: { LURUS: 0.20, BELOK_KIRI: 0.40, BELOK_KANAN: 0.40 },
      },
      BARAT: {
        spawnRate: 0.60,
        distribusiKendaraan: { MOTOR: 0.85, MOBIL: 0.12, TRUK: 0.03 },
        distribusiArah: { LURUS: 0.45, BELOK_KIRI: 0.20, BELOK_KANAN: 0.35 },
      },
    },
  },
  EVENT_GDE_MANIK: {
    id: 'EVENT_GDE_MANIK',
    nama: 'Event Gde Manik',
    deskripsi: 'Aktivitas acara besar di Gedung Kesenian Gde Manik dengan arus masuk-keluar padat dan kendaraan logistik/bus rombongan.',
    arusPerJalur: {
      UTARA: {
        spawnRate: 0.25,
        distribusiKendaraan: { MOTOR: 0.70, MOBIL: 0.30, TRUK: 0.00 },
        distribusiArah: { LURUS: 0.35, BELOK_KIRI: 0.35, BELOK_KANAN: 0.30 },
      },
      TIMUR: {
        spawnRate: 0.55,
        distribusiKendaraan: { MOTOR: 0.55, MOBIL: 0.40, TRUK: 0.05 },
        distribusiArah: { LURUS: 0.50, BELOK_KIRI: 0.35, BELOK_KANAN: 0.15 },
      },
      SELATAN: {
        spawnRate: 0.55,
        distribusiKendaraan: { MOTOR: 0.55, MOBIL: 0.40, TRUK: 0.05 },
        distribusiArah: { LURUS: 0.15, BELOK_KIRI: 0.45, BELOK_KANAN: 0.40 },
      },
      BARAT: {
        spawnRate: 0.55,
        distribusiKendaraan: { MOTOR: 0.55, MOBIL: 0.40, TRUK: 0.05 },
        distribusiArah: { LURUS: 0.50, BELOK_KIRI: 0.15, BELOK_KANAN: 0.35 },
      },
    },
  },
  KULIAH_NORMAL: {
    id: 'KULIAH_NORMAL',
    nama: 'Hari Kuliah Normal',
    deskripsi: 'Arus rutin harian Jl. Udayana dengan dominasi motor mahasiswa dari Plaza Undiksha dan Gerbang Rektorat.',
    arusPerJalur: {
      BARAT: {
        spawnRate: 0.35,
        distribusiKendaraan: { MOTOR: 65, MOBIL: 30, TRUK: 5 },
        distribusiArah: { LURUS: 70, BELOK_KIRI: 15, BELOK_KANAN: 15 },
      },
      TIMUR: {
        spawnRate: 0.35,
        distribusiKendaraan: { MOTOR: 65, MOBIL: 30, TRUK: 5 },
        distribusiArah: { LURUS: 70, BELOK_KIRI: 15, BELOK_KANAN: 15 },
      },
      UTARA: {
        spawnRate: 0.15,
        distribusiKendaraan: { MOTOR: 75, MOBIL: 22, TRUK: 3 },
        distribusiArah: { LURUS: 30, BELOK_KIRI: 35, BELOK_KANAN: 35 },
      },
      SELATAN: {
        spawnRate: 0.10,
        distribusiKendaraan: { MOTOR: 70, MOBIL: 25, TRUK: 5 },
        distribusiArah: { LURUS: 30, BELOK_KIRI: 35, BELOK_KANAN: 35 },
      },
    },
  },
  WISUDA_DATANG: {
    id: 'WISUDA_DATANG',
    nama: 'Kedatangan Wisuda (Pagi)',
    deskripsi: 'Lonjakan mobil keluarga dan tamu dari arah Jl. Udayana menuju Gerbang Rektorat dan Plaza Undiksha pada pagi hari.',
    arusPerJalur: {
      BARAT: {
        spawnRate: 0.45,
        distribusiKendaraan: { MOTOR: 40, MOBIL: 55, TRUK: 5 },
        distribusiArah: { LURUS: 35, BELOK_KIRI: 45, BELOK_KANAN: 20 },
      },
      TIMUR: {
        spawnRate: 0.45,
        distribusiKendaraan: { MOTOR: 40, MOBIL: 55, TRUK: 5 },
        distribusiArah: { LURUS: 35, BELOK_KIRI: 20, BELOK_KANAN: 45 },
      },
      UTARA: {
        spawnRate: 0.10,
        distribusiKendaraan: { MOTOR: 60, MOBIL: 35, TRUK: 5 },
        distribusiArah: { LURUS: 40, BELOK_KIRI: 30, BELOK_KANAN: 30 },
      },
      SELATAN: {
        spawnRate: 0.15,
        distribusiKendaraan: { MOTOR: 55, MOBIL: 40, TRUK: 5 },
        distribusiArah: { LURUS: 40, BELOK_KIRI: 30, BELOK_KANAN: 30 },
      },
    },
  },
  WISUDA_BUBAR: {
    id: 'WISUDA_BUBAR',
    nama: 'Bubaran Wisuda (Siang)',
    deskripsi: 'Arus keluar padat didominasi mobil dari lajur tunggal Gerbang Rektorat menuju Jl. Udayana usai upacara wisuda.',
    arusPerJalur: {
      BARAT: {
        spawnRate: 0.25,
        distribusiKendaraan: { MOTOR: 45, MOBIL: 50, TRUK: 5 },
        distribusiArah: { LURUS: 70, BELOK_KIRI: 15, BELOK_KANAN: 15 },
      },
      TIMUR: {
        spawnRate: 0.25,
        distribusiKendaraan: { MOTOR: 45, MOBIL: 50, TRUK: 5 },
        distribusiArah: { LURUS: 70, BELOK_KIRI: 15, BELOK_KANAN: 15 },
      },
      UTARA: {
        spawnRate: 0.55,
        distribusiKendaraan: { MOTOR: 45, MOBIL: 50, TRUK: 5 },
        distribusiArah: { LURUS: 20, BELOK_KIRI: 40, BELOK_KANAN: 40 },
      },
      SELATAN: {
        spawnRate: 0.45,
        distribusiKendaraan: { MOTOR: 45, MOBIL: 50, TRUK: 5 },
        distribusiArah: { LURUS: 20, BELOK_KIRI: 40, BELOK_KANAN: 40 },
      },
    },
  },
  PKKMB_DATANG: {
    id: 'PKKMB_DATANG',
    nama: 'Kedatangan PKKMB (Pagi)',
    deskripsi: 'Gelombang tinggi sepeda motor mahasiswa baru memadati Jl. Udayana dan akses masuk Plaza Undiksha serta Rektorat.',
    arusPerJalur: {
      BARAT: {
        spawnRate: 0.50,
        distribusiKendaraan: { MOTOR: 80, MOBIL: 17, TRUK: 3 },
        distribusiArah: { LURUS: 35, BELOK_KIRI: 45, BELOK_KANAN: 20 },
      },
      TIMUR: {
        spawnRate: 0.50,
        distribusiKendaraan: { MOTOR: 80, MOBIL: 17, TRUK: 3 },
        distribusiArah: { LURUS: 35, BELOK_KIRI: 20, BELOK_KANAN: 45 },
      },
      UTARA: {
        spawnRate: 0.10,
        distribusiKendaraan: { MOTOR: 80, MOBIL: 18, TRUK: 2 },
        distribusiArah: { LURUS: 40, BELOK_KIRI: 30, BELOK_KANAN: 30 },
      },
      SELATAN: {
        spawnRate: 0.10,
        distribusiKendaraan: { MOTOR: 80, MOBIL: 18, TRUK: 2 },
        distribusiArah: { LURUS: 40, BELOK_KIRI: 30, BELOK_KANAN: 30 },
      },
    },
  },
  PKKMB_BUBAR: {
    id: 'PKKMB_BUBAR',
    nama: 'Bubaran PKKMB (Sore)',
    deskripsi: 'Arus pulang mahasiswa baru menuju Jl. Udayana usai serangkaian kegiatan PKKMB.',
    arusPerJalur: {
      BARAT: {
        spawnRate: 0.25,
        distribusiKendaraan: { MOTOR: 75, MOBIL: 22, TRUK: 3 },
        distribusiArah: { LURUS: 70, BELOK_KIRI: 15, BELOK_KANAN: 15 },
      },
      TIMUR: {
        spawnRate: 0.25,
        distribusiKendaraan: { MOTOR: 75, MOBIL: 22, TRUK: 3 },
        distribusiArah: { LURUS: 70, BELOK_KIRI: 15, BELOK_KANAN: 15 },
      },
      UTARA: {
        spawnRate: 0.60,
        distribusiKendaraan: { MOTOR: 82, MOBIL: 16, TRUK: 2 },
        distribusiArah: { LURUS: 20, BELOK_KIRI: 40, BELOK_KANAN: 40 },
      },
      SELATAN: {
        spawnRate: 0.40,
        distribusiKendaraan: { MOTOR: 80, MOBIL: 18, TRUK: 2 },
        distribusiArah: { LURUS: 20, BELOK_KIRI: 40, BELOK_KANAN: 40 },
      },
    },
  },
  GDEMANIK_DATANG: {
    id: 'GDEMANIK_DATANG',
    nama: 'Kedatangan Event Gde Manik / GOR',
    deskripsi: 'Aktivitas acara besar di Gedung Kesenian Gde Manik dengan arus masuk-keluar padat dan kendaraan logistik/bus rombongan.',
    arusPerJalur: {
      BARAT: {
        spawnRate: 0.45,
        distribusiKendaraan: { MOTOR: 60, MOBIL: 35, TRUK: 5 },
        distribusiArah: { LURUS: 45, BELOK_KIRI: 15, BELOK_KANAN: 40 },
      },
      TIMUR: {
        spawnRate: 0.45,
        distribusiKendaraan: { MOTOR: 60, MOBIL: 35, TRUK: 5 },
        distribusiArah: { LURUS: 45, BELOK_KIRI: 40, BELOK_KANAN: 15 },
      },
      UTARA: {
        spawnRate: 0.15,
        distribusiKendaraan: { MOTOR: 65, MOBIL: 30, TRUK: 5 },
        distribusiArah: { LURUS: 60, BELOK_KIRI: 20, BELOK_KANAN: 20 },
      },
      SELATAN: {
        spawnRate: 0.15,
        distribusiKendaraan: { MOTOR: 65, MOBIL: 30, TRUK: 5 },
        distribusiArah: { LURUS: 30, BELOK_KIRI: 35, BELOK_KANAN: 35 },
      },
    },
  },
  GDEMANIK_BUBAR: {
    id: 'GDEMANIK_BUBAR',
    nama: 'Bubaran Event Gde Manik / GOR',
    deskripsi: 'Arus keluar acara besar menuju Jl. Udayana dengan kendaraan logistik dan rombongan bus.',
    arusPerJalur: {
      BARAT: {
        spawnRate: 0.25,
        distribusiKendaraan: { MOTOR: 60, MOBIL: 35, TRUK: 5 },
        distribusiArah: { LURUS: 70, BELOK_KIRI: 15, BELOK_KANAN: 15 },
      },
      TIMUR: {
        spawnRate: 0.25,
        distribusiKendaraan: { MOTOR: 60, MOBIL: 35, TRUK: 5 },
        distribusiArah: { LURUS: 70, BELOK_KIRI: 15, BELOK_KANAN: 15 },
      },
      UTARA: {
        spawnRate: 0.15,
        distribusiKendaraan: { MOTOR: 65, MOBIL: 30, TRUK: 5 },
        distribusiArah: { LURUS: 30, BELOK_KIRI: 35, BELOK_KANAN: 35 },
      },
      SELATAN: {
        spawnRate: 0.65,
        distribusiKendaraan: { MOTOR: 65, MOBIL: 30, TRUK: 5 },
        distribusiArah: { LURUS: 20, BELOK_KIRI: 40, BELOK_KANAN: 40 },
      },
    },
  },
  PEMBANGUNAN_MALAM: {
    id: 'PEMBANGUNAN_MALAM',
    nama: 'Pembangunan Proyek Kampus (Malam)',
    deskripsi: 'Arus ringan malam hari didominasi kendaraan logistik dan konstruksi menuju lokasi proyek kampus.',
    arusPerJalur: {
      BARAT: {
        spawnRate: 0.10,
        distribusiKendaraan: { MOTOR: 35, MOBIL: 30, TRUK: 35 },
        distribusiArah: { LURUS: 60, BELOK_KIRI: 20, BELOK_KANAN: 20 },
      },
      TIMUR: {
        spawnRate: 0.10,
        distribusiKendaraan: { MOTOR: 35, MOBIL: 30, TRUK: 35 },
        distribusiArah: { LURUS: 60, BELOK_KIRI: 20, BELOK_KANAN: 20 },
      },
      UTARA: {
        spawnRate: 0.05,
        distribusiKendaraan: { MOTOR: 40, MOBIL: 30, TRUK: 30 },
        distribusiArah: { LURUS: 40, BELOK_KIRI: 30, BELOK_KANAN: 30 },
      },
      SELATAN: {
        spawnRate: 0.05,
        distribusiKendaraan: { MOTOR: 40, MOBIL: 30, TRUK: 30 },
        distribusiArah: { LURUS: 40, BELOK_KIRI: 30, BELOK_KANAN: 30 },
      },
    },
  },
});

export const BATAS_KUSTOM_LANJUTAN = beku({
  spawnRate: {
    min: 0.05,
    max: 0.80,
    step: 0.05,
    default: 0.35,
  },
  bobotKendaraan: {
    min: 0,
    max: 100,
    step: 1,
    default: {
      MOTOR: 70,
      MOBIL: 25,
      TRUK: 5,
    },
  },
  rasioArahBelok: {
    min: 0,
    max: 100,
    step: 1,
    default: {
      LURUS: 60,
      BELOK_KIRI: 20,
      BELOK_KANAN: 20,
    },
  },
});

export const PRESET_KEPADATAN = SKENARIO_KAMPUS;

export default beku({
  URUTAN_ROTASI,
  KONFIG_JALUR,
  ARAH_BELOK,
  ATURAN_SUBLAJUR,
  SPEK_KENDARAAN,
  KINEMATIKA,
  TIMER_LAMPU,
  SKENARIO_KAMPUS,
  BATAS_KUSTOM_LANJUTAN,
  PRESET_KEPADATAN,
});