/**
 * Kendaraan.js — Hierarki entitas kendaraan (L1) TrafficSense v2.0
 * Studi kasus: Simpang Empat Jl. Udayana – Plaza Undiksha – Gerbang Rektorat (Gde Manik)
 *
 * Hierarki PBO:
 *   Kendaraan (superclass abstrak/dasar)
 *   ├── Motor    (mendukung berhenti sejajar 2 motor dalam satu sub-lajur)
 *   ├── Mobil    (sedan/MPV standar, 1.0 SMP)
 *   ├── Truk     (kendaraan berat/logistik kampus, 2.5 SMP)
 *   └── Ambulans (kendaraan darurat, prioritas menerobos dengan kewaspadaan & strobo merah-biru)
 */

import {
  ARAH_BELOK,
  ATURAN_SUBLAJUR,
  KINEMATIKA,
  SPEK_KENDARAAN,
} from '../config/Konstanta.js';
import {
  DIMENSI_KANVAS,
  GEOMETRI_LENGAN,
  KURVA_LINTASAN,
  KURVA_LINTASAN_MOTOR,
  hitungArahBezier,
  hitungTitikBezier,
} from '../config/GeometriSimpang.js';

export const FASE_LINTASAN = Object.freeze({
  MENDEKAT: 'MENDEKAT',
  MENYEBERANG_BEZIER: 'MENYEBERANG_BEZIER',
  MENINGGALKAN: 'MENINGGALKAN',
});

const PALET_WARNA = Object.freeze({
  MOTOR: ['#e11d48', '#2563eb', '#0f766e', '#1f2937', '#d97706', '#f8fafc'],
  MOBIL: ['#e2e8f0', '#334155', '#1d4ed8', '#b91c1c', '#475569', '#0f766e', '#f8fafc'],
  TRUK: ['#d97706', '#0284c7', '#15803d', '#c2410c'],
  AMBULANS: ['#f8fafc'],
});

const CACHE_TABEL_BUSUR = new WeakMap();
const JUMLAH_SEGMEN_BUSUR = 40;

/**
 * Membangun atau mengambil tabel panjang busur (arc-length LUT) untuk kurva Cubic Bezier
 * agar pergerakan kendaraan sepanjang kurva berlangsung linier terhadap jarak tempuh.
 *
 * @param {{ p0: {x: number, y: number}, p1: {x: number, y: number}, p2: {x: number, y: number}, p3: {x: number, y: number}, panjang: number }} kurva
 * @returns {{ kumulatif: Float64Array, totalPanjang: number, segmen: number }}
 */
function ambilTabelBusur(kurva) {
  let tabel = CACHE_TABEL_BUSUR.get(kurva);
  if (tabel) {
    return tabel;
  }

  const kumulatif = new Float64Array(JUMLAH_SEGMEN_BUSUR + 1);
  let titikSebelumnya = kurva.p0;
  let total = 0;

  for (let i = 1; i <= JUMLAH_SEGMEN_BUSUR; i += 1) {
    const t = i / JUMLAH_SEGMEN_BUSUR;
    const titikSekarang = hitungTitikBezier(kurva, t);
    total += Math.hypot(
      titikSekarang.x - titikSebelumnya.x,
      titikSekarang.y - titikSebelumnya.y,
    );
    kumulatif[i] = total;
    titikSebelumnya = titikSekarang;
  }

  tabel = {
    kumulatif,
    totalPanjang: total > 0 ? total : (kurva.panjang || 1),
    segmen: JUMLAH_SEGMEN_BUSUR,
  };
  CACHE_TABEL_BUSUR.set(kurva, tabel);
  return tabel;
}

/**
 * Mengonversi jarak tempuh sepanjang busur (piksel) menjadi parameter Bezier t dalam [0, 1].
 *
 * @param {{ kumulatif: Float64Array, totalPanjang: number, segmen: number }} tabel
 * @param {number} jarak
 * @returns {number}
 */
function jarakKeParameterT(tabel, jarak) {
  const { kumulatif, totalPanjang, segmen } = tabel;
  if (jarak <= 0) return 0;
  if (jarak >= totalPanjang) return 1;

  let kiri = 0;
  let kanan = segmen;
  while (kiri < kanan) {
    const tengah = (kiri + kanan) >> 1;
    if (kumulatif[tengah] < jarak) {
      kiri = tengah + 1;
    } else {
      kanan = tengah;
    }
  }

  const indeksAtas = Math.max(1, kiri);
  const indeksBawah = indeksAtas - 1;
  const panjangBawah = kumulatif[indeksBawah];
  const panjangAtas = kumulatif[indeksAtas];
  const selisih = panjangAtas - panjangBawah;
  const fraksi = selisih > 1e-6 ? (jarak - panjangBawah) / selisih : 0;

  return (indeksBawah + fraksi) / segmen;
}

/**
 * Memilih warna acak deterministik/standar berdasarkan jenis kendaraan.
 *
 * @param {string} jenis
 * @returns {string}
 */
function pilihWarnaDefault(jenis) {
  const daftar = PALET_WARNA[jenis] || PALET_WARNA.MOBIL;
  const indeks = Math.floor(Math.random() * daftar.length);
  return daftar[indeks];
}

/**
 * Menggambar persegi panjang bersudut bulat kompatibel lintas peramban.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} lebar
 * @param {number} tinggi
 * @param {number} radius
 */
function jalurPersegiBulat(ctx, x, y, lebar, tinggi, radius) {
  const r = Math.min(radius, lebar / 2, tinggi / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + lebar - r, y);
  ctx.quadraticCurveTo(x + lebar, y, x + lebar, y + r);
  ctx.lineTo(x + lebar, y + tinggi - r);
  ctx.quadraticCurveTo(x + lebar, y + tinggi, x + lebar - r, y + tinggi);
  ctx.lineTo(x + r, y + tinggi);
  ctx.quadraticCurveTo(x, y + tinggi, x, y + tinggi - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Superclass abstrak/dasar untuk seluruh entitas kendaraan TrafficSense v2.0.
 */
export class Kendaraan {
  #id;
  #jenis;
  #jalur;
  #subLajur;
  #arahBelok;

  #panjang;
  #lebar;
  #kecepatanMaks;
  #kecepatanBelokMaks;
  #akselerasi;
  #deselerasi;
  #bobotSmp;
  #warna;

  #geometriAsal;
  #geometriSubLajurMasuk;
  #kurva;
  #tabelBusur;
  #geometriTujuan;

  #pusatX;
  #pusatY;
  #x;
  #y;
  #heading;
  #kecepatan;
  #faseLintasan;
  #jarakBezier;
  #tBezier;
  #jarakKeluar;
  #offsetLateralAktif;
  #relMotor;
  #p0Lateral;
  #p3Lateral;
  #offsetVecX;
  #offsetVecY;

  #sedangBerhenti;
  #sedangMengerem;
  #waktuTunggu;
  #waktuAnimasi;
  #waktuDiam;

  /**
   * @param {Object} konfig
   * @param {string|number} konfig.id
   * @param {'MOTOR'|'MOBIL'|'TRUK'|'AMBULANS'} konfig.jenis
   * @param {'UTARA'|'TIMUR'|'SELATAN'|'BARAT'} konfig.jalur
   * @param {'KIRI'|'KANAN'|'TUNGGAL'} [konfig.subLajur]
   * @param {'LURUS'|'BELOK_KIRI'|'BELOK_KANAN'} [konfig.arahBelok]
   * @param {number} [konfig.x]
   * @param {number} [konfig.y]
   * @param {{ x: number, y: number }} [konfig.posisiAwal]
   * @param {string} [konfig.warna]
   * @param {number} [konfig.kecepatanAwal]
   */
  constructor(konfig = {}) {
    if (new.target === Kendaraan) {
      throw new TypeError(
        'Kelas abstrak Kendaraan tidak dapat diinstansiasi langsung; gunakan subclass Motor, Mobil, Truk, atau Ambulans.',
      );
    }

    const {
      id,
      jenis = 'MOBIL',
      jalur = 'BARAT',
      subLajur,
      arahBelok,
      x,
      y,
      posisiAwal,
      warna,
      kecepatanAwal,
      relMotor,
    } = konfig;

    const geometriAsal = GEOMETRI_LENGAN[jalur];
    if (!geometriAsal) {
      throw new Error(`Jalur tidak dikenal: "${jalur}".`);
    }

    const subLajurEfektif =
      subLajur && geometriAsal.subLajurMasuk[subLajur]
        ? subLajur
        : Object.keys(geometriAsal.subLajurMasuk)[0];

    const arahValidDaftar = ATURAN_SUBLAJUR[jalur]?.[subLajurEfektif] || [ARAH_BELOK.LURUS];
    const arahBelokEfektif =
      arahBelok && arahValidDaftar.includes(arahBelok) ? arahBelok : ARAH_BELOK.LURUS;

    const spek = SPEK_KENDARAAN[jenis];
    if (!spek) {
      throw new Error(`Jenis kendaraan tidak dikenal: "${jenis}".`);
    }

    const geometriSubLajurMasuk = geometriAsal.subLajurMasuk[subLajurEfektif];
    const kurvaTengah = KURVA_LINTASAN[jalur]?.[subLajurEfektif]?.[arahBelokEfektif];
    if (!kurvaTengah) {
      throw new Error(
        `Kurva lintasan tidak ditemukan untuk ${jalur}/${subLajurEfektif}/${arahBelokEfektif}.`,
      );
    }

    const titikSpawn = geometriSubLajurMasuk.spawn;
    const xAwal = Number.isFinite(x)
      ? x
      : Number.isFinite(posisiAwal?.x)
        ? posisiAwal.x
        : titikSpawn.x;
    const yAwal = Number.isFinite(y)
      ? y
      : Number.isFinite(posisiAwal?.y)
        ? posisiAwal.y
        : titikSpawn.y;

    this.#id = id ?? `${jenis}-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    this.#jenis = spek.jenis;
    this.#relMotor = spek.jenis === 'MOTOR' && (relMotor === -1 || relMotor === 1) ? relMotor : 0;
    this.#jalur = jalur;
    this.#subLajur = subLajurEfektif;
    this.#arahBelok = arahBelokEfektif;

    this.#panjang = spek.panjang;
    this.#lebar = spek.lebar;
    this.#kecepatanMaks = spek.kecepatanMaks;
    this.#kecepatanBelokMaks = spek.kecepatanBelokMaks;
    this.#akselerasi = spek.akselerasi;
    this.#deselerasi = spek.deselerasi;
    this.#bobotSmp = spek.bobotSmp;
    this.#warna = warna || pilihWarnaDefault(spek.jenis);

    this.#geometriAsal = geometriAsal;
    this.#geometriSubLajurMasuk = geometriSubLajurMasuk;

    let kurva = kurvaTengah;
    if (this.#jenis === 'MOTOR' && this.#relMotor !== 0) {
      const profil = KURVA_LINTASAN_MOTOR[jalur]?.[subLajurEfektif]?.[arahBelokEfektif];
      const relNama = this.#relMotor === -1 ? 'motorKiri' : 'motorKanan';
      if (profil?.[relNama]) {
        kurva = profil[relNama];
      }
    }

    this.#kurva = kurva;
    this.#tabelBusur = ambilTabelBusur(kurva);
    this.#geometriTujuan = GEOMETRI_LENGAN[kurva.lenganTujuan];

    // 2D offset vector dari titik tengah garis henti sub-lajur ke p0 kurva motor
    // Ini bekerja untuk SEMUA lengan (vertikal, horizontal, diagonal SELATAN)
    let offsetVecX = 0;
    let offsetVecY = 0;
    if (this.#jenis === 'MOTOR' && this.#relMotor !== 0) {
      const subLajurInfo = geometriAsal.subLajurMasuk[subLajurEfektif];
      const titikHentiTengah = subLajurInfo.garisHenti;
      offsetVecX = kurva.p0.x - titikHentiTengah.x;
      offsetVecY = kurva.p0.y - titikHentiTengah.y;
    }
    this.#p0Lateral = this.#jenis === 'MOTOR' && this.#relMotor !== 0 ? kurva.p0 : null;
    this.#p3Lateral = this.#jenis === 'MOTOR' && this.#relMotor !== 0 ? kurva.p3 : null;
    this.#offsetVecX = offsetVecX;
    this.#offsetVecY = offsetVecY;

    this.#pusatX = xAwal;
    this.#pusatY = yAwal;
    this.#x = xAwal;
    this.#y = yAwal;
    this.#heading = geometriAsal.arahMasuk;
    this.#kecepatan = Number.isFinite(kecepatanAwal)
      ? Math.max(0, Math.min(kecepatanAwal, spek.kecepatanMaks))
      : spek.kecepatanMaks * 0.78;
    this.#faseLintasan = FASE_LINTASAN.MENDEKAT;
    this.#jarakBezier = 0;
    this.#tBezier = 0;
    this.#jarakKeluar = 0;
    this.#offsetLateralAktif = 0;

    this.#sedangBerhenti = this.#kecepatan <= KINEMATIKA.AMBANG_BERHENTI;
    this.#sedangMengerem = false;
    this.#waktuTunggu = 0;
    this.#waktuAnimasi = Math.random() * 10;
    this.#waktuDiam = 0;
  }

  // ==================== GETTER PUBLIK ====================

  get id() {
    return this.#id;
  }

  get jenis() {
    return this.#jenis;
  }

  get jalur() {
    return this.#jalur;
  }

  get subLajur() {
    return this.#subLajur;
  }

  get arahBelok() {
    return this.#arahBelok;
  }

  get x() {
    return this.#x;
  }

  get y() {
    return this.#y;
  }

  get heading() {
    return this.#heading;
  }

  get kecepatan() {
    return this.#kecepatan;
  }

  get faseLintasan() {
    return this.#faseLintasan;
  }

  get sedangBerhenti() {
    return this.#sedangBerhenti;
  }

  get waktuTunggu() {
    return this.#waktuTunggu;
  }

  get bobotSmp() {
    return this.#bobotSmp;
  }

  get panjang() {
    return this.#panjang;
  }

  get lebar() {
    return this.#lebar;
  }

  get relMotor() {
    return this.#relMotor;
  }

  get kecepatanMaks() {
    return this.#kecepatanMaks;
  }

  get kecepatanBelokMaks() {
    return this.#kecepatanBelokMaks;
  }

  get akselerasi() {
    return this.#akselerasi;
  }

  get deselerasi() {
    return this.#deselerasi;
  }

  get warna() {
    return this.#warna;
  }

  get sedangMengerem() {
    return this.#sedangMengerem;
  }

  get waktuAnimasi() {
    return this.#waktuAnimasi;
  }

  get tBezier() {
    return this.#tBezier;
  }

  get lenganTujuan() {
    return this.#kurva.lenganTujuan;
  }

  get subLajurTujuan() {
    return this.#kurva.subLajurTujuan;
  }

  get isDarurat() {
    return false;
  }

  // ==================== METODE SPASIAL & METRIK ====================

  /**
   * Mengembalikan proyeksi posisi pusat kendaraan sepanjang vektor masuk lengan asal
   * diukur dari titik spawn sub-lajur (memudahkan pengurutan termasuk pada lengan SELATAN miring).
   *
   * @returns {number}
   */
  posisiLongitudinal() {
    const spawn = this.#geometriSubLajurMasuk.spawn;
    const v = this.#geometriAsal.vektorMasuk;
    return (this.#pusatX - spawn.x) * v.x + (this.#pusatY - spawn.y) * v.y;
  }

  /**
   * Menghitung jarak bertanda (piksel) dari bumper depan kendaraan ke garis henti lengan asal.
   * Bernilai positif sebelum garis henti, 0 tepat di garis henti, dan negatif setelah melewatinya.
   *
   * @returns {number}
   */
  jarakKeGarisHenti() {
    if (this.#faseLintasan === FASE_LINTASAN.MENDEKAT) {
      const gh = this.#geometriSubLajurMasuk.garisHenti;
      const v = this.#geometriAsal.vektorMasuk;
      const jarakPusat = (gh.x - this.#pusatX) * v.x + (gh.y - this.#pusatY) * v.y;
      return jarakPusat - this.#panjang / 2;
    }

    if (this.#faseLintasan === FASE_LINTASAN.MENYEBERANG_BEZIER) {
      return -(this.#jarakBezier + this.#panjang / 2);
    }

    return -(this.#tabelBusur.totalPanjang + this.#jarakKeluar + this.#panjang / 2);
  }

  /**
   * Mengecek apakah kendaraan telah meninggalkan persimpangan dan melewati batas luar kanvas.
   *
   * @returns {boolean}
   */
  sudahKeluarLayar() {
    if (this.#faseLintasan !== FASE_LINTASAN.MENINGGALKAN) {
      return false;
    }

    const margin = Math.max(KINEMATIKA.MARGIN_SPAWN_LAYAR, this.#panjang);
    return (
      this.#x < -margin ||
      this.#x > DIMENSI_KANVAS.LEBAR + margin ||
      this.#y < -margin ||
      this.#y > DIMENSI_KANVAS.TINGGI + margin
    );
  }

  // ==================== HOOK POLIMORFIK (UNTUK SUBCLASS) ====================

  /**
   * Menentukan apakah kendaraan diizinkan melewati garis henti pada status lampu tertentu.
   *
   * @protected
   * @param {'HIJAU'|'KUNING'|'MERAH'} statusLampu
   * @param {number} jarakBumper
   * @param {number} jarakHentiAman
   * @returns {boolean}
   */
  _bolehMenerobosLampu(statusLampu, jarakBumper, jarakHentiAman) {
    if (statusLampu === 'HIJAU') {
      return true;
    }
    // Sudah melewati garis henti (komitmen mengosongkan simpang)
    if (jarakBumper < -KINEMATIKA.CELAH_AMAN_GARIS_HENTI) {
      return true;
    }
    // Zona dilema saat lampu kuning: lanjutkan bila sudah terlalu dekat untuk berhenti mulus
    if (statusLampu === 'KUNING' && jarakBumper < jarakHentiAman * 0.85) {
      return true;
    }
    return false;
  }

  /**
   * Memilih kendaraan penghalang terdekat di depan pada fase MENDEKAT.
   * Dapat di-override oleh subclass (misalnya Motor sejajar).
   *
   * @protected
   * @param {Object} konteks
   * @returns {{ kendaraan: Kendaraan|null, jarakBersih: number }}
   */
  _cariPenghalangMendekat(konteks) {
    const kandidat = this._ambilDaftarKandidatSejalur(konteks);
    const v = this.#geometriAsal.vektorMasuk;

    let terdekat = null;
    let jarakBersihMin = Infinity;

    for (let i = 0; i < kandidat.length; i += 1) {
      const lain = kandidat[i];
      if (!lain || lain === this) continue;
      if (lain.jalur !== this.#jalur || lain.subLajur !== this.#subLajur) continue;
      if (lain.faseLintasan === FASE_LINTASAN.MENINGGALKAN) continue;

      // Motor filter: skip hanya jika relMotor berbeda DAN lateral distance >= 6px
      if (this instanceof Motor && lain instanceof Motor && this.#relMotor !== lain.relMotor) {
        const dxLat = lain.x - this.#x;
        const dyLat = lain.y - this.#y;
        const jarakLateral = Math.abs(-dxLat * v.y + dyLat * v.x);
        if (jarakLateral >= 6) continue;
      }

      const jarakPusat = (lain.x - this.#pusatX) * v.x + (lain.y - this.#pusatY) * v.y;
      if (jarakPusat <= 0) continue;

      const jarakBersih = jarakPusat - (this.#panjang + lain.panjang) / 2;
      if (jarakBersih < jarakBersihMin) {
        jarakBersihMin = jarakBersih;
        terdekat = lain;
      }
    }

    // Tambahan: cek kendaraan yang baru masuk MENYEBERANG_BEZIER di dekat garis henti
    // (jarakTempuhBezier < panjang kendaraan + 24 px) agar motor di belakang tidak menabrak
    const semua = konteks?.semuaKendaraan || konteks?.daftarKendaraan || konteks?.kendaraanSejalur;
    if (Array.isArray(semua)) {
      for (let i = 0; i < semua.length; i += 1) {
        const lain = semua[i];
        if (!lain || lain === this) continue;
        if (lain.jalur !== this.#jalur || lain.subLajur !== this.#subLajur) continue;
        if (lain.faseLintasan !== FASE_LINTASAN.MENYEBERANG_BEZIER) continue;

        // Motor filter: skip hanya jika relMotor berbeda DAN lateral distance >= 6px
        if (this instanceof Motor && lain instanceof Motor && this.#relMotor !== lain.relMotor) {
          const dxLat = lain.x - this.#x;
          const dyLat = lain.y - this.#y;
          const jarakLateral = Math.abs(-dxLat * v.y + dyLat * v.x);
          if (jarakLateral >= 6) continue;
        }

        const jarakPusat = (lain.x - this.#pusatX) * v.x + (lain.y - this.#pusatY) * v.y;
        const jarakTempuhBezier = -jarakPusat - this.#panjang / 2;
        if (jarakTempuhBezier < 0 && jarakTempuhBezier > -(lain.panjang + 24)) {
          const jarakBersih = -jarakTempuhBezier - (this.#panjang + lain.panjang) / 2;
          if (jarakBersih < jarakBersihMin) {
            jarakBersihMin = jarakBersih;
            terdekat = lain;
          }
        }
      }
    }

    return { kendaraan: terdekat, jarakBersih: jarakBersihMin };
  }

  /**
   * Menyesuaikan kecepatan target atau akselerasi khusus subclass.
   *
   * @protected
   * @param {number} targetKecepatan
   * @param {Object} konteks
   * @param {number} jarakBumper
   * @returns {{ targetKecepatan: number, faktorAkselerasi: number }}
   */
  _sesuaikanKinematika(targetKecepatan, konteks, jarakBumper) {
    return { targetKecepatan, faktorAkselerasi: 1 };
  }

  /**
   * Menghitung offset lateral (piksel terhadap sumbu sub-lajur, positif ke normalKiri).
   * Di-override oleh Motor untuk perilaku berhenti sejajar.
   *
   * @protected
   * @param {number} dt
   * @param {Object} konteks
   * @param {number} jarakBumper
   * @returns {number}
   */
  _hitungOffsetLateral(dt, konteks, jarakBumper) {
    if (Math.abs(this.#offsetLateralAktif) < 0.05) {
      return 0;
    }
    const lajuKembali = 30 * dt;
    if (Math.abs(this.#offsetLateralAktif) <= lajuKembali) {
      return 0;
    }
    return this.#offsetLateralAktif - Math.sign(this.#offsetLateralAktif) * lajuKembali;
  }

  /**
   * Helper internal untuk mengumpulkan daftar kendaraan relevan pada jalur yang sama.
   *
   * @protected
   * @param {Object} konteks
   * @returns {Kendaraan[]}
   */
  _ambilDaftarKandidatSejalur(konteks) {
    if (!konteks) return [];
    const sumber =
      konteks.kendaraanSejalur ||
      konteks.daftarKendaraan ||
      konteks.semuaKendaraan ||
      null;

    if (Array.isArray(sumber)) {
      return sumber;
    }
    if (konteks.kendaraanDepan) {
      return [konteks.kendaraanDepan];
    }
    return [];
  }

  // ==================== MESIN STATUS KINEMATIKA 2D ====================

  /**
   * Memperbarui posisi, arah hadap, kecepatan, dan fase lintasan kendaraan dalam satu langkah waktu.
   *
   * @param {number} dt - Delta waktu dalam detik
   * @param {Object} [konteks={}] - Informasi sinyal lampu & kendaraan sekitar
   */
  update(dt, konteks = {}) {
    const delta = Math.max(0, Math.min(Number(dt) || 0, KINEMATIKA.MAX_DELTA_TIME));
    if (delta <= 0) {
      return;
    }

    this.#waktuAnimasi += delta;

    const statusLampu = konteks.statusLampu || konteks.lampu || konteks.warnaLampu || 'HIJAU';

    if (this.#faseLintasan === FASE_LINTASAN.MENDEKAT) {
      this.#perbaruiFaseMendekat(delta, statusLampu, konteks);
    } else if (this.#faseLintasan === FASE_LINTASAN.MENYEBERANG_BEZIER) {
      this.#perbaruiFaseBezier(delta, konteks);
    } else {
      this.#perbaruiFaseMeninggalkan(delta, konteks);
    }

    this.#sedangBerhenti = this.#kecepatan <= KINEMATIKA.AMBANG_BERHENTI;
    if (this.#sedangBerhenti && this.#faseLintasan === FASE_LINTASAN.MENDEKAT) {
      this.#waktuTunggu += delta;
    }

    // Jarak bumper ke garis henti (digunakan oleh failsafe deadlock di bawah)
    const gh = this.#geometriSubLajurMasuk.garisHenti;
    const v = this.#geometriAsal.vektorMasuk;
    const jarakPusatKeGarisHenti = (gh.x - this.#pusatX) * v.x + (gh.y - this.#pusatY) * v.y;
    const jarakBumper = jarakPusatKeGarisHenti - this.#panjang / 2;

    // Failsafe pemecah deadlock: kendaraan yang berhenti >1.5s di dalam zona persimpangan
    // saat lampu HIJAU/KUNING diizinkan melaju terlebih dahulu tanpa tertahan kendaraan
    // di samping/belakangnya.
    const dalamPersimpangan = jarakBumper < 0;
    const lampuHidup = statusLampu === 'HIJAU' || statusLampu === 'KUNING';
    if (dalamPersimpangan && lampuHidup && this.#kecepatan < 0.5) {
      this.#waktuDiam += delta;
    } else {
      this.#waktuDiam = 0;
    }

    if (this.#waktuDiam > 1500) {
      this.#kecepatan = this.#kecepatanMaks;
      this.#sedangMengerem = false;
    }
  }

  #perbaruiFaseMendekat(dt, statusLampu, konteks) {
    const v = this.#geometriAsal.vektorMasuk;
    const normal = this.#geometriAsal.normalKiri;
    const gh = this.#geometriSubLajurMasuk.garisHenti;

    const jarakPusatKeGarisHenti = (gh.x - this.#pusatX) * v.x + (gh.y - this.#pusatY) * v.y;
    const jarakBumper = jarakPusatKeGarisHenti - this.#panjang / 2;
    const jarakHentiAman = (this.#kecepatan * this.#kecepatan) / (2 * this.#deselerasi);

    let targetKecepatan = this.#kecepatanMaks;

    // 1. Evaluasi lampu lalu lintas pada garis henti
    const bolehLewat = this._bolehMenerobosLampu(statusLampu, jarakBumper, jarakHentiAman);
    // Saat HOLD (preemption ambulans aktif pada lengan ini), kendaraan reguler tetap diizinkan melaju
    // agar antrean di depan ambulans segera terkuras dan tidak terjadi deadlock di tengah jalur hijau.
    const sedangHold = konteks?.sedangHold === true || konteks?.isHold === true;
    const bolehLewatEfektif = bolehLewat || sedangHold;
    if (!bolehLewatEfektif) {
      const marginGarisHenti = KINEMATIKA.CELAH_AMAN_GARIS_HENTI;
      const ruangKeHenti = Math.max(0, jarakBumper - marginGarisHenti);
      if (ruangKeHenti <= 0.5) {
        targetKecepatan = 0;
      } else {
        const vHentiLampu = Math.sqrt(2 * (this.#deselerasi * 0.9) * ruangKeHenti);
        targetKecepatan = Math.min(targetKecepatan, vHentiLampu);
      }
    }

    // 2. Deselerasi halus sebelum memasuki kurva belok (atau belokan S UTARA/SELATAN)
    const perluPelanTikungan =
      this.#arahBelok !== ARAH_BELOK.LURUS ||
      this.#jalur === 'SELATAN' ||
      this.#kurva.lenganTujuan === 'SELATAN';

    if (perluPelanTikungan) {
      const batasMasuk =
        this.#arahBelok !== ARAH_BELOK.LURUS
          ? this.#kecepatanBelokMaks
          : Math.min(this.#kecepatanMaks, this.#kecepatanBelokMaks * 1.35);

      if (jarakBumper > 0) {
        const vPraBelok = Math.sqrt(
          batasMasuk * batasMasuk + 2 * (this.#deselerasi * 0.72) * jarakBumper,
        );
        targetKecepatan = Math.min(targetKecepatan, vPraBelok);
      } else {
        targetKecepatan = Math.min(targetKecepatan, batasMasuk);
      }
    }

    // 3. Jaga jarak aman (GAP_MIN) dari kendaraan penghalang di depan
    const { kendaraan: penghalang, jarakBersih } = this._cariPenghalangMendekat(konteks);
    if (penghalang) {
      const gapTarget = KINEMATIKA.GAP_MIN;
      const ruangIkut = jarakBersih - gapTarget;

      if (ruangIkut <= 0) {
        targetKecepatan = 0;
      } else {
        const vDepan = penghalang.kecepatan;
        const vAman = Math.sqrt(
          Math.max(0, vDepan * vDepan * 0.92 + 2 * (this.#deselerasi * 0.85) * ruangIkut),
        );
        targetKecepatan = Math.min(targetKecepatan, vAman);
      }
    }

    // 3b. Jaga jarak aman di area persimpangan terhadap kendaraan di depan yang
    //     sudah masuk fase MENYEBERANG_BEZIER (belum keluar dari koridor jalur lurus).
    //     Berlaku lintas sub-lajur/lengannya, mis. kendaraan lurus di belakang kendaraan
    //     yang sedang berbelok kiri di mulut persimpangan.
    const penghalangPersimpangan = this.#cariPenghalangAreaPersimpangan(konteks);
    if (penghalangPersimpangan) {
      const gapTarget = KINEMATIKA.GAP_MIN;
      const ruangIkut = penghalangPersimpangan.jarakBersih - gapTarget;

      if (ruangIkut <= 0) {
        targetKecepatan = 0;
      } else {
        const vDepan = penghalangPersimpangan.kendaraan.kecepatan;
        const vAman = Math.sqrt(
          Math.max(0, vDepan * vDepan * 0.92 + 2 * (this.#deselerasi * 0.85) * ruangIkut),
        );
        targetKecepatan = Math.min(targetKecepatan, vAman);
      }
    }

    // 4. Penyesuaian polimorfik subclass (Ambulans / Motor sejajar)
    const { targetKecepatan: targetFinal, faktorAkselerasi } = this._sesuaikanKinematika(
      targetKecepatan,
      konteks,
      jarakBumper,
    );

    // Failsafe deadlock: kendaraan yang tertahan >1.5s di zona persimpangan saat lampu HIJAU/KUNING
    // dipaksa melaju dengan kecepatan maks agar tidak membeku total di tengah simpang.
    if (this.#waktuDiam > 1500) {
      targetFinal = this.#kecepatanMaks;
    }

    this.#integrasiKecepatan(dt, targetFinal, faktorAkselerasi);

    // 5. Hitung langkah maju dengan batas keras agar tidak menabrak kendaraan depan atau menerobos merah
    let langkah = this.#kecepatan * dt;

    if (penghalang) {
      const batasMaksLangkah = Math.max(0, jarakBersih - KINEMATIKA.GAP_MIN * 0.85);
      if (langkah > batasMaksLangkah) {
        langkah = batasMaksLangkah;
        if (batasMaksLangkah <= 0.25) {
          this.#kecepatan = 0;
        }
      }
    }

    if (!bolehLewatEfektif && jarakBumper > 0) {
      const batasHenti = Math.max(0, jarakBumper - KINEMATIKA.CELAH_AMAN_GARIS_HENTI);
      if (langkah > batasHenti) {
        langkah = batasHenti;
        if (batasHenti <= 0.25) {
          this.#kecepatan = 0;
        }
      }
    }

        // 6. Perbarui offset lateral (0 untuk non-motor, permanen untuk Motor)
        // 6. Perbarui offset lateral (0 untuk non-motor, permanen untuk Motor)
        // Motor: offsetLateralAktif sudah diset dari konstruktor (selisih p0), jangan di-override
        if (this.#jenis !== 'MOTOR') {
          this.#offsetLateralAktif = this._hitungOffsetLateral(dt, konteks, jarakBumper);
        }

        // 7. Transisi mulus menuju fase MENYEBERANG_BEZIER saat bumper depan melewati garis henti.
        //    Pusat kendaraan terus bergerak hingga mencapai P0 kurva, lalu mulai ikuti kurva Bézier.
        if (bolehLewat && langkah >= jarakPusatKeGarisHenti && jarakPusatKeGarisHenti >= -this.#panjang) {
          const jarakPusatKeP0X = this.#kurva.p0.x - this.#pusatX;
          const jarakPusatKeP0Y = this.#kurva.p0.y - this.#pusatY;
          const jarakPusatKeP0 = jarakPusatKeP0X * v.x + jarakPusatKeP0Y * v.y;

          if (jarakPusatKeP0 > 0 && langkah < jarakPusatKeP0) {
            // Pusat belum sampai P0, lanjut fase MENDEKAT
            this.#pusatX += v.x * langkah;
            this.#pusatY += v.y * langkah;
            // Motor: gunakan vektor offset 2D
            if (this.#jenis === 'MOTOR' && (this.#offsetVecX !== 0 || this.#offsetVecY !== 0)) {
              this.#x = this.#pusatX + this.#offsetVecX;
              this.#y = this.#pusatY + this.#offsetVecY;
            } else {
              const offsetLateralMotor = this.#jenis === 'MOTOR' ? this.#offsetLateralAktif : 0;
              this.#x = this.#pusatX + normal.x * offsetLateralMotor;
              this.#y = this.#pusatY + normal.y * offsetLateralMotor;
            }
            this.#heading = this.#geometriAsal.arahMasuk;
            return;
          }

      // Pusat mencapai/melewati P0, transisi ke kurva Bézier
      const sisaLangkah = Math.max(0, langkah - Math.max(0, jarakPusatKeP0));
      this.#faseLintasan = FASE_LINTASAN.MENYEBERANG_BEZIER;
      this.#jarakBezier = sisaLangkah;
      this.#terapkanPosisiBezier(dt);
      return;
    }

    this.#pusatX += v.x * langkah;
    this.#pusatY += v.y * langkah;

    // Motor: gunakan vektor offset 2D dari sumbu tengah (titikHentiTengah) ke p0 kurva
    // Bekerja untuk vertikal, horizontal, DAN diagonal (SELATAN)
    if (this.#jenis === 'MOTOR' && (this.#offsetVecX !== 0 || this.#offsetVecY !== 0)) {
      this.#x = this.#pusatX + this.#offsetVecX;
      this.#y = this.#pusatY + this.#offsetVecY;
    } else {
      const offsetLateralMotor = this.#jenis === 'MOTOR' ? this.#offsetLateralAktif : 0;
      this.#x = this.#pusatX + normal.x * offsetLateralMotor;
      this.#y = this.#pusatY + normal.y * offsetLateralMotor;
    }
    this.#heading = this.#geometriAsal.arahMasuk;
  }

  #perbaruiFaseBezier(dt, konteks) {
    const totalPanjang = this.#tabelBusur.totalPanjang;
    let targetKecepatan = this.#kecepatanMaks;

    if (this.#arahBelok !== ARAH_BELOK.LURUS) {
      // Menjaga kecepatan belok halus lalu mulai akselerasi di 20% akhir kurva
      if (this.#tBezier < 0.8) {
        targetKecepatan = this.#kecepatanBelokMaks;
      } else {
        const progresAkhir = (this.#tBezier - 0.8) / 0.2;
        targetKecepatan =
          this.#kecepatanBelokMaks +
          (this.#kecepatanMaks - this.#kecepatanBelokMaks) * progresAkhir * 0.6;
      }
    } else if (this.#jalur === 'SELATAN' || this.#kurva.lenganTujuan === 'SELATAN') {
      targetKecepatan = Math.min(this.#kecepatanMaks, this.#kecepatanBelokMaks * 1.4);
    }

    // Cegah menabrak kendaraan lebih lambat yang berada tepat di depan pada lintasan/lajur tujuan sama
    const jarakDepan = this.#cariJarakPenghalangLintasan(konteks);
    if (jarakDepan !== null) {
      const ruang = jarakDepan.jarakBersih - KINEMATIKA.GAP_MIN;
      if (ruang <= 0) {
        targetKecepatan = 0;
      } else {
        const vAman = Math.sqrt(
          Math.max(
            0,
            jarakDepan.kendaraan.kecepatan * jarakDepan.kendaraan.kecepatan * 0.9 +
              2 * (this.#deselerasi * 0.85) * ruang,
          ),
        );
        targetKecepatan = Math.min(targetKecepatan, vAman);
      }
    }

    // Cegah menabrak kendaraan di depan di area persimpangan (lintas sub-lajur/lengannya)
    const penghalangPersimpangan = this.#cariPenghalangAreaPersimpangan(konteks);
    if (penghalangPersimpangan) {
      const ruang = penghalangPersimpangan.jarakBersih - KINEMATIKA.GAP_MIN;
      if (ruang <= 0) {
        targetKecepatan = 0;
      } else {
        const vDepan = penghalangPersimpangan.kendaraan.kecepatan;
        const vAman = Math.sqrt(
          Math.max(
            0,
            vDepan * vDepan * 0.9 + 2 * (this.#deselerasi * 0.85) * ruang,
          ),
        );
        targetKecepatan = Math.min(targetKecepatan, vAman);
      }
    }

    this.#integrasiKecepatan(dt, targetKecepatan, 1);
    const langkah = this.#kecepatan * dt;
    this.#jarakBezier += langkah;

    // Redam sisa offset lateral motor secara halus ke sumbu kurva
    if (Math.abs(this.#offsetLateralAktif) > 0.05) {
      const redam = 26 * dt;
      this.#offsetLateralAktif =
        Math.abs(this.#offsetLateralAktif) <= redam
          ? 0
          : this.#offsetLateralAktif - Math.sign(this.#offsetLateralAktif) * redam;
    } else {
      this.#offsetLateralAktif = 0;
    }

    if (this.#jarakBezier >= totalPanjang) {
      const sisaLangkah = this.#jarakBezier - totalPanjang;
      this.#tBezier = 1;
      this.#faseLintasan = FASE_LINTASAN.MENINGGALKAN;
      this.#jarakKeluar = sisaLangkah;
      this.#offsetLateralAktif = 0;

      const vKeluar = this.#geometriTujuan.vektorKeluar;
      this.#pusatX = this.#kurva.p3.x + vKeluar.x * sisaLangkah;
      this.#pusatY = this.#kurva.p3.y + vKeluar.y * sisaLangkah;
      this.#x = this.#pusatX;
      this.#y = this.#pusatY;
      this.#heading = this.#geometriTujuan.arahKeluar;
      return;
    }

    this.#terapkanPosisiBezier(dt);
  }

  #terapkanPosisiBezier(dt) {
    const totalPanjang = this.#tabelBusur.totalPanjang;
    const jarakTerkunci = Math.min(this.#jarakBezier, totalPanjang);
    const t = jarakKeParameterT(this.#tabelBusur, jarakTerkunci);

    this.#tBezier = t;
    const titik = hitungTitikBezier(this.#kurva, t);
    const arah = hitungArahBezier(this.#kurva, t);

    // Normal kiri dari arah tangen kurva: (sin(arah), -cos(arah))
    const normalX = Math.sin(arah);
    const normalY = -Math.cos(arah);

    // Motor: kurva sudah memiliki offset ±4px (motorKiri/motorKanan), offset tambahan = 0
    const offsetLateralMotor = this.#jenis === 'MOTOR' ? 0 : this.#offsetLateralAktif;
    this.#pusatX = titik.x;
    this.#pusatY = titik.y;
    this.#x = titik.x + normalX * offsetLateralMotor;
    this.#y = titik.y + normalY * offsetLateralMotor;
    this.#heading = arah;
  }

  #perbaruiFaseMeninggalkan(dt, konteks) {
    let targetKecepatan = this.#kecepatanMaks;

    const jarakDepan = this.#cariJarakPenghalangKeluar(konteks);
    if (jarakDepan !== null) {
      const ruang = jarakDepan.jarakBersih - KINEMATIKA.GAP_MIN;
      if (ruang <= 0) {
        targetKecepatan = 0;
      } else {
        const vAman = Math.sqrt(
          Math.max(
            0,
            jarakDepan.kendaraan.kecepatan * jarakDepan.kendaraan.kecepatan * 0.92 +
              2 * (this.#deselerasi * 0.85) * ruang,
          ),
        );
        targetKecepatan = Math.min(targetKecepatan, vAman);
      }
    }

    this.#integrasiKecepatan(dt, targetKecepatan, 1);

    const langkah = this.#kecepatan * dt;
    const vKeluar = this.#geometriTujuan.vektorKeluar;

    this.#jarakKeluar += langkah;
    this.#pusatX += vKeluar.x * langkah;
    this.#pusatY += vKeluar.y * langkah;

    // Motor: p3 kurva (motorKiri/motorKanan) sudah membawa offset lateral ±4 px sekali,
    // jangan ditambahkan ulang di fase keluar agar tidak loncat menyamping saat t >= 1.
    if (this.#jenis === 'MOTOR') {
      this.#x = this.#pusatX;
      this.#y = this.#pusatY;
    } else {
      const offsetLateralMotor = this.#jenis === 'MOTOR' ? this.#offsetLateralAktif : 0;
      const normalKeluarX = -vKeluar.y;
      const normalKeluarY = vKeluar.x;
      this.#x = this.#pusatX + normalKeluarX * offsetLateralMotor;
      this.#y = this.#pusatY + normalKeluarY * offsetLateralMotor;
    }
    this.#heading = this.#geometriTujuan.arahKeluar;
  }

  /**
   * Mencari kendaraan di depan yang sudah berada di area persimpangan
   * (fase MENYEBERANG_BEZIER) namun masih di dalam koridor lintasan kendaraan ini,
   * agar kendaraan lurus di belakang tidak menabrak kendaraan yang sedang berbelok.
   *
   * @param {Object} konteks
   * @returns {{ kendaraan: Kendaraan|null, jarakBersih: number }|null}
   */
  #cariPenghalangAreaPersimpangan(konteks) {
    const daftar =
      konteks?.semuaKendaraan ||
      konteks?.daftarKendaraan ||
      konteks?.kendaraanSejalur;
    if (!Array.isArray(daftar) || daftar.length <= 1) return null;

    const cosH = Math.cos(this.#heading);
    const sinH = Math.sin(this.#heading);

    let hasil = null;
    let jarakBersihMin = Infinity;

    for (let i = 0; i < daftar.length; i += 1) {
      const lain = daftar[i];
      if (!lain || lain === this) continue;
      // Hanya kendaraan yang sudah melewati garis henti dan sedang di area persimpangan
      if (lain.faseLintasan !== FASE_LINTASAN.MENYEBERANG_BEZIER) continue;

      const dx = lain.x - this.#x;
      const dy = lain.y - this.#y;

      // Kendaraan depan harus berada di arah depan vektor gerak kendaraan ini
      const proyeksiMaju = dx * cosH + dy * sinH;
      if (proyeksiMaju <= 0) continue;

      // Masih dalam koridor lebar kendaraan (tidak terlalu jauh samping)
      const proyeksiSamping = Math.abs(-dx * sinH + dy * cosH);
      if (proyeksiSamping > (this.#lebar + lain.lebar) * 0.6) continue;

      // Motor filter: skip hanya jika relMotor berbeda DAN lateral distance >= 6px
      if (this instanceof Motor && lain instanceof Motor && this.#relMotor !== lain.relMotor) {
        if (proyeksiSamping >= 6) continue;
      }

      const jarakBersih = proyeksiMaju - (this.#panjang + lain.panjang) / 2;
      if (jarakBersih < jarakBersihMin) {
        jarakBersihMin = jarakBersih;
        hasil = { kendaraan: lain, jarakBersih };
      }
    }

    return hasil;
  }

  #cariJarakPenghalangLintasan(konteks) {
    const daftar = konteks?.semuaKendaraan || konteks?.daftarKendaraan || konteks?.kendaraanSejalur;
    if (!Array.isArray(daftar) || daftar.length <= 1) return null;

    const cosH = Math.cos(this.#heading);
    const sinH = Math.sin(this.#heading);
    let hasil = null;

    for (let i = 0; i < daftar.length; i += 1) {
      const lain = daftar[i];
      if (!lain || lain === this) continue;
      if (lain.faseLintasan === FASE_LINTASAN.MENDEKAT) continue;
      if (
        lain.lenganTujuan !== this.#kurva.lenganTujuan ||
        lain.subLajurTujuan !== this.#kurva.subLajurTujuan
      ) {
        continue;
      }

      const dx = lain.x - this.#x;
      const dy = lain.y - this.#y;
      const proyeksiMaju = dx * cosH + dy * sinH;
      if (proyeksiMaju <= 0) continue;

      const proyeksiSamping = Math.abs(-dx * sinH + dy * cosH);
      if (proyeksiSamping > (this.#lebar + lain.lebar) * 0.55) continue;

      // Motor filter: skip hanya jika relMotor berbeda DAN lateral distance >= 6px
      if (this instanceof Motor && lain instanceof Motor && this.#relMotor !== lain.relMotor) {
        if (proyeksiSamping >= 6) continue;
      }

      const jarakBersih = proyeksiMaju - (this.#panjang + lain.panjang) / 2;
      if (!hasil || jarakBersih < hasil.jarakBersih) {
        hasil = { kendaraan: lain, jarakBersih };
      }
    }

    return hasil;
  }

  #cariJarakPenghalangKeluar(konteks) {
    const daftar = konteks?.semuaKendaraan || konteks?.daftarKendaraan || konteks?.kendaraanSejalur;
    if (!Array.isArray(daftar) || daftar.length <= 1) return null;

    const vKeluar = this.#geometriTujuan.vektorKeluar;
    let hasil = null;

    for (let i = 0; i < daftar.length; i += 1) {
      const lain = daftar[i];
      if (!lain || lain === this) continue;
      if (lain.faseLintasan !== FASE_LINTASAN.MENINGGALKAN) continue;
      if (
        lain.lenganTujuan !== this.#kurva.lenganTujuan ||
        lain.subLajurTujuan !== this.#kurva.subLajurTujuan
      ) {
        continue;
      }

      const dx = lain.x - this.#x;
      const dy = lain.y - this.#y;
      const proyeksiMaju = dx * vKeluar.x + dy * vKeluar.y;
      if (proyeksiMaju <= 0) continue;

      const proyeksiSamping = Math.abs(-dx * vKeluar.y + dy * vKeluar.x);
      if (proyeksiSamping > (this.#lebar + lain.lebar) * 0.55) continue;

      const jarakBersih = proyeksiMaju - (this.#panjang + lain.panjang) / 2;
      if (!hasil || jarakBersih < hasil.jarakBersih) {
        hasil = { kendaraan: lain, jarakBersih };
      }
    }

    return hasil;
  }

  #integrasiKecepatan(dt, targetKecepatan, faktorAkselerasi = 1) {
    const targetTerkunci = Math.max(0, Math.min(targetKecepatan, this.#kecepatanMaks));

    if (targetTerkunci < this.#kecepatan) {
      const penurunan = this.#deselerasi * dt;
      this.#sedangMengerem = this.#kecepatan - targetTerkunci > 6;
      this.#kecepatan = Math.max(targetTerkunci, this.#kecepatan - penurunan);
    } else if (targetTerkunci > this.#kecepatan) {
      const kenaikan = this.#akselerasi * faktorAkselerasi * dt;
      this.#sedangMengerem = false;
      this.#kecepatan = Math.min(targetTerkunci, this.#kecepatan + kenaikan);
    } else {
      this.#sedangMengerem =
        this.#faseLintasan === FASE_LINTASAN.MENDEKAT &&
        this.#kecepatan <= KINEMATIKA.AMBANG_BERHENTI;
    }
  }

  // ==================== RENDERING TOP-DOWN & POLIMORFISME ====================

  /**
   * Menggambar kendaraan lengkap dengan transformasi koordinat, bentuk spesifik subclass,
   * lampu rem, dan lampu sein berkedip bila sedang/akan berbelok.
   *
   * @param {CanvasRenderingContext2D} ctx
   */
  gambar(ctx) {
    ctx.save();
    ctx.translate(this.#x, this.#y);
    ctx.rotate(this.#heading);

    this.gambarBentuk(ctx);
    this.#gambarLampuSein(ctx);

    ctx.restore();
  }

  /**
   * Method abstrak untuk menggambar badan spesifik tiap jenis kendaraan
   * pada sistem koordinat lokal berpusat di (0, 0) menghadap sumbu +x.
   *
   * @param {CanvasRenderingContext2D} ctx
   */
  // eslint-disable-next-line no-unused-vars
  gambarBentuk(ctx) {
    throw new Error('Method gambarBentuk(ctx) wajib di-override oleh subclass Kendaraan.');
  }

  #gambarLampuSein(ctx) {
    if (
      this.#arahBelok === ARAH_BELOK.LURUS ||
      this.#faseLintasan === FASE_LINTASAN.MENINGGALKAN
    ) {
      return;
    }

    const nyala = Math.floor(this.#waktuAnimasi * 5) % 2 === 0;
    if (!nyala) return;

    const setengahPanjang = this.#panjang / 2;
    const setengahLebar = this.#lebar / 2;
    // Koordinat lokal (+x depan, +y kanan, -y kiri)
    const sisiY = this.#arahBelok === ARAH_BELOK.BELOK_KIRI ? -setengahLebar + 1.5 : setengahLebar - 1.5;

    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(setengahPanjang - 2, sisiY, 2.2, 0, Math.PI * 2);
    ctx.arc(-setengahPanjang + 2, sisiY, 2.0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Subclass Motor — Mendukung perilaku berhenti sejajar (2 motor berdampingan dalam 1 sub-lajur)
 * saat melambat mendekati antrean atau garis henti sesuai KINEMATIKA.MOTOR_SEJAJAR.
 */
export class Motor extends Kendaraan {
  #slotSejajar;
  #slotPermanen; // -1 = kiri-dalam, +1 = kanan-dalam, 0 = belum dikunci (tengah)
  #offsetLateral;
  #pasanganId;
  #warnaHelm;

  constructor(konfig = {}) {
    super({ ...konfig, jenis: 'MOTOR' });
    this.#slotSejajar = 0; // 0 = tengah, +1 = sisi kiri sub-lajur, -1 = sisi kanan sub-lajur
    this.#slotPermanen = 0;
    this.#offsetLateral = 0;
    this.#pasanganId = null;

    const paletHelm = ['#0f172a', '#f8fafc', '#dc2626', '#1d4ed8', '#334155', '#eab308'];
    this.#warnaHelm = paletHelm[Math.floor(Math.random() * paletHelm.length)];
  }

  get slotSejajar() {
    return this.#slotSejajar;
  }

  get slotPermanen() {
    return this.#slotPermanen;
  }

  get offsetLateral() {
    return this.#offsetLateral;
  }

  get pasanganId() {
    return this.#pasanganId;
  }

  /**
   * Mengecek apakah motor lain pada sub-lajur yang sama masih berdampingan dengan motor ini.
   *
   * @param {Kendaraan[]} kandidat
   * @returns {Motor|null}
   */
  #cariMotorBerdampingan(kandidat) {
    const tol = KINEMATIKA.MOTOR_SEJAJAR.toleransiLongitudinal;
    const posSendiri = this.posisiLongitudinal();

    for (let i = 0; i < kandidat.length; i += 1) {
      const lain = kandidat[i];
      if (!(lain instanceof Motor) || lain === this) continue;
      if (lain.jalur !== this.jalur || lain.subLajur !== this.subLajur) continue;
      if (lain.faseLintasan !== FASE_LINTASAN.MENDEKAT) continue;

      const selisihS = Math.abs(lain.posisiLongitudinal() - posSendiri);
      if (selisihS <= this.panjang + tol && lain.slotSejajar !== 0 && lain.slotSejajar !== this.#slotSejajar) {
        return lain;
      }
    }
    return null;
  }

  /**
   * Mengecek apakah suatu motor di depan sudah memiliki pasangan pada slot berlawanan.
   *
   * @param {Motor} motorTarget
   * @param {Kendaraan[]} kandidat
   * @returns {boolean}
   */
  #apakahSudahBerpasangan(motorTarget, kandidat) {
    const tol = KINEMATIKA.MOTOR_SEJAJAR.toleransiLongitudinal;
    const posTarget = motorTarget.posisiLongitudinal();
    const slotLawan = motorTarget.slotSejajar !== 0 ? -motorTarget.slotSejajar : -1;

    for (let i = 0; i < kandidat.length; i += 1) {
      const lain = kandidat[i];
      if (!(lain instanceof Motor) || lain === this || lain === motorTarget) continue;
      if (lain.jalur !== this.jalur || lain.subLajur !== this.subLajur) continue;
      if (lain.faseLintasan !== FASE_LINTASAN.MENDEKAT) continue;

      const selisihS = Math.abs(lain.posisiLongitudinal() - posTarget);
      if (selisihS <= this.panjang + tol) {
        if (lain.slotSejajar === slotLawan || lain.pasanganId === motorTarget.id) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Meng-override deteksi penghalang agar 2 motor pada slot sejajar berlawanan
   * tidak saling memblokir, namun tetap menjaga jarak aman terhadap mobil/truk/ambulans
   * serta motor lain pada slot yang sama.
   *
   * @override
   */
  _cariPenghalangMendekat(konteks) {
    if (!KINEMATIKA.MOTOR_SEJAJAR.aktif) {
      return super._cariPenghalangMendekat(konteks);
    }

    const kandidat = this._ambilDaftarKandidatSejalur(konteks);
    const posSendiri = this.posisiLongitudinal();
    const { ambangKecepatan, toleransiLongitudinal } = KINEMATIKA.MOTOR_SEJAJAR;

    // Kumpulkan kendaraan di depan yang masih pada sub-lajur sama
    let motorDepanTerdekat = null;
    let selisihMotorTerdekat = Infinity;

    for (let i = 0; i < kandidat.length; i += 1) {
      const lain = kandidat[i];
      if (!lain || lain === this) continue;
      if (lain.jalur !== this.jalur || lain.subLajur !== this.subLajur) continue;
      if (lain.faseLintasan === FASE_LINTASAN.MENINGGALKAN) continue;

      const selisihS = lain.posisiLongitudinal() - posSendiri;
      if (selisihS <= 0) continue;

      if (selisihS < selisihMotorTerdekat) {
        selisihMotorTerdekat = selisihS;
        motorDepanTerdekat = lain;
      }
    }

    // Evaluasi peluang berpasangan sejajar bila kendaraan tepat di depan adalah Motor yang melambat
    let pasanganAktif = null;
    if (
      motorDepanTerdekat instanceof Motor &&
      motorDepanTerdekat.faseLintasan === FASE_LINTASAN.MENDEKAT &&
      motorDepanTerdekat.kecepatan <= ambangKecepatan &&
      selisihMotorTerdekat <= this.panjang + KINEMATIKA.GAP_MIN + 75 &&
      !this.#apakahSudahBerpasangan(motorDepanTerdekat, kandidat)
    ) {
      const slotDepan = motorDepanTerdekat.slotSejajar !== 0 ? motorDepanTerdekat.slotSejajar : 1;
      this.#slotSejajar = -slotDepan;
      this.#slotPermanen = this.#slotSejajar;
      motorDepanTerdekat.#slotSejajar = slotDepan;
      motorDepanTerdekat.#slotPermanen = slotDepan;
      this.#pasanganId = motorDepanTerdekat.id;
      pasanganAktif = motorDepanTerdekat;
    } else if (this.#pasanganId !== null) {
      const pasanganLama = kandidat.find((k) => k && k.id === this.#pasanganId);
      if (
        pasanganLama instanceof Motor &&
        pasanganLama.faseLintasan === FASE_LINTASAN.MENDEKAT &&
        Math.abs(pasanganLama.posisiLongitudinal() - posSendiri) <= this.panjang + toleransiLongitudinal + 20 &&
        pasanganLama.kecepatan <= ambangKecepatan + 12
      ) {
        pasanganAktif = pasanganLama;
      } else {
        this.#pasanganId = null;
      }
    }

    // Cari penghalang nyata: semua non-motor, atau motor lain selain pasangan di slot berlawanan
    let penghalang = null;
    let jarakBersihMin = Infinity;

    for (let i = 0; i < kandidat.length; i += 1) {
      const lain = kandidat[i];
      if (!lain || lain === this) continue;
      if (lain.jalur !== this.jalur || lain.subLajur !== this.subLajur) continue;
      if (lain.faseLintasan === FASE_LINTASAN.MENINGGALKAN) continue;

      // Abaikan pasangan sejajar yang menempati sisi berlawanan
      if (pasanganAktif && lain === pasanganAktif && this.#slotSejajar !== 0 && lain.slotSejajar !== this.#slotSejajar) {
        continue;
      }

      const selisihS = lain.posisiLongitudinal() - posSendiri;
      if (selisihS <= 0) continue;

      // Motor di samping lateral terlock (≥7 px, slot berlawanan): abaikan sebagai penghalang
      if (
        this instanceof Motor &&
        lain instanceof Motor &&
        this.#slotPermanen !== 0 &&
        lain.slotPermanen !== 0 &&
        this.#slotPermanen !== lain.slotPermanen &&
        Math.abs(this.offsetLateral - lain.offsetLateral) >= 7
      ) {
        continue;
      }

      const jarakBersih = selisihS - (this.panjang + lain.panjang) / 2;
      if (jarakBersih < jarakBersihMin) {
        jarakBersihMin = jarakBersih;
        penghalang = lain;
      }
    }

    return { kendaraan: penghalang, jarakBersih: jarakBersihMin };
  }

  /**
   * Mengatur keselarasan longitudinal saat berhenti sejajar dan jeda akselerasi halus
   * ketika dua motor berangkat bersamaan saat lampu hijau agar tidak bersenggolan.
   *
   * @override
   */
  _sesuaikanKinematika(targetKecepatan, konteks, jarakBumper) {
    if (!KINEMATIKA.MOTOR_SEJAJAR.aktif) {
      return { targetKecepatan, faktorAkselerasi: 1 };
    }

    const kandidat = this._ambilDaftarKandidatSejalur(konteks);
    const posSendiri = this.posisiLongitudinal();
    let target = targetKecepatan;
    let faktorAkselerasi = 1;

    // Bila berpasangan dengan motor di depan, berhenti sejajar (tidak menyalip motor pasangan)
    if (this.#pasanganId !== null) {
      const pasangan = kandidat.find((k) => k && k.id === this.#pasanganId);
      if (pasangan instanceof Motor && pasangan.faseLintasan === FASE_LINTASAN.MENDEKAT) {
        const jarakKeSejajar = pasangan.posisiLongitudinal() - posSendiri - 3;
        if (pasangan.kecepatan <= KINEMATIKA.MOTOR_SEJAJAR.ambangKecepatan) {
          if (jarakKeSejajar <= 0) {
            target = Math.min(target, pasangan.kecepatan);
          } else {
            const vSejajar = Math.sqrt(
              Math.max(
                0,
                pasangan.kecepatan * pasangan.kecepatan +
                  2 * (this.deselerasi * 0.85) * jarakKeSejajar,
              ),
            );
            target = Math.min(target, vSejajar);
          }
        } else if (Math.abs(pasangan.posisiLongitudinal() - posSendiri) < this.panjang + 8) {
          // Saat mulai berangkat bersama di lampu hijau, motor sisi sekunder memberi ruang tipis
          faktorAkselerasi = 0.72;
        }
      }
    } else if (this.#slotSejajar === -1 && jarakBumper < 90) {
      const sebelah = this.#cariMotorBerdampingan(kandidat);
      if (sebelah && sebelah.kecepatan > KINEMATIKA.AMBANG_BERHENTI) {
        faktorAkselerasi = 0.76;
      }
    }

    return { targetKecepatan: target, faktorAkselerasi };
  }

  /**
   * Mengembalikan offset lateral motor berdasarkan rel permanennya.
   *
   * @override
   */
  _hitungOffsetLateral(dt, konteks, jarakBumper) {
    if (!KINEMATIKA.MOTOR_SEJAJAR.aktif) {
      return 0;
    }
    return this.relMotor * KINEMATIKA.MOTOR_SEJAJAR.offsetLateral;
  }

  /**
   * Menggambar sepeda motor tampak atas (ban, bodi ramping, setang, helm pengendara).
   *
   * @override
   */
  gambarBentuk(ctx) {
    const p = this.panjang; // 26
    const l = this.lebar;   // 14
    const sp = p / 2;       // 13
    const sl = l / 2;       // 7

    // Bayangan lembut
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 1.5, sp - 1, sl - 2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Roda depan & belakang
    ctx.fillStyle = '#111827';
    jalurPersegiBulat(ctx, sp - 5.5, -2.1, 5.5, 4.2, 1.5);
    ctx.fill();
    jalurPersegiBulat(ctx, -sp, -2.2, 5.5, 4.4, 1.5);
    ctx.fill();

    // Setang kemudi
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(4.5, -sl + 1.5);
    ctx.lineTo(6, 0);
    ctx.lineTo(4.5, sl - 1.5);
    ctx.stroke();

    // Bodi & tebeng motor
    ctx.fillStyle = this.warna;
    jalurPersegiBulat(ctx, -sp + 2.5, -3.8, p - 6.5, 7.6, 3.2);
    ctx.fill();

    // Jok motor
    ctx.fillStyle = '#1e293b';
    jalurPersegiBulat(ctx, -sp + 4, -3.0, 10, 6.0, 2.2);
    ctx.fill();

    // Bahu pengendara
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.ellipse(-1.5, 0, 3.6, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Helm pengendara
    ctx.fillStyle = this.#warnaHelm;
    ctx.beginPath();
    ctx.arc(0.5, 0, 3.8, 0, Math.PI * 2);
    ctx.fill();

    // Visor helm menghadap depan (+x)
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(1.2, 0, 3.2, -0.75, 0.75);
    ctx.closePath();
    ctx.fill();

    // Lampu depan & belakang
    ctx.fillStyle = '#fef9c3';
    ctx.fillRect(sp - 4, -1.8, 2.2, 3.6);

    ctx.fillStyle = this.sedangMengerem ? '#ff2a2a' : '#b91c1c';
    ctx.fillRect(-sp + 2, -1.8, 2, 3.6);
  }
}

/**
 * Subclass Mobil — Kendaraan penumpang roda empat (1.0 SMP).
 */
export class Mobil extends Kendaraan {
  constructor(konfig = {}) {
    super({ ...konfig, jenis: 'MOBIL' });
  }

  /**
   * Menggambar mobil sedan/MPV tampak atas dengan kaca depan-belakang, atap, spion, dan lampu.
   *
   * @override
   */
  gambarBentuk(ctx) {
    const p = this.panjang; // 44
    const l = this.lebar;   // 24
    const sp = p / 2;       // 22
    const sl = l / 2;       // 12

    // Bayangan kendaraan
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    jalurPersegiBulat(ctx, -sp + 1, -sl + 2.2, p, l, 6);
    ctx.fill();

    // Spion kanan & kiri
    ctx.fillStyle = this.warna;
    ctx.fillRect(5, -sl - 2, 3, 2.5);
    ctx.fillRect(5, sl - 0.5, 3, 2.5);

    // Bodi utama
    ctx.fillStyle = this.warna;
    jalurPersegiBulat(ctx, -sp, -sl, p, l, 6);
    ctx.fill();

    // Garis tepi bodi tipis agar jelas di atas aspal
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Kaca depan (windshield)
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(5, -sl + 3);
    ctx.lineTo(12.5, -sl + 4);
    ctx.lineTo(12.5, sl - 4);
    ctx.lineTo(5, sl - 3);
    ctx.closePath();
    ctx.fill();

    // Kaca belakang
    ctx.beginPath();
    ctx.moveTo(-15.5, -sl + 4);
    ctx.lineTo(-9.5, -sl + 3);
    ctx.lineTo(-9.5, sl - 3);
    ctx.lineTo(-15.5, sl - 4);
    ctx.closePath();
    ctx.fill();

    // Kaca samping
    ctx.fillRect(-9, -sl + 2.4, 13.5, 1.8);
    ctx.fillRect(-9, sl - 4.2, 13.5, 1.8);

    // Panel atap
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    jalurPersegiBulat(ctx, -9, -sl + 4.4, 13.5, l - 8.8, 2.5);
    ctx.fill();

    // Lampu utama depan
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(sp - 2.6, -sl + 2.5, 2.4, 4.2);
    ctx.fillRect(sp - 2.6, sl - 6.7, 2.4, 4.2);

    // Lampu rem belakang
    ctx.fillStyle = this.sedangMengerem ? '#ff3b30' : '#dc2626';
    ctx.fillRect(-sp + 0.4, -sl + 2.5, 2.2, 4.4);
    ctx.fillRect(-sp + 0.4, sl - 6.9, 2.2, 4.4);

  }
}

/**
 * Subclass Truk — Kendaraan berat/logistik/bus rombongan kampus (2.5 SMP).
 */
export class Truk extends Kendaraan {
  constructor(konfig = {}) {
    super({ ...konfig, jenis: 'TRUK' });
  }

  /**
   * Menggambar truk boks tampak atas dengan kompartemen kargo terpisah dan kabin depan.
   *
   * @override
   */
  gambarBentuk(ctx) {
    const p = this.panjang; // 68
    const l = this.lebar;   // 28
    const sp = p / 2;       // 34
    const sl = l / 2;       // 14

    // Bayangan truk
    ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
    jalurPersegiBulat(ctx, -sp + 1.5, -sl + 2.5, p, l, 4);
    ctx.fill();

    // Penghubung sasis antara kargo dan kabin
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(10, -sl + 3.5, 6, l - 7);

    // Boks kargo belakang
    ctx.fillStyle = '#e2e8f0';
    jalurPersegiBulat(ctx, -sp, -sl, 46, l, 3);
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Garis penguat atap boks kargo
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.45)';
    ctx.lineWidth = 1;
    for (let xGaris = -sp + 9; xGaris < 10; xGaris += 9) {
      ctx.beginPath();
      ctx.moveTo(xGaris, -sl + 2);
      ctx.lineTo(xGaris, sl - 2);
      ctx.stroke();
    }

    // Spion kabin
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(sp - 9, -sl - 2.4, 3.5, 2.8);
    ctx.fillRect(sp - 9, sl - 0.4, 3.5, 2.8);

    // Kabin depan truk
    ctx.fillStyle = this.warna;
    jalurPersegiBulat(ctx, 14, -sl + 1, 20, l - 2, 4.5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.4)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Kaca depan kabin
    ctx.fillStyle = '#0f172a';
    jalurPersegiBulat(ctx, 25, -sl + 3.2, 6.2, l - 6.4, 2);
    ctx.fill();

    // Lampu utama depan
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(sp - 2.4, -sl + 2.8, 2.2, 4.5);
    ctx.fillRect(sp - 2.4, sl - 7.3, 2.2, 4.5);

    // Lampu rem belakang
    ctx.fillStyle = this.sedangMengerem ? '#ff3b30' : '#dc2626';
    ctx.fillRect(-sp + 0.5, -sl + 2.5, 2.2, 5);
    ctx.fillRect(-sp + 0.5, sl - 7.5, 2.2, 5);

  }
}

/**
 * Subclass Ambulans — Kendaraan darurat dengan prioritas menerobos lampu merah/kuning
 * secara waspada serta dilengkapi lampu strobo sirene merah-biru berkedip.
 */
export class Ambulans extends Kendaraan {
  constructor(konfig = {}) {
    super({ ...konfig, jenis: 'AMBULANS', warna: '#f8fafc' });
  }

  get isDarurat() {
    return true;
  }

  /**
   * Ambulans tunduk pada lampu lalu lintatama kendaraan lain: berhenti di garis henti
   * saat MERAH (atau KUNING terlalu jauh untuk dilema), melintasi hanya pada HIJAU.
   *
   * @override
   */
  // eslint-disable-next-line no-unused-vars
  _bolehMenerobosLampu(statusLampu, jarakBumper, jarakHentiAman) {
    return super._bolehMenerobosLampu(statusLampu, jarakBumper, jarakHentiAman);
  }

  /**
   * Menerapkan kewaspadaan saat menerobos lampu MERAH/KUNING dengan sedikit memoderasi
   * kecepatan di dekat garis henti tanpa berhenti total.
   *
   * @override
   */
  _sesuaikanKinematika(targetKecepatan, konteks, jarakBumper) {
    const statusLampu = konteks?.statusLampu || konteks?.lampu || konteks?.warnaLampu || 'HIJAU';

    if (
      statusLampu !== 'HIJAU' &&
      jarakBumper > -this.panjang &&
      jarakBumper < 130
    ) {
      const kecepatanWaspada = Math.min(this.kecepatanMaks, this.kecepatanBelokMaks * 1.25);
      return {
        targetKecepatan: Math.min(targetKecepatan, kecepatanWaspada),
        faktorAkselerasi: 1.1,
      };
    }

    return { targetKecepatan, faktorAkselerasi: 1.1 };
  }

  /**
   * Menggambar ambulans tampak atas lengkap dengan garis merah darurat,
   * simbol palang medis, dan lampu strobo sirene merah-biru berkedip.
   *
   * @override
   */
  gambarBentuk(ctx) {
    const p = this.panjang; // 48
    const l = this.lebar;   // 26
    const sp = p / 2;       // 24
    const sl = l / 2;       // 13

    // Bayangan ambulans
    ctx.fillStyle = 'rgba(15, 23, 42, 0.30)';
    jalurPersegiBulat(ctx, -sp + 1, -sl + 2.4, p, l, 5.5);
    ctx.fill();

    // Bodi utama putih medis
    ctx.fillStyle = '#f8fafc';
    jalurPersegiBulat(ctx, -sp, -sl, p, l, 5.5);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Garis strip merah darurat sepanjang sisi kiri & kanan
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-sp + 3, -sl + 1.2, p - 13, 2.2);
    ctx.fillRect(-sp + 3, sl - 3.4, p - 13, 2.2);

    // Kaca depan kabin
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(9, -sl + 3);
    ctx.lineTo(16.5, -sl + 4);
    ctx.lineTo(16.5, sl - 4);
    ctx.lineTo(9, sl - 3);
    ctx.closePath();
    ctx.fill();

    // Simbol palang merah (+) di atap ambulans
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-10.5, -2.1, 11, 4.2);
    ctx.fillRect(-7.1, -5.5, 4.2, 11);

    // Dudukan batang lampu sirene (lightbar) di depan atap
    ctx.fillStyle = '#1e293b';
    jalurPersegiBulat(ctx, 4.2, -9.2, 3.6, 18.4, 1.5);
    ctx.fill();

    // Strobo sirene merah-biru berkedip bergantian
    const faseStrobo = Math.floor(this.waktuAnimasi * 10) % 2 === 0;
    const merahAktif = faseStrobo;
    const biruAktif = !faseStrobo;

    // Sisi kiri lightbar (-y): Merah
    ctx.fillStyle = merahAktif ? '#ff2a2a' : '#7f1d1d';
    ctx.fillRect(4.7, -8.5, 2.6, 7.6);

    // Sisi kanan lightbar (+y): Biru
    ctx.fillStyle = biruAktif ? '#38bdf8' : '#1e3a8a';
    ctx.fillRect(4.7, 0.9, 2.6, 7.6);

    // Lampu utama depan
    ctx.fillStyle = '#fef9c3';
    ctx.fillRect(sp - 2.6, -sl + 2.8, 2.4, 4.6);
    ctx.fillRect(sp - 2.6, sl - 7.4, 2.4, 4.6);

    // Lampu belakang
    ctx.fillStyle = this.sedangMengerem ? '#ff3b30' : '#dc2626';
    ctx.fillRect(-sp + 0.5, -sl + 2.8, 2.2, 4.6);
    ctx.fillRect(-sp + 0.5, sl - 7.4, 2.2, 4.6);
  }
}

/**
 * Helper factory untuk membuat instansi subclass Kendaraan yang tepat berdasarkan jenis.
 *
 * @param {Object} konfig
 * @returns {Motor|Mobil|Truk|Ambulans}
 */
export function buatKendaraan(konfig = {}) {
  const jenis = String(konfig.jenis || 'MOBIL').toUpperCase();
  switch (jenis) {
    case 'MOTOR':
      return new Motor(konfig);
    case 'TRUK':
      return new Truk(konfig);
    case 'AMBULANS':
      return new Ambulans(konfig);
    case 'MOBIL':
    default:
      return new Mobil(konfig);
  }
}

export default Kendaraan;