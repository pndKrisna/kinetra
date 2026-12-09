/**
 * Kelas induk (base class) untuk seluruh entitas kendaraan pada simulasi TrafficSense.
 *
 * Standar sistem koordinat lokal:
 * - Titik pusat (0, 0) berada tepat di tengah geometris kendaraan.
 * - Bagian depan kendaraan menghadap ke sumbu +X (kanan).
 * - Rentang memanjang (belakang ke depan): [-panjang / 2, +panjang / 2] pada sumbu X.
 * - Rentang melebar (kiri ke kanan):       [-lebar / 2,   +lebar / 2]   pada sumbu Y.
 *
 * Konvensi sudut arah hadap (radian):
 * - Timur   :  0
 * - Selatan :  Math.PI / 2
 * - Barat   :  Math.PI
 * - Utara   : -Math.PI / 2
 */
export class Kendaraan {
  static ARAH = Object.freeze({
    TIMUR: 0,
    SELATAN: Math.PI / 2,
    BARAT: Math.PI,
    UTARA: -Math.PI / 2,
  });

  /**
   * @param {Object} [opsi={}]
   * @param {number} [opsi.x=0] - Posisi pusat X pada kanvas (px).
   * @param {number} [opsi.y=0] - Posisi pusat Y pada kanvas (px).
   * @param {number} [opsi.arah=0] - Sudut arah hadap kendaraan dalam radian.
   * @param {number} [opsi.lebar=24] - Lebar kendaraan dalam px (sumbu Y lokal).
   * @param {number} [opsi.panjang=44] - Panjang kendaraan dalam px (sumbu X lokal).
   * @param {string} [opsi.warna='#D98A6C'] - Warna utama bodi kendaraan (palet pastel/earth-tone).
   * @param {string} [opsi.jenis='KENDARAAN'] - Identifier jenis kendaraan (MOTOR, MOBIL, TRUK, AMBULANS).
   */
  constructor({
    x = 0,
    y = 0,
    arah = Kendaraan.ARAH.TIMUR,
    lebar = 24,
    panjang = 44,
    warna = '#D98A6C',
    jenis = 'KENDARAAN',
  } = {}) {
    this.x = x;
    this.y = y;
    this.arah = arah;
    this.lebar = lebar;
    this.panjang = panjang;
    this.warna = warna;
    this.jenis = jenis;
  }

  /**
   * Membangun path persegi panjang dengan sudut membulat (flat vector) pada konteks Canvas 2D.
   * Mendukung radius tunggal (number) maupun radius tiap sudut ([tl, tr, br, bl]).
   *
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} x - Koordinat X kiri atas.
   * @param {number} y - Koordinat Y kiri atas.
   * @param {number} width - Lebar kotak (sumbu X lokal).
   * @param {number} height - Tinggi kotak (sumbu Y lokal).
   * @param {number|number[]} [radius=4] - Radius sudut membulat.
   */
  buatPathPersegiMembulat(ctx, x, y, width, height, radius = 4) {
    const maksRadius = Math.min(width, height) / 2;
    const normalisasi = (r) => Math.max(0, Math.min(r, maksRadius));

    let tl;
    let tr;
    let br;
    let bl;

    if (Array.isArray(radius)) {
      tl = normalisasi(radius[0] ?? 0);
      tr = normalisasi(radius[1] ?? tl);
      br = normalisasi(radius[2] ?? tl);
      bl = normalisasi(radius[3] ?? tr);
    } else {
      tl = tr = br = bl = normalisasi(radius);
    }

    ctx.beginPath();
    ctx.moveTo(x + tl, y);
    ctx.lineTo(x + width - tr, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + tr);
    ctx.lineTo(x + width, y + height - br);
    ctx.quadraticCurveTo(x + width, y + height, x + width - br, y + height);
    ctx.lineTo(x + bl, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - bl);
    ctx.lineTo(x, y + tl);
    ctx.quadraticCurveTo(x, y, x + tl, y);
    ctx.closePath();
  }

  /**
   * Menggambar drop shadow datar lembut bergaya Mini Motorways.
   * Offset bayangan diproyeksikan dari ruang dunia (kanan-bawah) ke ruang lokal kendaraan
   * agar arah cahaya tetap konsisten untuk semua arah hadap (Utara, Selatan, Timur, Barat).
   *
   * @param {CanvasRenderingContext2D} ctx
   * @param {Object} [opsi={}]
   * @param {number} [opsi.x=0] - Pergeseran pusat lokal X (berguna untuk bodi multi-bagian).
   * @param {number} [opsi.y=0] - Pergeseran pusat lokal Y.
   * @param {number} [opsi.panjang=this.panjang] - Panjang bayangan pada sumbu X lokal.
   * @param {number} [opsi.lebar=this.lebar] - Lebar bayangan pada sumbu Y lokal.
   * @param {number|number[]} [opsi.radius] - Radius sudut membulat bayangan.
   * @param {number} [opsi.offsetX=3] - Offset bayangan horizontal dalam koordinat dunia (px).
   * @param {number} [opsi.offsetY=4] - Offset bayangan vertikal dalam koordinat dunia (px).
   * @param {string} [opsi.warna='rgba(44, 48, 54, 0.16)'] - Warna bayangan datar transparan.
   */
  gambarBayangan(
    ctx,
    {
      x = 0,
      y = 0,
      panjang = this.panjang,
      lebar = this.lebar,
      radius = Math.min(lebar, panjang) * 0.25,
      offsetX = 3,
      offsetY = 4,
      warna = 'rgba(44, 48, 54, 0.16)',
    } = {}
  ) {
    const cos = Math.cos(this.arah);
    const sin = Math.sin(this.arah);

    // Rotasi balik (-this.arah) agar offset bayangan dunia selalu jatuh ke kanan-bawah
    const lokalDx = offsetX * cos + offsetY * sin;
    const lokalDy = -offsetX * sin + offsetY * cos;

    ctx.save();
    ctx.fillStyle = warna;
    this.buatPathPersegiMembulat(
      ctx,
      x - panjang / 2 + lokalDx,
      y - lebar / 2 + lokalDy,
      panjang,
      lebar,
      radius
    );
    ctx.fill();
    ctx.restore();
  }

  /**
   * Menggambar kendaraan pada Canvas 2D dengan transformasi lokal standar:
   * pusat di (0, 0) dan bagian depan menghadap ke +X.
   *
   * Subclass disarankan meng-override `gambarBentuk(ctx)` agar transformasi
   * `save -> translate -> rotate -> restore` selalu terjaga secara konsisten,
   * atau meng-override `gambar(ctx)` bila membutuhkan perilaku khusus.
   *
   * @param {CanvasRenderingContext2D} ctx
   */
  gambar(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.arah);

    this.gambarBentuk(ctx);

    ctx.restore();
  }

  /**
   * Kerangka method penggambaran visual kendaraan pada koordinat lokal.
   * Wajib di-override oleh setiap subclass (Motor, Mobil, Truk, Ambulans).
   *
   * @param {CanvasRenderingContext2D} ctx
   */
  gambarBentuk(ctx) {
    const radius = Math.min(this.lebar, this.panjang) * 0.25;

    this.gambarBayangan(ctx, { radius });

    ctx.fillStyle = this.warna;
    this.buatPathPersegiMembulat(
      ctx,
      -this.panjang / 2,
      -this.lebar / 2,
      this.panjang,
      this.lebar,
      radius
    );
    ctx.fill();
  }
}

export default Kendaraan;