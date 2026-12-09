/**
 * main.js — Composition root TrafficSense (L6).
 * Menginisialisasi seluruh modul dan menghubungkan callback antar-lapisan.
 */
import { RendererKanvas } from './view/RendererKanvas.js';
import { SimulasiEngine } from './core/SimulasiEngine.js';
import { ApiService } from './services/ApiService.js';
import { PengelolaUI } from './ui/PengelolaUI.js';
import { DispatserDarurat } from './ui/DispatserDarurat.js';

document.addEventListener('DOMContentLoaded', () => {
  const kanvas = document.getElementById('kanvas-simulasi');
  const renderer = new RendererKanvas(kanvas, { autoResize: true });

  const engine = new SimulasiEngine(renderer);
  const apiService = new ApiService('api/sesi.php');
  const pengelolaUI = new PengelolaUI({
    sidebarTerbukaAwal: true,
    onModeChange(mode) {
      engine.setPengendali(mode);
    },
    onSpawnRateChange({ us, tb, preset }) {
      engine.setSpawnRate({ us, tb });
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
      dispatser.resetCooldown();
    },
    onSimpanSesi() {
      simpanSesiKeBackend();
    },
  });

  let dispatser = null;

  const wadahDispatser = document.getElementById('wadah-dispatser');
  dispatser = new DispatserDarurat(wadahDispatser, {
    onDispatch(jalur) {
      const berhasil = engine.picuAmbulansManual(jalur);
      if (!berhasil) {
        pengelolaUI.tampilkanToast('Jalur masuk sedang penuh', 'info');
      }
    },
  });

  engine.onTick((snapshot) => {
    pengelolaUI.perbaruiTelemetri(snapshot);
  });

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
