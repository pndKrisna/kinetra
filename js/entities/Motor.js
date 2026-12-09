import { Kendaraan } from './Kendaraan.js';
import { SPEK_KENDARAAN } from '../config/Konstanta.js';

/**
 * Representasi visual entitas sepeda motor (top-down flat vector).
 * Dimensi standar PRD: lebar 14 px, panjang 26 px.
 */
export class Motor extends Kendaraan {
  static PALET_BODI = Object.freeze([
    '#5aa9a2',
    '#e8806a',
    '#f2be5c',
    '#7aa5c2',
    '#9c89b8',
  ]);

  static PALET_HELM = Object.freeze([
    '#f4f1ea',
    '#f5be58',
    '#eb635b',
    '#7aa5c2',
    '#586573',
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
   * @param {number} [opsi.lebar=14]
   * @param {number} [opsi.panjang=26]
   * @param {string} [opsi.warna] - Warna bodi motor.
   * @param {string} [opsi.warnaHelm] - Warna helm pengendara.
   * @param {string} [opsi.warnaJaket='#4a5562'] - Warna bahu/jaket pengendara.
   */
  constructor({
    id = null,
    jalur = 'BARAT',
    subLajur = 'KIRI',
    x = 0,
    y = 0,
    arah = Kendaraan.ARAH.TIMUR,
    kecepatan = 0,
    lebar = 14,
    panjang = 26,
    warna = Motor.PALET_BODI[Math.floor(Math.random() * Motor.PALET_BODI.length)],
    warnaHelm = Motor.PALET_HELM[Math.floor(Math.random() * Motor.PALET_HELM.length)],
    warnaJaket = '#4a5562',
  } = {}) {
    const spes = SPEK_KENDARAAN.MOTOR;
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
      jenis: 'MOTOR',
      kecepatan,
      kecepatanMaks: spes.kecepatanMaks,
      akselerasi: spes.akselerasi,
      deselerasi: spes.deselerasi,
      bobotSmp: spes.bobotSmp,
    });

    this.warnaHelm = warnaHelm;
    this.warnaJaket = warnaJaket;
  }

  /**
   * Menggambar sepeda motor berpusat di (0, 0) menghadap +X.
   * @param {CanvasRenderingContext2D} ctx
   */
  gambarBentuk(ctx) {
    const setengahPanjang = this.panjang / 2;
    const lebarBodi = this.lebar * 0.56;
    const panjangBodi = this.panjang * 0.84;

    // 1. Bayangan datar lembut
    this.gambarBayangan(ctx, {
      panjang: this.panjang * 0.92,
      lebar: this.lebar * 0.82,
      radius: 4.5,
      offsetX: 2.5,
      offsetY: 3,
    });

    // 2. Roda depan (+X) dan roda belakang (-X)
    ctx.fillStyle = '#383e46';
    this.buatPathPersegiMembulat(ctx, setengahPanjang - 5.5, -2.2, 5.5, 4.4, 2);
    ctx.fill();
    this.buatPathPersegiMembulat(ctx, -setengahPanjang, -2.4, 6, 4.8, 2);
    ctx.fill();

    // 3. Setang kemudi di sisi depan (+X)
    ctx.strokeStyle = '#3d454e';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(setengahPanjang - 6.5, -this.lebar * 0.46);
    ctx.lineTo(setengahPanjang - 5.5, 0);
    ctx.lineTo(setengahPanjang - 6.5, this.lebar * 0.46);
    ctx.stroke();

    // 4. Bodi utama motor memanjang
    ctx.fillStyle = this.warna;
    this.buatPathPersegiMembulat(
      ctx,
      -panjangBodi / 2,
      -lebarBodi / 2,
      panjangBodi,
      lebarBodi,
      lebarBodi / 2
    );
    ctx.fill();

    // 5. Lampu depan (+X) dan lampu belakang (-X)
    ctx.fillStyle = '#fff5cc';
    ctx.beginPath();
    ctx.ellipse(setengahPanjang - 2.6, 0, 1.8, 2.1, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#d9534f';
    this.buatPathPersegiMembulat(ctx, -panjangBodi / 2, -1.8, 1.8, 3.6, 0.9);
    ctx.fill();

    // 6. Siluet bahu/jaket pengendara
    ctx.fillStyle = this.warnaJaket;
    this.buatPathPersegiMembulat(
      ctx,
      -4.5,
      -this.lebar * 0.42,
      7.5,
      this.lebar * 0.84,
      3.8
    );
    ctx.fill();

    // 7. Helm pengendara (lingkaran di tengah atas + aksen visor ke +X)
    const pusatHelmX = -0.5;
    const radiusHelm = 4.1;

    ctx.fillStyle = this.warnaHelm;
    ctx.beginPath();
    ctx.arc(pusatHelmX, 0, radiusHelm, 0, Math.PI * 2);
    ctx.fill();

    // Visor gelap tipis menghadap depan (+X)
    ctx.strokeStyle = '#2c353f';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(pusatHelmX, 0, radiusHelm - 0.6, -0.75, 0.75);
    ctx.stroke();
  }
}

export default Motor;
