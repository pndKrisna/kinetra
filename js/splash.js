/**
 * Kinetra — Splash Screen Controller (js/splash.js)
 * Mengatur siklus tampil, transisi keluar, dan penghapusan overlay #splash-kinetra (~1 detik).
 */
(() => {
  'use strict';

  const SPLASH_ID = 'splash-kinetra';
  const KELAS_SELESAI = 'is-selesai';
  const DURASI_TAMPIL_MS = 720;
  const DURASI_TAMPIL_REDUCED_MS = 650;
  const FALLBACK_KELUAR_MS = 350;
  const FALLBACK_KELUAR_REDUCED_MS = 220;

  const parseDurasiMs = (nilai) => {
    if (!nilai) return 0;

    return nilai
      .split(',')
      .map((item) => item.trim())
      .reduce((maks, item) => {
        const angka = parseFloat(item);
        if (Number.isNaN(angka)) return maks;
        const ms = item.endsWith('ms') ? angka : angka * 1000;
        return Math.max(maks, ms);
      }, 0);
  };

  const jalankanSplash = () => {
    const splashEl = document.getElementById(SPLASH_ID);
    if (!splashEl) return;

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const durasiTampil = prefersReducedMotion
      ? DURASI_TAMPIL_REDUCED_MS
      : DURASI_TAMPIL_MS;

    const fallbackDefault = prefersReducedMotion
      ? FALLBACK_KELUAR_REDUCED_MS
      : FALLBACK_KELUAR_MS;

    let sudahDihapus = false;
    let timerCadanganId = null;

    const hapusSplash = () => {
      if (sudahDihapus) return;
      sudahDihapus = true;

      if (timerCadanganId !== null) {
        window.clearTimeout(timerCadanganId);
        timerCadanganId = null;
      }

      splashEl.removeEventListener('transitionend', saatTransisiSelesai);
      splashEl.remove();
    };

    const saatTransisiSelesai = (event) => {
      if (event.target !== splashEl || event.propertyName !== 'opacity') {
        return;
      }
      hapusSplash();
    };

    const mulaiKeluar = () => {
      if (sudahDihapus || !splashEl.isConnected) return;

      splashEl.addEventListener('transitionend', saatTransisiSelesai);
      splashEl.setAttribute('aria-hidden', 'true');
      splashEl.classList.add(KELAS_SELESAI);

      const gaya = window.getComputedStyle(splashEl);
      const totalTransisi =
        parseDurasiMs(gaya.transitionDuration) +
        parseDurasiMs(gaya.transitionDelay);

      const durasiCadangan =
        totalTransisi > 0 ? Math.ceil(totalTransisi) + 60 : fallbackDefault;

      timerCadanganId = window.setTimeout(hapusSplash, durasiCadangan);
    };

    window.setTimeout(mulaiKeluar, durasiTampil);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', jalankanSplash, { once: true });
  } else {
    jalankanSplash();
  }
})();