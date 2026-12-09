import { URUTAN_ROTASI, KINEMATIKA, PRESET_KEPADATAN, SPEK_KENDARAAN } from '../config/Konstanta.js';
import { Ambulans } from '../entities/Ambulans.js';
import { Motor } from '../entities/Motor.js';
import { Mobil } from '../entities/Mobil.js';
import { Truk } from '../entities/Truk.js';
import { PengendaliStatis } from '../controllers/PengendaliStatis.js';
import { PengendaliResponsif } from '../controllers/PengendaliResponsif.js';
import { JalurSimulasi } from './JalurSimulasi.js';

/**
 * Koordinator loop requestAnimationFrame, spawner stokastik, strategi pengendali, dan metrik telemetri.
 */
export class SimulasiEngine {
  #rendererKanvas;
  #daftarJalur;
  #pengendaliAktif;
  #isBerjalan = false;
  #timeScale = 1;
  #waktuSimulasi = 0;
  #totalThroughput = 0;
  #akumulasiWaktuTunggu = 0;
  #totalKendaraanTercipta = 0;
  #logDaruratSesi = [];
  #presetKepadatan = 'NORMAL';
  #spawnRateUs = 0.35;
  #spawnRateTb = 0.35;
  #rafId = null;
  #lastTimestamp = null;
  #onTickCallback = null;
  #nextKendaraanId = 0;

  constructor(rendererKanvas) {
    this.#rendererKanvas = rendererKanvas;
    this.#daftarJalur = new Map();
    for (const nama of URUTAN_ROTASI) {
      this.#daftarJalur.set(nama, new JalurSimulasi(nama));
    }
    this.#pengendaliAktif = new PengendaliStatis();
    this.reset();
  }

  mulai() {
    this.#isBerjalan = true;
    this.#lastTimestamp = null;
    this.#rafId = requestAnimationFrame((ts) => this.#loop(ts));
  }

  jeda() {
    this.#isBerjalan = false;
    if (this.#rafId !== null) {
      cancelAnimationFrame(this.#rafId);
      this.#rafId = null;
    }
  }

  toggleMulaiJeda() {
    if (this.#isBerjalan) {
      this.jeda();
    } else {
      this.mulai();
    }
    return this.#isBerjalan;
  }

  reset() {
    this.#waktuSimulasi = 0;
    this.#totalThroughput = 0;
    this.#akumulasiWaktuTunggu = 0;
    this.#totalKendaraanTercipta = 0;
    this.#logDaruratSesi = [];
    for (const jalur of this.#daftarJalur.values()) {
      jalur.reset();
    }
    this.#pengendaliAktif.reset(this.#daftarJalur);
    this.#renderSatuFrame();
    this.#onTickCallback?.(this.getSnapshotTelemetri());
  }

  setPengendali(mode) {
    if (mode === 'STATIS') {
      this.#pengendaliAktif = new PengendaliStatis();
    } else if (mode === 'RESPONSIF') {
      this.#pengendaliAktif = new PengendaliResponsif();
    }
    this.reset();
  }

  setPresetKepadatan(preset) {
    this.#presetKepadatan = preset;
    const spes = PRESET_KEPADATAN[preset];
    if (spes) {
      this.#spawnRateUs = spes.us;
      this.#spawnRateTb = spes.tb;
    }
  }

  setSpawnRate({ us, tb } = {}) {
    if (typeof us === 'number') this.#spawnRateUs = us;
    if (typeof tb === 'number') this.#spawnRateTb = tb;
  }

  setTimeScale(skala) {
    this.#timeScale = skala;
  }

  picuAmbulansManual(namaJalur) {
    const nama = String(namaJalur).toUpperCase();
    const batas = this.#rendererKanvas?.getBatasLogis?.()
      ?? this.#rendererKanvas.getBatasDunia();
    const jalur = this.#daftarJalur.get(nama);
    if (!jalur) return false;

    const subLajur = jalur.pilihSubLajurTersedia(batas);
    if (!subLajur) return false;

    const konfig = jalur.konfig;
    const spawn = jalur.getKoordinatSpawn(batas, subLajur);
    const ambulans = new Ambulans({
      id: this.#nextKendaraanId += 1,
      jalur: nama,
      subLajur,
      x: spawn.x,
      y: spawn.y,
      arah: konfig.arahMasuk,
      kecepatan: 0,
      faseStrobo: true,
    });

    this.#totalKendaraanTercipta += 1;
    jalur.tambahKendaraan(ambulans);

    if (!this.#isBerjalan) {
      this.#renderSatuFrame();
    }
    return true;
  }

  onTick(callback) {
    this.#onTickCallback = callback;
  }

  getSnapshotTelemetri() {
    const totalAntrean = [...this.#daftarJalur.values()]
      .reduce((total, jalur) => total + jalur.hitungAntreanAktif(), 0);
    const pembagi = this.#totalThroughput + totalAntrean;
    const awtDetik = pembagi > 0 ? this.#akumulasiWaktuTunggu / pembagi : 0;

    const avgResponsDarurat = this.#logDaruratSesi.length > 0
      ? this.#logDaruratSesi.reduce((total, log) => total + log.durasi_respons_detik, 0)
        / this.#logDaruratSesi.length
      : null;

    const statusPerJalur = URUTAN_ROTASI.map((nama) => {
      const jalur = this.#daftarJalur.get(nama);
      return {
        namaJalur: jalur.namaJalur,
        statusLampu: jalur.statusLampu,
        sisaWaktuLampu: jalur.sisaWaktuLampu,
        isHold: jalur.isHold,
        jumlahAntrean: jalur.hitungAntreanAktif(),
        totalSmp: jalur.hitungTotalSmpSensor(),
        durasiHijauTerakhir: jalur.durasiHijauTerakhir,
      };
    });

    return {
      isBerjalan: this.#isBerjalan,
      waktuSimulasi: this.#waktuSimulasi,
      awtDetik,
      totalThroughput: this.#totalThroughput,
      totalAntreanAktif: totalAntrean,
      avgResponsDarurat,
      infoPengendali: this.#pengendaliAktif.getInfoStatus(),
      statusPerJalur,
    };
  }

  eksporPayloadSesi() {
    const pembagi = this.#totalThroughput
      + [...this.#daftarJalur.values()]
        .reduce((total, jalur) => total + jalur.hitungAntreanAktif(), 0);
    const awtDetik = pembagi > 0 ? this.#akumulasiWaktuTunggu / pembagi : 0;

    const logDarurat = this.#logDaruratSesi.map((log, indeks) => ({
      ...log,
      urutan: indeks + 1,
    }));

    return {
      mode_pengendali: this.#pengendaliAktif.namaMode,
      preset_kepadatan: this.#presetKepadatan,
      spawn_rate_us: this.#spawnRateUs,
      spawn_rate_tb: this.#spawnRateTb,
      durasi_detik: this.#waktuSimulasi,
      awt_detik: awtDetik,
      throughput: this.#totalThroughput,
      log_darurat: logDarurat,
    };
  }

  #pilihTipeKendaraan() {
    const r = Math.random();
    if (r < 0.45) return Motor;
    if (r < 0.85) return Mobil;
    return Truk;
  }

  #loop(ts) {
    if (!this.#isBerjalan) return;

    if (this.#lastTimestamp === null) {
      this.#lastTimestamp = ts;
    }

    const dt = Math.min((ts - this.#lastTimestamp) / 1000, KINEMATIKA.MAX_DELTA_TIME)
      * this.#timeScale;
    this.#lastTimestamp = ts;
    this.#waktuSimulasi += dt;

    this.#pengendaliAktif.perbarui(dt, this.#daftarJalur, this.#waktuSimulasi);

    const batas = this.#rendererKanvas.getBatasDunia();

    for (const nama of URUTAN_ROTASI) {
      const jalur = this.#daftarJalur.get(nama);
      const rate = nama === 'UTARA' || nama === 'SELATAN' ? this.#spawnRateUs : this.#spawnRateTb;
      if (Math.random() < rate * dt) {
        const subLajur = jalur.pilihSubLajurTersedia(batas);
        if (subLajur) {
          const konfig = jalur.konfig;
          const spawn = jalur.getKoordinatSpawn(batas, subLajur);
          const Tipe = this.#pilihTipeKendaraan();
          const kendaraan = new Tipe({
            id: this.#nextKendaraanId += 1,
            jalur: nama,
            subLajur,
            x: spawn.x,
            y: spawn.y,
            arah: konfig.arahMasuk,
            kecepatan: 0,
          });
          this.#totalKendaraanTercipta += 1;
          jalur.tambahKendaraan(kendaraan);
        }
      }
    }

    let throughputBaru = 0;
    let totalWaktuTungguBaru = 0;
    const semuaKendaraan = [];

    for (const nama of URUTAN_ROTASI) {
      const jalur = this.#daftarJalur.get(nama);
      const hasil = jalur.perbarui(dt, this.#waktuSimulasi, batas);
      throughputBaru += hasil.throughputBaru;
      totalWaktuTungguBaru += hasil.totalWaktuTungguBaru;
      for (const log of hasil.logDaruratBaru) {
        this.#logDaruratSesi.push(log);
      }
      semuaKendaraan.push(...jalur.getDaftarKendaraan());
    }

    this.#totalThroughput += throughputBaru;
    this.#akumulasiWaktuTunggu += totalWaktuTungguBaru;

    const statusLajur = {};
    for (const nama of URUTAN_ROTASI) {
      const jalur = this.#daftarJalur.get(nama);
      statusLajur[nama] = {
        status: jalur.statusLampu,
        sisaWaktu: jalur.sisaWaktuLampu,
        isHold: jalur.isHold,
      };
    }

    this.#rendererKanvas.render(statusLajur, semuaKendaraan);
    this.#onTickCallback?.(this.getSnapshotTelemetri());

    this.#rafId = requestAnimationFrame((ts2) => this.#loop(ts2));
  }

  #renderSatuFrame() {
    const statusLajur = {};
    for (const nama of URUTAN_ROTASI) {
      const jalur = this.#daftarJalur.get(nama);
      statusLajur[nama] = {
        status: jalur.statusLampu,
        sisaWaktu: jalur.sisaWaktuLampu,
        isHold: jalur.isHold,
      };
    }
    this.#rendererKanvas.render(statusLajur, []);
  }
}

export default SimulasiEngine;
