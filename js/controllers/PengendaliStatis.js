import { PengendaliLampu } from './PengendaliLampu.js';
import { URUTAN_ROTASI, TIMER_LAMPU } from '../config/Konstanta.js';

/**
 * Pengendali lampu siklus tetap (fixed-time).
 * URUTAN_ROTASI searah jarum jam: HIJAU 15.0s -> KUNING 2.5s -> ALL_RED 1.0s -> lengan berikutnya.
 * Tidak merespons kepadatan SMP maupun ambulans.
 */
export class PengendaliStatis extends PengendaliLampu {
  #faseAktif = 'HIJAU';
  #indeksJalurAktif = 0;
  #sisaWaktuFase = TIMER_LAMPU.STATIS_HIJAU;

  constructor() {
    super('STATIS');
  }

  perbarui(dt, daftarJalur, waktuSimulasi) {
    const jalurAktif = URUTAN_ROTASI[this.#indeksJalurAktif];

    this.#sisaWaktuFase -= dt;
    if (this.#sisaWaktuFase <= 0) {
      if (this.#faseAktif === 'HIJAU') {
        const jalurAktifObj = daftarJalur.get(jalurAktif);
        if (jalurAktifObj) {
          jalurAktifObj.setDurasiHijauTerakhir(TIMER_LAMPU.STATIS_HIJAU);
        }
        this.#faseAktif = 'KUNING';
        this.#sisaWaktuFase = TIMER_LAMPU.STATIS_KUNING;
      } else if (this.#faseAktif === 'KUNING') {
        this.#faseAktif = 'ALL_RED';
        this.#sisaWaktuFase = TIMER_LAMPU.STATIS_ALL_RED;
      } else {
        this.#indeksJalurAktif = (this.#indeksJalurAktif + 1) % URUTAN_ROTASI.length;
        this.#faseAktif = 'HIJAU';
        this.#sisaWaktuFase = TIMER_LAMPU.STATIS_HIJAU;
      }
    }

    const status = this.#faseAktif === 'ALL_RED' ? 'MERAH' : this.#faseAktif;
    this.terapkanStatusSemuaJalur(daftarJalur, jalurAktif, status, this.#sisaWaktuFase, false);
  }

  hitungDurasiHijau(jalur) {
    return TIMER_LAMPU.STATIS_HIJAU;
  }

  getInfoStatus() {
    return {
      mode: this.namaMode,
      jalurAktif: URUTAN_ROTASI[this.#indeksJalurAktif],
      fase: this.#faseAktif,
      sisaWaktu: this.#sisaWaktuFase,
      isHold: false,
      daruratAktif: false,
      jalurDarurat: null,
    };
  }

  reset(daftarJalur) {
    this.#faseAktif = 'HIJAU';
    this.#indeksJalurAktif = 0;
    this.#sisaWaktuFase = TIMER_LAMPU.STATIS_HIJAU;
    this.terapkanStatusSemuaJalur(
      daftarJalur,
      URUTAN_ROTASI[0],
      'HIJAU',
      TIMER_LAMPU.STATIS_HIJAU,
      false,
    );
  }
}

export default PengendaliStatis;
