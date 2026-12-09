import { KINEMATIKA, KONFIG_JALUR } from '../config/Konstanta.js';
import { Kendaraan } from '../entities/Kendaraan.js';

/**
 * State satu lengan persimpangan: 2 sub-lajur (KIRI/KANAN), sensor, lampu, dan antrean kendaraan.
 */
export class JalurSimulasi {
  #namaJalur;
  #konfig;
  #antreanKiri = [];
  #antreanKanan = [];
  #statusLampu = 'MERAH';
  #sisaWaktuLampu = 0;
  #isHold = false;
  #durasiHijauTerakhir = 0;

  constructor(namaJalur) {
    this.#namaJalur = namaJalur;
    this.#konfig = KONFIG_JALUR[namaJalur];
  }

  get namaJalur() { return this.#namaJalur; }
  get konfig() { return this.#konfig; }
  get statusLampu() { return this.#statusLampu; }
  get sisaWaktuLampu() { return this.#sisaWaktuLampu; }
  get isHold() { return this.#isHold; }
  get durasiHijauTerakhir() { return this.#durasiHijauTerakhir; }

  setStatusLampu(statusBaru, sisaWaktu = 0, isHold = false, durasiHijauBaru = null) {
    this.#statusLampu = statusBaru;
    this.#sisaWaktuLampu = sisaWaktu;
    this.#isHold = isHold;
    if (durasiHijauBaru !== null) {
      this.#durasiHijauTerakhir = durasiHijauBaru;
    }
  }

  setDurasiHijauTerakhir(durasi) {
    this.#durasiHijauTerakhir = durasi;
  }

  #koordinatSpawn(subLajur, batasDunia) {
    const lateral = this.#konfig.subLajur[subLajur];
    if (this.#konfig.sumbu === 'y') {
      const y = this.#konfig.tandaGerak > 0
        ? Math.min(batasDunia.atas - 60, this.#konfig.sensorMin - 80)
        : Math.max(batasDunia.bawah + 60, this.#konfig.sensorMax + 80);
      return { x: lateral, y };
    }
    const x = this.#konfig.tandaGerak > 0
      ? Math.min(batasDunia.kiri - 60, this.#konfig.sensorMin - 80)
      : Math.max(batasDunia.kanan + 60, this.#konfig.sensorMax + 80);
    return { x, y: lateral };
  }

  getKoordinatSpawn(batasDunia, subLajur = 'KIRI') {
    return this.#koordinatSpawn(subLajur, batasDunia);
  }

  pilihSubLajurTersedia(batasDunia) {
    const tanda = this.#konfig.tandaGerak;
    const sumbu = this.#konfig.sumbu;
    const kandidat = [];

    for (const subLajur of ['KIRI', 'KANAN']) {
      const antrean = subLajur === 'KIRI' ? this.#antreanKiri : this.#antreanKanan;
      antrean.sort((a, b) => tanda * (b.getPosisiBumperDepan() - a.getPosisiBumperDepan()));

      const spawn = this.#koordinatSpawn(subLajur, batasDunia);
      const posSpawn = sumbu === 'y' ? spawn.y : spawn.x;

      if (antrean.length === 0) {
        kandidat.push(subLajur);
      } else {
        const terakhir = antrean[antrean.length - 1];
        const jarakSpawn = tanda * (terakhir.getPosisiBumperBelakang() - posSpawn);
        if (jarakSpawn >= KINEMATIKA.SPAWN_GUARD_MIN + 40) {
          kandidat.push(subLajur);
        }
      }
    }

    if (kandidat.length === 0) return null;
    return kandidat[Math.floor(Math.random() * kandidat.length)];
  }

  tambahKendaraan(kendaraan) {
    if (kendaraan.subLajur === 'KANAN') {
      this.#antreanKanan.push(kendaraan);
    } else {
      this.#antreanKiri.push(kendaraan);
    }
    return true;
  }

  getDaftarKendaraan() {
    return [...this.#antreanKiri, ...this.#antreanKanan];
  }

  getKendaraanDiSensor() {
    const { sensorMin, sensorMax } = this.#konfig;
    return this.getDaftarKendaraan().filter((k) => {
      if (k.sudahLewatGaris) return false;
      const bumperDepan = k.getPosisiBumperDepan();
      return bumperDepan >= sensorMin && bumperDepan <= sensorMax;
    });
  }

  hitungAntreanAktif() {
    return this.getDaftarKendaraan().filter((k) => !k.sudahLewatGaris).length;
  }

  hitungTotalSmpSensor() {
    return this.getKendaraanDiSensor().reduce((total, k) => total + k.bobotSmp, 0);
  }

  adaAmbulansAktif() {
    return this.getDaftarKendaraan().some((k) => !k.sudahLewatGaris && k.sedangDiZonaPrioritas === true);
  }

  perbarui(dt, waktuSimulasi, batasDunia) {
    const tanda = this.#konfig.tandaGerak;
    const sumbu = this.#konfig.sumbu;

    let throughputBaru = 0;
    let totalWaktuTungguBaru = 0;
    const logDaruratBaru = [];

    const prosesAntrean = (antrean) => {
      antrean.sort((a, b) => tanda * (b.getPosisiBumperDepan() - a.getPosisiBumperDepan()));

      const survivors = [];
      for (let i = 0; i < antrean.length; i += 1) {
        const k = antrean[i];
        const jarakHambatan = i === 0
          ? Infinity
          : tanda * (antrean[i - 1].getPosisiBumperBelakang() - k.getPosisiBumperDepan());

        if (!k.sudahLewatGaris) {
          const bumperDepan = k.getPosisiBumperDepan();
          if (bumperDepan >= this.#konfig.sensorMin && bumperDepan <= this.#konfig.sensorMax) {
            k.onMasukSensor(waktuSimulasi, this.#statusLampu);
          }
        }

        const waktuTungguSebelum = k.waktuTunggu;
        const sudahLewatSebelum = k.sudahLewatGaris;

        const logDarurat = k.perbarui(
          dt,
          jarakHambatan,
          this.#statusLampu,
          this.#konfig.garisHenti,
          waktuSimulasi,
        );

        totalWaktuTungguBaru += k.waktuTunggu - waktuTungguSebelum;

        if (!sudahLewatSebelum && k.sudahLewatGaris) {
          throughputBaru += 1;
        }

        if (logDarurat !== null && typeof logDarurat === 'object') {
          logDaruratBaru.push(logDarurat);
        }

        let melewatiBatas = false;
        if (this.#namaJalur === 'UTARA') {
          melewatiBatas = k.getPosisiBumperBelakang() > batasDunia.bawah + 80;
        } else if (this.#namaJalur === 'SELATAN') {
          melewatiBatas = k.getPosisiBumperBelakang() < batasDunia.atas - 80;
        } else if (this.#namaJalur === 'BARAT') {
          melewatiBatas = k.getPosisiBumperBelakang() > batasDunia.kanan + 80;
        } else if (this.#namaJalur === 'TIMUR') {
          melewatiBatas = k.getPosisiBumperBelakang() < batasDunia.kiri - 80;
        }

        if (!melewatiBatas) {
          survivors.push(k);
        }
      }
      return survivors;
    };

    this.#antreanKiri = prosesAntrean(this.#antreanKiri);
    this.#antreanKanan = prosesAntrean(this.#antreanKanan);

    return { throughputBaru, totalWaktuTungguBaru, logDaruratBaru };
  }

  reset() {
    this.#antreanKiri = [];
    this.#antreanKanan = [];
    this.#statusLampu = 'MERAH';
    this.#sisaWaktuLampu = 0;
    this.#isHold = false;
    this.#durasiHijauTerakhir = 0;
  }
}

export default JalurSimulasi;
