/**
 * RendererKanvas — Renderer visualisasi 2D fullscreen responsif bergaya Mini Motorways
 * + sinyal lalu lintas SUMO untuk simulasi persimpangan TrafficSense (Lajur Kiri Indonesia).
 *
 * Sistem koordinat:
 * - Kanvas menyesuaikan penuh ukuran layar (window.innerWidth x window.innerHeight) dengan dukungan devicePixelRatio.
 * - Titik pusat persimpangan logis (400, 400) selalu dipetakan tepat ke tengah layar (lebar / 2, tinggi / 2).
 * - Seluruh bentangan jalan, marka, latar rumput, dan ornamen memanjang dinamis hingga tepi monitor.
 * - Setiap arah (MASUK / KELUAR) selebar 80 px dibagi garis putus-putus menjadi 2 sub-lajur sejajar (KIRI & KANAN, masing-masing 40 px).
 */
export class RendererKanvas {
  static DIMENSI = Object.freeze({
    PUSAT: 400,
    LEBAR_JALAN: 160,
    LEBAR_ARAH: 80,
    LEBAR_SUB_LAJUR: 40,
    OFFSET_SUB_LAJUR: 20, // Jarak dari garis putus-putus tengah arah ke pusat sub-lajur kiri/kanan
    KOTAK_MIN: 320,
    KOTAK_MAKS: 480,
    RADIUS_FILLET: 22,
  });

  static PALET = Object.freeze({
    RUMPUT: '#cbe0ac',
    GUNDUKAN: '#8bb09c',
    JALAN: '#f3f1eb',
    TEPI_TROTOAR: '#dcd6c6',
    MARKA: '#d6d0c0',
    SENSOR_TEPI: 'rgba(174, 166, 146, 0.48)',
    BAYANGAN_DATAR: 'rgba(44, 58, 50, 0.16)',
    BAYANGAN_POHON: 'rgba(44, 58, 50, 0.14)',
    LAMPU: Object.freeze({
      MERAH: { warna: '#f24957', glow: 'rgba(242, 73, 87, 0.55)' },
      KUNING: { warna: '#f59e0b', glow: 'rgba(245, 158, 11, 0.55)' },
      HIJAU: { warna: '#2eb866', glow: 'rgba(46, 184, 102, 0.50)' },
    }),
  });

  static URUTAN_LAJUR = Object.freeze(['UTARA', 'TIMUR', 'SELATAN', 'BARAT']);

  /**
   * Konstanta koordinat & offset 2 sub-lajur sejajar (KIRI = sisi bahu jalan/luar, KANAN = sisi pembatas tengah/dalam
   * dari perspektif pengemudi pada aturan Lajur Kiri Indonesia).
   *
   * - Untuk UTARA & SELATAN: nilai KIRI/KANAN adalah koordinat sumbu X.
   * - Untuk TIMUR & BARAT:   nilai KIRI/KANAN adalah koordinat sumbu Y.
   * - offsetKiri / offsetKanan adalah selisih relatif terhadap pusat persimpangan (400).
   */
  static SUB_LAJUR = Object.freeze({
    UTARA: Object.freeze({
      sumbu: 'x',
      arahMasuk: Math.PI / 2,
      arahKeluar: -Math.PI / 2,
      garisHenti: 310,
      MASUK: Object.freeze({
        KIRI: 460,
        KANAN: 420,
        offsetKiri: 60,
        offsetKanan: 20,
        tengahPemisah: 440,
      }),
      KELUAR: Object.freeze({
        KIRI: 340,
        KANAN: 380,
        offsetKiri: -60,
        offsetKanan: -20,
        tengahPemisah: 360,
      }),
    }),
    TIMUR: Object.freeze({
      sumbu: 'y',
      arahMasuk: Math.PI,
      arahKeluar: 0,
      garisHenti: 490,
      MASUK: Object.freeze({
        KIRI: 460,
        KANAN: 420,
        offsetKiri: 60,
        offsetKanan: 20,
        tengahPemisah: 440,
      }),
      KELUAR: Object.freeze({
        KIRI: 340,
        KANAN: 380,
        offsetKiri: -60,
        offsetKanan: -20,
        tengahPemisah: 360,
      }),
    }),
    SELATAN: Object.freeze({
      sumbu: 'x',
      arahMasuk: -Math.PI / 2,
      arahKeluar: Math.PI / 2,
      garisHenti: 490,
      MASUK: Object.freeze({
        KIRI: 340,
        KANAN: 380,
        offsetKiri: -60,
        offsetKanan: -20,
        tengahPemisah: 360,
      }),
      KELUAR: Object.freeze({
        KIRI: 460,
        KANAN: 420,
        offsetKiri: 60,
        offsetKanan: 20,
        tengahPemisah: 440,
      }),
    }),
    BARAT: Object.freeze({
      sumbu: 'y',
      arahMasuk: 0,
      arahKeluar: Math.PI,
      garisHenti: 310,
      MASUK: Object.freeze({
        KIRI: 340,
        KANAN: 380,
        offsetKiri: -60,
        offsetKanan: -20,
        tengahPemisah: 360,
      }),
      KELUAR: Object.freeze({
        KIRI: 460,
        KANAN: 420,
        offsetKiri: 60,
        offsetKanan: 20,
        tengahPemisah: 440,
      }),
    }),
  });

  /**
   * Geometri batang sinyal SUMO & jangkar balon hitung mundur tiap lengan.
   * - tertutup: melintang tegak lurus menutup penuh kedua sub-lajur masuk.
   * - terbuka:  berputar 90° menempel sejajar tepi luar bahu jalan lajur masuk.
   */
  static KONFIG_SINYAL = Object.freeze({
    UTARA: Object.freeze({
      tertutup: { x1: 404, y1: 310, x2: 476, y2: 310 },
      terbuka: { x1: 478, y1: 310, x2: 478, y2: 238 },
      balon: { x: 478, y: 274, arahEkor: 'KIRI' },
    }),
    TIMUR: Object.freeze({
      tertutup: { x1: 490, y1: 404, x2: 490, y2: 476 },
      terbuka: { x1: 490, y1: 478, x2: 562, y2: 478 },
      balon: { x: 526, y: 478, arahEkor: 'ATAS' },
    }),
    SELATAN: Object.freeze({
      tertutup: { x1: 324, y1: 490, x2: 396, y2: 490 },
      terbuka: { x1: 322, y1: 490, x2: 322, y2: 562 },
      balon: { x: 322, y: 526, arahEkor: 'KANAN' },
    }),
    BARAT: Object.freeze({
      tertutup: { x1: 310, y1: 324, x2: 310, y2: 396 },
      terbuka: { x1: 310, y1: 322, x2: 238, y2: 322 },
      balon: { x: 274, y: 322, arahEkor: 'BAWAH' },
    }),
  });

  /**
   * Zona terlarang untuk balon waktu lampu (dengan padding aman) agar rumah/pohon tidak pernah menutupi balon.
   */
  static ZONA_BALON = Object.freeze([
    { xMin: 476, xMax: 616, yMin: 228, yMax: 320 }, // UTARA
    { xMin: 476, xMax: 602, yMin: 480, yMax: 566 }, // TIMUR
    { xMin: 184, xMax: 324, yMin: 480, yMax: 572 }, // SELATAN
    { xMin: 198, xMax: 324, yMin: 234, yMax: 320 }, // BARAT
  ]);

  /**
   * Penyebaran rumah minimalis bergaya Mini Motorways untuk area inti maupun layar lebar (widescreen).
   * Seluruh koordinat bebas dari jalan [320..480] dan zona balon waktu.
   */
  static DAFTAR_RUMAH = Object.freeze([
    // --- Kuadran Kiri Atas (NW) ---
    { x: 118, y: 138, w: 38, h: 34, warna: '#eb635b', teduh: '#d4524b', orientasi: 'H' },
    { x: 218, y: 92, w: 36, h: 34, warna: '#f5be58', teduh: '#dea743', orientasi: 'V' },
    { x: 84, y: 232, w: 38, h: 32, warna: '#7aa5c2', teduh: '#6691ae', orientasi: 'H' },
    { x: -65, y: 185, w: 38, h: 34, warna: '#f5be58', teduh: '#dea743', orientasi: 'H' },
    { x: -170, y: 96, w: 38, h: 34, warna: '#eb635b', teduh: '#d4524b', orientasi: 'V' },
    { x: -295, y: 224, w: 36, h: 32, warna: '#7aa5c2', teduh: '#6691ae', orientasi: 'H' },
    { x: -415, y: 132, w: 38, h: 34, warna: '#eb635b', teduh: '#d4524b', orientasi: 'H' },
    { x: 165, y: -35, w: 38, h: 34, warna: '#7aa5c2', teduh: '#6691ae', orientasi: 'V' },
    { x: -125, y: -48, w: 36, h: 34, warna: '#f5be58', teduh: '#dea743', orientasi: 'H' },

    // --- Kuadran Kanan Atas (NE) ---
    { x: 638, y: 108, w: 38, h: 34, warna: '#7aa5c2', teduh: '#6691ae', orientasi: 'V' },
    { x: 564, y: 168, w: 36, h: 34, warna: '#eb635b', teduh: '#d4524b', orientasi: 'H' },
    { x: 712, y: 224, w: 38, h: 34, warna: '#f5be58', teduh: '#dea743', orientasi: 'V' },
    { x: 845, y: 146, w: 38, h: 34, warna: '#eb635b', teduh: '#d4524b', orientasi: 'H' },
    { x: 952, y: 236, w: 36, h: 32, warna: '#7aa5c2', teduh: '#6691ae', orientasi: 'V' },
    { x: 1068, y: 118, w: 38, h: 34, warna: '#f5be58', teduh: '#dea743', orientasi: 'H' },
    { x: 1195, y: 205, w: 38, h: 34, warna: '#eb635b', teduh: '#d4524b', orientasi: 'V' },
    { x: 612, y: -38, w: 38, h: 34, warna: '#f5be58', teduh: '#dea743', orientasi: 'H' },
    { x: 895, y: -24, w: 36, h: 34, warna: '#7aa5c2', teduh: '#6691ae', orientasi: 'V' },

    // --- Kuadran Kiri Bawah (SW) ---
    { x: 106, y: 588, w: 38, h: 34, warna: '#f5be58', teduh: '#dea743', orientasi: 'H' },
    { x: 228, y: 658, w: 38, h: 34, warna: '#eb635b', teduh: '#d4524b', orientasi: 'V' },
    { x: 122, y: 712, w: 36, h: 32, warna: '#7aa5c2', teduh: '#6691ae', orientasi: 'H' },
    { x: -48, y: 628, w: 38, h: 34, warna: '#eb635b', teduh: '#d4524b', orientasi: 'V' },
    { x: -168, y: 568, w: 38, h: 34, warna: '#7aa5c2', teduh: '#6691ae', orientasi: 'H' },
    { x: -272, y: 698, w: 36, h: 34, warna: '#f5be58', teduh: '#dea743', orientasi: 'V' },
    { x: -396, y: 602, w: 38, h: 34, warna: '#eb635b', teduh: '#d4524b', orientasi: 'H' },
    { x: 202, y: 824, w: 38, h: 34, warna: '#f5be58', teduh: '#dea743', orientasi: 'H' },
    { x: -92, y: 818, w: 36, h: 34, warna: '#7aa5c2', teduh: '#6691ae', orientasi: 'V' },

    // --- Kuadran Kanan Bawah (SE) ---
    { x: 672, y: 578, w: 38, h: 34, warna: '#eb635b', teduh: '#d4524b', orientasi: 'V' },
    { x: 586, y: 672, w: 38, h: 34, warna: '#7aa5c2', teduh: '#6691ae', orientasi: 'H' },
    { x: 722, y: 702, w: 36, h: 34, warna: '#f5be58', teduh: '#dea743', orientasi: 'V' },
    { x: 842, y: 622, w: 38, h: 34, warna: '#7aa5c2', teduh: '#6691ae', orientasi: 'H' },
    { x: 962, y: 566, w: 38, h: 34, warna: '#eb635b', teduh: '#d4524b', orientasi: 'V' },
    { x: 1078, y: 686, w: 36, h: 34, warna: '#f5be58', teduh: '#dea743', orientasi: 'H' },
    { x: 1208, y: 594, w: 38, h: 34, warna: '#7aa5c2', teduh: '#6691ae', orientasi: 'V' },
    { x: 636, y: 822, w: 38, h: 34, warna: '#eb635b', teduh: '#d4524b', orientasi: 'H' },
    { x: 918, y: 814, w: 36, h: 34, warna: '#f5be58', teduh: '#dea743', orientasi: 'V' },
  ]);

  /**
   * Kumpulan kanopi pohon bulat bertumpuk tersebar asimetris di seluruh area rumput inti & widescreen.
   */
  static KELOMPOK_POHON = Object.freeze([
    // --- Kuadran Kiri Atas (NW) ---
    [
      { x: 46, y: 62, r: 22, warna: '#4f9a85' },
      { x: 74, y: 48, r: 17, warna: '#68b099' },
      { x: 62, y: 82, r: 15, warna: '#68b099' },
    ],
    [
      { x: 260, y: 174, r: 19, warna: '#4f9a85' },
      { x: 274, y: 152, r: 14, warna: '#68b099' },
    ],
    [
      { x: 172, y: 186, r: 16, warna: '#4f9a85' },
      { x: 190, y: 176, r: 12, warna: '#68b099' },
    ],
    [
      { x: -18, y: 252, r: 19, warna: '#4f9a85' },
      { x: 4, y: 260, r: 14, warna: '#68b099' },
    ],
    [
      { x: -120, y: 44, r: 23, warna: '#4f9a85' },
      { x: -96, y: 34, r: 16, warna: '#68b099' },
      { x: -108, y: 66, r: 15, warna: '#68b099' },
    ],
    [
      { x: -225, y: 165, r: 18, warna: '#4f9a85' },
      { x: -202, y: 154, r: 14, warna: '#68b099' },
    ],
    [
      { x: -355, y: 72, r: 24, warna: '#4f9a85' },
      { x: -332, y: 60, r: 17, warna: '#68b099' },
      { x: -344, y: 94, r: 15, warna: '#68b099' },
    ],
    [
      { x: -460, y: 238, r: 20, warna: '#4f9a85' },
      { x: -438, y: 246, r: 15, warna: '#68b099' },
    ],
    [
      { x: 24, y: -46, r: 20, warna: '#4f9a85' },
      { x: 48, y: -56, r: 14, warna: '#68b099' },
    ],

    // --- Kuadran Kanan Atas (NE) ---
    [
      { x: 742, y: 66, r: 24, warna: '#4f9a85' },
      { x: 716, y: 52, r: 17, warna: '#68b099' },
      { x: 758, y: 92, r: 16, warna: '#68b099' },
    ],
    [
      { x: 544, y: 68, r: 18, warna: '#4f9a85' },
      { x: 562, y: 82, r: 14, warna: '#68b099' },
    ],
    [
      { x: 656, y: 256, r: 18, warna: '#4f9a85' },
      { x: 676, y: 262, r: 14, warna: '#68b099' },
    ],
    [
      { x: 796, y: 238, r: 17, warna: '#4f9a85' },
      { x: 818, y: 248, r: 13, warna: '#68b099' },
    ],
    [
      { x: 918, y: 86, r: 23, warna: '#4f9a85' },
      { x: 942, y: 74, r: 16, warna: '#68b099' },
      { x: 932, y: 108, r: 15, warna: '#68b099' },
    ],
    [
      { x: 1024, y: 186, r: 18, warna: '#4f9a85' },
      { x: 1044, y: 174, r: 13, warna: '#68b099' },
    ],
    [
      { x: 1136, y: 62, r: 22, warna: '#4f9a85' },
      { x: 1160, y: 74, r: 16, warna: '#68b099' },
      { x: 1122, y: 84, r: 14, warna: '#68b099' },
    ],
    [
      { x: 1255, y: 248, r: 20, warna: '#4f9a85' },
      { x: 1276, y: 238, r: 15, warna: '#68b099' },
    ],
    [
      { x: 765, y: -44, r: 19, warna: '#4f9a85' },
      { x: 790, y: -34, r: 14, warna: '#68b099' },
    ],

    // --- Kuadran Kiri Bawah (SW) ---
    [
      { x: 52, y: 742, r: 23, warna: '#4f9a85' },
      { x: 78, y: 754, r: 16, warna: '#68b099' },
      { x: 38, y: 718, r: 15, warna: '#68b099' },
    ],
    [
      { x: 46, y: 544, r: 18, warna: '#4f9a85' },
      { x: 68, y: 536, r: 13, warna: '#68b099' },
    ],
    [
      { x: 256, y: 732, r: 18, warna: '#4f9a85' },
      { x: 270, y: 710, r: 13, warna: '#68b099' },
    ],
    [
      { x: 162, y: 626, r: 15, warna: '#4f9a85' },
      { x: 176, y: 642, r: 12, warna: '#68b099' },
    ],
    [
      { x: -112, y: 708, r: 24, warna: '#4f9a85' },
      { x: -88, y: 720, r: 17, warna: '#68b099' },
      { x: -124, y: 686, r: 15, warna: '#68b099' },
    ],
    [
      { x: -224, y: 626, r: 18, warna: '#4f9a85' },
      { x: -204, y: 616, r: 14, warna: '#68b099' },
    ],
    [
      { x: -336, y: 558, r: 21, warna: '#4f9a85' },
      { x: -314, y: 548, r: 15, warna: '#68b099' },
      { x: -348, y: 580, r: 14, warna: '#68b099' },
    ],
    [
      { x: -452, y: 714, r: 22, warna: '#4f9a85' },
      { x: -428, y: 726, r: 16, warna: '#68b099' },
    ],
    [
      { x: 42, y: 842, r: 20, warna: '#4f9a85' },
      { x: 68, y: 834, r: 14, warna: '#68b099' },
    ],

    // --- Kuadran Kanan Bawah (SE) ---
    [
      { x: 744, y: 756, r: 23, warna: '#4f9a85' },
      { x: 718, y: 764, r: 16, warna: '#68b099' },
      { x: 762, y: 732, r: 15, warna: '#68b099' },
    ],
    [
      { x: 752, y: 544, r: 18, warna: '#4f9a85' },
      { x: 728, y: 536, r: 13, warna: '#68b099' },
    ],
    [
      { x: 544, y: 742, r: 18, warna: '#4f9a85' },
      { x: 530, y: 720, r: 13, warna: '#68b099' },
    ],
    [
      { x: 646, y: 636, r: 15, warna: '#4f9a85' },
      { x: 630, y: 624, r: 12, warna: '#68b099' },
    ],
    [
      { x: 804, y: 718, r: 22, warna: '#4f9a85' },
      { x: 826, y: 728, r: 16, warna: '#68b099' },
      { x: 792, y: 696, r: 14, warna: '#68b099' },
    ],
    [
      { x: 902, y: 674, r: 18, warna: '#4f9a85' },
      { x: 922, y: 662, r: 14, warna: '#68b099' },
    ],
    [
      { x: 1024, y: 606, r: 22, warna: '#4f9a85' },
      { x: 1046, y: 594, r: 16, warna: '#68b099' },
      { x: 1012, y: 628, r: 15, warna: '#68b099' },
    ],
    [
      { x: 1148, y: 728, r: 21, warna: '#4f9a85' },
      { x: 1172, y: 716, r: 15, warna: '#68b099' },
    ],
    [
      { x: 1262, y: 664, r: 19, warna: '#4f9a85' },
      { x: 1282, y: 676, r: 14, warna: '#68b099' },
    ],
    [
      { x: 764, y: 838, r: 20, warna: '#4f9a85' },
      { x: 790, y: 828, r: 15, warna: '#68b099' },
    ],
  ]);

  /**
   * Helper statis untuk mengambil koordinat lateral (X untuk UTARA/SELATAN, Y untuk TIMUR/BARAT)
   * dari salah satu dari 2 sub-lajur sejajar ('KIRI' atau 'KANAN').
   *
   * @param {'UTARA'|'TIMUR'|'SELATAN'|'BARAT'} idLajur
   * @param {'KIRI'|'KANAN'} [baris='KIRI'] - 'KIRI' (sisi bahu jalan) atau 'KANAN' (sisi pembatas tengah).
   * @param {'MASUK'|'KELUAR'} [tipe='MASUK'] - Lajur menuju persimpangan atau meninggalkan persimpangan.
   * @returns {number}
   */
  static getKoordinatSubLajur(idLajur, baris = 'KIRI', tipe = 'MASUK') {
    const info = RendererKanvas.SUB_LAJUR[String(idLajur).toUpperCase()];
    if (!info) {
      throw new Error(`ID lajur tidak dikenal: ${idLajur}`);
    }
    const grup = info[String(tipe).toUpperCase()] ?? info.MASUK;
    return String(baris).toUpperCase() === 'KANAN' ? grup.KANAN : grup.KIRI;
  }

  /**
   * Helper statis untuk menyusun koordinat { x, y, arah } kendaraan pada sub-lajur tertentu.
   *
   * @param {'UTARA'|'TIMUR'|'SELATAN'|'BARAT'} idLajur
   * @param {'KIRI'|'KANAN'} [baris='KIRI']
   * @param {number} [posisiSepanjangLajur=0] - Koordinat Y (untuk UTARA/SELATAN) atau X (untuk TIMUR/BARAT).
   * @param {'MASUK'|'KELUAR'} [tipe='MASUK']
   * @returns {{ x: number, y: number, arah: number }}
   */
  static getPosisiKendaraan(idLajur, baris = 'KIRI', posisiSepanjangLajur = 0, tipe = 'MASUK') {
    const kunci = String(idLajur).toUpperCase();
    const info = RendererKanvas.SUB_LAJUR[kunci];
    if (!info) {
      throw new Error(`ID lajur tidak dikenal: ${idLajur}`);
    }

    const tipeNorm = String(tipe).toUpperCase() === 'KELUAR' ? 'KELUAR' : 'MASUK';
    const lateral = RendererKanvas.getKoordinatSubLajur(kunci, baris, tipeNorm);
    const arah = tipeNorm === 'KELUAR' ? info.arahKeluar : info.arahMasuk;

    if (info.sumbu === 'x') {
      return { x: lateral, y: posisiSepanjangLajur, arah };
    }
    return { x: posisiSepanjangLajur, y: lateral, arah };
  }

  /**
   * @param {HTMLCanvasElement|CanvasRenderingContext2D} kanvasAtauCtx
   * @param {Object} [opsi={}]
   * @param {boolean} [opsi.autoResize=true] - Otomatis menyesuaikan ukuran kanvas saat jendela diubah ukurannya.
   */
  constructor(kanvasAtauCtx, { autoResize = true } = {}) {
    if (kanvasAtauCtx instanceof CanvasRenderingContext2D) {
      this.ctx = kanvasAtauCtx;
      this.kanvas = kanvasAtauCtx.canvas;
    } else if (kanvasAtauCtx && typeof kanvasAtauCtx.getContext === 'function') {
      this.kanvas = kanvasAtauCtx;
      this.ctx = kanvasAtauCtx.getContext('2d');
    } else {
      throw new Error('RendererKanvas membutuhkan elemen <canvas> atau CanvasRenderingContext2D yang valid.');
    }

    this.lebar = 800;
    this.tinggi = 800;
    this.dpr = 1;

    this._pernahRender = false;
    this._terakhirDaftarLajur = [];
    this._terakhirDaftarKendaraan = [];

    this._onResize = () => {
      this.resize();
      if (this._pernahRender) {
        this.render(this._terakhirDaftarLajur, this._terakhirDaftarKendaraan);
      }
    };

    this.resize();

    if (autoResize && typeof window !== 'undefined') {
      window.addEventListener('resize', this._onResize);
    }
  }

  /**
   * Mengatur ulang resolusi kanvas agar memenuhi layar secara penuh dan tajam sesuai devicePixelRatio.
   *
   * @param {number} [lebar] - Opsional lebar CSS px (default: window.innerWidth).
   * @param {number} [tinggi] - Opsional tinggi CSS px (default: window.innerHeight).
   */
  resize(lebar, tinggi) {
    const targetLebar =
      typeof lebar === 'number' && lebar > 0
        ? lebar
        : typeof window !== 'undefined'
          ? window.innerWidth
          : this.kanvas.width || 800;

    const targetTinggi =
      typeof tinggi === 'number' && tinggi > 0
        ? tinggi
        : typeof window !== 'undefined'
          ? window.innerHeight
          : this.kanvas.height || 800;

    const dpr = typeof window !== 'undefined' ? Math.max(1, window.devicePixelRatio || 1) : 1;

    this.lebar = targetLebar;
    this.tinggi = targetTinggi;
    this.dpr = dpr;

    this.kanvas.width = Math.round(targetLebar * dpr);
    this.kanvas.height = Math.round(targetTinggi * dpr);
    this.kanvas.style.width = `${targetLebar}px`;
    this.kanvas.style.height = `${targetTinggi}px`;
    this.kanvas.style.display = 'block';
  }

  /**
   * Melepas event listener resize bila instance tidak lagi digunakan.
   */
  destroy() {
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this._onResize);
    }
  }

  /**
   * Mengembalikan batas area pandang saat ini dalam sistem koordinat logis (pusat persimpangan di 400, 400).
   * @returns {{ kiri: number, kanan: number, atas: number, bawah: number, lebar: number, tinggi: number, offsetX: number, offsetY: number }}
   */
  getBatasDunia() {
    const { PUSAT } = RendererKanvas.DIMENSI;
    const offsetX = this.lebar / 2 - PUSAT;
    const offsetY = this.tinggi / 2 - PUSAT;

    return {
      kiri: -offsetX,
      kanan: this.lebar - offsetX,
      atas: -offsetY,
      bawah: this.tinggi - offsetY,
      lebar: this.lebar,
      tinggi: this.tinggi,
      offsetX,
      offsetY,
    };
  }

  /**
   * Mengembalikan batas logis area pandang dalam koordinat dunia (tanpa translasi tengah layar).
   * @returns {{ kiri: number, kanan: number, atas: number, bawah: number }}
   */
  getBatasLogis() {
    return {
      kiri: -this.offsetX,
      kanan: this.lebar - this.offsetX,
      atas: -this.offsetY,
      bawah: this.tinggi - this.offsetY,
    };
  }

  /**
   * Alias instance untuk mengambil koordinat sub-lajur ('KIRI' atau 'KANAN').
   */
  getKoordinatSubLajur(idLajur, baris = 'KIRI', tipe = 'MASUK') {
    return RendererKanvas.getKoordinatSubLajur(idLajur, baris, tipe);
  }

  /**
   * Alias instance untuk menyusun objek { x, y, arah } kendaraan pada sub-lajur tertentu.
   */
  getPosisiKendaraan(idLajur, baris = 'KIRI', posisiSepanjangLajur = 0, tipe = 'MASUK') {
    return RendererKanvas.getPosisiKendaraan(idLajur, baris, posisiSepanjangLajur, tipe);
  }

  /**
   * Method render utama: menggambar latar rumput & gundukan organik penuh layar,
   * bentangan jalan persimpangan, marka 2 sub-lajur, rumah & pohon, lampu SUMO,
   * lalu setiap entitas kendaraan.
   *
   * @param {Array<Object>|Object} [daftarLajur=[]]
   * @param {Array<Object>} [daftarKendaraan=[]]
   */
  render(daftarLajur = [], daftarKendaraan = []) {
    this._pernahRender = true;
    this._terakhirDaftarLajur = daftarLajur;
    this._terakhirDaftarKendaraan = daftarKendaraan;

    const ctx = this.ctx;
    const batas = this.getBatasDunia();
    const petaLajur = this._normalisasiDaftarLajur(daftarLajur);

    ctx.save();
    // Reset transformasi ke skala DPR untuk rendering tajam di seluruh layar
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.lebar, this.tinggi);

    // Posisikan titik pusat persimpangan (400, 400) tepat di tengah layar (lebar/2, tinggi/2)
    ctx.translate(batas.offsetX, batas.offsetY);

    // 1. Latar rumput penuh layar + gundukan organik asimetris, aspal jalan, dan marka
    this._gambarLatarRumput(ctx, batas);
    this._gambarPersimpangan(ctx, batas);
    this._gambarMarkaJalan(ctx, batas);

    // 2. Ornamen rumah minimalis dan kumpulan pohon bulat
    this._gambarSemuaRumah(ctx, batas);
    this._gambarSemuaPohon(ctx, batas);

    // 3. Lampu lalu lintas gaya SUMO & balon hitung mundur/Hold
    this._gambarSemuaLampu(ctx, daftarLajur);

    // 4. Entitas kendaraan (polimorfisme gambar(ctx)) dan balon status darurat
    if (Array.isArray(daftarKendaraan)) {
      for (const kendaraan of daftarKendaraan) {
        if (kendaraan && typeof kendaraan.gambar === 'function') {
          kendaraan.gambar(ctx);
        }
        if (kendaraan && kendaraan.sedangDiZonaPrioritas === true) {
          this.#gambarBalonAmbulans(ctx, kendaraan, petaLajur);
        }
      }
    }

    ctx.restore();
  }

  /**
   * Menggambar latar rumput hijau sage lembut memenuhi seluruh viewport
   * serta gundukan hijau sage tua (#8bb09c) yang organik dan asimetris di keempat kuadran.
   *
   * @param {CanvasRenderingContext2D} ctx
   * @param {Object} batas
   */
  _gambarLatarRumput(ctx, batas) {
    const { KOTAK_MIN, KOTAK_MAKS } = RendererKanvas.DIMENSI;
    const { RUMPUT, GUNDUKAN } = RendererKanvas.PALET;

    // Latar rumput dasar penuh hingga seluruh tepi layar
    ctx.fillStyle = RUMPUT;
    ctx.fillRect(batas.kiri - 2, batas.atas - 2, batas.lebar + 4, batas.tinggi + 4);

    // Ukuran ruang rumput dinamis pada masing-masing kuadran
    const wKiri = Math.max(120, KOTAK_MIN - batas.kiri);
    const wKanan = Math.max(120, batas.kanan - KOTAK_MAKS);
    const hAtas = Math.max(120, KOTAK_MIN - batas.atas);
    const hBawah = Math.max(120, batas.bawah - KOTAK_MAKS);

    ctx.fillStyle = GUNDUKAN;

    // 1. Kuadran Kiri Atas (NW): Punggung bukit landai melebar di sisi atas dengan lekukan S lembut
    ctx.beginPath();
    ctx.moveTo(batas.kiri - 2, batas.atas - 2);
    ctx.lineTo(batas.kiri + wKiri * 0.76, batas.atas - 2);
    ctx.bezierCurveTo(
      batas.kiri + wKiri * 0.72,
      batas.atas + hAtas * 0.28,
      batas.kiri + wKiri * 0.50,
      batas.atas + hAtas * 0.24,
      batas.kiri + wKiri * 0.36,
      batas.atas + hAtas * 0.44
    );
    ctx.bezierCurveTo(
      batas.kiri + wKiri * 0.24,
      batas.atas + hAtas * 0.62,
      batas.kiri + wKiri * 0.14,
      batas.atas + hAtas * 0.48,
      batas.kiri - 2,
      batas.atas + hAtas * 0.56
    );
    ctx.closePath();
    ctx.fill();

    // Bukit kecil terpisah lembut di sisi kiri jauh NW (muncul alami di layar lebar)
    if (wKiri > 360) {
      ctx.beginPath();
      ctx.ellipse(
        batas.kiri + wKiri * 0.18,
        batas.atas + hAtas * 0.80,
        Math.min(115, wKiri * 0.14),
        Math.min(48, hAtas * 0.15),
        -0.18,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    // 2. Kuadran Kanan Atas (NE): Tanjung organik memanjang di sisi kanan, lebih ramping di sisi atas
    ctx.beginPath();
    ctx.moveTo(batas.kanan + 2, batas.atas - 2);
    ctx.lineTo(batas.kanan - wKanan * 0.48, batas.atas - 2);
    ctx.bezierCurveTo(
      batas.kanan - wKanan * 0.44,
      batas.atas + hAtas * 0.22,
      batas.kanan - wKanan * 0.32,
      batas.atas + hAtas * 0.36,
      batas.kanan - wKanan * 0.26,
      batas.atas + hAtas * 0.52
    );
    ctx.bezierCurveTo(
      batas.kanan - wKanan * 0.20,
      batas.atas + hAtas * 0.68,
      batas.kanan - wKanan * 0.10,
      batas.atas + hAtas * 0.72,
      batas.kanan + 2,
      batas.atas + hAtas * 0.80
    );
    ctx.closePath();
    ctx.fill();

    // Tambahan kontur melengkung landai di tepi atas tengah NE untuk layar lebar
    if (wKanan > 360) {
      ctx.beginPath();
      ctx.moveTo(batas.kanan - wKanan * 0.74, batas.atas - 2);
      ctx.bezierCurveTo(
        batas.kanan - wKanan * 0.68,
        batas.atas + hAtas * 0.24,
        batas.kanan - wKanan * 0.52,
        batas.atas + hAtas * 0.18,
        batas.kanan - wKanan * 0.44,
        batas.atas - 2
      );
      ctx.closePath();
      ctx.fill();
    }

    // 3. Kuadran Kiri Bawah (SW): Dataran organik membulat asimetris menjorok dari sudut kiri-bawah
    ctx.beginPath();
    ctx.moveTo(batas.kiri - 2, batas.bawah + 2);
    ctx.lineTo(batas.kiri + wKiri * 0.64, batas.bawah + 2);
    ctx.bezierCurveTo(
      batas.kiri + wKiri * 0.58,
      batas.bawah - hBawah * 0.20,
      batas.kiri + wKiri * 0.42,
      batas.bawah - hBawah * 0.24,
      batas.kiri + wKiri * 0.30,
      batas.bawah - hBawah * 0.42
    );
    ctx.bezierCurveTo(
      batas.kiri + wKiri * 0.18,
      batas.bawah - hBawah * 0.60,
      batas.kiri + wKiri * 0.12,
      batas.bawah - hBawah * 0.70,
      batas.kiri - 2,
      batas.bawah - hBawah * 0.74
    );
    ctx.closePath();
    ctx.fill();

    // 4. Kuadran Kanan Bawah (SE): Kontur lembah bergelombang melebar di bawah, pendek di tepi kanan
    ctx.beginPath();
    ctx.moveTo(batas.kanan + 2, batas.bawah + 2);
    ctx.lineTo(batas.kanan - wKanan * 0.80, batas.bawah + 2);
    ctx.bezierCurveTo(
      batas.kanan - wKanan * 0.74,
      batas.bawah - hBawah * 0.24,
      batas.kanan - wKanan * 0.56,
      batas.bawah - hBawah * 0.16,
      batas.kanan - wKanan * 0.40,
      batas.bawah - hBawah * 0.34
    );
    ctx.bezierCurveTo(
      batas.kanan - wKanan * 0.24,
      batas.bawah - hBawah * 0.52,
      batas.kanan - wKanan * 0.14,
      batas.bawah - hBawah * 0.38,
      batas.kanan + 2,
      batas.bawah - hBawah * 0.48
    );
    ctx.closePath();
    ctx.fill();

    // Gundukan organik halus di sisi kanan atas SE untuk variasi layar lebar
    if (wKanan > 360) {
      ctx.beginPath();
      ctx.ellipse(
        batas.kanan - wKanan * 0.16,
        batas.bawah - hBawah * 0.76,
        Math.min(110, wKanan * 0.13),
        Math.min(44, hBawah * 0.14),
        0.22,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
  }

  /**
   * Menggambar badan jalan persimpangan 4 lengan simetris (lebar total 160 px)
   * memanjang penuh sampai seluruh tepi layar dengan sudut tikungan membulat halus.
   *
   * @param {CanvasRenderingContext2D} ctx
   * @param {Object} batas
   */
  _gambarPersimpangan(ctx, batas) {
    const { KOTAK_MIN, KOTAK_MAKS, RADIUS_FILLET: R } = RendererKanvas.DIMENSI;
    const { JALAN, TEPI_TROTOAR } = RendererKanvas.PALET;

    const kiri = Math.min(batas.kiri - 6, KOTAK_MIN - R - 10);
    const kanan = Math.max(batas.kanan + 6, KOTAK_MAKS + R + 10);
    const atas = Math.min(batas.atas - 6, KOTAK_MIN - R - 10);
    const bawah = Math.max(batas.bawah + 6, KOTAK_MAKS + R + 10);

    const bangunPathJalan = () => {
      ctx.beginPath();
      ctx.moveTo(KOTAK_MIN, atas);
      ctx.lineTo(KOTAK_MAKS, atas);

      // Fillet Kanan-Atas -> lengan Timur
      ctx.lineTo(KOTAK_MAKS, KOTAK_MIN - R);
      ctx.arcTo(KOTAK_MAKS, KOTAK_MIN, KOTAK_MAKS + R, KOTAK_MIN, R);
      ctx.lineTo(kanan, KOTAK_MIN);
      ctx.lineTo(kanan, KOTAK_MAKS);

      // Fillet Kanan-Bawah -> lengan Selatan
      ctx.lineTo(KOTAK_MAKS + R, KOTAK_MAKS);
      ctx.arcTo(KOTAK_MAKS, KOTAK_MAKS, KOTAK_MAKS, KOTAK_MAKS + R, R);
      ctx.lineTo(KOTAK_MAKS, bawah);
      ctx.lineTo(KOTAK_MIN, bawah);

      // Fillet Kiri-Bawah -> lengan Barat
      ctx.lineTo(KOTAK_MIN, KOTAK_MAKS + R);
      ctx.arcTo(KOTAK_MIN, KOTAK_MAKS, KOTAK_MIN - R, KOTAK_MAKS, R);
      ctx.lineTo(kiri, KOTAK_MAKS);
      ctx.lineTo(kiri, KOTAK_MIN);

      // Fillet Kiri-Atas -> lengan Utara
      ctx.lineTo(KOTAK_MIN - R, KOTAK_MIN);
      ctx.arcTo(KOTAK_MIN, KOTAK_MIN, KOTAK_MIN, KOTAK_MIN - R, R);
      ctx.closePath();
    };

    ctx.save();
    bangunPathJalan();
    ctx.strokeStyle = TEPI_TROTOAR;
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.fillStyle = JALAN;
    ctx.fill();
    ctx.restore();
  }

  /**
   * Menggambar marka jalan memanjang penuh hingga tepi layar:
   * 1. Penanda zona sensor berupa garis putus-putus tipis HANYA di tepi samping (tanpa garis melintang pemotong jalan).
   * 2. Garis pembatas tengah solid tipis pemisah arah berlawanan.
   * 3. Garis putus-putus pemisah 2 sub-lajur sejajar (baris kiri & kanan) di setiap arah masuk maupun keluar.
   *
   * @param {CanvasRenderingContext2D} ctx
   * @param {Object} batas
   */
  _gambarMarkaJalan(ctx, batas) {
    const { PUSAT } = RendererKanvas.DIMENSI;
    const { MARKA, SENSOR_TEPI } = RendererKanvas.PALET;

    ctx.save();

    // 1. Penanda zona sensor: HANYA garis putus-putus tipis di kedua tepi samping lajur masuk
    // (tidak ada garis melintang yang memotong badan jalan di ujung depan maupun belakang zona sensor)
    ctx.strokeStyle = SENSOR_TEPI;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();

    // UTARA (lajur masuk x ∈ [400, 480], zona sensor y ∈ [70, 310])
    ctx.moveTo(405, 70);
    ctx.lineTo(405, 308);
    ctx.moveTo(475, 70);
    ctx.lineTo(475, 308);

    // SELATAN (lajur masuk x ∈ [320, 400], zona sensor y ∈ [490, 730])
    ctx.moveTo(325, 492);
    ctx.lineTo(325, 730);
    ctx.moveTo(395, 492);
    ctx.lineTo(395, 730);

    // TIMUR (lajur masuk y ∈ [400, 480], zona sensor x ∈ [490, 730])
    ctx.moveTo(492, 405);
    ctx.lineTo(730, 405);
    ctx.moveTo(492, 475);
    ctx.lineTo(730, 475);

    // BARAT (lajur masuk y ∈ [320, 400], zona sensor x ∈ [70, 310])
    ctx.moveTo(70, 325);
    ctx.lineTo(308, 325);
    ctx.moveTo(70, 395);
    ctx.lineTo(308, 395);
    ctx.stroke();

    // 2. Garis pembatas tengah solid tipis (memanjang hingga ujung tepi layar)
    ctx.strokeStyle = MARKA;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'butt';
    ctx.setLineDash([]);
    ctx.beginPath();
    // Utara & Selatan (sumbu x = 400)
    ctx.moveTo(PUSAT, 310);
    ctx.lineTo(PUSAT, batas.atas);
    ctx.moveTo(PUSAT, 490);
    ctx.lineTo(PUSAT, batas.bawah);
    // Barat & Timur (sumbu y = 400)
    ctx.moveTo(310, PUSAT);
    ctx.lineTo(batas.kiri, PUSAT);
    ctx.moveTo(490, PUSAT);
    ctx.lineTo(batas.kanan, PUSAT);
    ctx.stroke();

    // 3. Marka garis putus-putus pemisah 2 sub-lajur sejajar (KIRI & KANAN) di tiap arah
    // Ditarik keluar dari dekat mulut persimpangan hingga tepi layar agar ritme dash simetris
    ctx.strokeStyle = MARKA;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([12, 14]);
    ctx.beginPath();

    // Lengan Utara: x = 360 (keluar: sub-lajur 340 & 380), x = 440 (masuk: sub-lajur 420 & 460)
    ctx.moveTo(360, 304);
    ctx.lineTo(360, batas.atas);
    ctx.moveTo(440, 304);
    ctx.lineTo(440, batas.atas);

    // Lengan Selatan: x = 360 (masuk: sub-lajur 340 & 380), x = 440 (keluar: sub-lajur 420 & 460)
    ctx.moveTo(360, 496);
    ctx.lineTo(360, batas.bawah);
    ctx.moveTo(440, 496);
    ctx.lineTo(440, batas.bawah);

    // Lengan Barat: y = 360 (masuk: sub-lajur 340 & 380), y = 440 (keluar: sub-lajur 420 & 460)
    ctx.moveTo(304, 360);
    ctx.lineTo(batas.kiri, 360);
    ctx.moveTo(304, 440);
    ctx.lineTo(batas.kiri, 440);

    // Lengan Timur: y = 360 (keluar: sub-lajur 340 & 380), y = 440 (masuk: sub-lajur 420 & 460)
    ctx.moveTo(496, 360);
    ctx.lineTo(batas.kanan, 360);
    ctx.moveTo(496, 440);
    ctx.lineTo(batas.kanan, 440);
    ctx.stroke();

    ctx.restore();
  }

  /**
   * Memeriksa apakah sebuah objek ornamen aman dari aspal jalan dan balon waktu lampu.
   * @param {number} x
   * @param {number} y
   * @param {number} margin
   * @returns {boolean}
   */
  _apakahAmanUntukOrnamen(x, y, margin = 20) {
    const { KOTAK_MIN, KOTAK_MAKS } = RendererKanvas.DIMENSI;
    const jarakJalan = 10 + margin;

    if (x > KOTAK_MIN - jarakJalan && x < KOTAK_MAKS + jarakJalan) return false;
    if (y > KOTAK_MIN - jarakJalan && y < KOTAK_MAKS + jarakJalan) return false;

    for (const zona of RendererKanvas.ZONA_BALON) {
      if (
        x + margin > zona.xMin &&
        x - margin < zona.xMax &&
        y + margin > zona.yMin &&
        y - margin < zona.yMax
      ) {
        return false;
      }
    }
    return true;
  }

  /**
   * Menggambar seluruh rumah persegi minimalis yang berada dalam area pandang layar.
   * @param {CanvasRenderingContext2D} ctx
   * @param {Object} batas
   */
  _gambarSemuaRumah(ctx, batas) {
    const pad = 45;
    for (const rumah of RendererKanvas.DAFTAR_RUMAH) {
      if (
        rumah.x < batas.kiri - pad ||
        rumah.x > batas.kanan + pad ||
        rumah.y < batas.atas - pad ||
        rumah.y > batas.bawah + pad
      ) {
        continue;
      }
      if (!this._apakahAmanUntukOrnamen(rumah.x, rumah.y, Math.max(rumah.w, rumah.h) / 2)) {
        continue;
      }
      this._gambarRumah(ctx, rumah);
    }
  }

  /**
   * Menggambar satu unit rumah minimalis (dual-tone roof + drop shadow datar tipis).
   * @param {CanvasRenderingContext2D} ctx
   * @param {Object} rumah
   */
  _gambarRumah(ctx, { x, y, w, h, warna, teduh, orientasi }) {
    const kiri = x - w / 2;
    const atas = y - h / 2;
    const radius = 5;

    ctx.save();

    // Drop shadow datar tipis ke kanan-bawah
    ctx.fillStyle = RendererKanvas.PALET.BAYANGAN_DATAR;
    this._buatPathPersegiMembulat(ctx, kiri + 4, atas + 5, w, h, radius);
    ctx.fill();

    // Bentuk utama rumah + klip atap dua nada
    this._buatPathPersegiMembulat(ctx, kiri, atas, w, h, radius);
    ctx.fillStyle = warna;
    ctx.fill();

    ctx.save();
    ctx.clip();

    ctx.fillStyle = teduh;
    if (orientasi === 'V') {
      ctx.fillRect(x, atas, w / 2, h);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fillRect(x - 0.8, atas, 1.6, h);
    } else {
      ctx.fillRect(kiri, y, w, h / 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fillRect(kiri, y - 0.8, w, 1.6);
    }

    ctx.restore();
    ctx.restore();
  }

  /**
   * Menggambar seluruh kelompok pohon bulat bertumpuk yang berada dalam area pandang layar.
   * @param {CanvasRenderingContext2D} ctx
   * @param {Object} batas
   */
  _gambarSemuaPohon(ctx, batas) {
    const { BAYANGAN_POHON } = RendererKanvas.PALET;
    const pad = 45;

    const kelompokTerlihat = [];
    for (const kelompok of RendererKanvas.KELOMPOK_POHON) {
      const valid = kelompok.filter(
        (kanopi) =>
          kanopi.x >= batas.kiri - pad &&
          kanopi.x <= batas.kanan + pad &&
          kanopi.y >= batas.atas - pad &&
          kanopi.y <= batas.bawah + pad &&
          this._apakahAmanUntukOrnamen(kanopi.x, kanopi.y, kanopi.r)
      );
      if (valid.length > 0) {
        kelompokTerlihat.push(valid);
      }
    }

    ctx.save();

    // Pass 1: Bayangan bulat lembut
    ctx.fillStyle = BAYANGAN_POHON;
    for (const kelompok of kelompokTerlihat) {
      for (const kanopi of kelompok) {
        ctx.beginPath();
        ctx.arc(kanopi.x + 3.5, kanopi.y + 4.5, kanopi.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Pass 2: Kanopi bulat bertumpuk + sorotan datar tipis
    for (const kelompok of kelompokTerlihat) {
      for (const kanopi of kelompok) {
        ctx.fillStyle = kanopi.warna;
        ctx.beginPath();
        ctx.arc(kanopi.x, kanopi.y, kanopi.r, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
        ctx.beginPath();
        ctx.arc(
          kanopi.x - kanopi.r * 0.22,
          kanopi.y - kanopi.r * 0.22,
          kanopi.r * 0.48,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }

    ctx.restore();
  }

  /**
   * Menggambar sinyal lalu lintas gaya SUMO untuk keempat lengan persimpangan.
   * @param {CanvasRenderingContext2D} ctx
   * @param {Array<Object>|Object} daftarLajur
   */
  _gambarSemuaLampu(ctx, daftarLajur) {
    const petaLajur = this._normalisasiDaftarLajur(daftarLajur);

    for (const idLajur of RendererKanvas.URUTAN_LAJUR) {
      const dataLajur = petaLajur.get(idLajur) ?? {
        id: idLajur,
        status: 'MERAH',
        sisaWaktu: 0,
        isHold: false,
      };
      this._gambarLampuLajur(ctx, idLajur, dataLajur);
    }
  }

  /**
   * Menormalisasi input `daftarLajur` (Array, Map, atau Object berindeks ID lajur).
   * @param {Array<Object>|Object} daftarLajur
   * @returns {Map<string, {id: string, status: string, sisaWaktu: number|null, isHold: boolean}>}
   */
  _normalisasiDaftarLajur(daftarLajur) {
    const hasil = new Map();

    const simpanEntry = (item, fallbackId) => {
      if (typeof item === 'string') {
        const statusStr = item.toUpperCase();
        const isHold = statusStr === 'HOLD' || statusStr === 'EMERGENCY_HOLD';
        hasil.set(fallbackId, {
          id: fallbackId,
          status: isHold ? 'HIJAU' : statusStr,
          sisaWaktu: isHold ? 0 : null,
          isHold,
        });
        return;
      }

      if (!item || typeof item !== 'object') return;

      const id = String(
        item.id ?? item.jalur ?? item.idJalur ?? item.nama ?? fallbackId ?? ''
      ).toUpperCase();
      if (!RendererKanvas.KONFIG_SINYAL[id]) return;

      const rawStatus = String(
        item.statusLampu ?? item.status ?? item.fase ?? item.lampu ?? 'MERAH'
      ).toUpperCase();

      const rawSisa = item.sisaWaktu ?? item.waktuTersisa ?? item.sisaDetik ?? item.timer;
      const sisaWaktu = typeof rawSisa === 'number' && Number.isFinite(rawSisa) ? rawSisa : null;

      const eksplisitHold = item.isHold ?? item.modeHold ?? item.emergencyHold ?? item.isEmergencyHold;
      const isHold =
        rawStatus === 'HOLD' ||
        rawStatus === 'EMERGENCY_HOLD' ||
        eksplisitHold === true ||
        (rawStatus === 'HIJAU' && (sisaWaktu === null || (sisaWaktu <= 0 && eksplisitHold !== false)));

      const status =
        rawStatus === 'HOLD' || rawStatus === 'EMERGENCY_HOLD' ? 'HIJAU' : rawStatus;

      hasil.set(id, { id, status, sisaWaktu, isHold });
    };

    if (Array.isArray(daftarLajur)) {
      daftarLajur.forEach((item, idx) => {
        simpanEntry(item, RendererKanvas.URUTAN_LAJUR[idx]);
      });
    } else if (daftarLajur instanceof Map) {
      for (const [kunci, nilai] of daftarLajur.entries()) {
        simpanEntry(nilai, String(kunci).toUpperCase());
      }
    } else if (daftarLajur && typeof daftarLajur === 'object') {
      for (const [kunci, nilai] of Object.entries(daftarLajur)) {
        simpanEntry(nilai, String(kunci).toUpperCase());
      }
    }

    return hasil;
  }

  /**
   * Menggambar batang lampu SUMO (MERAH, KUNING, HIJAU, HOLD) untuk satu lengan.
   * @param {CanvasRenderingContext2D} ctx
   * @param {string} idLajur
   * @param {{status: string, sisaWaktu: number|null, isHold: boolean}} dataLajur
   */
  _gambarLampuLajur(ctx, idLajur, dataLajur) {
    const konfig = RendererKanvas.KONFIG_SINYAL[idLajur];
    if (!konfig) return;

    const { status, sisaWaktu, isHold } = dataLajur;
    const { LAMPU } = RendererKanvas.PALET;

    let gaya = LAMPU.MERAH;
    let segmen = konfig.tertutup;
    let tampilkanBalon = false;

    if (status === 'HIJAU') {
      gaya = LAMPU.HIJAU;
      segmen = konfig.terbuka;
      tampilkanBalon = true;
    } else if (status === 'KUNING') {
      gaya = LAMPU.KUNING;
      segmen = konfig.tertutup;
    } else {
      gaya = LAMPU.MERAH;
      segmen = konfig.tertutup;
    }

    // Batang lampu menyala dengan efek glow lembut
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = gaya.warna;
    ctx.lineWidth = 6;
    ctx.shadowColor = gaya.glow;
    ctx.shadowBlur = 12;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;

    ctx.beginPath();
    ctx.moveTo(segmen.x1, segmen.y1);
    ctx.lineTo(segmen.x2, segmen.y2);
    ctx.stroke();

    // Inti cahaya halus di tengah batang
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(segmen.x1, segmen.y1);
    ctx.lineTo(segmen.x2, segmen.y2);
    ctx.stroke();
    ctx.restore();

    // Balon hitung mundur hijau atau "Hold" hanya saat HIJAU terbuka
    if (tampilkanBalon) {
      const label = isHold ? 'Hold' : `${Math.max(0, sisaWaktu ?? 0).toFixed(2)}s`;
      this._gambarBalonWaktu(ctx, konfig.balon, label, isHold);
    }
  }

  /**
   * Menggambar balon indikator hijau dengan ekor segitiga menunjuk ke garis hijau
   * dan teks putih tebal tabular-nums (`X.XXs`) atau `"Hold"`.
   *
   * @param {CanvasRenderingContext2D} ctx
   * @param {{x: number, y: number, arahEkor: 'KIRI'|'KANAN'|'ATAS'|'BAWAH'}} jangkar
   * @param {string} teks
   * @param {boolean} isHold
   */
  _gambarBalonWaktu(ctx, jangkar, teks, isHold) {
    const warnaBalon = RendererKanvas.PALET.LAMPU.HIJAU.warna;
    const tinggiBalon = 28;
    const radius = 8;
    const jarakDariBatang = 8;
    const panjangEkor = 7;
    const setengahAlasEkor = 5.5;

    ctx.save();

    ctx.font = isHold
      ? '700 13px system-ui, -apple-system, "Segoe UI", sans-serif'
      : '700 13px "SFMono-Regular", ui-monospace, Menlo, Consolas, monospace';

    const lebarTeks = ctx.measureText(teks).width;
    const lebarBalon = Math.max(60, Math.ceil(lebarTeks + 20));

    let boxX = 0;
    let boxY = 0;
    let ujungX = 0;
    let ujungY = 0;
    let alas1X = 0;
    let alas1Y = 0;
    let alas2X = 0;
    let alas2Y = 0;

    switch (jangkar.arahEkor) {
      case 'KIRI': // Lengan UTARA -> balon di kanan bahu jalan
        ujungX = jangkar.x + jarakDariBatang;
        ujungY = jangkar.y;
        boxX = ujungX + panjangEkor;
        boxY = jangkar.y - tinggiBalon / 2;
        alas1X = boxX + 1;
        alas1Y = jangkar.y - setengahAlasEkor;
        alas2X = boxX + 1;
        alas2Y = jangkar.y + setengahAlasEkor;
        break;

      case 'KANAN': // Lengan SELATAN -> balon di kiri bahu jalan
        ujungX = jangkar.x - jarakDariBatang;
        ujungY = jangkar.y;
        boxX = ujungX - panjangEkor - lebarBalon;
        boxY = jangkar.y - tinggiBalon / 2;
        alas1X = boxX + lebarBalon - 1;
        alas1Y = jangkar.y - setengahAlasEkor;
        alas2X = boxX + lebarBalon - 1;
        alas2Y = jangkar.y + setengahAlasEkor;
        break;

      case 'ATAS': // Lengan TIMUR -> balon di bahu rumput bawah
        ujungX = jangkar.x;
        ujungY = jangkar.y + jarakDariBatang;
        boxX = jangkar.x - lebarBalon / 2;
        boxY = ujungY + panjangEkor;
        alas1X = jangkar.x - setengahAlasEkor;
        alas1Y = boxY + 1;
        alas2X = jangkar.x + setengahAlasEkor;
        alas2Y = boxY + 1;
        break;

      case 'BAWAH': // Lengan BARAT -> balon di bahu rumput atas
      default:
        ujungX = jangkar.x;
        ujungY = jangkar.y - jarakDariBatang;
        boxX = jangkar.x - lebarBalon / 2;
        boxY = ujungY - panjangEkor - tinggiBalon;
        alas1X = jangkar.x - setengahAlasEkor;
        alas1Y = boxY + tinggiBalon - 1;
        alas2X = jangkar.x + setengahAlasEkor;
        alas2Y = boxY + tinggiBalon - 1;
        break;
    }

    ctx.fillStyle = warnaBalon;
    ctx.shadowColor = 'rgba(32, 62, 44, 0.22)';
    ctx.shadowBlur = 7;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 2;

    this._buatPathPersegiMembulat(ctx, boxX, boxY, lebarBalon, tinggiBalon, radius);
    ctx.fill();

    // Ekor segitiga menyatu tanpa garis sambungan
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.moveTo(ujungX, ujungY);
    ctx.lineTo(alas1X, alas1Y);
    ctx.lineTo(alas2X, alas2Y);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(teks, boxX + lebarBalon / 2, boxY + tinggiBalon / 2 + 0.5);

    ctx.restore();
  }

  /**
   * Menggambar balon status darurat ringkas di atas koordinat ambulans.
   * Teks sentence case: 'Jalur dibuka' jika lampu lengan HIJAU, 'Prioritas darurat' jika MERAH/KUNING.
   * @param {CanvasRenderingContext2D} ctx
   * @param {Object} kendaraan - Entitas Ambulans yang sedangDiZonaPrioritas.
   * @param {Map<string, {status: string, sisaWaktu: number|null, isHold: boolean}>} petaLajur
   */
  #gambarBalonAmbulans(ctx, kendaraan, petaLajur) {
    const dataLajur = petaLajur.get(kendaraan.jalur) ?? {};
    const teks = dataLajur.status === 'HIJAU' ? 'Jalur dibuka' : 'Prioritas darurat';

    const tinggiBalon = 22;
    const radius = 6;
    const jarakDariKendaraan = 10;
    const panjangEkor = 6;
    const setengahAlasEkor = 4;

    const boxX = kendaraan.x - 50 / 2;
    const boxY = kendaraan.y - tinggiBalon - jarakDariKendaraan;
    const ujungX = kendaraan.x;
    const ujungY = kendaraan.y - jarakDariKendaraan;
    const alas1X = boxX + 50 - 1;
    const alas1Y = boxY + tinggiBalon - setengahAlasEkor;
    const alas2X = boxX + 50 - 1;
    const alas2Y = boxY + tinggiBalon + setengahAlasEkor;

    ctx.save();

    ctx.fillStyle = '#ef4444';
    ctx.shadowColor = 'rgba(32, 62, 44, 0.22)';
    ctx.shadowBlur = 7;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 2;

    this._buatPathPersegiMembulat(ctx, boxX, boxY, 50, tinggiBalon, radius);
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.moveTo(ujungX, ujungY);
    ctx.lineTo(alas1X, alas1Y);
    ctx.lineTo(alas2X, alas2Y);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 11px Poppins, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(teks, boxX + 25, boxY + tinggiBalon / 2 + 0.5);

    ctx.restore();
  }

  /**
   * Helper path persegi panjang bersudut membulat.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} x
   * @param {number} y
   * @param {number} w
   * @param {number} h
   * @param {number} r
   */
  _buatPathPersegiMembulat(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }
}

export default RendererKanvas;