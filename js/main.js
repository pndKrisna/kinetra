/**
 * main.js ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Composition root TrafficSense (L6).
 * Menginisialisasi seluruh modul dan menghubungkan callback antar-lapisan.
 */
import { RendererKanvas } from './view/RendererKanvas.js';
import { SimulasiEngine } from './core/SimulasiEngine.js?v=183';
import { ApiService } from './services/ApiService.js';
import { PengelolaUI } from './ui/PengelolaUI.js?v=183';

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
    onStrategiChange(strategi) {
      engine.aturStrategiResponsif(strategi);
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
  pengelolaUI.setEngine(engine);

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
      const payload = {
        ...engine.eksporPayloadSesi(),
        konfigurasi_event: pengelolaUI.ambilKonfigurasiEvent(),
      };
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

  // Animasi initial load (Web Animations API) untuk komponen HUD above-the-fold
  const jalankanAnimasiMasukHUD = () => {
    requestAnimationFrame(() => {
      document.documentElement.classList.remove('siap-animasi-hud');

      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        pengelolaUI._awasiScrollRevealBento();
        return;
      }

      const kartuStatistik = document.getElementById('kartu-statistik');
      const komponen = [
        { el: kartuStatistik, delay: 30, translate: '0 18px', scale: '0.95', solid: true },
        { el: document.getElementById('sidebar-kendali'), delay: 100, translate: '0 18px', scale: '0.95' },
      ];
      for (const { el, delay, translate, scale, solid } of komponen) {
        if (!el) continue;
        const keyframes = solid
          ? [{ translate, scale }, { translate: '0 0', scale: '1' }]
          : [{ opacity: 0, translate, scale }, { opacity: 1, translate: '0 0', scale: '1' }];
        el.animate(keyframes, {
          duration: 520,
          easing: 'cubic-bezier(0.22, 1.24, 0.36, 1)',
          delay,
          fill: 'backwards',
        });
      }

      // Stagger internal panel telemetri: jalan sekali, lalu kunci state diam.
      const mulaiStaggerTelemetri = () => {
        if (!kartuStatistik || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        kartuStatistik.classList.add('telemetri-masuk');
        const itemTerakhir = kartuStatistik.querySelector('#tab-performa .panel-sparkline');
        let selesaiTelemetri = false;
        const akhiriTelemetri = () => {
          if (selesaiTelemetri) return;
          selesaiTelemetri = true;
          kartuStatistik.classList.remove('telemetri-masuk');
          kartuStatistik.classList.add('telemetri-awal-selesai');
          if (itemTerakhir) itemTerakhir.removeEventListener('animationend', onAnimationEndTelemetri);
        };
        const onAnimationEndTelemetri = (e) => {
          if (e.target !== itemTerakhir || e.animationName !== 'telemetriMasukSpring') return;
          akhiriTelemetri();
        };
        if (itemTerakhir) itemTerakhir.addEventListener('animationend', onAnimationEndTelemetri);
        setTimeout(akhiriTelemetri, 1200);
      };
      const faseSplash = document.documentElement.dataset.splashPhase;
      if (document.getElementById('splash-kinetra') && faseSplash !== 'telemetri' && faseSplash !== 'selesai') {
        window.addEventListener('kinetra:telemetri-mulai', mulaiStaggerTelemetri, { once: true });
      } else {
        mulaiStaggerTelemetri();
      }

      // Bar ambulans bawah: pakai kelas CSS agar transform: translateX(-50%) tidak terimbau
      const elDispatser = document.getElementById('wadah-dispatser');
      if (elDispatser) {
        elDispatser.classList.add('animasi-masuk-dispatser');
        const hapusDispatser = () => {
          elDispatser.classList.remove('animasi-masuk-dispatser');
        };
        elDispatser.addEventListener('animationend', hapusDispatser, { once: true });
        setTimeout(hapusDispatser, 900);
      }

      pengelolaUI._awasiScrollRevealBento();
      pengelolaUI._awasiScrollRevealHistory();
    });
  };
  jalankanAnimasiMasukHUD();
});








