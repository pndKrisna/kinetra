/**
 * RendererKanvas.js — Renderer visualisasi hybrid 2D gaya SUMO (L4) TrafficSense v2.0
 * Studi kasus: Simpang Empat Jl. Udayana – Plaza Undiksha – Gerbang Rektorat (Gde Manik)
 *
 * Urutan Lapisan Rendering (1600 x 900 px logis, HiDPI):
 * 1. Foto Satelit HD penuh ('assets/img/simpang-udayana-hd.png') dengan fallback hijau natural.
 * 2. Badan jalan luar berlapis tajam (lineJoin miter, miterLimit 10):
 *    trotoar abu-abu (#8e939b, tampak ~4.75 px), kereb putih tipis (#f1f5f9, tampak 1.75 px),
 *    dan aspal hitam pekat solid (#050505).
 * 3. Median tengah jalan berlubang (ctx.clip + redraw foto satelit HD) dengan kereb putih tipis
 *    (#f1f5f9, 1.8 px) saja tanpa trotoar abu-abu.
 * 4. Zebra cross utuh (bilah 3.5 px, jarak 3.5 px) memotong ujung median serta marka lajur
 *    (garis putus-putus putih sub-lajur dan garis kuning pemisah arah Selatan).
 * 5. Batang lampu lalu lintas gaya SUMO (5 px, HIJAU/KUNING/MERAH) lengkap dengan badge hitung
 *    mundur / 'HOLD', seluruh kendaraan aktif (kendaraan.gambar(ctx)), serta overlay modeDebug.
 */

import { URUTAN_ROTASI } from '../config/Konstanta.js';
import {
  BENTUK_JALAN,
  DIMENSI_KANVAS,
  GEOMETRI_LENGAN,
  KURVA_LINTASAN,
  hitungArahBezier,
  hitungTitikBezier,
} from '../config/GeometriSimpang.js';

const URL_PETA_SATELIT_DEFAULT = 'assets/img/simpang-udayana-hd.png';

const UKURAN_VISUAL = Object.freeze({
  TEBAL_STROKE_TROTOAR_LUAR: 24,
  TEBAL_STROKE_KEREB_LUAR: 3.5,
  TEBAL_KEREB_MEDIAN: 1.8,
  MITER_LIMIT_TROTOAR: 10,
  LEBAR_BILAH_ZEBRA: 3.5,
  JARAK_BILAH_ZEBRA: 3.5,
  TEBAL_BATANG_SINYAL: 6.5,
});

const WARNA_LAMPU = Object.freeze({
  HIJAU: Object.freeze({ r: 0x22, g: 0xc5, b: 0x5e }),
  KUNING: Object.freeze({ r: 0xf5, g: 0x9e, b: 0x0b }),
  MERAH: Object.freeze({ r: 0xef, g: 0x44, b: 0x44 }),
});

const WARNA_BALON = Object.freeze({
  HIJAU: Object.freeze({
    bg: Object.freeze({ r: 0x16, g: 0xa3, b: 0x4a }),
    teks: Object.freeze({ r: 0xff, g: 0xff, b: 0xff }),
  }),
  HOLD: Object.freeze({
    bg: Object.freeze({ r: 0xd9, g: 0x77, b: 0x06 }),
    teks: Object.freeze({ r: 0xff, g: 0xff, b: 0xff }),
  }),
  KUNING: Object.freeze({
    bg: Object.freeze({ r: 0xf5, g: 0x9e, b: 0x0b }),
    teks: Object.freeze({ r: 0x0f, g: 0x17, b: 0x2a }),
  }),
  MERAH: Object.freeze({
    bg: Object.freeze({ r: 0xef, g: 0x44, b: 0x44 }),
    teks: Object.freeze({ r: 0xff, g: 0xff, b: 0xff }),
  }),
});

const STATUS_GAMBAR = Object.freeze({
  MEMUAT: 'MEMUAT',
  SIAP: 'SIAP',
  GAGAL: 'GAGAL',
});

const PALET_VISUAL = Object.freeze({
  FALLBACK_HIJAU_ATAS: '#5d7c4f',
  FALLBACK_HIJAU_BAWAH: '#4a683e',
  FALLBACK_TAMAN_MEDIAN: '#4f7343',

  ASPAL_PEKAT: '#050505',
  TROTOAR_ABU: '#8e939b',
  KEREB_PUTIH: '#f1f5f9',

  ZEBRA_PUTIH: '#ffffff',
  MARKA_PUTUS_PUTIH: '#f1f5f9',
  MARKA_KUNING: '#facc15',

  LAMPU: Object.freeze({
    MERAH: Object.freeze({
      warna: '#ef4444',
      inti: 'rgba(255, 232, 232, 0.58)',
      glow: 'rgba(239, 68, 68, 0.72)',
    }),
    KUNING: Object.freeze({
      warna: '#facc15',
      inti: 'rgba(255, 251, 224, 0.62)',
      glow: 'rgba(250, 204, 21, 0.72)',
    }),
    HIJAU: Object.freeze({
      warna: '#22c55e',
      inti: 'rgba(232, 255, 240, 0.58)',
      glow: 'rgba(34, 197, 94, 0.72)',
    }),
  }),

  DEBUG: Object.freeze({
    LURUS: '#38bdf8',
    BELOK_KIRI: '#34d399',
    BELOK_KANAN: '#fbbf24',
    SENSOR_ISI: 'rgba(56, 189, 248, 0.18)',
    SENSOR_GARIS: 'rgba(56, 189, 248, 0.90)',
    SENSOR_DARURAT_ISI: 'rgba(239, 68, 68, 0.24)',
    SENSOR_DARURAT_GARIS: 'rgba(248, 113, 113, 0.95)',
  }),
});

/**
 * RendererKanvas — Mengelola rendering hybrid citra satelit HD + vektor SUMO Canvas 2D
 * untuk TrafficSense v2.0 pada sistem koordinat logis 1600 x 900 px.
 */
export class RendererKanvas {
  #kanvas;
  #ctx;
  #autoResize;
  #modeDebug;
  #urlPetaSatelit;

  #gambarSatelit;
  #statusGambarLatar;

  #lebarTampil;
  #tinggiTampil;
  #dpr;
  #skalaTampil;
  #skala;
  #offsetX;
  #offsetY;

  #pernahRender;
  #stateTerakhir;
  #onResizeHandler;
  #resizeObserver;

  #waktuAnimasiTerakhir = 0;
  #animasiBar = new Map();
  #animasiBalon = new Map();

  #kanvasStatis;
  #ctxStatis;
  #statisKotor = true;

  /**
   * @param {HTMLCanvasElement|CanvasRenderingContext2D} elemenKanvas
   * @param {Object} [opsi={}]
   * @param {boolean} [opsi.autoResize=true] - Otomatis menyesuaikan skala HiDPI saat kontainer berubah
   * @param {boolean} [opsi.modeDebug=false] - Tampilkan 15 kurva Bezier & 4 zona sensor SMP
   * @param {string} [opsi.urlPetaSatelit='assets/img/simpang-udayana-hd.png'] - Path foto satelit HD
   * @param {string} [opsi.srcPetaSatelit] - Alias opsional untuk urlPetaSatelit
   */
  constructor(elemenKanvas, opsi = {}) {
    if (
      typeof CanvasRenderingContext2D !== 'undefined' &&
      elemenKanvas instanceof CanvasRenderingContext2D
    ) {
      this.#ctx = elemenKanvas;
      this.#kanvas = elemenKanvas.canvas;
    } else if (elemenKanvas && typeof elemenKanvas.getContext === 'function') {
      this.#kanvas = elemenKanvas;
      this.#ctx = elemenKanvas.getContext('2d');
    } else {
      throw new Error(
        'RendererKanvas membutuhkan elemen <canvas> atau CanvasRenderingContext2D yang valid.',
      );
    }

    this.#autoResize = opsi.autoResize !== false;
    this.#modeDebug = opsi.modeDebug === true;
    this.#urlPetaSatelit =
      opsi.urlPetaSatelit || opsi.srcPetaSatelit || URL_PETA_SATELIT_DEFAULT;

    this.#gambarSatelit = null;
    this.#statusGambarLatar = STATUS_GAMBAR.MEMUAT;

    this.#lebarTampil = DIMENSI_KANVAS.LEBAR;
    this.#tinggiTampil = DIMENSI_KANVAS.TINGGI;
    this.#dpr = 1;
    this.#skalaTampil = 1;

    this.#pernahRender = false;
    this.#stateTerakhir = null;
    this.#resizeObserver = null;

    this.#onResizeHandler = () => {
      this.sesuaikanUkuran();
      this.#renderUlangJikaAdaState();
    };

    this.sesuaikanUkuran();
    this.#pasangListenerUkuran();
    this.#muatGambarSatelit();
  }

  // ==================== GETTER PUBLIK ====================

  get kanvas() {
    return this.#kanvas;
  }

  get ctx() {
    return this.#ctx;
  }

  get modeDebug() {
    return this.#modeDebug;
  }

  get statusGambarLatar() {
    return this.#statusGambarLatar;
  }

  get dimensiLogis() {
    return DIMENSI_KANVAS;
  }

  get skalaTampil() {
    return this.#skalaTampil;
  }

  get dpr() {
    return this.#dpr;
  }

  // ==================== KONTROL DEBUG, UKURAN & SIKLUS HIDUP ====================

  /**
   * Mengaktifkan atau menonaktifkan mode debug (15 kurva Bezier & 4 zona sensor SMP).
   *
   * @param {boolean} aktif
   * @returns {boolean}
   */
  aturModeDebug(aktif) {
    this.#modeDebug = Boolean(aktif);
    this.#renderUlangJikaAdaState();
    return this.#modeDebug;
  }

  /**
   * Membalik status mode debug saat ini.
   *
   * @returns {boolean}
   */
  toggleDebug() {
    return this.aturModeDebug(!this.#modeDebug);
  }

  /**
   * Menyesuaikan ukuran tampilan kanvas terhadap kontainer secara responsif (rasio 16:9)
   * sambil mempertahankan resolusi internal HiDPI (devicePixelRatio) untuk koordinat logis 1600 x 900.
   *
   * @param {number} [lebarTarget]
   * @param {number} [tinggiTarget]
   * @returns {{ lebar: number, tinggi: number, dpr: number, skala: number }}
   */
  sesuaikanUkuran(lebarTarget, tinggiTarget) {
    const lebarLogis = DIMENSI_KANVAS.LEBAR;
    const tinggiLogis = DIMENSI_KANVAS.TINGGI;
    const dpr =
      typeof window !== 'undefined'
        ? Math.max(1, Math.min(1.5, window.devicePixelRatio || 1))
        : 1;

    const lebarWadah =
      typeof lebarTarget === 'number' && lebarTarget > 0
        ? lebarTarget
        : typeof window !== 'undefined' && window.innerWidth > 0
          ? window.innerWidth
          : lebarLogis;
    const tinggiWadah =
      typeof tinggiTarget === 'number' && tinggiTarget > 0
        ? tinggiTarget
        : typeof window !== 'undefined' && window.innerHeight > 0
          ? window.innerHeight
          : tinggiLogis;

    // Cover-fit: ruang logis 1600 x 900 selalu menutupi penuh kontainer di tengah layar
    const skala = Math.max(lebarWadah / lebarLogis, tinggiWadah / tinggiLogis);
    this.#skala = Math.max(0.1, skala);
    this.#offsetX = (lebarWadah - lebarLogis * this.#skala) / 2;
    this.#offsetY = (tinggiWadah - tinggiLogis * this.#skala) / 2;

    this.#lebarTampil = lebarLogis;
    this.#tinggiTampil = tinggiLogis;
    this.#dpr = dpr;
    this.#skalaTampil = this.#skala;

    const lebarBuffer = Math.round(lebarWadah * dpr);
    const tinggiBuffer = Math.round(tinggiWadah * dpr);

    if (this.#kanvas.width !== lebarBuffer) {
      this.#kanvas.width = lebarBuffer;
    }
    if (this.#kanvas.height !== tinggiBuffer) {
      this.#kanvas.height = tinggiBuffer;
    }

    this.#kanvas.style.width = '100%';
    this.#kanvas.style.height = '100%';
    this.#kanvas.style.display = 'block';

    const dprStatis = Math.max(1, Math.min(1.5, window.devicePixelRatio || 1));
    const lebarStatis = Math.round(lebarLogis * dprStatis);
    const tinggiStatis = Math.round(tinggiLogis * dprStatis);
    if (
      !this.#kanvasStatis ||
      this.#kanvasStatis.width !== lebarStatis ||
      this.#kanvasStatis.height !== tinggiStatis
    ) {
      this.#kanvasStatis = document.createElement('canvas');
      this.#kanvasStatis.width = lebarStatis;
      this.#kanvasStatis.height = tinggiStatis;
      this.#ctxStatis = this.#kanvasStatis.getContext('2d');
      this.#statisKotor = true;
    }

    return {
      lebar: this.#lebarTampil,
      tinggi: this.#tinggiTampil,
      dpr: this.#dpr,
      skala: this.#skala,
    };
  }

  /**
   * Alias kompatibilitas untuk sesuaikanUkuran(lebar, tinggi).
   *
   * @param {number} [lebar]
   * @param {number} [tinggi]
   */
  resize(lebar, tinggi) {
    return this.sesuaikanUkuran(lebar, tinggi);
  }

  /**
   * Mengonversi koordinat pointer layar (clientX, clientY) ke koordinat logis 1600 x 900 px.
   *
   * @param {number} clientX
   * @param {number} clientY
   * @returns {{ x: number, y: number }}
   */
  konversiKoordinatLayarKeLogis(clientX, clientY) {
    const rect = this.#kanvas.getBoundingClientRect();
    const skala = this.#skala || 1;

    const xLogis = ((clientX - rect.left - this.#offsetX) / skala) || 0;
    const yLogis = ((clientY - rect.top - this.#offsetY) / skala) || 0;

    return { x: xLogis, y: yLogis };
  }

  /**
   * Melepas seluruh listener dan observer saat renderer tidak lagi digunakan.
   */
  hancurkan() {
    if (typeof window !== 'undefined' && this.#onResizeHandler) {
      window.removeEventListener('resize', this.#onResizeHandler);
    }
    if (this.#resizeObserver) {
      this.#resizeObserver.disconnect();
      this.#resizeObserver = null;
    }
    this.#stateTerakhir = null;
  }

  /**
   * Alias kompatibilitas untuk hancurkan().
   */
  destroy() {
    this.hancurkan();
    if (this.#kanvasStatis) {
      this.#kanvasStatis.width = 0;
      this.#kanvasStatis.height = 0;
    }
    this.#kanvasStatis = null;
    this.#ctxStatis = null;
    this.#statisKotor = true;
  }

  // ==================== LAPISAN STATIS (CACHE OFFSCREEN) ====================

  #renderLapisanStatis() {
    const ctx = this.#ctxStatis;
    const dpr = this.#dpr;
    const { LEBAR, TINGGI } = DIMENSI_KANVAS;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, LEBAR * dpr, TINGGI * dpr);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // Lapisan 1: Foto Satelit HD Penuh (atau fallback hijau)
    this.#gambarLapisanSatelitPenuh(ctx);

    // Lapisan 2: Badan Jalan Hitam Pekat + Kereb Putih Tipis + Trotoar Abu-Abu
    this.#gambarLapisanAspalDanTrotoar(ctx);

    // Lapisan 3: Median Tengah Jalan (Potongan Foto Satelit HD + Kereb Putih Tipis Saja)
    this.#gambarLapisanMedianSatelit(ctx);

    // Lapisan 4: Zebra Cross & Marka Jalan
    this.#gambarMarkaPembagiArah(ctx);
    this.#gambarMarkaPutusSubLajur(ctx);
    this.#gambarZebraCross(ctx);

    ctx.restore();
  }

  // ==================== PIPELINE RENDER 5 LAPISAN ====================

  /**
   * Menggambar satu frame penuh ke kanvas logis 1600 x 900 px.
   * Mendukung format v2.0 `render(stateSimulasi)` maupun kompatibilitas `render(statusLajur, kendaraan)`.
   *
   * @param {Object|Array|Map} stateSimulasi
   * @param {Array<Object>|null} [daftarKendaraanOpsional=null]
   */
  render(stateSimulasi = {}, daftarKendaraanOpsional = null) {
    const state = this.#normalisasiStateRender(stateSimulasi, daftarKendaraanOpsional);
    this.#pernahRender = true;
    this.#stateTerakhir = state;

    const ctx = this.#ctx;
    const dpr = this.#dpr;
    const skalaRender = this.#skala * dpr;
    const tx = this.#offsetX * dpr;
    const ty = this.#offsetY * dpr;

    ctx.save();
    ctx.setTransform(skalaRender, 0, 0, skalaRender, tx, ty);
    ctx.clearRect(0, 0, DIMENSI_KANVAS.LEBAR, DIMENSI_KANVAS.TINGGI);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // Lapisan statis (satelit, aspal, trotoar, median, marka, zebra) digambar sekali
    // ke offscreen canvas dan dipakai ulang setiap frame.
    if (this.#statisKotor) {
      this.#renderLapisanStatis();
      this.#statisKotor = false;
    }
    ctx.drawImage(this.#kanvasStatis, 0, 0, DIMENSI_KANVAS.LEBAR, DIMENSI_KANVAS.TINGGI);

    // Lapisan 5: Batang Lampu SUMO (5 px) + Badge Hitung Mundur/HOLD & Merah Berjalan, Kendaraan & Overlay Debug
    this.#gambarSemuaSinyalSumo(ctx, state.petaLampu, state.simulasiAktifAtauDijeda);
    if (this.#modeDebug) {
      this.#gambarZonaSensorDebug(ctx, state.petaLampu);
    }
    this.#gambarSemuaKendaraan(ctx, state.kendaraan, state.petaLampu);
    if (this.#modeDebug) {
      this.#gambarKurvaBezierDebug(ctx);
      this.#gambarLabelDebugAtas(ctx, state.petaLampu);
    }

    ctx.restore();
  }

  // ==================== LAPISAN 1: FOTO SATELIT HD PENUH ====================

  #apakahSatelitSiap() {
    return (
      this.#statusGambarLatar === STATUS_GAMBAR.SIAP &&
      this.#gambarSatelit !== null &&
      this.#gambarSatelit.complete &&
      this.#gambarSatelit.naturalWidth > 0
    );
  }

  #muatGambarSatelit() {
    if (typeof Image === 'undefined') {
      this.#statusGambarLatar = STATUS_GAMBAR.GAGAL;
      return;
    }

    const img = new Image();
    img.decoding = 'async';

    img.onload = () => {
      this.#gambarSatelit = img;
      this.#statusGambarLatar = STATUS_GAMBAR.SIAP;
      this.#statisKotor = true;
      if (this.#pernahRender && this.#stateTerakhir) {
        this.render(this.#stateTerakhir);
      } else {
        this.render({});
      }
    };

    img.onerror = () => {
      this.#gambarSatelit = null;
      this.#statusGambarLatar = STATUS_GAMBAR.GAGAL;
      this.#statisKotor = true;
      if (this.#pernahRender && this.#stateTerakhir) {
        this.render(this.#stateTerakhir);
      } else {
        this.render({});
      }
    };

    this.#statusGambarLatar = STATUS_GAMBAR.MEMUAT;
    img.src = this.#urlPetaSatelit;
  }

  #gambarLapisanSatelitPenuh(ctx) {
    const { LEBAR, TINGGI } = DIMENSI_KANVAS;

    if (this.#apakahSatelitSiap()) {
      const img = this.#gambarSatelit;
      const skala = Math.max(LEBAR / img.naturalWidth, TINGGI / img.naturalHeight);
      const lebarGambar = img.naturalWidth * skala;
      const tinggiGambar = img.naturalHeight * skala;
      ctx.drawImage(img, (LEBAR - lebarGambar) / 2, (TINGGI - tinggiGambar) / 2, lebarGambar, tinggiGambar);
      return;
    }

    const grad = ctx.createLinearGradient(0, 0, LEBAR, TINGGI);
    grad.addColorStop(0, PALET_VISUAL.FALLBACK_HIJAU_ATAS);
    grad.addColorStop(1, PALET_VISUAL.FALLBACK_HIJAU_BAWAH);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, LEBAR, TINGGI);
  }

  // ==================== LAPISAN 2: ASPAL PEKAT + KEREB PUTIH + TROTOAR ABU ====================

  #gambarLapisanAspalDanTrotoar(ctx) {
    const titikAspal = BENTUK_JALAN?.poligonAspal || BENTUK_JALAN?.poligonBadanJalan;
    if (!Array.isArray(titikAspal) || titikAspal.length < 3) return;

    ctx.save();
    ctx.globalAlpha = 1.0;
    ctx.lineJoin = 'miter';
    ctx.miterLimit = UKURAN_VISUAL.MITER_LIMIT_TROTOAR;

    this.#buatPathPoligon(ctx, titikAspal);

    // 1. Stroke luar trotoar abu-abu (24 px -> 12 px di luar tepi aspal, menyisakan ~10 px setelah kereb 3.5 px)
    ctx.strokeStyle = PALET_VISUAL.TROTOAR_ABU;
    ctx.lineWidth = UKURAN_VISUAL.TEBAL_STROKE_TROTOAR_LUAR;
    ctx.stroke();

    // 2. Stroke kereb putih tipis (3.5 px -> menyisakan 1.75 px menempel tepat di tepi luar aspal)
    ctx.strokeStyle = PALET_VISUAL.KEREB_PUTIH;
    ctx.lineWidth = UKURAN_VISUAL.TEBAL_STROKE_KEREB_LUAR;
    ctx.stroke();

    // 3. Isi aspal hitam pekat solid (#050505) memotong sisi dalam kedua stroke secara tajam
    ctx.fillStyle = PALET_VISUAL.ASPAL_PEKAT;
    ctx.fill();

    ctx.restore();
  }

  // ==================== LAPISAN 3: MEDIAN TENGAH (SATELIT ASLI + KEREB PUTIH TIPIS) ====================

  #gambarLapisanMedianSatelit(ctx) {
    const daftarMedian = Array.isArray(BENTUK_JALAN?.poligonMedian)
      ? BENTUK_JALAN.poligonMedian
      : [];
    if (daftarMedian.length === 0) return;

    const { LEBAR, TINGGI } = DIMENSI_KANVAS;
    const satelitSiap = this.#apakahSatelitSiap();

    for (let i = 0; i < daftarMedian.length; i += 1) {
      const median = daftarMedian[i];
      const titik = Array.isArray(median) ? median : median?.titik;
      if (!Array.isArray(titik) || titik.length < 3) continue;

      // 1. Klip area poligon/kapsul median lalu gambar ulang potongan foto satelit HD di dalamnya
      ctx.save();
      this.#buatPathPoligon(ctx, titik);
      ctx.clip();

      if (satelitSiap) {
        ctx.drawImage(this.#gambarSatelit, 0, 0, LEBAR, TINGGI);
      } else {
        ctx.fillStyle = PALET_VISUAL.FALLBACK_TAMAN_MEDIAN;
        ctx.fillRect(0, 0, LEBAR, TINGGI);
      }
      ctx.restore();

      // 2. Kereb putih tipis (#f1f5f9, 1.8 px) saja di keliling median tanpa trotoar abu-abu
      ctx.save();
      this.#buatPathPoligon(ctx, titik);
      ctx.strokeStyle = PALET_VISUAL.KEREB_PUTIH;
      ctx.lineWidth = UKURAN_VISUAL.TEBAL_KEREB_MEDIAN;
      ctx.lineJoin = 'miter';
      ctx.miterLimit = UKURAN_VISUAL.MITER_LIMIT_TROTOAR;
      ctx.stroke();
      ctx.restore();
    }
  }

  // ==================== LAPISAN 4: MARKA JALAN & ZEBRA CROSS MENEMBUS MEDIAN ====================

  #gambarMarkaPembagiArah(ctx) {
    const daftarGaris =
      BENTUK_JALAN?.markaPembagiArah ||
      BENTUK_JALAN?.markaJalan?.garisKuningTengah ||
      [];
    if (!Array.isArray(daftarGaris) || daftarGaris.length === 0) return;

    ctx.save();
    ctx.strokeStyle = PALET_VISUAL.MARKA_KUNING;
    ctx.lineWidth = 3;
    ctx.lineCap = 'butt';
    ctx.setLineDash([]);
    ctx.beginPath();

    for (let i = 0; i < daftarGaris.length; i += 1) {
      const g = daftarGaris[i];
      if (!g) continue;
      ctx.moveTo(g.x1, g.y1);
      ctx.lineTo(g.x2, g.y2);
    }

    ctx.stroke();
    ctx.restore();
  }

  #gambarMarkaPutusSubLajur(ctx) {
    const daftarGaris =
      BENTUK_JALAN?.markaPutusSubLajur ||
      BENTUK_JALAN?.markaJalan?.garisPutusPutus ||
      [];
    if (!Array.isArray(daftarGaris) || daftarGaris.length === 0) return;

    ctx.save();
    ctx.strokeStyle = PALET_VISUAL.MARKA_PUTUS_PUTIH;
    ctx.lineWidth = 2;
    ctx.lineCap = 'butt';
    ctx.setLineDash([12, 12]);
    ctx.beginPath();

    for (let i = 0; i < daftarGaris.length; i += 1) {
      const g = daftarGaris[i];
      if (!g) continue;
      ctx.moveTo(g.x1, g.y1);
      ctx.lineTo(g.x2, g.y2);
    }

    ctx.stroke();
    ctx.restore();
  }

  #gambarZebraCross(ctx) {
    const grupZebra = BENTUK_JALAN?.zebraCross;
    const pulauMedian = BENTUK_JALAN?.pulauMedian;
    if (!grupZebra || typeof grupZebra !== 'object') return;

    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const namaLengan = URUTAN_ROTASI[i];
      const daftarZebra = grupZebra[namaLengan];
      if (!Array.isArray(daftarZebra)) continue;

      for (let j = 0; j < daftarZebra.length; j += 1) {
        const z = daftarZebra[j];
        if (!z) continue;

        // Kotak batas zebra cross dalam koordinat kanvas (xMin, yMin, lebar, tinggi)
        let xMinAbs, yMinAbs, tx, ty, rotasi = 0;

        if (z.pusat && Number.isFinite(z.pusat.x) && Number.isFinite(z.pusat.y)) {
          tx = z.pusat.x;
          ty = z.pusat.y;
          if (z.sudut) rotasi = z.sudut;
          xMinAbs = z.pusat.x - z.lebar / 2;
          yMinAbs = z.pusat.y - z.tinggi / 2;
        } else if (Number.isFinite(z.x) && Number.isFinite(z.y)) {
          tx = z.x;
          ty = z.y;
          if (z.sudut) {
            tx += z.lebar / 2;
            ty += z.tinggi / 2;
            rotasi = z.sudut;
          }
          xMinAbs = z.x;
          yMinAbs = z.y;
        } else {
          continue;
        }

        ctx.save();
        ctx.translate(tx, ty);
        if (rotasi) ctx.rotate(rotasi);

        const xMin = xMinAbs - tx;
        const yMin = yMinAbs - ty;

        // Lapis 1 — Alas aspal hitam (#050505) menutup area bawah zebra cross
        ctx.fillStyle = PALET_VISUAL.ASPAL_PEKAT;
        ctx.fillRect(xMin, yMin, z.lebar, z.tinggi);

        // Lapis 2 — Garis kereb putih penutup potongan median (BARAT, TIMUR, UTARA)
        const m = pulauMedian && pulauMedian[namaLengan];
        if (m && !rotasi) {
          const mxLeft = m.x - tx;
          const mxRight = m.x + m.lebar - tx;
          const myTop = m.y - ty;
          const myBottom = m.y + m.tinggi - ty;

          let iris = false;
          if (namaLengan === 'UTARA') {
            iris = yMin < myBottom && yMin + z.tinggi > myTop;
          } else {
            iris = xMin < mxRight && xMin + z.lebar > mxLeft;
          }

          if (iris) {
            ctx.strokeStyle = PALET_VISUAL.KEREB_PUTIH;
            ctx.lineWidth = 2;
            ctx.lineCap = 'butt';
            ctx.beginPath();
            if (namaLengan === 'UTARA') {
              ctx.moveTo(mxLeft, yMin);
              ctx.lineTo(mxRight, yMin);
              ctx.moveTo(mxLeft, yMin + z.tinggi);
              ctx.lineTo(mxRight, yMin + z.tinggi);
            } else {
              ctx.moveTo(xMin, myTop);
              ctx.lineTo(xMin, myBottom);
              ctx.moveTo(xMin + z.lebar, myTop);
              ctx.lineTo(xMin + z.lebar, myBottom);
            }
            ctx.stroke();
          }
        }

        // Lapis 3 — Bilah putih zebra cross di terdepan
        ctx.fillStyle = PALET_VISUAL.ZEBRA_PUTIH;
        this.#gambarBilahZebraSumo(
          ctx,
          xMin,
          yMin,
          z.lebar,
          z.tinggi,
          z.orientasi,
        );

        ctx.restore();
      }
    }
  }

  /**
   * Menggambar bilah-bilah putih zebra cross gaya SUMO dengan lebar 3.5 px
   * dan jarak antar bilah 3.5 px, terpusat simetris selebar mulut lengan
   * sehingga melintas utuh memotong ujung kapsul median.
   */
  #gambarBilahZebraSumo(ctx, x, y, lebar, tinggi, orientasi) {
    const tebalBilah = UKURAN_VISUAL.LEBAR_BILAH_ZEBRA;
    const jarakBilah = UKURAN_VISUAL.JARAK_BILAH_ZEBRA;
    const langkah = tebalBilah + jarakBilah;

    if (orientasi === 'HORIZONTAL') {
      const jumlahBilah = Math.max(2, Math.floor((tinggi + jarakBilah) / langkah));
      const totalRentang = jumlahBilah * tebalBilah + (jumlahBilah - 1) * jarakBilah;
      const offsetY = y + (tinggi - totalRentang) / 2;

      for (let k = 0; k < jumlahBilah; k += 1) {
        ctx.fillRect(x, offsetY + k * langkah, lebar, tebalBilah);
      }
    } else {
      const jumlahBilah = Math.max(2, Math.floor((lebar + jarakBilah) / langkah));
      const totalRentang = jumlahBilah * tebalBilah + (jumlahBilah - 1) * jarakBilah;
      const offsetX = x + (lebar - totalRentang) / 2;

      for (let k = 0; k < jumlahBilah; k += 1) {
        ctx.fillRect(offsetX + k * langkah, y, tebalBilah, tinggi);
      }
    }
  }

  // ==================== LAPISAN 5: BATANG LAMPU SUMO (5 PX) & KENDARAAN ====================

  #gambarSemuaSinyalSumo(ctx, petaLampu, simulasiAktifAtauDijeda = false) {
    const sekarangMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dtDetik = this.#waktuAnimasiTerakhir === 0 ? 0 : (sekarangMs - this.#waktuAnimasiTerakhir) / 1000;
    const dt = Math.min(dtDetik, 0.05);
    this.#waktuAnimasiTerakhir = sekarangMs;

    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const namaLengan = URUTAN_ROTASI[i];
      const dataLampu = petaLampu.get(namaLengan) || {
        jalur: namaLengan,
        status: 'MERAH',
        sisaWaktu: 0,
        merahBerjalan: 0,
        isHold: false,
      };
      this.#gambarSinyalSatuLengan(ctx, namaLengan, dataLampu, dt, simulasiAktifAtauDijeda);
    }
  }

  #gambarSinyalSatuLengan(ctx, namaLengan, dataLampu, dt, simulasiAktifAtauDijeda = false) {
    const geometri = GEOMETRI_LENGAN[namaLengan];
    const konfigSinyal = geometri?.batangSinyal || geometri?.sinyalSumo;
    if (!konfigSinyal) return;

    const { status, sisaWaktu, merahBerjalan, isHold } = dataLampu;
    const terbuka = status === 'HIJAU';

    // Warna target berdasarkan status
    let warnaTarget;
    if (status === 'HIJAU') warnaTarget = WARNA_LAMPU.HIJAU;
    else if (status === 'KUNING') warnaTarget = WARNA_LAMPU.KUNING;
    else warnaTarget = WARNA_LAMPU.MERAH;

    const targetProgres = terbuka ? 0 : 1;

    let animasi = this.#animasiBar.get(namaLengan);
    if (!animasi) {
      animasi = {
        progres: targetProgres,
        warna: { r: warnaTarget.r, g: warnaTarget.g, b: warnaTarget.b },
        warnaMulai: null,
        warnaTarget: null,
        warnaT: 1,
      };
      this.#animasiBar.set(namaLengan, animasi);
    }

    // Interpolasi progres posisi (0 terbuka <-> 1 tertutup), durasi 320 ms, ease-in-out
    if (animasi.progres !== targetProgres) {
      const arah = targetProgres > animasi.progres ? 1 : -1;
      animasi.progres = Math.max(0, Math.min(1, animasi.progres + arah * (dt / 0.32)));
    }
    const e =
      animasi.progres < 0.5
        ? 2 * animasi.progres * animasi.progres
        : 1 - Math.pow(-2 * animasi.progres + 2, 2) / 2;

    // Interpolasi warna RGB, durasi 260 ms
    if (
      animasi.warnaTarget === null ||
      animasi.warnaTarget.r !== warnaTarget.r ||
      animasi.warnaTarget.g !== warnaTarget.g ||
      animasi.warnaTarget.b !== warnaTarget.b
    ) {
      animasi.warnaMulai = { r: animasi.warna.r, g: animasi.warna.g, b: animasi.warna.b };
      animasi.warnaTarget = { r: warnaTarget.r, g: warnaTarget.g, b: warnaTarget.b };
      animasi.warnaT = 0;
    }
    if (animasi.warnaT < 1) {
      animasi.warnaT = Math.min(1, animasi.warnaT + dt / 0.26);
      const tt = animasi.warnaT;
      animasi.warna.r =
        animasi.warnaMulai.r + (animasi.warnaTarget.r - animasi.warnaMulai.r) * tt;
      animasi.warna.g =
        animasi.warnaMulai.g + (animasi.warnaTarget.g - animasi.warnaMulai.g) * tt;
      animasi.warna.b =
        animasi.warnaMulai.b + (animasi.warnaTarget.b - animasi.warnaMulai.b) * tt;
    }

    const { r, g, b } = animasi.warna;

    // Titik poros = rata-rata pasangan ujung terdekat antara segmen terbuka & tertutup;
    // ujung lainnya menjadi ujung bebas masing-masing segmen (tidak ditebak +90/-90 derajat).
    const t = konfigSinyal.terbuka;
    const u = konfigSinyal.tertutup;
    const titikTerbuka = [
      { x: t.x1, y: t.y1 },
      { x: t.x2, y: t.y2 },
    ];
    const titikTutup = [
      { x: u.x1, y: u.y1 },
      { x: u.x2, y: u.y2 },
    ];
    let pasanTerdekat = { i: 0, j: 0 };
    let jarakTerdekat = Infinity;
    for (let i = 0; i < 2; i += 1) {
      for (let j = 0; j < 2; j += 1) {
        const jarak = Math.hypot(
          titikTerbuka[i].x - titikTutup[j].x,
          titikTerbuka[i].y - titikTutup[j].y,
        );
        if (jarak < jarakTerdekat) {
          jarakTerdekat = jarak;
          pasanTerdekat = { i, j };
        }
      }
    }
    const pivotX = (titikTerbuka[pasanTerdekat.i].x + titikTutup[pasanTerdekat.j].x) / 2;
    const pivotY = (titikTerbuka[pasanTerdekat.i].y + titikTutup[pasanTerdekat.j].y) / 2;
    const bebasBuka = titikTerbuka[1 - pasanTerdekat.i];
    const bebasTutup = titikTutup[1 - pasanTerdekat.j];

    const sudutBuka = Math.atan2(bebasBuka.y - pivotY, bebasBuka.x - pivotX);
    const panjangBuka = Math.hypot(bebasBuka.x - pivotX, bebasBuka.y - pivotY);
    const sudutTutup = Math.atan2(bebasTutup.y - pivotY, bebasTutup.x - pivotX);
    const panjangTutup = Math.hypot(bebasTutup.x - pivotX, bebasTutup.y - pivotY);
    const deltaSudut = Math.atan2(
      Math.sin(sudutTutup - sudutBuka),
      Math.cos(sudutTutup - sudutBuka),
    );

    // Easing ease-in-out pada progres (0 terbuka/HIJAU, 1 tertutup/KUNING & MERAH)
    const p =
      animasi.progres < 0.5
        ? 2 * animasi.progres * animasi.progres
        : 1 - Math.pow(-2 * animasi.progres + 2, 2) / 2;

    const sudutSaatIni = sudutBuka + deltaSudut * p;
    const panjangSaatIni = panjangBuka + (panjangTutup - panjangBuka) * p;

    const tebal = UKURAN_VISUAL.TEBAL_BATANG_SINYAL;
    const radius = tebal / 2;

    // Kapsul rounded pill: poros di pivot, ujung kiri pusatnya di (0,0), ujung kanan di (panjang, 0),
    // menempel presisi pada segmen terbuka maupun segmen tertutup asli tanpa offset berlebih.
    ctx.save();
    ctx.translate(pivotX, pivotY);
    ctx.rotate(sudutSaatIni);
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    this.#gambarPilKapsul(ctx, 0, 0, panjangSaatIni, radius);
    ctx.restore();

    // Badge waktu & status lampu: HIJAU (countdown / HOLD), KUNING (countdown), MERAH (count-up saat berjalan/dijeda)
    if (konfigSinyal.balon) {
      const tampilkanBalon =
        status === 'HIJAU' ||
        status === 'KUNING' ||
        (status === 'MERAH' && simulasiAktifAtauDijeda);

      if (!tampilkanBalon) {
        this.#animasiBalon.delete(namaLengan);
      } else {
        let kunciStatus = 'MERAH';
        let teks = '';
        let jangkar = konfigSinyal.balon;
        let lebarMin = 58;

        if (status === 'HIJAU') {
          kunciStatus = isHold ? 'HOLD' : 'HIJAU';
          teks = isHold ? 'HOLD' : `${Math.max(0, sisaWaktu ?? 0).toFixed(1)}s`;
          lebarMin = isHold ? 66 : 58;
        } else if (status === 'KUNING') {
          kunciStatus = 'KUNING';
          teks = `${Math.max(0, sisaWaktu ?? 0).toFixed(1)}s`;
          jangkar = { x: pivotX, y: pivotY, arahEkor: konfigSinyal.balon.arahEkor };
        } else {
          kunciStatus = 'MERAH';
          teks = `${Math.max(0, merahBerjalan ?? 0).toFixed(1)}s`;
          jangkar = { x: pivotX, y: pivotY, arahEkor: konfigSinyal.balon.arahEkor };
        }

        const kurangiGerak =
          typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        const targetPalet = WARNA_BALON[kunciStatus] || WARNA_BALON.MERAH;
        let animBalon = this.#animasiBalon.get(namaLengan);

        if (!animBalon) {
          const baruMulai = simulasiAktifAtauDijeda;
          animBalon = {
            kunciStatus,
            sebelumAktif: simulasiAktifAtauDijeda,
            popT: baruMulai && !kurangiGerak ? 0 : 1,
            popDurasi: 0.28,
            scaleAwal: baruMulai ? 0.78 : 0.86,
            fadeMasuk: baruMulai,
            warnaBg: { ...targetPalet.bg },
            warnaBgMulai: { ...targetPalet.bg },
            warnaBgTarget: { ...targetPalet.bg },
            warnaTeks: { ...targetPalet.teks },
            warnaTeksMulai: { ...targetPalet.teks },
            warnaTeksTarget: { ...targetPalet.teks },
            warnaT: 1,
            lebar: null,
          };
          this.#animasiBalon.set(namaLengan, animBalon);
        } else {
          const mulaiDariIdle = !animBalon.sebelumAktif && simulasiAktifAtauDijeda;
          const gantiStatus = animBalon.kunciStatus !== kunciStatus;

          if (mulaiDariIdle && !kurangiGerak) {
            animBalon.popT = 0;
            animBalon.popDurasi = 0.28;
            animBalon.scaleAwal = 0.78;
            animBalon.fadeMasuk = true;
          } else if (gantiStatus && !kurangiGerak) {
            animBalon.popT = 0;
            animBalon.popDurasi = 0.28;
            animBalon.scaleAwal = 0.86;
            animBalon.fadeMasuk = false;
          }

          if (
            animBalon.warnaBgTarget.r !== targetPalet.bg.r ||
            animBalon.warnaBgTarget.g !== targetPalet.bg.g ||
            animBalon.warnaBgTarget.b !== targetPalet.bg.b
          ) {
            animBalon.warnaBgMulai = { ...animBalon.warnaBg };
            animBalon.warnaBgTarget = { ...targetPalet.bg };
            animBalon.warnaTeksMulai = { ...animBalon.warnaTeks };
            animBalon.warnaTeksTarget = { ...targetPalet.teks };
            animBalon.warnaT = kurangiGerak ? 1 : 0;
          }

          animBalon.kunciStatus = kunciStatus;
          animBalon.sebelumAktif = simulasiAktifAtauDijeda;
        }

        if (kurangiGerak) {
          animBalon.popT = 1;
          animBalon.warnaT = 1;
          animBalon.warnaBg = { ...targetPalet.bg };
          animBalon.warnaTeks = { ...targetPalet.teks };
        } else {
          if (animBalon.popT < 1) {
            animBalon.popT = Math.min(1, animBalon.popT + dt / animBalon.popDurasi);
          }
          if (animBalon.warnaT < 1) {
            animBalon.warnaT = Math.min(1, animBalon.warnaT + dt / 0.2);
            const kw = 1 - Math.pow(1 - animBalon.warnaT, 2);
            animBalon.warnaBg.r =
              animBalon.warnaBgMulai.r + (animBalon.warnaBgTarget.r - animBalon.warnaBgMulai.r) * kw;
            animBalon.warnaBg.g =
              animBalon.warnaBgMulai.g + (animBalon.warnaBgTarget.g - animBalon.warnaBgMulai.g) * kw;
            animBalon.warnaBg.b =
              animBalon.warnaBgMulai.b + (animBalon.warnaBgTarget.b - animBalon.warnaBgMulai.b) * kw;
            animBalon.warnaTeks.r =
              animBalon.warnaTeksMulai.r +
              (animBalon.warnaTeksTarget.r - animBalon.warnaTeksMulai.r) * kw;
            animBalon.warnaTeks.g =
              animBalon.warnaTeksMulai.g +
              (animBalon.warnaTeksTarget.g - animBalon.warnaTeksMulai.g) * kw;
            animBalon.warnaTeks.b =
              animBalon.warnaTeksMulai.b +
              (animBalon.warnaTeksTarget.b - animBalon.warnaTeksMulai.b) * kw;
          }
        }

        let scale = 1;
        let opacity = 1;
        let dorongan = 0;
        if (animBalon.popT < 1) {
          const tp = animBalon.popT;
          const easeOut = 1 - Math.pow(1 - tp, 3);
          const overshoot = Math.sin(Math.PI * Math.pow(tp, 0.7)) * (1 - tp) * 0.12;
          scale = animBalon.scaleAwal + (1 - animBalon.scaleAwal) * easeOut + overshoot;
          dorongan = 4 * (1 - easeOut);
          if (animBalon.fadeMasuk) {
            opacity = Math.min(1, tp / 0.65);
          }
        }

        const warnaLatar = `rgb(${Math.round(animBalon.warnaBg.r)}, ${Math.round(animBalon.warnaBg.g)}, ${Math.round(animBalon.warnaBg.b)})`;
        const warnaTeks = `rgb(${Math.round(animBalon.warnaTeks.r)}, ${Math.round(animBalon.warnaTeks.g)}, ${Math.round(animBalon.warnaTeks.b)})`;

        this.#gambarBadgeSinyal(ctx, jangkar, teks, {
          warnaLatar,
          warnaTeks,
          lebarMin,
          animBalon,
          dt,
          kurangiGerak,
          scale,
          opacity,
          dorongan,
        });
      }
    }
  }

  /**
   * Menggambar kapsul (stadium) berujung membulat.
   * Poros di (x, y), memanjang ke +x sepanjang `panjang`, radius ujung = `radius`.
   * Digunakan sebagai bar lampu lalu lintas berbentuk pill.
   *
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} x
   * @param {number} y
   * @param {number} panjang
   * @param {number} radius
   */
  #gambarPilKapsul(ctx, x, y, panjang, radius) {
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x - radius, y - radius, panjang + radius * 2, radius * 2, radius);
    } else {
      ctx.moveTo(x + radius, y - radius);
      ctx.lineTo(x + panjang - radius, y - radius);
      ctx.arc(x + panjang, y, radius, -Math.PI / 2, Math.PI / 2, false);
      ctx.lineTo(x + radius, y + radius);
      ctx.arc(x, y, radius, Math.PI / 2, -Math.PI / 2, false);
      ctx.lineTo(x + radius, y - radius);
    }
    ctx.closePath();
    ctx.fill();
  }

  #gambarBalonFlat(ctx, x, y, w, h, teks, warna, arah = 'BAWAH', warnaTeks = '#ffffff') {
    const radius = 6;
    const alasEkor = 10;
    const tinggiEkor = 5;
    const cx = x + w / 2;
    const cy = y + h / 2;
    const r = radius;
    const a = alasEkor / 2;
    const t = tinggiEkor;

    ctx.save();
    ctx.font = '700 12px "JetBrains Mono", "Poppins", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = warna;
    ctx.beginPath();
    this.#buatPathBalon(ctx, x, y, w, h, r, a, t, arah);
    ctx.fill();

    ctx.fillStyle = warnaTeks;
    ctx.fillText(teks, cx, cy + 0.5);
    ctx.restore();
  }

  /**
   * Membangun path balon flat (belum di-fill/stroke). Digunakan bersama oleh
   * bayangan offset dan isi warna agar bentuknya identik.
   */
  #buatPathBalon(ctx, x, y, w, h, r, a, t, arah) {
    const cx = x + w / 2;
    const cy = y + h / 2;

    switch (arah) {
      case 'ATAS':
        ctx.moveTo(x + r, y);
        ctx.lineTo(cx - a, y);
        ctx.lineTo(cx, y - t);
        ctx.lineTo(cx + a, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        break;

      case 'KIRI':
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, cy + a);
        ctx.lineTo(x - t, cy);
        ctx.lineTo(x, cy - a);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        break;

      case 'KANAN':
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, cy - a);
        ctx.lineTo(x + w + t, cy);
        ctx.lineTo(x + w, cy + a);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        break;

      case 'BAWAH':
      default:
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(cx + a, y + h);
        ctx.lineTo(cx, y + h + t);
        ctx.lineTo(cx - a, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        break;
    }
    ctx.closePath();
  }

  #gambarBadgeSinyal(ctx, jangkar, teks, opsi = {}) {
    const warnaLatar = opsi.warnaLatar ?? '#16a34a';
    const warnaTeks = opsi.warnaTeks ?? '#ffffff';
    const lebarMin = opsi.lebarMin ?? 58;
    const animBalon = opsi.animBalon ?? null;
    const dt = opsi.dt ?? 0;
    const kurangiGerak = opsi.kurangiGerak === true;
    const scale = opsi.scale ?? 1;
    const opacity = opsi.opacity ?? 1;
    const dorongan = opsi.dorongan ?? 0;

    const tinggiBadge = 25;
    const jarakDariBatang = 9;
    const panjangEkor = 5;
    const paddingX = 11;

    ctx.save();
    ctx.font = '700 12px "JetBrains Mono", "Poppins", monospace';
    const lebarTeks = ctx.measureText(teks).width;
    const targetLebar = Math.max(lebarMin, Math.ceil(lebarTeks + paddingX * 2));

    let lebarBadge = targetLebar;
    if (animBalon) {
      if (animBalon.lebar === null || kurangiGerak) {
        animBalon.lebar = targetLebar;
      } else {
        const faktor = 1 - Math.exp(-18 * dt);
        animBalon.lebar += (targetLebar - animBalon.lebar) * faktor;
        if (Math.abs(targetLebar - animBalon.lebar) < 0.2) {
          animBalon.lebar = targetLebar;
        }
      }
      lebarBadge = animBalon.lebar;
    }

    let boxX = 0;
    let boxY = 0;
    let arah = 'BAWAH';
    let tipX = 0;
    let tipY = 0;
    let nx = 0;
    let ny = 0;

    switch (jangkar.arahEkor) {
      case 'KIRI':
        arah = 'KIRI';
        boxX = jangkar.x + jarakDariBatang + panjangEkor;
        boxY = jangkar.y - tinggiBadge / 2;
        tipX = boxX - panjangEkor;
        tipY = boxY + tinggiBadge / 2;
        nx = 1;
        break;

      case 'KANAN':
        arah = 'KANAN';
        boxX = jangkar.x - jarakDariBatang - panjangEkor - lebarBadge;
        boxY = jangkar.y - tinggiBadge / 2;
        tipX = boxX + lebarBadge + panjangEkor;
        tipY = boxY + tinggiBadge / 2;
        nx = -1;
        break;

      case 'ATAS':
        arah = 'ATAS';
        boxX = jangkar.x - lebarBadge / 2;
        boxY = jangkar.y + jarakDariBatang + panjangEkor;
        tipX = boxX + lebarBadge / 2;
        tipY = boxY - panjangEkor;
        ny = 1;
        break;

      case 'BAWAH':
      default:
        arah = 'BAWAH';
        boxX = jangkar.x - lebarBadge / 2;
        boxY = jangkar.y - jarakDariBatang - panjangEkor - tinggiBadge;
        tipX = boxX + lebarBadge / 2;
        tipY = boxY + tinggiBadge + panjangEkor;
        ny = -1;
        break;
    }

    if (opacity < 1) {
      ctx.globalAlpha *= opacity;
    }
    if (scale !== 1 || dorongan !== 0) {
      ctx.translate(tipX + nx * dorongan, tipY + ny * dorongan);
      ctx.scale(scale, scale);
      ctx.translate(-tipX, -tipY);
    }

    this.#gambarBalonFlat(ctx, boxX, boxY, lebarBadge, tinggiBadge, teks, warnaLatar, arah, warnaTeks);

    ctx.restore();
  }

  #gambarSemuaKendaraan(ctx, daftarKendaraan, petaLampu) {
    if (!Array.isArray(daftarKendaraan) || daftarKendaraan.length === 0) return;

    const kendaraanReguler = [];
    const kendaraanDarurat = [];

    for (let i = 0; i < daftarKendaraan.length; i += 1) {
      const k = daftarKendaraan[i];
      if (!k || typeof k.gambar !== 'function') continue;

      const darurat =
        k.isDarurat === true || String(k.jenis || '').toUpperCase() === 'AMBULANS';
      if (darurat) {
        kendaraanDarurat.push(k);
      } else {
        kendaraanReguler.push(k);
      }
    }

    for (let i = 0; i < kendaraanReguler.length; i += 1) {
      ctx.save();
      kendaraanReguler[i].gambar(ctx);
      ctx.restore();
    }

    for (let i = 0; i < kendaraanDarurat.length; i += 1) {
      const amb = kendaraanDarurat[i];
      ctx.save();
      amb.gambar(ctx);
      ctx.restore();

      const masihAktifPrioritas =
        amb.sedangDiZonaPrioritas === true ||
        amb.faseLintasan === 'MENDEKAT' ||
        amb.faseLintasan === 'MENYEBERANG_BEZIER';

      if (masihAktifPrioritas) {
        this.#gambarBadgeAmbulans(ctx, amb, petaLampu);
      }
    }
  }

  #gambarBadgeAmbulans(ctx, ambulans, petaLampu) {
    if (!Number.isFinite(ambulans.x) || !Number.isFinite(ambulans.y)) return;

    const dataLampu = petaLampu.get(ambulans.jalur) || {};
    const teks = dataLampu.status === 'HIJAU' ? 'JALUR DIBUKA' : 'PRIORITAS DARURAT';
    const warna = dataLampu.status === 'HIJAU' ? '#1ea858' : '#dc2626';

    ctx.save();
    ctx.font = '700 12px "JetBrains Mono", "Poppins", monospace';
    const lebarTeks = ctx.measureText(teks).width;
    const lebar = Math.ceil(lebarTeks + 24);
    const tinggi = 25;

    const cx = Math.max(lebar / 2, Math.min(DIMENSI_KANVAS.LEBAR - lebar / 2, ambulans.x));
    const y = Math.max(12, ambulans.y - 30 - tinggi);
    const x = cx - lebar / 2;

    this.#gambarBalonFlat(ctx, x, y, lebar, tinggi, teks, warna, 'BAWAH');
    ctx.restore();
  }

  // ==================== OVERLAY MODE DEBUG (4 ZONA SENSOR & 15 KURVA BEZIER) ====================

  #gambarZonaSensorDebug(ctx, petaLampu) {
    ctx.save();

    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const nama = URUTAN_ROTASI[i];
      const zona = GEOMETRI_LENGAN[nama]?.zonaSensor;
      if (!zona) continue;

      const infoLampu = petaLampu.get(nama);
      const adaDarurat = infoLampu?.adaAmbulans === true;

      ctx.beginPath();
      if (Array.isArray(zona.poligon) && zona.poligon.length >= 3) {
        ctx.moveTo(zona.poligon[0].x, zona.poligon[0].y);
        for (let p = 1; p < zona.poligon.length; p += 1) {
          ctx.lineTo(zona.poligon[p].x, zona.poligon[p].y);
        }
        ctx.closePath();
      } else if (zona.kotak) {
        const { xMin, xMax, yMin, yMax } = zona.kotak;
        ctx.rect(xMin, yMin, xMax - xMin, yMax - yMin);
      } else {
        continue;
      }

      ctx.fillStyle = adaDarurat
        ? PALET_VISUAL.DEBUG.SENSOR_DARURAT_ISI
        : PALET_VISUAL.DEBUG.SENSOR_ISI;
      ctx.fill();

      ctx.strokeStyle = adaDarurat
        ? PALET_VISUAL.DEBUG.SENSOR_DARURAT_GARIS
        : PALET_VISUAL.DEBUG.SENSOR_GARIS;
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 5]);
      ctx.stroke();
    }

    ctx.restore();
  }

  #gambarKurvaBezierDebug(ctx) {
    ctx.save();
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.globalAlpha = 0.88;

    const warnaArah = {
      LURUS: PALET_VISUAL.DEBUG.LURUS,
      BELOK_KIRI: PALET_VISUAL.DEBUG.BELOK_KIRI,
      BELOK_KANAN: PALET_VISUAL.DEBUG.BELOK_KANAN,
    };

    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const lengan = URUTAN_ROTASI[i];
      const grupSubLajur = KURVA_LINTASAN?.[lengan];
      if (!grupSubLajur) continue;

      const daftarSub = Object.values(grupSubLajur);
      for (let j = 0; j < daftarSub.length; j += 1) {
        const entriArah = Object.entries(daftarSub[j] || {});
        for (let k = 0; k < entriArah.length; k += 1) {
          const [arahBelok, kurva] = entriArah[k];
          if (!kurva?.p0 || !kurva?.p1 || !kurva?.p2 || !kurva?.p3) continue;

          const warna = warnaArah[arahBelok] || PALET_VISUAL.DEBUG.LURUS;

          ctx.strokeStyle = warna;
          ctx.beginPath();
          ctx.moveTo(kurva.p0.x, kurva.p0.y);
          ctx.bezierCurveTo(
            kurva.p1.x,
            kurva.p1.y,
            kurva.p2.x,
            kurva.p2.y,
            kurva.p3.x,
            kurva.p3.y,
          );
          ctx.stroke();

          ctx.fillStyle = warna;
          ctx.beginPath();
          ctx.arc(kurva.p0.x, kurva.p0.y, 3, 0, Math.PI * 2);
          ctx.arc(kurva.p3.x, kurva.p3.y, 3, 0, Math.PI * 2);
          ctx.fill();

          const tengah = hitungTitikBezier(kurva, 0.5);
          const sudut = hitungArahBezier(kurva, 0.5);
          this.#gambarKepalaPanah(ctx, tengah.x, tengah.y, sudut, 4.5);
        }
      }
    }

    ctx.restore();
  }

  #gambarLabelDebugAtas(ctx, petaLampu) {
    ctx.save();
    ctx.font = '700 11px "SFMono-Regular", ui-monospace, Menlo, Consolas, monospace';

    for (let i = 0; i < URUTAN_ROTASI.length; i += 1) {
      const nama = URUTAN_ROTASI[i];
      const zona = GEOMETRI_LENGAN[nama]?.zonaSensor;
      if (!zona?.mulai || !zona?.akhir) continue;

      const info = petaLampu.get(nama);
      const smp = Number.isFinite(info?.totalSmp) ? info.totalSmp.toFixed(1) : '0.0';
      const teks = `${nama} • ${smp} SMP`;

      const cx = (zona.mulai.x + zona.akhir.x) / 2;
      const cy = (zona.mulai.y + zona.akhir.y) / 2;
      const lebar = Math.ceil(ctx.measureText(teks).width + 14);
      const tinggi = 20;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      this.#buatPathPersegiMembulat(ctx, cx - lebar / 2, cy - tinggi / 2, lebar, tinggi, 5);
      ctx.fill();

      ctx.strokeStyle = PALET_VISUAL.DEBUG.SENSOR_GARIS;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#e0f2fe';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(teks, cx, cy + 0.5);
    }

    const teksBanner =
      'MODE DEBUG • 15 BEZIER (BIRU: LURUS | HIJAU: KIRI | KUNING: KANAN) • 4 ZONA SENSOR SMP';
    const lebarBanner = Math.ceil(ctx.measureText(teksBanner).width + 20);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    this.#buatPathPersegiMembulat(ctx, 16, 16, lebarBanner, 26, 6);
    ctx.fill();

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#bae6fd';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(teksBanner, 26, 29.5);

    ctx.restore();
  }

  // ==================== UTILITAS NORMALISASI & HELPER GEOMETRI ====================

  #pasangListenerUkuran() {
    if (!this.#autoResize) return;

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.#onResizeHandler);
    }

    if (typeof ResizeObserver !== 'undefined' && this.#kanvas.parentElement) {
      this.#resizeObserver = new ResizeObserver(() => {
        this.#onResizeHandler();
      });
      this.#resizeObserver.observe(this.#kanvas.parentElement);
    }
  }

  #renderUlangJikaAdaState() {
    if (this.#pernahRender && this.#stateTerakhir) {
      this.render(this.#stateTerakhir);
    }
  }

  #normalisasiStateRender(stateSimulasi, daftarKendaraanOpsional) {
    let sumberLampu = null;
    let kendaraan = [];

    if (Array.isArray(daftarKendaraanOpsional)) {
      sumberLampu = stateSimulasi;
      kendaraan = daftarKendaraanOpsional;
    } else if (stateSimulasi && typeof stateSimulasi === 'object') {
      if (
        stateSimulasi.statusLampu ||
        stateSimulasi.lampu ||
        stateSimulasi.kendaraan ||
        stateSimulasi.daftarJalur
      ) {
        sumberLampu = stateSimulasi.statusLampu || stateSimulasi.lampu || {};
        if (Array.isArray(stateSimulasi.kendaraan)) {
          kendaraan = stateSimulasi.kendaraan;
        } else if (stateSimulasi.daftarJalur instanceof Map) {
          stateSimulasi.daftarJalur.forEach((jalur) => {
            if (jalur && typeof jalur.getDaftarKendaraan === 'function') {
              kendaraan.push(...jalur.getDaftarKendaraan());
            } else if (Array.isArray(jalur?.daftarKendaraan)) {
              kendaraan.push(...jalur.daftarKendaraan);
            }
          });
        }
      } else {
        sumberLampu = stateSimulasi;
      }
    }

    const simulasiAktifAtauDijeda = Boolean(
      stateSimulasi &&
      typeof stateSimulasi === 'object' &&
      (stateSimulasi.sedangBerjalan === true ||
        (Number.isFinite(stateSimulasi.waktuSimulasi) && stateSimulasi.waktuSimulasi > 0))
    );

    return {
      petaLampu: this.#normalisasiPetaLampu(sumberLampu),
      kendaraan,
      simulasiAktifAtauDijeda,
    };
  }

  #normalisasiPetaLampu(sumberLampu) {
    const peta = new Map();

    const simpan = (item, fallbackId) => {
      if (typeof item === 'string') {
        const str = item.toUpperCase();
        const isHold = str === 'HOLD' || str === 'EMERGENCY_HOLD';
        if (!GEOMETRI_LENGAN[fallbackId]) return;
        peta.set(fallbackId, {
          jalur: fallbackId,
          status: isHold ? 'HIJAU' : str === 'ALL_RED' ? 'MERAH' : str,
          sisaWaktu: 0,
          merahBerjalan: 0,
          isHold,
          totalSmp: 0,
          adaAmbulans: false,
        });
        return;
      }

      if (!item || typeof item !== 'object') return;

      const id = String(
        item.jalur ?? item.id ?? item.idJalur ?? item.nama ?? fallbackId ?? '',
      ).toUpperCase();
      if (!GEOMETRI_LENGAN[id]) return;

      const rawStatus = String(
        item.status ?? item.statusLampu ?? item.fase ?? item.lampu ?? 'MERAH',
      ).toUpperCase();

      const rawSisa = item.sisaWaktu ?? item.waktuTersisa ?? item.sisaDetik ?? item.timer;
      const sisaWaktu =
        typeof rawSisa === 'number' && Number.isFinite(rawSisa) ? rawSisa : 0;

      const rawMerah =
        item.merahBerjalan ?? item.durasiMerahBerjalan ?? item.waktuMerahBerjalan ?? 0;
      const merahBerjalan =
        typeof rawMerah === 'number' && Number.isFinite(rawMerah) ? rawMerah : 0;

      const eksplisitHold =
        item.isHold ?? item.sedangHold ?? item.modeHold ?? item.emergencyHold;
      const isHold =
        rawStatus === 'HOLD' ||
        rawStatus === 'EMERGENCY_HOLD' ||
        eksplisitHold === true;

      let status = rawStatus;
      if (rawStatus === 'HOLD' || rawStatus === 'EMERGENCY_HOLD') {
        status = 'HIJAU';
      } else if (rawStatus === 'ALL_RED') {
        status = 'MERAH';
      }

      peta.set(id, {
        jalur: id,
        status,
        sisaWaktu,
        merahBerjalan,
        isHold,
        totalSmp: Number.isFinite(item.totalSmp) ? item.totalSmp : 0,
        adaAmbulans: item.adaAmbulans === true,
      });
    };

    if (Array.isArray(sumberLampu)) {
      for (let i = 0; i < sumberLampu.length; i += 1) {
        simpan(sumberLampu[i], URUTAN_ROTASI[i]);
      }
    } else if (sumberLampu instanceof Map) {
      sumberLampu.forEach((nilai, kunci) => {
        simpan(nilai, String(kunci).toUpperCase());
      });
    } else if (sumberLampu && typeof sumberLampu === 'object') {
      const entri = Object.entries(sumberLampu);
      for (let i = 0; i < entri.length; i += 1) {
        const [kunci, nilai] = entri[i];
        simpan(nilai, String(kunci).toUpperCase());
      }
    }

    return peta;
  }

  #buatPathPoligon(ctx, titik) {
    ctx.beginPath();
    ctx.moveTo(titik[0].x, titik[0].y);
    for (let i = 1; i < titik.length; i += 1) {
      ctx.lineTo(titik[i].x, titik[i].y);
    }
    ctx.closePath();
  }

  #gambarKepalaPanah(ctx, x, y, sudut, ukuran) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(sudut);
    ctx.beginPath();
    ctx.moveTo(ukuran, 0);
    ctx.lineTo(-ukuran * 0.75, -ukuran * 0.7);
    ctx.lineTo(-ukuran * 0.75, ukuran * 0.7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  #buatPathPersegiMembulat(ctx, x, y, w, h, radius) {
    const maks = Math.min(w / 2, h / 2);
    let tl;
    let tr;
    let br;
    let bl;

    if (Array.isArray(radius)) {
      tl = Math.max(0, Math.min(maks, Number(radius[0]) || 0));
      tr = Math.max(0, Math.min(maks, Number(radius[1]) || 0));
      br = Math.max(0, Math.min(maks, Number(radius[2]) || 0));
      bl = Math.max(0, Math.min(maks, Number(radius[3]) || 0));
    } else {
      const r = Math.max(0, Math.min(maks, Number(radius) || 0));
      tl = r;
      tr = r;
      br = r;
      bl = r;
    }

    ctx.beginPath();
    ctx.moveTo(x + tl, y);
    ctx.lineTo(x + w - tr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + tr);
    ctx.lineTo(x + w, y + h - br);
    ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
    ctx.lineTo(x + bl, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
    ctx.lineTo(x, y + tl);
    ctx.quadraticCurveTo(x, y, x + tl, y);
    ctx.closePath();
  }
}

export default RendererKanvas;