/**
 * SimulasiEngine.js — Orkestrator inti simulasi lalu lintas (L3) TrafficSense v2.0
 * Studi kasus: Simpang Empat Jl. Udayana – Plaza Undiksha – Gerbang Rektorat (Gde Manik)
 *
 * Tanggung jawab:
 * - Mengelola loop requestAnimationFrame dengan clamping MAX_DELTA_TIME dan sub-stepping timeScale
 * - Mengorkestrasi 4 instance JalurSimulasi (UTARA, TIMUR, SELATAN, BARAT) dan strategi PengendaliLampu
 * - Mengelola 5 skenario event kampus (SKENARIO_KAMPUS) serta penyesuaian kustom per lengan ('KUSTOM')
 * - Menghitung telemetri real-time, pelacakan respons darurat ambulans, serta menyusun payload POST /api/sesi.php
 */

import {
  BATAS_KUSTOM_LANJUTAN,
  KINEMATIKA,
  KONFIG_JALUR,
  SKENARIO_KAMPUS,
  SPEK_KENDARAAN,
  TIMER_LAMPU,
  URUTAN_ROTASI,
} from '../config/Konstanta.js';
import {
  DIMENSI_KANVAS,
  GEOMETRI_LENGAN,
} from '../config/GeometriSimpang.js';
import {
  PengendaliResponsif,
  PengendaliStatis,
  STATUS_LAMPU,
} from '../controllers/PengendaliLampu.js?v=161';
import { JalurSimulasi } from './JalurSimulasi.js?v=161';
import { FASE_LINTASAN } from '../entities/Kendaraan.js';

const MODE_KONTROL_VALID = Object.freeze({
  STATIS: 'STATIS',
  RESPONSIF: 'RESPONSIF',
});

const STRATEGI_RESPONSIF_VALID = Object.freeze({
  SIKLUS: 'SIKLUS',
  BOBOT: 'BOBOT',
});

const SKENARIO_DEFAULT = 'KULIAH_NORMAL';
const NAMA_SKENARIO_KUSTOM = 'KUSTOM';

const ALIAS_SKENARIO = Object.freeze({
  NORMAL: 'KULIAH_NORMAL',
  SEPI: 'KULIAH_NORMAL',
  PADAT_ASIMETRIS: 'KULIAH_NORMAL',
  KEDATANGAN_WISUDA: 'WISUDA_DATANG',
  WISUDA_DATANG: 'WISUDA_DATANG',
  WISUDA_PULANG: 'WISUDA_BUBAR',
  BUBARAN_WISUDA: 'WISUDA_BUBAR',
  PKKMB: 'PKKMB_DATANG',
  PKKMB_DATANG: 'PKKMB_DATANG',
  PKKMB_BUBAR: 'PKKMB_BUBAR',
  PKKMB_MAHASISWA_BARU: 'PKKMB_DATANG',
  EVENT_GDE_MANIK: 'GDEMANIK_DATANG',
  GDE_MANIK: 'GDEMANIK_DATANG',
  GDEMANIK_DATANG: 'GDEMANIK_DATANG',
  GDEMANIK_BUBAR: 'GDEMANIK_BUBAR',
  PEMBANGUNAN_MALAM: 'PEMBANGUNAN_MALAM',
});

/**
 * Membulatkan angka desimal untuk kestabilan tampilan HUD dan payload database.
 *
 * @param {number} nilai
 * @param {number} [presisi=2]
 * @returns {number}
 */
function bulatkan(nilai, presisi = 2) {
  if (!Number.isFinite(nilai)) return 0;
  const faktor = 10 ** presisi;
  return Math.round(nilai * faktor) / faktor;
}

/**
 * Menormalisasi nama lengan menuju format standar ('UTARA'|'TIMUR'|'SELATAN'|'BARAT').
 *
 * @param {string} jalur
 * @returns {string|null}
 */
function normalisasiNamaJalur(jalur) {
  const kandidat = String(jalur || '').trim().toUpperCase();
  return URUTAN_ROTASI.includes(kandidat) ? kandidat : null;
}

/**
 * SimulasiEngine — Koordinator utama loop simulasi, sinyal lalu lintas, skenario kampus,
 * pelacakan darurat, dan telemetri TrafficSense v2.0.
 */
export class SimulasiEngine {
  #rendererKanvas;
  #daftarJalur;
  #pengendaliAktif;
  #pengendaliResponsif;
  #modeKontrol;
  #skenarioAktif;

  #sedangBerjalan;
  #timeScale;
  #waktuSimulasi;
  #rafId;
  #lastTimestamp;

  #totalKendaraanSelesai;
  #totalKendaraanKeluar;
  #akumulasiWaktuTunggu;
  #akumulasiAntreanWaktu;
  #durasiHijauStatis;
  #strategiResponsif;

  #statusLampuSebelum = {};
  #waktuMerahMulai = {};
  #totalDurasiMerahSelesai = {};
  #jumlahFaseMerahSelesai = {};
  #lolosPerJalur = {};
  #tungguMaksPerJalur = {};
  #tungguTerlama = 0;
  #totalSiklus = 0;
  #hijauTerbuang = 0;
  #smpSampelTimer = 0;
  #riwayatSmp60 = [];
  #riwayatTrenSesi = [];
  #riwayatAntreanKend60 = [];
  #totalLolos = 0;
  #totalSmpLolos = 0;
  #puncakAntreanKend = 0;
  #puncakAntreanSmp = 0;
  #komposisiLolos = { MOTOR: 0, MOBIL: 0, TRUK: 0, AMBULANS: 0 };

  #cooldownAmbulans;
  #pelacakAmbulans;
  #logDarurat;
  #totalHoldCount = 0;
  #totalHoldDetik = 0;
  #jalurAktifSebelum = null;
  #intervalUpdateUI;
  #akumulatorUI;
  #onUpdateUI;
  #onSesiSelesai;
  #onTickCallback;

  /**
   * @param {Object|null} [rendererKanvas=null] - Instance RendererKanvas (opsional saat konstruksi)
   * @param {Object} [opsi={}]
   * @param {'STATIS'|'RESPONSIF'} [opsi.modeKontrol='STATIS']
   * @param {string} [opsi.skenario='HARI_KULIAH_NORMAL']
   * @param {number} [opsi.timeScale=1]
   * @param {number} [opsi.intervalUpdateUI=0.1]
   * @param {Function|null} [opsi.onUpdateUI=null]
   * @param {Function|null} [opsi.onSesiSelesai=null]
   */
  constructor(rendererKanvas = null, opsi = {}) {
    let renderer = rendererKanvas;
    let konfigurasi = opsi;

    // Mendukung konstruksi via objek opsi tunggal: new SimulasiEngine({ modeKontrol, ... })
    if (
      rendererKanvas &&
      typeof rendererKanvas === 'object' &&
      typeof rendererKanvas.render !== 'function' &&
      Object.keys(opsi).length === 0
    ) {
      konfigurasi = rendererKanvas;
      renderer = konfigurasi.rendererKanvas ?? konfigurasi.renderer ?? null;
    }

    this.#rendererKanvas = renderer || null;
    this.#daftarJalur = new Map();

    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const nama = URUTAN_ROTASI[i];
      this.#daftarJalur.set(nama, new JalurSimulasi(nama));
    }

    const modeAwal =
      String(konfigurasi.modeKontrol || MODE_KONTROL_VALID.STATIS).toUpperCase() ===
      MODE_KONTROL_VALID.RESPONSIF
        ? MODE_KONTROL_VALID.RESPONSIF
        : MODE_KONTROL_VALID.STATIS;

    this.#durasiHijauStatis = 15;
    this.#strategiResponsif = STRATEGI_RESPONSIF_VALID.BOBOT;
    this.#pengendaliResponsif = new PengendaliResponsif({
      strategi: this.#strategiResponsif,
    });

    this.#modeKontrol = modeAwal;
    this.#pengendaliAktif = this.#buatInstancePengendali(modeAwal);
    this.#skenarioAktif = SKENARIO_DEFAULT;

    this.#sedangBerjalan = false;
    this.#timeScale = this.#clampTimeScale(konfigurasi.timeScale ?? 1);
    this.#waktuSimulasi = 0;
    this.#rafId = null;
    this.#lastTimestamp = null;

    this.#totalKendaraanSelesai = 0;
    this.#totalKendaraanKeluar = 0;
    this.#akumulasiWaktuTunggu = 0;
    this.#akumulasiAntreanWaktu = 0;

    this.#cooldownAmbulans = 0;
    this.#pelacakAmbulans = new Map();
    this.#logDarurat = [];

    this.#totalHoldCount = 0;
    this.#totalHoldDetik = 0;
    this.#jalurAktifSebelum = null;
    for (const nama of URUTAN_ROTASI) {
      this.#statusLampuSebelum[nama] = null;
      this.#waktuMerahMulai[nama] = null;
      this.#totalDurasiMerahSelesai[nama] = 0;
      this.#jumlahFaseMerahSelesai[nama] = 0;
      this.#lolosPerJalur[nama] = 0;
      this.#tungguMaksPerJalur[nama] = 0;
    }
    this.#tungguTerlama = 0;
    this.#totalSiklus = 0;
    this.#hijauTerbuang = 0;
    this.#smpSampelTimer = 0;
    this.#riwayatSmp60 = [];
    this.#riwayatTrenSesi = [];
    this.#riwayatAntreanKend60 = [];
    this.#totalLolos = 0;
    this.#totalSmpLolos = 0;
    this.#puncakAntreanKend = 0;
    this.#puncakAntreanSmp = 0;
    this.#komposisiLolos = { MOTOR: 0, MOBIL: 0, TRUK: 0, AMBULANS: 0 };

    this.#intervalUpdateUI = Number.isFinite(konfigurasi.intervalUpdateUI)
      ? Math.max(0, konfigurasi.intervalUpdateUI)
      : 0.1;
    this.#akumulatorUI = 0;
    this.#onUpdateUI =
      typeof konfigurasi.onUpdateUI === 'function' ? konfigurasi.onUpdateUI : null;
    this.#onSesiSelesai =
      typeof konfigurasi.onSesiSelesai === 'function' ? konfigurasi.onSesiSelesai : null;
    this.#onTickCallback = null;

    const skenarioAwal = konfigurasi.skenario || SKENARIO_DEFAULT;
    this.#terapkanKonfigurasiSkenarioInternal(skenarioAwal);
    this.reset();
  }

  // ==================== GETTER & SETTER PUBLIK ====================

  get sedangBerjalan() {
    return this.#sedangBerjalan;
  }

  get modeKontrol() {
    return this.#modeKontrol;
  }

  get skenarioAktif() {
    return this.#skenarioAktif;
  }

  get namaSkenarioAktif() {
    if (this.#skenarioAktif === NAMA_SKENARIO_KUSTOM) {
      return 'Kustom (Mode Lanjutan)';
    }
    return SKENARIO_KAMPUS[this.#skenarioAktif]?.nama || this.#skenarioAktif;
  }

  get waktuSimulasi() {
    return bulatkan(this.#waktuSimulasi, 2);
  }

  get timeScale() {
    return this.#timeScale;
  }

  get sisaCooldownAmbulans() {
    return bulatkan(this.#cooldownAmbulans, 2);
  }

  get daftarJalur() {
    return this.#daftarJalur;
  }

  get pengendaliAktif() {
    return this.#pengendaliAktif;
  }

  get onUpdateUI() {
    return this.#onUpdateUI;
  }

  set onUpdateUI(callback) {
    this.#onUpdateUI = typeof callback === 'function' ? callback : null;
  }

  get onSesiSelesai() {
    return this.#onSesiSelesai;
  }

  set onSesiSelesai(callback) {
    this.#onSesiSelesai = typeof callback === 'function' ? callback : null;
  }

  get durasiHijauStatis() {
    return this.#durasiHijauStatis;
  }

  get strategiResponsif() {
    return this.#strategiResponsif;
  }

  /**
   * Mengganti sub-mode strategi pengendali Responsif ('SIKLUS' atau 'BOBOT')
   * tanpa mereset timer fase hijau yang sedang berjalan.
   *
   * @param {'SIKLUS'|'BOBOT'} strategi
   * @returns {boolean}
   */
  aturStrategiResponsif(strategi) {
    const valid = String(strategi || '').trim().toUpperCase();
    if (!STRATEGI_RESPONSIF_VALID[valid]) {
      return false;
    }

    this.#strategiResponsif = valid;
    if (this.#pengendaliResponsif) {
      this.#pengendaliResponsif.aturStrategi(valid);
    }

    this.#notifikasiUI();
    return true;
  }

  /**
   * Mengatur durasi hijau Statis (detik), diklampar ke [6, 30], dan memperbarui
   * instans PengendaliStatis aktif. Nilai pilihan pengguna dipertahankan saat
   * berpindah mode (Statis <-> Responsif) maupun saat simulasi di-reset.
   *
   * @param {number} detik
   * @returns {number}
   */
  aturDurasiHijauStatis(detik) {
    const nilai = Math.max(6, Math.min(30, Number.isFinite(detik) ? detik : 15));
    this.#durasiHijauStatis = nilai;
    if (
      this.#modeKontrol === MODE_KONTROL_VALID.STATIS &&
      this.#pengendaliAktif instanceof PengendaliStatis
    ) {
      this.#pengendaliAktif.aturDurasiHijau(nilai);
      this.#sinkronkanStatusLampuKeJalur();
      this.#renderSatuFrame();
    }
    return this.#durasiHijauStatis;
  }

  // ==================== KONTROL SIKLUS HIDUP SIMULASI ====================

  /**
   * Menghubungkan atau mengganti instance RendererKanvas secara dinamis.
   *
   * @param {Object|null} rendererKanvas
   */
  aturRenderer(rendererKanvas) {
    this.#rendererKanvas = rendererKanvas || null;
    if (this.#rendererKanvas) {
      this.#renderSatuFrame();
    }
  }

  /**
   * Memulai atau melanjutkan loop simulasi requestAnimationFrame.
   *
   * @returns {boolean}
   */
  mulai() {
    if (this.#sedangBerjalan) {
      return true;
    }

    this.#sedangBerjalan = true;
    this.#lastTimestamp = null;
    this.#notifikasiUI();

    if (typeof requestAnimationFrame === 'function') {
      this.#rafId = requestAnimationFrame((ts) => this.#loop(ts));
    }

    return true;
  }

  /**
   * Menjeda loop simulasi tanpa menghapus kendaraan maupun metrik sesi berjalan.
   *
   * @returns {boolean}
   */
  jeda() {
    this.#sedangBerjalan = false;
    this.#lastTimestamp = null;

    if (this.#rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.#rafId);
      this.#rafId = null;
    }

    this.#renderSatuFrame();
    this.#notifikasiUI();
    return false;
  }

  /**
   * Mengubah status simulasi antara berjalan dan jeda.
   *
   * @returns {boolean} Status sedangBerjalan terbaru
   */
  toggleJalan() {
    if (this.#sedangBerjalan) {
      return this.jeda();
    }
    return this.mulai();
  }

  /**
   * Alias kompatibilitas v1.0 untuk toggleJalan().
   *
   * @returns {boolean}
   */
  toggleMulaiJeda() {
    return this.toggleJalan();
  }

  /**
   * Menghentikan sesi berjalan, menyusun payload sesi lengkap untuk database,
   * dan memicu callback onSesiSelesai.
   *
   * @returns {Object} Payload sesi siap kirim ke POST /api/sesi.php
   */
  selesaikanSesi() {
    this.jeda();
    const payload = this.ambilPayloadSesi();
    this.#onSesiSelesai?.(payload);
    return payload;
  }

  /**
   * Mereset kendaraan, fase lampu, timer, pelacak darurat, dan seluruh akumulator metrik
   * sambil mempertahankan mode kontrol dan konfigurasi arus/skenario yang sedang aktif.
   */
  reset() {
    this.#waktuSimulasi = 0;
    this.#totalKendaraanSelesai = 0;
    this.#totalKendaraanKeluar = 0;
    this.#akumulasiWaktuTunggu = 0;
    this.#akumulasiAntreanWaktu = 0;

    this.#cooldownAmbulans = 0;
    this.#pelacakAmbulans.clear();
    this.#logDarurat = [];

    this.#totalHoldCount = 0;
    this.#totalHoldDetik = 0;
    this.#jalurAktifSebelum = null;
    for (const nama of URUTAN_ROTASI) {
      this.#statusLampuSebelum[nama] = null;
      this.#waktuMerahMulai[nama] = null;
      this.#totalDurasiMerahSelesai[nama] = 0;
      this.#jumlahFaseMerahSelesai[nama] = 0;
      this.#lolosPerJalur[nama] = 0;
      this.#tungguMaksPerJalur[nama] = 0;
    }
    this.#tungguTerlama = 0;
    this.#totalSiklus = 0;
    this.#hijauTerbuang = 0;
    this.#smpSampelTimer = 0;
    this.#riwayatSmp60 = [];
    this.#riwayatTrenSesi = [];
    this.#riwayatAntreanKend60 = [];
    this.#totalLolos = 0;
    this.#totalSmpLolos = 0;
    this.#puncakAntreanKend = 0;
    this.#puncakAntreanSmp = 0;
    this.#komposisiLolos = { MOTOR: 0, MOBIL: 0, TRUK: 0, AMBULANS: 0 };
    this.#akumulatorUI = 0;
    this.#lastTimestamp = null;

    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const jalur = this.#daftarJalur.get(URUTAN_ROTASI[i]);
      jalur.reset();
    }

    const dataSensorAwal = this.#kumpulkanDataSensorJalur();
    this.#pengendaliAktif.reset(dataSensorAwal);
    this.#sinkronkanStatusLampuKeJalur();

    this.#renderSatuFrame();
    this.#notifikasiUI();
  }

  /**
   * Mengatur faktor percepatan waktu simulasi (mis. 0.5x, 1x, 2x, 4x).
   *
   * @param {number} skala
   * @returns {number}
   */
  aturTimeScale(skala) {
    this.#timeScale = this.#clampTimeScale(skala);
    this.#notifikasiUI();
    return this.#timeScale;
  }

  /**
   * Alias kompatibilitas v1.0 untuk aturTimeScale(skala).
   *
   * @param {number} skala
   * @returns {number}
   */
  setTimeScale(skala) {
    return this.aturTimeScale(skala);
  }

  /**
   * Mendaftarkan callback pembaruan UI (kompatibilitas v1.0).
   *
   * @param {Function|null} callback
   */
  onTick(callback) {
    this.#onTickCallback = typeof callback === 'function' ? callback : null;
  }

  // ==================== KONTROL MODE LAMPU, SKENARIO & PARAMETER KUSTOM ====================

  /**
   * Mengganti strategi pengendali lampu antara 'STATIS' (Fixed-Time) dan 'RESPONSIF' (Adaptif SMP).
   * Secara default mereset sesi agar perbandingan performa A/B bersih dan objektif.
   *
   * @param {'STATIS'|'RESPONSIF'} mode
   * @param {Object} [opsi={}]
   * @param {boolean} [opsi.reset=true]
   * @returns {boolean}
   */
  aturModeKontrol(mode, opsi = {}) {
    const modeValid = String(mode || '').trim().toUpperCase();
    if (!MODE_KONTROL_VALID[modeValid]) {
      return false;
    }

    this.#modeKontrol = modeValid;
    this.#pengendaliAktif = this.#buatInstancePengendali(modeValid);

    if (opsi.reset !== false) {
      this.reset();
    } else {
      const dataSensor = this.#kumpulkanDataSensorJalur();
      this.#pengendaliAktif.reset(dataSensor);
      this.#sinkronkanStatusLampuKeJalur();
      this.#renderSatuFrame();
      this.#notifikasiUI();
    }

    return true;
  }

  /**
   * Alias kompatibilitas v1.0 untuk aturModeKontrol(mode).
   *
   * @param {'STATIS'|'RESPONSIF'} mode
   * @returns {boolean}
   */
  setPengendali(mode) {
    return this.aturModeKontrol(mode, { reset: true });
  }

  /**
   * Menerapkan salah satu dari 5 skenario event kampus (SKENARIO_KAMPUS) dan langsung
   * mendistribusikan spawnRate, distribusiKendaraan, serta distribusiArah ke keempat lengan.
   *
   * @param {string} idSkenario
   * @returns {boolean}
   */
  aturSkenario(idSkenario) {
    const berhasil = this.#terapkanKonfigurasiSkenarioInternal(idSkenario);
    if (!berhasil) {
      return false;
    }

    this.#notifikasiUI();
    return true;
  }

  /**
   * Alias kompatibilitas v1.0 untuk aturSkenario(idSkenario).
   *
   * @param {string} preset
   * @returns {boolean}
   */
  setPresetKepadatan(preset) {
    return this.aturSkenario(preset);
  }

  /**
   * Mengubah parameter arus secara independen pada satu lengan tertentu (Mode Lanjutan sidebar)
   * dan otomatis mengubah status skenario aktif menjadi 'KUSTOM'.
   *
   * @param {'UTARA'|'TIMUR'|'SELATAN'|'BARAT'} jalur
   * @param {Object} [param={}]
   * @param {number} [param.spawnRate]
   * @param {Object} [param.distribusiKendaraan]
   * @param {Object} [param.distribusiArah]
   * @param {boolean} [param.spawnAktif]
   * @returns {boolean}
   */
  aturParameterJalur(jalur, param = {}) {
    const namaValid = normalisasiNamaJalur(jalur);
    if (!namaValid || !param || typeof param !== 'object') {
      return false;
    }

    const instanceJalur = this.#daftarJalur.get(namaValid);
    if (!instanceJalur) {
      return false;
    }

    const paramBersih = { ...param };
    if (paramBersih.spawnRate !== undefined) {
      const rate = Number(paramBersih.spawnRate);
      if (Number.isFinite(rate)) {
        paramBersih.spawnRate = Math.max(
          BATAS_KUSTOM_LANJUTAN.spawnRate.min,
          Math.min(BATAS_KUSTOM_LANJUTAN.spawnRate.max, rate),
        );
      }
    }

    instanceJalur.aturParameter(paramBersih);
    this.#skenarioAktif = NAMA_SKENARIO_KUSTOM;
    this.#notifikasiUI();
    return true;
  }

  /**
   * Alias kompatibilitas v1.0 untuk pengaturan laju spawn (mendukung format { us, tb }
   * maupun per-lengan { utara, timur, selatan, barat }).
   *
   * @param {Object} [konfig={}]
   */
  setSpawnRate(konfig = {}) {
    if (!konfig || typeof konfig !== 'object') return;

    let adaPerubahan = false;

    if (Number.isFinite(konfig.us)) {
      this.#daftarJalur.get('UTARA').aturParameter({ spawnRate: konfig.us });
      this.#daftarJalur.get('SELATAN').aturParameter({ spawnRate: konfig.us });
      adaPerubahan = true;
    }
    if (Number.isFinite(konfig.tb)) {
      this.#daftarJalur.get('TIMUR').aturParameter({ spawnRate: konfig.tb });
      this.#daftarJalur.get('BARAT').aturParameter({ spawnRate: konfig.tb });
      adaPerubahan = true;
    }

    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const nama = URUTAN_ROTASI[i];
      const nilai = konfig[nama] ?? konfig[nama.toLowerCase()];
      if (Number.isFinite(nilai)) {
        this.#daftarJalur.get(nama).aturParameter({ spawnRate: nilai });
        adaPerubahan = true;
      }
    }

    if (adaPerubahan) {
      this.#skenarioAktif = NAMA_SKENARIO_KUSTOM;
      this.#notifikasiUI();
    }
  }

  /**
   * Memanggil kendaraan darurat (Ambulans) pada lengan tertentu.
   * Mendukung cooldown COOLDOWN_AMBULANS dan pelacakan waktu respons darurat otomatis.
   *
   * @param {'UTARA'|'TIMUR'|'SELATAN'|'BARAT'} jalur
   * @param {Object} [opsi={}]
   * @param {'LURUS'|'BELOK_KIRI'|'BELOK_KANAN'} [opsi.arahBelok]
   * @param {'KIRI'|'KANAN'|'TUNGGAL'} [opsi.subLajur]
   * @param {boolean} [opsi.abaikanCooldown=false]
   * @returns {import('../entities/Kendaraan.js').Ambulans|null}
   */
  panggilAmbulans(jalur, opsi = {}) {
    const namaValid = normalisasiNamaJalur(jalur);
    if (!namaValid) {
      return null;
    }

    if (!opsi?.abaikanCooldown && this.#cooldownAmbulans > 0) {
      return null;
    }

    const instanceJalur = this.#daftarJalur.get(namaValid);
    if (!instanceJalur) {
      return null;
    }

    const ambulans = instanceJalur.spawnAmbulans({
      jalur: namaValid,
      arahBelok: opsi?.arahBelok,
      subLajur: opsi?.subLajur,
    });

    if (!ambulans) {
      return null;
    }

    this.#daftarkanPelacakAmbulans(ambulans, namaValid);
    this.#cooldownAmbulans = KINEMATIKA.COOLDOWN_AMBULANS;

    // Sinkronkan deteksi preemption awal bila simulasi sedang dijeda agar visual sinyal langsung responsif
    if (!this.#sedangBerjalan) {
      const dataSensor = this.#kumpulkanDataSensorJalur();
      this.#pengendaliAktif.update(0, dataSensor, this.#waktuSimulasi);
      this.#sinkronkanStatusLampuKeJalur();
      this.#renderSatuFrame();
    }

    this.#notifikasiUI();
    return ambulans;
  }

  /**
   * Alias kompatibilitas v1.0 untuk panggilAmbulans(namaJalur).
   *
   * @param {string} namaJalur
   * @returns {boolean}
   */
  picuAmbulansManual(namaJalur) {
    return this.panggilAmbulans(namaJalur) !== null;
  }

  // ==================== LANGKAH SIMULASI UTAMA (TICK & LOOP) ====================

  /**
   * Menjalankan satu tick simulasi deterministik:
   * 1) Clamp dt terhadap KINEMATIKA.MAX_DELTA_TIME
   * 2) Agregasi data sensor & status ambulans (termasuk status melintasi kotak simpang untuk Hold)
   * 3) Pembaruan mesin status PengendaliLampu
   * 4) Pembaruan keempat JalurSimulasi beserta konteks lampu & izin arah belok
   * 5) Pembaruan telemetri performa & log respons darurat
   *
   * @param {number} dt - Delta waktu dalam detik
   * @returns {Object} Snapshot metrik langsung setelah tick
   */
  update(dt) {
    const delta = Math.max(0, Math.min(Number(dt) || 0, KINEMATIKA.MAX_DELTA_TIME));
    if (delta <= 0) {
      return this.ambilMetrikLangsung();
    }

    this.#waktuSimulasi += delta;
    if (this.#cooldownAmbulans > 0) {
      this.#cooldownAmbulans = Math.max(0, this.#cooldownAmbulans - delta);
    }

    // 1. Kumpulkan data sensor SMP & status ambulans tiap lengan (termasuk status menyeberang Bezier untuk Hold)
    const dataJalur = this.#kumpulkanDataSensorJalur();

    // 2. Perbarui strategi pengendali lampu aktif
    const prioritasHoldSebelum = this.#pengendaliAktif.sedangHold
      ? this.#pengendaliAktif.ambulansDiprioritaskan : null;
    this.#pengendaliAktif.update(delta, dataJalur, this.#waktuSimulasi);
    this.#sinkronkanStatusLampuKeJalur();

    // Catat sebelum kendaraan bergerak. Prioritas lama masih memiliki tick terakhirnya.
    const sedangHold = this.#pengendaliAktif.sedangHold;
    if (sedangHold && this.#sedangBerjalan) {
      const idHoldBaru = this.#pengendaliAktif.ambulansDiprioritaskan?.id;
      const idHoldSebelum = prioritasHoldSebelum?.jalur === this.#pengendaliAktif.jalurAktif
        ? prioritasHoldSebelum.id : null;
      const entriHold = this.#pelacakAmbulans.get(idHoldSebelum) ?? this.#pelacakAmbulans.get(idHoldBaru);
      if (entriHold) {
        if (entriHold.durasi_hold_detik === 0) this.#totalHoldCount += 1;
        entriHold.durasi_hold_detik += delta;
        this.#totalHoldDetik += delta;
      }
    }

    // 3. Kumpulkan snapshot seluruh kendaraan lintas lengan untuk deteksi konflik pada lajur keluar/Bezier
    const semuaKendaraan = this.#kumpulkanSemuaKendaraan();

    let throughputTick = 0;
    let keluarTick = 0;
    let waktuTungguTick = 0;
    let totalAntreanSaatIni = 0;
    let totalSmpAntreanSaatIni = 0;

    // 4. Perbarui keempat lengan JalurSimulasi dengan konteks lampu dan izin arah beloknya
    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const nama = URUTAN_ROTASI[i];
      const jalur = this.#daftarJalur.get(nama);
      const statusLampu = this.#pengendaliAktif.getStatusLampu(nama);
      const sedangAktif =
        nama === this.#pengendaliAktif.jalurAktif &&
        this.#pengendaliAktif.statusFase !== STATUS_LAMPU.ALL_RED;
      const sisaWaktuLampu = sedangAktif ? this.#pengendaliAktif.sisaWaktu : 0;
      const sedangHold = sedangAktif && this.#pengendaliAktif.sedangHold;
      const arahDiizinkan = this.#pengendaliAktif.getArahDiizinkan(nama);

      const hasil = jalur.update(delta, {
        statusLampu,
        sisaWaktuLampu,
        sedangHold,
        isHold: sedangHold,
        arahDiizinkan,
        semuaKendaraan,
      });

      throughputTick += hasil.throughputBaru;
      keluarTick += hasil.kendaraanKeluar.length;
      waktuTungguTick += hasil.totalWaktuTungguBaru;
      totalAntreanSaatIni += hasil.panjangAntrean;
      totalSmpAntreanSaatIni += hasil.antreanSmp;

      // Lolos baru dari lengan ini
      const lolosBaru = hasil.kendaraanKeluar.length;
      if (lolosBaru > 0) {
        this.#lolosPerJalur[nama] += lolosBaru;
        this.#totalLolos += lolosBaru;
        for (const k of hasil.kendaraanKeluar) {
          const jenis = String(k.jenis || 'MOBIL').toUpperCase();
          if (Object.prototype.hasOwnProperty.call(this.#komposisiLolos, jenis)) {
            this.#komposisiLolos[jenis] += 1;
            this.#totalSmpLolos += Number(k.bobotSmp) || 1;
          }
          if (Number.isFinite(k.waktuTunggu)) {
            if (k.waktuTunggu > this.#tungguMaksPerJalur[nama]) {
              this.#tungguMaksPerJalur[nama] = k.waktuTunggu;
            }
            if (k.waktuTunggu > this.#tungguTerlama) {
              this.#tungguTerlama = k.waktuTunggu;
            }
          }
        }
      }

      // Tunggu maks dari kendaraan yang sedang mengantre (live)
      for (const k of jalur.getDaftarKendaraan()) {
        if (k.faseLintasan === FASE_LINTASAN.MENDEKAT && Number.isFinite(k.waktuTunggu)) {
          if (k.waktuTunggu > this.#tungguMaksPerJalur[nama]) {
            this.#tungguMaksPerJalur[nama] = k.waktuTunggu;
          }
          if (k.waktuTunggu > this.#tungguTerlama) {
            this.#tungguTerlama = k.waktuTunggu;
          }
        }
      }
    }

    this.#totalKendaraanSelesai += throughputTick;
    this.#totalKendaraanKeluar += keluarTick;
    this.#akumulasiWaktuTunggu += waktuTungguTick;
    this.#akumulasiAntreanWaktu += totalAntreanSaatIni * delta;

    const faseSaatIni = this.#pengendaliAktif.statusFase;
    const jalurAktif = this.#pengendaliAktif.jalurAktif;
    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const nama = URUTAN_ROTASI[i];
      const jalur = this.#daftarJalur.get(nama);
      const statusLampu = this.#pengendaliAktif.getStatusLampu(nama);
      const statusSebelum = this.#statusLampuSebelum[nama];

      // Masuk ke fase MERAH -> mulai timer durasi merah
      if (statusSebelum !== 'MERAH' && statusLampu === 'MERAH') {
        this.#waktuMerahMulai[nama] = this.#waktuSimulasi;
      }

      // Keluar dari fase MERAH -> simpan durasi fase merah yang selesai
      if (statusSebelum === 'MERAH' && statusLampu === 'HIJAU') {
        const mulai = this.#waktuMerahMulai[nama];
        if (mulai !== null) {
          const durasiMerah = Math.max(0, this.#waktuSimulasi - mulai);
          this.#totalDurasiMerahSelesai[nama] += durasiMerah;
          this.#jumlahFaseMerahSelesai[nama] += 1;
        }
        this.#waktuMerahMulai[nama] = null;
      }

      this.#statusLampuSebelum[nama] = statusLampu;

      // Efisiensi hijau: lengan hijau tapi tidak ada kendaraan menunggu/melintas ke garis stop
      if (statusLampu === 'HIJAU') {
        const totalSmp = jalur.hitungTotalSmpSensor();
        const panjangAntrean = jalur.hitungPanjangAntrean();
        if (totalSmp <= 0 && panjangAntrean <= 0) {
          this.#hijauTerbuang += delta;
        }
      }
    }

    // Efisiensi hijau dihitung hanya saat simulasi berjalan
    if (!this.#sedangBerjalan) {
      this.#hijauTerbuang = 0;
    }

    // Siklus: naik setiap kali jalur aktif HIJAU berganti (1 pergantian lengan).
    // Tidak di-reset dalam satu sesi, hanya saat tombol Reset ditekan.
    let aktifBaru = null;
    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const nama = URUTAN_ROTASI[i];
      if (this.#pengendaliAktif.getStatusLampu(nama) === 'HIJAU' &&
        this.#pengendaliAktif.statusFase !== STATUS_LAMPU.ALL_RED) {
        aktifBaru = nama;
      }
    }

    if (aktifBaru !== null) {
      if (this.#jalurAktifSebelum !== null && aktifBaru !== this.#jalurAktifSebelum) {
        this.#totalSiklus += 1;
      }
      this.#jalurAktifSebelum = aktifBaru;
    }

    // 6. Sinkronisasi pelacak ambulans & pencatatan waktu respons darurat
    this.#perbaruiPelacakAmbulans();

    // Puncak antrean
    if (totalAntreanSaatIni > this.#puncakAntreanKend) {
      this.#puncakAntreanKend = totalAntreanSaatIni;
    }
    const totalSmpAktif = totalSmpAntreanSaatIni;
    if (totalSmpAktif > this.#puncakAntreanSmp) {
      this.#puncakAntreanSmp = totalSmpAktif;
    }

    // Sampel sparkline: 1 sampel per 1 detik simulasi
    this.#smpSampelTimer += this.#sedangBerjalan ? delta : 0;
    if (this.#smpSampelTimer >= 1 && this.#sedangBerjalan) {
      const sampel = Math.floor(this.#smpSampelTimer);
      this.#smpSampelTimer -= sampel;
      for (let s = 0; s < sampel; s += 1) {
        this.#riwayatSmp60.push(totalSmpAktif);
        this.#riwayatAntreanKend60.push(totalAntreanSaatIni);
        if (this.#riwayatSmp60.length > 60) {
          this.#riwayatSmp60.shift();
          this.#riwayatAntreanKend60.shift();
        }
        this.#riwayatTrenSesi.push({
          waktu_detik: bulatkan(this.#waktuSimulasi, 2),
          antrean_smp: bulatkan(totalSmpAktif, 2),
          antrean_kend: totalAntreanSaatIni,
        });
      }
    }

    return this.ambilMetrikLangsung();
  }

  #loop(timestamp) {
    if (!this.#sedangBerjalan) {
      return;
    }

    // Jeda render saat tab tidak terlihat agar tidak memakai CPU/GPU sebentar.
    if (typeof document !== 'undefined' && document.hidden) {
      this.#lastTimestamp = null;
      this.#rafId = requestAnimationFrame((ts) => this.#loop(ts));
      return;
    }

    if (this.#lastTimestamp === null) {
      this.#lastTimestamp = timestamp;
    }

    const dtNyata = Math.max(0, (timestamp - this.#lastTimestamp) / 1000);
    this.#lastTimestamp = timestamp;

    const dtTerbatas = Math.min(dtNyata, KINEMATIKA.MAX_DELTA_TIME);
    let sisaDtSkala = dtTerbatas * this.#timeScale;

    const tandaSebelum = this.#buatTandaStatusSinyal();
    const jumlahLogSebelum = this.#logDarurat.length;

    // Sub-stepping agar setiap tick update(step) selalu <= MAX_DELTA_TIME meskipun timeScale > 1
    while (sisaDtSkala > 1e-6) {
      const langkah = Math.min(sisaDtSkala, KINEMATIKA.MAX_DELTA_TIME);
      this.update(langkah);
      sisaDtSkala -= langkah;
    }

    this.#renderSatuFrame();

    const tandaSesudah = this.#buatTandaStatusSinyal();
    const adaEventPenting =
      tandaSebelum !== tandaSesudah || this.#logDarurat.length !== jumlahLogSebelum;

    this.#akumulatorUI += dtTerbatas;
    if (adaEventPenting || this.#akumulatorUI >= this.#intervalUpdateUI) {
      this.#akumulatorUI = 0;
      this.#notifikasiUI();
    }

    if (this.#sedangBerjalan && typeof requestAnimationFrame === 'function') {
      this.#rafId = requestAnimationFrame((tsBerikutnya) => this.#loop(tsBerikutnya));
    }
  }

  // ==================== PENGAMBILAN STATE RENDER, TELEMETRI & PAYLOAD DB ====================

  /**
   * Mengembalikan instance JalurSimulasi untuk satu lengan tertentu.
   *
   * @param {'UTARA'|'TIMUR'|'SELATAN'|'BARAT'} jalur
   * @returns {JalurSimulasi|null}
   */
  ambilJalur(jalur) {
    const namaValid = normalisasiNamaJalur(jalur);
    return namaValid ? this.#daftarJalur.get(namaValid) || null : null;
  }

  /**
   * Mengembalikan konfigurasi parameter arus aktif keempat lengan (untuk sinkronisasi slider UI).
   *
   * @returns {Record<string, { spawnRate: number, spawnAktif: boolean, distribusiKendaraan: Object, distribusiArah: Object }>}
   */
  ambilParameterSemuaJalur() {
    const hasil = {};
    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const nama = URUTAN_ROTASI[i];
      hasil[nama] = this.#daftarJalur.get(nama).parameter;
    }
    return hasil;
  }

  /**
   * Menyusun snapshot render lengkap untuk RendererKanvas.js (lampu SUMO, balon hitung mundur,
   * seluruh kendaraan lintas lengan, status zona sensor SMP, dan indikator darurat).
   *
   * @returns {Object}
   */
  ambilStateRender() {
    const statusLampu = {};
    const infoJalur = {};
    const petaJalur = {};
    const semuaKendaraan = [];

    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const nama = URUTAN_ROTASI[i];
      const jalur = this.#daftarJalur.get(nama);
      const daftarKendaraan = jalur.getDaftarKendaraan();
      const daftarAmbulans = jalur.getAmbulansAktif();
      const ambulansMenyeberang = daftarAmbulans.some(
        (amb) => amb.faseLintasan === 'MENYEBERANG_BEZIER',
      );
      const statusEfektif = this.#pengendaliAktif.getStatusLampu(nama);
      const aktif =
        nama === this.#pengendaliAktif.jalurAktif &&
        this.#pengendaliAktif.statusFase !== STATUS_LAMPU.ALL_RED;
      const sisaWaktu = aktif ? bulatkan(this.#pengendaliAktif.sisaWaktu, 2) : 0;
      const sedangHold = aktif && this.#pengendaliAktif.sedangHold;
      let merahBerjalan = 0;
      if (
        statusEfektif === STATUS_LAMPU.MERAH &&
        this.#statusLampuSebelum[nama] === 'MERAH' &&
        this.#waktuMerahMulai[nama] !== null
      ) {
        merahBerjalan = bulatkan(Math.max(0, this.#waktuSimulasi - this.#waktuMerahMulai[nama]), 2);
      }
      const arahDiizinkan = [...this.#pengendaliAktif.getArahDiizinkan(nama)];
      const totalSmp = jalur.hitungTotalSmpSensor();
      const smpPerSubLajur = jalur.hitungSmpPerSubLajur();
      const panjangAntrean = jalur.hitungPanjangAntrean();

      statusLampu[nama] = {
        jalur: nama,
        status: statusEfektif,
        statusLampu: statusEfektif,
        aktif,
        sisaWaktu,
        merahBerjalan,
        isHold: sedangHold,
        sedangHold,
        arahDiizinkan,
        durasiHijauTerakhir: bulatkan(jalur.durasiHijauTerakhir, 2),
        totalSmp,
        smpPerSubLajur,
        panjangAntrean,
        antreanAktif: jalur.hitungAntreanAktif(),
        adaAmbulans: daftarAmbulans.length > 0,
        ambulansMenyeberang,
      };

      infoJalur[nama] = jalur.infoDebug();
      petaJalur[nama] = jalur;
      semuaKendaraan.push(...daftarKendaraan);
    }

    const infoPengendali = this.#pengendaliAktif.infoDebug();

    return {
      waktuSimulasi: bulatkan(this.#waktuSimulasi, 2),
      sedangBerjalan: this.#sedangBerjalan,
      modeKontrol: this.#modeKontrol,
      skenarioAktif: this.#skenarioAktif,
      namaSkenarioAktif: this.namaSkenarioAktif,
      dimensiKanvas: DIMENSI_KANVAS,
      geometriLengan: GEOMETRI_LENGAN,
      statusLampu,
      lampu: statusLampu,
      kendaraan: semuaKendaraan,
      daftarJalur: this.#daftarJalur,
      jalur: petaJalur,
      infoJalur,
      pengendali: infoPengendali,
      darurat: {
        aktif: infoPengendali.modeDaruratAktif,
        sedangHold: infoPengendali.sedangHold,
        ambulansDiprioritaskan: infoPengendali.ambulansDiprioritaskan,
        antreanDarurat: infoPengendali.antreanDarurat,
        sisaCooldown: bulatkan(this.#cooldownAmbulans, 2),
      },
    };
  }

  /**
   * Menghitung dan mengembalikan seluruh metrik performa langsung untuk PengelolaUI.js.
   *
   * @returns {Object}
   */
  ambilMetrikLangsung() {
    let panjangAntreanSaatIni = 0;
    let totalAntreanMendekat = 0;
    let totalKendaraanAktif = 0;
    let totalSmpAktif = 0;
    const perJalur = {};
    const statusPerJalur = [];

    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const nama = URUTAN_ROTASI[i];
      const jalur = this.#daftarJalur.get(nama);
      const daftarAmbulans = jalur.getAmbulansAktif();
      const ambulansMenyeberang = daftarAmbulans.some(
        (amb) => amb.faseLintasan === 'MENYEBERANG_BEZIER',
      );
      const antrean = jalur.hitungRingkasanAntrean();
      const panjangAntrean = antrean.jumlah;
      const antreanAktif = jalur.hitungAntreanAktif();
      const totalSmp = antrean.smp;
      const jumlahKendaraanTotal = jalur.daftarKendaraan.length;
      const statusLampu = this.#pengendaliAktif.getStatusLampu(nama);
      const aktif =
        nama === this.#pengendaliAktif.jalurAktif &&
        this.#pengendaliAktif.statusFase !== STATUS_LAMPU.ALL_RED;
      const sisaWaktuLampu = aktif ? bulatkan(this.#pengendaliAktif.sisaWaktu, 2) : 0;
      const isHold = aktif && this.#pengendaliAktif.sedangHold;
      const arahDiizinkan = [...this.#pengendaliAktif.getArahDiizinkan(nama)];

      panjangAntreanSaatIni += panjangAntrean;
      totalAntreanMendekat += antreanAktif;
      totalKendaraanAktif += jumlahKendaraanTotal;
      totalSmpAktif += totalSmp;

      const ringkasan = {
        jalur: nama,
        namaJalur: nama,
        label: KONFIG_JALUR[nama].label,
        jumlahSubLajur: KONFIG_JALUR[nama].jumlahSubLajurMasuk,
        statusLampu,
        sisaWaktuLampu,
        isHold,
        sedangHold: isHold,
        arahDiizinkan,
        spawnRate: bulatkan(jalur.spawnRate, 2),
        distribusiKendaraan: jalur.distribusiKendaraan,
        distribusiArah: jalur.distribusiArah,
        jumlahAntrean: antrean.jumlah,
        panjangAntrean,
        totalSmp,
        smpPerSubLajur: jalur.hitungSmpPerSubLajur(),
        durasiHijauTerakhir: bulatkan(jalur.durasiHijauTerakhir, 2),
        adaAmbulans: daftarAmbulans.length > 0,
        ambulansMenyeberang,
      };

      perJalur[nama] = ringkasan;
      statusPerJalur.push(ringkasan);
    }

    const durasiDetik = bulatkan(this.#waktuSimulasi, 2);
    const pembagiWaktuTunggu = this.#totalKendaraanSelesai + totalAntreanMendekat;
    const rataWaktuTunggu =
      pembagiWaktuTunggu > 0
        ? bulatkan(this.#akumulasiWaktuTunggu / pembagiWaktuTunggu, 2)
        : 0;
    const rataPanjangAntrean =
      this.#waktuSimulasi > 0
        ? bulatkan(this.#akumulasiAntreanWaktu / this.#waktuSimulasi, 2)
        : 0;
    const throughputPerMenit =
      this.#waktuSimulasi > 0
        ? bulatkan((this.#totalKendaraanSelesai / this.#waktuSimulasi) * 60, 2)
        : 0;

    const ringkasanDarurat = this.#hitungRingkasanDarurat(false);
    const infoPengendali = this.#pengendaliAktif.infoDebug();
    const debug = infoPengendali || {};

    const merahBerjalan = {};
    const merahRata = {};
    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const nama = URUTAN_ROTASI[i];
      let detikBerjalan = 0;
      if (this.#statusLampuSebelum[nama] === 'MERAH') {
        const mulai = this.#waktuMerahMulai[nama];
        if (mulai !== null) {
          detikBerjalan = Math.max(0, this.#waktuSimulasi - mulai);
        }
      }
      merahBerjalan[nama] = bulatkan(detikBerjalan, 2);
      merahRata[nama] =
        this.#jumlahFaseMerahSelesai[nama] > 0
          ? bulatkan(this.#totalDurasiMerahSelesai[nama] / this.#jumlahFaseMerahSelesai[nama], 2)
          : null;
    }

    return {
      // Status operasional & konfigurasi aktif
      sedangBerjalan: this.#sedangBerjalan,
      isBerjalan: this.#sedangBerjalan,
      timeScale: this.#timeScale,
      mode_kontrol: this.#modeKontrol,
      modeKontrol: this.#modeKontrol,
      nama_skenario: this.#skenarioAktif,
      skenarioAktif: this.#skenarioAktif,
      labelSkenario: this.namaSkenarioAktif,

      // Parameter laju per lengan
      laju_utara: bulatkan(this.#daftarJalur.get('UTARA').spawnRate, 2),
      laju_timur: bulatkan(this.#daftarJalur.get('TIMUR').spawnRate, 2),
      laju_selatan: bulatkan(this.#daftarJalur.get('SELATAN').spawnRate, 2),
      laju_barat: bulatkan(this.#daftarJalur.get('BARAT').spawnRate, 2),

      // Metrik inti (kontrak database & HUD)
      durasi_detik: durasiDetik,
      total_kendaraan_selesai: this.#totalKendaraanSelesai,
      total_kendaraan_keluar: this.#totalKendaraanKeluar,
      rata_waktu_tunggu: rataWaktuTunggu,
      rata_panjang_antrean: rataPanjangAntrean,
      throughput_per_menit: throughputPerMenit,
      jumlah_darurat: ringkasanDarurat.jumlah_darurat,
      rata_respon_darurat: ringkasanDarurat.rata_respon_darurat,

      // Metrik baru: lampu merah per lengan
      merah_berjalan_per_jalur: merahBerjalan,
      merah_rata_per_jalur: merahRata,
      lolos_per_jalur: this.#lolosPerJalur,
      tunggu_maks_per_jalur: this.#tungguMaksPerJalur,
      tunggu_terlama: this.#tungguTerlama,

      // Metrik baru: global & efisiensi lampu
      smp_per_menit: this.#waktuSimulasi > 0
        ? bulatkan((this.#totalSmpLolos / this.#waktuSimulasi) * 60, 2)
        : 0,
      puncak_antrean_kend: this.#puncakAntreanKend,
      puncak_antrean_smp: this.#puncakAntreanSmp,
      total_siklus: this.#totalSiklus,
      hijau_terbuang: bulatkan(this.#hijauTerbuang, 2),
      early_cut_off_count: this.#pengendaliAktif.infoDebug?.()?.jumlahEarlyCutOff ?? 0,
      starvation_guard_count: this.#pengendaliAktif.infoDebug?.()?.starvationGuardCount ?? 0,

      // Metrik baru: armada & darurat
      komposisi_lolos: { ...this.#komposisiLolos },
      total_lolos: this.#totalLolos,
      total_smp_lolos: bulatkan(this.#totalSmpLolos, 2),
      total_hold_count: this.#totalHoldCount,
      total_hold_detik: bulatkan(this.#totalHoldDetik, 2),
      riwayat_smp_60: [...this.#riwayatSmp60],
      riwayat_antrean_kend_60: [...this.#riwayatAntreanKend60],

      // Metrik seketika (live HUD)
      panjang_antrean_saat_ini: panjangAntreanSaatIni,
      total_antrean_mendekat: totalAntreanMendekat,
      total_antrean_aktif: panjangAntreanSaatIni,
      total_kendaraan_aktif: totalKendaraanAktif,
      total_smp_aktif: bulatkan(totalSmpAktif, 2),
      sisa_cooldown_ambulans: bulatkan(this.#cooldownAmbulans, 2),

      // Rincian pengendali, per lengan, dan darurat
      pengendali: infoPengendali,
      perJalur,
      statusPerJalur,
      darurat: {
        aktif: infoPengendali.modeDaruratAktif,
        sedangHold: infoPengendali.sedangHold,
        ambulansDiprioritaskan: infoPengendali.ambulansDiprioritaskan,
        antreanDarurat: infoPengendali.antreanDarurat,
        jumlahAktif: this.#pelacakAmbulans.size,
        jumlahSelesai: this.#logDarurat.length,
        sisaCooldown: bulatkan(this.#cooldownAmbulans, 2),
      },
      log_darurat: ringkasanDarurat.log_darurat,

      // Alias kompatibilitas v1.0
      waktuSimulasi: durasiDetik,
      awtDetik: rataWaktuTunggu,
      totalThroughput: this.#totalKendaraanSelesai,
      totalAntreanAktif: totalAntreanMendekat,
      avgResponsDarurat:
        ringkasanDarurat.jumlah_darurat > 0
          ? ringkasanDarurat.rata_respon_darurat
          : null,
      infoPengendali,
    };
  }

  /**
   * Alias kompatibilitas v1.0 untuk ambilMetrikLangsung().
   *
   * @returns {Object}
   */
  getSnapshotTelemetri() {
    return this.ambilMetrikLangsung();
  }

  /**
   * Menyusun payload sesi lengkap yang 100% sesuai kontrak validasi backend `POST /api/sesi.php`.
   *
   * @returns {{
   *   mode_kontrol: string,
   *   nama_skenario: string,
   *   laju_utara: number,
   *   laju_timur: number,
   *   laju_selatan: number,
   *   laju_barat: number,
   *   durasi_detik: number,
   *   total_kendaraan_selesai: number,
   *   rata_waktu_tunggu: number,
   *   rata_panjang_antrean: number,
   *   throughput_per_menit: number,
   *   jumlah_darurat: number,
   *   rata_respon_darurat: number,
   *   log_darurat: Array<{ jalur_asal: string, waktu_deteksi_detik: number, waktu_respon_detik: number }>
   * }}
   */
  ambilPayloadSesi() {
    const metrik = this.ambilMetrikLangsung();
    const ringkasanDaruratFinal = this.#hitungRingkasanDarurat(true);
    const durasiDetik = Number.isFinite(metrik.durasi_detik) ? metrik.durasi_detik : 0;
    const hijauTerbuangDetik = Number.isFinite(metrik.hijau_terbuang) ? metrik.hijau_terbuang : 0;
    const hijauTerbuangPersen = durasiDetik > 0
      ? bulatkan(Math.min(100, (hijauTerbuangDetik / durasiDetik) * 100), 2)
      : 0;

    const durasiKuning = this.#modeKontrol === MODE_KONTROL_VALID.RESPONSIF
      ? TIMER_LAMPU.RESPONSIF_KUNING
      : TIMER_LAMPU.STATIS_KUNING;

    const detailJalur = URUTAN_ROTASI.map((nama) => {
      const jalur = this.#daftarJalur.get(nama);
      const ringkasan = metrik.perJalur?.[nama] || {};
      return {
        jalur: nama,
        laju_kedatangan: bulatkan(jalur.spawnRate, 2),
        durasi_hijau_statis: this.#modeKontrol === MODE_KONTROL_VALID.STATIS
          ? bulatkan(this.#durasiHijauStatis, 2)
          : null,
        durasi_kuning: bulatkan(durasiKuning, 2),
        antrean_akhir_kend: Number.isFinite(ringkasan.jumlahAntrean) ? ringkasan.jumlahAntrean : 0,
        antrean_akhir_smp: Number.isFinite(ringkasan.totalSmp) ? bulatkan(ringkasan.totalSmp, 2) : 0,
        merah_jalan_akhir: Number.isFinite(metrik.merah_berjalan_per_jalur?.[nama])
          ? bulatkan(metrik.merah_berjalan_per_jalur[nama], 2)
          : 0,
        tunggu_rata_detik: null,
        tunggu_maks_detik: Number.isFinite(metrik.tunggu_maks_per_jalur?.[nama])
          ? bulatkan(metrik.tunggu_maks_per_jalur[nama], 2)
          : 0,
        total_selesai: Number.isFinite(metrik.lolos_per_jalur?.[nama])
          ? metrik.lolos_per_jalur[nama]
          : 0,
      };
    });

    const bobotArmada = {
      MOTOR: SPEK_KENDARAAN.MOTOR.bobotSmp,
      MOBIL: SPEK_KENDARAAN.MOBIL.bobotSmp,
      TRUK: SPEK_KENDARAAN.TRUK.bobotSmp,
      AMBULANS: SPEK_KENDARAAN.AMBULANS.bobotSmp,
    };
    const komposisiArmada = Object.keys(bobotArmada).map((jenis) => ({
      jenis_kendaraan: jenis,
      jumlah_kendaraan: Number(this.#komposisiLolos[jenis]) || 0,
      bobot_smp: bobotArmada[jenis],
    }));

    // Downsample tren antrean menjadi maksimal 120 titik merata
    const maksTitikTren = 120;
    const riwayatTrenEkspor = [...this.#riwayatTrenSesi];
    if (durasiDetik === 180) {
      const akhir = {
        waktu_detik: durasiDetik,
        antrean_kend: metrik.total_antrean_aktif,
        antrean_smp: metrik.total_smp_aktif,
      };
      if (riwayatTrenEkspor.at(-1)?.waktu_detik === durasiDetik) {
        riwayatTrenEkspor[riwayatTrenEkspor.length - 1] = akhir;
      } else {
        riwayatTrenEkspor.push(akhir);
      }
    }
    const totalTitik = riwayatTrenEkspor.length;
    let trenAntrean = [];
    if (totalTitik <= maksTitikTren) {
      trenAntrean = riwayatTrenEkspor.map((t) => ({ ...t }));
    } else {
      const langkah = (totalTitik - 1) / (maksTitikTren - 1);
      for (let i = 0; i < maksTitikTren; i += 1) {
        const idx = Math.round(i * langkah);
        trenAntrean.push({ ...riwayatTrenEkspor[idx] });
      }
    }

    return {
      mode_kontrol: this.#modeKontrol,
      strategi_responsif:
        this.#modeKontrol === MODE_KONTROL_VALID.RESPONSIF ? this.#strategiResponsif : null,
      nama_skenario: this.#skenarioAktif,
      laju_utara: bulatkan(this.#daftarJalur.get('UTARA').spawnRate, 2),
      laju_timur: bulatkan(this.#daftarJalur.get('TIMUR').spawnRate, 2),
      laju_selatan: bulatkan(this.#daftarJalur.get('SELATAN').spawnRate, 2),
      laju_barat: bulatkan(this.#daftarJalur.get('BARAT').spawnRate, 2),
      durasi_detik: durasiDetik,
      total_kendaraan_selesai: Number.isFinite(metrik.total_kendaraan_selesai) ? metrik.total_kendaraan_selesai : 0,
      rata_waktu_tunggu: Number.isFinite(metrik.rata_waktu_tunggu) ? metrik.rata_waktu_tunggu : 0,
      tunggu_terlama: Number.isFinite(metrik.tunggu_terlama) ? bulatkan(metrik.tunggu_terlama, 2) : 0,
      rata_panjang_antrean: Number.isFinite(metrik.rata_panjang_antrean) ? metrik.rata_panjang_antrean : 0,
      throughput_per_menit: Number.isFinite(metrik.throughput_per_menit) ? metrik.throughput_per_menit : 0,
      antrean_aktif_akhir: Number.isFinite(metrik.total_antrean_aktif) ? metrik.total_antrean_aktif : 0,
      antrean_aktif_smp_akhir: Number.isFinite(metrik.total_smp_aktif) ? bulatkan(metrik.total_smp_aktif, 2) : 0,
      puncak_antrean_kend: Number.isFinite(metrik.puncak_antrean_kend) ? metrik.puncak_antrean_kend : 0,
      puncak_antrean_smp: Number.isFinite(metrik.puncak_antrean_smp) ? bulatkan(metrik.puncak_antrean_smp, 2) : 0,
      hijau_terbuang_detik: hijauTerbuangDetik,
      hijau_terbuang_persen: hijauTerbuangPersen,
      jumlah_early_cutoff: Number.isFinite(metrik.early_cut_off_count) ? metrik.early_cut_off_count : 0,
      jumlah_starvation_guard: Number.isFinite(metrik.starvation_guard_count) ? metrik.starvation_guard_count : 0,
      detail_jalur: detailJalur,
      komposisi_armada: komposisiArmada,
      tren_antrean: trenAntrean,
      jumlah_darurat: Number.isFinite(ringkasanDaruratFinal.jumlah_darurat) ? ringkasanDaruratFinal.jumlah_darurat : 0,
      rata_respon_darurat: ringkasanDaruratFinal.rata_respon_darurat !== null && ringkasanDaruratFinal.rata_respon_darurat !== undefined ? ringkasanDaruratFinal.rata_respon_darurat : null,
      log_darurat: Array.isArray(ringkasanDaruratFinal.log_darurat) ? ringkasanDaruratFinal.log_darurat : [],
    };
  }

  /**
   * Alias kompatibilitas v1.0 untuk ambilPayloadSesi().
   *
   * @returns {Object}
   */
  eksporPayloadSesi() {
    return this.ambilPayloadSesi();
  }

  // ==================== HELPER INTERNAL (PRIVATE) ====================

  #buatInstancePengendali(mode) {
    if (mode === MODE_KONTROL_VALID.RESPONSIF) {
      this.#pengendaliResponsif.aturStrategi(this.#strategiResponsif);
      return this.#pengendaliResponsif;
    }
    return new PengendaliStatis({ durasiHijau: this.#durasiHijauStatis });
  }

  #clampTimeScale(skala) {
    const angka = Number(skala);
    if (!Number.isFinite(angka) || angka <= 0) {
      return 1;
    }
    return Math.max(0.25, Math.min(4, angka));
  }

  #terapkanKonfigurasiSkenarioInternal(idSkenario) {
    const mentah = String(idSkenario || '').trim().toUpperCase();
    const idTerpetakan = SKENARIO_KAMPUS[mentah]
      ? mentah
      : ALIAS_SKENARIO[mentah] || null;

    if (!idTerpetakan || !SKENARIO_KAMPUS[idTerpetakan]) {
      return false;
    }

    const skenario = SKENARIO_KAMPUS[idTerpetakan];
    this.#skenarioAktif = idTerpetakan;

    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const nama = URUTAN_ROTASI[i];
      const jalur = this.#daftarJalur.get(nama);
      jalur.terapkanSkenario(skenario);
    }

    return true;
  }

  /**
   * Mengumpulkan data sensor tiap lengan (agregasi SMP, deteksi ambulans, dan status
   * ambulans yang masih melintasi kotak simpang Bezier untuk mendukung fase Hold).
   *
   * @returns {Record<string, Object>}
   */
  #kumpulkanDataSensorJalur() {
    const dataJalur = {};

    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const nama = URUTAN_ROTASI[i];
      const jalur = this.#daftarJalur.get(nama);
      const daftarKendaraan = jalur.getDaftarKendaraan();
      const daftarAmbulans = jalur.getAmbulansAktif();
      const smp = jalur.hitungTotalSmpSensor();
      const adaAmbulans = daftarAmbulans.length > 0;
      const ambulansMenyeberang = daftarAmbulans.some(
        (amb) => amb.faseLintasan === 'MENYEBERANG_BEZIER',
      );
      const ambulansMendekat = daftarAmbulans.some(
        (amb) => amb.faseLintasan === 'MENDEKAT',
      );

      dataJalur[nama] = {
        nama,
        jalur: nama,
        smp,
        totalSmp: smp,
        smpSensor: smp,
        adaAmbulans,
        ambulansMenyeberang,
        ambulansMendekat,
        jumlahKendaraanSensor: jalur.getKendaraanDiSensor().length,
        jumlahAntrean: jalur.hitungPanjangAntrean(),
        daftarKendaraan,
        ambulans: daftarAmbulans,
        getDaftarKendaraan: () => daftarKendaraan,
        getAmbulansAktif: () => daftarAmbulans,
        hitungTotalSmpSensor: () => smp,
        setStatusLampu: (...args) => jalur.setStatusLampu(...args),
      };
    }

    return dataJalur;
  }

  #sinkronkanStatusLampuKeJalur() {
    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const nama = URUTAN_ROTASI[i];
      const jalur = this.#daftarJalur.get(nama);
      const statusEfektif = this.#pengendaliAktif.getStatusLampu(nama);
      const aktif =
        nama === this.#pengendaliAktif.jalurAktif &&
        this.#pengendaliAktif.statusFase !== STATUS_LAMPU.ALL_RED;
      const sisaWaktu = aktif ? this.#pengendaliAktif.sisaWaktu : 0;
      const sedangHold = aktif && this.#pengendaliAktif.sedangHold;
      const durasiHijau = aktif ? this.#pengendaliAktif.durasiHijauSaatIni : null;
      const arahDiizinkan = this.#pengendaliAktif.getArahDiizinkan(nama);

      jalur.setStatusLampu(
        statusEfektif,
        sisaWaktu,
        sedangHold,
        durasiHijau,
        arahDiizinkan,
      );
    }
  }

  #kumpulkanSemuaKendaraan() {
    const semua = [];
    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const jalur = this.#daftarJalur.get(URUTAN_ROTASI[i]);
      semua.push(...jalur.daftarKendaraan);
    }
    return semua;
  }

  #daftarkanPelacakAmbulans(ambulans, jalurAsal) {
    if (!ambulans) return;
    const id = ambulans.id ?? `${jalurAsal}-AMB-${this.#pelacakAmbulans.size + this.#logDarurat.length + 1}`;
    if (this.#pelacakAmbulans.has(id)) return;

    this.#pelacakAmbulans.set(id, {
      id,
      jalur_asal: jalurAsal,
      waktu_deteksi_detik: this.#waktuSimulasi,
      durasi_hold_detik: 0,
    });
  }

  #perbaruiPelacakAmbulans() {
    const idAktifSaatIni = new Set();

    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const nama = URUTAN_ROTASI[i];
      const jalur = this.#daftarJalur.get(nama);
      const daftarAmbulans = jalur.getAmbulansAktif();

      for (let j = 0; j < daftarAmbulans.length; j += 1) {
        const amb = daftarAmbulans[j];
        const id = amb.id ?? `${nama}-AMB-${j}`;
        idAktifSaatIni.add(id);

        if (!this.#pelacakAmbulans.has(id)) {
          this.#daftarkanPelacakAmbulans(amb, amb.jalur || nama);
        }
      }
    }

    // Finalisasi ambulans yang telah selesai melintasi kotak simpang (fase MENINGGALKAN / keluar layar)
    this.#pelacakAmbulans.forEach((entri, id) => {
      if (!idAktifSaatIni.has(id)) {
        const durasiRespon = Math.max(0.01, this.#waktuSimulasi - entri.waktu_deteksi_detik);
        this.#logDarurat.push({
          jalur_asal: entri.jalur_asal,
          waktu_deteksi_detik: bulatkan(entri.waktu_deteksi_detik, 2),
          waktu_respon_detik: bulatkan(durasiRespon, 2),
          durasi_hold_detik: entri.durasi_hold_detik > 0 ? Math.max(0.01, bulatkan(entri.durasi_hold_detik, 2)) : null,
        });
        this.#pelacakAmbulans.delete(id);
      }
    });
  }

  /**
   * Menghitung ringkasan kejadian darurat dan rata-rata waktu responsnya.
   *
   * @param {boolean} sertakanYangMasihBerjalan - Jika true (saat ekspor payload sesi),
   *   ambulans yang masih melintas tetap disertakan dengan waktu respons berjalan.
   * @returns {{ jumlah_darurat: number, rata_respon_darurat: number|null, log_darurat: Array<Object> }}
   */
  #hitungRingkasanDarurat(sertakanYangMasihBerjalan = false) {
    const daftarLog = this.#logDarurat.map((item) => ({
      jalur_asal: item.jalur_asal,
      waktu_deteksi_detik: bulatkan(item.waktu_deteksi_detik, 2),
      waktu_respon_detik: bulatkan(item.waktu_respon_detik, 2),
      durasi_hold_detik: item.durasi_hold_detik ?? null,
    }));

    if (sertakanYangMasihBerjalan && this.#pelacakAmbulans.size > 0) {
      this.#pelacakAmbulans.forEach((entri) => {
        const durasiBerjalan = Math.max(0, this.#waktuSimulasi - entri.waktu_deteksi_detik);
        daftarLog.push({
          jalur_asal: entri.jalur_asal,
          waktu_deteksi_detik: bulatkan(entri.waktu_deteksi_detik, 2),
          waktu_respon_detik: bulatkan(durasiBerjalan, 2),
          durasi_hold_detik: entri.durasi_hold_detik > 0 ? Math.max(0.01, bulatkan(entri.durasi_hold_detik, 2)) : null,
        });
      });
    }

    const jumlahDarurat = daftarLog.length;
    const totalRespon = daftarLog.reduce((acc, item) => acc + item.waktu_respon_detik, 0);
    const rataResponDarurat = jumlahDarurat > 0 ? bulatkan(totalRespon / jumlahDarurat, 2) : null;

    return {
      jumlah_darurat: jumlahDarurat,
      rata_respon_darurat: rataResponDarurat,
      log_darurat: daftarLog,
    };
  }

  #buatTandaStatusSinyal() {
    return `${this.#pengendaliAktif.jalurAktif}|${this.#pengendaliAktif.statusFase}|${this.#pengendaliAktif.sedangHold ? 1 : 0}|${this.#pengendaliAktif.modeDaruratAktif ? 1 : 0}`;
  }

  #renderSatuFrame() {
    if (!this.#rendererKanvas || typeof this.#rendererKanvas.render !== 'function') {
      return;
    }

    const stateRender = this.ambilStateRender();

    // Kompatibel dengan RendererKanvas v2.0 render(stateRender) maupun v1.0 render(statusLajur, semuaKendaraan)
    if (this.#rendererKanvas.render.length >= 2) {
      this.#rendererKanvas.render(
        stateRender.statusLampu,
        stateRender.kendaraan,
        stateRender,
      );
    } else {
      this.#rendererKanvas.render(stateRender);
    }
  }

  #notifikasiUI() {
    if (!this.#onUpdateUI && !this.#onTickCallback) {
      return;
    }

    const metrik = this.ambilMetrikLangsung();
    this.#onUpdateUI?.(metrik);
    this.#onTickCallback?.(metrik);
  }
}

export default SimulasiEngine;
