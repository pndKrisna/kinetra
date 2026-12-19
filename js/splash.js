(() => {
  'use strict';

  const splash = document.getElementById('splash-kinetra');
  const root = document.documentElement;
  if (!splash) return;

  const trail = splash.querySelector('.splash-trail');
  const gerak = window.matchMedia('(prefers-reduced-motion: reduce)');

  const siapkanHuruf = () => {
    const kata = splash.querySelector('.splash-kata');
    const slot = splash.querySelector('.splash-huruf-t');
    const svg = slot.querySelector('.splash-glyph');
    if (document.fonts && !document.fonts.check('700 32px Poppins')) {
      kata.style.fontFamily = 'system-ui, sans-serif';
    }
    const gayaKata = getComputedStyle(kata);
    const ukuran = parseFloat(gayaKata.fontSize);
    const jarak = parseFloat(gayaKata.letterSpacing) || 0;
    const kanvas = document.createElement('canvas');
    kanvas.width = 360;
    kanvas.height = 280;
    const ctx = kanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx || !ukuran) return;
    ctx.font = `${gayaKata.fontWeight} 200px ${gayaKata.fontFamily}`;
    const baca = (huruf) => {
      ctx.clearRect(0, 0, 360, 280);
      ctx.fillText(huruf, 30, 230);
      const piksel = ctx.getImageData(0, 0, 360, 280).data;
      const baris = [];
      for (let y = 0; y < 280; y++) {
        let kiri = 360;
        let kanan = -1;
        for (let x = 0; x < 360; x++) {
          if (piksel[(y * 360 + x) * 4 + 3] < 128) continue;
          kiri = Math.min(kiri, x);
          kanan = x;
        }
        if (kanan >= kiri) baris.push({ y, kiri, kanan: kanan + 1, lebar: kanan + 1 - kiri });
      }
      if (!baris.length) return null;
      const atas = baris[0].y;
      const bawah = baris[baris.length - 1].y + 1;
      const tinggi = bawah - atas;
      const calon = baris.filter((r) => r.y <= atas + tinggi * 0.6);
      const palingLebar = calon.reduce((a, b) => b.lebar > a.lebar ? b : a);
      const palang = baris.filter((r) => r.lebar >= palingLebar.lebar * 0.88 && r.y <= atas + tinggi * 0.6);
      const batang = baris.reduce((a, b) => Math.abs(b.y - (atas + tinggi * 0.62)) < Math.abs(a.y - (atas + tinggi * 0.62)) ? b : a);
      const kotak = (kiri, y, kanan, akhir) => ({
        x: (kiri - 30) * 5, y: 800 + (y - 230) * 5,
        w: (kanan - kiri) * 5, h: (akhir - y) * 5,
      });
      return {
        lebar: ctx.measureText(huruf).width / 200 + jarak / ukuran,
        batas: kotak(Math.min(...baris.map((r) => r.kiri)), atas, Math.max(...baris.map((r) => r.kanan)), bawah),
        batang: kotak(batang.kiri, atas, batang.kanan, bawah),
        palang: kotak(palingLebar.kiri, palang[0].y, palingLebar.kanan, palang[palang.length - 1].y + 1),
        kananKaki: Math.max(...baris.filter((r) => r.y >= atas + tinggi * 0.78).map((r) => (r.kanan - 30) * 5)),
      };
    };
    const kecil = baca('t');
    const besar = baca('T');
    if (!kecil || !besar) return;
    const baseline = slot.querySelector('.splash-baseline').getBoundingClientRect().top - slot.getBoundingClientRect().top;
    slot.style.setProperty('--splash-baseline', `${baseline / ukuran}em`);
    slot.style.setProperty('--splash-lebar-t-awal', `${kecil.lebar}em`);
    slot.style.setProperty('--splash-lebar-t-akhir', `${besar.lebar}em`);
    const stem = svg.querySelector('.splash-stem');
    const bar = svg.querySelector('.splash-bar');
    const hook = svg.querySelector('.splash-hook');
    const isiKotak = (el, b) => {
      for (const [k, v] of Object.entries({ x: b.x, y: b.y, width: b.w, height: b.h })) el.setAttribute(k, v);
    };
    const geserKe = (awal, akhir) => {
      const sx = akhir.w / awal.w;
      const sy = akhir.h / awal.h;
      return `translate(${akhir.x - awal.x * sx}px, ${akhir.y - awal.y * sy}px) scale(${sx}, ${sy})`;
    };
    const b = kecil.batang;
    const tebal = b.w;
    const dasar = 800;
    const atasKaki = dasar - tebal * 1.35;
    // Tumpang tindih dengan pangkal hook agar antialias tidak membuka sambungan.
    const overlap = 2.5;
    const batangAwal = { ...b, h: atasKaki - b.y + overlap };
    const batangAkhir = { ...besar.batang, y: besar.palang.y + besar.palang.h * 0.8 };
    batangAkhir.h = dasar - batangAkhir.y;
    isiKotak(stem, batangAwal);
    isiKotak(bar, kecil.palang);
    const kanan = Math.max(b.x + b.w, kecil.kananKaki);
    hook.setAttribute('d', `M ${b.x} ${atasKaki} C ${b.x} ${dasar - tebal * 0.35} ${b.x + tebal * 0.45} ${dasar} ${kanan} ${dasar} L ${kanan} ${dasar - tebal * 0.75} C ${kanan - tebal * 0.45} ${dasar - tebal * 0.75} ${b.x + b.w} ${dasar - tebal} ${b.x + b.w} ${atasKaki} Z`);
    svg.style.setProperty('--splash-stem-akhir', geserKe(batangAwal, batangAkhir));
    svg.style.setProperty('--splash-bar-akhir', geserKe(kecil.palang, besar.palang));
    svg.style.setProperty('--splash-hook-akhir', `translate(${batangAkhir.x + batangAkhir.w / 2 - b.x * 0.15}px, ${dasar * 0.7}px) scale(0.15, 0.3)`);
  };
  const gaya = getComputedStyle(splash);
  const ms = (nama, cadangan) => {
    const nilai = parseFloat(gaya.getPropertyValue(nama));
    return Number.isFinite(nilai) ? nilai : cadangan;
  };
  const waktuBuka = ms('--splash-buka', 2050);
  const durasiTirai = ms('--splash-tirai-durasi', 900);
  const jedaTrail = ms('--splash-trail-jeda', 160);
  const jedaTelemetri = ms('--splash-telemetri-jeda', 220);
  let timerBuka = null;
  let timerTelemetri = null;
  let timerCadangan = null;
  let selesai = false;

  const tutupSplash = () => {
    if (selesai) return;
    selesai = true;
    clearTimeout(timerBuka);
    clearTimeout(timerTelemetri);
    clearTimeout(timerCadangan);
    trail?.removeEventListener('animationend', saatTrailSelesai);
    gerak.removeEventListener('change', saatGerakBerubah);
    splash.remove();
    root.classList.remove('splash-aktif');
    const belumTelemetri = root.dataset.splashPhase !== 'telemetri';
    root.dataset.splashPhase = 'selesai';
    if (belumTelemetri) window.dispatchEvent(new Event('kinetra:telemetri-mulai'));
  };

  const mulaiTelemetri = () => {
    if (selesai) return;
    root.dataset.splashPhase = 'telemetri';
    window.dispatchEvent(new Event('kinetra:telemetri-mulai'));
  };

  const saatTrailSelesai = (event) => {
    if (event.target === trail && event.animationName === 'splashTiraiKlip') tutupSplash();
  };
  const saatGerakBerubah = () => {
    if (gerak.matches) tutupSplash();
  };
  const bukaSplash = () => {
    if (selesai) return;
    root.dataset.splashPhase = 'membuka';
    splash.classList.add('splash-membuka');
    trail?.addEventListener('animationend', saatTrailSelesai);
    timerTelemetri = setTimeout(mulaiTelemetri, jedaTelemetri);
    timerCadangan = setTimeout(tutupSplash, durasiTirai + jedaTrail + 300);
  };

  if (gerak.matches) {
    tutupSplash();
    return;
  }
  siapkanHuruf();
  gerak.addEventListener('change', saatGerakBerubah);
  root.classList.add('splash-aktif');
  splash.classList.add('splash-jalan');
  timerBuka = setTimeout(bukaSplash, waktuBuka);
})();
