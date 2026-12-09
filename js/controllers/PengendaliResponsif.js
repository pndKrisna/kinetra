import { PengendaliLampu } from './PengendaliLampu.js';
import { URUTAN_ROTASI, TIMER_LAMPU } from '../config/Konstanta.js';

/**
 * Pengendali lampu adaptif berbasis bobot SMP zona sensor dengan preemption ambulans FIFO,
 * early cut-off, dan starvation guard.
 */
export class PengendaliResponsif extends PengendaliLampu {
  #faseAktif = 'HIJAU';
  #indeksJalurAktif = 0;
  #sisaWaktuFase = TIMER_LAMPU.RESPONSIF_HIJAU_DASAR;
  #waktuTungguJalur = new Map();
  #isHold = false;
  #durasiHijauTerakhir = TIMER_LAMPU.RESPONSIF_HIJAU_DASAR;
  #antreanDarurat = [];

  constructor() {
    super('RESPONSIF');
  }

  hitungDurasiHijau(jalur) {
    const smp = jalur.hitungTotalSmpSensor();
    const durasi =
      TIMER_LAMPU.RESPONSIF_HIJAU_DASAR +
      TIMER_LAMPU.RESPONSIF_PER_SMP * smp;
    return Math.min(
      TIMER_LAMPU.RESPONSIF_HIJAU_MAKS,
      Math.max(TIMER_LAMPU.RESPONSIF_HIJAU_MIN, durasi),
    );
  }

  #mulaiHijau(daftarJalur, namaJalur) {
    const jalur = daftarJalur.get(namaJalur);
    const durasi = this.hitungDurasiHijau(jalur);
    this.#faseAktif = 'HIJAU';
    this.#sisaWaktuFase = durasi;
    this.#durasiHijauTerakhir = durasi;
    this.#isHold = false;
    this.#waktuTungguJalur.set(namaJalur, 0);
    this.terapkanStatusSemuaJalur(daftarJalur, namaJalur, 'HIJAU', durasi, false, durasi);
  }

  #perbaruiAntreanDarurat(daftarJalur) {
    for (const nama of URUTAN_ROTASI) {
      const jalur = daftarJalur.get(nama);
      if (jalur.adaAmbulansAktif() && !this.#antreanDarurat.includes(nama)) {
        this.#antreanDarurat.push(nama);
      }
    }
    for (let i = this.#antreanDarurat.length - 1; i >= 0; i -= 1) {
      if (!daftarJalur.get(this.#antreanDarurat[i]).adaAmbulansAktif()) {
        this.#antreanDarurat.splice(i, 1);
      }
    }
  }

  perbarui(dt, daftarJalur, waktuSimulasi) {
    this.#perbaruiAntreanDarurat(daftarJalur);

    const jalurAktif = URUTAN_ROTASI[this.#indeksJalurAktif];
    const jalurObj = daftarJalur.get(jalurAktif);
    const targetDarurat = this.#antreanDarurat[0];

    // Starvation guard: akumulasi waktu tunggu lengan yang berantrean namun tidak hijau.
    for (const nama of URUTAN_ROTASI) {
      const jalur = daftarJalur.get(nama);
      const berantrean = jalur.hitungAntreanAktif() > 0 || jalur.adaAmbulansAktif();
      if (berantrean && nama !== jalurAktif) {
        this.#waktuTungguJalur.set(nama, (this.#waktuTungguJalur.get(nama) || 0) + dt);
      } else {
        this.#waktuTungguJalur.set(nama, 0);
      }
    }

    // Pilih target lengan berikutnya (darurat FIFO > starvation guard > lengan berikutnya berurutan).
    const indeksLanjut = (this.#indeksJalurAktif + 1) % URUTAN_ROTASI.length;
    let targetNama = URUTAN_ROTASI[indeksLanjut];
    if (targetDarurat) {
      targetNama = targetDarurat;
    } else {
      for (const nama of URUTAN_ROTASI) {
        if ((this.#waktuTungguJalur.get(nama) || 0) >= TIMER_LAMPU.RESPONSIF_STARVATION_MAKS) {
          targetNama = nama;
          break;
        }
      }
    }

    if (this.#faseAktif === 'HIJAU') {
      // Preemption: lengan darurat berbeda sedang MERAH -> potong hijau aktif.
      if (targetDarurat && targetNama !== jalurAktif) {
        this.#faseAktif = 'KUNING';
        this.#sisaWaktuFase = TIMER_LAMPU.DARURAT_KUNING;
        this.#isHold = false;
        this.terapkanStatusSemuaJalur(
          daftarJalur,
          jalurAktif,
          'KUNING',
          this.#sisaWaktuFase,
          false,
        );
        return;
      }

      this.#sisaWaktuFase -= dt;

      // Hijau habis namun ambulans masih aktif di lengan -> Hold (hijau terbuka).
      if (this.#sisaWaktuFase <= 0 && jalurObj.adaAmbulansAktif()) {
        this.#faseAktif = 'HOLD';
        this.#sisaWaktuFase = 0;
        this.#isHold = true;
        this.terapkanStatusSemuaJalur(
          daftarJalur,
          jalurAktif,
          'HIJAU',
          0,
          true,
          this.#durasiHijauTerakhir,
        );
        return;
      }

      if (this.#sisaWaktuFase <= 0) {
        const telahBerjalan = this.#durasiHijauTerakhir - this.#sisaWaktuFase;
        const kosong =
          jalurObj.hitungAntreanAktif() === 0 && !jalurObj.adaAmbulansAktif();
        const lainAntrean = URUTAN_ROTASI.some(
          (nama) =>
            nama !== jalurAktif && daftarJalur.get(nama).hitungAntreanAktif() > 0,
        );
        if (
          telahBerjalan >= TIMER_LAMPU.RESPONSIF_EARLY_CUTOFF_MIN &&
          kosong &&
          lainAntrean
        ) {
          this.#faseAktif = 'KUNING';
          this.#sisaWaktuFase = TIMER_LAMPU.RESPONSIF_KUNING;
          this.#isHold = false;
          this.terapkanStatusSemuaJalur(
            daftarJalur,
            jalurAktif,
            'KUNING',
            this.#sisaWaktuFase,
            false,
          );
          return;
        }
        this.#faseAktif = 'KUNING';
        this.#sisaWaktuFase = TIMER_LAMPU.RESPONSIF_KUNING;
        this.#isHold = false;
        this.terapkanStatusSemuaJalur(
          daftarJalur,
          jalurAktif,
          'KUNING',
          this.#sisaWaktuFase,
          false,
        );
        return;
      }

      this.terapkanStatusSemuaJalur(
        daftarJalur,
        jalurAktif,
        'HIJAU',
        this.#sisaWaktuFase,
        this.#isHold,
      );
      return;
    }

    if (this.#faseAktif === 'HOLD') {
      if (!jalurObj.adaAmbulansAktif()) {
        this.#faseAktif = 'KUNING';
        this.#sisaWaktuFase = TIMER_LAMPU.DARURAT_KUNING;
        this.#isHold = false;
      }
      this.terapkanStatusSemuaJalur(
        daftarJalur,
        jalurAktif,
        'HIJAU',
        0,
        this.#isHold,
        this.#durasiHijauTerakhir,
      );
      return;
    }

    if (this.#faseAktif === 'KUNING') {
      this.#sisaWaktuFase -= dt;
      if (this.#sisaWaktuFase <= 0) {
        this.#faseAktif = 'ALL_RED';
        this.#sisaWaktuFase = TIMER_LAMPU.RESPONSIF_ALL_RED;
      }
      this.terapkanStatusSemuaJalur(
        daftarJalur,
        jalurAktif,
        'KUNING',
        this.#sisaWaktuFase,
        false,
      );
      return;
    }

    // ALL_RED
    this.#sisaWaktuFase -= dt;
    if (this.#sisaWaktuFase <= 0) {
      this.#indeksJalurAktif = URUTAN_ROTASI.indexOf(targetNama);
      this.#mulaiHijau(daftarJalur, targetNama);
      return;
    }
    this.terapkanStatusSemuaJalur(daftarJalur, jalurAktif, 'MERAH', 0, false);
  }

  getInfoStatus() {
    return {
      mode: this.namaMode,
      jalurAktif: URUTAN_ROTASI[this.#indeksJalurAktif],
      fase: this.#faseAktif,
      sisaWaktu: this.#sisaWaktuFase,
      isHold: this.#isHold,
      daruratAktif: this.#antreanDarurat.length > 0,
      jalurDarurat: this.#antreanDarurat[0] ?? null,
    };
  }

  reset(daftarJalur) {
    this.#faseAktif = 'HIJAU';
    this.#indeksJalurAktif = 0;
    this.#sisaWaktuFase = TIMER_LAMPU.RESPONSIF_HIJAU_DASAR;
    this.#durasiHijauTerakhir = TIMER_LAMPU.RESPONSIF_HIJAU_DASAR;
    this.#isHold = false;
    this.#waktuTungguJalur = new Map();
    this.#antreanDarurat = [];
    this.#mulaiHijau(daftarJalur, URUTAN_ROTASI[0]);
  }
}

export default PengendaliResponsif;
