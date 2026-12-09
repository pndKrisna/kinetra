import { Kendaraan } from './Kendaraan.js';
import { SPEK_KENDARAAN } from '../config/Konstanta.js';

/**
 * Representasi visual entitas mobil penumpang (top-down flat vector).
 * Dimensi standar PRD: lebar 24 px, panjang 44 px.
 */
export class Mobil extends Kendaraan {
  static PALET_WARNA = Object.freeze([
    '#eb635b', // merah koral
    '#f5be58', // kuning mustard
    '#5aa9a2', // biru teal
    '#7aa5c2', // biru lembut
    '#f28d52', // oranye lembut
  ]);

  /**
   * @param {Object} [opsi={}]
   * @param {number|string} [opsi.id=null]
   * @param {'UTARA'|'TIMUR'|'SELATAN'|'BARAT'} [opsi.jalur='BARAT']
   * @param {'KIRI'|'KANAN'} [opsi.subLajur='KIRI']
   * @param {number} [opsi.x=0]
   * @param {number} [opsi.y=0]
   * @param {number} [opsi.arah=Kendaraan.ARAH.TIMUR]
   * @param {number} [opsi.kecepatan=0]
   * @param {number} [opsi.lebar=24]
   * @param {number} [opsi.panjang=44]
   * @param {string} [opsi.warna] - Warna pastel bodi mobil.
   */
  constructor({
    id = null,
    jalur = 'BARAT',
    subLajur = 'KIRI',
    x = 0,
    y = 0,
    arah = Kendaraan.ARAH.TIMUR,
    kecepatan = 0,
    lebar = 24,
    panjang = 44,
    warna = Mobil.PALET_WARNA[Math.floor(Math.random() * Mobil.PALET_WARNA.length)],
  } = {}) {
    const spes = SPEK_KENDARAAN.MOBIL;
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
      jenis: 'MOBIL',
      kecepatan,
      kecepatanMaks: spes.kecepatanMaks,
      akselerasi: spes.akselerasi,
      deselerasi: spes.deselerasi,
      bobotSmp: spes.bobotSmp,
    });
  }

  /**
   * Menggambar mobil berpusat di (0, 0) menghadap +X.
   * @param {CanvasRenderingContext2D} ctx
   */
  gambarBentuk(ctx) {
    const setengahPanjang = this.panjang / 2;
    const setengahLebar = this.lebar / 2;
    const radiusBodi = 6.5;

    // 1. Bayangan datar lembut bergaya Mini Motorways
    this.gambarBayangan(ctx, {
      radius: radiusBodi,
      offsetX: 3,
      offsetY: 4,
    });

    // 2. Bodi utama persegi panjang bersudut membulat
    ctx.fillStyle = this.warna;
    this.buatPathPersegiMembulat(
      ctx,
      -setengahPanjang,
      -setengahLebar,
      this.panjang,
      this.lebar,
      radiusBodi
    );
    ctx.fill();

    // 3. Kaca depan gelap yang tegas di sisi kanan (+X)
    const lebarKacaDepan = this.lebar - 5;
    const xKacaDepan = setengahPanjang - 14.5;
    ctx.fillStyle = '#2f3942';
    this.buatPathPersegiMembulat(
      ctx,
      xKacaDepan,
      -lebarKacaDepan / 2,
      7.5,
      lebarKacaDepan,
      [1.8, 3.2, 3.2, 1.8]
    );
    ctx.fill();

    // 4. Kaca belakang lebih tipis di sisi kiri (-X)
    const lebarKacaBelakang = this.lebar - 6;
    const xKacaBelakang = -setengahPanjang + 5.5;
    ctx.fillStyle = '#38434e';
    this.buatPathPersegiMembulat(
      ctx,
      xKacaBelakang,
      -lebarKacaBelakang / 2,
      4.5,
      lebarKacaBelakang,
      [2.4, 1.4, 1.4, 2.4]
    );
    ctx.fill();

    // 5. Panel atap halus di antara kaca depan dan kaca belakang
    const xAtap = xKacaBelakang + 5.2;
    const panjangAtap = xKacaDepan - xAtap - 0.8;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    this.buatPathPersegiMembulat(
      ctx,
      xAtap,
      -(this.lebar - 7.5) / 2,
      panjangAtap,
      this.lebar - 7.5,
      2.5
    );
    ctx.fill();

    // 6. Aksen lampu depan (+X) dan lampu rem (-X)
    ctx.fillStyle = '#fff5cc';
    this.buatPathPersegiMembulat(ctx, setengahPanjang - 2.2, -setengahLebar + 3, 2, 4.2, 1);
    ctx.fill();
    this.buatPathPersegiMembulat(ctx, setengahPanjang - 2.2, setengahLebar - 7.2, 2, 4.2, 1);
    ctx.fill();

    ctx.fillStyle = '#c94747';
    this.buatPathPersegiMembulat(ctx, -setengahPanjang + 0.4, -setengahLebar + 3.2, 1.8, 4, 0.9);
    ctx.fill();
    this.buatPathPersegiMembulat(ctx, -setengahPanjang + 0.4, setengahLebar - 7.2, 1.8, 4, 0.9);
    ctx.fill();
  }
}

export default Mobil;
