/**
 * GeometriSimpang.js — Satu-satunya sumber koordinat spasial (L0) TrafficSense v2.0
 * Studi kasus: Simpang Empat Jl. Udayana – Plaza Undiksha – Gerbang Rektorat (Gde Manik)
 *
 * Sistem koordinat logis : 1600 x 900 px (rasio 16:9)
 * Aturan lalu lintas     : Lajur kiri Indonesia, tata lajur masuk asimetris 2-2-2-1
 * - UTARA   (Plaza Undiksha)   : 2 masuk (sisi timur), 2 keluar (sisi barat), x ∈ [788, 940], fillet NW/NE r = 14 px,
 *                                median kapsul y ∈ [-12, 384] (menjorok 26 px melewati zebra cross Utara)
 * - TIMUR   (Jl. Udayana)      : 2 masuk (sisi selatan), 2 keluar (sisi utara), y ∈ [384, 544] (sejajar penuh BARAT),
 *                                median kapsul x ∈ [938, 1612] (menjorok 26 px melewati zebra cross Timur)
 * - BARAT   (Jl. Udayana)      : 2 masuk (sisi utara), 2 keluar (sisi selatan), y ∈ [384, 544] (sejajar penuh TIMUR),
 *                                median kapsul dua ujung bulat x ∈ [115, 654] (bukaan x = 0..115 & menjorok 26 px melewati zebra)
 * - SELATAN (Gerbang Rektorat) : 1 masuk (sisi barat), 1 keluar (sisi timur), sudut tajam SW (serong 45°) & SE,
 *                                menyerong 8:-15 (~28.07° dari vertikal), x ∈ [515, 595] di y = 900
 */

const beku = (nilai) => {
  if (nilai !== null && typeof nilai === 'object' && !Object.isFrozen(nilai)) {
    Object.values(nilai).forEach(beku);
    Object.freeze(nilai);
  }
  return nilai;
};

/**
 * Membulatkan angka desimal untuk kestabilan koordinat geometri.
 *
 * @param {number} nilai
 * @param {number} [presisi=2]
 * @returns {number}
 */
const bulatkan = (nilai, presisi = 2) => {
  const faktor = 10 ** presisi;
  return Math.round(nilai * faktor) / faktor;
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

  return bulatkan(total, 2);
};

/**
 * Normal tegak lurus (kiri, 90° searah jarum jam berkebalikan) dari vektor (dx, dy).
 * Titik yang digeser sebesar offsetPx ke arah normal ini berjalan sejajar dengan arah tangen.
 *
 * @param {number} dx
 * @param {number} dy
 * @returns {{ x: number, y: number }}
 */
const normalTegakLurus = (dx, dy) => {
  const panjang = Math.hypot(dx, dy) || 1;
  return { x: -dy / panjang, y: dx / panjang };
};

/**
 * Perpotongan dua garis: titik p + t*d dengan titik q + u*e.
 * Mengembalikan null bila garis sejajar (tidak memotong).
 *
 * @param {{x:number,y:number}} p
 * @param {{x:number,y:number}} d
 * @param {{x:number,y:number}} q
 * @param {{x:number,y:number}} e
 * @returns {{x:number,y:number}|null}
 */
const potongGaris = (p, d, q, e) => {
  const silang = d.x * e.y - d.y * e.x;
  if (Math.abs(silang) < 1e-9) {
    return null;
  }
  const t = ((q.x - p.x) * e.y - (q.y - p.y) * e.x) / silang;
  return {
    x: bulatkan(p.x + d.x * t, 2),
    y: bulatkan(p.y + d.y * t, 2),
  };
};

/**
 * Menurunkan kurva Bézier kuadratik paralel sejajar dengan menggeser p0 tegak lurus
 * vektor (p1 - p0) dan p2 tegak lurus vektor (p2 - p1) sebesar offsetPx, lalu
 * menghitung p1Baru dari perpotongan dua garis singgung yang sudah digeser
 * (fallback geser bisektor bila garis singgung sejajar/lurus).
 *
 * @param {{x:number,y:number}} p0
 * @param {{x:number,y:number}} p1
 * @param {{x:number,y:number}} p2
 * @param {number} offsetPx - Positif ke kiri arah tempuh (normal -dy, dx), negatif ke kanan.
 * @returns {{ p0: {x:number,y:number}, p1: {x:number,y:number}, p2: {x:number,y:number} }}
 */
export function buatBezierParalel(p0, p1, p2, offsetPx) {
  const n0 = normalTegakLurus(p1.x - p0.x, p1.y - p0.y);
  const n1 = normalTegakLurus(p2.x - p1.x, p2.y - p1.y);
  const p0Baru = { x: bulatkan(p0.x + n0.x * offsetPx, 2), y: bulatkan(p0.y + n0.y * offsetPx, 2) };
  const p2Baru = { x: bulatkan(p2.x + n1.x * offsetPx, 2), y: bulatkan(p2.y + n1.y * offsetPx, 2) };

  const d1 = { x: p1.x - p0.x, y: p1.y - p0.y };
  const d2 = { x: p2.x - p1.x, y: p2.y - p1.y };
  let p1Baru = potongGaris(p0Baru, d1, p2Baru, d2);

  if (!p1Baru) {
    const u1 = { x: d1.x / Math.hypot(d1.x, d1.y), y: d1.y / Math.hypot(d1.x, d1.y) };
    const u2 = { x: d2.x / Math.hypot(d2.x, d2.y), y: d2.y / Math.hypot(d2.x, d2.y) };
    const bis = { x: u1.x + u2.x, y: u1.y + u2.y };
    const bPanjang = Math.hypot(bis.x, bis.y) || 1;
    p1Baru = {
      x: bulatkan((p0Baru.x + p2Baru.x) / 2 + (bis.x / bPanjang) * offsetPx, 2),
      y: bulatkan((p0Baru.y + p2Baru.y) / 2 + (bis.y / bPanjang) * offsetPx, 2),
    };
  }

  return { p0: p0Baru, p1: p1Baru, p2: p2Baru };
}

/**
 * Membangun versi paralel sejajar dari kurva CUBIC (p0..p3) dengan menggeser setiap
 * titik kontrol sepanjang normal tegak lurus tangen segmennya sebesar offsetPx.
 * Hasilnya adalah objek kurva lengkap (termasuk panjang & metadata lintasan) siap
 * dipakai Motor di rel motorKiri (-5 px) atau motorKanan (+5 px).
 *
 * @param {{p0,p1,p2,p3,panjang,lenganTujuan,subLajurTujuan,titikKeluar}} kurvaTengah
 * @param {number} offsetPx
 * @returns {{p0,p1,p2,p3,panjang,lenganTujuan,subLajurTujuan,titikKeluar}}
 */
export function buatKurvaParalel(kurvaTengah, offsetPx) {
  const { p0, p1, p2, p3 } = kurvaTengah;
  const sp0 = normalTegakLurus(p1.x - p0.x, p1.y - p0.y);
  const sp1 = normalTegakLurus(p2.x - p1.x, p2.y - p1.y);
  const sp2 = normalTegakLurus(p3.x - p2.x, p3.y - p2.y);
  return buatKurva(
    { x: bulatkan(p0.x + sp0.x * offsetPx, 2), y: bulatkan(p0.y + sp0.y * offsetPx, 2) },
    { x: bulatkan(p1.x + sp1.x * offsetPx, 2), y: bulatkan(p1.y + sp1.y * offsetPx, 2) },
    { x: bulatkan(p2.x + sp2.x * offsetPx, 2), y: bulatkan(p2.y + sp2.y * offsetPx, 2) },
    { x: bulatkan(p3.x + sp2.x * offsetPx, 2), y: bulatkan(p3.y + sp2.y * offsetPx, 2) },
    kurvaTengah.lenganTujuan,
    kurvaTengah.subLajurTujuan,
    kurvaTengah.titikKeluar,
  );
}

/**
 * Menghasilkan titik busur sudut membulat (fillet) khusus sudut barat laut dan timur laut.
 *
 * @param {number} cx
 * @param {number} cy
 * @param {number} radius
 * @param {number} sudutAwal
 * @param {number} sudutAkhir
 * @param {number} [segmen=6]
 * @returns {Array<{ x: number, y: number }>}
 */
function buatBusurFillet(cx, cy, radius, sudutAwal, sudutAkhir, segmen = 6) {
  const titik = [];
  for (let i = 0; i <= segmen; i += 1) {
    const sudut = sudutAwal + ((sudutAkhir - sudutAwal) * i) / segmen;
    titik.push({
      x: bulatkan(cx + radius * Math.cos(sudut), 2),
      y: bulatkan(cy + radius * Math.sin(sudut), 2),
    });
  }
  return titik;
}

/**
 * Membuat poligon tertutup berbentuk kapsul berujung setengah lingkaran untuk pulau median,
 * sehingga renderer dapat melubangi badan aspal dan menampilkan taman satelit asli di bawahnya.
 *
 * @param {'KIRI_KANAN'|'KANAN'|'KIRI'|'BAWAH'|'ATAS'} ujungBulat
 * @param {number} x
 * @param {number} y
 * @param {number} lebar
 * @param {number} tinggi
 * @param {number} [segmenBusur=16]
 * @returns {Array<{ x: number, y: number }>}
 */
function buatPoligonKapsulMedian(ujungBulat, x, y, lebar, tinggi, segmenBusur = 16) {
  const titik = [];
  const x2 = x + lebar;
  const y2 = y + tinggi;

  if (ujungBulat === 'KIRI_KANAN') {
    const r = tinggi / 2;
    const cxKanan = x2 - r;
    const cxKiri = x + r;
    const cy = y + r;
    for (let i = 0; i <= segmenBusur; i += 1) {
      const sudut = -Math.PI / 2 + (Math.PI * i) / segmenBusur;
      titik.push({
        x: bulatkan(cxKanan + r * Math.cos(sudut), 2),
        y: bulatkan(cy + r * Math.sin(sudut), 2),
      });
    }
    for (let i = 0; i <= segmenBusur; i += 1) {
      const sudut = Math.PI / 2 + (Math.PI * i) / segmenBusur;
      titik.push({
        x: bulatkan(cxKiri + r * Math.cos(sudut), 2),
        y: bulatkan(cy + r * Math.sin(sudut), 2),
      });
    }
  } else if (ujungBulat === 'KANAN') {
    const r = tinggi / 2;
    const cx = x2 - r;
    const cy = y + r;
    titik.push({ x, y });
    for (let i = 0; i <= segmenBusur; i += 1) {
      const sudut = -Math.PI / 2 + (Math.PI * i) / segmenBusur;
      titik.push({
        x: bulatkan(cx + r * Math.cos(sudut), 2),
        y: bulatkan(cy + r * Math.sin(sudut), 2),
      });
    }
    titik.push({ x, y: y2 });
  } else if (ujungBulat === 'KIRI') {
    const r = tinggi / 2;
    const cx = x + r;
    const cy = y + r;
    titik.push({ x: x2, y: y2 });
    for (let i = 0; i <= segmenBusur; i += 1) {
      const sudut = Math.PI / 2 + (Math.PI * i) / segmenBusur;
      titik.push({
        x: bulatkan(cx + r * Math.cos(sudut), 2),
        y: bulatkan(cy + r * Math.sin(sudut), 2),
      });
    }
    titik.push({ x: x2, y });
  } else if (ujungBulat === 'BAWAH') {
    const r = lebar / 2;
    const cx = x + r;
    const cy = y2 - r;
    titik.push({ x: x2, y });
    for (let i = 0; i <= segmenBusur; i += 1) {
      const sudut = (Math.PI * i) / segmenBusur;
      titik.push({
        x: bulatkan(cx + r * Math.cos(sudut), 2),
        y: bulatkan(cy + r * Math.sin(sudut), 2),
      });
    }
    titik.push({ x, y });
  } else {
    const r = lebar / 2;
    const cx = x + r;
    const cy = y + r;
    titik.push({ x, y: y2 });
    for (let i = 0; i <= segmenBusur; i += 1) {
      const sudut = Math.PI + (Math.PI * i) / segmenBusur;
      titik.push({
        x: bulatkan(cx + r * Math.cos(sudut), 2),
        y: bulatkan(cy + r * Math.sin(sudut), 2),
      });
    }
    titik.push({ x: x2, y: y2 });
  }

  return titik;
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

// Vektor satuan lengan SELATAN (menyerong eksak rasio 8 : -15 dari barat daya ke timur laut, 28.07° dari vertikal)
const SELATAN_NORM = Math.hypot(8, -15); // 17
const SELATAN_UX = 8 / SELATAN_NORM; //  0.470588
const SELATAN_UY = -15 / SELATAN_NORM; // -0.882353
const SELATAN_NX = 15 / SELATAN_NORM; //  0.882353 (tegak lurus ke arah timur/kanan jalan)
const SELATAN_NY = 8 / SELATAN_NORM; //  0.470588
const SELATAN_ARAH_MASUK = Math.atan2(-15, 8); // -1.080839 rad
const SELATAN_ARAH_KELUAR = Math.atan2(15, -8); //  2.060754 rad
const SELATAN_SUDUT_MELINTANG = Math.atan2(8, 15); //  0.489957 rad (tegak lurus kemiringan jalan)

// Parameter titik acuan lengan SELATAN (x = 515 tepi kiri, x = 595 tepi kanan di y = 900)
const SELATAN_LEBAR_HORIZ_BAWAH = 80;
const SELATAN_LEBAR_TEGAK_LURUS = bulatkan(SELATAN_LEBAR_HORIZ_BAWAH * SELATAN_NX, 2); // 70.59 px
const SELATAN_LEBAR_SUB_LAJUR = bulatkan(SELATAN_LEBAR_TEGAK_LURUS / 2, 2); // 35.29 px

// Pusat zebra cross lengan SELATAN di leher jalan (y = 640, membentang tegak lurus pada y ≈ 615–665)
const SELATAN_ZEBRA_PUSAT = {
  x: bulatkan(555 + ((900 - 640) * 8) / 15, 2), // 693.67
  y: 640,
};

// Garis henti & batang sinyal lengan SELATAN: tepat 5 px di hulu zebra cross (10 + 5 = 15 px hulu dari pusat zebra)
const SELATAN_HENTI_TENGAH = {
  x: bulatkan(SELATAN_ZEBRA_PUSAT.x - 15 * SELATAN_UX, 2), // 686.61
  y: bulatkan(SELATAN_ZEBRA_PUSAT.y - 15 * SELATAN_UY, 2), // 653.24
};
const SELATAN_HENTI_KIRI = {
  x: bulatkan(SELATAN_HENTI_TENGAH.x - SELATAN_LEBAR_SUB_LAJUR * SELATAN_NX, 2), // 655.47
  y: bulatkan(SELATAN_HENTI_TENGAH.y - SELATAN_LEBAR_SUB_LAJUR * SELATAN_NY, 2), // 636.63
};
const SELATAN_HENTI_MASUK_PUSAT = {
  x: bulatkan((SELATAN_HENTI_KIRI.x + SELATAN_HENTI_TENGAH.x) / 2, 2), // 671.04
  y: bulatkan((SELATAN_HENTI_KIRI.y + SELATAN_HENTI_TENGAH.y) / 2, 2), // 644.94
};
const SELATAN_KELUAR_AWAL = {
  x: bulatkan(SELATAN_HENTI_TENGAH.x + (SELATAN_LEBAR_SUB_LAJUR / 2) * SELATAN_NX, 2), // 702.18
  y: bulatkan(SELATAN_HENTI_TENGAH.y + (SELATAN_LEBAR_SUB_LAJUR / 2) * SELATAN_NY, 2), // 661.55
};

// Zona sensor lengan SELATAN: 220 px hulu dari garis henti sepanjang arah masuk
const SELATAN_SENSOR_DX = -220 * SELATAN_UX; // -103.53
const SELATAN_SENSOR_DY = -220 * SELATAN_UY; //  194.12
const SELATAN_SENSOR_MULAI = {
  x: bulatkan(SELATAN_HENTI_MASUK_PUSAT.x + SELATAN_SENSOR_DX, 2), // 567.51
  y: bulatkan(SELATAN_HENTI_MASUK_PUSAT.y + SELATAN_SENSOR_DY, 2), // 839.06
};

export const DIMENSI_KANVAS = beku({
  LEBAR: 1600,
  TINGGI: 900,
  PUSAT: { x: 800, y: 450 },
});

export const UKURAN_JALAN = beku({
  LEBAR_SUB_LAJUR_UTARA: 32,
  LEBAR_SUB_LAJUR_UDAYANA: 34,
  LEBAR_SUB_LAJUR_SELATAN: SELATAN_LEBAR_SUB_LAJUR,
  LEBAR_MEDIAN: 24,
  RADIUS_MEDIAN: 12,
  RADIUS_FILLET_UTARA: 14,
  LEBAR_JALAN_UTARA: 152,
  LEBAR_JALAN_UDAYANA: 160,
  LEBAR_JALAN_SELATAN: SELATAN_LEBAR_TEGAK_LURUS,
  TEBAL_ZEBRA: 20,
  JARAK_GARIS_HENTI_ZEBRA: 5,
  PANJANG_ZONA_SENSOR: 220,
  MARGIN_SPAWN: 60,
  BATAS_UTARA: { xMin: 788, xMax: 940 },
  BATAS_UDAYANA: { yMin: 384, yMax: 544 },
  BATAS_SELATAN_BAWAH: { xMin: 515, xMax: 595, y: 900 },
});

const SUB_KELUAR_UTARA = {
  KIRI: {
    sumbuLateral: 832,
    titikAwal: { x: 832, y: 333 },
    titikKeluar: { x: 832, y: -60 },
  },
  KANAN: {
    sumbuLateral: 864,
    titikAwal: { x: 864, y: 333 },
    titikKeluar: { x: 864, y: -60 },
  },
};

const SUB_KELUAR_TIMUR = {
  KIRI: {
    sumbuLateral: 401,
    titikAwal: { x: 1059, y: 401 },
    titikKeluar: { x: 1748, y: 401 },
  },
  KANAN: {
    sumbuLateral: 435,
    titikAwal: { x: 1059, y: 435 },
    titikKeluar: { x: 1748, y: 435 },
  },
};

const SUB_KELUAR_SELATAN = {
  TUNGGAL: {
    sumbuLateral: SELATAN_KELUAR_AWAL.x,
    titikAwal: { ...SELATAN_KELUAR_AWAL },
    titikKeluar: { x: 543, y: 960 },
  },
};

const SUB_KELUAR_BARAT = {
  KIRI: {
    sumbuLateral: 527,
    titikAwal: { x: 595, y: 527 },
    titikKeluar: { x: -60, y: 527 },
  },
  KANAN: {
    sumbuLateral: 493,
    titikAwal: { x: 595, y: 493 },
    titikKeluar: { x: -60, y: 493 },
  },
};

// Batang sinyal gaya SUMO: berjarak tepat 5 px di hulu zebra cross & pas selebar lajur masuk tanpa menabrak kereb median
const SINYAL_UTARA = {
  tertutup: { x1: 907, y1: 318, x2: 966, y2: 318 },
  terbuka: { x1: 968, y1: 318, x2: 968, y2: 259 },
  balon: { x: 968, y: 288.5, arahEkor: 'KIRI' },
};

const SINYAL_TIMUR = {
  tertutup: { x1: 1059, y1: 479, x2: 1059, y2: 542 },
  terbuka: { x1: 1059, y1: 544, x2: 1122, y2: 544 },
  balon: { x: 1090.5, y: 544, arahEkor: 'ATAS' },
};

// Lengan SELATAN: batang sinyal merah melintang lajur masuk 5 px di hulu zebra cross,
// sudut dalamnya (x2, y2) bertemu tepat di ujung atas garis kuning pemisah arah
const SINYAL_SELATAN = {
  tertutup: {
    x1: bulatkan(SELATAN_HENTI_KIRI.x + 2 * SELATAN_NX, 2), // 657.23
    y1: bulatkan(SELATAN_HENTI_KIRI.y + 2 * SELATAN_NY, 2), // 637.57
    x2: SELATAN_HENTI_TENGAH.x, // 686.61
    y2: SELATAN_HENTI_TENGAH.y, // 653.24
  },
  terbuka: {
    x1: SELATAN_HENTI_KIRI.x, // 655.47
    y1: SELATAN_HENTI_KIRI.y, // 636.63
    x2: bulatkan(SELATAN_HENTI_KIRI.x - 36 * SELATAN_UX, 2), // 638.53
    y2: bulatkan(SELATAN_HENTI_KIRI.y - 36 * SELATAN_UY, 2), // 668.39
  },
  balon: {
    x: bulatkan(SELATAN_HENTI_KIRI.x - 18 * SELATAN_UX, 2), // 647.00
    y: bulatkan(SELATAN_HENTI_KIRI.y - 18 * SELATAN_UY, 2), // 652.51
    arahEkor: 'KANAN',
  },
};

const SINYAL_BARAT = {
  tertutup: { x1: 595, y1: 386, x2: 595, y2: 449 },
  terbuka: { x1: 595, y1: 384, x2: 532, y2: 384 },
  balon: { x: 563.5, y: 384, arahEkor: 'BAWAH' },
};

export const GEOMETRI_LENGAN = beku({
  UTARA: {
    nama: 'UTARA',
    lebarSubLajur: UKURAN_JALAN.LEBAR_SUB_LAJUR_UTARA,
    jumlahSubLajurMasuk: 2,
    jumlahSubLajurKeluar: 2,
    vektorMasuk: { x: 0, y: 1 },
    vektorKeluar: { x: 0, y: -1 },
    normalKiri: { x: 1, y: 0 },
    arahMasuk: Math.PI / 2,
    arahKeluar: -Math.PI / 2,
    titikSpawn: {
      KIRI: { x: 952, y: -60 },
      KANAN: { x: 920, y: -60 },
      pusat: { x: 936, y: -60 },
    },
    titikKeluar: {
      KIRI: { x: 832, y: -60 },
      KANAN: { x: 864, y: -60 },
      pusat: { x: 848, y: -60 },
    },
    garisHenti: {
      x1: 907,
      y1: 318,
      x2: 966,
      y2: 318,
      pusat: { x: 936, y: 318 },
      koordinatUtama: 318,
    },
    subLajurMasuk: {
      KIRI: {
        sumbuLateral: 952,
        spawn: { x: 952, y: -60 },
        garisHenti: { x: 952, y: 318 },
        batasMulaiSensor: { x: 952, y: 113 },
        batasAkhirSensor: { x: 952, y: 318 },
      },
      KANAN: {
        sumbuLateral: 920,
        spawn: { x: 920, y: -60 },
        garisHenti: { x: 920, y: 318 },
        batasMulaiSensor: { x: 920, y: 113 },
        batasAkhirSensor: { x: 920, y: 318 },
      },
    },
    lajurKeluar: SUB_KELUAR_UTARA,
    subLajurKeluar: SUB_KELUAR_UTARA,
    zonaSensor: {
      panjang: 220,
      mulai: { x: 936, y: 98 },
      akhir: { x: 936, y: 318 },
      batasSumbuMin: 98,
      batasSumbuMax: 318,
      kotak: { xMin: 904, xMax: 968, yMin: 98, yMax: 318 },
    },
    batangSinyal: SINYAL_UTARA,
    sinyalSumo: SINYAL_UTARA,
  },

  TIMUR: {
    nama: 'TIMUR',
    lebarSubLajur: UKURAN_JALAN.LEBAR_SUB_LAJUR_UDAYANA,
    jumlahSubLajurMasuk: 2,
    jumlahSubLajurKeluar: 2,
    vektorMasuk: { x: -1, y: 0 },
    vektorKeluar: { x: 1, y: 0 },
    normalKiri: { x: 0, y: 1 },
    arahMasuk: Math.PI,
    arahKeluar: 0,
    titikSpawn: {
      KIRI: { x: 1730, y: 527 },
      KANAN: { x: 1730, y: 493 },
      pusat: { x: 1730, y: 510 },
    },
    titikKeluar: {
      KIRI: { x: 1730, y: 401 },
      KANAN: { x: 1730, y: 435 },
      pusat: { x: 1730, y: 418 },
    },
    garisHenti: {
      x1: 1059,
      y1: 479,
      x2: 1059,
      y2: 542,
      pusat: { x: 1059, y: 510 },
      koordinatUtama: 1059,
    },
    subLajurMasuk: {
      KIRI: {
        sumbuLateral: 527,
        spawn: { x: 1730, y: 527 },
        garisHenti: { x: 1059, y: 527 },
        batasMulaiSensor: { x: 1279, y: 527 },
        batasAkhirSensor: { x: 1059, y: 527 },
      },
      KANAN: {
        sumbuLateral: 493,
        spawn: { x: 1730, y: 493 },
        garisHenti: { x: 1059, y: 493 },
        batasMulaiSensor: { x: 1279, y: 493 },
        batasAkhirSensor: { x: 1059, y: 493 },
      },
    },
    lajurKeluar: SUB_KELUAR_TIMUR,
    subLajurKeluar: SUB_KELUAR_TIMUR,
    zonaSensor: {
      panjang: 220,
      mulai: { x: 1279, y: 510 },
      akhir: { x: 1059, y: 510 },
      batasSumbuMin: 1059,
      batasSumbuMax: 1279,
      kotak: { xMin: 1059, xMax: 1279, yMin: 476, yMax: 544 },
    },
    batangSinyal: SINYAL_TIMUR,
    sinyalSumo: SINYAL_TIMUR,
  },

  SELATAN: {
    nama: 'SELATAN',
    lebarSubLajur: UKURAN_JALAN.LEBAR_SUB_LAJUR_SELATAN,
    jumlahSubLajurMasuk: 1,
    jumlahSubLajurKeluar: 1,
    vektorMasuk: { x: SELATAN_UX, y: SELATAN_UY },
    vektorKeluar: { x: -SELATAN_UX, y: -SELATAN_UY },
    normalKiri: { x: SELATAN_UY, y: -SELATAN_UX },
    arahMasuk: SELATAN_ARAH_MASUK,
    arahKeluar: SELATAN_ARAH_KELUAR,
    titikSpawn: {
      TUNGGAL: { x: 503, y: 960 },
      pusat: { x: 503, y: 960 },
    },
    titikKeluar: {
      TUNGGAL: { x: 543, y: 960 },
      pusat: { x: 543, y: 960 },
    },
    garisHenti: {
      x1: SINYAL_SELATAN.tertutup.x1,
      y1: SINYAL_SELATAN.tertutup.y1,
      x2: SINYAL_SELATAN.tertutup.x2,
      y2: SINYAL_SELATAN.tertutup.y2,
      pusat: { ...SELATAN_HENTI_MASUK_PUSAT },
      koordinatUtama: SELATAN_HENTI_MASUK_PUSAT.y,
    },
    subLajurMasuk: {
      TUNGGAL: {
        sumbuLateral: SELATAN_HENTI_MASUK_PUSAT.x,
        spawn: { x: 503, y: 960 },
        garisHenti: { ...SELATAN_HENTI_MASUK_PUSAT },
        batasMulaiSensor: { ...SELATAN_SENSOR_MULAI },
        batasAkhirSensor: { ...SELATAN_HENTI_MASUK_PUSAT },
      },
    },
    lajurKeluar: SUB_KELUAR_SELATAN,
    subLajurKeluar: SUB_KELUAR_SELATAN,
    zonaSensor: {
      panjang: 220,
      mulai: { ...SELATAN_SENSOR_MULAI },
      akhir: { ...SELATAN_HENTI_MASUK_PUSAT },
      batasSumbuMin: SELATAN_HENTI_MASUK_PUSAT.y,
      batasSumbuMax: SELATAN_SENSOR_MULAI.y,
      poligon: [
        { ...SELATAN_HENTI_KIRI },
        { ...SELATAN_HENTI_TENGAH },
        {
          x: bulatkan(SELATAN_HENTI_TENGAH.x + SELATAN_SENSOR_DX, 2),
          y: bulatkan(SELATAN_HENTI_TENGAH.y + SELATAN_SENSOR_DY, 2),
        },
        {
          x: bulatkan(SELATAN_HENTI_KIRI.x + SELATAN_SENSOR_DX, 2),
          y: bulatkan(SELATAN_HENTI_KIRI.y + SELATAN_SENSOR_DY, 2),
        },
      ],
    },
    batangSinyal: SINYAL_SELATAN,
    sinyalSumo: SINYAL_SELATAN,
  },

  BARAT: {
    nama: 'BARAT',
    lebarSubLajur: UKURAN_JALAN.LEBAR_SUB_LAJUR_UDAYANA,
    jumlahSubLajurMasuk: 2,
    jumlahSubLajurKeluar: 2,
    vektorMasuk: { x: 1, y: 0 },
    vektorKeluar: { x: -1, y: 0 },
    normalKiri: { x: 0, y: -1 },
    arahMasuk: 0,
    arahKeluar: Math.PI,
    titikSpawn: {
      KIRI: { x: -60, y: 401 },
      KANAN: { x: -60, y: 435 },
      pusat: { x: -60, y: 418 },
    },
    titikKeluar: {
      KIRI: { x: -60, y: 527 },
      KANAN: { x: -60, y: 493 },
      pusat: { x: -60, y: 510 },
    },
    garisHenti: {
      x1: 595,
      y1: 386,
      x2: 595,
      y2: 449,
      pusat: { x: 595, y: 418 },
      koordinatUtama: 595,
    },
    subLajurMasuk: {
      KIRI: {
        sumbuLateral: 401,
        spawn: { x: -60, y: 401 },
        garisHenti: { x: 595, y: 401 },
        batasMulaiSensor: { x: 383, y: 401 },
        batasAkhirSensor: { x: 595, y: 401 },
      },
      KANAN: {
        sumbuLateral: 435,
        spawn: { x: -60, y: 435 },
        garisHenti: { x: 595, y: 435 },
        batasMulaiSensor: { x: 383, y: 435 },
        batasAkhirSensor: { x: 595, y: 435 },
      },
    },
    lajurKeluar: SUB_KELUAR_BARAT,
    subLajurKeluar: SUB_KELUAR_BARAT,
    zonaSensor: {
      panjang: 220,
      mulai: { x: 383, y: 418 },
      akhir: { x: 595, y: 418 },
      batasSumbuMin: 383,
      batasSumbuMax: 595,
      kotak: { xMin: 383, xMax: 595, yMin: 384, yMax: 452 },
    },
    batangSinyal: SINYAL_BARAT,
    sinyalSumo: SINYAL_BARAT,
  },
});

// Kontur terpadu badan jalan aspal:
// - Lengan BARAT & TIMUR sejajar penuh dari x = 0..1600 pada y ∈ [384, 544] tanpa offset vertikal
// - Sudut barat laut (NW) & timur laut (NE): lengkungan halus radius 14 px
// - Sudut tenggara (SE) & barat daya (SW): sudut tajam (sharp vertices) tanpa radius lengkung
// - Lengan SELATAN menyentuh y = 900 tepat di x = 515 (tepi kiri) & x = 595 (tepi kanan)
const POLIGON_ASPAL = [
  // Tepi utara lengan BARAT menuju sudut barat laut (fillet r = 14 px)
  { x: -12, y: 384 },
  ...buatBusurFillet(802, 370, 14, Math.PI / 2, 0, 6),
  // Lengan UTARA (Plaza Undiksha, x ∈ [816, 968])
  { x: 816, y: -12 },
  { x: 968, y: -12 },
  // Sudut timur laut (fillet r = 14 px) menuju lengan TIMUR
  ...buatBusurFillet(982, 370, 14, Math.PI, Math.PI / 2, 6),
  // Lengan TIMUR (Jl. Udayana Timur, sejajar y ∈ [384, 544])
  { x: 1612, y: 384 },
  { x: 1612, y: 544 },
  // Sudut tenggara (SE) tajam tanpa radius lengkung
  { x: 789.13, y: 544 },
  // Tepi kanan & kiri lengan SELATAN (tepat x = 595 dan x = 515 pada y = 900)
  { x: 588.6, y: 912 },
  { x: 508.6, y: 912 },
  // Sudut barat daya (SW): bevel dua titik dari tepi kiri SELATAN ke tepi kanan zebra Barat
  // Titik bawah: di garis perpanjangan tepi kiri SELATAN (/) pada y = 614, sejajar 1.5 px di atas
  //   sudut kiri atas zebraCross.SELATAN (y ≈ 615.5), celah aspal ke kiri zebra ~2 px
  // Titik atas: x = tepi kanan zebraCross.BARAT (600 + 20 = 620) pada y = 544 (batas bawah BARAT)
  { x: 667.5, y: 614 },
  { x: 620, y: 544 },
  // Tepi selatan lengan BARAT (sejajar y = 544)
  { x: -12, y: 544 },
];

// 3 Pulau median kapsul tertutup berujung setengah lingkaran (radius 12 px):
// - BARAT & TIMUR sejajar penuh di y ∈ [452, 476] (sumbu vertikal y = 464)
// - BARAT: dimulai dengan setengah lingkaran di x = 115 (bukaan x = 0..115) & menjorok 26 px melewati zebra cross (x = 628 -> 654)
// - TIMUR: dimulai dengan setengah lingkaran menjorok 26 px melewati zebra cross (x = 964 -> 938) hingga x = 1600+
// - UTARA: dimulai dari y = 0 (off-canvas -12) hingga ujung setengah lingkaran menjorok 26 px melewati zebra cross (y = 358 -> 384)
const PULAU_MEDIAN_KOTAK = {
  BARAT: {
    x: 142,
    y: 452,
    lebar: 496, // x ∈ [142, 638] -> menjorok ke kanan -8 px melewati zebra cross Barat (600..620)
    tinggi: 24,
    radius: [12, 12, 12, 12],
  },
  TIMUR: {
    x: 1014, // menjorok ~24 px melewati zebra cross Timur (1034..1054)
    y: 452,
    lebar: 624, // x ∈ [1014, 1638]
    tinggi: 24,
    radius: [12, 0, 0, 12],
  },
  UTARA: {
    x: 880,
    y: -32,
    lebar: 24,
    tinggi: 396, // y ∈ [-32, 364] -> menjorok 26 px melewati zebra cross Utara (323..343)
    radius: [0, 0, 12, 12],
  },
};

const POLIGON_MEDIAN = [
  {
    lengan: 'BARAT',
    ujungBulat: 'KIRI_KANAN',
    kotak: PULAU_MEDIAN_KOTAK.BARAT,
    titik: buatPoligonKapsulMedian(
      'KIRI_KANAN',
      PULAU_MEDIAN_KOTAK.BARAT.x,
      PULAU_MEDIAN_KOTAK.BARAT.y,
      PULAU_MEDIAN_KOTAK.BARAT.lebar,
      PULAU_MEDIAN_KOTAK.BARAT.tinggi,
    ),
  },
  {
    lengan: 'TIMUR',
    ujungBulat: 'KIRI',
    kotak: PULAU_MEDIAN_KOTAK.TIMUR,
    titik: buatPoligonKapsulMedian(
      'KIRI',
      PULAU_MEDIAN_KOTAK.TIMUR.x,
      PULAU_MEDIAN_KOTAK.TIMUR.y,
      PULAU_MEDIAN_KOTAK.TIMUR.lebar,
      PULAU_MEDIAN_KOTAK.TIMUR.tinggi,
    ),
  },
  {
    lengan: 'UTARA',
    ujungBulat: 'BAWAH',
    kotak: PULAU_MEDIAN_KOTAK.UTARA,
    titik: buatPoligonKapsulMedian(
      'BAWAH',
      PULAU_MEDIAN_KOTAK.UTARA.x,
      PULAU_MEDIAN_KOTAK.UTARA.y,
      PULAU_MEDIAN_KOTAK.UTARA.lebar,
      PULAU_MEDIAN_KOTAK.UTARA.tinggi,
    ),
  },
];

// Garis putih putus-putus pembagi 2 sub-lajur pada lengan 2-lajur (berhenti sebelum batang sinyal / garis henti)
const MARKA_PUTUS_SUBLAJUR = [
  { lengan: 'BARAT', tipe: 'MASUK', x1: 0, y1: 418, x2: 589, y2: 418 },
  { lengan: 'BARAT', tipe: 'KELUAR', x1: 0, y1: 510, x2: 595, y2: 510 },
  { lengan: 'TIMUR', tipe: 'KELUAR', x1: 1059, y1: 418, x2: 1670, y2: 418 },
  { lengan: 'TIMUR', tipe: 'MASUK', x1: 1065, y1: 510, x2: 1670, y2: 510 },
  { lengan: 'UTARA', tipe: 'KELUAR', x1: 848, y1: 0, x2: 848, y2: 318 },
  { lengan: 'UTARA', tipe: 'MASUK', x1: 936, y1: 0, x2: 936, y2: 312 },
];

// Garis kuning solid pemisah arah lengan SELATAN: berhenti tepat di sudut dalam batang sinyal Selatan
const MARKA_PEMBAGI_ARAH = [
  {
    lengan: 'SELATAN',
    tipe: 'KUNING_TENGAH',
    x1: SINYAL_SELATAN.tertutup.x2,
    y1: SINYAL_SELATAN.tertutup.y2,
    x2: 555,
    y2: 900,
  },
];

export const BENTUK_JALAN = beku({
  poligonAspal: POLIGON_ASPAL,
  poligonBadanJalan: POLIGON_ASPAL,

  poligonMedian: POLIGON_MEDIAN,
  pulauMedian: PULAU_MEDIAN_KOTAK,

  // Zebra cross ramping (20 px) membentang utuh dari tepi luar ke tepi luar memotong bagian leher kapsul median
  zebraCross: {
    UTARA: [
      {
        x: 818,
        y: 323,
        lebar: 148,
        tinggi: 20,
        sudut: 0,
        orientasi: 'VERTIKAL',
        jumlahGaris: 11,
      },
    ],
    TIMUR: [
      {
        x: 1034,
        y: 386,
        lebar: 20,
        tinggi: 156,
        sudut: 0,
        orientasi: 'HORIZONTAL',
        jumlahGaris: 12,
      },
    ],
    BARAT: [
      {
        x: 600,
        y: 386,
        lebar: 20,
        tinggi: 159,
        sudut: 0,
        orientasi: 'HORIZONTAL',
        jumlahGaris: 12,
      },
    ],
    SELATAN: [
      {
        pusat: { ...SELATAN_ZEBRA_PUSAT },
        lebar: 67,
        tinggi: 20,
        sudut: SELATAN_SUDUT_MELINTANG,
        orientasi: 'VERTIKAL',
        jumlahGaris: 6,
      },
    ],
  },

  markaPembagiArah: MARKA_PEMBAGI_ARAH,
  markaPutusSubLajur: MARKA_PUTUS_SUBLAJUR,

  markaJalan: {
    garisPutusPutus: MARKA_PUTUS_SUBLAJUR,
    garisKuningTengah: MARKA_PEMBAGI_ARAH,
    garisHenti: [
      { lengan: 'UTARA', x1: 879, y1: 333, x2: 938, y2: 333 },
      { lengan: 'TIMUR', x1: 1039, y1: 479, x2: 1039, y2: 542 },
      {
        lengan: 'SELATAN',
        x1: SINYAL_SELATAN.tertutup.x1,
        y1: SINYAL_SELATAN.tertutup.y1,
        x2: SINYAL_SELATAN.tertutup.x2,
        y2: SINYAL_SELATAN.tertutup.y2,
      },
      { lengan: 'BARAT', x1: 595, y1: 386, x2: 595, y2: 449 },
    ],
    tepiZonaSensor: [
      // UTARA
      { lengan: 'UTARA', x1: 907, y1: 98, x2: 907, y2: 314 },
      { lengan: 'UTARA', x1: 966, y1: 98, x2: 966, y2: 314 },
      // TIMUR
      { lengan: 'TIMUR', x1: 1063, y1: 479, x2: 1297, y2: 479 },
      { lengan: 'TIMUR', x1: 1063, y1: 542, x2: 1297, y2: 542 },
      // BARAT
      { lengan: 'BARAT', x1: 383, y1: 386, x2: 591, y2: 386 },
      { lengan: 'BARAT', x1: 383, y1: 449, x2: 591, y2: 449 },
      // SELATAN
      {
        lengan: 'SELATAN',
        x1: SINYAL_SELATAN.tertutup.x1,
        y1: SINYAL_SELATAN.tertutup.y1,
        x2: bulatkan(SINYAL_SELATAN.tertutup.x1 + SELATAN_SENSOR_DX, 2),
        y2: bulatkan(SINYAL_SELATAN.tertutup.y1 + SELATAN_SENSOR_DY, 2),
      },
      {
        lengan: 'SELATAN',
        x1: SINYAL_SELATAN.tertutup.x2,
        y1: SINYAL_SELATAN.tertutup.y2,
        x2: bulatkan(SINYAL_SELATAN.tertutup.x2 + SELATAN_SENSOR_DX, 2),
        y2: bulatkan(SINYAL_SELATAN.tertutup.y2 + SELATAN_SENSOR_DY, 2),
      },
    ],
  },

  panahLajur: [
    { lengan: 'UTARA', subLajur: 'KIRI', x: 952, y: 268, sudut: Math.PI / 2, tipe: 'LURUS_KIRI' },
    { lengan: 'UTARA', subLajur: 'KANAN', x: 920, y: 268, sudut: Math.PI / 2, tipe: 'LURUS_KANAN' },
    { lengan: 'TIMUR', subLajur: 'KIRI', x: 1109, y: 527, sudut: Math.PI, tipe: 'LURUS_KIRI' },
    { lengan: 'TIMUR', subLajur: 'KANAN', x: 1109, y: 493, sudut: Math.PI, tipe: 'LURUS_KANAN' },
    { lengan: 'BARAT', subLajur: 'KIRI', x: 545, y: 401, sudut: 0, tipe: 'LURUS_KIRI' },
    { lengan: 'BARAT', subLajur: 'KANAN', x: 545, y: 435, sudut: 0, tipe: 'LURUS_KANAN' },
    {
      lengan: 'SELATAN',
      subLajur: 'TUNGGAL',
      x: bulatkan(SELATAN_HENTI_MASUK_PUSAT.x - 50 * SELATAN_UX, 2),
      y: bulatkan(SELATAN_HENTI_MASUK_PUSAT.y - 50 * SELATAN_UY, 2),
      sudut: SELATAN_ARAH_MASUK,
      tipe: 'SEMUA_ARAH',
    },
  ],
});

/**
 * Tabel lengkap 15 lintasan Cubic Bezier valid (tersinkronisasi dengan garis henti 5 px hulu zebra,
 * ujung kapsul median yang menjorok 26 px, serta kemiringan lengan SELATAN 28.07°):
 * - UTARA   : 4 (KIRI: LURUS, BELOK_KIRI | KANAN: LURUS, BELOK_KANAN)
 * - TIMUR   : 4 (KIRI: LURUS, BELOK_KIRI | KANAN: LURUS, BELOK_KANAN)
 * - BARAT   : 4 (KIRI: LURUS, BELOK_KIRI | KANAN: LURUS, BELOK_KANAN)
 * - SELATAN : 3 (TUNGGAL: LURUS, BELOK_KIRI, BELOK_KANAN)
 */
export const KURVA_LINTASAN = beku({
  UTARA: {
    KIRI: {
      LURUS: buatKurva(
        { x: 952, y: 318 },
        { x: 952, y: 371 },
        { x: 808.06, y: 463.02 },
        { ...SELATAN_KELUAR_AWAL },
        'SELATAN',
        'TUNGGAL',
        { x: 543, y: 960 },
      ),
      BELOK_KIRI: buatKurva(
        { x: 952, y: 318 },
        { x: 952, y: 369 },
        { x: 968, y: 393 },
        { x: 1039, y: 393 },
        'TIMUR',
        'KIRI',
        { x: 1660, y: 393 },
      ),
    },
    KANAN: {
      LURUS: buatKurva(
        { x: 920, y: 318 },
        { x: 920, y: 381 },
        { x: 796.3, y: 485.08 },
        { ...SELATAN_KELUAR_AWAL },
        'SELATAN',
        'TUNGGAL',
        { x: 543, y: 960 },
      ),
      BELOK_KANAN: buatKurva(
        { x: 920, y: 318 },
        { x: 920, y: 417 },
        { x: 752, y: 485 },
        { x: 595, y: 485 },
        'BARAT',
        'KANAN',
        { x: -60, y: 485 },
      ),
    },
  },

  TIMUR: {
    KIRI: {
      LURUS: buatKurva(
        { x: 1059, y: 527 },
        { x: 860, y: 527 },
        { x: 732, y: 527 },
        { x: 595, y: 527 },
        'BARAT',
        'KIRI',
        { x: -60, y: 527 },
      ),
      BELOK_KIRI: buatKurva(
        { x: 1059, y: 527 },
        { x: 745, y: 527 },
        { x: 777.47, y: 528.37 },
        { ...SELATAN_KELUAR_AWAL },
        'SELATAN',
        'TUNGGAL',
        { x: 543, y: 960 },
      ),
    },
    KANAN: {
      LURUS: buatKurva(
        { x: 1059, y: 493 },
        { x: 860, y: 493 },
        { x: 732, y: 493 },
        { x: 595, y: 493 },
        'BARAT',
        'KANAN',
        { x: -60, y: 493 },
      ),
      BELOK_KANAN: buatKurva(
        { x: 1059, y: 493 },
        { x: 888, y: 493 },
        { x: 864, y: 430 },
        { x: 864, y: 318 },
        'UTARA',
        'KANAN',
        { x: 864, y: -60 },
      ),
    },
  },

  BARAT: {
    KIRI: {
      LURUS: buatKurva(
        { x: 595, y: 401 },
        { x: 724, y: 401 },
        { x: 860, y: 401 },
        { x: 1039, y: 401 },
        'TIMUR',
        'KIRI',
        { x: 1710, y: 401 },
      ),
      BELOK_KIRI: buatKurva(
        { x: 595, y: 401 },
        { x: 792, y: 401 },
        { x: 832, y: 398 },
        { x: 832, y: 318 },
        'UTARA',
        'KIRI',
        { x: 832, y: -60 },
      ),
    },
    KANAN: {
      LURUS: buatKurva(
        { x: 595, y: 435 },
        { x: 724, y: 435 },
        { x: 860, y: 435 },
        { x: 1039, y: 435 },
        'TIMUR',
        'KANAN',
        { x: 1710, y: 435 },
      ),
      BELOK_KANAN: buatKurva(
        { x: 595, y: 435 },
        { x: 742, y: 435 },
        { x: 763.36, y: 554.84 },
        { ...SELATAN_KELUAR_AWAL },
        'SELATAN',
        'TUNGGAL',
        { x: 543, y: 960 },
      ),
    },
  },

  SELATAN: {
    TUNGGAL: {
      LURUS: buatKurva(
        { ...SELATAN_HENTI_MASUK_PUSAT },
        {
          x: bulatkan(SELATAN_HENTI_MASUK_PUSAT.x + 140 * SELATAN_UX, 2), // 736.92
          y: bulatkan(SELATAN_HENTI_MASUK_PUSAT.y + 140 * SELATAN_UY, 2), // 521.41
        },
        { x: 832, y: 452 },
        { x: 832, y: 333 },
        'UTARA',
        'KIRI',
        { x: 832, y: -60 },
      ),
      BELOK_KIRI: buatKurva(
        { ...SELATAN_HENTI_MASUK_PUSAT },
        {
          x: bulatkan(SELATAN_HENTI_MASUK_PUSAT.x + 122 * SELATAN_UX, 2), // 728.45
          y: bulatkan(SELATAN_HENTI_MASUK_PUSAT.y + 122 * SELATAN_UY, 2), // 537.29
        },
        { x: 702, y: 519 },
        { x: 595, y: 519 },
        'BARAT',
        'KIRI',
        { x: -60, y: 519 },
      ),
      BELOK_KANAN: buatKurva(
        { ...SELATAN_HENTI_MASUK_PUSAT },
        {
          x: bulatkan(SELATAN_HENTI_MASUK_PUSAT.x + 160 * SELATAN_UX, 2), // 746.33
          y: bulatkan(SELATAN_HENTI_MASUK_PUSAT.y + 160 * SELATAN_UY, 2), // 503.76
        },
        { x: 855, y: 427 },
        { x: 1039, y: 427 },
        'TIMUR',
        'KANAN',
        { x: 1660, y: 427 },
      ),
    },
  },
});

/**
 * Tabel lintasan motor berduabelar (sub-sub-lajur) untuk setiap rute:
 * - tengah  (0 px)  -> Mobil, Truk, Ambulans (kurva utama KURVA_LINTASAN)
 * - motorKiri  (-5 px) -> Motor relMotor -1
 * - motorKanan (+5 px) -> Motor relMotor +1
 * Setiap entri adalah objek kurva lengkap (p0..p3 + metadata) siap dipakai Kendaraan.
 */
export const KURVA_LINTASAN_MOTOR = beku((() => {
  const hasil = {};
  const relNama = { '-1': 'motorKiri', '1': 'motorKanan' };
  for (const jalan of Object.keys(KURVA_LINTASAN)) {
    hasil[jalan] = {};
    for (const sub of Object.keys(KURVA_LINTASAN[jalan])) {
      hasil[jalan][sub] = {};
      for (const arah of Object.keys(KURVA_LINTASAN[jalan][sub])) {
        const tengah = KURVA_LINTASAN[jalan][sub][arah];
        hasil[jalan][sub][arah] = {
          tengah,
          motorKiri: buatKurvaParalel(tengah, -4),
          motorKanan: buatKurvaParalel(tengah, +4),
        };
      }
    }
  }
  return hasil;
})());

export default beku({
  DIMENSI_KANVAS,
  UKURAN_JALAN,
  GEOMETRI_LENGAN,
  BENTUK_JALAN,
  KURVA_LINTASAN,
  hitungTitikBezier,
  hitungArahBezier,
  hitungPanjangBezier,
});