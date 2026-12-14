/**
 * main.js — Composition root TrafficSense (L6).
 * Menginisialisasi seluruh modul dan menghubungkan callback antar-lapisan.
 */
import { RendererKanvas } from './view/RendererKanvas.js';
import { SimulasiEngine } from './core/SimulasiEngine.js';
import { ApiService } from './services/ApiService.js';
import { PengelolaUI } from './ui/PengelolaUI.js';

if ('scrollRestoration' in history) {
  history.scrollRestoration = 'manual';
}
if (window.location.hash === '#bagian-riwayat') {
  history.replaceState(null, '', window.location.pathname + window.location.search);
}
window.scrollTo(0, 0);

document.addEventListener('DOMContentLoaded', () => {
  window.scrollTo(0, 0);

  const tautanRiwayat = document.querySelector('.tautan-gulir-riwayat');
  if (tautanRiwayat) {
    tautanRiwayat.addEventListener('click', (event) => {
      event.preventDefault();
      const target = document.querySelector(tautanRiwayat.dataset.scrollTo || '#bagian-riwayat');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }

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

  pengelolaUI.setApi(apiService);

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
      await pengelolaUI.muatDataRiwayat();
    } catch (err) {
      pengelolaUI.tampilkanToast(err.message || 'Gagal menyimpan sesi.', 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  // Muat riwayat awal dari MySQL
  pengelolaUI.muatDataRiwayat();

  // Animasi initial load (gentle spring) untuk komponen HUD above-the-fold
  const mulaiAnimasiMuat = () => {
    const jalankan = () => {
      requestAnimationFrame(() => {
        const komponen = [
          { el: document.getElementById('kartu-statistik'), keyframe: 'springMasukKiri', delay: 40 },
          { el: document.getElementById('sidebar-kendali'), keyframe: 'springMasukKanan', delay: 120 },
          { el: document.getElementById('wadah-dispatser'), keyframe: 'springMasukTengahBawah', delay: 200 },
        ];
        for (const { el, keyframe, delay } of komponen) {
          if (!el) continue;
          el.classList.add('animasi-masuk');
          el.style.animationName = keyframe;
          el.style.animationDelay = `${delay}ms`;
          const hapus = () => {
            el.classList.remove('animasi-masuk');
            el.style.animationName = '';
            el.style.animationDelay = '';
          };
          el.addEventListener('animationend', hapus, { once: true });
          setTimeout(hapus, 900);
        }
      });
    };
    setTimeout(jalankan, 140);
  };
  mulaiAnimasiMuat();
  pengelolaUI._awasiScrollRevealBento();
});