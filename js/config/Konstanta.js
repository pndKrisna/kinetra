const beku = (nilai) => {
  if (nilai !== null && typeof nilai === 'object' && !Object.isFrozen(nilai)) {
    Object.values(nilai).forEach(beku);
    Object.freeze(nilai);
  }
  return nilai;
};

export const URUTAN_ROTASI = beku(Object.freeze(['UTARA', 'TIMUR', 'SELATAN', 'BARAT']));

export const KONFIG_JALUR = beku(Object.freeze({
  UTARA: beku(Object.freeze({
    nama: 'UTARA',
    sumbu: 'y',
    arahMasuk: Math.PI / 2,
    tandaGerak: 1,
    subLajur: beku(Object.freeze({ KIRI: 460, KANAN: 420 })),
    garisHenti: 310,
    sensorMin: 70,
    sensorMax: 310,
  })),
  TIMUR: beku(Object.freeze({
    nama: 'TIMUR',
    sumbu: 'x',
    arahMasuk: Math.PI,
    tandaGerak: -1,
    subLajur: beku(Object.freeze({ KIRI: 460, KANAN: 420 })),
    garisHenti: 490,
    sensorMin: 490,
    sensorMax: 730,
  })),
  SELATAN: beku(Object.freeze({
    nama: 'SELATAN',
    sumbu: 'y',
    arahMasuk: -Math.PI / 2,
    tandaGerak: -1,
    subLajur: beku(Object.freeze({ KIRI: 340, KANAN: 380 })),
    garisHenti: 490,
    sensorMin: 490,
    sensorMax: 730,
  })),
  BARAT: beku(Object.freeze({
    nama: 'BARAT',
    sumbu: 'x',
    arahMasuk: 0,
    tandaGerak: 1,
    subLajur: beku(Object.freeze({ KIRI: 340, KANAN: 380 })),
    garisHenti: 310,
    sensorMin: 70,
    sensorMax: 310,
  })),
}));

export const SPEK_KENDARAAN = beku(Object.freeze({
  MOTOR: beku(Object.freeze({
    jenis: 'MOTOR',
    lebar: 14,
    panjang: 26,
    kecepatanMaks: 155,
    akselerasi: 110,
    deselerasi: 200,
    bobotSmp: 0.5,
    bobotSpawn: 0.45,
  })),
  MOBIL: beku(Object.freeze({
    jenis: 'MOBIL',
    lebar: 24,
    panjang: 44,
    kecepatanMaks: 135,
    akselerasi: 85,
    deselerasi: 170,
    bobotSmp: 1.0,
    bobotSpawn: 0.40,
  })),
  TRUK: beku(Object.freeze({
    jenis: 'TRUK',
    lebar: 28,
    panjang: 68,
    kecepatanMaks: 100,
    akselerasi: 55,
    deselerasi: 135,
    bobotSmp: 2.5,
    bobotSpawn: 0.15,
  })),
  AMBULANS: beku(Object.freeze({
    jenis: 'AMBULANS',
    lebar: 26,
    panjang: 48,
    kecepatanMaks: 175,
    akselerasi: 120,
    deselerasi: 210,
    bobotSmp: 1.0,
    bobotSpawn: 0,
  })),
}));

export const KINEMATIKA = beku(Object.freeze({
  GAP_MIN: 14,
  SPAWN_GUARD_MIN: 24,
  MARGIN_SPAWN_LAYAR: 60,
  AMBANG_BERHENTI: 5,
  MAX_DELTA_TIME: 0.05,
  COOLDOWN_AMBULANS: 3.0,
}));

export const TIMER_LAMPU = beku(Object.freeze({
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
}));

export const PRESET_KEPADATAN = beku(Object.freeze({
  SEPI: beku(Object.freeze({ us: 0.15, tb: 0.15 })),
  NORMAL: beku(Object.freeze({ us: 0.35, tb: 0.35 })),
  PADAT_ASIMETRIS: beku(Object.freeze({ us: 0.65, tb: 0.15 })),
}));
