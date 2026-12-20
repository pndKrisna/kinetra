/**
 * JalurSimulasi.js — Manajer siklus hidup kendaraan, sub-lajur asimetris 2-2-2-1,
 * antrean, konteks motor sejajar, dan sensor kepadatan SMP per lengan (L3) TrafficSense v2.0
 * Studi kasus: Simpang Empat Jl. Udayana – Plaza Undiksha – Gerbang Rektorat (Gde Manik)
 */

import {
  ARAH_BELOK,
  ATURAN_SUBLAJUR,
  BATAS_KUSTOM_LANJUTAN,
  JARAK_AMAN_ANTAR_KENDARAAN,
  KAPASITAS_JALUR_TERLIHAT,
  KINEMATIKA,
  KONFIG_JALUR,
  SKENARIO_KAMPUS,
  SPEK_KENDARAAN,
} from '../config/Konstanta.js';
import { GEOMETRI_LENGAN } from '../config/GeometriSimpang.js';
import {
  FASE_LINTASAN,
  Motor,
  buatKendaraan,
} from '../entities/Kendaraan.js';

const KUNCI_JENIS_REGULER = Object.freeze(['MOTOR', 'MOBIL', 'TRUK']);
const KUNCI_ARAH_BELOK = Object.freeze([
  ARAH_BELOK.LURUS,
  ARAH_BELOK.BELOK_KIRI,
  ARAH_BELOK.BELOK_KANAN,
]);

const DISTRIBUSI_KENDARAAN_DEFAULT = Object.freeze({
  MOTOR: SPEK_KENDARAAN.MOTOR.bobotSpawn,
  MOBIL: SPEK_KENDARAAN.MOBIL.bobotSpawn,
  TRUK: SPEK_KENDARAAN.TRUK.bobotSpawn,
});

const DISTRIBUSI_ARAH_DEFAULT = Object.freeze({
  LURUS: 0.6,
  BELOK_KIRI: 0.2,
  BELOK_KANAN: 0.2,
});

/**
 * Membulatkan angka desimal untuk konsistensi metrik dan telemetri.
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
 * Menormalisasi peta bobot (mendukung skala rasio 0..1 maupun persentase 0..100)
 * agar total probabilitas tepat 1.0.
 *
 * @param {Object|null|undefined} sumber
 * @param {readonly string[]} daftarKunci
 * @param {Object} fallback
 * @returns {Record<string, number>}
 */
function normalisasiDistribusi(sumber, daftarKunci, fallback) {
  const mentah = {};
  let total = 0;

  for (let i = 0; i < daftarKunci.length; i += 1) {
    const kunci = daftarKunci[i];
    const nilai = Number(sumber?.[kunci]);
    const valid = Number.isFinite(nilai) && nilai > 0 ? nilai : 0;
    mentah[kunci] = valid;
    total += valid;
  }

  if (total <= 0) {
    const salinanFallback = {};
    let totalFallback = 0;
    for (let i = 0; i < daftarKunci.length; i += 1) {
      const kunci = daftarKunci[i];
      const nilai = Number(fallback?.[kunci]) || 0;
      salinanFallback[kunci] = nilai > 0 ? nilai : 0;
      totalFallback += salinanFallback[kunci];
    }
    const pembagi = totalFallback > 0 ? totalFallback : daftarKunci.length;
    for (let i = 0; i < daftarKunci.length; i += 1) {
      const kunci = daftarKunci[i];
      salinanFallback[kunci] = totalFallback > 0
        ? salinanFallback[kunci] / pembagi
        : 1 / daftarKunci.length;
    }
    return salinanFallback;
  }

  const hasil = {};
  for (let i = 0; i < daftarKunci.length; i += 1) {
    const kunci = daftarKunci[i];
    hasil[kunci] = mentah[kunci] / total;
  }
  return hasil;
}

/**
 * Memilih satu kunci secara acak berbobot berdasarkan peta probabilitas ternormalisasi.
 *
 * @param {Record<string, number>} distribusi
 * @param {readonly string[]} daftarKunci
 * @returns {string}
 */
function pilihAcakBerbobot(distribusi, daftarKunci) {
  const acak = Math.random();
  let kumulatif = 0;

  for (let i = 0; i < daftarKunci.length; i += 1) {
    const kunci = daftarKunci[i];
    kumulatif += distribusi[kunci] || 0;
    if (acak <= kumulatif) {
      return kunci;
    }
  }

  return daftarKunci[daftarKunci.length - 1];
}

/**
 * Mengecek apakah kendaraan merupakan kendaraan darurat (Ambulans) yang masih aktif
 * sebelum menyelesaikan lintasan persimpangan/belokan Bezier.
 *
 * @param {Object} kendaraan
 * @returns {boolean}
 */
function apakahAmbulansMasihAktif(kendaraan) {
  if (!kendaraan) return false;
  const darurat =
    kendaraan.isDarurat === true ||
    String(kendaraan.jenis || '').toUpperCase() === 'AMBULANS';

  if (!darurat) return false;
  if (kendaraan.faseLintasan === FASE_LINTASAN.MENINGGALKAN) return false;
  if (typeof kendaraan.sudahKeluarLayar === 'function' && kendaraan.sudahKeluarLayar()) {
    return false;
  }

  return true;
}

/**
 * JalurSimulasi — Pengelola satu lengan persimpangan TrafficSense v2.0.
 * Mengatur spawning adaptif per skenario/slider, routing sub-lajur asimetris 2-2-2-1,
 * spawn guard, deteksi kendaraan depan & motor sejajar, sensor SMP, dan metrik keluar.
 */
export class JalurSimulasi {
  static #counterId = 0;

  #jalur;
  #konfig;
  #geometri;
  #daftarSubLajur;
  #aturanSubLajur;

  #daftarKendaraan;
  #subLajurMap;
  #kendaraanKeluarTerakhir;

  #spawnRate;
  #spawnAktif;
  #distribusiKendaraan;
  #distribusiArah;
  #waktuSejakSpawn;
  #targetIntervalSpawn;

  #statusLampu;
  #sisaWaktuLampu;
  #isHold;
  #durasiHijauTerakhir;
  #arahDiizinkan;

  #totalSpawn;
  #totalKeluar;
  #totalThroughput;

  /**
   * @param {'UTARA'|'TIMUR'|'SELATAN'|'BARAT'} jalur
   * @param {Object} [konfigAwal={}]
   */
  constructor(jalur, konfigAwal = {}) {
    const namaValid = String(jalur || '').toUpperCase();
    const konfig = KONFIG_JALUR[namaValid];
    const geometri = GEOMETRI_LENGAN[namaValid];

    if (!konfig || !geometri) {
      throw new Error(`Nama jalur tidak valid: "${jalur}".`);
    }

    this.#jalur = namaValid;
    this.#konfig = konfig;
    this.#geometri = geometri;
    this.#daftarSubLajur = Object.freeze([...konfig.daftarSubLajur]);
    this.#aturanSubLajur = ATURAN_SUBLAJUR[namaValid] || {};

    this.#daftarKendaraan = [];
    this.#subLajurMap = new Map();
    this.#daftarSubLajur.forEach((sub) => {
      this.#subLajurMap.set(sub, []);
    });
    this.#kendaraanKeluarTerakhir = [];

    const defaultSkenario =
      SKENARIO_KAMPUS.HARI_KULIAH_NORMAL?.arusPerJalur?.[namaValid] || {};

    this.#spawnRate = Number.isFinite(defaultSkenario.spawnRate)
      ? defaultSkenario.spawnRate
      : BATAS_KUSTOM_LANJUTAN.spawnRate.default;
    this.#spawnAktif = true;
    this.#distribusiKendaraan = normalisasiDistribusi(
      defaultSkenario.distribusiKendaraan,
      KUNCI_JENIS_REGULER,
      DISTRIBUSI_KENDARAAN_DEFAULT,
    );
    this.#distribusiArah = normalisasiDistribusi(
      defaultSkenario.distribusiArah,
      KUNCI_ARAH_BELOK,
      DISTRIBUSI_ARAH_DEFAULT,
    );
    this.#waktuSejakSpawn = 0;
    this.#targetIntervalSpawn = this.#hitungIntervalSpawnBerikutnya();

    this.#statusLampu = 'MERAH';
    this.#sisaWaktuLampu = 0;
    this.#isHold = false;
    this.#durasiHijauTerakhir = 0;
    this.#arahDiizinkan = Object.freeze([]);

    this.#totalSpawn = 0;
    this.#totalKeluar = 0;
    this.#totalThroughput = 0;

    if (konfigAwal && typeof konfigAwal === 'object') {
      this.aturParameter(konfigAwal);
    }
  }

  // ==================== GETTER PUBLIK ====================

  get jalur() {
    return this.#jalur;
  }

  get nama() {
    return this.#jalur;
  }

  get namaJalur() {
    return this.#jalur;
  }

  get konfig() {
    return this.#konfig;
  }

  get geometri() {
    return this.#geometri;
  }

  get daftarSubLajur() {
    return this.#daftarSubLajur;
  }

  get daftarKendaraan() {
    return this.#daftarKendaraan;
  }

  get subLajur() {
    const salinan = {};
    this.#subLajurMap.forEach((daftar, namaSub) => {
      salinan[namaSub] = [...daftar];
    });
    return salinan;
  }

  get statusLampu() {
    return this.#statusLampu;
  }

  get sisaWaktuLampu() {
    return this.#sisaWaktuLampu;
  }

  get isHold() {
    return this.#isHold;
  }

  get sedangHold() {
    return this.#isHold;
  }

  get durasiHijauTerakhir() {
    return this.#durasiHijauTerakhir;
  }

  get arahDiizinkan() {
    return this.#arahDiizinkan;
  }

  get spawnRate() {
    return this.#spawnRate;
  }

  get spawnAktif() {
    return this.#spawnAktif;
  }

  get distribusiKendaraan() {
    return { ...this.#distribusiKendaraan };
  }

  get distribusiArah() {
    return { ...this.#distribusiArah };
  }

  get parameter() {
    return {
      spawnRate: this.#spawnRate,
      spawnAktif: this.#spawnAktif,
      distribusiKendaraan: { ...this.#distribusiKendaraan },
      distribusiArah: { ...this.#distribusiArah },
    };
  }

  get kendaraanKeluarTerakhir() {
    return [...this.#kendaraanKeluarTerakhir];
  }

  get totalSpawn() {
    return this.#totalSpawn;
  }

  get totalKeluar() {
    return this.#totalKeluar;
  }

  get totalThroughput() {
    return this.#totalThroughput;
  }

  // ==================== KONFIGURASI SINYAL & PARAMETER ARUS ====================

  /**
   * Memperbarui status sinyal lampu lalu lintas lengan ini (dipanggil oleh PengendaliLampu
   * atau SimulasiEngine).
   *
   * @param {'HIJAU'|'KUNING'|'MERAH'} statusBaru
   * @param {number} [sisaWaktu=0]
   * @param {boolean} [isHold=false]
   * @param {number|null} [durasiHijauBaru=null]
   * @param {readonly string[]|null} [arahDiizinkan=null]
   */
  setStatusLampu(
    statusBaru,
    sisaWaktu = 0,
    isHold = false,
    durasiHijauBaru = null,
    arahDiizinkan = null,
  ) {
    if (typeof statusBaru === 'string' && statusBaru.length > 0) {
      this.#statusLampu = statusBaru;
    }
    this.#sisaWaktuLampu = Number.isFinite(sisaWaktu) ? Math.max(0, sisaWaktu) : 0;
    this.#isHold = Boolean(isHold);

    if (Number.isFinite(durasiHijauBaru) && durasiHijauBaru > 0) {
      this.#durasiHijauTerakhir = durasiHijauBaru;
    }

    if (Array.isArray(arahDiizinkan)) {
      this.#arahDiizinkan = Object.freeze([...arahDiizinkan]);
    } else if (this.#statusLampu !== 'HIJAU') {
      this.#arahDiizinkan = Object.freeze([]);
    }
  }

  /**
   * Memperbarui durasi hijau terakhir secara eksplisit.
   *
   * @param {number} durasi
   */
  setDurasiHijauTerakhir(durasi) {
    if (Number.isFinite(durasi) && durasi >= 0) {
      this.#durasiHijauTerakhir = durasi;
    }
  }

  /**
   * Mengatur parameter arus lalu lintas lengan ini secara independen dan real-time
   * (baik dari preset SKENARIO_KAMPUS maupun slider Mode Lanjutan).
   *
   * @param {Object} [param={}]
   * @param {number} [param.spawnRate] - Laju kedatangan kendaraan per detik
   * @param {Object} [param.distribusiKendaraan] - Bobot/rasio { MOTOR, MOBIL, TRUK }
   * @param {Object} [param.distribusiArah] - Bobot/rasio { LURUS, BELOK_KIRI, BELOK_KANAN }
   * @param {boolean} [param.spawnAktif] - Mengaktifkan/menonaktifkan spawn otomatis
   */
  aturParameter(param = {}) {
    if (!param || typeof param !== 'object') {
      return;
    }

    const rateInput = param.spawnRate ?? param.lajuSpawn;
    if (rateInput !== undefined) {
      const nilaiRate = Number(rateInput);
      if (Number.isFinite(nilaiRate)) {
        const rateBaru = Math.max(0, Math.min(2.5, nilaiRate));
        const berubah = Math.abs(rateBaru - this.#spawnRate) > 1e-6;
        this.#spawnRate = rateBaru;
        if (berubah) {
          this.#targetIntervalSpawn = this.#hitungIntervalSpawnBerikutnya();
          if (this.#waktuSejakSpawn > this.#targetIntervalSpawn) {
            this.#waktuSejakSpawn = this.#targetIntervalSpawn;
          }
        }
      }
    }

    const sumberKendaraan = param.distribusiKendaraan ?? param.bobotKendaraan;
    if (sumberKendaraan && typeof sumberKendaraan === 'object') {
      this.#distribusiKendaraan = normalisasiDistribusi(
        sumberKendaraan,
        KUNCI_JENIS_REGULER,
        this.#distribusiKendaraan,
      );
    }

    const sumberArah =
      param.distribusiArah ?? param.rasioArahBelok ?? param.distribusiArahBelok;
    if (sumberArah && typeof sumberArah === 'object') {
      this.#distribusiArah = normalisasiDistribusi(
        sumberArah,
        KUNCI_ARAH_BELOK,
        this.#distribusiArah,
      );
    }

    if (typeof param.spawnAktif === 'boolean') {
      this.#spawnAktif = param.spawnAktif;
    }
  }

  /**
   * Menerapkan konfigurasi arus langsung dari objek skenario (SKENARIO_KAMPUS).
   *
   * @param {Object} skenario
   */
  terapkanSkenario(skenario) {
    if (!skenario || typeof skenario !== 'object') return;
    const konfigurasiLengan = skenario.arusPerJalur
      ? skenario.arusPerJalur[this.#jalur]
      : skenario[this.#jalur] || skenario;

    if (konfigurasiLengan) {
      this.aturParameter(konfigurasiLengan);
    }
  }

  // ==================== ROUTING SUB-LAJUR 2-2-2-1 & SPAWN GUARD ====================

  #buatIdKendaraan(jenis) {
    JalurSimulasi.#counterId += 1;
    return `${this.#jalur}-${jenis}-${JalurSimulasi.#counterId}`;
  }

  #hitungIntervalSpawnBerikutnya() {
    if (this.#spawnRate <= 0) {
      return Infinity;
    }
    const intervalDasar = 1 / this.#spawnRate;
    // Variasi halus (±18%) agar kedatangan terasa alami namun tetap dekat dengan spawnRate
    const faktorAcak = 0.82 + Math.random() * 0.36;
    return Math.max(0.25, intervalDasar * faktorAcak);
  }

  /**
   * Mengembalikan daftar sub-lajur sah pada lengan ini untuk arah belok tertentu
   * sesuai ATURAN_SUBLAJUR (KIRI/KANAN pada lengan 2-lajur, wajib TUNGGAL pada SELATAN).
   *
   * @param {'LURUS'|'BELOK_KIRI'|'BELOK_KANAN'} arahBelok
   * @returns {string[]}
   */
  getSubLajurValidUntukArah(arahBelok) {
    const valid = [];
    for (let i = 0; i < this.#daftarSubLajur.length; i += 1) {
      const sub = this.#daftarSubLajur[i];
      const aturan = this.#aturanSubLajur[sub] || [];
      if (aturan.includes(arahBelok)) {
        valid.push(sub);
      }
    }
    return valid.length > 0 ? valid : [this.#daftarSubLajur[0]];
  }

  /**
   * Menghitung jarak bersih (piksel) dari bumper depan kendaraan baru di titik spawn
   * menuju bumper belakang kendaraan paling belakang pada sub-lajur tertentu.
   * Mengembalikan Infinity jika sub-lajur kosong (tidak ada penghalang).
   *
   * @param {string} subLajur
   * @param {number} panjangKendaraanBaru
   * @returns {number}
   */
  #hitungJarakBersihSpawn(subLajur, panjangKendaraanBaru) {
    const daftarSub = this.#subLajurMap.get(subLajur) || [];
    let jarakBersihMin = Infinity;

    for (let i = 0; i < daftarSub.length; i += 1) {
      const k = daftarSub[i];
      if (!k || k.faseLintasan === FASE_LINTASAN.MENINGGALKAN) continue;

      const posBelakang = k.posisiLongitudinal() - k.panjang / 2;
      const jarakBersih = posBelakang - panjangKendaraanBaru / 2;
      if (jarakBersih < jarakBersihMin) {
        jarakBersihMin = jarakBersih;
      }
    }

    return jarakBersihMin;
  }

  /**
   * Menghitung beban antrean (jumlah kendaraan mendekat + bobot SMP) pada satu sub-lajur
   * untuk penyeimbangan pemilihan lajur ketika arah belok adalah LURUS.
   *
   * @param {string} subLajur
   * @returns {{ jumlah: number, smp: number }}
   */
  #pilihRelMotor(subLajur) {
    const daftarSub = this.#subLajurMap.get(subLajur) || [];
    let bebanKiri = 0;
    let bebanKanan = 0;

    for (let i = 0; i < daftarSub.length; i += 1) {
      const k = daftarSub[i];
      if (!k || !(k instanceof Motor) || k.faseLintasan !== FASE_LINTASAN.MENDEKAT) continue;
      if (k.relMotor === -1) {
        bebanKiri += 1;
      } else if (k.relMotor === 1) {
        bebanKanan += 1;
      }
    }

    return bebanKanan < bebanKiri ? 1 : -1;
  }

  #hitungBebanSubLajur(subLajur) {
    const daftarSub = this.#subLajurMap.get(subLajur) || [];
    let jumlah = 0;
    let smp = 0;

    for (let i = 0; i < daftarSub.length; i += 1) {
      const k = daftarSub[i];
      if (!k || k.faseLintasan !== FASE_LINTASAN.MENDEKAT) continue;
      jumlah += 1;
      smp += k.bobotSmp;
    }

    return { jumlah, smp };
  }

  /**
   * Memilih sub-lajur sah terbaik yang memenuhi SPAWN_GUARD_MIN.
   *
   * @param {'LURUS'|'BELOK_KIRI'|'BELOK_KANAN'} arahBelok
   * @param {number} panjangKendaraanBaru
   * @param {string|null} [subLajurPrioritas=null]
   * @returns {string|null}
   */
  pilihSubLajurTersedia(arahBelok = ARAH_BELOK.LURUS, panjangKendaraanBaru = 44, subLajurPrioritas = null) {
    const kandidatValid = this.getSubLajurValidUntukArah(arahBelok);

    if (subLajurPrioritas && kandidatValid.includes(subLajurPrioritas)) {
      const jarak = this.#hitungJarakBersihSpawn(subLajurPrioritas, panjangKendaraanBaru);
      if (jarak >= KINEMATIKA.SPAWN_GUARD_MIN) {
        return subLajurPrioritas;
      }
      return null;
    }

    const kandidatAman = [];
    for (let i = 0; i < kandidatValid.length; i += 1) {
      const sub = kandidatValid[i];
      const jarakBersih = this.#hitungJarakBersihSpawn(sub, panjangKendaraanBaru);
      if (jarakBersih >= KINEMATIKA.SPAWN_GUARD_MIN) {
        kandidatAman.push({
          sub,
          jarakBersih,
          beban: this.#hitungBebanSubLajur(sub),
        });
      }
    }

    if (kandidatAman.length === 0) {
      // Regular spawn ditunda bila semua sub-lajur valid padat dekat titik spawn.
      // Ambulans punya fallback sendiri di spawnAmbulans(), helper ini tetap ketat.
      return null;
    }

    if (kandidatAman.length === 1) {
      return kandidatAman[0].sub;
    }

    // Pada lengan 2-lajur dengan arah LURUS, pilih sub-lajur dengan beban SMP lebih ringan
    kandidatAman.sort((a, b) => {
      const selisihSmp = a.beban.smp - b.beban.smp;
      if (Math.abs(selisihSmp) > 0.25) return selisihSmp;
      const selisihJumlah = a.beban.jumlah - b.beban.jumlah;
      if (selisihJumlah !== 0) return selisihJumlah;
      return Math.random() - 0.5;
    });

    return kandidatAman[0].sub;
  }

  /**
   * Mencoba men-spawn satu kendaraan reguler sesuai distribusi jenis, distribusi arah,
   * aturan sub-lajur 2-2-2-1, dan SPAWN_GUARD_MIN.
   *
   * @returns {import('../entities/Kendaraan.js').Kendaraan|null}
   */
  #cobaSpawnReguler() {
    const jenis = pilihAcakBerbobot(this.#distribusiKendaraan, KUNCI_JENIS_REGULER);
    const spek = SPEK_KENDARAAN[jenis] || SPEK_KENDARAAN.MOBIL;
    const arahBelok = pilihAcakBerbobot(this.#distribusiArah, KUNCI_ARAH_BELOK);

    const panjangGuard = spek.panjang + KINEMATIKA.JARAK_AMAN_ANTAR_KENDARAAN;
    const subLajur = this.pilihSubLajurTersedia(arahBelok, panjangGuard);
    if (!subLajur) {
      return null;
    }

    // Guard akhir: helper bisa memilih sub-lajur sebelum state berubah. Tolak spawn
    // bila ada kendaraan MENDEKAT terlalu dekat dengan bumper depan kendaraan baru.
    const daftarSubTarget = this.#subLajurMap.get(subLajur) || [];
    for (let i = 0; i < daftarSubTarget.length; i += 1) {
      const k = daftarSubTarget[i];
      if (!k || k.faseLintasan !== FASE_LINTASAN.MENDEKAT) continue;
      const jarakBersih =
        k.posisiLongitudinal() - k.panjang / 2 - panjangGuard / 2;
      if (jarakBersih < KINEMATIKA.SPAWN_GUARD_MIN) {
        return null;
      }
    }

    // Hard cap kapasitas jalan terlihat: hindari penumpukan kendaraan di luar kanvas.
    const totalAktif = this.#daftarKendaraan.length;
    if (totalAktif >= KAPASITAS_JALUR_TERLIHAT) {
      return null;
    }

    const titikSpawn = this.#geometri.subLajurMasuk[subLajur].spawn;
    const relMotor = jenis === 'MOTOR' ? this.#pilihRelMotor(subLajur) : 0;
    const kendaraan = buatKendaraan({
      id: this.#buatIdKendaraan(jenis),
      jenis,
      jalur: this.#jalur,
      subLajur,
      arahBelok,
      x: titikSpawn.x,
      y: titikSpawn.y,
      relMotor,
    });

    this.tambahKendaraan(kendaraan);
    return kendaraan;
  }

  /**
   * Memanggil kendaraan darurat (Ambulans) secara manual dari UI atau SimulasiEngine.
   * Mendukung pemanggilan `spawnAmbulans()`, `spawnAmbulans('UTARA')`,
   * maupun `spawnAmbulans({ jalur, arahBelok, subLajur })`.
   *
   * @param {string|Object|null} [targetAtauOpsi=null]
   * @returns {import('../entities/Kendaraan.js').Ambulans|null}
   */
  spawnAmbulans(targetAtauOpsi = null) {
    let opsi = {};

    if (typeof targetAtauOpsi === 'string' && targetAtauOpsi.trim().length > 0) {
      const targetJalur = targetAtauOpsi.trim().toUpperCase();
      if (targetJalur !== this.#jalur) {
        return null;
      }
    } else if (targetAtauOpsi && typeof targetAtauOpsi === 'object') {
      opsi = targetAtauOpsi;
      if (opsi.jalur && String(opsi.jalur).toUpperCase() !== this.#jalur) {
        return null;
      }
    }

    const spekAmbulans = SPEK_KENDARAAN.AMBULANS;
    const arahDiminta =
      opsi.arahBelok && KUNCI_ARAH_BELOK.includes(opsi.arahBelok)
        ? opsi.arahBelok
        : null;
    const subDiminta =
      opsi.subLajur && this.#daftarSubLajur.includes(opsi.subLajur)
        ? opsi.subLajur
        : null;

    let arahTerpilih =
      arahDiminta || pilihAcakBerbobot(this.#distribusiArah, KUNCI_ARAH_BELOK);
    let subTerpilih = this.pilihSubLajurTersedia(
      arahTerpilih,
      spekAmbulans.panjang,
      subDiminta,
    );

    // Jika arah acak terblokir di titik spawn, coba arah/sub-lajur lain yang aman di lengan ini
    if (!subTerpilih && !arahDiminta && !subDiminta) {
      const urutanCobaArah = [ARAH_BELOK.LURUS, ARAH_BELOK.BELOK_KIRI, ARAH_BELOK.BELOK_KANAN];
      for (let i = 0; i < urutanCobaArah.length; i += 1) {
        const arahKandidat = urutanCobaArah[i];
        const subKandidat = this.pilihSubLajurTersedia(arahKandidat, spekAmbulans.panjang);
        if (subKandidat) {
          arahTerpilih = arahKandidat;
          subTerpilih = subKandidat;
          break;
        }
      }
    }

    let posisiSpawn = null;

    if (subTerpilih) {
      posisiSpawn = { ...this.#geometri.subLajurMasuk[subTerpilih].spawn };
    } else {
      // Semua sub-lajur sedang padat dekat batas layar: tempatkan mundur di belakang antrean
      // dengan jarak bersih SPAWN_GUARD_MIN agar tombol darurat selalu responsif tanpa tumpang tindih
      const kandidatValid = subDiminta
        ? [subDiminta]
        : this.getSubLajurValidUntukArah(arahTerpilih);

      let subTerlonggar = kandidatValid[0];
      let jarakTerbesar = -Infinity;

      for (let i = 0; i < kandidatValid.length; i += 1) {
        const sub = kandidatValid[i];
        const jarak = this.#hitungJarakBersihSpawn(sub, spekAmbulans.panjang);
        if (jarak > jarakTerbesar) {
          jarakTerbesar = jarak;
          subTerlonggar = sub;
        }
      }

      subTerpilih = subTerlonggar;
      if (!this.#aturanSubLajur[subTerpilih]?.includes(arahTerpilih)) {
        arahTerpilih = this.#aturanSubLajur[subTerpilih]?.[0] || ARAH_BELOK.LURUS;
      }

      const spawnDasar = this.#geometri.subLajurMasuk[subTerpilih].spawn;
      const v = this.#geometri.vektorMasuk;
      const mundur = Math.max(0, KINEMATIKA.SPAWN_GUARD_MIN - jarakTerbesar + 4);

      posisiSpawn = {
        x: spawnDasar.x - v.x * mundur,
        y: spawnDasar.y - v.y * mundur,
      };
    }

    const ambulans = buatKendaraan({
      id: this.#buatIdKendaraan('AMBULANS'),
      jenis: 'AMBULANS',
      jalur: this.#jalur,
      subLajur: subTerpilih,
      arahBelok: arahTerpilih,
      x: posisiSpawn.x,
      y: posisiSpawn.y,
    });

    this.tambahKendaraan(ambulans);
    return ambulans;
  }

  /**
   * Menambahkan instance Kendaraan yang sudah dibangun ke dalam daftar & sub-lajur lengan ini.
   *
   * @param {import('../entities/Kendaraan.js').Kendaraan} kendaraan
   * @returns {boolean}
   */
  tambahKendaraan(kendaraan) {
    if (!kendaraan) return false;
    const sub = this.#subLajurMap.has(kendaraan.subLajur)
      ? kendaraan.subLajur
      : this.#daftarSubLajur[0];

    this.#daftarKendaraan.push(kendaraan);
    this.#subLajurMap.get(sub).push(kendaraan);
    this.#totalSpawn += 1;
    return true;
  }

  // ==================== DETEKSI KENDARAAN DEPAN & MOTOR SEJAJAR ====================

  /**
   * Mengurutkan daftar internal tiap sub-lajur dari kendaraan paling depan ke paling belakang.
   */
  #urutkanSubLajur() {
    this.#subLajurMap.forEach((daftarSub) => {
      daftarSub.sort((a, b) => b.posisiLongitudinal() - a.posisiLongitudinal());
    });
  }

  /**
   * Menganalisis konteks motor sejajar (KINEMATIKA.MOTOR_SEJAJAR) untuk sebuah Motor
   * pada sub-lajur tertentu sebelum `kendaraan.update(dt, konteks)` dipanggil.
   *
   * @param {Motor} motor
   * @param {number} indeksDiSub
   * @param {Array<Object>} daftarSubTerurut
   * @returns {{
   *   aktif: boolean,
   *   adaPendamping: boolean,
   *   motorPendamping: Motor|null,
   *   bisaBerpasangan: boolean,
   *   kandidatPasangan: Motor|null,
   *   slotDisarankan: number,
   * }}
   */
  #analisisMotorSejajar(motor, indeksDiSub, daftarSubTerurut) {
    const aturan = KINEMATIKA.MOTOR_SEJAJAR;
    if (!aturan.aktif || !(motor instanceof Motor) || motor.faseLintasan !== FASE_LINTASAN.MENDEKAT) {
      return {
        aktif: Boolean(aturan.aktif),
        adaPendamping: false,
        motorPendamping: null,
        bisaBerpasangan: false,
        kandidatPasangan: null,
        slotDisarankan: 0,
      };
    }

    const posMotor = motor.posisiLongitudinal();
    const batasSejajar = motor.panjang + aturan.toleransiLongitudinal;
    let motorPendamping = null;

    // 1. Cek apakah sudah ada motor pendamping yang sejajar pada sisi berlawanan
    for (let i = 0; i < daftarSubTerurut.length; i += 1) {
      const lain = daftarSubTerurut[i];
      if (!(lain instanceof Motor) || lain === motor) continue;
      if (lain.faseLintasan !== FASE_LINTASAN.MENDEKAT) continue;

      const selisihS = Math.abs(lain.posisiLongitudinal() - posMotor);
      const cocokPasangan =
        (motor.pasanganId !== null && lain.id === motor.pasanganId) ||
        (lain.pasanganId !== null && lain.pasanganId === motor.id);
      const slotBerlawanan =
        motor.slotSejajar !== 0 &&
        lain.slotSejajar !== 0 &&
        lain.slotSejajar === -motor.slotSejajar;

      if (selisihS <= batasSejajar + 12 && (cocokPasangan || slotBerlawanan)) {
        motorPendamping = lain;
        break;
      }
    }

    // 2. Cek apakah kendaraan tepat di depan adalah Motor lambat yang masih kosong pasangannya
    let kandidatPasangan = null;
    const depanLangsung = indeksDiSub > 0 ? daftarSubTerurut[indeksDiSub - 1] : null;

    if (
      !motorPendamping &&
      depanLangsung instanceof Motor &&
      depanLangsung.faseLintasan === FASE_LINTASAN.MENDEKAT &&
      depanLangsung.kecepatan <= aturan.ambangKecepatan
    ) {
      const selisihDepan = depanLangsung.posisiLongitudinal() - posMotor;
      if (selisihDepan > 0 && selisihDepan <= motor.panjang + KINEMATIKA.GAP_MIN + 75) {
        const slotLawanDepan = depanLangsung.slotSejajar !== 0 ? -depanLangsung.slotSejajar : -1;
        let depanSudahPunyaPasangan = false;

        for (let i = 0; i < daftarSubTerurut.length; i += 1) {
          const lain = daftarSubTerurut[i];
          if (!(lain instanceof Motor) || lain === motor || lain === depanLangsung) continue;
          if (lain.faseLintasan !== FASE_LINTASAN.MENDEKAT) continue;

          const jarakKeDepan = Math.abs(
            lain.posisiLongitudinal() - depanLangsung.posisiLongitudinal(),
          );
          if (
            jarakKeDepan <= batasSejajar &&
            (lain.slotSejajar === slotLawanDepan || lain.pasanganId === depanLangsung.id)
          ) {
            depanSudahPunyaPasangan = true;
            break;
          }
        }

        if (!depanSudahPunyaPasangan) {
          kandidatPasangan = depanLangsung;
        }
      }
    }

    let slotDisarankan = motor.slotSejajar;
    if (kandidatPasangan) {
      slotDisarankan = kandidatPasangan.slotSejajar !== 0 ? -kandidatPasangan.slotSejajar : -1;
    } else if (motorPendamping && motorPendamping.slotSejajar !== 0) {
      slotDisarankan = -motorPendamping.slotSejajar;
    }

    return {
      aktif: true,
      adaPendamping: motorPendamping !== null,
      motorPendamping,
      bisaBerpasangan: kandidatPasangan !== null,
      kandidatPasangan,
      slotDisarankan,
    };
  }

  /**
   * Mengidentifikasi kendaraan penghalang tepat di depan pada fase MENDEKAT
   * (mempertimbangkan pasangan motor sejajar agar tidak saling memblokir,
   * namun tetap menjaga jarak terhadap mobil/truk/ambulans maupun antrean di depannya).
   *
   * @param {Object} kendaraan
   * @param {number} indeksDiSub
   * @param {Array<Object>} daftarSubTerurut
   * @param {Object} infoMotorSejajar
   * @returns {Object|null}
   */
  #cariKendaraanDepanMendekat(kendaraan, indeksDiSub, daftarSubTerurut, infoMotorSejajar) {
    if (indeksDiSub <= 0) return null;

    const motorDiabaikan =
      infoMotorSejajar.motorPendamping || infoMotorSejajar.kandidatPasangan || null;

    for (let j = indeksDiSub - 1; j >= 0; j -= 1) {
      const kandidat = daftarSubTerurut[j];
      if (!kandidat || kandidat === kendaraan) continue;
      if (kandidat.faseLintasan === FASE_LINTASAN.MENINGGALKAN) continue;

      if (
        motorDiabaikan &&
        kandidat === motorDiabaikan &&
        kendaraan instanceof Motor &&
        kandidat instanceof Motor
      ) {
        continue;
      }

      return kandidat;
    }

    return null;
  }

  /**
   * Mengidentifikasi kendaraan terdekat tepat di depan pada lintasan Bezier atau lajur keluar.
   *
   * @param {Object} kendaraan
   * @param {Array<Object>} semuaKendaraan
   * @returns {Object|null}
   */
  #cariKendaraanDepanLintasan(kendaraan, semuaKendaraan) {
    if (!Array.isArray(semuaKendaraan) || semuaKendaraan.length <= 1) {
      return null;
    }

    const cosH = Math.cos(kendaraan.heading);
    const sinH = Math.sin(kendaraan.heading);
    let terdekat = null;
    let jarakMin = Infinity;

    for (let i = 0; i < semuaKendaraan.length; i += 1) {
      const lain = semuaKendaraan[i];
      if (!lain || lain === kendaraan) continue;
      if (lain.faseLintasan === FASE_LINTASAN.MENDEKAT) continue;
      if (
        lain.lenganTujuan !== kendaraan.lenganTujuan ||
        lain.subLajurTujuan !== kendaraan.subLajurTujuan
      ) {
        continue;
      }

      const dx = lain.x - kendaraan.x;
      const dy = lain.y - kendaraan.y;
      const proyeksiMaju = dx * cosH + dy * sinH;
      if (proyeksiMaju <= 0) continue;

      const proyeksiSamping = Math.abs(-dx * sinH + dy * cosH);
      if (proyeksiSamping > (kendaraan.lebar + lain.lebar) * 0.6) continue;

      const jarakBersih = proyeksiMaju - (kendaraan.panjang + lain.panjang) / 2;
      if (jarakBersih < jarakMin) {
        jarakMin = jarakBersih;
        terdekat = lain;
      }
    }

    return terdekat;
  }

  // ==================== PEMBARUAN UTAMA & SIKLUS HIDUP ====================

  /**
   * Memperbarui proses spawn, seluruh kendaraan pada lengan ini, pengumpulan metrik,
   * serta pembersihan kendaraan yang sudah keluar layar.
   *
   * @param {number} dt - Delta waktu dalam detik
   * @param {string|Object|null} [konteksLampu=null] - Status lampu / konteks dari SimulasiEngine
   * @returns {Object} Ringkasan metrik tick (termasuk daftar kendaraanKeluar)
   */
  update(dt, konteksLampu = null) {
    const delta = Math.max(0, Math.min(Number(dt) || 0, KINEMATIKA.MAX_DELTA_TIME));

    // 1. Sinkronkan informasi lampu & konteks eksternal bila diteruskan lewat argumen
    let semuaKendaraanEksternal = null;
    let overrideSpawnAktif = null;

    if (typeof konteksLampu === 'string') {
      this.#statusLampu = konteksLampu;
    } else if (konteksLampu && typeof konteksLampu === 'object') {
      const statusBaru =
        konteksLampu.statusLampu ?? konteksLampu.status ?? konteksLampu.lampu;
      if (typeof statusBaru === 'string') {
        this.#statusLampu = statusBaru;
      }

      const sisaBaru = konteksLampu.sisaWaktuLampu ?? konteksLampu.sisaWaktu;
      if (Number.isFinite(sisaBaru)) {
        this.#sisaWaktuLampu = Math.max(0, sisaBaru);
      }

      if (typeof konteksLampu.sedangHold === 'boolean') {
        this.#isHold = konteksLampu.sedangHold;
      } else if (typeof konteksLampu.isHold === 'boolean') {
        this.#isHold = konteksLampu.isHold;
      }

      if (Array.isArray(konteksLampu.arahDiizinkan)) {
        this.#arahDiizinkan = Object.freeze([...konteksLampu.arahDiizinkan]);
      }

      if (Array.isArray(konteksLampu.semuaKendaraan)) {
        semuaKendaraanEksternal = konteksLampu.semuaKendaraan;
      }

      if (typeof konteksLampu.spawnAktif === 'boolean') {
        overrideSpawnAktif = konteksLampu.spawnAktif;
      }
    }

    // 2. Proses auto-spawn sesuai spawnRate dan SPAWN_GUARD_MIN
    const kendaraanSpawnBaru = [];
    const bolehSpawn =
      overrideSpawnAktif !== null ? overrideSpawnAktif : this.#spawnAktif;

    if (bolehSpawn && this.#spawnRate > 0 && delta > 0) {
      this.#waktuSejakSpawn += delta;
      if (this.#waktuSejakSpawn >= this.#targetIntervalSpawn) {
        const baru = this.#cobaSpawnReguler();
        if (baru) {
          kendaraanSpawnBaru.push(baru);
          this.#waktuSejakSpawn = 0;
          this.#targetIntervalSpawn = this.#hitungIntervalSpawnBerikutnya();
        } else {
          // Tahan timer di batas siap agar langsung mencoba lagi begitu ruang spawn terbuka
          this.#waktuSejakSpawn = this.#targetIntervalSpawn;
        }
      }
    }

    // 3. Urutkan sub-lajur (depan -> belakang) agar kendaraan belakang merespons posisi terbaru di depannya
    this.#urutkanSubLajur();

    const semuaKendaraanReferensi =
      semuaKendaraanEksternal && semuaKendaraanEksternal.length > 0
        ? semuaKendaraanEksternal
        : this.#daftarKendaraan;

    let throughputBaru = 0;
    let totalWaktuTungguBaru = 0;
    const kendaraanKeluar = [];
    const kendaraanAktifBaru = [];

    // 4. Perbarui kendaraan per sub-lajur dari paling depan ke paling belakang
    this.#subLajurMap.forEach((daftarSub, namaSub) => {
      const aktifSub = [];

      for (let i = 0; i < daftarSub.length; i += 1) {
        const k = daftarSub[i];
        const faseSebelum = k.faseLintasan;
        const waktuTungguSebelum = k.waktuTunggu;

        let kendaraanDepan = null;
        let infoMotorSejajar = null;

        if (faseSebelum === FASE_LINTASAN.MENDEKAT) {
          infoMotorSejajar = this.#analisisMotorSejajar(k, i, daftarSub);
          kendaraanDepan = this.#cariKendaraanDepanMendekat(
            k,
            i,
            daftarSub,
            infoMotorSejajar,
          );
        } else {
          kendaraanDepan = this.#cariKendaraanDepanLintasan(k, semuaKendaraanReferensi);
        }

        // Validasi izin arah belok eksplisit saat lampu HIJAU
        let statusLampuEfektif = this.#statusLampu;
        if (
          statusLampuEfektif === 'HIJAU' &&
          this.#arahDiizinkan.length > 0 &&
          !this.#arahDiizinkan.includes(k.arahBelok)
        ) {
          statusLampuEfektif = 'MERAH';
        }

        const konteksKendaraan = {
          statusLampu: statusLampuEfektif,
          arahDiizinkan: this.#arahDiizinkan,
          sedangHold: this.#isHold,
          kendaraanDepan,
          motorSejajar: infoMotorSejajar,
          kendaraanSejalur: daftarSub,
          daftarKendaraan: this.#daftarKendaraan,
          semuaKendaraan: semuaKendaraanReferensi,
        };

        k.update(delta, konteksKendaraan);

        totalWaktuTungguBaru += Math.max(0, k.waktuTunggu - waktuTungguSebelum);

        if (
          faseSebelum === FASE_LINTASAN.MENDEKAT &&
          k.faseLintasan !== FASE_LINTASAN.MENDEKAT
        ) {
          throughputBaru += 1;
          this.#totalThroughput += 1;
        }

        if (k.sudahKeluarLayar()) {
          kendaraanKeluar.push(k);
          this.#totalKeluar += 1;
        } else {
          aktifSub.push(k);
          kendaraanAktifBaru.push(k);
        }
      }

      this.#subLajurMap.set(namaSub, aktifSub);
    });

    this.#daftarKendaraan = kendaraanAktifBaru;
    this.#kendaraanKeluarTerakhir = kendaraanKeluar;
    const antrean = this.hitungRingkasanAntrean();

    return {
      jalur: this.#jalur,
      kendaraanKeluar,
      kendaraanSpawnBaru,
      throughputBaru,
      totalWaktuTungguBaru: bulatkan(totalWaktuTungguBaru, 4),
      totalSmpSensor: this.hitungTotalSmpSensor(),
      panjangAntrean: antrean.jumlah,
      antreanSmp: antrean.smp,
      adaAmbulansAktif: this.adaAmbulansAktif(),
    };
  }

  /**
   * Alias kompatibilitas v1.0 untuk update(dt, konteksLampu).
   */
  perbarui(dt, konteksLampu = null) {
    return this.update(dt, konteksLampu);
  }

  // ==================== RENDERING ====================

  /**
   * Menggambar seluruh kendaraan yang dimiliki lengan ini pada kanvas 2D.
   * Kendaraan darurat (Ambulans) digambar terakhir agar strobo sirene tampil jelas di lapisan atas.
   *
   * @param {CanvasRenderingContext2D} ctx
   */
  gambar(ctx) {
    if (!ctx || this.#daftarKendaraan.length === 0) return;

    const daftarDarurat = [];
    for (let i = 0; i < this.#daftarKendaraan.length; i += 1) {
      const k = this.#daftarKendaraan[i];
      if (!k) continue;
      if (k.isDarurat) {
        daftarDarurat.push(k);
      } else {
        k.gambar(ctx);
      }
    }

    for (let i = 0; i < daftarDarurat.length; i += 1) {
      daftarDarurat[i].gambar(ctx);
    }
  }

  // ==================== AGREGASI SENSOR SMP & METRIK ====================

  /**
   * Mengecek apakah sebuah kendaraan sedang berada di dalam zona sensor lengan ini.
   * Konsisten dengan proyeksi vektor masuk pada PengendaliLampu.js (akurat untuk lengan SELATAN miring
   * dan motor yang berhenti sejajar).
   *
   * @param {Object} kendaraan
   * @returns {boolean}
   */
  apakahDiZonaSensor(kendaraan) {
    if (!kendaraan || kendaraan.faseLintasan !== FASE_LINTASAN.MENDEKAT) {
      return false;
    }

    const panjangSensor = this.#geometri.zonaSensor?.panjang ?? 220;
    const jarakBumper = kendaraan.jarakKeGarisHenti();
    return jarakBumper <= panjangSensor && jarakBumper >= -kendaraan.panjang * 0.5;
  }

  /**
   * Mengembalikan seluruh kendaraan milik lengan ini.
   *
   * @returns {Array<import('../entities/Kendaraan.js').Kendaraan>}
   */
  getDaftarKendaraan() {
    return [...this.#daftarKendaraan];
  }

  /**
   * Mengembalikan daftar kendaraan yang saat ini terdeteksi di dalam zona sensor.
   *
   * @returns {Array<import('../entities/Kendaraan.js').Kendaraan>}
   */
  getKendaraanDiSensor() {
    const hasil = [];
    for (let i = 0; i < this.#daftarKendaraan.length; i += 1) {
      const k = this.#daftarKendaraan[i];
      if (this.apakahDiZonaSensor(k)) {
        hasil.push(k);
      }
    }
    return hasil;
  }

  /**
   * Menghitung agregasi total bobot SMP seluruh kendaraan pada zona sensor
   * (gabungan semua sub-lajur masuk 2-2-2-1 pada lengan ini).
   *
   * @returns {number}
   */
  hitungTotalSmpSensor() {
    let totalSmp = 0;
    for (let i = 0; i < this.#daftarKendaraan.length; i += 1) {
      const k = this.#daftarKendaraan[i];
      if (this.apakahDiZonaSensor(k)) {
        totalSmp += k.bobotSmp;
      }
    }
    return bulatkan(totalSmp, 2);
  }

  /**
   * Menghitung rincian jumlah kendaraan dan total SMP per sub-lajur pada zona sensor.
   *
   * @returns {Record<string, { jumlah: number, smp: number }>}
   */
  hitungSmpPerSubLajur() {
    const rincian = {};
    for (let i = 0; i < this.#daftarSubLajur.length; i += 1) {
      rincian[this.#daftarSubLajur[i]] = { jumlah: 0, smp: 0 };
    }

    for (let i = 0; i < this.#daftarKendaraan.length; i += 1) {
      const k = this.#daftarKendaraan[i];
      if (!this.apakahDiZonaSensor(k)) continue;
      const sub = rincian[k.subLajur] ? k.subLajur : this.#daftarSubLajur[0];
      rincian[sub].jumlah += 1;
      rincian[sub].smp = bulatkan(rincian[sub].smp + k.bobotSmp, 2);
    }

    return rincian;
  }

  /**
   * Menghitung panjang antrean kendaraan yang sedang berhenti (`sedangBerhenti === true`)
   * pada fase mendekati persimpangan.
   *
   * @returns {number}
   */
  hitungPanjangAntrean() {
    return this.hitungRingkasanAntrean().jumlah;
  }

  /** Jumlah dan SMP kendaraan berhenti pada fase mendekat. */
  hitungRingkasanAntrean() {
    let jumlah = 0;
    let smp = 0;
    for (let i = 0; i < this.#daftarKendaraan.length; i += 1) {
      const k = this.#daftarKendaraan[i];
      if (k.faseLintasan === FASE_LINTASAN.MENDEKAT && k.sedangBerhenti) {
        jumlah += 1;
        smp += k.bobotSmp;
      }
    }
    return { jumlah, smp: bulatkan(smp, 2) };
  }

  /**
   * Menghitung jumlah kendaraan yang masih berada sebelum garis henti (fase MENDEKAT).
   *
   * @returns {number}
   */
  hitungAntreanAktif() {
    let jumlah = 0;
    for (let i = 0; i < this.#daftarKendaraan.length; i += 1) {
      if (this.#daftarKendaraan[i].faseLintasan === FASE_LINTASAN.MENDEKAT) {
        jumlah += 1;
      }
    }
    return jumlah;
  }

  /**
   * Mengembalikan daftar ambulans aktif yang sedang mendekati atau menyeberangi persimpangan
   * dari lengan ini (hingga menyelesaikan lintasan Bezier).
   *
   * @returns {Array<import('../entities/Kendaraan.js').Ambulans>}
   */
  getAmbulansAktif() {
    const hasil = [];
    for (let i = 0; i < this.#daftarKendaraan.length; i += 1) {
      const k = this.#daftarKendaraan[i];
      if (apakahAmbulansMasihAktif(k)) {
        hasil.push(k);
      }
    }
    return hasil;
  }

  /**
   * Mengecek apakah terdapat ambulans aktif di lengan atau sedang melintasi kurva simpang.
   *
   * @returns {boolean}
   */
  adaAmbulansAktif() {
    for (let i = 0; i < this.#daftarKendaraan.length; i += 1) {
      if (apakahAmbulansMasihAktif(this.#daftarKendaraan[i])) {
        return true;
      }
    }
    return false;
  }

  /**
   * Mengembalikan ringkasan diagnostik lengan untuk HUD, panel debug, dan SimulasiEngine.
   *
   * @returns {Object}
   */
  infoDebug() {
    return {
      jalur: this.#jalur,
      label: this.#konfig.label,
      jumlahSubLajur: this.#daftarSubLajur.length,
      statusLampu: this.#statusLampu,
      sisaWaktuLampu: bulatkan(this.#sisaWaktuLampu, 2),
      isHold: this.#isHold,
      arahDiizinkan: [...this.#arahDiizinkan],
      spawnRate: this.#spawnRate,
      jumlahKendaraanTotal: this.#daftarKendaraan.length,
      jumlahKendaraanSensor: this.getKendaraanDiSensor().length,
      totalSmpSensor: this.hitungTotalSmpSensor(),
      smpPerSubLajur: this.hitungSmpPerSubLajur(),
      panjangAntrean: this.hitungPanjangAntrean(),
      antreanAktif: this.hitungAntreanAktif(),
      adaAmbulansAktif: this.adaAmbulansAktif(),
      totalSpawn: this.#totalSpawn,
      totalThroughput: this.#totalThroughput,
      totalKeluar: this.#totalKeluar,
    };
  }

  /**
   * Mereset seluruh kendaraan, timer spawn, status lampu, dan akumulator metrik lengan ini
   * sambil mempertahankan konfigurasi parameter arus (skenario/slider) yang sedang aktif.
   */
  reset() {
    this.#daftarKendaraan = [];
    this.#subLajurMap.forEach((_, namaSub) => {
      this.#subLajurMap.set(namaSub, []);
    });
    this.#kendaraanKeluarTerakhir = [];

    this.#waktuSejakSpawn = 0;
    this.#targetIntervalSpawn = this.#hitungIntervalSpawnBerikutnya();

    this.#statusLampu = 'MERAH';
    this.#sisaWaktuLampu = 0;
    this.#isHold = false;
    this.#durasiHijauTerakhir = 0;
    this.#arahDiizinkan = Object.freeze([]);

    this.#totalSpawn = 0;
    this.#totalKeluar = 0;
    this.#totalThroughput = 0;
  }
}

export default JalurSimulasi;
