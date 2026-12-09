import { Kendaraan } from './Kendaraan.js';
import { SPEK_KENDARAAN } from '../config/Konstanta.js';

/**
 * Representasi visual entitas truk kargo (top-down flat vector).
 * Dimensi standar PRD: lebar 28 px, panjang 68 px.
 */
export class Truk extends Kendaraan {
  static PALET_KARGO = Object.freeze([
    '#d8cbb8', // krem pasir
    '#7eb09b', // hijau sage
    '#f5be58', // kuning mustard
    '#e07a6c', // merah koral lembut
  ]);

  static WARNA_KABIN_DEFAULT = Object.freeze({
    '#d8cbb8': '#6d7b87',
    '#7eb09b': '#f4f1ea',
    '#f5be58': '#f4f1ea',
    '#e07a6c': '#f4f1ea',
  });

  /**
   * @param {Object} [opsi={}]
   * @param {number|string} [opsi.id=null]
   * @param {'UTARA'|'TIMUR'|'SELATAN'|'BARAT'} [opsi.jalur='BARAT']
   * @param {'KIRI'|'KANAN'} [opsi.subLajur='KIRI']
   * @param {number} [opsi.x=0]
   * @param {number} [opsi.y=0]
   * @param {number} [opsi.arah=Kendaraan.ARAH.TIMUR]
   * @param {number} [opsi.kecepatan=0]
   * @param {number} [opsi.lebar=28]
   * @param {number} [opsi.panjang=68]
   * @param {string} [opsi.warna] - Warna bak kargo truk.
   * @param {string} [opsi.warnaKabin] - Warna kepala kabin truk.
   */
  constructor({
    id = null,
    jalur = 'BARAT',
    subLajur = 'KIRI',
    x = 0,
    y = 0,
    arah = Kendaraan.ARAH.TIMUR,
    kecepatan = 0,
    lebar = 28,
    panjang = 68,
    warna = Truk.PALET_KARGO[Math.floor(Math.random() * Truk.PALET_KARGO.length)],
    warnaKabin,
  } = {}) {
    const spes = SPEK_KENDARAAN.TRUK;
    super({
      id,
      jalur,
      subLajur,
      x,
      y,
      arah,
      lebar,
      panjang,
      warna,
      jenis: 'TRUK',
      kecepatan,
      kecepatanMaks: spes.kecepatanMaks,
      akselerasi: spes.akselerasi,
      deselerasi: spes.deselerasi,
      bobotSmp: spes.bobotSmp,
    });

    this.warnaKabin = warnaKabin ?? Truk.WARNA_KABIN_DEFAULT[warna] ?? '#f4f1ea';
  }

  /**
   * Menggambar truk dua bagian (bak kargo di -X, kabin di +X) berpusat di (0, 0).
   * @param {CanvasRenderingContext2D} ctx
   */
  gambarBentuk(ctx) {
    const setengahPanjang = this.panjang / 2;
    const panjangKargo = 45;
    const celahSasis = 3;
    const panjangKabin = this.panjang - panjangKargo - celahSasis; // 20 px
    const lebarKabin = this.lebar - 4; // 24 px

    const xKargo = -setengahPanjang;
    const pusatKargoX = xKargo + panjangKargo / 2;

    const xKabin = xKargo + panjangKargo + celahSasis;
    const pusatKabinX = xKabin + panjangKabin / 2;

    // 1. Bayangan terpisah namun sejajar untuk bak kargo dan kabin
    this.gambarBayangan(ctx, {
      x: pusatKargoX,
      y: 0,
      panjang: panjangKargo,
      lebar: this.lebar,
      radius: 4,
      offsetX: 3.5,
      offsetY: 4.5,
    });
    this.gambarBayangan(ctx, {
      x: pusatKabinX,
      y: 0,
      panjang: panjangKabin,
      lebar: lebarKabin,
      radius: [3, 6, 6, 3],
      offsetX: 3.5,
      offsetY: 4.5,
    });

    // 2. Konektor sasis di antara bak kargo dan kabin
    ctx.fillStyle = '#3c444d';
    ctx.fillRect(xKargo + panjangKargo - 1, -6, celahSasis + 2, 12);

    // 3. Bak kargo persegi panjang di sisi belakang (-X)
    ctx.fillStyle = this.warna;
    this.buatPathPersegiMembulat(
      ctx,
      xKargo,
      -this.lebar / 2,
      panjangKargo,
      this.lebar,
      [3.5, 2.5, 2.5, 3.5]
    );
    ctx.fill();

    // Bingkai dalam & garis panel atap tipis bergaya flat vector
    ctx.strokeStyle = 'rgba(44, 52, 60, 0.14)';
    ctx.lineWidth = 1.2;
    this.buatPathPersegiMembulat(
      ctx,
      xKargo + 2.5,
      -this.lebar / 2 + 2.5,
      panjangKargo - 5,
      this.lebar - 5,
      2
    );
    ctx.stroke();

    // Rusuk panel melintang pada atap bak kargo
    ctx.beginPath();
    const jumlahPanel = 4;
    const jarakPanel = (panjangKargo - 10) / jumlahPanel;
    for (let i = 1; i < jumlahPanel; i += 1) {
      const xGaris = xKargo + 5 + i * jarakPanel;
      ctx.moveTo(xGaris, -this.lebar / 2 + 3.5);
      ctx.lineTo(xGaris, this.lebar / 2 - 3.5);
    }
    ctx.stroke();

    // Aksen highlight tipis di tepi atas atap kargo
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(xKargo + 3.5, -this.lebar / 2 + 3.5, panjangKargo - 7, 3.5);

    // 4. Kepala kabin di sisi depan (+X)
    ctx.fillStyle = this.warnaKabin;
    this.buatPathPersegiMembulat(
      ctx,
      xKabin,
      -lebarKabin / 2,
      panjangKabin,
      lebarKabin,
      [2.8, 6, 6, 2.8]
    );
    ctx.fill();

    // Kaca depan gelap di sisi depan kabin (+X)
    const lebarKaca = lebarKabin - 4.5;
    ctx.fillStyle = '#2f3942';
    this.buatPathPersegiMembulat(
      ctx,
      xKabin + panjangKabin - 9.5,
      -lebarKaca / 2,
      6,
      lebarKaca,
      [1.5, 3, 3, 1.5]
    );
    ctx.fill();

    // Aksen lampu depan (+X) dan lampu belakang (-X)
    ctx.fillStyle = '#fff5cc';
    this.buatPathPersegiMembulat(ctx, xKabin + panjangKabin - 2, -lebarKabin / 2 + 2.5, 1.8, 4.2, 0.9);
    ctx.fill();
    this.buatPathPersegiMembulat(ctx, xKabin + panjangKabin - 2, lebarKabin / 2 - 6.7, 1.8, 4.2, 0.9);
    ctx.fill();

    ctx.fillStyle = '#c94747';
    this.buatPathPersegiMembulat(ctx, xKargo + 0.5, -this.lebar / 2 + 3, 1.8, 4.4, 0.8);
    ctx.fill();
    this.buatPathPersegiMembulat(ctx, xKargo + 0.5, this.lebar / 2 - 7.4, 1.8, 4.4, 0.8);
    ctx.fill();
  }
}

export default Truk;
