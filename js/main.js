/**
 * main.js — Composition root TrafficSense (L6).
 * Menginisialisasi seluruh modul dan menghubungkan callback antar-lapisan.
 */
import { RendererKanvas } from './view/RendererKanvas.js';
import { SimulasiEngine } from './core/SimulasiEngine.js';
import { ApiService } from './services/ApiService.js';
import { PengelolaUI } from './ui/PengelolaUI.js';

document.addEventListener('DOMContentLoaded', () => {
  const kanvas = document.getElementById('kanvas-simulasi');
  const renderer = new RendererKanvas(kanvas, { autoResize: true });

  const engine = new SimulasiEngine(renderer);
  const apiService = new ApiService('api/sesi.php');

  const pengelolaUI = new PengelolaUI({
    sidebarTerbukaAwal: true,
    dispatserContainer: '#wadah-dispatser',
    onDispatch(jalur) {
      const berhasil = engine.picuAmbulansManual(jalur);
      if (!berhasil) {
        pengelolaUI.tampilkanToast('Jalur masuk sedang penuh', 'info');
      }
    },
    onModeChange(mode) {
      engine.setPengendali(mode);
    },
    onSpawnRateChange({ utara, timur, selatan, barat, preset, jalur, distribusiKendaraan, distribusiArah }) {
      engine.setSpawnRate({ utara, timur, selatan, barat });
      const targetJalur = jalur ? [jalur] : ['UTARA', 'TIMUR', 'SELATAN', 'BARAT'];
      if (distribusiKendaraan) {
        targetJalur.forEach((j) => {
          engine.aturParameterJalur(j, { distribusiKendaraan });
        });
      }
      if (distribusiArah) {
        targetJalur.forEach((j) => {
          engine.aturParameterJalur(j, { distribusiArah });
        });
      }
      engine.setPresetKepadatan(preset);
    },
    onSpeedChange(kecepatan) {
      engine.setTimeScale(kecepatan);
    },
    onStartPause(berjalan) {
      if (berjalan) engine.mulai();
      else engine.jeda();
    },
    onReset() {
      engine.reset();
    },
    onSimpanSesi() {
      simpanSesiKeBackend();
    },
  });

  const paksaTelemetri = () => {
    pengelolaUI.perbaruiTelemetri(engine.ambilMetrikLangsung(), true);
  };

  engine.onTick((snapshot) => {
    pengelolaUI.perbaruiTelemetri(snapshot);
  });

  const _onReset = pengelolaUI.opsi.onReset;
  pengelolaUI.opsi.onReset = () => {
    if (typeof _onReset === 'function') _onReset();
    paksaTelemetri();
  };

  const _onStartPause = pengelolaUI.opsi.onStartPause;
  pengelolaUI.opsi.onStartPause = (berjalan) => {
    if (typeof _onStartPause === 'function') _onStartPause(berjalan);
    paksaTelemetri();
  };

  const _onSimpanSesi = pengelolaUI.opsi.onSimpanSesi;
  pengelolaUI.opsi.onSimpanSesi = () => {
    if (typeof _onSimpanSesi === 'function') _onSimpanSesi();
    paksaTelemetri();
  };

  async function simpanSesiKeBackend() {
    const btn = document.getElementById('btn-simpan-sesi');
    if (btn) btn.disabled = true;

    try {
      const payload = engine.eksporPayloadSesi();
      const res = await apiService.simpanSesi(payload);
      pengelolaUI.tampilkanToast(res.pesan || 'Sesi berhasil disimpan.', 'sukses');
      await muatRiwayatDanKomparasi();
    } catch (err) {
      pengelolaUI.tampilkanToast(err.message || 'Gagal menyimpan sesi.', 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function muatRiwayatDanKomparasi() {
    try {
      const data = await apiService.muatRiwayatDanKomparasi();
      pengelolaUI.perbaruiRiwayatDanKomparasi(data);
    } catch (err) {
      pengelolaUI.tampilkanToast(err.message || 'Gagal memuat riwayat.', 'error');
    }
  }

  // Muat riwayat awal dari MySQL
  muatRiwayatDanKomparasi();
});