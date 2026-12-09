import { URUTAN_ROTASI } from '../config/Konstanta.js';

/**
 * Kelas abstrak strategi pengendali lampu lalu lintas.
 * Menyembunyikan mesin status fase di balik perbarui, getInfoStatus, dan reset.
 */
export class PengendaliLampu {
  #namaMode;

  constructor(namaMode) {
    if (new.target === PengendaliLampu) {
      throw new TypeError('Kelas abstrak PengendaliLampu tidak dapat diinstansiasi langsung.');
    }
    this.#namaMode = namaMode;
  }

  get namaMode() {
    return this.#namaMode;
  }

  /**
   * Memperbarui status lampu keempat lengan melalui JalurSimulasi#setStatusLampu.
   * Lengan non-aktif selalu MERAH.
   */
  terapkanStatusSemuaJalur(
    daftarJalur,
    jalurHijau,
    statusFase,
    sisaWaktu = 0,
    isHold = false,
    durasiHijau = null,
  ) {
    for (const nama of URUTAN_ROTASI) {
      const jalur = daftarJalur.get(nama);
      if (!jalur) continue;
      const aktif = nama === jalurHijau;
      jalur.setStatusLampu(aktif ? statusFase : 'MERAH', sisaWaktu, isHold, durasiHijau);
    }
  }

  hitungDurasiHijau(jalur) {
    throw new Error('Method hitungDurasiHijau harus di-override oleh subclass.');
  }

  perbarui(dt, daftarJalur, waktuSimulasi) {
    throw new Error('Method perbarui harus di-override oleh subclass.');
  }

  getInfoStatus() {
    throw new Error('Method getInfoStatus harus di-override oleh subclass.');
  }

  reset(daftarJalur) {
    throw new Error('Method reset harus di-override oleh subclass.');
  }
}

export default PengendaliLampu;
