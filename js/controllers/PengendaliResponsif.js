import { PengendaliLampu } from './PengendaliLampu.js';
import { URUTAN_ROTASI, TIMER_LAMPU } from '../config/Konstanta.js';

export const STRATEGI_RESPONSIF_VALID = Object.freeze({
  SIKLUS: 'SIKLUS',
  BOBOT: 'BOBOT',
});

/**
 * Pengendali lampu adaptif berbasis bobot SMP zona sensor dengan dua sub-mode strategi:
 * - 'BOBOT': memilih lengan dengan akumulasi SMP tertinggi.
 * - 'SIKLUS': giliran berurutan per siklus 1 lengan dengan durasi tetap adaptif.
 * Dilengkapi preemption ambulans FIFO, early cut-off, dan starvation guard.
 */
export class PengendaliResponsif extends PengendaliLampu {
  #faseAktif = 'HIJAU';
  #indeksJalurAktif = 0;
  #indeksSiklus = 0;
  #sisaWaktuFase = TIMER_LAMPU.RESPONSIF_HIJAU_DASAR;
  #waktuTungguJalur = new Map();
  #isHold = false;
  #durasiHijauTerakhir = TIMER_LAMPU.RESPONSIF_HIJAU_DASAR;
  #antreanDarurat = [];
  #waktuMulaiHijau = 0;
  #lenganTerlayaniPutaran = new Set();
  #strategi = STRATEGI_RESPONSIF_VALID.BOBOT;

  constructor(opsi = {}) {
    super('RESPONSIF');
    const strategiAwal = String(opsi?.strategi || STRATEGI_RESPONSIF_VALID.BOBOT)
      .trim()
      .toUpperCase();
    if (STRATEGI_RESPONSIF_VALID[strategiAwal]) {
      this.#strategi = strategiAwal;
    }
  }

  get strategi() {
    return this.#strategi;
  }

  set strategi(nilai) {
    this.aturStrategi(nilai);
  }

  /**
   * Mengganti strategi pengendali responsif ('SIKLUS' atau 'BOBOT') tanpa mereset
   * timer fase yang sedang berjalan. Saat berpindah ke 'SIKLUS', pointer siklus
   * disinkronkan dari lengan yang sedang aktif.
   *
   * @param {'SIKLUS'|'BOBOT'} strategi
   * @returns {boolean}
   */
  aturStrategi(strategi) {
    const valid = String(strategi || '').trim().toUpperCase();
    if (!STRATEGI_RESPONSIF_VALID[valid]) {
      return false;
    }
    if (valid === STRATEGI_RESPONSIF_VALID.SIKLUS && this.#strategi !== STRATEGI_RESPONSIF_VALID.SIKLUS) {
      this.#indeksSiklus = this.#indeksJalurAktif;
    }
    this.#strategi = valid;
    return true;
  }

  hitungDurasiHijau(jalur) {
    const smp = jalur.hitungTotalSmpSensor();
    return Math.min(
      TIMER_LAMPU.RESPONSIF_HIJAU_MAKS,
      Math.max(TIMER_LAMPU.RESPONSIF_HIJAU_MIN, 4.0 + (smp / 2) * 1.5),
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
    this.#lenganTerlayaniPutaran.add(namaJalur);
    if (this.#lenganTerlayaniPutaran.size >= URUTAN_ROTASI.length) {
      this.#lenganTerlayaniPutaran.clear();
    }
    this.terapkanStatusSemuaJalur(daftarJalur, namaJalur, 'HIJAU', durasi, false);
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

    // Pilih target lengan berikutnya: darurat FIFO > starvation >= 45s >
    // strategi aktif ('SIKLUS' berurutan atau 'BOBOT' SMP tertinggi).
    let targetNama = URUTAN_ROTASI[(this.#indeksJalurAktif + 1) % URUTAN_ROTASI.length];
    let targetDariSiklusNormal = false;
    let targetIndeksSiklusBaru = this.#indeksSiklus;

    if (targetDarurat) {
      targetNama = targetDarurat;
    } else {
      let starvationDitemukan = false;
      for (const nama of URUTAN_ROTASI) {
        if ((this.#waktuTungguJalur.get(nama) || 0) >= TIMER_LAMPU.RESPONSIF_STARVATION_MAKS) {
          targetNama = nama;
          starvationDitemukan = true;
          break;
        }
      }
      if (!starvationDitemukan) {
        if (this.#strategi === STRATEGI_RESPONSIF_VALID.SIKLUS) {
          targetDariSiklusNormal = true;
          const totalLengan = URUTAN_ROTASI.length;
          const adaAntreanLain = URUTAN_ROTASI.some(
            (nama, idx) =>
              idx !== this.#indeksSiklus && daftarJalur.get(nama).hitungAntreanAktif() > 0,
          );

          if (adaAntreanLain) {
            for (let langkah = 1; langkah <= totalLengan; langkah += 1) {
              const kandidatIdx = (this.#indeksSiklus + langkah) % totalLengan;
              const kandidatNama = URUTAN_ROTASI[kandidatIdx];
              if (daftarJalur.get(kandidatNama).hitungAntreanAktif() > 0) {
                targetNama = kandidatNama;
                targetIndeksSiklusBaru = kandidatIdx;
                break;
              }
            }
          } else {
            // Keempat lengan kosong (atau hanya lengan siklus saat ini yang tersisa):
            // lanjutkan rotasi berurutan dengan durasi minimum 6 detik agar tidak loop tanpa akhir.
            targetIndeksSiklusBaru = (this.#indeksSiklus + 1) % totalLengan;
            targetNama = URUTAN_ROTASI[targetIndeksSiklusBaru];
          }
        } else {
          // Strategi BOBOT: prioritaskan lengan belum dilayani pada putaran ini.
          let smpTertinggi = -1;
          let pilihanDariPutaran = null;
          for (const nama of URUTAN_ROTASI) {
            if (nama === jalurAktif) continue;
            const jalurCek = daftarJalur.get(nama);
            if (jalurCek.hitungAntreanAktif() > 0 && !this.#lenganTerlayaniPutaran.has(nama)) {
              const smp = jalurCek.hitungTotalSmpSensor();
              if (smp > smpTertinggi) {
                smpTertinggi = smp;
                pilihanDariPutaran = nama;
              }
            }
          }
          if (pilihanDariPutaran !== null) {
            targetNama = pilihanDariPutaran;
          } else {
            // Semua lengan berantrean sudah dilayani; mulai putaran baru.
            this.#lenganTerlayaniPutaran.clear();
            smpTertinggi = -1;
            for (const nama of URUTAN_ROTASI) {
              if (nama === jalurAktif) continue;
              const jalurCek = daftarJalur.get(nama);
              if (jalurCek.hitungAntreanAktif() > 0) {
                const smp = jalurCek.hitungTotalSmpSensor();
                if (smp > smpTertinggi) {
                  smpTertinggi = smp;
                  targetNama = nama;
                }
              }
            }
          }
        }
      }
    }

    if (this.#faseAktif === 'HIJAU') {
      // Preemption: lengan darurat berbeda sedang MERAH -> potong hijau aktif.
      if (targetDarurat && targetNama !== jalurAktif) {
        this.#faseAktif = 'KUNING';
        this.#sisaWaktuFase = TIMER_LAMPU.DARURAT_KUNING;
        this.#isHold = false;
        jalurObj.setDurasiHijauTerakhir(this.#durasiHijauTerakhir - this.#sisaWaktuFase);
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

      const waktuBerjalan = this.#durasiHijauTerakhir - this.#sisaWaktuFase;

      // Hijau habis namun ambulans masih aktif di lengan -> Hold (hijau terbuka).
      if (waktuBerjalan < this.#durasiHijauTerakhir && jalurObj.adaAmbulansAktif() && this.#sisaWaktuFase <= 0) {
        this.#faseAktif = 'HOLD';
        this.#sisaWaktuFase = 0;
        this.#isHold = true;
        jalurObj.setDurasiHijauTerakhir(waktuBerjalan);
        this.terapkanStatusSemuaJalur(
          daftarJalur,
          jalurAktif,
          'HIJAU',
          0,
          true,
        );
        return;
      }

      // Early cut-off: hijau >= 6.0s, tidak ada ambulans, antrean lengan kosong,
      // minimal 1 lengan lain punya antrean.
      const kosong =
        jalurObj.hitungAntreanAktif() === 0 && !jalurObj.adaAmbulansAktif();
      const lainAntrean = URUTAN_ROTASI.some(
        (nama) =>
          nama !== jalurAktif && daftarJalur.get(nama).hitungAntreanAktif() > 0,
      );
      const earlyCutoff =
        waktuBerjalan >= TIMER_LAMPU.RESPONSIF_HIJAU_MIN &&
        kosong &&
        lainAntrean;

      if (earlyCutoff || this.#sisaWaktuFase <= 0) {
        this.#faseAktif = 'KUNING';
        this.#sisaWaktuFase = TIMER_LAMPU.RESPONSIF_KUNING;
        this.#isHold = false;
        jalurObj.setDurasiHijauTerakhir(waktuBerjalan);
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
      if (targetDariSiklusNormal) {
        this.#indeksSiklus = targetIndeksSiklusBaru;
      }
      this.#mulaiHijau(daftarJalur, targetNama);
      return;
    }
    this.terapkanStatusSemuaJalur(daftarJalur, jalurAktif, 'MERAH', 0, false);
  }

  getInfoStatus() {
    return {
      mode: this.namaMode,
      strategi: this.#strategi,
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
    this.#indeksSiklus = 0;
    this.#sisaWaktuFase = TIMER_LAMPU.RESPONSIF_HIJAU_DASAR;
    this.#durasiHijauTerakhir = TIMER_LAMPU.RESPONSIF_HIJAU_DASAR;
    this.#isHold = false;
    this.#waktuTungguJalur = new Map();
    this.#antreanDarurat = [];
    this.#lenganTerlayaniPutaran.clear();
    this.#mulaiHijau(daftarJalur, URUTAN_ROTASI[0]);
  }
}

export default PengendaliResponsif;
