import { Kendaraan } from './Kendaraan.js';

/**
 * Representasi visual entitas kendaraan darurat ambulans (top-down flat vector).
 * Dimensi standar PRD: lebar 26 px, panjang 48 px.
 */
export class Ambulans extends Kendaraan {
  /**
   * @param {Object} [opsi={}]
   * @param {number} [opsi.x=0]
   * @param {number} [opsi.y=0]
   * @param {number} [opsi.arah=Kendaraan.ARAH.TIMUR]
   * @param {number} [opsi.lebar=26]
   * @param {number} [opsi.panjang=48]
   * @param {string} [opsi.warna='#ffffff'] - Warna utama bodi ambulans.
   * @param {boolean|number} [opsi.faseStrobo=false] - Status fase kedip sirine merah-biru.
   */
  constructor({
    x = 0,
    y = 0,
    arah = Kendaraan.ARAH.TIMUR,
    lebar = 26,
    panjang = 48,
    warna = '#ffffff',
    faseStrobo = false,
  } = {}) {
    super({
      x,
      y,
      arah,
      lebar,
      panjang,
      warna,
      jenis: 'AMBULANS',
    });

    this.faseStrobo = faseStrobo;
  }

  /**
   * Menentukan sisi sirine mana yang sedang menyala terang.
   * Mendukung nilai `faseStrobo` bertipe boolean maupun angka (counter/timer).
   * @returns {boolean} True jika sisi merah aktif, false jika sisi biru aktif.
   */
  _isMerahAktif() {
    if (typeof this.faseStrobo === 'number') {
      return Math.floor(this.faseStrobo) % 2 === 0;
    }
    return Boolean(this.faseStrobo);
  }

  /**
   * Menggambar ambulans berpusat di (0, 0) menghadap +X.
   * @param {CanvasRenderingContext2D} ctx
   */
  gambarBentuk(ctx) {
    const setengahPanjang = this.panjang / 2;
    const setengahLebar = this.lebar / 2;
    const radiusBodi = 6;

    // 1. Bayangan datar lembut
    this.gambarBayangan(ctx, {
      radius: radiusBodi,
      offsetX: 3,
      offsetY: 4,
    });

    // 2. Bodi utama putih bersih dengan garis tepi sangat halus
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

    ctx.strokeStyle = 'rgba(55, 65, 81, 0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 3. Garis aksen merah tipis di sisi kiri dan kanan bodi belakang
    ctx.fillStyle = '#e5484d';
    this.buatPathPersegiMembulat(ctx, -setengahPanjang + 3, -setengahLebar + 0.8, this.panjang - 18, 2.2, 1);
    ctx.fill();
    this.buatPathPersegiMembulat(ctx, -setengahPanjang + 3, setengahLebar - 3, this.panjang - 18, 2.2, 1);
    ctx.fill();

    // 4. Kaca depan gelap tegas di sisi kanan (+X)
    const lebarKacaDepan = this.lebar - 5;
    const xKacaDepan = setengahPanjang - 13.5;
    ctx.fillStyle = '#2f3942';
    this.buatPathPersegiMembulat(
      ctx,
      xKacaDepan,
      -lebarKacaDepan / 2,
      7.5,
      lebarKacaDepan,
      [1.6, 3.2, 3.2, 1.6]
    );
    ctx.fill();

    // 5. Simbol palang merah (+) tegas di tengah atap bagian belakang
    const pusatPalangX = -7;
    const panjangLengan = 11.5;
    const tebalLengan = 3.8;

    ctx.fillStyle = '#e53935';
    this.buatPathPersegiMembulat(
      ctx,
      pusatPalangX - panjangLengan / 2,
      -tebalLengan / 2,
      panjangLengan,
      tebalLengan,
      1
    );
    ctx.fill();
    this.buatPathPersegiMembulat(
      ctx,
      pusatPalangX - tebalLengan / 2,
      -panjangLengan / 2,
      tebalLengan,
      panjangLengan,
      1
    );
    ctx.fill();

    // 6. Bilah lampu sirine merah-biru di bagian depan atap (di belakang kaca depan)
    const xSirine = xKacaDepan - 5.2;
    const lebarBilah = 15;
    const tebalBilah = 3.8;
    const merahAktif = this._isMerahAktif();

    // Dudukan bilah sirine
    ctx.fillStyle = '#374151';
    this.buatPathPersegiMembulat(
      ctx,
      xSirine - 0.8,
      -lebarBilah / 2 - 0.8,
      tebalBilah + 1.6,
      lebarBilah + 1.6,
      1.8
    );
    ctx.fill();

    // Modul kiri (-Y): merah
    const yMerah = -lebarBilah / 2;
    const tinggiModul = lebarBilah / 2 - 0.6;
    ctx.fillStyle = merahAktif ? '#ff3b30' : '#9b3a3a';
    this.buatPathPersegiMembulat(ctx, xSirine, yMerah, tebalBilah, tinggiModul, 1.2);
    ctx.fill();

    // Modul kanan (+Y): biru
    const yBiru = 0.6;
    ctx.fillStyle = merahAktif ? '#3b6496' : '#2596ff';
    this.buatPathPersegiMembulat(ctx, xSirine, yBiru, tebalBilah, tinggiModul, 1.2);
    ctx.fill();

    // Pendaran cahaya strobo datar lembut pada sisi yang sedang menyala
    ctx.save();
    const pusatStroboX = xSirine + tebalBilah / 2;
    const pusatStroboY = merahAktif ? yMerah + tinggiModul / 2 : yBiru + tinggiModul / 2;
    ctx.fillStyle = merahAktif ? 'rgba(255, 59, 48, 0.34)' : 'rgba(37, 150, 255, 0.34)';
    ctx.beginPath();
    ctx.arc(pusatStroboX, pusatStroboY, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 7. Lampu depan (+X) dan lampu belakang (-X)
    ctx.fillStyle = '#fff5cc';
    this.buatPathPersegiMembulat(ctx, setengahPanjang - 2, -setengahLebar + 3, 1.8, 4.2, 0.9);
    ctx.fill();
    this.buatPathPersegiMembulat(ctx, setengahPanjang - 2, setengahLebar - 7.2, 1.8, 4.2, 0.9);
    ctx.fill();

    ctx.fillStyle = '#d94848';
    this.buatPathPersegiMembulat(ctx, -setengahPanjang + 0.5, -setengahLebar + 3.2, 1.8, 4.2, 0.9);
    ctx.fill();
    this.buatPathPersegiMembulat(ctx, -setengahPanjang + 0.5, setengahLebar - 7.4, 1.8, 4.2, 0.9);
    ctx.fill();
  }
}

export default Ambulans;