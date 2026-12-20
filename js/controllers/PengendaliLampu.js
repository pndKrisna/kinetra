/**
 * PengendaliLampu.js — Hierarki pengendali sinyal lalu lintas (L2) TrafficSense v2.0
 * Studi kasus: Simpang Empat Jl. Udayana – Plaza Undiksha – Gerbang Rektorat (Gde Manik)
 *
 * Hierarki PBO:
 *   PengendaliLampu (superclass abstrak/dasar — mesin siklus 4 fase, izin arah belok, preemption FIFO & Hold)
 *   ├── PengendaliStatis     (Fixed-Time 4 fase tetap: UTARA -> TIMUR -> SELATAN -> BARAT)
 *   └── PengendaliResponsif  (Adaptif berbasis agregasi SMP lajur asimetris 2-2-2-1, early cut-off & starvation guard)
 */

import {
  ARAH_BELOK,
  ATURAN_SUBLAJUR,
  KONFIG_JALUR,
  TIMER_LAMPU,
  URUTAN_ROTASI,
} from '../config/Konstanta.js';
import { GEOMETRI_LENGAN } from '../config/GeometriSimpang.js';
import { FASE_LINTASAN } from '../entities/Kendaraan.js';

export const STATUS_LAMPU = Object.freeze({
  HIJAU: 'HIJAU',
  KUNING: 'KUNING',
  MERAH: 'MERAH',
  ALL_RED: 'ALL_RED',
});

export const STRATEGI_RESPONSIF_VALID = Object.freeze({
  SIKLUS: 'SIKLUS',
  BOBOT: 'BOBOT',
});

/**
 * Daftar arah belok valid yang diagregasi per lengan berdasarkan ATURAN_SUBLAJUR.
 */
const ARAH_VALID_PER_LENGAN = Object.freeze(
  URUTAN_ROTASI.reduce((peta, namaLengan) => {
    const aturanLengan = ATURAN_SUBLAJUR[namaLengan] || {};
    const himpunanArah = new Set();
    Object.values(aturanLengan).forEach((daftarArah) => {
      daftarArah.forEach((arah) => himpunanArah.add(arah));
    });
    if (himpunanArah.size === 0) {
      himpunanArah.add(ARAH_BELOK.LURUS);
    }
    peta[namaLengan] = Object.freeze(Array.from(himpunanArah));
    return peta;
  }, {}),
);

const DAFTAR_ARAH_KOSONG = Object.freeze([]);

/**
 * Membulatkan angka desimal untuk kestabilan tampilan dan telemetri.
 *
 * @param {number} nilai
 * @param {number} [presisi=2]
 * @returns {number}
 */
function bulatkan(nilai, presisi = 2) {
  const faktor = 10 ** presisi;
  return Math.round(nilai * faktor) / faktor;
}

/**
 * Mengambil objek/data lengan tertentu dari berbagai format dataJalur
 * (Map<string, JalurSimulasi>, plain object, atau array).
 *
 * @param {Map|Object|Array|null|undefined} dataJalur
 * @param {string} namaLengan
 * @returns {Object|null}
 */
function ambilObjekJalur(dataJalur, namaLengan) {
  if (!dataJalur) return null;
  if (dataJalur instanceof Map) {
    return dataJalur.get(namaLengan) || null;
  }
  if (Array.isArray(dataJalur)) {
    return dataJalur.find((item) => item && (item.nama === namaLengan || item.jalur === namaLengan)) || null;
  }
  if (typeof dataJalur === 'object') {
    return dataJalur[namaLengan] || null;
  }
  return null;
}

/**
 * Mengambil daftar seluruh kendaraan pada sebuah objek jalur (termasuk seluruh sub-lajur masuknya).
 *
 * @param {Object|null} objekJalur
 * @returns {Array<Object>|null}
 */
function ambilDaftarKendaraanDariJalur(objekJalur) {
  if (!objekJalur || typeof objekJalur !== 'object') return null;

  if (typeof objekJalur.getDaftarKendaraan === 'function') {
    const hasil = objekJalur.getDaftarKendaraan();
    if (Array.isArray(hasil)) return hasil;
  }
  if (typeof objekJalur.getKendaraan === 'function') {
    const hasil = objekJalur.getKendaraan();
    if (Array.isArray(hasil)) return hasil;
  }
  if (Array.isArray(objekJalur.daftarKendaraan)) {
    return objekJalur.daftarKendaraan;
  }
  if (Array.isArray(objekJalur.kendaraan)) {
    return objekJalur.kendaraan;
  }
  if (Array.isArray(objekJalur.semuaKendaraan)) {
    return objekJalur.semuaKendaraan;
  }

  // Dukungan struktur per-subLajur (Map atau Object berisi array kendaraan)
  const subSumber = objekJalur.subLajur || objekJalur.antreanSubLajur || null;
  if (subSumber instanceof Map) {
    const gabungan = [];
    subSumber.forEach((daftar) => {
      if (Array.isArray(daftar)) gabungan.push(...daftar);
    });
    return gabungan;
  }
  if (subSumber && typeof subSumber === 'object') {
    const gabungan = [];
    Object.values(subSumber).forEach((daftar) => {
      if (Array.isArray(daftar)) gabungan.push(...daftar);
    });
    return gabungan;
  }

  return null;
}

/**
 * Mengecek apakah sebuah kendaraan berada di dalam zona sensor lengan asal.
 * Menggunakan proyeksi vektor masuk lengan (akurat pada lengan SELATAN miring
 * dan motor yang berhenti sejajar dengan offset lateral).
 *
 * @param {Object} kendaraan
 * @param {string} namaLengan
 * @returns {boolean}
 */
function apakahKendaraanDiZonaSensor(kendaraan, namaLengan) {
  if (!kendaraan) return false;

  if (
    kendaraan.faseLintasan &&
    kendaraan.faseLintasan !== FASE_LINTASAN.MENDEKAT
  ) {
    return false;
  }

  const geometri = GEOMETRI_LENGAN[namaLengan];
  const panjangSensor = geometri?.zonaSensor?.panjang ?? 220;
  const panjangKendaraan = Number.isFinite(kendaraan.panjang) ? kendaraan.panjang : 40;

  if (typeof kendaraan.jarakKeGarisHenti === 'function') {
    const jarakBumper = kendaraan.jarakKeGarisHenti();
    return jarakBumper <= panjangSensor && jarakBumper >= -panjangKendaraan * 0.5;
  }

  if (typeof kendaraan.diZonaSensor === 'boolean') {
    return kendaraan.diZonaSensor;
  }

  if (Number.isFinite(kendaraan.x) && Number.isFinite(kendaraan.y) && geometri) {
    const v = geometri.vektorMasuk;
    const gh = geometri.garisHenti.pusat;
    const jarakPusat = (gh.x - kendaraan.x) * v.x + (gh.y - kendaraan.y) * v.y;
    const jarakBumper = jarakPusat - panjangKendaraan / 2;
    return jarakBumper <= panjangSensor && jarakBumper >= -panjangKendaraan * 0.5;
  }

  return false;
}

/**
 * Mengecek apakah entitas merupakan kendaraan darurat (Ambulans) yang belum menyelesaikan
 * lintasan persimpangan/belokan Bezier.
 *
 * @param {Object} kendaraan
 * @returns {boolean}
 */
function apakahAmbulansAktifDiSimpang(kendaraan) {
  if (!kendaraan) return false;
  const darurat =
    kendaraan.isDarurat === true ||
    String(kendaraan.jenis || '').toUpperCase() === 'AMBULANS';

  if (!darurat) return false;

  // Begitu masuk fase MENINGGALKAN (tBezier >= 1), ambulans aman keluar dari kotak simpang
  if (kendaraan.faseLintasan === FASE_LINTASAN.MENINGGALKAN) {
    return false;
  }

  if (typeof kendaraan.sudahKeluarLayar === 'function' && kendaraan.sudahKeluarLayar()) {
    return false;
  }

  return true;
}

/**
 * Mengekstrak ringkasan kepadatan SMP (agregasi seluruh sub-lajur masuk 2-2-2-1)
 * dan deteksi ambulans aktif untuk satu lengan.
 *
 * @param {string} namaLengan
 * @param {Object|null} objekJalur
 * @returns {Object}
 */
function ringkasSatuLengan(namaLengan, objekJalur) {
  const daftarSubLajur = KONFIG_JALUR[namaLengan]?.daftarSubLajur || ['TUNGGAL'];
  const perSubLajur = {};
  daftarSubLajur.forEach((sub) => {
    perSubLajur[sub] = { jumlah: 0, smp: 0 };
  });

  let totalSmp = 0;
  let jumlahKendaraanSensor = 0;
  let jumlahAntreBerhenti = 0;
  const daftarAmbulansAktif = [];
  let adaAmbulansMenyeberang = false;
  let adaAmbulansMendekat = false;

  const daftarKendaraan = ambilDaftarKendaraanDariJalur(objekJalur);

  if (Array.isArray(daftarKendaraan)) {
    for (let i = 0; i < daftarKendaraan.length; i += 1) {
      const k = daftarKendaraan[i];
      if (!k) continue;

      if (apakahKendaraanDiZonaSensor(k, namaLengan)) {
        const smp = Number.isFinite(k.bobotSmp) ? k.bobotSmp : 1.0;
        const sub = k.subLajur && perSubLajur[k.subLajur] ? k.subLajur : daftarSubLajur[0];
        totalSmp += smp;
        jumlahKendaraanSensor += 1;
        perSubLajur[sub].jumlah += 1;
        perSubLajur[sub].smp = bulatkan(perSubLajur[sub].smp + smp, 2);

        if (k.sedangBerhenti === true) {
          jumlahAntreBerhenti += 1;
        }
      }

      if (apakahAmbulansAktifDiSimpang(k)) {
        daftarAmbulansAktif.push(k);
        if (k.faseLintasan === FASE_LINTASAN.MENYEBERANG_BEZIER) {
          adaAmbulansMenyeberang = true;
        } else {
          adaAmbulansMendekat = true;
        }
      }
    }
  } else if (objekJalur && typeof objekJalur === 'object') {
    // Fallback untuk objek snapshot ringkas tanpa array kendaraan
    if (typeof objekJalur.hitungTotalSmpSensor === 'function') {
      totalSmp = Number(objekJalur.hitungTotalSmpSensor()) || 0;
    } else if (typeof objekJalur.hitungSmpSensor === 'function') {
      totalSmp = Number(objekJalur.hitungSmpSensor()) || 0;
    } else if (typeof objekJalur.getTotalSmp === 'function') {
      totalSmp = Number(objekJalur.getTotalSmp()) || 0;
    } else if (Number.isFinite(objekJalur.totalSmp)) {
      totalSmp = objekJalur.totalSmp;
    } else if (Number.isFinite(objekJalur.smpSensor)) {
      totalSmp = objekJalur.smpSensor;
    } else if (Number.isFinite(objekJalur.smp)) {
      totalSmp = objekJalur.smp;
    }

    if (Number.isFinite(objekJalur.jumlahKendaraanSensor)) {
      jumlahKendaraanSensor = objekJalur.jumlahKendaraanSensor;
    } else if (Number.isFinite(objekJalur.jumlahAntrean)) {
      jumlahKendaraanSensor = objekJalur.jumlahAntrean;
    } else if (totalSmp > 0) {
      jumlahKendaraanSensor = Math.ceil(totalSmp);
    }

    if (Number.isFinite(objekJalur.jumlahAntreBerhenti)) {
      jumlahAntreBerhenti = objekJalur.jumlahAntreBerhenti;
    }

    const daftarDaruratFallback =
      typeof objekJalur.getAmbulansAktif === 'function'
        ? objekJalur.getAmbulansAktif()
        : Array.isArray(objekJalur.ambulans)
          ? objekJalur.ambulans
          : [];

    for (let i = 0; i < daftarDaruratFallback.length; i += 1) {
      const amb = daftarDaruratFallback[i];
      if (apakahAmbulansAktifDiSimpang(amb)) {
        daftarAmbulansAktif.push(amb);
        if (amb.faseLintasan === FASE_LINTASAN.MENYEBERANG_BEZIER) {
          adaAmbulansMenyeberang = true;
        } else {
          adaAmbulansMendekat = true;
        }
      }
    }
  }

  return {
    nama: namaLengan,
    objekJalur,
    totalSmp: bulatkan(totalSmp, 2),
    jumlahKendaraanSensor,
    jumlahAntreBerhenti,
    perSubLajur,
    daftarAmbulansAktif,
    adaAmbulansMenyeberang,
    adaAmbulansMendekat,
  };
}

/**
 * Mengekstrak ringkasan keempat lengan sekaligus dalam urutan rotasi standar.
 *
 * @param {Map|Object|Array|null|undefined} dataJalur
 * @returns {Record<string, Object>}
 */
function ekstrakSemuaJalur(dataJalur) {
  const hasil = {};
  for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
    const nama = URUTAN_ROTASI[i];
    hasil[nama] = ringkasSatuLengan(nama, ambilObjekJalur(dataJalur, nama));
  }
  return hasil;
}

/**
 * Superclass abstrak strategi pengendali lampu lalu lintas TrafficSense v2.0.
 * Mengelola mesin status 4 fase (HIJAU -> KUNING -> ALL_RED -> HIJAU berikutnya),
 * izin pergerakan belok per lengan, serta preemption ambulans FIFO dan status Hold.
 */
export class PengendaliLampu {
  #namaMode;
  #aktifkanPreemption;
  #jalurAwal;
  #durasiHijauAwal;

  #jalurAktif;
  #statusFase;
  #sisaWaktu;
  #durasiFaseSaatIni;
  #durasiHijauSaatIni;
  #waktuHijauBerjalan;
  #waktuSimulasi;

  #sedangHold;
  #modeDaruratAktif;
  #jalurTargetBerikutnya;
  #antreanDarurat;
  #ambulansDiprioritaskan;
  #ringkasanTerakhir;
  #alasanTransisiTerakhir;

  /**
   * @param {string} namaMode
   * @param {Object} [konfig={}]
   * @param {boolean} [konfig.aktifkanPreemption=true]
   * @param {'UTARA'|'TIMUR'|'SELATAN'|'BARAT'} [konfig.jalurAwal='UTARA']
   * @param {number} [konfig.durasiHijauAwal]
   */
  constructor(namaMode, konfig = {}) {
    if (new.target === PengendaliLampu) {
      throw new TypeError('Kelas abstrak PengendaliLampu tidak dapat diinstansiasi langsung.');
    }

    const jalurAwalValid = URUTAN_ROTASI.includes(konfig.jalurAwal)
      ? konfig.jalurAwal
      : URUTAN_ROTASI[0];

    const durasiAwal = Number.isFinite(konfig.durasiHijauAwal) && konfig.durasiHijauAwal > 0
      ? konfig.durasiHijauAwal
      : TIMER_LAMPU.STATIS_HIJAU;

    this.#namaMode = namaMode;
    this.#aktifkanPreemption = konfig.aktifkanPreemption !== false;
    this.#jalurAwal = jalurAwalValid;
    this.#durasiHijauAwal = durasiAwal;

    this.#jalurAktif = jalurAwalValid;
    this.#statusFase = STATUS_LAMPU.HIJAU;
    this.#sisaWaktu = durasiAwal;
    this.#durasiFaseSaatIni = durasiAwal;
    this.#durasiHijauSaatIni = durasiAwal;
    this.#waktuHijauBerjalan = 0;
    this.#waktuSimulasi = 0;

    this.#sedangHold = false;
    this.#modeDaruratAktif = false;
    this.#jalurTargetBerikutnya = null;
    this.#antreanDarurat = [];
    this.#ambulansDiprioritaskan = null;
    this.#ringkasanTerakhir = ekstrakSemuaJalur(null);
    this.#alasanTransisiTerakhir = 'INISIALISASI';
  }

  // ==================== GETTER PUBLIK ====================

  get namaMode() {
    return this.#namaMode;
  }

  get jalurAktif() {
    return this.#jalurAktif;
  }

  get statusFase() {
    return this.#statusFase;
  }

  get sisaWaktu() {
    return this.#sisaWaktu;
  }

  get durasiFaseSaatIni() {
    return this.#durasiFaseSaatIni;
  }

  get durasiHijauSaatIni() {
    return this.#durasiHijauSaatIni;
  }

  get waktuHijauBerjalan() {
    return this.#waktuHijauBerjalan;
  }

  get sedangHold() {
    return this.#sedangHold;
  }

  get modeDaruratAktif() {
    return this.#modeDaruratAktif;
  }

  get ambulansDiprioritaskan() {
    return this.#ambulansDiprioritaskan ? { ...this.#ambulansDiprioritaskan } : null;
  }

  get antreanDarurat() {
    return this.#antreanDarurat.map((entri) => ({ ...entri }));
  }

  get alasanTransisiTerakhir() {
    return this.#alasanTransisiTerakhir;
  }

  // ==================== QUERY STATUS LAMPU & IZIN GERAK ====================

  /**
   * Mengembalikan status lampu efektif ('HIJAU', 'KUNING', atau 'MERAH') bagi satu lengan.
   * Pada fase transisi ALL_RED, seluruh lengan menerima 'MERAH'.
   *
   * @param {'UTARA'|'TIMUR'|'SELATAN'|'BARAT'} jalur
   * @returns {'HIJAU'|'KUNING'|'MERAH'}
   */
  getStatusLampu(jalur) {
    if (this.#statusFase === STATUS_LAMPU.ALL_RED) {
      return STATUS_LAMPU.MERAH;
    }
    if (jalur !== this.#jalurAktif) {
      return STATUS_LAMPU.MERAH;
    }
    return this.#statusFase;
  }

  /**
   * Mengembalikan daftar arah belok yang secara eksplisit diizinkan melaju pada lengan tertentu.
   *
   * @param {'UTARA'|'TIMUR'|'SELATAN'|'BARAT'} jalur
   * @returns {readonly string[]}
   */
  getArahDiizinkan(jalur) {
    if (this.getStatusLampu(jalur) !== STATUS_LAMPU.HIJAU) {
      return DAFTAR_ARAH_KOSONG;
    }
    return ARAH_VALID_PER_LENGAN[jalur] || DAFTAR_ARAH_KOSONG;
  }

  /**
   * Mengembalikan peta status lampu dan izin arah gerak keempat lengan untuk renderer/kendaraan.
   *
   * @returns {Record<string, { status: string, aktif: boolean, arahDiizinkan: readonly string[], sedangHold: boolean }>}
   */
  getStatusArahSemuaJalur() {
    const peta = {};
    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const nama = URUTAN_ROTASI[i];
      const status = this.getStatusLampu(nama);
      peta[nama] = {
        status,
        aktif: nama === this.#jalurAktif && this.#statusFase !== STATUS_LAMPU.ALL_RED,
        arahDiizinkan: this.getArahDiizinkan(nama),
        sedangHold: nama === this.#jalurAktif && this.#sedangHold,
      };
    }
    return peta;
  }

  /**
   * Memeriksa secara eksplisit apakah kendaraan pada lengan dan arah belok tertentu
   * diizinkan melewati garis henti saat ini.
   *
   * @param {'UTARA'|'TIMUR'|'SELATAN'|'BARAT'} jalur
   * @param {'LURUS'|'BELOK_KIRI'|'BELOK_KANAN'} [arahBelok]
   * @param {'KIRI'|'KANAN'|'TUNGGAL'} [subLajur]
   * @returns {boolean}
   */
  apakahBolehJalan(jalur, arahBelok = null, subLajur = null) {
    if (this.getStatusLampu(jalur) !== STATUS_LAMPU.HIJAU) {
      return false;
    }

    if (!arahBelok) {
      return true;
    }

    if (subLajur && ATURAN_SUBLAJUR[jalur]?.[subLajur]) {
      return ATURAN_SUBLAJUR[jalur][subLajur].includes(arahBelok);
    }

    const daftarValid = ARAH_VALID_PER_LENGAN[jalur];
    return Array.isArray(daftarValid) ? daftarValid.includes(arahBelok) : false;
  }

  /**
   * Memperbarui status lampu keempat lengan melalui JalurSimulasi#setStatusLampu bila tersedia.
   * Lengan non-aktif maupun seluruh lengan saat ALL_RED selalu menerima MERAH.
   */
  terapkanStatusSemuaJalur(
    daftarJalur,
    jalurHijau = this.#jalurAktif,
    statusFase = this.#statusFase,
    sisaWaktu = this.#sisaWaktu,
    isHold = this.#sedangHold,
    durasiHijau = this.#durasiHijauSaatIni,
  ) {
    if (!daftarJalur) return;

    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const nama = URUTAN_ROTASI[i];
      const jalur = ambilObjekJalur(daftarJalur, nama);
      if (!jalur || typeof jalur.setStatusLampu !== 'function') continue;

      const aktif = nama === jalurHijau && statusFase !== STATUS_LAMPU.ALL_RED;
      const statusEfektif = aktif ? statusFase : STATUS_LAMPU.MERAH;
      const arahDiizinkan = statusEfektif === STATUS_LAMPU.HIJAU
        ? (ARAH_VALID_PER_LENGAN[nama] || DAFTAR_ARAH_KOSONG)
        : DAFTAR_ARAH_KOSONG;

      jalur.setStatusLampu(
        statusEfektif,
        aktif ? sisaWaktu : 0,
        aktif ? isHold : false,
        aktif ? durasiHijau : null,
        arahDiizinkan,
      );
    }
  }

  // ==================== MESIN STATUS UTAMA ====================

  /**
   * Memperbarui mesin status fase lampu, preemption ambulans FIFO, dan status Hold.
   *
   * @param {number} dt - Delta waktu dalam detik
   * @param {Map|Object|Array} [dataJalur] - Kumpulan data/instance JalurSimulasi 4 lengan
   * @param {number} [waktuSimulasi] - Waktu simulasi opsional (detik)
   */
  update(dt, dataJalur = null, waktuSimulasi = undefined) {
    const delta = Number.isFinite(dt) && dt > 0 ? dt : 0;
    this.#waktuSimulasi = Number.isFinite(waktuSimulasi)
      ? waktuSimulasi
      : this.#waktuSimulasi + delta;

    const ringkasan = ekstrakSemuaJalur(dataJalur);
    this.#ringkasanTerakhir = ringkasan;

    this._sebelumUpdateFase(delta, ringkasan);

    if (this.#aktifkanPreemption) {
      this.#sinkronkanAntreanDarurat(ringkasan);
      this.#evaluasiPreemptionDarurat();
    }

    if (delta > 0) {
      if (this.#statusFase === STATUS_LAMPU.HIJAU) {
        this.#prosesFaseHijau(delta, ringkasan);
      } else if (this.#statusFase === STATUS_LAMPU.KUNING) {
        this.#prosesFaseKuning(delta);
      } else {
        this.#prosesFaseAllRed(delta, ringkasan);
      }
    }

    if (dataJalur) {
      this.terapkanStatusSemuaJalur(
        dataJalur,
        this.#jalurAktif,
        this.#statusFase,
        this.#sisaWaktu,
        this.#sedangHold,
        this.#durasiHijauSaatIni,
      );
    }
  }

  /**
   * Alias kompatibilitas v1.0 untuk update(dt, daftarJalur, waktuSimulasi).
   */
  perbarui(dt, daftarJalur, waktuSimulasi) {
    this.update(dt, daftarJalur, waktuSimulasi);
  }

  #sinkronkanAntreanDarurat(ringkasan) {
    // 1. Kumpulkan seluruh ambulans aktif saat ini (MENDEKAT atau MENYEBERANG_BEZIER)
    const petaAktif = new Map();

    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const nama = URUTAN_ROTASI[i];
      const daftar = ringkasan[nama].daftarAmbulansAktif;
      for (let j = 0; j < daftar.length; j += 1) {
        const amb = daftar[j];
        const id = amb.id ?? `${nama}-AMB-${j}`;
        petaAktif.set(id, {
          id,
          jalur: amb.jalur || nama,
          subLajur: amb.subLajur || KONFIG_JALUR[nama].daftarSubLajur[0],
          arahBelok: amb.arahBelok || ARAH_BELOK.LURUS,
          faseLintasan: amb.faseLintasan || FASE_LINTASAN.MENDEKAT,
        });
      }
    }

    // 2. Pertahankan hanya entri FIFO yang masih aktif (hapus yang sudah MENINGGALKAN / keluar)
    const antreanBaru = [];
    const sudahTerdaftar = new Set();

    for (let i = 0; i < this.#antreanDarurat.length; i += 1) {
      const lama = this.#antreanDarurat[i];
      const terbaru = petaAktif.get(lama.id);
      if (terbaru) {
        antreanBaru.push({
          ...lama,
          faseLintasan: terbaru.faseLintasan,
          subLajur: terbaru.subLajur,
          arahBelok: terbaru.arahBelok,
        });
        sudahTerdaftar.add(lama.id);
      }
    }

    // 3. Tambahkan ambulans baru ke belakang antrean FIFO
    petaAktif.forEach((info, id) => {
      if (!sudahTerdaftar.has(id)) {
        antreanBaru.push({
          ...info,
          waktuDeteksi: bulatkan(this.#waktuSimulasi, 2),
        });
      }
    });

    this.#antreanDarurat = antreanBaru;
    this.#ambulansDiprioritaskan = antreanBaru.length > 0 ? antreanBaru[0] : null;
  }

  #evaluasiPreemptionDarurat() {
    const prioritas = this.#ambulansDiprioritaskan;

    // Tidak ada ambulans aktif lagi: bila sedang menahan HIJAU (Hold), segera beralih ke KUNING
    if (!prioritas) {
      this.#jalurTargetBerikutnya = null;
      this.#modeDaruratAktif = false;
      if (this.#sedangHold && this.#statusFase === STATUS_LAMPU.HIJAU) {
        this.#sedangHold = false;
        this.#masukFaseKuning(this._ambilDurasiKuning(), 'HOLD_SELESAI');
      }
      return;
    }

    // Ambulans prioritas berada di lengan lain -> lakukan preemption aman via DARURAT_KUNING & DARURAT_ALL_RED
    if (prioritas.jalur !== this.#jalurAktif) {
      this.#modeDaruratAktif = true;
      this.#jalurTargetBerikutnya = prioritas.jalur;

      if (this.#statusFase === STATUS_LAMPU.HIJAU) {
        this.#sedangHold = false;
        this.#masukFaseKuning(TIMER_LAMPU.DARURAT_KUNING, 'PREEMPTION_DARURAT');
      } else if (this.#statusFase === STATUS_LAMPU.KUNING) {
        if (this.#sisaWaktu > TIMER_LAMPU.DARURAT_KUNING) {
          this.#sisaWaktu = TIMER_LAMPU.DARURAT_KUNING;
          this.#durasiFaseSaatIni = TIMER_LAMPU.DARURAT_KUNING;
        }
      } else if (this.#statusFase === STATUS_LAMPU.ALL_RED) {
        if (this.#sisaWaktu > TIMER_LAMPU.DARURAT_ALL_RED) {
          this.#sisaWaktu = TIMER_LAMPU.DARURAT_ALL_RED;
          this.#durasiFaseSaatIni = TIMER_LAMPU.DARURAT_ALL_RED;
        }
      }
      return;
    }

    // Ambulans prioritas berada di jalur aktif saat ini
    this.#modeDaruratAktif = true;
    this.#jalurTargetBerikutnya = prioritas.jalur;

    if (this.#statusFase === STATUS_LAMPU.KUNING) {
      // Semua lengan lain masih MERAH -> kembalikan ke HIJAU (Hold) agar jalur depan ambulans tidak macet
      this.#statusFase = STATUS_LAMPU.HIJAU;
      this.#sisaWaktu = 0;
      this.#sedangHold = true;
      this.#alasanTransisiTerakhir = 'HOLD_DARURAT';
    } else if (this.#statusFase === STATUS_LAMPU.ALL_RED) {
      if (this.#sisaWaktu > TIMER_LAMPU.DARURAT_ALL_RED) {
        this.#sisaWaktu = TIMER_LAMPU.DARURAT_ALL_RED;
        this.#durasiFaseSaatIni = TIMER_LAMPU.DARURAT_ALL_RED;
      }
    }
  }

  #prosesFaseHijau(dt, ringkasan) {
    this.#waktuHijauBerjalan += dt;
    this.#sisaWaktu = Math.max(0, this.#sisaWaktu - dt);

    const adaAmbulansAktifDiJalurIni =
      this.#aktifkanPreemption &&
      ringkasan[this.#jalurAktif]?.daftarAmbulansAktif.length > 0;

    if (adaAmbulansAktifDiJalurIni) {
      // Tahan lampu HIJAU (Hold) bila sisa waktu habis saat ambulans belum menyelesaikan lintasan Bezier
      if (this.#sisaWaktu <= 0) {
        this.#sisaWaktu = 0;
        this.#sedangHold = true;
        this.#alasanTransisiTerakhir = 'HOLD_AMBULANS';
      }
      return;
    }

    // Jika sebelumnya dalam status Hold dan ambulans baru saja selesai melintas, langsung beralih ke KUNING
    if (this.#sedangHold) {
      this.#sedangHold = false;
      const pakaiKuningDarurat = this.#ambulansDiprioritaskan !== null;
      this.#masukFaseKuning(
        pakaiKuningDarurat ? TIMER_LAMPU.DARURAT_KUNING : this._ambilDurasiKuning(),
        'HOLD_SELESAI',
      );
      return;
    }

    if (this.#sisaWaktu <= 0) {
      this.#masukFaseKuning(this._ambilDurasiKuning(), 'TIMER_HABIS');
      return;
    }

    if (this._cekEarlyCutOff(ringkasan, this.#jalurAktif, this.#waktuHijauBerjalan)) {
      this.#masukFaseKuning(this._ambilDurasiKuning(), 'EARLY_CUTOFF');
    }
  }

  #prosesFaseKuning(dt) {
    this.#sisaWaktu = Math.max(0, this.#sisaWaktu - dt);

    if (this.#sisaWaktu <= 0) {
      const durasiAllRed = this.#modeDaruratAktif
        ? TIMER_LAMPU.DARURAT_ALL_RED
        : this._ambilDurasiAllRed();
      this.#statusFase = STATUS_LAMPU.ALL_RED;
      this.#sisaWaktu = durasiAllRed;
      this.#durasiFaseSaatIni = durasiAllRed;
      this.#sedangHold = false;
    }
  }

  #prosesFaseAllRed(dt, ringkasan) {
    this.#sisaWaktu = Math.max(0, this.#sisaWaktu - dt);

    if (this.#sisaWaktu <= 0) {
      let jalurBerikutnya;
      let alasan = 'ROTASI_NORMAL';

      if (this.#aktifkanPreemption && this.#ambulansDiprioritaskan) {
        jalurBerikutnya = this.#ambulansDiprioritaskan.jalur;
        alasan = 'PREEMPTION_DARURAT';
      } else if (this.#jalurTargetBerikutnya && URUTAN_ROTASI.includes(this.#jalurTargetBerikutnya)) {
        jalurBerikutnya = this.#jalurTargetBerikutnya;
        alasan = this.#modeDaruratAktif ? 'PREEMPTION_DARURAT' : 'ROTASI_NORMAL';
      } else {
        const pilihan = this._pilihJalurBerikutnya(ringkasan, this.#jalurAktif);
        if (typeof pilihan === 'string') {
          jalurBerikutnya = pilihan;
        } else {
          jalurBerikutnya = pilihan.jalur;
          alasan = pilihan.alasan || alasan;
        }
      }

      const durasiHijau = this.hitungDurasiHijau(ringkasan[jalurBerikutnya]);

      this.#jalurAktif = jalurBerikutnya;
      this.#statusFase = STATUS_LAMPU.HIJAU;
      this.#sisaWaktu = durasiHijau;
      this.#durasiFaseSaatIni = durasiHijau;
      this.#durasiHijauSaatIni = durasiHijau;
      this.#waktuHijauBerjalan = 0;
      this.#sedangHold = false;
      this.#jalurTargetBerikutnya = null;
      this.#modeDaruratAktif =
        this.#aktifkanPreemption &&
        this.#ambulansDiprioritaskan !== null &&
        this.#ambulansDiprioritaskan.jalur === jalurBerikutnya;
      this.#alasanTransisiTerakhir = alasan;

      this._saatJalurAktifBerubah(jalurBerikutnya, ringkasan);
    }
  }

  #masukFaseKuning(durasiKuning, alasan) {
    this.#statusFase = STATUS_LAMPU.KUNING;
    this.#sisaWaktu = durasiKuning;
    this.#durasiFaseSaatIni = durasiKuning;
    this.#alasanTransisiTerakhir = alasan;
  }

  // ==================== HOOK POLIMORFIK (UNTUK SUBCLASS) ====================

  /**
   * Menghitung durasi fase hijau (detik) untuk sebuah lengan.
   * Wajib di-override oleh subclass.
   *
   * @param {Object|number} jalur
   * @returns {number}
   */
  // eslint-disable-next-line no-unused-vars
  hitungDurasiHijau(jalur) {
    throw new Error('Method hitungDurasiHijau harus di-override oleh subclass.');
  }

  /**
   * Memilih lengan tujuan untuk fase hijau berikutnya setelah ALL_RED.
   * Wajib di-override oleh subclass.
   *
   * @protected
   * @param {Record<string, Object>} ringkasan
   * @param {string} jalurSaatIni
   * @returns {string|{ jalur: string, alasan: string }}
   */
  // eslint-disable-next-line no-unused-vars
  _pilihJalurBerikutnya(ringkasan, jalurSaatIni) {
    throw new Error('Method _pilihJalurBerikutnya harus di-override oleh subclass.');
  }

  /**
   * @protected
   * @returns {number}
   */
  _ambilDurasiKuning() {
    return TIMER_LAMPU.STATIS_KUNING;
  }

  /**
   * @protected
   * @returns {number}
   */
  _ambilDurasiAllRed() {
    return TIMER_LAMPU.STATIS_ALL_RED;
  }

  /**
   * Hook yang dipanggil setiap langkah waktu sebelum evaluasi transisi fase.
   *
   * @protected
   * @param {number} dt
   * @param {Record<string, Object>} ringkasan
   */
  // eslint-disable-next-line no-unused-vars
  _sebelumUpdateFase(dt, ringkasan) {}

  /**
   * Hook untuk mengevaluasi pemotongan awal fase hijau (early cut-off).
   *
   * @protected
   * @param {Record<string, Object>} ringkasan
   * @param {string} jalurAktif
   * @param {number} waktuHijauBerjalan
   * @returns {boolean}
   */
  // eslint-disable-next-line no-unused-vars
  _cekEarlyCutOff(ringkasan, jalurAktif, waktuHijauBerjalan) {
    return false;
  }

  /**
   * Hook yang dipanggil tepat setelah jalur aktif berpindah ke fase HIJAU baru.
   *
   * @protected
   * @param {string} jalurBaru
   * @param {Record<string, Object>} ringkasan
   */
  // eslint-disable-next-line no-unused-vars
  _saatJalurAktifBerubah(jalurBaru, ringkasan) {}

  /**
   * Mengembalikan sisa waktu fase yang sedang berjalan (detik).
   * @protected
   * @returns {number}
   */
  _getSisaWaktuFase() {
    return this.#sisaWaktu;
  }

  /**
   * Mengatur ulang sisa waktu fase hijau beserta durasi fase saat ini
   * saat durasi hijau diubah di tengah fase (mode Statis).
   * Nilai diklampar ke >= 0 agar tidak negatif dan tidak merusak transisi fase.
   * @protected
   * @param {number} detik
   */
  _aturDurasiHijauFase(detik) {
    const nilai = Math.max(0, Number.isFinite(detik) ? detik : 0);
    this.#sisaWaktu = nilai;
    this.#durasiFaseSaatIni = nilai;
    this.#durasiHijauSaatIni = nilai;
  }

  /**
   * Mengatur durasi hijau awal yang digunakan saat reset.
   * @protected
   * @param {number} detik
   */
  _aturDurasiHijauAwal(detik) {
    this.#durasiHijauAwal = Math.max(0, Number.isFinite(detik) ? detik : 0);
  }

  // ==================== DIAGNOSTIK & RESET ====================

  /**
   * Mengembalikan snapshot lengkap kondisi pengendali lampu untuk HUD, panel debug, dan log.
   *
   * @returns {Object}
   */
  infoDebug() {
    const kepadatanPerLengan = {};
    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const nama = URUTAN_ROTASI[i];
      const r = this.#ringkasanTerakhir[nama];
      kepadatanPerLengan[nama] = {
        totalSmp: r?.totalSmp ?? 0,
        jumlahKendaraanSensor: r?.jumlahKendaraanSensor ?? 0,
        perSubLajur: r?.perSubLajur ? { ...r.perSubLajur } : {},
      };
    }

    return {
      mode: this.#namaMode,
      jalurAktif: this.#jalurAktif,
      statusFase: this.#statusFase,
      sisaWaktu: bulatkan(this.#sisaWaktu, 2),
      durasiFaseSaatIni: bulatkan(this.#durasiFaseSaatIni, 2),
      durasiHijauSaatIni: bulatkan(this.#durasiHijauSaatIni, 2),
      waktuHijauBerjalan: bulatkan(this.#waktuHijauBerjalan, 2),
      sedangHold: this.#sedangHold,
      modeDaruratAktif: this.#modeDaruratAktif,
      ambulansDiprioritaskan: this.ambulansDiprioritaskan,
      antreanDarurat: this.antreanDarurat,
      arahDiizinkan: [...this.getArahDiizinkan(this.#jalurAktif)],
      statusSemuaJalur: this.getStatusArahSemuaJalur(),
      kepadatanPerLengan,
      alasanTransisiTerakhir: this.#alasanTransisiTerakhir,
    };
  }

  /**
   * Alias kompatibilitas v1.0 untuk infoDebug().
   *
   * @returns {Object}
   */
  getInfoStatus() {
    return this.infoDebug();
  }

  /**
   * Mengembalikan state pengendali lampu ke kondisi awal yang bersih.
   *
   * @param {Map|Object|Array|null} [dataJalur=null]
   */
  reset(dataJalur = null) {
    this.#jalurAktif = this.#jalurAwal;
    this.#statusFase = STATUS_LAMPU.HIJAU;
    this.#sisaWaktu = this.#durasiHijauAwal;
    this.#durasiFaseSaatIni = this.#durasiHijauAwal;
    this.#durasiHijauSaatIni = this.#durasiHijauAwal;
    this.#waktuHijauBerjalan = 0;
    this.#waktuSimulasi = 0;

    this.#sedangHold = false;
    this.#modeDaruratAktif = false;
    this.#jalurTargetBerikutnya = null;
    this.#antreanDarurat = [];
    this.#ambulansDiprioritaskan = null;
    this.#ringkasanTerakhir = ekstrakSemuaJalur(dataJalur);
    this.#alasanTransisiTerakhir = 'RESET';

    if (dataJalur) {
      this.terapkanStatusSemuaJalur(
        dataJalur,
        this.#jalurAktif,
        this.#statusFase,
        this.#sisaWaktu,
        this.#sedangHold,
        this.#durasiHijauSaatIni,
      );
    }
  }
}

/**
 * PengendaliStatis — Strategi Fixed-Time 4 fase dengan rotasi tetap
 * UTARA -> TIMUR -> SELATAN -> BARAT dan durasi hijau konstan (TIMER_LAMPU.STATIS_HIJAU).
 */
export class PengendaliStatis extends PengendaliLampu {
  #durasiHijau;
  #durasiKuningTetap;
  #durasiAllRedTetap;

  /**
   * @param {Object} [konfig={}]
   * @param {number} [konfig.durasiHijau=TIMER_LAMPU.STATIS_HIJAU]
   * @param {number} [konfig.durasiKuning=TIMER_LAMPU.STATIS_KUNING]
   * @param {number} [konfig.durasiAllRed=TIMER_LAMPU.STATIS_ALL_RED]
   * @param {boolean} [konfig.aktifkanPreemption=true]
   */
  constructor(konfig = {}) {
    const durasiHijau = PengendaliStatis.#clampDurasiHijau(
      Number.isFinite(konfig.durasiHijau) && konfig.durasiHijau > 0
        ? konfig.durasiHijau
        : TIMER_LAMPU.STATIS_HIJAU,
    );

    super('STATIS', {
      ...konfig,
      durasiHijauAwal: durasiHijau,
      aktifkanPreemption: false,
    });

    this.#durasiHijau = durasiHijau;
    this.#durasiKuningTetap = Number.isFinite(konfig.durasiKuning) && konfig.durasiKuning > 0
      ? konfig.durasiKuning
      : TIMER_LAMPU.STATIS_KUNING;
    this.#durasiAllRedTetap = Number.isFinite(konfig.durasiAllRed) && konfig.durasiAllRed > 0
      ? konfig.durasiAllRed
      : TIMER_LAMPU.STATIS_ALL_RED;
  }

  /**
   * Membatasi durasi hijau Statis ke rentang aman [6, 30] detik.
   *
   * @param {number} detik
   * @returns {number}
   */
  static #clampDurasiHijau(detik) {
    const nilai = Number.isFinite(detik) ? detik : TIMER_LAMPU.STATIS_HIJAU;
    return Math.max(6, Math.min(30, nilai));
  }

  /**
   * Mengatur durasi hijau Statis (detik), diklampar ke [6, 30].
   * Jika dipanggil saat fase HIJAU berjalan, sisa timer fase disesuaikan aman
   * tanpa angka negatif atau gangguan transisi fase.
   * Memperbarui `durasiHijau` dan `sisaWaktu` secara langsung untuk sinkronisasi real-time.
   *
   * @param {number} detik
   */
  aturDurasiHijau(detik) {
    const nilai = PengendaliStatis.#clampDurasiHijau(detik);
    this.#durasiHijau = nilai;
    if (this.statusFase === STATUS_LAMPU.HIJAU) {
      this._aturDurasiHijauFase(nilai);
    }
  }

  /**
   * @returns {number}
   */
  get durasiHijau() {
    return this.#durasiHijau;
  }

  /**
   * @override
   */
  // eslint-disable-next-line no-unused-vars
  hitungDurasiHijau(jalur) {
    return this.#durasiHijau;
  }

  /**
   * @override
   */
  _ambilDurasiKuning() {
    return this.#durasiKuningTetap;
  }

  /**
   * @override
   */
  _ambilDurasiAllRed() {
    return this.#durasiAllRedTetap;
  }
  // eslint-disable-next-line no-unused-vars
  _pilihJalurBerikutnya(ringkasan, jalurSaatIni) {
    const indeksSekarang = URUTAN_ROTASI.indexOf(jalurSaatIni);
    const indeksBerikutnya = (indeksSekarang + 1) % URUTAN_ROTASI.length;
    return {
      jalur: URUTAN_ROTASI[indeksBerikutnya],
      alasan: 'ROTASI_STATIS',
    };
  }

  /**
   * @override
   */
  infoDebug() {
    return {
      ...super.infoDebug(),
      strategi: 'FIXED_TIME',
      durasiHijau: this.#durasiHijau,
    };
  }

  /**
   * @override
   */
  reset(dataJalur = null) {
    this._aturDurasiHijauAwal(this.#durasiHijau);
    super.reset(dataJalur);
  }
}

/**
 * PengendaliResponsif — Strategi adaptif berbasis agregasi kepadatan SMP
 * pada tata lajur asimetris 2-2-2-1 (KIRI+KANAN untuk UTARA/TIMUR/BARAT, TUNGGAL untuk SELATAN),
 * dilengkapi durasi hijau adaptif, early cut-off, starvation guard, dan preemption ambulans FIFO.
 */
export class PengendaliResponsif extends PengendaliLampu {
  #waktuTungguLengan;
  #smpPerLengan;
  #jalurStarvationTerpicu;
  #earlyCutOffTerpicu;
  #starvationGuardTerpicu;
  #strategi;
  #indeksSiklus;

  /**
   * @param {Object} [konfig={}]
   * @param {boolean} [konfig.aktifkanPreemption=true]
   * @param {'SIKLUS'|'BOBOT'} [konfig.strategi='BOBOT']
   */
  constructor(konfig = {}) {
    super('RESPONSIF', {
      ...konfig,
      durasiHijauAwal: Number.isFinite(konfig.durasiHijauAwal) && konfig.durasiHijauAwal > 0
        ? konfig.durasiHijauAwal
        : TIMER_LAMPU.RESPONSIF_HIJAU_MIN,
    });

    this.#waktuTungguLengan = PengendaliResponsif.#buatPetaNol();
    this.#smpPerLengan = PengendaliResponsif.#buatPetaNol();
    this.#jalurStarvationTerpicu = null;
    this.#earlyCutOffTerpicu = 0;
    this.#starvationGuardTerpicu = 0;
    const strategiAwal = String(konfig?.strategi || STRATEGI_RESPONSIF_VALID.BOBOT)
      .trim()
      .toUpperCase();
    this.#strategi = STRATEGI_RESPONSIF_VALID[strategiAwal] || STRATEGI_RESPONSIF_VALID.BOBOT;
    this.#indeksSiklus = 0;
  }

  get strategi() {
    return this.#strategi;
  }

  set strategi(nilai) {
    this.aturStrategi(nilai);
  }

  /**
   * Mengganti sub-mode strategi responsif ('SIKLUS' atau 'BOBOT') tanpa mereset
   * timer fase hijau yang sedang berjalan. Saat berpindah ke 'SIKLUS',
   * pointer siklus disinkronkan dari lengan yang sedang aktif.
   *
   * @param {'SIKLUS'|'BOBOT'} strategi
   * @returns {boolean}
   */
  aturStrategi(strategi) {
    const valid = String(strategi || '').trim().toUpperCase();
    if (!STRATEGI_RESPONSIF_VALID[valid]) {
      return false;
    }
    if (
      valid === STRATEGI_RESPONSIF_VALID.SIKLUS &&
      this.#strategi !== STRATEGI_RESPONSIF_VALID.SIKLUS
    ) {
      const idxAktif = URUTAN_ROTASI.indexOf(this.jalurAktif);
      this.#indeksSiklus = idxAktif >= 0 ? idxAktif : 0;
    }
    this.#strategi = valid;
    return true;
  }

  static #buatPetaNol() {
    return URUTAN_ROTASI.reduce((peta, nama) => {
      peta[nama] = 0;
      return peta;
    }, {});
  }

  get waktuTungguLengan() {
    const salinan = {};
    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const nama = URUTAN_ROTASI[i];
      salinan[nama] = bulatkan(this.#waktuTungguLengan[nama], 2);
    }
    return salinan;
  }

  get smpPerLengan() {
    return { ...this.#smpPerLengan };
  }

  /**
   * Menghitung durasi hijau adaptif berdasarkan total SMP teragregasi seluruh sub-lajur lengan,
   * dibatasi pada [RESPONSIF_HIJAU_MIN, RESPONSIF_HIJAU_MAKS].
   *
   * @override
   * @param {Object|number} jalurData
   * @returns {number}
   */
  hitungDurasiHijau(jalurData) {
    let totalSmp = 0;

    if (typeof jalurData === 'number' && Number.isFinite(jalurData)) {
      totalSmp = jalurData;
    } else if (jalurData && typeof jalurData === 'object') {
      if (Number.isFinite(jalurData.totalSmp)) {
        totalSmp = jalurData.totalSmp;
      } else if (typeof jalurData.nama === 'string' && URUTAN_ROTASI.includes(jalurData.nama)) {
        totalSmp = ringkasSatuLengan(jalurData.nama, jalurData).totalSmp;
      } else if (typeof jalurData.hitungTotalSmpSensor === 'function') {
        totalSmp = Number(jalurData.hitungTotalSmpSensor()) || 0;
      } else if (typeof jalurData.getTotalSmp === 'function') {
        totalSmp = Number(jalurData.getTotalSmp()) || 0;
      } else if (Number.isFinite(jalurData.smpSensor)) {
        totalSmp = jalurData.smpSensor;
      }
    }

    const durasiMentah =
      TIMER_LAMPU.RESPONSIF_HIJAU_DASAR + Math.max(0, totalSmp) * TIMER_LAMPU.RESPONSIF_PER_SMP;

    const terkunci = Math.max(
      TIMER_LAMPU.RESPONSIF_HIJAU_MIN,
      Math.min(TIMER_LAMPU.RESPONSIF_HIJAU_MAKS, durasiMentah),
    );

    return bulatkan(terkunci, 2);
  }

  /**
   * @override
   */
  _ambilDurasiKuning() {
    return TIMER_LAMPU.RESPONSIF_KUNING;
  }

  /**
   * @override
   */
  _ambilDurasiAllRed() {
    return TIMER_LAMPU.RESPONSIF_ALL_RED;
  }

  /**
   * Memperbarui metrik agregasi SMP per lengan dan akumulasi waktu tunggu (untuk starvation guard).
   *
   * @override
   */
  _sebelumUpdateFase(dt, ringkasan) {
    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const nama = URUTAN_ROTASI[i];
      const info = ringkasan[nama];
      const smp = info?.totalSmp ?? 0;
      const jumlah = info?.jumlahKendaraanSensor ?? 0;

      this.#smpPerLengan[nama] = smp;

      const sedangHijau =
        nama === this.jalurAktif && this.statusFase === STATUS_LAMPU.HIJAU;

      if (sedangHijau) {
        this.#waktuTungguLengan[nama] = 0;
      } else if (smp > 0 || jumlah > 0) {
        this.#waktuTungguLengan[nama] += dt;
      } else {
        this.#waktuTungguLengan[nama] = 0;
      }
    }
  }

  /**
   * Memotong fase hijau lebih awal bila zona sensor lengan aktif sudah kosong
   * setelah waktu minimum RESPONSIF_EARLY_CUTOFF_MIN dan ada lengan lain menunggu.
   *
   * @override
   */
  _cekEarlyCutOff(ringkasan, jalurAktif, waktuHijauBerjalan) {
    if (waktuHijauBerjalan < TIMER_LAMPU.RESPONSIF_EARLY_CUTOFF_MIN) {
      return false;
    }

    const infoAktif = ringkasan[jalurAktif];
    const lenganAktifKosong =
      (infoAktif?.jumlahKendaraanSensor ?? 0) === 0 && (infoAktif?.totalSmp ?? 0) <= 0;

    if (!lenganAktifKosong) {
      return false;
    }

    // Potong hanya bila ada minimal satu lengan lain yang memiliki kendaraan di zona sensor
    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const nama = URUTAN_ROTASI[i];
      if (nama === jalurAktif) continue;
      const infoLain = ringkasan[nama];
      if ((infoLain?.totalSmp ?? 0) > 0 || (infoLain?.jumlahKendaraanSensor ?? 0) > 0) {
        this.#earlyCutOffTerpicu += 1;
        return true;
      }
    }

    return false;
  }

  /**
   * Memilih lengan berikutnya dengan urutan prioritas:
   * 1. Starvation Guard (>= RESPONSIF_STARVATION_MAKS) agar lengan minor (mis. SELATAN) tidak terabaikan.
   * 2. Agregasi SMP tertinggi di zona sensor (gabungan seluruh sub-lajur masuk 2-2-2-1).
   * 3. Rotasi normal searah URUTAN_ROTASI bila seluruh lengan lain kosong.
   *
   * @override
   */
  _pilihJalurBerikutnya(ringkasan, jalurSaatIni) {
    const indeksSekarang = URUTAN_ROTASI.indexOf(jalurSaatIni);
    const kandidat = [];
    for (let langkah = 1; langkah < URUTAN_ROTASI.length; langkah += 1) {
      kandidat.push(URUTAN_ROTASI[(indeksSekarang + langkah) % URUTAN_ROTASI.length]);
    }

    // 1. Cek Starvation Guard
    let kandidatStarving = null;
    let tungguMaks = -1;

    for (let i = 0; i < kandidat.length; i += 1) {
      const nama = kandidat[i];
      const info = ringkasan[nama];
      const adaAntrean = (info?.totalSmp ?? 0) > 0 || (info?.jumlahKendaraanSensor ?? 0) > 0;
      const waktuTunggu = this.#waktuTungguLengan[nama] ?? 0;

      if (adaAntrean && waktuTunggu >= TIMER_LAMPU.RESPONSIF_STARVATION_MAKS) {
        if (waktuTunggu > tungguMaks) {
          tungguMaks = waktuTunggu;
          kandidatStarving = nama;
        }
      }
    }

    if (kandidatStarving) {
      this.#jalurStarvationTerpicu = kandidatStarving;
      this.#starvationGuardTerpicu += 1;
      return {
        jalur: kandidatStarving,
        alasan: 'STARVATION_GUARD',
      };
    }

    // 2. Strategi SIKLUS: giliran berurutan per siklus 1 lengan dengan durasi tetap adaptif
    if (this.#strategi === STRATEGI_RESPONSIF_VALID.SIKLUS) {
      this.#jalurStarvationTerpicu = null;
      const totalLengan = URUTAN_ROTASI.length;
      const adaAntreanLain = URUTAN_ROTASI.some((nama, idx) => {
        if (idx === this.#indeksSiklus) return false;
        const info = ringkasan[nama];
        return (info?.totalSmp ?? 0) > 0 || (info?.jumlahKendaraanSensor ?? 0) > 0;
      });

      if (adaAntreanLain) {
        for (let langkah = 1; langkah <= totalLengan; langkah += 1) {
          const kandidatIdx = (this.#indeksSiklus + langkah) % totalLengan;
          const kandidatNama = URUTAN_ROTASI[kandidatIdx];
          const info = ringkasan[kandidatNama];
          if ((info?.totalSmp ?? 0) > 0 || (info?.jumlahKendaraanSensor ?? 0) > 0) {
            this.#indeksSiklus = kandidatIdx;
            return {
              jalur: kandidatNama,
              alasan: 'SIKLUS_ADAPTIF',
            };
          }
        }
      }

      // Keempat lengan kosong (atau hanya lengan siklus saat ini yang tersisa):
      // lanjutkan rotasi berurutan dengan durasi hijau minimum agar tidak loop tanpa akhir.
      this.#indeksSiklus = (this.#indeksSiklus + 1) % totalLengan;
      return {
        jalur: URUTAN_ROTASI[this.#indeksSiklus],
        alasan: 'ROTASI_NORMAL',
      };
    }

    // 3. Strategi BOBOT: pilih lengan dengan agregasi SMP tertinggi (tie-break: waktu tunggu terlama, lalu urutan rotasi)
    let kandidatTerpadat = null;
    let smpMaks = 0;
    let tungguTerpadat = -1;

    for (let i = 0; i < kandidat.length; i += 1) {
      const nama = kandidat[i];
      const smp = ringkasan[nama]?.totalSmp ?? 0;
      const waktuTunggu = this.#waktuTungguLengan[nama] ?? 0;

      if (smp > 0) {
        const lebihPadat = smp > smpMaks + 1e-6;
        const seriLebihLama = Math.abs(smp - smpMaks) <= 1e-6 && waktuTunggu > tungguTerpadat;

        if (lebihPadat || seriLebihLama) {
          smpMaks = smp;
          tungguTerpadat = waktuTunggu;
          kandidatTerpadat = nama;
        }
      }
    }

    if (kandidatTerpadat) {
      this.#jalurStarvationTerpicu = null;
      return {
        jalur: kandidatTerpadat,
        alasan: 'SMP_TERTINGGI',
      };
    }

    // 3. Fallback rotasi normal bila seluruh lengan lain kosong
    this.#jalurStarvationTerpicu = null;
    return {
      jalur: kandidat[0],
      alasan: 'ROTASI_NORMAL',
    };
  }

  /**
   * @override
   */
  // eslint-disable-next-line no-unused-vars
  _saatJalurAktifBerubah(jalurBaru, ringkasan) {
    const indeksBaru = URUTAN_ROTASI.indexOf(jalurBaru);
    if (indeksBaru >= 0) this.#indeksSiklus = indeksBaru;
    this.#waktuTungguLengan[jalurBaru] = 0;
    if (this.#jalurStarvationTerpicu === jalurBaru) {
      this.#jalurStarvationTerpicu = null;
    }
  }

  /**
   * @override
   */
  infoDebug() {
    return {
      ...super.infoDebug(),
      strategi: this.#strategi,
      indeksSiklus: this.#indeksSiklus,
      smpPerLengan: this.smpPerLengan,
      waktuTungguLengan: this.waktuTungguLengan,
      batasStarvation: TIMER_LAMPU.RESPONSIF_STARVATION_MAKS,
      jalurStarvationTerpicu: this.#jalurStarvationTerpicu,
      jumlahEarlyCutOff: this.#earlyCutOffTerpicu,
      starvationGuardCount: this.#starvationGuardTerpicu,
    };
  }

  /**
   * @override
   */
  reset(dataJalur = null) {
    this.#waktuTungguLengan = PengendaliResponsif.#buatPetaNol();
    this.#smpPerLengan = PengendaliResponsif.#buatPetaNol();
    this.#jalurStarvationTerpicu = null;
    this.#earlyCutOffTerpicu = 0;
    this.#starvationGuardTerpicu = 0;
    this.#indeksSiklus = 0;
    super.reset(dataJalur);
  }
}

export default PengendaliLampu;