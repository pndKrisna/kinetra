/**
 * PengelolaUI — Modul pengendali interaksi antarmuka lokal TrafficSense
 * sekaligus komponen DispatserDarurat (carousel melayang Section 4).
 *
 * Mengelola:
 * - DispatserDarurat (dispatch ambulans 4 arah & cooldown per jalur)
 * - Drawer sidebar kanan atas & sliding active pill
 * - Sinkronisasi preset & slider kepadatan, kecepatan simulasi, tombol kendali
 * - Notifikasi toast, telemetri live, serta riwayat komparasi & laci detail darurat
 */

/**
 * DispatserDarurat — Komponen UI carousel melayang (Section 4) untuk memicu
 * kedatangan kendaraan darurat ambulans pada 4 lengan persimpangan TrafficSense.
 *
 * Urutan slot default:
 * 0: BARAT   (0deg   — menghadap kanan / Timur)
 * 1: UTARA   (90deg  — menghadap bawah / Selatan, aktif awal)
 * 2: TIMUR   (180deg — menghadap kiri  / Barat)
 * 3: SELATAN (-90deg — menghadap atas  / Utara)
 */
export class DispatserDarurat {
  static DAFTAR_ARAH = Object.freeze([
    Object.freeze({
      jalur: 'BARAT',
      label: 'Jalur Barat',
      tooltip: 'Kirim ambulans barat',
      rotasi: 0,
    }),
    Object.freeze({
      jalur: 'UTARA',
      label: 'Jalur Utara',
      tooltip: 'Kirim ambulans utara',
      rotasi: 90,
    }),
    Object.freeze({
      jalur: 'TIMUR',
      label: 'Jalur Timur',
      tooltip: 'Kirim ambulans timur',
      rotasi: 180,
    }),
    Object.freeze({
      jalur: 'SELATAN',
      label: 'Jalur Selatan',
      tooltip: 'Kirim ambulans selatan',
      rotasi: -90,
    }),
  ]);

  static KONFIG = Object.freeze({
    ACTIVE_INDEX_AWAL: 1, // UTARA
    AMBANG_GESER_PX: 25,
    DEADZONE_DRAG_PX: 6,
    JARAK_SLOT_PX: 76,
    DURASI_COOLDOWN_DEFAULT: 3.0,
    JEDA_WHEEL_MS: 180,
    TEKS_TOOLTIP_COOLDOWN: 'Jalur sedang jeda',
  });

  /**
   * @param {HTMLElement|string} containerElement - Elemen pembungkus DOM atau CSS selector.
   * @param {Object} [opsi={}]
   * @param {(jalur: 'BARAT'|'UTARA'|'TIMUR'|'SELATAN') => void} [opsi.onDispatch] - Callback saat tombol aktif diklik.
   */
  constructor(containerElement, { onDispatch = null } = {}) {
    const target =
      typeof containerElement === 'string'
        ? document.querySelector(containerElement)
        : containerElement;

    if (!(target instanceof HTMLElement)) {
      throw new Error('DispatserDarurat membutuhkan containerElement DOM yang valid.');
    }

    this.container = target;
    this.onDispatch = typeof onDispatch === 'function' ? onDispatch : null;
    this.items = DispatserDarurat.DAFTAR_ARAH;
    this.activeIndex = DispatserDarurat.KONFIG.ACTIVE_INDEX_AWAL;

    // Referensi elemen DOM
    this._dockEl = null;
    this._trackEl = null;
    this._slots = [];
    this._slotByJalur = new Map();

    // State interaksi pointer (drag/swipe) & wheel
    this._isPointerDown = false;
    this._hasDragged = false;
    this._pointerId = null;
    this._startX = 0;
    this._deltaX = 0;
    this._suppressClickUntil = 0;
    this._lastWheelTime = 0;

    // State cooldown per jalur: Map<jalur, { endTime: number, durasiMs: number }>
    this._cooldowns = new Map();
    this._cooldownRafId = null;
    this._pulseTimers = new Map();

    // Bind handler untuk pelepasan listener yang bersih pada destroy()
    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onWheel = this._handleWheel.bind(this);
    this._onKeyDown = this._handleKeyDown.bind(this);
    this._tickCooldown = this._perbaruiCooldownFrame.bind(this);

    this._bangunDOM();
    this._ikatEvent();
    this.setActiveIndex(this.activeIndex);
  }

  /**
   * Membangun struktur DOM komponen sesuai aturan kelas pada `css/dispatser-darurat.css`.
   */
  _bangunDOM() {
    const dock = document.createElement('div');
    dock.className = 'dispatser-dock pra-masuk';
    dock.setAttribute('role', 'region');
    dock.setAttribute('aria-label', 'Dispatser Ambulans Darurat');

    const track = document.createElement('div');
    track.className = 'dispatser-track';

    this.items.forEach((item, index) => {
      const tombol = document.createElement('button');
      tombol.type = 'button';
      tombol.className = 'dispatser-slot';
      tombol.dataset.jalur = item.jalur;
      tombol.dataset.index = String(index);
      tombol.setAttribute('aria-label', item.tooltip);

      const ikonWrap = document.createElement('span');
      ikonWrap.className = 'dispatser-ikon-wrap';

      const svgIkon = this._buatSvgAmbulans(item.rotasi);

      const teksCooldown = document.createElement('span');
      teksCooldown.className = 'dispatser-cooldown-teks';
      teksCooldown.setAttribute('aria-hidden', 'true');

      const barCooldown = document.createElement('span');
      barCooldown.className = 'dispatser-cooldown-bar';
      barCooldown.setAttribute('aria-hidden', 'true');

      const tooltipEl = document.createElement('span');
      tooltipEl.className = 'dispatser-tooltip';
      tooltipEl.setAttribute('aria-hidden', 'true');
      tooltipEl.textContent = item.tooltip;

      ikonWrap.append(svgIkon, teksCooldown, barCooldown);
      tombol.append(ikonWrap, tooltipEl);

      // Kelas entrance staggered hanya pada tombol slot arah (Utara/Timur/Selatan/Barat),
      // bukan pada tooltip agar tooltip tetap tersembunyi hingga di-hover.
      tombol.classList.add('pra-masuk-slot');
      tombol.style.setProperty('--urutan-item', String(index));

      tombol.addEventListener('click', (event) => this._handleSlotClick(event, index));

      const entriSlot = {
        index,
        jalur: item.jalur,
        label: item.label,
        tooltip: item.tooltip,
        rotasi: item.rotasi,
        el: tombol,
        ikonWrap,
        ikonEl: svgIkon,
        cooldownTeksEl: teksCooldown,
        tooltipEl,
      };

      this._slots.push(entriSlot);
      this._slotByJalur.set(item.jalur, entriSlot);
      track.appendChild(tombol);
    });

    dock.appendChild(track);
    this.container.appendChild(dock);

    this._dockEl = dock;
    this._trackEl = track;

    // Picu transisi masuk setelah frame pertama kanvas benar-benar tampil
    // (double requestAnimationFrame + jeda 140ms), lalu lepaskan kelas .pra-masuk
    // sehingga browser menganimasikan opacity & transform setiap frame.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setTimeout(() => {
          dock.classList.remove('pra-masuk');
          for (const slot of this._slots) {
            slot.el.classList.remove('pra-masuk-slot');
          }
        }, 140);
      });
    });

    // Bersihkan properti inline & kelas transisi setelah selesai (~950ms) agar
    // :hover, klik spawn, cooldown, dan transisi halaman Evaluasi berjalan normal.
    // Hanya sekali saat initial load.
    setTimeout(() => {
      for (const slot of this._slots) {
        slot.el.style.removeProperty('--urutan-item');
      }
    }, 950);

    return this;
  }

  /**
   * Membuat elemen SVG top-down flat white ambulans (bodi persegi membulat putih,
   * kaca depan gelap, dua lampu kecil di ujung depan, dan palang '+' di atap).
   *
   * Orientasi dasar (0deg) menghadap kanan (+X).
   *
   * @param {number} rotasiDeg
   * @returns {SVGSVGElement}
   */
  _buatSvgAmbulans(rotasiDeg) {
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 32 32');
    svg.setAttribute('class', 'dispatser-ikon');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.style.transform = `rotate(${rotasiDeg}deg)`;

    const buatRect = (atribut) => {
      const rect = document.createElementNS(SVG_NS, 'rect');
      for (const [kunci, nilai] of Object.entries(atribut)) {
        rect.setAttribute(kunci, String(nilai));
      }
      return rect;
    };

    // 1. Bodi persegi panjang membulat putih
    svg.appendChild(
      buatRect({
        x: 4,
        y: 8,
        width: 24,
        height: 16,
        rx: 4.5,
        fill: '#FFFFFF',
      })
    );

    // 2. Kaca depan gelap di ujung depan (+X)
    svg.appendChild(
      buatRect({
        x: 19.2,
        y: 10.2,
        width: 4.4,
        height: 11.6,
        rx: 1.6,
        fill: '#3B3E47',
      })
    );

    // 3. Dua lampu depan kecil di ujung +X
    svg.appendChild(
      buatRect({
        x: 25.2,
        y: 10,
        width: 1.9,
        height: 3.1,
        rx: 0.9,
        fill: '#3B3E47',
        opacity: 0.85,
      })
    );
    svg.appendChild(
      buatRect({
        x: 25.2,
        y: 18.9,
        width: 1.9,
        height: 3.1,
        rx: 0.9,
        fill: '#3B3E47',
        opacity: 0.85,
      })
    );

    // 4. Simbol palang (+) di bagian atap belakang
    svg.appendChild(
      buatRect({
        x: 8.2,
        y: 14.5,
        width: 7.6,
        height: 3,
        rx: 0.8,
        fill: '#3B3E47',
      })
    );
    svg.appendChild(
      buatRect({
        x: 10.5,
        y: 12.2,
        width: 3,
        height: 7.6,
        rx: 0.8,
        fill: '#3B3E47',
      })
    );

    return svg;
  }

  /**
   * Mengikat event pointer (drag/swipe), scroll wheel, dan navigasi keyboard.
   */
  _ikatEvent() {
    this._trackEl.addEventListener('pointerdown', this._onPointerDown);
    this._trackEl.addEventListener('pointermove', this._onPointerMove);
    this._trackEl.addEventListener('pointerup', this._onPointerUp);
    this._trackEl.addEventListener('pointercancel', this._onPointerUp);
    this._dockEl.addEventListener('wheel', this._onWheel, { passive: false });
    this._dockEl.addEventListener('keydown', this._onKeyDown);
  }

  /**
   * Memperbarui indeks slot aktif, atribut `data-offset`, aksesibilitas,
   * serta rotasi ikon tiap slot secara konsisten.
   *
   * @param {number} index - Indeks target (0..3).
   * @returns {number} Indeks aktif terbaru setelah normalisasi.
   */
  setActiveIndex(index) {
    const maksIndex = this.items.length - 1;
    const nilaiNumerik = Number(index);
    const targetIndex = Math.max(
      0,
      Math.min(maksIndex, Math.round(Number.isFinite(nilaiNumerik) ? nilaiNumerik : 0))
    );
    this.activeIndex = targetIndex;

    for (const slot of this._slots) {
      const offset = slot.index - this.activeIndex;
      const terlihat = Math.abs(offset) <= 2;

      slot.el.dataset.offset = terlihat ? String(offset) : 'hidden';
      slot.el.tabIndex = terlihat ? 0 : -1;
      slot.el.setAttribute('aria-current', offset === 0 ? 'true' : 'false');
      slot.el.setAttribute(
        'aria-label',
        this.isCooldown(slot.jalur)
          ? `${slot.tooltip} (${DispatserDarurat.KONFIG.TEKS_TOOLTIP_COOLDOWN})`
          : slot.tooltip
      );

      // Pastikan rotasi arah ikon ambulans selalu sinkron pada tiap slot
      slot.ikonEl.style.transform = `rotate(${slot.rotasi}deg)`;
    }

    return this.activeIndex;
  }

  /**
   * Mengaktifkan status cooldown khusus untuk jalur tertentu.
   *
   * @param {'BARAT'|'UTARA'|'TIMUR'|'SELATAN'} jalur
   * @param {number} [durasiDetik=3]
   */
  triggerCooldown(jalur, durasiDetik = DispatserDarurat.KONFIG.DURASI_COOLDOWN_DEFAULT) {
    const kunciJalur = String(jalur || '').toUpperCase();
    const slot = this._slotByJalur.get(kunciJalur);
    if (!slot) return;

    const durasiAngka = Number(durasiDetik);
    const durasiMs = Number.isFinite(durasiAngka) ? Math.max(0, durasiAngka * 1000) : 0;
    if (durasiMs <= 0) {
      this._hapusCooldownJalur(kunciJalur);
      return;
    }

    const sekarang = performance.now();
    this._cooldowns.set(kunciJalur, {
      endTime: sekarang + durasiMs,
      durasiMs,
    });

    slot.el.classList.add('is-cooldown');
    slot.el.setAttribute('aria-disabled', 'true');
    slot.el.setAttribute(
      'aria-label',
      `${slot.tooltip} (${DispatserDarurat.KONFIG.TEKS_TOOLTIP_COOLDOWN})`
    );
    slot.el.style.setProperty('--cooldown-progress', '1');
    slot.cooldownTeksEl.textContent = `${(durasiMs / 1000).toFixed(1)}s`;
    slot.tooltipEl.textContent = DispatserDarurat.KONFIG.TEKS_TOOLTIP_COOLDOWN;

    if (this._cooldownRafId === null) {
      this._cooldownRafId = requestAnimationFrame(this._tickCooldown);
    }
  }

  /**
   * Menghapus seluruh status cooldown pada semua jalur (untuk sinkronisasi tombol Reset).
   */
  resetCooldown() {
    if (this._cooldownRafId !== null) {
      cancelAnimationFrame(this._cooldownRafId);
      this._cooldownRafId = null;
    }

    this._cooldowns.clear();

    for (const timerId of this._pulseTimers.values()) {
      clearTimeout(timerId);
    }
    this._pulseTimers.clear();

    for (const slot of this._slots) {
      slot.el.classList.remove('is-cooldown', 'is-dispatched');
      slot.el.removeAttribute('aria-disabled');
      slot.el.setAttribute('aria-label', slot.tooltip);
      slot.el.style.setProperty('--cooldown-progress', '0');
      slot.cooldownTeksEl.textContent = '';
      slot.tooltipEl.textContent = slot.tooltip;
    }
  }

  /**
   * Mengecek apakah jalur tertentu sedang dalam masa cooldown.
   *
   * @param {'BARAT'|'UTARA'|'TIMUR'|'SELATAN'} jalur
   * @returns {boolean}
   */
  isCooldown(jalur) {
    const kunciJalur = String(jalur || '').toUpperCase();
    const data = this._cooldowns.get(kunciJalur);
    if (!data) return false;
    return performance.now() < data.endTime;
  }

  /**
   * Mengembalikan nama jalur yang sedang berada di slot aktif tengah.
   * @returns {'BARAT'|'UTARA'|'TIMUR'|'SELATAN'}
   */
  getActiveJalur() {
    return this.items[this.activeIndex].jalur;
  }

  /**
   * Melepas event listener, animasi aktif, dan menghapus elemen DOM komponen.
   */
  destroy() {
    this.resetCooldown();

    if (this._trackEl) {
      this._trackEl.removeEventListener('pointerdown', this._onPointerDown);
      this._trackEl.removeEventListener('pointermove', this._onPointerMove);
      this._trackEl.removeEventListener('pointerup', this._onPointerUp);
      this._trackEl.removeEventListener('pointercancel', this._onPointerUp);
    }

    if (this._dockEl) {
      this._dockEl.removeEventListener('wheel', this._onWheel);
      this._dockEl.removeEventListener('keydown', this._onKeyDown);
      this._dockEl.remove();
    }

    this._dockEl = null;
    this._trackEl = null;
    this._slots = [];
    this._slotByJalur.clear();
  }

  /**
   * Menangani klik pada slot:
   * - Slot samping (`offset !== 0`): geser `activeIndex` ke slot tersebut.
   * - Slot aktif (`offset === 0`): picu dispatch ambulans dan cooldown 3 detik.
   *
   * @param {MouseEvent} event
   * @param {number} index
   */
  _handleSlotClick(event, index) {
    if (performance.now() < this._suppressClickUntil) {
      event.preventDefault();
      return;
    }

    if (index !== this.activeIndex) {
      this.setActiveIndex(index);
      return;
    }

    this._kirimAmbulansAktif();
  }

  /**
   * Memicu callback `onDispatch` dan cooldown untuk jalur yang sedang aktif.
   */
  _kirimAmbulansAktif() {
    const slotAktif = this._slots[this.activeIndex];
    if (!slotAktif) return;

    const { jalur, el } = slotAktif;
    if (this.isCooldown(jalur)) return;

    if (this.onDispatch) {
      this.onDispatch(jalur);
    }

    // Efek denyut visual singkat saat ambulans dikirim
    el.classList.remove('is-dispatched');
    void el.offsetWidth;
    el.classList.add('is-dispatched');

    const prevTimer = this._pulseTimers.get(jalur);
    if (prevTimer) clearTimeout(prevTimer);
    this._pulseTimers.set(
      jalur,
      setTimeout(() => {
        el.classList.remove('is-dispatched');
        this._pulseTimers.delete(jalur);
      }, 420)
    );

    this.triggerCooldown(jalur, DispatserDarurat.KONFIG.DURASI_COOLDOWN_DEFAULT);
  }

  /**
   * Memulai pelacakan gestur geser horizontal (mouse/sentuh).
   * @param {PointerEvent} event
   */
  _handlePointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;

    this._isPointerDown = true;
    this._hasDragged = false;
    this._pointerId = event.pointerId;
    this._startX = event.clientX;
    this._deltaX = 0;
  }

  /**
   * Memperbarui umpan balik posisi geser secara langsung saat pointer bergerak.
   * @param {PointerEvent} event
   */
  _handlePointerMove(event) {
    if (!this._isPointerDown || event.pointerId !== this._pointerId || !this._dockEl || !this._trackEl) {
      return;
    }

    const rawDelta = event.clientX - this._startX;
    this._deltaX = rawDelta;

    const { DEADZONE_DRAG_PX, JARAK_SLOT_PX } = DispatserDarurat.KONFIG;

    if (!this._hasDragged && Math.abs(rawDelta) > DEADZONE_DRAG_PX) {
      this._hasDragged = true;
      this._dockEl.classList.add('is-dragging');
      if (this._trackEl.setPointerCapture) {
        try {
          this._trackEl.setPointerCapture(event.pointerId);
        } catch {
          // Abaikan jika pointer capture tidak tersedia pada perangkat tertentu
        }
      }
    }

    if (this._hasDragged) {
      const diUjungKiri = this.activeIndex === 0 && rawDelta > 0;
      const diUjungKanan = this.activeIndex === this.items.length - 1 && rawDelta < 0;
      const redaman = diUjungKiri || diUjungKanan ? 0.25 : 0.72;
      const offsetVisual = Math.max(
        -JARAK_SLOT_PX * 1.15,
        Math.min(JARAK_SLOT_PX * 1.15, rawDelta * redaman)
      );

      this._dockEl.style.setProperty('--dispatser-drag-x', `${offsetVisual.toFixed(1)}px`);
    }
  }

  /**
   * Menyelesaikan gestur geser dan menentukan apakah carousel berpindah slot.
   * @param {PointerEvent} event
   */
  _handlePointerUp(event) {
    if (!this._isPointerDown || event.pointerId !== this._pointerId) return;

    const wasDragged = this._hasDragged;
    const totalDeltaX = this._deltaX;

    this._isPointerDown = false;
    this._hasDragged = false;
    this._pointerId = null;
    this._deltaX = 0;

    if (this._dockEl) {
      this._dockEl.classList.remove('is-dragging');
      this._dockEl.style.setProperty('--dispatser-drag-x', '0px');
    }

    if (
      this._trackEl?.hasPointerCapture &&
      this._trackEl.hasPointerCapture(event.pointerId)
    ) {
      this._trackEl.releasePointerCapture(event.pointerId);
    }

    if (!wasDragged) return;

    // Cegah event click palsu segera setelah drag selesai
    this._suppressClickUntil = performance.now() + 100;

    const { AMBANG_GESER_PX, JARAK_SLOT_PX } = DispatserDarurat.KONFIG;
    if (Math.abs(totalDeltaX) >= AMBANG_GESER_PX) {
      const arahLangkah = totalDeltaX < 0 ? 1 : -1;
      const jumlahLangkah = Math.max(1, Math.round(Math.abs(totalDeltaX) / JARAK_SLOT_PX));
      this.setActiveIndex(this.activeIndex + arahLangkah * jumlahLangkah);
    }
  }

  /**
   * Mendukung guliran wheel horizontal/vertikal pada area dock untuk berpindah 1 langkah.
   * @param {WheelEvent} event
   */
  _handleWheel(event) {
    const dominan =
      Math.abs(event.deltaX) >= Math.abs(event.deltaY) ? event.deltaX : event.deltaY;

    if (Math.abs(dominan) < 4) return;
    event.preventDefault();

    const sekarang = performance.now();
    if (sekarang - this._lastWheelTime < DispatserDarurat.KONFIG.JEDA_WHEEL_MS) {
      return;
    }

    this._lastWheelTime = sekarang;
    const langkah = dominan > 0 ? 1 : -1;
    this.setActiveIndex(this.activeIndex + langkah);
  }

  /**
   * Mendukung navigasi panah kiri/kanan saat fokus keyboard berada di dalam dock.
   * @param {KeyboardEvent} event
   */
  _handleKeyDown(event) {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.setActiveIndex(this.activeIndex - 1);
      this._slots[this.activeIndex]?.el.focus();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.setActiveIndex(this.activeIndex + 1);
      this._slots[this.activeIndex]?.el.focus();
    }
  }

  /**
   * Loop animasi ringan untuk memperbarui progres visual dan teks cooldown per jalur.
   */
  _perbaruiCooldownFrame() {
    const sekarang = performance.now();

    for (const [jalur, data] of this._cooldowns.entries()) {
      const sisaMs = data.endTime - sekarang;
      const slot = this._slotByJalur.get(jalur);

      if (!slot || sisaMs <= 0) {
        this._hapusCooldownJalur(jalur);
        continue;
      }

      const progres = Math.max(0, Math.min(1, sisaMs / data.durasiMs));
      slot.el.style.setProperty('--cooldown-progress', progres.toFixed(4));
      slot.cooldownTeksEl.textContent = `${(sisaMs / 1000).toFixed(1)}s`;
    }

    if (this._cooldowns.size > 0) {
      this._cooldownRafId = requestAnimationFrame(this._tickCooldown);
    } else {
      this._cooldownRafId = null;
    }
  }

  /**
   * Menghapus status cooldown untuk satu jalur tertentu.
   * @param {string} jalur
   */
  _hapusCooldownJalur(jalur) {
    this._cooldowns.delete(jalur);
    const slot = this._slotByJalur.get(jalur);
    if (!slot) return;

    slot.el.classList.remove('is-cooldown');
    slot.el.removeAttribute('aria-disabled');
    slot.el.setAttribute('aria-label', slot.tooltip);
    slot.el.style.setProperty('--cooldown-progress', '0');
    slot.cooldownTeksEl.textContent = '';
    slot.tooltipEl.textContent = slot.tooltip;
  }
}

/**
 * PengelolaUI — Modul pengendali interaksi antarmuka lokal TrafficSense.
 * Mengelola drawer sidebar kanan atas, pergerakan sliding active pill,
 * sinkronisasi preset & slider kepadatan, status tombol kendali simulasi,
 * notifikasi toast, laci detail riwayat, serta komponen DispatserDarurat.
 */
export class PengelolaUI {
  static PRESET_KEPADATAN = Object.freeze({
    KULIAH_NORMAL: Object.freeze({
      us: 0.35,
      tb: 0.35,
      arusPerJalur: {
        UTARA: Object.freeze({
          spawnRate: 0.15,
          distribusiKendaraan: Object.freeze({ MOTOR: 75, MOBIL: 22, TRUK: 3 }),
          distribusiArah: Object.freeze({ LURUS: 30, BELOK_KIRI: 35, BELOK_KANAN: 35 }),
        }),
        TIMUR: Object.freeze({
          spawnRate: 0.35,
          distribusiKendaraan: Object.freeze({ MOTOR: 65, MOBIL: 30, TRUK: 5 }),
          distribusiArah: Object.freeze({ LURUS: 70, BELOK_KIRI: 15, BELOK_KANAN: 15 }),
        }),
        SELATAN: Object.freeze({
          spawnRate: 0.10,
          distribusiKendaraan: Object.freeze({ MOTOR: 70, MOBIL: 25, TRUK: 5 }),
          distribusiArah: Object.freeze({ LURUS: 30, BELOK_KIRI: 35, BELOK_KANAN: 35 }),
        }),
        BARAT: Object.freeze({
          spawnRate: 0.35,
          distribusiKendaraan: Object.freeze({ MOTOR: 65, MOBIL: 30, TRUK: 5 }),
          distribusiArah: Object.freeze({ LURUS: 70, BELOK_KIRI: 15, BELOK_KANAN: 15 }),
        }),
      },
    }),
    WISUDA_DATANG: Object.freeze({
      us: 0.45,
      tb: 0.45,
      arusPerJalur: {
        UTARA: Object.freeze({
          spawnRate: 0.10,
          distribusiKendaraan: Object.freeze({ MOTOR: 60, MOBIL: 35, TRUK: 5 }),
          distribusiArah: Object.freeze({ LURUS: 40, BELOK_KIRI: 30, BELOK_KANAN: 30 }),
        }),
        TIMUR: Object.freeze({
          spawnRate: 0.45,
          distribusiKendaraan: Object.freeze({ MOTOR: 40, MOBIL: 55, TRUK: 5 }),
          distribusiArah: Object.freeze({ LURUS: 35, BELOK_KIRI: 20, BELOK_KANAN: 45 }),
        }),
        SELATAN: Object.freeze({
          spawnRate: 0.15,
          distribusiKendaraan: Object.freeze({ MOTOR: 55, MOBIL: 40, TRUK: 5 }),
          distribusiArah: Object.freeze({ LURUS: 40, BELOK_KIRI: 30, BELOK_KANAN: 30 }),
        }),
        BARAT: Object.freeze({
          spawnRate: 0.45,
          distribusiKendaraan: Object.freeze({ MOTOR: 40, MOBIL: 55, TRUK: 5 }),
          distribusiArah: Object.freeze({ LURUS: 35, BELOK_KIRI: 45, BELOK_KANAN: 20 }),
        }),
      },
    }),
    WISUDA_BUBAR: Object.freeze({
      us: 0.55,
      tb: 0.25,
      arusPerJalur: {
        UTARA: Object.freeze({
          spawnRate: 0.55,
          distribusiKendaraan: Object.freeze({ MOTOR: 45, MOBIL: 50, TRUK: 5 }),
          distribusiArah: Object.freeze({ LURUS: 20, BELOK_KIRI: 40, BELOK_KANAN: 40 }),
        }),
        TIMUR: Object.freeze({
          spawnRate: 0.25,
          distribusiKendaraan: Object.freeze({ MOTOR: 45, MOBIL: 50, TRUK: 5 }),
          distribusiArah: Object.freeze({ LURUS: 70, BELOK_KIRI: 15, BELOK_KANAN: 15 }),
        }),
        SELATAN: Object.freeze({
          spawnRate: 0.45,
          distribusiKendaraan: Object.freeze({ MOTOR: 45, MOBIL: 50, TRUK: 5 }),
          distribusiArah: Object.freeze({ LURUS: 20, BELOK_KIRI: 40, BELOK_KANAN: 40 }),
        }),
        BARAT: Object.freeze({
          spawnRate: 0.25,
          distribusiKendaraan: Object.freeze({ MOTOR: 45, MOBIL: 50, TRUK: 5 }),
          distribusiArah: Object.freeze({ LURUS: 70, BELOK_KIRI: 15, BELOK_KANAN: 15 }),
        }),
      },
    }),
    PKKMB_DATANG: Object.freeze({
      us: 0.10,
      tb: 0.50,
      arusPerJalur: {
        UTARA: Object.freeze({
          spawnRate: 0.10,
          distribusiKendaraan: Object.freeze({ MOTOR: 80, MOBIL: 18, TRUK: 2 }),
          distribusiArah: Object.freeze({ LURUS: 40, BELOK_KIRI: 30, BELOK_KANAN: 30 }),
        }),
        TIMUR: Object.freeze({
          spawnRate: 0.50,
          distribusiKendaraan: Object.freeze({ MOTOR: 80, MOBIL: 17, TRUK: 3 }),
          distribusiArah: Object.freeze({ LURUS: 35, BELOK_KIRI: 20, BELOK_KANAN: 45 }),
        }),
        SELATAN: Object.freeze({
          spawnRate: 0.10,
          distribusiKendaraan: Object.freeze({ MOTOR: 80, MOBIL: 18, TRUK: 2 }),
          distribusiArah: Object.freeze({ LURUS: 40, BELOK_KIRI: 30, BELOK_KANAN: 30 }),
        }),
        BARAT: Object.freeze({
          spawnRate: 0.50,
          distribusiKendaraan: Object.freeze({ MOTOR: 80, MOBIL: 17, TRUK: 3 }),
          distribusiArah: Object.freeze({ LURUS: 35, BELOK_KIRI: 45, BELOK_KANAN: 20 }),
        }),
      },
    }),
    PKKMB_BUBAR: Object.freeze({
      us: 0.60,
      tb: 0.25,
      arusPerJalur: {
        UTARA: Object.freeze({
          spawnRate: 0.60,
          distribusiKendaraan: Object.freeze({ MOTOR: 82, MOBIL: 16, TRUK: 2 }),
          distribusiArah: Object.freeze({ LURUS: 20, BELOK_KIRI: 40, BELOK_KANAN: 40 }),
        }),
        TIMUR: Object.freeze({
          spawnRate: 0.25,
          distribusiKendaraan: Object.freeze({ MOTOR: 75, MOBIL: 22, TRUK: 3 }),
          distribusiArah: Object.freeze({ LURUS: 70, BELOK_KIRI: 15, BELOK_KANAN: 15 }),
        }),
        SELATAN: Object.freeze({
          spawnRate: 0.40,
          distribusiKendaraan: Object.freeze({ MOTOR: 80, MOBIL: 18, TRUK: 2 }),
          distribusiArah: Object.freeze({ LURUS: 20, BELOK_KIRI: 40, BELOK_KANAN: 40 }),
        }),
        BARAT: Object.freeze({
          spawnRate: 0.25,
          distribusiKendaraan: Object.freeze({ MOTOR: 75, MOBIL: 22, TRUK: 3 }),
          distribusiArah: Object.freeze({ LURUS: 70, BELOK_KIRI: 15, BELOK_KANAN: 15 }),
        }),
      },
    }),
    GDEMANIK_DATANG: Object.freeze({
      us: 0.15,
      tb: 0.45,
      arusPerJalur: {
        UTARA: Object.freeze({
          spawnRate: 0.15,
          distribusiKendaraan: Object.freeze({ MOTOR: 65, MOBIL: 30, TRUK: 5 }),
          distribusiArah: Object.freeze({ LURUS: 60, BELOK_KIRI: 20, BELOK_KANAN: 20 }),
        }),
        TIMUR: Object.freeze({
          spawnRate: 0.45,
          distribusiKendaraan: Object.freeze({ MOTOR: 60, MOBIL: 35, TRUK: 5 }),
          distribusiArah: Object.freeze({ LURUS: 45, BELOK_KIRI: 40, BELOK_KANAN: 15 }),
        }),
        SELATAN: Object.freeze({
          spawnRate: 0.15,
          distribusiKendaraan: Object.freeze({ MOTOR: 65, MOBIL: 30, TRUK: 5 }),
          distribusiArah: Object.freeze({ LURUS: 30, BELOK_KIRI: 35, BELOK_KANAN: 35 }),
        }),
        BARAT: Object.freeze({
          spawnRate: 0.45,
          distribusiKendaraan: Object.freeze({ MOTOR: 60, MOBIL: 35, TRUK: 5 }),
          distribusiArah: Object.freeze({ LURUS: 45, BELOK_KIRI: 15, BELOK_KANAN: 40 }),
        }),
      },
    }),
    GDEMANIK_BUBAR: Object.freeze({
      us: 0.15,
      tb: 0.25,
      arusPerJalur: {
        UTARA: Object.freeze({
          spawnRate: 0.15,
          distribusiKendaraan: Object.freeze({ MOTOR: 65, MOBIL: 30, TRUK: 5 }),
          distribusiArah: Object.freeze({ LURUS: 30, BELOK_KIRI: 35, BELOK_KANAN: 35 }),
        }),
        TIMUR: Object.freeze({
          spawnRate: 0.25,
          distribusiKendaraan: Object.freeze({ MOTOR: 60, MOBIL: 35, TRUK: 5 }),
          distribusiArah: Object.freeze({ LURUS: 70, BELOK_KIRI: 15, BELOK_KANAN: 15 }),
        }),
        SELATAN: Object.freeze({
          spawnRate: 0.65,
          distribusiKendaraan: Object.freeze({ MOTOR: 65, MOBIL: 30, TRUK: 5 }),
          distribusiArah: Object.freeze({ LURUS: 20, BELOK_KIRI: 40, BELOK_KANAN: 40 }),
        }),
        BARAT: Object.freeze({
          spawnRate: 0.25,
          distribusiKendaraan: Object.freeze({ MOTOR: 60, MOBIL: 35, TRUK: 5 }),
          distribusiArah: Object.freeze({ LURUS: 70, BELOK_KIRI: 15, BELOK_KANAN: 15 }),
        }),
      },
    }),
    PEMBANGUNAN_MALAM: Object.freeze({
      us: 0.05,
      tb: 0.10,
      arusPerJalur: {
        UTARA: Object.freeze({
          spawnRate: 0.05,
          distribusiKendaraan: Object.freeze({ MOTOR: 40, MOBIL: 30, TRUK: 30 }),
          distribusiArah: Object.freeze({ LURUS: 40, BELOK_KIRI: 30, BELOK_KANAN: 30 }),
        }),
        TIMUR: Object.freeze({
          spawnRate: 0.10,
          distribusiKendaraan: Object.freeze({ MOTOR: 35, MOBIL: 30, TRUK: 35 }),
          distribusiArah: Object.freeze({ LURUS: 60, BELOK_KIRI: 20, BELOK_KANAN: 20 }),
        }),
        SELATAN: Object.freeze({
          spawnRate: 0.05,
          distribusiKendaraan: Object.freeze({ MOTOR: 40, MOBIL: 30, TRUK: 30 }),
          distribusiArah: Object.freeze({ LURUS: 40, BELOK_KIRI: 30, BELOK_KANAN: 30 }),
        }),
        BARAT: Object.freeze({
          spawnRate: 0.10,
          distribusiKendaraan: Object.freeze({ MOTOR: 35, MOBIL: 30, TRUK: 35 }),
          distribusiArah: Object.freeze({ LURUS: 60, BELOK_KIRI: 20, BELOK_KANAN: 20 }),
        }),
      },
    }),
  });

  static STATE_AWAL = Object.freeze({
    mode: 'STATIS',
    strategiResponsif: 'BOBOT',
    preset: 'KULIAH_NORMAL',
    spawnUtara: 0.15,
    spawnTimur: 0.35,
    spawnSelatan: 0.10,
    spawnBarat: 0.35,
    spawnLajurAktif: 'BARAT',
    lanjutanLajur: 'BARAT',
    fase: 'KEDATANGAN',
    eventAktif: 'kuliah_normal',
    presetTerakhir: 'KULIAH_NORMAL',
    kecepatan: 1,
    berjalan: false,
    durasiHijauStatis: 15,
  });

  static MAP_EVENT_KE_PRESET = Object.freeze({
    kuliah_normal: Object.freeze({ KEDATANGAN: 'KULIAH_NORMAL', BUBARAN: 'KULIAH_NORMAL' }),
    wisuda: Object.freeze({ KEDATANGAN: 'WISUDA_DATANG', BUBARAN: 'WISUDA_BUBAR' }),
    pkkmb: Object.freeze({ KEDATANGAN: 'PKKMB_DATANG', BUBARAN: 'PKKMB_BUBAR' }),
    gdemanik: Object.freeze({ KEDATANGAN: 'GDEMANIK_DATANG', BUBARAN: 'GDEMANIK_BUBAR' }),
    pembangunan_malam: Object.freeze({ KEDATANGAN: 'PEMBANGUNAN_MALAM', BUBARAN: 'PEMBANGUNAN_MALAM' }),
  });

  static MAP_PRESET_KE_EVENT = Object.freeze({
    KULIAH_NORMAL: 'kuliah_normal',
    WISUDA_DATANG: 'wisuda',
    WISUDA_BUBAR: 'wisuda',
    PKKMB_DATANG: 'pkkmb',
    PKKMB_BUBAR: 'pkkmb',
    GDEMANIK_DATANG: 'gdemanik',
    GDEMANIK_BUBAR: 'gdemanik',
    PEMBANGUNAN_MALAM: 'pembangunan_malam',
  });

  static IKON_TOAST = Object.freeze({
    sukses:
      '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16.25 5.75L7.75 14.25L3.75 10.25"/></svg>',
    error:
      '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="10" r="7.25"/><path d="M10 6.75V10.25"/><circle cx="10" cy="13.25" r="0.6" fill="currentColor" stroke="none"/></svg>',
    peringatan:
      '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3.25L17.25 16H2.75L10 3.25Z"/><path d="M10 8.25V11.5"/><circle cx="10" cy="13.75" r="0.6" fill="currentColor" stroke="none"/></svg>',
  });

  /**
   * @param {Object} [opsi={}]
   * @param {boolean} [opsi.sidebarTerbukaAwal=true]
   * @param {HTMLElement|string|null} [opsi.dispatserContainer=null] - Elemen atau selector wadah DispatserDarurat.
   * @param {(jalur: 'BARAT'|'UTARA'|'TIMUR'|'SELATAN') => void} [opsi.onDispatch] - Callback saat ambulans dikirim.
   * @param {(mode: 'STATIS'|'RESPONSIF') => void} [opsi.onModeChange]
   * @param {(strategi: 'SIKLUS'|'BOBOT') => void} [opsi.onStrategiChange]
   * @param {(rates: { us: number, tb: number, preset: string }) => void} [opsi.onSpawnRateChange]
   * @param {(kecepatan: number) => void} [opsi.onSpeedChange]
   * @param {(berjalan: boolean) => void} [opsi.onStartPause]
   * @param {() => void} [opsi.onReset]
   * @param {() => void} [opsi.onSimpanSesi]
   */
  #akumulatorUi = 0;
  _waktuTerakhirUi = 0;
  #daftarSesi = [];
  #api = null;
  #sesiTerpilih = null;
  #filterMode = 'semua';
  #komposisiPerLengan = {};
  #arahBelokPerLengan = {};
  #lastSnapshot = null;
  #riwayatSparkMeta = [];
  #sparkDataAktif = [];
  #sparkWaktuSampelTerakhir = -1;
  #sparkHoverRatioX = null;
  #rafSlider = new Map();
  #rafAngka = new Map();
  #rafDonat = new Map();
  #rafBento = null;
  #rafDonatGauge = null;
  #rafBarKartu1 = null;
  #rafBarThr = null;
  #engine = null;
  #tinggiBarStatisTerakhir = null;
  #tinggiBarSiklusTerakhir = null;
  #tinggiBarBobotTerakhir = null;
  #lebarBarThrStatisTerakhir = null;
  #lebarBarThrSiklusTerakhir = null;
  #lebarBarThrBobotTerakhir = null;
  #lebarBarResStatisTerakhir = null;
  #lebarBarResSiklusTerakhir = null;
  #lebarBarResBobotTerakhir = null;
  #tinggiBarSkenarioTerakhir = new Map();
  #inspekturSudahRenderAwal = false;
  #evaluasiSudahKoreografi = false;
  #timerTransisiPanelMode = null;
  #timerHintStrategi = null;
  #morphState = new WeakMap();
  #detailCache = new Map();
  #detailTabAktif = 'performa';
  _animasiTabInspektorAktif = null;
  _masterDetailSudahKoreografi = false;
  _masterDetailObserver = null;
  _masterDetailSudahKoreografi = false;
  _masterDetailObserver = null;

  constructor(opsi = {}) {
    this.opsi = {
      sidebarTerbukaAwal: true,
      dispatserContainer: null,
      onDispatch: null,
      onModeChange: null,
      onSpawnRateChange: null,
      onSpeedChange: null,
      onStartPause: null,
      onReset: null,
      onSimpanSesi: null,
      ...opsi,
    };

    this.state = {
      ...PengelolaUI.STATE_AWAL,
      sidebarTerbuka: Boolean(this.opsi.sidebarTerbukaAwal),
    };

    this.dispatser = null;
    this._toastTimer = null;
    this._listeners = [];
    this._sedangTransisiHalaman = false;
    this._halamanEvaluasiAktif = false;
    this._touchStartY = 0;
    this._evaluasiSudahRenderPertama = false;
    this._offsetDonatTerakhir = null;
    this._timerTutupSidebar = null;
    this._timerHeightTab = null;
    this._sedangGantiTab = false;

    // State parameter per lengan (tidak dibagi referensi antar lengan)
    this.#komposisiPerLengan = {};
    this.#arahBelokPerLengan = {};
    for (const jalan of ['BARAT', 'TIMUR', 'UTARA', 'SELATAN']) {
      this.#komposisiPerLengan[jalan] = { motor: 70, mobil: 25, truk: 5 };
      this.#arahBelokPerLengan[jalan] = { lurus: 60, kiri: 20, kanan: 20 };
    }

    this._ambilReferensiDOM();
    this._ikatSemuaEvent();
    this._sinkronkanTampilanAwal();
    this._inisialisasiDispatserOtomatis();
  }

  /**
   * Mengambil seluruh referensi elemen DOM antarmuka utama.
   */
  _ambilReferensiDOM() {
    // 1. Sidebar & tombol toggle
    this.tombolToggleSidebar =
      document.getElementById('tombol-toggle-sidebar') ||
      document.querySelector('.tombol-toggle-sidebar');
    this.sidebarKendali =
      document.getElementById('sidebar-kendali') ||
      document.querySelector('.sidebar-kendali');
    this.tombolTutupSidebar =
      this.sidebarKendali?.querySelector('.tombol-tutup-sidebar') ||
      document.getElementById('btn-tutup-sidebar');

    // 2. Mode pengendali & badge indikator
    this.tombolModeList = Array.from(document.querySelectorAll('[data-mode]'));
    this.badgeModeAktif = document.getElementById('badge-mode-aktif');

    // 2b. Panel telemetri pojok kiri atas (3 tab)
    this.barTabTelemetri = document.querySelector('.tab-bar-telemetri');
    this.tombolTabTelemetriList = Array.from(
      document.querySelectorAll('.tab-telemetri')
    );
    this.panelTabTelemetriList = Array.from(
      document.querySelectorAll('.tab-pane-telemetri')
    );
    this.indikatorTabTelemetri = document.querySelector('.indikator-tab-telemetri');
    this.teksFaseLive = document.getElementById('teks-fase-live');
    this.titikFase = document.getElementById('titik-fase');

    // Output telemetri baru
    this.outAwat = document.getElementById('out-awt-utama');
    this.outDurasi = document.getElementById('out-durasi-sesi');
    this.outThroughput = document.getElementById('out-throughput');
    this.outSmpPerMenit = document.getElementById('out-smp-per-menit');
    this.outSiklus = document.getElementById('out-siklus');
    this.outTungguTerlama = document.getElementById('out-tunggu-terlama');
    this.outHijauTerbuang = document.getElementById('out-hijau-terbuang');
    this.outEarlyCutoff = document.getElementById('out-early-cutoff');
    this.outStarvation = document.getElementById('out-starvation');
    this.outResponsRata = document.getElementById('out-respons-rata');
    this.outResponsCepatLama = document.getElementById('out-respons-cepat-lama');
    this.outTotalHold = document.getElementById('out-total-hold');
    this.outTotalUnit = document.getElementById('out-total-unit');
    this.outTotalSmp = document.getElementById('out-total-smp');
    this.outSparkAktif = document.getElementById('out-spark-aktif');
    this.outSparkPuncak = document.getElementById('out-spark-puncak');
    this.kondisiSimpang = document.getElementById('kondisi-simpang');
    this.garisSpark = document.getElementById('garis-spark');
    this.isiSpark = document.getElementById('isi-spark');
    this.wadahSpark = document.getElementById('wadah-sparkline');
    this.sparkCrosshair = document.getElementById('spark-crosshair');
    this.sparkTitik = document.getElementById('spark-titik');
    this.sparkTooltip = document.getElementById('spark-tooltip');
    this.tbodyJalurBaru = document.getElementById('tbody-jalur-baru');
    this.tbodyKomposisi = document.getElementById('tbody-komposisi');
    this.tbodyDarurat = document.getElementById('tbody-darurat');

    // 2b. Durasi Hijau Statis
    this.wadahPanelMode = document.getElementById('wadah-panel-mode');
    this.grupDurasiHijauStatis = document.getElementById('grup-durasi-hijau-statis');
    this.labelDurasiHijauStatis = document.getElementById('label-durasi-hijau-statis');
    this.sliderDurasiHijauStatis = document.getElementById('input-durasi-hijau-statis');
    this.tombolPresetDurasiList = Array.from(
      document.querySelectorAll('[data-durasi]')
    );
    this.pilPresetDurasi = document.getElementById('pil-preset-durasi');

    // 2c. Strategi Responsif
    this.grupStrategiResponsif = document.getElementById('grup-strategi-responsif');
    this.tombolStrategiList = Array.from(
      document.querySelectorAll('[data-strategi]')
    );
    this.hintStrategiResponsif = document.getElementById('hint-strategi-responsif');

    // 3. Preset & slider kepadatan per lengan
    this.selectPreset = document.getElementById('input-preset-kepadatan');

    // 3b. Tab kontrol & arus
    this.tombolTabList = Array.from(document.querySelectorAll('[data-tab]'));
    this.panelTabList = Array.from(document.querySelectorAll('.tab-panel'));

    // 3c. Tautan mikro Kustom (tab Kontrol) & Reset preset (tab Arus)
    this.barisTautanMikro = document.getElementById('baris-tautan-mikro');
    this.tautanGeserArus = document.getElementById('tautan-geser-arus');
    this.tautanResetPreset = document.getElementById('tautan-reset-preset');

    // 3d. Slider Laju Spawn dinamis (1 slider per lengan yang dipilih)
    this.sliderSpawnLaju = document.getElementById('input-spawn-laju');
    this.labelSpawnLaju = this._cariLabelSlider(this.sliderSpawnLaju, 'val-spawn-laju');

    // 3e. Referensi slider & label panel lanjutan (komposisi & arah belok)
    this.sliderVehMotor = document.getElementById('input-veh-motor');
    this.sliderVehMobil = document.getElementById('input-veh-mobil');
    this.sliderVehTruk = document.getElementById('input-veh-truk');
    this.labelVehMotor = document.getElementById('val-veh-motor');
    this.labelVehMobil = document.getElementById('val-veh-mobil');
    this.labelVehTruk = document.getElementById('val-veh-truk');
    this.sliderDirLurus = document.getElementById('input-dir-lurus');
    this.sliderDirKiri = document.getElementById('input-dir-kiri');
    this.sliderDirKanan = document.getElementById('input-dir-kanan');
    this.labelDirLurus = document.getElementById('val-dir-lurus');
    this.labelDirKiri = document.getElementById('val-dir-kiri');
    this.labelDirKanan = document.getElementById('val-dir-kanan');

    // 3f. Segmented toggle fase Kedatangan | Bubaran
    this.wrapperFase = document.getElementById('grup-fase');
    this.tombolFaseList = Array.from(document.querySelectorAll('[data-fase]'));

    // 3g. Tab pemilih lengan (Barat | Timur | Utara | Selatan)
    this.tombolLanjutanLajurList = Array.from(
      document.querySelectorAll('[data-lanjutan-lajur]')
    );

    // 4. Kecepatan simulasi (1x, 2x, 4x)
    this.tombolKecepatanList = Array.from(
      document.querySelectorAll('[data-kecepatan], [data-speed]')
    );

    // 5. Tombol aksi kendali
    this.btnStartPause = document.getElementById('btn-start-pause');
    this.btnReset = document.getElementById('btn-reset');
    this.btnSimpanSesi = document.getElementById('btn-simpan-sesi');

    // 6. Notifikasi toast
    this.toastEl =
      document.getElementById('toast-notifikasi') ||
      document.querySelector('.toast-notifikasi');
    this.toastIkonEl = this.toastEl?.querySelector('.toast-ikon') || null;
    this.toastPesanEl = this.toastEl?.querySelector('.toast-pesan') || null;

    // 7. Area riwayat & komparasi di bawah kanvas
    this.bagianRiwayat = document.getElementById('bagian-riwayat');
    this._filterModeBtnList = Array.from(document.querySelectorAll('.filter-mode-btn'));
    this.detailTabBar = document.getElementById('detail-tab-bar');
    this.detailTabBtnList = Array.from(document.querySelectorAll('.detail-tab-btn'));
    this.detailTabViewport = document.getElementById('detail-tab-viewport');
    this.detailTabPanelMap = {
      performa: document.getElementById('detail-panel-performa'),
      jalur: document.getElementById('detail-panel-jalur'),
      armada: document.getElementById('detail-panel-armada'),
    };
  }

  /**
   * Menginisialisasi DispatserDarurat secara otomatis bila `dispatserContainer`
   * diberikan pada opsi constructor.
   */
  _inisialisasiDispatserOtomatis() {
    if (!this.opsi.dispatserContainer) return;

    this.initDispatser(this.opsi.dispatserContainer, {
      onDispatch: this.opsi.onDispatch,
    });
  }

  /**
   * Menginisialisasi atau mengganti instance DispatserDarurat yang dikelola PengelolaUI.
   *
   * @param {HTMLElement|string} containerElement
   * @param {Object} [opsi={}]
   * @param {(jalur: 'BARAT'|'UTARA'|'TIMUR'|'SELATAN') => void} [opsi.onDispatch]
   * @returns {DispatserDarurat|null}
   */
  initDispatser(containerElement, { onDispatch = this.opsi.onDispatch } = {}) {
    const target =
      typeof containerElement === 'string'
        ? document.querySelector(containerElement)
        : containerElement;

    if (!(target instanceof HTMLElement)) {
      console.warn('PengelolaUI.initDispatser: elemen container tidak ditemukan.');
      return null;
    }

    if (this.dispatser) {
      this.dispatser.destroy();
      this.dispatser = null;
    }

    this.dispatser = new DispatserDarurat(target, { onDispatch });
    return this.dispatser;
  }

  /**
   * Mengatur slot aktif pada DispatserDarurat (0: BARAT, 1: UTARA, 2: TIMUR, 3: SELATAN).
   * @param {number} index
   * @returns {number|null}
   */
  setActiveIndexDarurat(index) {
    return this.dispatser ? this.dispatser.setActiveIndex(index) : null;
  }

  /**
   * Memicu cooldown pada jalur tertentu di DispatserDarurat.
   * @param {'BARAT'|'UTARA'|'TIMUR'|'SELATAN'} jalur
   * @param {number} [durasiDetik]
   */
  triggerCooldownDarurat(jalur, durasiDetik) {
    this.dispatser?.triggerCooldown(jalur, durasiDetik);
  }

  /**
   * Menghapus seluruh cooldown pada DispatserDarurat.
   */
  resetCooldownDarurat() {
    this.dispatser?.resetCooldown();
  }

  /**
   * Mengecek status cooldown jalur tertentu pada DispatserDarurat.
   * @param {'BARAT'|'UTARA'|'TIMUR'|'SELATAN'} jalur
   * @returns {boolean}
   */
  isCooldownDarurat(jalur) {
    return this.dispatser ? this.dispatser.isCooldown(jalur) : false;
  }

  /**
   * Mengembalikan jalur aktif saat ini pada DispatserDarurat.
   * @returns {'BARAT'|'UTARA'|'TIMUR'|'SELATAN'|null}
   */
  getActiveJalurDarurat() {
    return this.dispatser ? this.dispatser.getActiveJalur() : null;
  }

  /**
   * Mencari elemen label angka pendamping untuk sebuah input slider.
   *
   * @param {HTMLInputElement|null} sliderEl
   * @param {string} fallbackId
   * @returns {HTMLElement|null}
   */
  _cariLabelSlider(sliderEl, fallbackId) {
    const byId = document.getElementById(fallbackId);
    if (byId) return byId;

    if (!sliderEl) return null;

    const byData = document.querySelector(`[data-nilai-for="${sliderEl.id}"]`);
    if (byData) return byData;

    const grup = sliderEl.closest('.grup-kontrol');
    return grup?.querySelector('.nilai-slider') || null;
  }

  /**
   * Helper untuk mendaftarkan event listener agar mudah dibersihkan pada destroy().
   */
  _pasangEvent(target, eventName, handler, options) {
    if (!target) return;
    target.addEventListener(eventName, handler, options);
    this._listeners.push({ target, eventName, handler, options });
  }

  /**
   * Mengikat seluruh interaksi pengguna pada komponen UI.
   */
  _ikatSemuaEvent() {
    // Toggle buka/tutup sidebar kanan atas
    this._pasangEvent(this.tombolToggleSidebar, 'click', () => {
      this.toggleSidebar();
    });

    this._pasangEvent(this.tombolTutupSidebar, 'click', () => {
      this.tutupSidebar();
    });

    // Tutup sidebar dengan tombol Escape bila fokus berada di dalam sidebar
    this._pasangEvent(document, 'keydown', (event) => {
      if (
        event.key === 'Escape' &&
        this.state.sidebarTerbuka &&
        this.sidebarKendali?.contains(document.activeElement)
      ) {
        this.tutupSidebar();
        this.tombolToggleSidebar?.focus();
      }
    });

    // Segmented control: Mode pengendali (Statis vs Responsif)
    for (const tombol of this.tombolModeList) {
      this._pasangEvent(tombol, 'click', () => {
        const modeBaru = String(tombol.dataset.mode || '').toUpperCase();
        if (modeBaru) {
          this.setMode(modeBaru);
        }
      });

      const radio = tombol.querySelector('input[type="radio"]');
      this._pasangEvent(radio, 'change', () => {
        if (radio?.checked) {
          const modeBaru = String(tombol.dataset.mode || radio.value || '').toUpperCase();
          if (modeBaru) {
            this.setMode(modeBaru);
          }
        }
      });
    }

    // Segmented control: Strategi Responsif (Siklus vs Bobot)
    for (const tombol of this.tombolStrategiList) {
      this._pasangEvent(tombol, 'click', () => {
        const strategiBaru = String(tombol.dataset.strategi || '').toUpperCase();
        if (strategiBaru) {
          this.setStrategiResponsif(strategiBaru);
        }
      });

      const radio = tombol.querySelector('input[type="radio"]');
      this._pasangEvent(radio, 'change', () => {
        if (radio?.checked) {
          const strategiBaru = String(tombol.dataset.strategi || radio.value || '').toUpperCase();
          if (strategiBaru) {
            this.setStrategiResponsif(strategiBaru);
          }
        }
      });
    }

    // Durasi Hijau Statis - slider & tombol preset
    this._pasangEvent(this.sliderDurasiHijauStatis, 'input', () => {
      const nilai = Number(this.sliderDurasiHijauStatis.value);
      // Geser manual: perbarui nilai & engine, tapi jangan menyala kembali pil preset.
      // Pil preset aktif hanya saat load awal atau klik tombol preset langsung.
      this._perbaruiDurasiHijauStatis(nilai, false);
    });

    this._pasangEvent(this.sliderDurasiHijauStatis, 'pointerdown', () => {
      this.batalkanAnimasiSlider(this.sliderDurasiHijauStatis);
    });

    for (const tombol of this.tombolPresetDurasiList) {
      this._pasangEvent(tombol, 'click', () => {
        const nilai = Number(tombol.dataset.durasi);
        const detik = Math.max(6, Math.min(30, Math.round(nilai || 15)));

        // Aktifkan tombol preset & geser pil segera (sinkron, pola Fase + Spawn),
        // tanpa menunggu animasi slider selesai.
        this.state.durasiHijauStatis = detik;
        if (this.labelDurasiHijauStatis) {
          this.labelDurasiHijauStatis.textContent = `${detik} dtk`;
        }
        for (const t of this.tombolPresetDurasiList) {
          t.classList.toggle('is-aktif', Number(t.dataset.durasi) === detik);
        }
        this._perbaruiPilPresetDurasi(detik);
        const engine = this.#engine;
        if (engine && typeof engine.aturDurasiHijauStatis === 'function') {
          engine.aturDurasiHijauStatis(detik);
        }

        // Animate slider thumb ke target; pil & tombol sudah aktif secara sinkron.
        this.animasikanSliderKe(this.sliderDurasiHijauStatis, detik, {
          durasiMs: 260,
          onUpdate: (el, v) => {
            const d = Math.round(v);
            if (this.labelDurasiHijauStatis) {
              this.labelDurasiHijauStatis.textContent = `${d} dtk`;
            }
            if (engine && typeof engine.aturDurasiHijauStatis === 'function') {
              engine.aturDurasiHijauStatis(d);
            }
          },
        });
      });
    }

    // Dropdown preset kepadatan (event + fase)
    this._pasangEvent(this.selectPreset, 'change', () => {
      const eventDipilih = String(this.selectPreset.value || '').toLowerCase();
      this.setEventDanFase(eventDipilih);
    });

    // Filter skenario evaluasi Bento Grid (tab underline dengan indikator sliding)
    for (const tombol of document.querySelectorAll('.pil-skenario')) {
      this._pasangEvent(tombol, 'click', () => {
        document.querySelectorAll('.pil-skenario').forEach((t) => {
          t.classList.toggle('aktif', t === tombol);
          t.setAttribute('aria-selected', t === tombol ? 'true' : 'false');
        });
        this.#perbaruiIndikatorTabSkenario();
        tombol.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        this._renderBentoEvaluasi();
        this._renderMasterDaftar();
      });
    }

    // Segmented toggle fase Kedatangan | Bubaran
    for (const tombol of this.tombolFaseList) {
      this._pasangEvent(tombol, 'click', () => {
        const faseBaru = String(tombol.dataset.fase || '').toUpperCase();
        if (faseBaru) {
          this.setFase(faseBaru);
        }
      });
    }

    // Slider Laju Spawn dinamis (1 slider per lengan yang dipilih)
    this._pasangEvent(this.sliderSpawnLaju, 'input', () => {
      this._tanganiGeserSliderLaju();
    });
    this._pasangEvent(this.sliderSpawnLaju, 'pointerdown', () => {
      this.batalkanAnimasiSlider(this.sliderSpawnLaju);
    });

    // Slider komponensi kendaraan (panel lanjutan)
    this._pasangEvent(this.sliderVehMotor, 'input', () => {
      this._tanganiGeserSliderVeh();
    });
    this._pasangEvent(this.sliderVehMotor, 'pointerdown', () => {
      this.batalkanAnimasiSlider(this.sliderVehMotor);
    });
    this._pasangEvent(this.sliderVehMobil, 'input', () => {
      this._tanganiGeserSliderVeh();
    });
    this._pasangEvent(this.sliderVehMobil, 'pointerdown', () => {
      this.batalkanAnimasiSlider(this.sliderVehMobil);
    });
    this._pasangEvent(this.sliderVehTruk, 'input', () => {
      this._tanganiGeserSliderVeh();
    });
    this._pasangEvent(this.sliderVehTruk, 'pointerdown', () => {
      this.batalkanAnimasiSlider(this.sliderVehTruk);
    });

    // Slider arah belok (panel lanjutan)
    this._pasangEvent(this.sliderDirLurus, 'input', () => {
      this._tanganiGeserSliderDir();
    });
    this._pasangEvent(this.sliderDirLurus, 'pointerdown', () => {
      this.batalkanAnimasiSlider(this.sliderDirLurus);
    });
    this._pasangEvent(this.sliderDirKiri, 'input', () => {
      this._tanganiGeserSliderDir();
    });
    this._pasangEvent(this.sliderDirKiri, 'pointerdown', () => {
      this.batalkanAnimasiSlider(this.sliderDirKiri);
    });
    this._pasangEvent(this.sliderDirKanan, 'input', () => {
      this._tanganiGeserSliderDir();
    });
    this._pasangEvent(this.sliderDirKanan, 'pointerdown', () => {
      this.batalkanAnimasiSlider(this.sliderDirKanan);
    });

    // Tab kontrol / arus
    for (const tombol of this.tombolTabList) {
      this._pasangEvent(tombol, 'click', () => {
        this.setTabAktif(tombol.dataset.tab);
      });
    }

    // Tab telemetri pojok kiri atas (Performa | Jalur & Lampu | Armada & Darurat)
    for (const tombol of this.tombolTabTelemetriList) {
      this._pasangEvent(tombol, 'click', () => {
        this.setTabTelemetriAktif(tombol.dataset.tab);
      });
    }

    // Tautan geser ke tab Arus (baris mikro Kustom)
    this._pasangEvent(this.tautanGeserArus, 'click', (event) => {
      event.preventDefault();
      this.setTabAktif('arus');
    });

    // Tautan Reset preset (tab Arus)
    this._pasangEvent(this.tautanResetPreset, 'click', (event) => {
      event.preventDefault();
      this.resetPreset();
    });

    // Tab pemilih lengan (Barat | Timur | Utara | Selatan)
    for (const tombol of this.tombolLanjutanLajurList) {
      this._pasangEvent(tombol, 'click', () => {
        this.setLanjutanLajur(tombol.dataset.lanjutanLajur);
      });
    }

    // Segmented control: Kecepatan simulasi (1x, 2x, 4x)
    for (const tombol of this.tombolKecepatanList) {
      this._pasangEvent(tombol, 'click', () => {
        const nilai = Number(tombol.dataset.kecepatan ?? tombol.dataset.speed ?? 1);
        if (Number.isFinite(nilai) && nilai > 0) {
          this.setKecepatan(nilai);
        }
      });

      const radio = tombol.querySelector('input[type="radio"]');
      this._pasangEvent(radio, 'change', () => {
        if (radio?.checked) {
          const nilai = Number(tombol.dataset.kecepatan ?? tombol.dataset.speed ?? radio.value ?? 1);
          if (Number.isFinite(nilai) && nilai > 0) {
            this.setKecepatan(nilai);
          }
        }
      });
    }

    // Kalibrasi ulang posisi sliding pill saat ukuran layar berubah
    this._pasangEvent(window, 'resize', () => {
      this._sinkronkanSemuaPill();
    });

    // Transisi overlap: scroll/gesture untuk buka/tutup halaman evaluasi
    this._pasangEvent(window, 'wheel', (e) => this._handleWheelNav(e), { passive: false });
    this._pasangEvent(window, 'touchstart', (e) => this._touchStartY = e.touches[0].clientY, { passive: true });
    this._pasangEvent(window, 'touchmove', (e) => this._handleTouchNav(e), { passive: false });
    this._pasangEvent(window, 'keydown', (e) => this._handleKeyNav(e));

    // Tombol Mulai / Jeda
    this._pasangEvent(this.btnStartPause, 'click', () => {
      this.toggleStartPause();
    });

    // Tombol Reset simulasi
    this._pasangEvent(this.btnReset, 'click', () => {
      this.resetUI();
    });

    // Interaksi hover grafik sparkline (Tab Performa)
    if (this.wadahSpark) {
      this._pasangEvent(this.wadahSpark, 'pointermove', (ev) => {
        if (this.#sparkDataAktif.length < 2) {
          this._sembunyikanHoverSparkline();
          return;
        }
        const rect = this.wadahSpark.getBoundingClientRect();
        if (rect.width <= 0) return;
        const rasio = (ev.clientX - rect.left) / rect.width;
        this.#sparkHoverRatioX = Math.max(0, Math.min(1, rasio));
        this._perbaruiHoverSparkline();
      });
      this._pasangEvent(this.wadahSpark, 'pointerleave', () => {
        this.#sparkHoverRatioX = null;
        this._sembunyikanHoverSparkline();
      });
      this._pasangEvent(this.wadahSpark, 'pointercancel', () => {
        this.#sparkHoverRatioX = null;
        this._sembunyikanHoverSparkline();
      });
    }

    // Tombol Simpan Sesi
    this._pasangEvent(this.btnSimpanSesi, 'click', () => {
      const snapshot = this.#lastSnapshot;
      const kendaraanLewat = Number(snapshot?.total_kendaraan_selesai || 0);
      const durasi = Number(snapshot?.waktuSimulasi || 0);
      if (!kendaraanLewat || kendaraanLewat < 5 || durasi <= 0) {
        this.tampilkanToast('Minimal 5 kendaraan harus melewati persimpangan sebelum sesi dapat disimpan.', 'peringatan');
        return;
      }
      if (typeof this.opsi.onSimpanSesi === 'function') {
        this.opsi.onSimpanSesi();
      } else {
        this.tampilkanToast('Sesi berhasil disimpan', 'sukses');
      }
    });

    // Event delegation untuk tombol detail log darurat pada tabel riwayat
    const wadahDelegasi = this.bagianRiwayat || document;
    this._pasangEvent(wadahDelegasi, 'click', (event) => {
      const targetEl = event.target instanceof Element ? event.target : null;
      const tombolDetail = targetEl?.closest('.btn-detail-darurat');
      if (!tombolDetail) return;

      event.preventDefault();
      this._toggleLaciDetailDarurat(tombolDetail);
    });

    // Filter mode panel master (Semua / Statis / Siklus / Bobot)
    for (const tombol of this._filterModeBtnList) {
      this._pasangEvent(tombol, 'click', () => {
        const filter = String(tombol.dataset.filterMode || 'semua').toLowerCase();
        if (filter === this.#filterMode) return;
        this.#filterMode = filter;
        this._sinkronkanTombolFilterMode();
        const daftarCocok = this.#daftarSesi.filter((s) => this.#sesiCocokFilterMode(s));
        this._pilihSesiRiwayat(daftarCocok[0] || null, { filterBerubah: true });
      });
    }

    // 3 Tab di dalam Inspektor Detail Sesi Terpilih
    for (const tombol of this.detailTabBtnList) {
      this._pasangEvent(tombol, 'click', () => {
        const tab = String(tombol.dataset.detailTab || 'performa').toLowerCase();
        this._setTabDetail(tab);
      });
    }
  }

  /**
   * Handler navigasi roda gulir (wheel) untuk transisi overlap.
   */
  _handleWheelNav(e) {
    if (this._sedangTransisiHalaman) return;
    const delta = e.deltaY;
    if (!this._halamanEvaluasiAktif) {
      if (delta > 12) {
        e.preventDefault();
        this.bukaHalamanEvaluasi();
      }
    } else {
      const panel = document.getElementById('bagian-riwayat');
      if (panel && panel.scrollTop <= 2 && delta < -12) {
        e.preventDefault();
        this.tutupHalamanEvaluasi();
      }
    }
  }

  /**
   * Handler navigasi sentuh (touch) untuk transisi overlap.
   */
  _handleTouchNav(e) {
    if (this._sedangTransisiHalaman) return;
    const touch = e.touches[0];
    if (!touch) return;
    const deltaY = this._touchStartY - touch.clientY;
    if (!this._halamanEvaluasiAktif) {
      if (deltaY > 35) {
        e.preventDefault();
        this.bukaHalamanEvaluasi();
      }
    } else {
      const panel = document.getElementById('bagian-riwayat');
      if (panel && panel.scrollTop <= 2 && deltaY < -35) {
        e.preventDefault();
        this.tutupHalamanEvaluasi();
      }
    }
  }

  /**
   * Handler navigasi keyboard untuk transisi overlap.
   */
  _handleKeyNav(e) {
    if (this._sedangTransisiHalaman) return;
    if (!this._halamanEvaluasiAktif) {
      if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault();
        this.bukaHalamanEvaluasi();
      }
    } else {
      if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        const panel = document.getElementById('bagian-riwayat');
        if (panel && panel.scrollTop <= 2) {
          e.preventDefault();
          this.tutupHalamanEvaluasi();
        }
      }
    }
  }

  /**
   * Membuka halaman evaluasi (overlap sheet meluncur ke atas).
   */
  bukaHalamanEvaluasi() {
    if (this._sedangTransisiHalaman || this._halamanEvaluasiAktif) return;
    this._sedangTransisiHalaman = true;
    this._halamanEvaluasiAktif = true;

    const panel = document.getElementById('bagian-riwayat');
    if (panel) {
      panel.scrollTop = 0;
    }

    document.body.classList.add('evaluasi-aktif');
    this.#perbaruiIndikatorTabSkenario();

    // Siapkan kelas koreografi sebelum transisi sheet selesai
    // Zona atas (Bento): siap-koreografi-atas
    // Zona bawah (Master-Detail): siap-koreografi-bawah (tersembunyi sampai scroll)
    if (!this.#evaluasiSudahKoreografi) {
      const bagian = document.getElementById('bagian-riwayat');
      if (bagian) {
        bagian.classList.add('siap-koreografi-atas', 'siap-koreografi-bawah');
        bagian.classList.remove('koreografi-atas-jalan', 'koreografi-bawah-jalan');
      }
    }

    // Tunda animasi awal konten evaluasi 420ms agar meluncur bersamaan selesai transisi sheet
    if (!this._evaluasiSudahRenderPertama) {
      this._evaluasiSudahRenderPertama = true;
      setTimeout(() => {
        this._triggerEvaluasiReveal();
      }, 420);
    }

    // Pemicu koreografi zona atas (header + tab bar + 4 kartu Bento Grid)
    // 300ms setelah sheet mulai meluncur.
    if (!this.#evaluasiSudahKoreografi) {
      setTimeout(() => {
        this._jalankanKoreografiEvaluasi();
      }, 300);
    }

    try {
      setTimeout(() => {
        this._sedangTransisiHalaman = false;
      }, 820);
    } finally {
      // Jamin pembukaan kunci meski error
    }
  }

  /**
   * Menjalankan koreografi zona atas (Header + Tab Bar + 4 Kartu Bento Grid).
   * Master-Detail di zona bawah ditangani terpisah via IntersectionObserver saat scroll.
   */
  _jalankanKoreografiEvaluasi() {
    const bagian = document.getElementById('bagian-riwayat');
    if (!bagian) return;

    // Set state awal untuk zona atas & bawah
    bagian.classList.add('siap-koreografi-atas', 'siap-koreografi-bawah');
    bagian.classList.remove('koreografi-atas-jalan', 'koreografi-bawah-jalan');

    // Paksa donat progres ke posisi kosong 0% pada inisialisasi pertama (belum koreografi)
    if (!this.#evaluasiSudahKoreografi) {
      const circleAwal = document.getElementById('eval-gauge-progress');
      if (circleAwal) {
        const rAwal = parseFloat(circleAwal.getAttribute('r')) || 66;
        const kelilingAwal = 2 * Math.PI * rAwal;
        circleAwal.style.strokeDasharray = String(kelilingAwal);
        circleAwal.style.strokeDashoffset = String(kelilingAwal);
        this._offsetDonatTerakhir = kelilingAwal;
      }
    }

    // Pemicu koreografi zona atas (Bento Grid)
    requestAnimationFrame(() => {
      bagian.classList.add('koreografi-atas-jalan');
    });

    // Jalankan seluruh elemen grafik + angka dalam satu master rAF loop pada timer 340ms
    setTimeout(() => {
      if (this.#daftarSesi.length === 0) {
        this._renderBentoEvaluasi();
        this._renderGrafikSkenario();
        return;
      }

      const bacaTarget = (el) => {
        if (!el?.dataset?.target) return null;
        const angka = parseFloat(el.dataset.target);
        return Number.isFinite(angka) ? angka : null;
      };

      const elJumlahSesi = document.getElementById('eval-jumlah-sesi');
      const elPersen = document.getElementById('eval-selisih-persen');
      const elGaugeTengah = document.getElementById('eval-persen-efisiensi');
      const elNilaiStatis = document.getElementById('eval-nilai-statis');
      const elNilaiSiklus = document.getElementById('eval-nilai-siklus');
      const elNilaiBobot = document.getElementById('eval-nilai-bobot');
      const elPenghematan = document.getElementById('eval-penghematan-per-kendaraan');
      const elGauge = document.getElementById('eval-gauge-progress');

      const targetJumlahSesi = bacaTarget(elJumlahSesi);
      const targetPersen = bacaTarget(elPersen);
      const targetGauge = bacaTarget(elGaugeTengah);
      const targetStatis = bacaTarget(elNilaiStatis);
      const targetSiklus = bacaTarget(elNilaiSiklus);
      const targetBobot = bacaTarget(elNilaiBobot);
      const targetPenghematan = bacaTarget(elPenghematan);

      // ---- KARTU 2: Kapasitas Lintas ----
      const elDeltaThr = document.getElementById('eval-delta-throughput');
      const elThrHero = document.getElementById('eval-throughput-responsif-nilai');
      const elThrStatisSub = document.getElementById('eval-throughput-statis-nilai');
      const elThrStatVal = document.getElementById('eval-throughput-statis');
      const elThrSiklusVal = document.getElementById('eval-throughput-siklus');
      const elThrBobotVal = document.getElementById('eval-throughput-bobot');
      const elBarThrStat = document.getElementById('isian-kapasitas-statis');
      const elBarThrSiklus = document.getElementById('isian-kapasitas-siklus');
      const elBarThrBobot = document.getElementById('isian-kapasitas-bobot');

      const targetDeltaThr = bacaTarget(elDeltaThr);
      const targetThrHero = bacaTarget(elThrHero);
      const targetThrStatisSub = bacaTarget(elThrStatisSub);
      const targetThrStatVal = bacaTarget(elThrStatVal);
      const targetThrSiklusVal = bacaTarget(elThrSiklusVal);
      const targetThrBobotVal = bacaTarget(elThrBobotVal);

      // ---- KARTU 3: Respons Darurat Ambulans ----
      const elDeltaRes = document.getElementById('eval-delta-respons');
      const elResHero = document.getElementById('eval-responsif-respons');
      const elResStatisSub = document.getElementById('eval-statis-respons');
      const elTundaStatis = document.getElementById('eval-tunda-statis');
      const elTundaSiklus = document.getElementById('eval-tunda-siklus');
      const elTundaBobot = document.getElementById('eval-tunda-bobot');
      const elBarResponsStat = document.getElementById('isian-respons-statis');
      const elBarResponsSiklus = document.getElementById('isian-respons-siklus');
      const elBarResponsBobot = document.getElementById('isian-respons-bobot');
      const elResponsRingkas = document.getElementById('eval-respons-ringkas');
      const elBarStatis = document.getElementById('eval-batang-statis');
      const elBarSiklus = document.getElementById('eval-batang-siklus');
      const elBarBobot = document.getElementById('eval-batang-bobot');

      const targetDeltaRes = bacaTarget(elDeltaRes);
      const targetResHero = bacaTarget(elResHero);
      const targetResStatisSub = bacaTarget(elResStatisSub);
      const targetTundaStatis = bacaTarget(elTundaStatis);
      const targetTundaSiklus = bacaTarget(elTundaSiklus);
      const targetTundaBobot = bacaTarget(elTundaBobot);
      const targetResponsRingkas = elResponsRingkas ? elResponsRingkas.dataset.teksTarget || '' : '';

      // ---- KARTU 4: Grafik Skenario ----
      const grafikContainer = document.getElementById('eval-grafik-skenario');
      const grafikNilaiEls = grafikContainer
        ? grafikContainer.querySelectorAll('.grafik-nilai-statis, .grafik-nilai-siklus, .grafik-nilai-bobot')
        : [];
      const grafikTargets = Array.from(grafikNilaiEls).map((el) => ({
        el,
        target: bacaTarget(el),
      }));

      const r = elGauge ? (parseFloat(elGauge.getAttribute('r')) || 66) : 66;
      const keliling = 2 * Math.PI * r;
      const offsetAwalDonat = this._offsetDonatTerakhir ?? keliling;
      const gaugeNilai = targetGauge !== null ? Math.max(0, Math.min(100, targetGauge)) : 0;
      const offsetAkhirDonat = keliling - (gaugeNilai / 100) * keliling;

      // Batang Kartu 1 & Kartu 2: mulai dari nol pada initial load
      const maksAwt = Math.max(targetStatis || 0, targetSiklus || 0, targetBobot || 0, 1);
      const tStatis = targetStatis !== null && targetStatis > 0 ? Math.max(14, Math.round((targetStatis / maksAwt) * 120)) : 6;
      const tSiklus = targetSiklus !== null && targetSiklus > 0 ? Math.max(14, Math.round((targetSiklus / maksAwt) * 120)) : 6;
      const tBobot = targetBobot !== null && targetBobot > 0 ? Math.max(14, Math.round((targetBobot / maksAwt) * 120)) : 6;
      const maksTp = Math.max(targetThrStatVal || 0, targetThrSiklusVal || 0, targetThrBobotVal || 0, 1);
      const persenThrStatis = targetThrStatVal !== null && targetThrStatVal > 0 ? Math.max(8, Math.round((targetThrStatVal / maksTp) * 100)) : 0;
      const persenThrSiklus = targetThrSiklusVal !== null && targetThrSiklusVal > 0 ? Math.max(8, Math.round((targetThrSiklusVal / maksTp) * 100)) : 0;
      const persenThrBobot = targetThrBobotVal !== null && targetThrBobotVal > 0 ? Math.max(8, Math.round((targetThrBobotVal / maksTp) * 100)) : 0;

      this.#tinggiBarStatisTerakhir = 6;
      this.#tinggiBarSiklusTerakhir = 6;
      this.#tinggiBarBobotTerakhir = 6;
      this.#lebarBarThrStatisTerakhir = 0;
      this.#lebarBarThrSiklusTerakhir = 0;
      this.#lebarBarThrBobotTerakhir = 0;
      this.#lebarBarResStatisTerakhir = 0;
      this.#lebarBarResSiklusTerakhir = 0;
      this.#lebarBarResBobotTerakhir = 0;

      const formatDtk = (v) => `${Math.abs(v).toFixed(2).replace('.', ',')} dtk`;

      const daftarCallback = [];

      // Angka Kartu 1 (mulai dari 0)
      if (elJumlahSesi && targetJumlahSesi !== null) {
        daftarCallback.push((e) => {
          elJumlahSesi.textContent = Math.floor(e * targetJumlahSesi) + ' Sesi Terkalibrasi';
        });
      }
      if (elPersen && targetPersen !== null) {
        const prefixPersen = elPersen.classList.contains('efisiensi-cepat') ? '-' : '+';
        daftarCallback.push((e) => {
          const v = Math.abs(targetPersen) * e;
          elPersen.textContent = prefixPersen + v.toFixed(1).replace('.', ',') + '%';
        });
      }
      if (elGaugeTengah && targetGauge !== null) {
        daftarCallback.push((e) => {
          const v = targetGauge * e;
          elGaugeTengah.textContent = v.toFixed(1).replace('.', ',') + '%';
        });
      }
      if (elNilaiStatis && targetStatis !== null) {
        daftarCallback.push((e) => {
          elNilaiStatis.textContent = formatDtk(targetStatis * e);
        });
      }
      if (elNilaiSiklus && targetSiklus !== null) {
        daftarCallback.push((e) => {
          elNilaiSiklus.textContent = formatDtk(targetSiklus * e);
        });
      }
      if (elNilaiBobot && targetBobot !== null) {
        daftarCallback.push((e) => {
          elNilaiBobot.textContent = formatDtk(targetBobot * e);
        });
      }
      if (elPenghematan && targetPenghematan !== null) {
        daftarCallback.push((e) => {
          const v = targetPenghematan * e;
          elPenghematan.textContent = v.toFixed(2).replace('.', ',') + ' dtk';
        });
      }

      // Angka Kartu 2
      if (elDeltaThr && targetDeltaThr !== null) {
        daftarCallback.push((e) => {
          const v = targetDeltaThr * e;
          elDeltaThr.textContent = (v >= 0 ? '+' : '') + v.toFixed(1).replace('.', ',') + '%';
        });
      }
      if (elThrHero && targetThrHero !== null) {
        daftarCallback.push((e) => {
          elThrHero.textContent = (targetThrHero * e).toFixed(1).replace('.', ',');
        });
      }
      if (elThrStatisSub && targetThrStatisSub !== null) {
        daftarCallback.push((e) => {
          elThrStatisSub.textContent = (targetThrStatisSub * e).toFixed(1).replace('.', ',');
        });
      }
      if (elThrStatVal && targetThrStatVal !== null) {
        daftarCallback.push((e) => {
          elThrStatVal.textContent = (targetThrStatVal * e).toFixed(1).replace('.', ',') + ' kend/mnt';
        });
      }
      if (elThrSiklusVal && targetThrSiklusVal !== null) {
        daftarCallback.push((e) => {
          elThrSiklusVal.textContent = (targetThrSiklusVal * e).toFixed(1).replace('.', ',') + ' kend/mnt';
        });
      }
      if (elThrBobotVal && targetThrBobotVal !== null) {
        daftarCallback.push((e) => {
          elThrBobotVal.textContent = (targetThrBobotVal * e).toFixed(1).replace('.', ',') + ' kend/mnt';
        });
      }

      // Angka Kartu 3
      if (elDeltaRes && targetDeltaRes !== null) {
        daftarCallback.push((e) => {
          const v = targetDeltaRes * e;
          elDeltaRes.textContent = (v >= 0 ? '+' : '') + v.toFixed(1).replace('.', ',') + '%';
        });
      }
      if (elResHero && targetResHero !== null) {
        daftarCallback.push((e) => {
          elResHero.textContent = (targetResHero * e).toFixed(2).replace('.', ',');
        });
      }
      if (elResStatisSub && targetResStatisSub !== null) {
        daftarCallback.push((e) => {
          elResStatisSub.textContent = (targetResStatisSub * e).toFixed(2).replace('.', ',');
        });
      }
      if (elTundaStatis && targetTundaStatis !== null) {
        daftarCallback.push((e) => {
          elTundaStatis.textContent = (targetTundaStatis * e).toFixed(2).replace('.', ',') + ' dtk';
        });
      }
      if (elTundaSiklus && targetTundaSiklus !== null) {
        daftarCallback.push((e) => {
          elTundaSiklus.textContent = (targetTundaSiklus * e).toFixed(2).replace('.', ',') + ' dtk';
        });
      }
      if (elTundaBobot && targetTundaBobot !== null) {
        daftarCallback.push((e) => {
          elTundaBobot.textContent = (targetTundaBobot * e).toFixed(2).replace('.', ',') + ' dtk';
        });
      }

      // Batang horizontal Kartu 3 (respons ambulans)
      const maksRes = Math.max(targetTundaStatis || 0, targetTundaSiklus || 0, targetTundaBobot || 0, 1);
      const persenResStatis = targetTundaStatis !== null && targetTundaStatis > 0 ? Math.max(8, Math.round((targetTundaStatis / maksRes) * 100)) : 0;
      const persenResSiklus = targetTundaSiklus !== null && targetTundaSiklus > 0 ? Math.max(8, Math.round((targetTundaSiklus / maksRes) * 100)) : 0;
      const persenResBobot = targetTundaBobot !== null && targetTundaBobot > 0 ? Math.max(8, Math.round((targetTundaBobot / maksRes) * 100)) : 0;
      if (elBarResponsStat) {
        daftarCallback.push((e) => { elBarResponsStat.style.width = (0 + persenResStatis * e) + '%'; });
      }
      if (elBarResponsSiklus) {
        daftarCallback.push((e) => { elBarResponsSiklus.style.width = (0 + persenResSiklus * e) + '%'; });
      }
      if (elBarResponsBobot) {
        daftarCallback.push((e) => { elBarResponsBobot.style.width = (0 + persenResBobot * e) + '%'; });
      }

      // Angka Kartu 4 (mulai dari 0)
      for (const { el, target } of grafikTargets) {
        if (target === null || !Number.isFinite(target)) continue;
        daftarCallback.push((e) => {
          el.textContent = (target * e).toFixed(1).replace('.', ',');
        });
      }

      // Busur donat (mulai dari 0% = offset keliling)
      if (elGauge) {
        daftarCallback.push((e) => {
          const offset = offsetAwalDonat + (offsetAkhirDonat - offsetAwalDonat) * e;
          elGauge.style.strokeDashoffset = String(offset);
          elGauge.setAttribute('stroke-dashoffset', String(offset));
          this._offsetDonatTerakhir = offset;
        });
      }

      // Batang vertikal Kartu 1
      if (elBarStatis) {
        daftarCallback.push((e) => {
          elBarStatis.style.height = (6 + (tStatis - 6) * e) + 'px';
        });
      }
      if (elBarSiklus) {
        daftarCallback.push((e) => {
          elBarSiklus.style.height = (6 + (tSiklus - 6) * e) + 'px';
        });
      }
      if (elBarBobot) {
        daftarCallback.push((e) => {
          elBarBobot.style.height = (6 + (tBobot - 6) * e) + 'px';
        });
      }

      // Batang horizontal Kartu 2
      if (elBarThrStat) {
        daftarCallback.push((e) => {
          elBarThrStat.style.width = (0 + persenThrStatis * e) + '%';
        });
      }
      if (elBarThrSiklus) {
        daftarCallback.push((e) => {
          elBarThrSiklus.style.width = (0 + persenThrSiklus * e) + '%';
        });
      }
      if (elBarThrBobot) {
        daftarCallback.push((e) => {
          elBarThrBobot.style.width = (0 + persenThrBobot * e) + '%';
        });
      }

      this.#jalankanAnimasiSerentakBento(1300, (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2), daftarCallback);

      // Set akhiran statis setelah loop selesai (last frame cb already sets to 1)
      if (elJumlahSesi && targetJumlahSesi !== null) elJumlahSesi.dataset.nilaiTerakhir = String(targetJumlahSesi);
      if (elPersen && targetPersen !== null) elPersen.dataset.nilaiTerakhir = String(-targetPersen);
      if (elGaugeTengah && targetGauge !== null) elGaugeTengah.dataset.nilaiTerakhir = String(targetGauge);
      if (elNilaiStatis && targetStatis !== null) elNilaiStatis.dataset.nilaiTerakhir = String(targetStatis);
      if (elNilaiSiklus && targetSiklus !== null) elNilaiSiklus.dataset.nilaiTerakhir = String(targetSiklus);
      if (elNilaiBobot && targetBobot !== null) elNilaiBobot.dataset.nilaiTerakhir = String(targetBobot);
      if (elPenghematan && targetPenghematan !== null) elPenghematan.dataset.nilaiTerakhir = String(targetPenghematan);
    }, 340); // Sinkron dengan CSS transition-delay: 340ms

    // Mark koreografi atas selesai
    setTimeout(() => {
      this.#evaluasiSudahKoreografi = true;
    }, 2000);

    // Pasang IntersectionObserver untuk Master-Detail (zona bawah)
    this._pasangObserverMasterDetail();
  }

  /**
   * Memasang IntersectionObserver untuk mengawasi .master-detail di dalam #bagian-riwayat.
   * Terpicu saat user scroll ke bawah, menjalankan koreografi-bawah + count-up angka.
   */
  _pasangObserverMasterDetail() {
    if (this._masterDetailObserver) return; // Sudah dipasang

    const wadah = document.getElementById('bagian-riwayat');
    const target = document.getElementById('riwayat-master-detail');
    if (!wadah || !target) return;

    this._masterDetailObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (
            entry.isIntersecting &&
            this._halamanEvaluasiAktif &&
            !this._masterDetailSudahKoreografi
          ) {
            this._masterDetailSudahKoreografi = true;
            this._jalankanKoreografiMasterDetail();
            this._masterDetailObserver.disconnect();
            this._masterDetailObserver = null;
            break;
          }
        }
      },
      { root: wadah, threshold: 0.18 }
    );

    this._masterDetailObserver.observe(target);
  }

  /**
   * Menjalankan koreografi zona bawah (Master-Detail: 2 kartu) + count-up angka metrik.
   */
  _jalankanKoreografiMasterDetail() {
    const bagian = document.getElementById('bagian-riwayat');
    if (!bagian) return;

    // Pemicu block card master-detail
    requestAnimationFrame(() => {
      bagian.classList.add('koreografi-bawah-jalan');
    });

    // Jalankan count-up angka Master-Detail setelah 340ms (hanya jika ada sesi)
    setTimeout(() => {
      const elJumlahRiwayat = document.getElementById('eval-jumlah-riwayat');
      if (this.#daftarSesi.length === 0 || !this.#sesiTerpilih) {
        if (elJumlahRiwayat) {
          elJumlahRiwayat.textContent = '0 sesi';
          elJumlahRiwayat.dataset.target = '0';
          delete elJumlahRiwayat.dataset.nilaiTerakhir;
        }
        this._renderDetailKosong();
        return;
      }

      const bacaTarget = (el) => {
        if (!el?.dataset?.target) return null;
        const angka = parseFloat(el.dataset.target);
        return Number.isFinite(angka) ? angka : null;
      };

      // Metrik di master-panel (kiri)
      const targetJumlahRiwayat = bacaTarget(elJumlahRiwayat);
      if (elJumlahRiwayat && targetJumlahRiwayat !== null && targetJumlahRiwayat > 0) {
        this.#animasikanAngkaDariNol(elJumlahRiwayat, targetJumlahRiwayat, {
          durasiMs: 1300, desimal: 0, awalan: '', akhiran: ' sesi'
        });
      }

      // Metrik di detail-panel (kanan)
      const elDetailDurasi = document.getElementById('detail-durasi');
      const elDetailAwt = document.getElementById('detail-awt');
      const elDetailThr = document.getElementById('detail-throughput');
      const elDetailAmb = document.getElementById('detail-ambulans-count');

      const targetDetailDurasi = bacaTarget(elDetailDurasi);
      const targetDetailAwt = bacaTarget(elDetailAwt);
      const targetDetailThr = bacaTarget(elDetailThr);
      const targetDetailAmb = bacaTarget(elDetailAmb);

      if (elDetailDurasi && targetDetailDurasi !== null) {
        this.#animasikanAngkaDariNol(elDetailDurasi, targetDetailDurasi, {
          durasiMs: 1300, desimal: 0, awalan: '', akhiran: '', formatWaktu: true
        });
      }
      if (elDetailAwt && targetDetailAwt !== null) {
        this.#animasikanAngkaDariNol(elDetailAwt, targetDetailAwt, {
          durasiMs: 1300, desimal: 2, awalan: '', akhiran: ' dtk'
        });
      }
      if (elDetailThr && targetDetailThr !== null) {
        this.#animasikanAngkaDariNol(elDetailThr, targetDetailThr, {
          durasiMs: 1300, desimal: 0, awalan: '', akhiran: ' kend'
        });
      }
      if (elDetailAmb && targetDetailAmb !== null) {
        this.#animasikanAngkaDariNol(elDetailAmb, targetDetailAmb, {
          durasiMs: 1300, desimal: 0, awalan: '', akhiran: ' unit'
        });
      }
    }, 340);
  }

  /**
   * Menutup halaman evaluasi (overlap sheet meluncur ke bawah).
   */
  tutupHalamanEvaluasi() {
    if (this._sedangTransisiHalaman || !this._halamanEvaluasiAktif) return;
    this._sedangTransisiHalaman = true;
    this._halamanEvaluasiAktif = false;

    document.body.classList.remove('evaluasi-aktif');

    try {
      setTimeout(() => {
        this._sedangTransisiHalaman = false;
      }, 820);
    } finally {
      // Jamin pembukaan kunci meski error
    }
  }

  /**
   * Memicu animasi staggered masuk konten evaluasi (dipanggil sekali setelah bukaHalamanEvaluasi).
   */
  _triggerEvaluasiReveal() {
    const bagian = document.getElementById('bagian-riwayat');
    if (!bagian) return;

    bagian.classList.add('sudah-terlihat');

    // Header & tombol filter skenario — ladder 35ms per item
    const header = bagian.querySelector('.header-bagian');
    const pilList = bagian.querySelectorAll('.pil-skenario');
    if (header) {
      header.classList.add('animasi-ladder');
      header.style.setProperty('--urutan', '0');
    }
    pilList.forEach((pil, i) => {
      pil.classList.add('animasi-ladder');
      pil.style.setProperty('--urutan', String(i + 1));
    });

    // Keempat kartu Bento Grid — gentle spring 0.58s, delay bertahap
    const kartuList = bagian.querySelectorAll('.bento-kartu');
    const delaiKartu = [40, 120, 200, 280];
    kartuList.forEach((kartu, i) => {
      kartu.classList.add('animasi-masuk');
      kartu.style.animationName = 'springMasukBento';
      kartu.style.animationDuration = '580ms';
      kartu.style.animationTimingFunction = 'cubic-bezier(0.22, 1.28, 0.36, 1)';
      kartu.style.animationFillMode = 'both';
      kartu.style.animationDelay = `${delaiKartu[i] ?? 280}ms`;
      kartu.style.setProperty('--urutan', String(i));
    });

    // Master-Detail reveal (akan di-handle oleh _awasiScrollRevealHistory)
    this._renderBentoEvaluasi();
    this._renderGrafikSkenario();
    this._renderMasterDaftar();
  }

  /**
   * Menyelaraskan tampilan awal seluruh elemen UI sesuai state bawaan.
   */
  _sinkronkanTampilanAwal() {
    if (this.state.sidebarTerbuka) {
      this.bukaSidebar({ fokus: false });
    } else {
      this.tutupSidebar();
    }

    this.setMode(this.state.mode, { pemicuCallback: false, instan: true });
    this.setStrategiResponsif(this.state.strategiResponsif, { pemicuCallback: false, animasiHint: false });
    this.setPreset(this.state.preset, { pemicuCallback: false });
    this._tampilkanToggleFase(this.state.eventAktif || 'kuliah_normal');
    this._perbaruiNilaiSliderPerLengan(
      this.state.spawnUtara,
      this.state.spawnTimur,
      this.state.spawnSelatan,
      this.state.spawnBarat
    );
    this._muatTampilanSliderLaju(this.state.lanjutanLajur);
    this.setKecepatan(this.state.kecepatan, { pemicuCallback: false });
    this.setStatusBerjalan(this.state.berjalan, { pemicuCallback: false });

    // Inisialisasi durasi hijau statis
    this._perbaruiDurasiHijauStatis(PengelolaUI.STATE_AWAL.durasiHijauStatis, false);

    // Kalibrasi pil preset durasi hijau setelah ukuran tombol terbaca (mengatasi panel yang sempat tersembunyi)
    requestAnimationFrame(() => {
      this._perbaruiPilPresetDurasi(PengelolaUI.STATE_AWAL.durasiHijauStatis);
    });

    requestAnimationFrame(() => {
      this._sinkronkanSemuaPill();
      this._sinkronkanTombolFilterMode();
      this._awasiIndikatorTabSkenario();
      this._perbaruiIndikatorTabBar();
      this._mulaiAnimasiMasukTab(null, 30, false);
    });

    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        this._sinkronkanSemuaPill();
        this._sinkronkanTombolFilterMode();
      });
    }
  }

  /* ========================================================================
     1. Buka / Tutup Sidebar Kanan Atas & Animasi Stagger
     ======================================================================== */

  bukaSidebar({ fokus = false } = {}) {
    this.state.sidebarTerbuka = true;

    if (this.sidebarKendali) {
      this.sidebarKendali.classList.remove('is-tertutup', 'is-collapsed');
      this.sidebarKendali.classList.add('is-open');
      this.sidebarKendali.setAttribute('aria-hidden', 'false');
      this.sidebarKendali.style.transform = '';
      this.sidebarKendali.style.opacity = '';
      this.sidebarKendali.classList.remove('sidebar-keluar');
    }

    if (this.tombolToggleSidebar) {
      this.tombolToggleSidebar.classList.add('is-hidden');
      this.tombolToggleSidebar.setAttribute('aria-expanded', 'true');
    }

    clearTimeout(this._timerTutupSidebar);
    this._timerTutupSidebar = setTimeout(() => {
      this._perbaruiIndikatorTabBar();
      this._mulaiAnimasiMasukTab(null, 30, true);
    }, 30);

    requestAnimationFrame(() => {
      this._sinkronkanSemuaPill();
      this._perbaruiIndikatorTabBar();
    });

    if (fokus && this.tombolTutupSidebar) {
      this.tombolTutupSidebar.focus();
    }
  }

  tutupSidebar() {
    this.state.sidebarTerbuka = false;

    clearTimeout(this._timerTutupSidebar);

    if (this.sidebarKendali) {
      this.sidebarKendali.classList.add('sidebar-keluar');
      this.sidebarKendali.classList.remove('is-open');
      this.sidebarKendali.setAttribute('aria-hidden', 'true');
    }

    if (this.tombolToggleSidebar) {
      this.tombolToggleSidebar.classList.remove('is-hidden');
      this.tombolToggleSidebar.setAttribute('aria-expanded', 'false');
    }

    this._timerTutupSidebar = setTimeout(() => {
      if (this.sidebarKendali) {
        this.sidebarKendali.classList.add('is-collapsed', 'is-tertutup');
        this.sidebarKendali.classList.remove('sidebar-keluar');
        this.sidebarKendali.style.transform = '';
        this.sidebarKendali.style.opacity = '';
      }
      this._batalAnimasiMasukTab();
    }, 250);
  }

  toggleSidebar() {
    if (this.state.sidebarTerbuka) {
      this.tutupSidebar();
    } else {
      this.bukaSidebar({ fokus: true });
    }
  }

  /* ========================================================================
     2. Sinkronisasi Mode, Preset, Slider Kepadatan, & Kecepatan
     ======================================================================== */

  /**
   * Mengatur mode pengendali lampu ('STATIS' atau 'RESPONSIF').
   *
   * @param {'STATIS'|'RESPONSIF'} mode
   * @param {Object} [opsi]
   * @param {boolean} [opsi.pemicuCallback=true]
   */
  setMode(mode, { pemicuCallback = true, instan = false } = {}) {
    const modeNorm = String(mode).toUpperCase() === 'RESPONSIF' ? 'RESPONSIF' : 'STATIS';
    const berubah = this.state.mode !== modeNorm;
    this.state.mode = modeNorm;

    for (const tombol of this.tombolModeList) {
      const aktif = String(tombol.dataset.mode || '').toUpperCase() === modeNorm;
      tombol.classList.toggle('is-aktif', aktif);
      tombol.setAttribute('aria-pressed', aktif ? 'true' : 'false');

      const radio = tombol.querySelector('input[type="radio"]');
      if (radio) {
        radio.checked = aktif;
      }

      if (aktif) {
        this._perbaruiIndikatorPilihan(tombol);
      }
    }

    if (this.badgeModeAktif) {
      const isResponsif = modeNorm === 'RESPONSIF';
      this.badgeModeAktif.textContent = isResponsif
        ? this._formatLabelMode('RESPONSIF', this.state.strategiResponsif)
        : 'Statis';
      this.badgeModeAktif.classList.toggle('mode-responsif', isResponsif);
      this.badgeModeAktif.classList.toggle('mode-statis', !isResponsif);
    }

    if (pemicuCallback && berubah && typeof this.opsi.onModeChange === 'function') {
      this.opsi.onModeChange(modeNorm);
    }

    if (berubah || instan) {
      this._aturVisibilitasPanelMode(modeNorm, { instan });
    }
  }

  /**
   * Mengatur strategi pengendali responsif ('SIKLUS' atau 'BOBOT').
   *
   * @param {'SIKLUS'|'BOBOT'} strategi
   * @param {Object} [opsi]
   * @param {boolean} [opsi.pemicuCallback=true]
   * @param {boolean} [opsi.animasiHint=true]
   */
  setStrategiResponsif(strategi, { pemicuCallback = true, animasiHint = true } = {}) {
    const strategiNorm = String(strategi || '').toUpperCase() === 'SIKLUS' ? 'SIKLUS' : 'BOBOT';
    const berubah = this.state.strategiResponsif !== strategiNorm;
    this.state.strategiResponsif = strategiNorm;

    for (const tombol of this.tombolStrategiList) {
      const aktif = String(tombol.dataset.strategi || '').toUpperCase() === strategiNorm;
      tombol.classList.toggle('is-aktif', aktif);
      tombol.setAttribute('aria-pressed', aktif ? 'true' : 'false');

      const radio = tombol.querySelector('input[type="radio"]');
      if (radio) {
        radio.checked = aktif;
      }

      if (aktif) {
        this._perbaruiIndikatorPilihan(tombol);
      }
    }

    if (this.hintStrategiResponsif) {
      this.hintStrategiResponsif.textContent =
        strategiNorm === 'SIKLUS'
          ? 'Giliran berurutan per siklus, durasi tetap adaptif.'
          : 'Prioritas lengan dengan akumulasi SMP tertinggi.';

      if (animasiHint && berubah && this.state.mode === 'RESPONSIF') {
        this.hintStrategiResponsif.classList.remove('is-hint-masuk');
        void this.hintStrategiResponsif.offsetWidth;
        this.hintStrategiResponsif.classList.add('is-hint-masuk');
      }
    }

    if (this.badgeModeAktif && this.state.mode === 'RESPONSIF') {
      this.badgeModeAktif.textContent = this._formatLabelMode('RESPONSIF', strategiNorm);
    }

    if (pemicuCallback && berubah && typeof this.opsi.onStrategiChange === 'function') {
      this.opsi.onStrategiChange(strategiNorm);
    }
  }

  /**
   * Menjalankan transisi tinggi viewport yang mulus (reuse pola blok Fase)
   * dan membersihkan style inline setelah selesai.
   */
  #morphTinggiViewport(wrapper, panelMasuk, startHeight, { instan = false, clipMargin = 0 } = {}) {
    if (!wrapper) return;

    const state = this.#morphState.get(wrapper);
    if (state?.onEnd) wrapper.removeEventListener('transitionend', state.onEnd);
    if (state?.timer) clearTimeout(state.timer);

    const bersihkan = () => {
      const aktifState = this.#morphState.get(wrapper);
      if (aktifState?.onEnd) wrapper.removeEventListener('transitionend', aktifState.onEnd);
      if (aktifState?.timer) clearTimeout(aktifState.timer);
      this.#morphState.delete(wrapper);
      wrapper.style.height = '';
      wrapper.style.overflow = '';
      wrapper.style.overflowClipMargin = '';
      wrapper.style.transition = '';
    };

    if (instan || !panelMasuk) {
      bersihkan();
      return;
    }

    const targetHeight = panelMasuk.offsetHeight;
    if (Math.abs(targetHeight - startHeight) <= 0.5) {
      bersihkan();
      return;
    }

    wrapper.style.transition = 'none';
    wrapper.style.height = `${startHeight}px`;
    wrapper.style.overflow = 'hidden';
    if (clipMargin > 0) {
      // Beri ruang ekstra agar kartu bawah tidak terpotong saat naik dari translateY(12px).
      wrapper.style.overflowClipMargin = `${clipMargin}px`;
      wrapper.style.overflow = 'clip';
    }
    void wrapper.offsetHeight;

    wrapper.style.transition = 'height 0.28s var(--ts-ease)';
    wrapper.style.height = `${targetHeight}px`;

    const onEnd = (e) => {
      if (e.target === wrapper && e.propertyName === 'height') {
        bersihkan();
      }
    };
    wrapper.addEventListener('transitionend', onEnd);
    const timer = setTimeout(bersihkan, 340);
    this.#morphState.set(wrapper, { onEnd, timer });
  }

  /**
   * Mengatur visibilitas dan animasi masuk spring antara panel
   * Durasi Hijau Statis dan Strategi Responsif (keluar instan 0ms)
   * dengan transisi tinggi viewport yang seragam dengan blok Fase.
   *
   * @param {'STATIS'|'RESPONSIF'} mode
   * @param {Object} [opsi]
   * @param {boolean} [opsi.instan=false]
   */
  _aturVisibilitasPanelMode(mode, { instan = false } = {}) {
    const wrapper = this.wadahPanelMode;

    if (this.#timerTransisiPanelMode) {
      clearTimeout(this.#timerTransisiPanelMode);
      this.#timerTransisiPanelMode = null;
    }

    const panelStatis = this.grupDurasiHijauStatis;
    const panelResponsif = this.grupStrategiResponsif;
    const masukStatis = mode === 'STATIS';
    const panelMasuk = masukStatis ? panelStatis : panelResponsif;
    const panelKeluar = masukStatis ? panelResponsif : panelStatis;
    const gerakDikurangi = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const skipAnimasi = Boolean(instan || gerakDikurangi);
    const startHeight = wrapper && !skipAnimasi ? wrapper.getBoundingClientRect().height : 0;

    if (panelKeluar) {
      panelKeluar.classList.remove('is-active', 'is-instan');
      panelKeluar.dataset.visible = 'false';
      panelKeluar.setAttribute('inert', '');
      panelKeluar.setAttribute('aria-hidden', 'true');
    }

    if (panelMasuk) {
      panelMasuk.classList.toggle('is-instan', skipAnimasi);
      if (!skipAnimasi) {
        panelMasuk.classList.remove('is-active');
        void panelMasuk.offsetWidth;
      }
      panelMasuk.classList.add('is-active');
      panelMasuk.dataset.visible = 'true';
      panelMasuk.removeAttribute('inert');
      panelMasuk.setAttribute('aria-hidden', 'false');
    }

    this.#morphTinggiViewport(wrapper, panelMasuk, startHeight, { instan: skipAnimasi });

    requestAnimationFrame(() => {
      if (masukStatis) {
        this._perbaruiPilPresetDurasi(this.state.durasiHijauStatis);
      } else {
        const aktif = this.tombolStrategiList.find(
          (t) => String(t.dataset.strategi || '').toUpperCase() === this.state.strategiResponsif
        );
        if (aktif) this._perbaruiIndikatorPilihan(aktif);
      }
    });
  }

  /**
   * Memperbarui durasi hijau Statis dari interaksi slider atau tombol preset.
   * Memperbarui label angka, status aktif tombol preset, serta mesin simulasi.
   *
   * @param {number} nilai
   * @param {boolean} tandaiAktifPreset - Jika true, tandai tombol preset yang cocok sebagai aktif.
   */
  _perbaruiDurasiHijauStatis(nilai, tandaiAktifPreset) {
    const detik = Math.max(6, Math.min(30, Math.round(Number(nilai) || 15)));
    this.state.durasiHijauStatis = detik;

    if (this.labelDurasiHijauStatis) {
      this.labelDurasiHijauStatis.textContent = `${detik} dtk`;
    }
    if (this.sliderDurasiHijauStatis) {
      this.sliderDurasiHijauStatis.value = detik;
      this.sliderDurasiHijauStatis.style.setProperty(
        '--slider-pct',
        `${((detik - 6) / (30 - 6)) * 100}%`
      );
    }

    if (tandaiAktifPreset && this.tombolPresetDurasiList) {
      for (const tombol of this.tombolPresetDurasiList) {
        const aktif = Number(tombol.dataset.durasi) === detik;
        tombol.classList.toggle('is-aktif', aktif);
      }
    }

    // Panggil engine untuk force-update timer di kanvas (biar badge real-time tetap sinkron walaupun pause)
    const engine = this.#engine;
    if (engine && typeof engine.aturDurasiHijauStatis === 'function') {
      engine.aturDurasiHijauStatis(detik);
    }

    this._perbaruiPilPresetDurasi(detik);
  }

  /**
   * Menyimpan referensi SimulasiEngine agar kontrol UI (mis. durasi hijau Statis)
   * dapat memanggil metode mesin secara langsung.
   *
   * @param {Object|null} engine
   */
  setEngine(engine) {
    this.#engine = engine || null;
  }

  /**
   * Memperbarui posisi indikator pil preset durasi hijau sesuai nilai slider aktif.
   * Jika nilai slider mendarat tepat pada preset (20, 15, atau 10), pil ditampilkan
   * di bawah tombol preset yang cocok. Jika nilai kustom, pil disembunyikan.
   *
   * @param {number} nilai
   */
  _perbaruiPilPresetDurasi(nilai) {
    const presetNilai = [20, 15, 10];
    const aktif = this.tombolPresetDurasiList.find(
      (t) => Number(t.dataset.durasi) === nilai
    );

    if (!this.pilPresetDurasi) return;

    if (!aktif) {
      this.pilPresetDurasi.classList.add('is-sembunyi');
      return;
    }

    this.pilPresetDurasi.classList.remove('is-sembunyi');

    const kontrol = aktif.closest('.segmented-control');
    if (!kontrol) return;

    const lebarTombol = aktif.offsetWidth;
    const kiriTombol = aktif.offsetLeft;
    const gayaKontrol = window.getComputedStyle(kontrol);
    const paddingKiri = parseFloat(gayaKontrol.paddingLeft) || 4;

    if (lebarTombol > 0) {
      this.pilPresetDurasi.style.width = `${lebarTombol}px`;
      this.pilPresetDurasi.style.transform = `translateX(${kiriTombol - paddingKiri}px)`;
    }

    // Tandai tombol preset aktif sesuai nilai slider
    for (const tombol of this.tombolPresetDurasiList) {
      const isAktif = Number(tombol.dataset.durasi) === nilai;
      tombol.classList.toggle('is-aktif', isAktif);
    }
  }

  /**
   * Menerapkan preset kepadatan dan menyelaraskan nilai slider per lengan.
   *
   * @param {'KULIAH_NORMAL'|'WISUDA_DATANG'|'WISUDA_BUBAR'|'PKKMB_DATANG'|'PKKMB_BUBAR'|'GDEMANIK_DATANG'|'GDEMANIK_BUBAR'|'PEMBANGUNAN_MALAM'|'KUSTOM'} preset
   * @param {Object} [opsi]
   * @param {boolean} [opsi.pemicuCallback=true]
   */
  setPreset(preset, { pemicuCallback = true } = {}) {
    const kunci = String(preset || 'KULIAH_NORMAL').toUpperCase();
    this.state.preset = kunci;

    if (kunci !== 'KUSTOM') {
      this.state.presetTerakhir = kunci;
    }

    const eventId = PengelolaUI.MAP_PRESET_KE_EVENT[kunci];
    if (eventId && this.selectPreset && this.selectPreset.value !== eventId) {
      this.selectPreset.value = eventId;
    }

    const konfigurasi = PengelolaUI.PRESET_KEPADATAN[kunci];
    if (konfigurasi) {
      const arus = konfigurasi.arusPerJalur || {};

      // Perbarui semua nilai spawn per-lengan di state (tanpa animasi DOM 4 slider)
      this._perbaruiNilaiSliderPerLengan(
        Number.isFinite(arus.UTARA?.spawnRate) ? arus.UTARA.spawnRate : PengelolaUI.STATE_AWAL.spawnUtara,
        Number.isFinite(arus.TIMUR?.spawnRate) ? arus.TIMUR.spawnRate : PengelolaUI.STATE_AWAL.spawnTimur,
        Number.isFinite(arus.SELATAN?.spawnRate) ? arus.SELATAN.spawnRate : PengelolaUI.STATE_AWAL.spawnSelatan,
        Number.isFinite(arus.BARAT?.spawnRate) ? arus.BARAT.spawnRate : PengelolaUI.STATE_AWAL.spawnBarat
      );

      // Animate slider Laju Spawn dinamis ke nilai lengan yang sedang aktif
      const fmtSpawn = (v) => `${v.toFixed(2)}/dtk`;
      this.animasikanSliderKe(
        this.sliderSpawnLaju,
        this._bacaSpawnPerLengan(this.state.lanjutanLajur),
        { formatLabelFn: fmtSpawn }
      );

      // Salin komposisi & arah belok per-lengan dari preset (salinan baru per lengan, tidak dibagi referensi)
      for (const jalan of ['BARAT', 'TIMUR', 'UTARA', 'SELATAN']) {
        const dataJalan = arus[jalan];
        if (dataJalan && dataJalan.distribusiKendaraan) {
          this.#komposisiPerLengan[jalan] = {
            motor: Number.isFinite(dataJalan.distribusiKendaraan.MOTOR)
              ? dataJalan.distribusiKendaraan.MOTOR
              : 70,
            mobil: Number.isFinite(dataJalan.distribusiKendaraan.MOBIL)
              ? dataJalan.distribusiKendaraan.MOBIL
              : 25,
            truk: Number.isFinite(dataJalan.distribusiKendaraan.TRUK)
              ? dataJalan.distribusiKendaraan.TRUK
              : 5,
          };
        }
        if (dataJalan && dataJalan.distribusiArah) {
          this.#arahBelokPerLengan[jalan] = {
            lurus: Number.isFinite(dataJalan.distribusiArah.LURUS)
              ? dataJalan.distribusiArah.LURUS
              : 60,
            kiri: Number.isFinite(dataJalan.distribusiArah.BELOK_KIRI)
              ? dataJalan.distribusiArah.BELOK_KIRI
              : 20,
            kanan: Number.isFinite(dataJalan.distribusiArah.BELOK_KANAN)
              ? dataJalan.distribusiArah.BELOK_KANAN
              : 20,
          };
        }
      }

      // Muat ulang tampilan slider panel lanjutan untuk lengan yang sedang aktif
      this._muatTampilanPanelLanjutan(this.state.lanjutanLajur);

      if (pemicuCallback && typeof this.opsi.onSpawnRateChange === 'function') {
        this.opsi.onSpawnRateChange({
          utara: this.state.spawnUtara,
          timur: this.state.spawnTimur,
          selatan: this.state.spawnSelatan,
          barat: this.state.spawnBarat,
          preset: this.state.preset,
        });
      }
    }
  }

  /**
   * Memilih event utama (wisuda, pkkmb, gdemanik, dll.) dan fase (KEDATANGAN / BUBARAN),
   * lalu menerapkan preset lengkap yang terkombinasi ke seluruh slider dan mesin simulasi.
   *
   * @param {'kuliah_normal'|'wisuda'|'pkkmb'|'gdemanik'|'pembangunan_malam'|'kustom'} eventId
   * @param {'KEDATANGAN'|'BUBARAN'} [fase='KEDATANGAN']
   */
  setEventDanFase(eventId, fase = 'KEDATANGAN') {
    this.state.eventAktif = eventId;
    this.state.fase = fase;

    // Tampilkan toggle fase hanya untuk event yang memiliki kedua fase
    this._tampilkanToggleFase(eventId);

    if (eventId === 'kustom') {
      this.state.preset = 'KUSTOM';
      if (this.selectPreset) this.selectPreset.value = 'kustom';
      this._tampilkanBarisTautanMikro(true);
      this._perbaruiTautanResetPreset();
      if (typeof this.opsi.onSpawnRateChange === 'function') {
        this.opsi.onSpawnRateChange({
          utara: this.state.spawnUtara,
          timur: this.state.spawnTimur,
          selatan: this.state.spawnSelatan,
          barat: this.state.spawnBarat,
          preset: this.state.preset,
        });
      }
      return;
    }

    const mapping = PengelolaUI.MAP_EVENT_KE_PRESET[eventId];
    if (!mapping) return;

    const presetKunci = mapping[fase];
    this.setPreset(presetKunci, { pemicuCallback: true });
    this._tampilkanBarisTautanMikro(false);
    this._perbaruiTautanResetPreset();

    // Sinkronkan radio fase agar UI mencerminkan state.fase
    for (const tombol of this.tombolFaseList) {
      const aktif = String(tombol.dataset.fase || '').toUpperCase() === this.state.fase;
      tombol.classList.toggle('is-aktif', aktif);
      tombol.setAttribute('aria-pressed', aktif ? 'true' : 'false');
      const radio = tombol.querySelector('input[type="radio"]');
      if (radio) radio.checked = aktif;
    }
  }

  /**
   * Mengubah fase (KEDATANGAN | BUBARAN) pada event aktif dan menerapkan preset gabungan.
   *
   * @param {'KEDATANGAN'|'BUBARAN'} faseBaru
   */
  setFase(faseBaru) {
    const fase = String(faseBaru || '').toUpperCase();
    if (fase !== 'KEDATANGAN' && fase !== 'BUBARAN') return;

    this.state.fase = fase;

    for (const tombol of this.tombolFaseList) {
      const aktif = String(tombol.dataset.fase || '').toUpperCase() === fase;
      tombol.classList.toggle('is-aktif', aktif);
      tombol.setAttribute('aria-pressed', aktif ? 'true' : 'false');
      const radio = tombol.querySelector('input[type="radio"]');
      if (radio) radio.checked = aktif;
      if (aktif) this._perbaruiIndikatorPilihan(tombol);
    }

    const mapping = PengelolaUI.MAP_EVENT_KE_PRESET[this.state.eventAktif];
    if (!mapping) return;

    this.setPreset(mapping[fase], { pemicuCallback: true });
  }

  /**
   * Menampilkan atau menyembunyikan toggle fase Kedatangan | Bubaran tergantung event aktif.
   *
   * @param {string} eventId
   */
  _perbaruiVisibilitasFase(eventId) {
    if (!this.wrapperFase) return;
    const tampilkan =
      eventId === 'wisuda' || eventId === 'pkkmb' || eventId === 'gdemanik';
    this.wrapperFase.classList.toggle('aktif', tampilkan);
  }

  /**
   * Alias kompatibilitas untuk `_perbaruiVisibilitasFase`.
   *
   * @param {string} eventId
   */
  _tampilkanToggleFase(eventId) {
    this._perbaruiVisibilitasFase(eventId);
  }

  /**
   * Memperbarui posisi slider dan teks label angka per lengan (format 2 desimal).
   *
   * @param {number} nilaiUtara
   * @param {number} nilaiTimur
   * @param {number} nilaiSelatan
   * @param {number} nilaiBarat
   */
  _perbaruiNilaiSliderPerLengan(nilaiUtara, nilaiTimur, nilaiSelatan, nilaiBarat) {
    const utara =
      Number.isFinite(nilaiUtara) ? nilaiUtara : PengelolaUI.STATE_AWAL.spawnUtara;
    const timur =
      Number.isFinite(nilaiTimur) ? nilaiTimur : PengelolaUI.STATE_AWAL.spawnTimur;
    const selatan =
      Number.isFinite(nilaiSelatan) ? nilaiSelatan : PengelolaUI.STATE_AWAL.spawnSelatan;
    const barat =
      Number.isFinite(nilaiBarat) ? nilaiBarat : PengelolaUI.STATE_AWAL.spawnBarat;

    this.state.spawnUtara = utara;
    this.state.spawnTimur = timur;
    this.state.spawnSelatan = selatan;
    this.state.spawnBarat = barat;

    // (4 slider spawn per-lengan diganti oleh 1 slider Laju Spawn dinamis;
    //  label-nya di-_muatTampilanSliderLaju saat lengan berganti.)
  }

  /**
   * Meng-animate sebuah input range ke nilai target secara mulus menggunakan requestAnimationFrame.
   * Jika animasi sebelumnya masih berjalan pada elemen yang sama, animasi lama dibatalkan dan
   * dilanjutkan mulus dari posisi terakhir. Drag manual pengguna (pointerdown) membatalkan animasi
   * aktif sehingga respons 100% instan.
   *
   * @param {HTMLInputElement} inputEl - Elemen input type="range".
   * @param {number} nilaiTarget - Nilai target (dicocokkan ke min/max elemen).
   * @param {Object} [opsi={}]
   * @param {number} [opsi.durasiMs=340] - Durasi animasi dalam milidetik.
   * @param {Function} [opsi.formatLabelFn] - Callback format teks label per nilai (nilai) => string.
   * @param {Function} [opsi.onUpdate] - Callback setiap frame dengan (inputEl, nilaiSaatIni).
   * @param {Function} [opsi.onSelesai] - Callback saat animasi selesai.
   * @returns {number} ID requestAnimationFrame yang sedang berjalan (atau null jika sudah selesai).
   */
  animasikanSliderKe(inputEl, nilaiTarget, { durasiMs = 340, formatLabelFn, onUpdate, onSelesai } = {}) {
    if (!(inputEl instanceof HTMLInputElement)) return null;

    // Simpan langkah asli sekali saja
    if (inputEl.dataset.origStep === undefined) {
      inputEl.dataset.origStep = inputEl.getAttribute('step') || '1';
    }

    // Batalkan animasi aktif pada elemen ini (jika ada)
    this.batalkanAnimasiSlider(inputEl);

    const min = Number(inputEl.min) || 0;
    const max = Number(inputEl.max) || 100;
    const target = Math.max(min, Math.min(max, Number.isFinite(nilaiTarget) ? nilaiTarget : min));
    const mulai = parseFloat(inputEl.value) || min;
    const waktuMulai = performance.now();

    // Browser tidak membulatkan posisi thumb selama animasi berlangsung
    inputEl.step = 'any';

    const langkah = () => {
      const sekarang = performance.now();
      const t = Math.min(1, (sekarang - waktuMulai) / durasiMs);
      const ease = 1 - Math.pow(1 - t, 3); // easeOutCubic
      const nilai = mulai + (target - mulai) * ease;

      inputEl.value = nilai;
      const pct = ((nilai - min) / (max - min)) * 100;
      inputEl.style.setProperty('--slider-pct', `${pct}%`);

      if (typeof formatLabelFn === 'function') {
        const elId = inputEl.id;
        const labelEl = document.getElementById(`val-${elId.replace('input-', '')}`);
        if (labelEl) labelEl.textContent = formatLabelFn(nilai);
      }

      if (typeof onUpdate === 'function') onUpdate(inputEl, nilai);

      if (t < 1) {
        const id = requestAnimationFrame(langkah);
        this.#rafSlider.set(inputEl, id);
      } else {
        inputEl.step = inputEl.dataset.origStep;
        inputEl.value = target;
        inputEl.style.setProperty('--slider-pct', `${((target - min) / (max - min)) * 100}%`);
        if (typeof formatLabelFn === 'function') {
          const elId = inputEl.id;
          const labelEl = document.getElementById(`val-${elId.replace('input-', '')}`);
          if (labelEl) labelEl.textContent = formatLabelFn(target);
        }
        if (typeof onUpdate === 'function') onUpdate(inputEl, target);
        this.#rafSlider.delete(inputEl);
        if (typeof onSelesai === 'function') onSelesai();
      }
    };

    const id = requestAnimationFrame(langkah);
    this.#rafSlider.set(inputEl, id);
    return id;
  }

  /**
   * Membatalkan animasi rAF yang sedang berjalan pada sebuah slider (jika ada),
   * mengembalikan step asli, dan memperbarui --slider-pct mengikuti posisi saat ini.
   *
   * @param {HTMLInputElement} inputEl
   */
  batalkanAnimasiSlider(inputEl) {
    if (!(inputEl instanceof HTMLInputElement)) return;
    const id = this.#rafSlider.get(inputEl);
    if (id !== undefined) {
      cancelAnimationFrame(id);
      this.#rafSlider.delete(inputEl);
    }
    if (inputEl.dataset.origStep !== undefined) {
      inputEl.step = inputEl.dataset.origStep;
    }
    const min = Number(inputEl.min) || 0;
    const max = Number(inputEl.max) || 100;
    const nilai = parseFloat(inputEl.value) || min;
    inputEl.style.setProperty('--slider-pct', `${((nilai - min) / (max - min)) * 100}%`);
  }

  /**
   * Meng-animate teks angka DOM menuju target menggunakan requestAnimationFrame.
   * Simpan rAF ID per elemen dan nilai terakhir di `el.dataset.nilaiTerakhir`.
   * Panggilan ulang sebelum selesai membatalkan rAF lama dan melanjutkan dari nilai tampil.
   *
   * @param {HTMLElement|null} el - Elemen DOM yang menampilkan angka.
   * @param {number|null} nilaiTarget - Target numerik. null/NaN -> tampilkan '-' dan batalkan rAF.
   * @param {Object} [opsi={}]
   * @param {number} [opsi.durasiMs=400] - Durasi animasi.
   * @param {number} [opsi.desimal=1] - Jumlah desimal.
   * @param {string} [opsi.prefix=''] - Prefix ('+' / '-').
   * @param {string} [opsi.suffix=''] - Suffix (' dtk' / '%' / ' unit').
   * @param {Function} [opsi.formatFn] - Fungsi custom format(nilai, desimal) => string.
   * @param {Function} [opsi.onSelesai] - Callback saat selesai.
   * @returns {number|null} ID rAF atau null.
   */
  animasikanAngkaKe(el, nilaiTarget, { durasiMs = 400, desimal = 1, prefix = '', suffix = '', formatFn, onSelesai } = {}) {
    if (!el) return null;

    // Batalkan rAF aktif pada elemen ini
    const idLama = this.#rafAngka.get(el);
    if (idLama !== undefined) {
      cancelAnimationFrame(idLama);
      this.#rafAngka.delete(el);
    }

    // Target invalid -> tampilkan '-'
    if (nilaiTarget === null || nilaiTarget === undefined || !Number.isFinite(Number(nilaiTarget))) {
      el.textContent = '-';
      delete el.dataset.nilaiTerakhir;
      return null;
    }

    const target = Number(nilaiTarget);
    const mulaiTersimpan = Number(el.dataset.nilaiTerakhir);
    const mulai = Number.isFinite(mulaiTersimpan) ? mulaiTersimpan : target;
    const gerakDikurangi = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const waktuMulai = performance.now();

    const format = (v) => {
      if (typeof formatFn === 'function') return formatFn(v, desimal);
      let teks = this._formatAngka(v, desimal).replace('.', ',');
      const negatif = v < 0;
      const angkaSaja = teks.replace(/^-/, '');
      return (prefix || (negatif ? '-' : '')) + angkaSaja + suffix;
    };

    if (gerakDikurangi || Math.abs(target - mulai) < 0.0001 || durasiMs <= 0) {
      el.textContent = format(target);
      el.dataset.nilaiTerakhir = String(target);
      if (typeof onSelesai === 'function') onSelesai();
      return null;
    }

    const langkah = () => {
      const sekarang = performance.now();
      const t = Math.min(1, (sekarang - waktuMulai) / durasiMs);
      const ease = 1 - Math.pow(1 - t, 3); // easeOutCubic
      const nilai = mulai + (target - mulai) * ease;

      el.textContent = format(nilai);
      el.dataset.nilaiTerakhir = String(nilai);

      if (t < 1) {
        const id = requestAnimationFrame(langkah);
        this.#rafAngka.set(el, id);
      } else {
        el.textContent = format(target);
        el.dataset.nilaiTerakhir = String(target);
        this.#rafAngka.delete(el);
        if (typeof onSelesai === 'function') onSelesai();
      }
    };

    const id = requestAnimationFrame(langkah);
    this.#rafAngka.set(el, id);
    return id;
  }

  /**
   * Animasi increment angka dari 0 ke nilai target (khusus render pertama Evaluasi).
   * Kurva exponential ease-out (1 - (1-t)^3), durasi default 900ms.
   * Format id-ID (desimal koma), dukung awalan/akhiran, serta formatWaktu MM:SS.
   *
   * @param {HTMLElement|null} el
   * @param {number} nilaiAkhir
   * @param {Object} [opsi={}]
   * @param {number} [opsi.durasiMs=900]
   * @param {number} [opsi.desimal=1]
   * @param {string} [opsi.awalan='']
   * @param {string} [opsi.akhiran='']
   * @param {boolean} [opsi.formatWaktu=false]
   * @returns {number|null}
   */
  #animasikanAngkaDariNol(el, nilaiAkhir, { durasiMs = 1300, desimal = 1, awalan = '', akhiran = '', formatWaktu = false } = {}) {
    if (!el) return null;

    const idLama = this.#rafAngka.get(el);
    if (idLama !== undefined) {
      cancelAnimationFrame(idLama);
      this.#rafAngka.delete(el);
    }

    if (!Number.isFinite(nilaiAkhir)) {
      el.textContent = awalan + (formatWaktu ? '00:00' : '0'.padStart(desimal > 0 ? desimal + 1 : 1, '0')) + akhiran;
      return null;
    }

    const target = Number(nilaiAkhir);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const formatAkhir = (v) => {
        if (formatWaktu) {
          const totalDetik = Math.max(0, Math.round(v));
          const menit = Math.floor(totalDetik / 60).toString().padStart(2, '0');
          const detik = (totalDetik % 60).toString().padStart(2, '0');
          return awalan + menit + ':' + detik + akhiran;
        }
        const negatif = v < 0;
        const absVal = Math.abs(v);
        let teks = absVal.toFixed(desimal).replace('.', ',');
        if (desimal === 0) teks = teks.replace(/,00$/, '');
        const pref = awalan || (negatif ? '-' : '');
        return pref + teks + akhiran;
      };
      el.textContent = formatAkhir(target);
      el.dataset.nilaiTerakhir = String(target);
      return null;
    }

    const mulai = 0;
    const waktuMulai = performance.now();

    const format = (v) => {
      if (formatWaktu) {
        const totalDetik = Math.max(0, Math.round(v));
        const menit = Math.floor(totalDetik / 60).toString().padStart(2, '0');
        const detik = (totalDetik % 60).toString().padStart(2, '0');
        return awalan + menit + ':' + detik + akhiran;
      }
      const negatif = v < 0;
      const absVal = Math.abs(v);
      let teks = absVal.toFixed(desimal).replace('.', ',');
      if (desimal === 0) teks = teks.replace(/,00$/, '');
      const pref = awalan || (negatif ? '-' : '');
      return pref + teks + akhiran;
    };

    // Set awal ke nol sebelum animasi mulai
    el.textContent = format(0);

    const langkah = () => {
      const sekarang = performance.now();
      const t = Math.min(1, (sekarang - waktuMulai) / durasiMs);
      // Gentle ease-in-out: progress < 0.5 ? 2 * progress^2 : 1 - (-2*progress + 2)^2 / 2
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const nilai = mulai + (target - mulai) * ease;

      el.textContent = format(nilai);

      if (t < 1) {
        const id = requestAnimationFrame(langkah);
        this.#rafAngka.set(el, id);
      } else {
        el.textContent = format(target);
        this.#rafAngka.delete(el);
      }
    };

    const id = requestAnimationFrame(langkah);
    this.#rafAngka.set(el, id);
    return id;
  }

  /**
   * Meng-animate busur progres donat (SVG circle stroke-dashoffset) dari offsetAwal ke offsetAkhir
   * menggunakan requestAnimationFrame. Kurva ease-in-out lembut, durasi default 1300ms.
   * @param {SVGCircleElement|null} circle
   * @param {number} keliling - Keliling lingkaran (2 * PI * r).
   * @param {number} offsetAwal
   * @param {number} offsetAkhir
   * @param {number} [durasiMs=1300]
   * @param {Function} [fungsiEasing] - Fungsi easing menerima t (0..1) => ease (0..1).
   */
  #animasikanDonat(circle, keliling, offsetAwal, offsetAkhir, durasiMs = 1300, fungsiEasing) {
    if (!circle) return;
    const idLama = this.#rafDonat.get(circle);
    if (idLama !== undefined) {
      cancelAnimationFrame(idLama);
      this.#rafDonat.delete(circle);
    }

    const ease = fungsiEasing || ((t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2));
    const waktuMulai = performance.now();

    circle.style.strokeDasharray = String(keliling);

    const langkah = () => {
      const sekarang = performance.now();
      const t = Math.min(1, (sekarang - waktuMulai) / durasiMs);
      const e = ease(t);
      const offset = offsetAwal + (offsetAkhir - offsetAwal) * e;

      circle.style.strokeDashoffset = String(offset);
      this._offsetDonatTerakhir = offset;

      if (t < 1) {
        const id = requestAnimationFrame(langkah);
        this.#rafDonat.set(circle, id);
      } else {
        circle.style.strokeDashoffset = String(offsetAkhir);
        this.#rafDonat.delete(circle);
        this._offsetDonatTerakhir = offsetAkhir;
      }
    };

    const id = requestAnimationFrame(langkah);
    this.#rafDonat.set(circle, id);
    return id;
  }

  /**
   * Membatalkan animasi angka aktif pada elemen (jika ada).
   *
   * @param {HTMLElement} el
   */
  batalkanAnimasiAngka(el) {
    if (!el) return;
    const id = this.#rafAngka.get(el);
    if (id !== undefined) {
      cancelAnimationFrame(id);
      this.#rafAngka.delete(el);
    }
  }

  /**
   * Satu penggerak requestAnimationFrame terpadu untuk semua elemen grafik + angka
   * di Bento Grid (Kartu 1-4), sehingga semua elemen mulai & berhenti pada
   * milidetik yang sama. Menerima daftar callback `(progressEased, progressRaw) => void`
   * yang dijalankan setiap frame dengan nilai progress yang sama.
   *
   * @param {number} durasiMs
   * @param {Function} fungsiEasing - terima t (0..1) => ease (0..1)
   * @param {Array<Function>} daftarCallback
   */
  #jalankanAnimasiSerentakBento(durasiMs, fungsiEasing, daftarCallback) {
    if (this.#rafBento !== null) {
      cancelAnimationFrame(this.#rafBento);
      this.#rafBento = null;
    }
    if (!Array.isArray(daftarCallback) || daftarCallback.length === 0) return;

    const waktuMulai = performance.now();
    const ease = fungsiEasing || ((t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2));

    const langkah = () => {
      const sekarang = performance.now();
      let t = Math.min(1, (sekarang - waktuMulai) / durasiMs);
      const e = ease(t);

      for (const cb of daftarCallback) {
        if (typeof cb === 'function') cb(e, t);
      }

      if (t < 1) {
        this.#rafBento = requestAnimationFrame(langkah);
      } else {
        this.#rafBento = null;
        for (const cb of daftarCallback) {
          if (typeof cb === 'function') cb(1, 1);
        }
      }
    };

    this.#rafBento = requestAnimationFrame(langkah);
  }

  /**
   * Animate busur donat pada perpindahan tab skenario (650ms, ease-in-out gabung).
   * @param {number} offsetAwal
   * @param {number} offsetAkhir
   * @param {number} durasiMs
   */
  #jalankanDonatKe(offsetAwal, offsetAkhir, durasiMs) {
    const elGauge = document.getElementById('eval-gauge-progress');
    if (!elGauge) return;
    const r = parseFloat(elGauge.getAttribute('r')) || 66;
    const keliling = 2 * Math.PI * r;
    if (this.#rafDonatGauge !== null) {
      cancelAnimationFrame(this.#rafDonatGauge);
      this.#rafDonatGauge = null;
    }
    const gerakDikurangi = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (gerakDikurangi || durasiMs <= 0 || Math.abs(offsetAkhir - offsetAwal) < 0.01) {
      elGauge.style.strokeDashoffset = String(offsetAkhir);
      elGauge.setAttribute('stroke-dashoffset', String(offsetAkhir));
      this._offsetDonatTerakhir = offsetAkhir;
      return;
    }
    const startTime = performance.now();
    const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
    const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

    const frame = () => {
      const t = Math.min(1, (performance.now() - startTime) / durasiMs);
      const e = durasiMs === 650 ? easeOutCubic(t) : ease(t);
      const offset = offsetAwal + (offsetAkhir - offsetAwal) * e;
      elGauge.style.strokeDashoffset = String(offset);
      elGauge.setAttribute('stroke-dashoffset', String(offset));
      this._offsetDonatTerakhir = offset;
      if (t < 1) {
        this.#rafDonatGauge = requestAnimationFrame(frame);
      } else {
        this.#rafDonatGauge = null;
      }
    };
    this.#rafDonatGauge = requestAnimationFrame(frame);
  }

  /**
   * Animate batang vertikal Kartu 1 (Statis & Responsif) pada perpindahan tab skenario.
   * @param {HTMLElement|null} elStatis
   * @param {number} tinggiAwalStatis
   * @param {number} targetStatis
   * @param {HTMLElement|null} elResponsif
   * @param {number} tinggiAwalResp
   * @param {number} targetResp
   * @param {number} durasiMs
   */
  #jalankanBarKartu1(items, durasiMs) {
    if (this.#rafBarKartu1 !== null) {
      cancelAnimationFrame(this.#rafBarKartu1);
      this.#rafBarKartu1 = null;
    }
    const gerakDikurangi = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (gerakDikurangi || durasiMs <= 0) {
      for (const item of items) {
        if (item.el) item.el.style.height = item.target + 'px';
        if (typeof item.simpan === 'function') item.simpan(item.target);
      }
      return;
    }
    const startTime = performance.now();
    const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

    const frame = () => {
      const t = Math.min(1, (performance.now() - startTime) / durasiMs);
      const e = ease(t);
      for (const item of items) {
        if (item.el) {
          item.el.style.height = (item.awal + (item.target - item.awal) * e) + 'px';
        }
      }
      if (t < 1) {
        this.#rafBarKartu1 = requestAnimationFrame(frame);
      } else {
        this.#rafBarKartu1 = null;
        for (const item of items) {
          if (item.el && typeof item.simpan === 'function') {
            item.simpan(item.target);
          }
        }
      }
    };
    this.#rafBarKartu1 = requestAnimationFrame(frame);
  }

  #jalankanBarThr(items, durasiMs) {
    if (this.#rafBarThr !== null) {
      cancelAnimationFrame(this.#rafBarThr);
      this.#rafBarThr = null;
    }
    const gerakDikurangi = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (gerakDikurangi || durasiMs <= 0) {
      for (const item of items) {
        if (item.el) item.el.style.width = item.target + '%';
        if (typeof item.simpan === 'function') item.simpan(item.target);
      }
      return;
    }
    const startTime = performance.now();
    const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

    const frame = () => {
      const t = Math.min(1, (performance.now() - startTime) / durasiMs);
      const e = ease(t);
      for (const item of items) {
        if (item.el) {
          item.el.style.width = (item.awal + (item.target - item.awal) * e) + '%';
        }
      }
      if (t < 1) {
        this.#rafBarThr = requestAnimationFrame(frame);
      } else {
        this.#rafBarThr = null;
        for (const item of items) {
          if (item.el && typeof item.simpan === 'function') {
            item.simpan(item.target);
          }
        }
      }
    };
    this.#rafBarThr = requestAnimationFrame(frame);
  }

  /**
   * Animate batang skenario Kartu 4 (WAKTU TUNGGU RATA-RATA PER SKENARIO)
   * pada perpindahan tab skenario. Interpolasi tinggi dari nilai sebelumnya
   * ke nilai baru (atau 0 jika kolom tidak aktif di filter) sehingga tidak
   * hilang mendadak dalam satu frame.
   * @param {HTMLElement|null} elStatis
   * @param {number} tinggiAwalStatis
   * @param {number} targetStatis
   * @param {HTMLElement|null} elResponsif
   * @param {number} tinggiAwalResp
   * @param {number} targetResp
   * @param {string} kunciSkenario - kunci skenario untuk menyimpan posisi terakhir
   * @param {number} durasiMs
   */
  #jalankanBarSkenario(elStatis, tinggiAwalStatis, targetStatis, elResponsif, tinggiAwalResp, targetResp, kunciSkenario, durasiMs) {
    const startTime = performance.now();
    const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

    const frame = () => {
      const t = Math.min(1, (performance.now() - startTime) / durasiMs);
      const e = ease(t);
      if (elStatis) elStatis.style.height = (tinggiAwalStatis + (targetStatis - tinggiAwalStatis) * e) + 'px';
      if (elResponsif) elResponsif.style.height = (tinggiAwalResp + (targetResp - tinggiAwalResp) * e) + 'px';
      if (t < 1) {
        requestAnimationFrame(frame);
      } else {
        this.#tinggiBarSkenarioTerakhir.set(kunciSkenario, { statis: targetStatis, responsif: targetResp });
      }
    };
    frame();
  }

  /**
   * Menulis teks angka pada elemen label slider dengan menghormati atribut opsional `data-satuan`.
   *
   * @param {HTMLElement|null} labelEl
   * @param {number} angka
   */
  _tulisLabelAngka(labelEl, angka) {
    if (!labelEl) return;
    const satuan = labelEl.dataset.satuan || '';
    labelEl.textContent = `${angka.toFixed(2)}${satuan}`;
  }

  /**
   * Mengatur kecepatan simulasi (1x, 2x, 4x).
   *
   * @param {number} kecepatan
   * @param {Object} [opsi]
   * @param {boolean} [opsi.pemicuCallback=true]
   */
  setKecepatan(kecepatan, { pemicuCallback = true } = {}) {
    const nilai = Number(kecepatan) || 1;
    this.state.kecepatan = nilai;

    for (const tombol of this.tombolKecepatanList) {
      const nilaiTombol = Number(tombol.dataset.kecepatan ?? tombol.dataset.speed ?? 0);
      const aktif = nilaiTombol === nilai;
      tombol.classList.toggle('is-aktif', aktif);
      tombol.setAttribute('aria-pressed', aktif ? 'true' : 'false');

      const radio = tombol.querySelector('input[type="radio"]');
      if (radio) {
        radio.checked = aktif;
      }

      if (aktif) {
        this._perbaruiIndikatorPilihan(tombol);
      }
    }

    if (pemicuCallback && typeof this.opsi.onSpeedChange === 'function') {
      this.opsi.onSpeedChange(nilai);
    }
  }

  /* ========================================================================
     3. State Tombol Kendali (Mulai/Jeda) & Reset UI
     ======================================================================== */

  /**
   * Mengubah status berjalan/jeda simulasi beserta tampilan tombol `#btn-start-pause`.
   *
   * @param {boolean} berjalan
   * @param {Object} [opsi]
   * @param {boolean} [opsi.pemicuCallback=true]
   */
  setStatusBerjalan(berjalan, { pemicuCallback = true } = {}) {
    const aktif = Boolean(berjalan);
    this.state.berjalan = aktif;

    if (this.btnStartPause) {
      const labelTeks = aktif ? 'Jeda' : 'Mulai';
      this.btnStartPause.classList.toggle('is-berjalan', aktif);
      this.btnStartPause.setAttribute('aria-pressed', aktif ? 'true' : 'false');
      this.btnStartPause.dataset.status = aktif ? 'berjalan' : 'jeda';

      const wadahTeks =
        this.btnStartPause.querySelector('.btn-teks, span:not(.ikon)') || null;

      if (wadahTeks) {
        wadahTeks.textContent = labelTeks;
      } else {
        this.btnStartPause.textContent = labelTeks;
      }
    }

    if (pemicuCallback && typeof this.opsi.onStartPause === 'function') {
      this.opsi.onStartPause(aktif);
    }
  }

  toggleStartPause() {
    this.setStatusBerjalan(!this.state.berjalan);
  }

  /**
   * Mengembalikan seluruh kontrol UI & cooldown dispatser ke kondisi bawaan
   * (STATIS, NORMAL, 0.35, 1x) dan menampilkan notifikasi toast konfirmasi.
   */
  resetUI() {
    const awal = PengelolaUI.STATE_AWAL;

    this.setStatusBerjalan(false, { pemicuCallback: false });
    this.setMode(awal.mode, { pemicuCallback: false, instan: true });
    this.setStrategiResponsif(awal.strategiResponsif, { pemicuCallback: false, animasiHint: false });

    // Reset parameter per-lengan ke default (tidak dibagi referensi)
    for (const jalan of ['BARAT', 'TIMUR', 'UTARA', 'SELATAN']) {
      this.#komposisiPerLengan[jalan] = { motor: 70, mobil: 25, truk: 5 };
      this.#arahBelokPerLengan[jalan] = { lurus: 60, kiri: 20, kanan: 20 };
    }

    this.setEventDanFase(awal.eventAktif, awal.fase);
    this.setKecepatan(awal.kecepatan, { pemicuCallback: false });
    this.resetCooldownDarurat();

    // Bersihkan metadata & overlay hover grafik sparkline saat Reset
    this.#riwayatSparkMeta = [];
    this.#sparkDataAktif = [];
    this.#sparkWaktuSampelTerakhir = -1;
    this.#sparkHoverRatioX = null;
    this._sembunyikanHoverSparkline();
    if (this.kondisiSimpang) this.kondisiSimpang.textContent = '-';
    if (this.wadahSpark) this.wadahSpark.classList.remove('is-aktif-hover');

    // Animate slider Laju Spawn dinamis ke nilai default saat reset
    const fmtSpawn = (v) => `${v.toFixed(2)}/dtk`;
    this.animasikanSliderKe(this.sliderSpawnLaju, this._bacaSpawnPerLengan(this.state.lanjutanLajur), { formatLabelFn: fmtSpawn });

    requestAnimationFrame(() => {
      this._sinkronkanSemuaPill();
    });

    if (typeof this.opsi.onReset === 'function') {
      this.opsi.onReset();
    }

    this.tampilkanToast('Simulasi diatur ulang', 'info');
  }

  /**
   * Mengubah tab aktif (Kontrol | Arus) dalam sidebar.
   * @param {'kontrol'|'arus'} tab
   */
  setTabAktif(tab) {
    const valid = ['kontrol', 'arus'];
    const next = String(tab);
    if (!valid.includes(next)) return;

    const sidebar = this.sidebarKendali;
    const tabPanels = sidebar?.querySelector('.tab-panels');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Guard & Cancel: batalkan morph tinggi & listener transitionend dari perpindahan sebelumnya
    this._sedangGantiTab = true;
    clearTimeout(this._timerHeightTab);
    if (sidebar) {
      sidebar.removeEventListener('transitionend', this._tabMorphListener);
      sidebar.style.removeProperty('height');
      sidebar.style.removeProperty('transition');
    }
    if (tabPanels) tabPanels.style.overflow = '';

    const aktifSaatIni = this.tombolTabList.find((t) => t.classList.contains('is-aktif'))?.dataset.tab;
    if (next === aktifSaatIni) {
      this._sedangGantiTab = false;
      return;
    }

    // Ukur tinggi awal sebelum DOM pane diubah
    const tinggiAwal = sidebar ? sidebar.getBoundingClientRect().height : 0;

    // Pindahkan status aktif ke tombol & panel tujuan.
    for (const tombol of this.tombolTabList) {
      const aktif = tombol.dataset.tab === next;
      tombol.classList.toggle('is-aktif', aktif);
      tombol.setAttribute('aria-selected', aktif ? 'true' : 'false');
    }

    for (const panel of this.panelTabList) {
      const aktif = panel.id === `tab-${next}`;
      panel.classList.toggle('is-aktif', aktif);
      if (aktif && next === 'arus') {
        this._muatTampilanSliderLaju(this.state.lanjutanLajur);
        this._perbaruiTautanResetPreset();
      }
    }

    const selesaiMorph = () => {
      if (sidebar) {
        sidebar.style.removeProperty('height');
        sidebar.style.removeProperty('transition');
      }
      if (tabPanels) tabPanels.style.overflow = '';
      this._sedangGantiTab = false;
      this._timerHeightTab = null;
      this._tabMorphListener = null;
    };

    this._tabMorphListener = (event) => {
      if (event.target !== sidebar || event.propertyName !== 'height') return;
      selesaiMorph();
    };

    // Ukur tinggi target secara bersih (transition none, height auto) lalu clamp ke max-height
    if (!reduced && sidebar && tabPanels && tinggiAwal > 0) {
      sidebar.style.setProperty('transition', 'none', 'important');
      sidebar.style.setProperty('height', 'auto', 'important');
      void sidebar.offsetHeight;

      const tinggiTargetRaw = sidebar.getBoundingClientRect().height;

      const gaya = window.getComputedStyle(sidebar);
      const maks = parseFloat(gaya.maxHeight);
      const tinggiTarget = Number.isFinite(maks) ? Math.min(tinggiTargetRaw, maks) : tinggiTargetRaw;

      // Lewati morph jika selisih kecil (hindari reflow/kedipan sia-sia)
      if (Math.abs(tinggiTarget - tinggiAwal) < 2) {
        selesaiMorph();
      } else {
        sidebar.style.setProperty('height', tinggiAwal + 'px', 'important');
        void sidebar.offsetHeight;
        sidebar.style.removeProperty('transition');
        sidebar.style.setProperty('transition', 'height 320ms cubic-bezier(0.22, 1, 0.36, 1)', 'important');
        void sidebar.offsetHeight;
        sidebar.style.setProperty('height', tinggiTarget + 'px', 'important');

        if (tabPanels) tabPanels.style.overflow = 'hidden';

        sidebar.addEventListener('transitionend', this._tabMorphListener, { once: true });
        this._timerHeightTab = setTimeout(() => {
          this._tabMorphListener = null;
          selesaiMorph();
        }, 380);
      }
    } else {
      selesaiMorph();
    }

    // Stagger hanya pada pane BARU (transform + opacity saja)
    this._mulaiAnimasiMasukTab();

    requestAnimationFrame(() => {
      this._sinkronkanSemuaPill();
      this._perbaruiIndikatorTabBar();
    });
  }

  /**
   * Mengubah tab aktif telemetri (Performa | Jalur & Lampu | Armada & Darurat).
   * Update tombol aktif, ARIA, dan indikator garis biru secara sinkron,
   * sementara animasi masuk konten ditangani penuh oleh CSS @keyframes saat .is-aktif aktif.
   * @param {'performa'|'jalur'|'armada'} tab
   */
  _bersihkanAnimasiTabTelemetri() {
    const state = this._animasiTabTelemetriAktif;
    if (!state) return;
    if (state.timer) clearTimeout(state.timer);
    if (state.itemTerakhir && state.handler) {
      state.itemTerakhir.removeEventListener('animationend', state.handler);
    }
    state.panel.classList.remove('telemetri-tab-masuk');
    this._animasiTabTelemetriAktif = null;
  }

  _mulaiAnimasiTabTelemetri(panel, tab) {
    this._bersihkanAnimasiTabTelemetri();
    if (!panel || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const selectorTerakhir = {
      performa: '.grid-kpi .item-kpi:nth-child(4)',
      jalur: '.strip-efisiensi .item-efisiensi:nth-child(3)',
      armada: '.panel-armada-kiri',
    }[tab];
    void panel.offsetWidth;
    const itemTerakhir = selectorTerakhir ? panel.querySelector(selectorTerakhir) : null;
    panel.classList.add('telemetri-tab-masuk');

    const selesai = () => this._bersihkanAnimasiTabTelemetri();
    const handler = (event) => {
      if (event.target !== itemTerakhir || event.animationName !== 'telemetriTabMasukSpring') return;
      selesai();
    };
    if (itemTerakhir) itemTerakhir.addEventListener('animationend', handler);
    const timer = setTimeout(selesai, 650);
    this._animasiTabTelemetriAktif = { panel, itemTerakhir, handler, timer };
  }

  setTabTelemetriAktif(tab) {
    const valid = ['performa', 'jalur', 'armada'];
    const next = String(tab);
    if (!valid.includes(next)) return;

    const aktifSaatIni = this.tombolTabTelemetriList.find((t) =>
      t.classList.contains('is-aktif')
    )?.dataset.tab;
    if (next === aktifSaatIni) return;

    // Semua perubahan state dilakukan satu batch agar indikator & panel se frame.
    for (const tombol of this.tombolTabTelemetriList) {
      const aktif = tombol.dataset.tab === next;
      tombol.classList.toggle('is-aktif', aktif);
      tombol.setAttribute('aria-selected', aktif ? 'true' : 'false');
    }
    if (this.barTabTelemetri) {
      this.barTabTelemetri.setAttribute('data-tab-aktif', next);
    }
    let panelTujuan = null;
    for (const panel of this.panelTabTelemetriList) {
      const aktif = panel.id === `tab-${next}`;
      panel.classList.toggle('is-aktif', aktif);
      if (aktif) panelTujuan = panel;
    }
    this._mulaiAnimasiTabTelemetri(panelTujuan, next);
  }

  /**
   * Menggerakkan indikator garis bawah biru di tab bar ke tombol aktif.
   * Posisi diatur sepenuhnya oleh CSS grid 50/50 + :has() transform,
   * tanpa perhitungan inline offsetLeft/offsetWidth yang bentrok.
   */
  _perbaruiIndikatorTabBar() {
    const indikator = this.sidebarKendali?.querySelector('.tab-indikator');
    const aktif = this.tombolTabList.find((t) => t.classList.contains('is-aktif'));
    if (!indikator || !aktif) return;
    // CSS :has() di .tab-bar mengatur translateX(0%) / translateX(100%) sepenuhnya.
    // Tidak ada inline style.left / style.width / style.transform di sini.
  }

  /**
   * Memutar animasi stagger + spring pada blok kontrol dalam tab aktif.
   * Arah kanan-ke-kiri (translateX), jeda dihitung hanya dari elemen yang terlihat.
   * @param {HTMLElement|null} panel - Elemen .tab-panel yang aktif.
   * @param {number} jedaMulaiMs - Jeda awal sebelum animasi mulai (ms).
   * @param {boolean} inklusiFooter - Jika true, footer dijadikan urutan terakhir.
   */
  _mulaiAnimasiMasukTab(panel = null, jedaMulaiMs = 25, inklusiFooter = false) {
    const target = panel || this.sidebarKendali?.querySelector('.tab-panel.is-aktif');
    if (!target) return;

    this._batalAnimasiMasukTab();
    target.style.overflowX = 'hidden';

    const blok = Array.from(target.querySelectorAll('.grup-kontrol:not([hidden]), .segmented-control:not([hidden])'));
    const durasiTransform = 350;
    const durasiOpacity = 240;
    const jedaPerItem = 30;

    for (let i = 0; i < blok.length; i += 1) {
      const el = blok[i];
      const jeda = jedaMulaiMs + i * jedaPerItem;

      el.classList.remove('animasi-masuk-tab');
      el.style.animation = 'none';
      el.style.display = '';
      void el.offsetWidth; // reflow untuk reset animasi

      el.style.animation = `
        masukTabTransform ${durasiTransform}ms cubic-bezier(0.34, 1.12, 0.64, 1) ${jeda}ms both,
        masukTabOpacity ${durasiOpacity}ms cubic-bezier(0.22, 1, 0.36, 1) ${jeda}ms both
      `;
      el.style.animationFillMode = 'both';

      const hapus = () => {
        el.style.animation = '';
        el.classList.add('animasi-masuk-selesai');
      };
      clearTimeout(el._animasiTimer);
      el._animasiTimer = setTimeout(hapus, jeda + durasiTransform + 40);
    }

    if (inklusiFooter) {
      const footer = this.sidebarKendali?.querySelector('.grup-aksi-sidebar');
      if (footer) {
        const jedaFooter = jedaMulaiMs + blok.length * jedaPerItem + 25;
        this._mulaiAnimasiMasukFooter(footer, jedaFooter);
      }
    }
  }

  /**
   * Memutar animasi stagger pada footer (`Mulai`, `Reset`, `Simpan sesi`)
   * sebagai urutan terakhir saat buka sidebar / initial load.
   * @param {HTMLElement} footer
   * @param {number} jedaMs
   */
  _mulaiAnimasiMasukFooter(footer, jedaMs) {
    const durasiTransform = 350;
    const durasiOpacity = 240;

    footer.classList.remove('animasi-masuk-tab');
    footer.style.animation = 'none';
    footer.style.display = '';
    void footer.offsetWidth;

    footer.style.animation = `
      masukTabTransform ${durasiTransform}ms cubic-bezier(0.34, 1.12, 0.64, 1) ${jedaMs}ms both,
      masukTabOpacity ${durasiOpacity}ms cubic-bezier(0.22, 1, 0.36, 1) ${jedaMs}ms both
    `;
    footer.style.animationFillMode = 'both';

    const hapus = () => {
      footer.style.animation = '';
      footer.classList.add('animasi-masuk-selesai');
    };
    clearTimeout(footer._animasiTimer);
    footer._animasiTimer = setTimeout(hapus, jedaMs + durasiTransform + 40);
  }

  /**
   * Membatalkan timer animasi pending pada elemen (digunakan saat klik cepat).
   */
  _batalAnimasiMasukTab() {
    const selesai = this.sidebarKendali?.querySelectorAll('.animasi-masuk-tab, .animasi-masuk-selesai') || [];
    for (const el of selesai) {
      clearTimeout(el._animasiTimer);
      el.style.animation = '';
      el.classList.remove('animasi-masuk-tab', 'animasi-masuk-selesai');
    }
  }

  /**
   * Memuat nilai slider Laju Spawn untuk lengan yang sedang dipilih,
   * tanpa menimpa nilai lengan lain (setiap lengan menyimpan spawn mandiri).
   * @param {'BARAT'|'TIMUR'|'UTARA'|'SELATAN'} lengan
   */
  _muatTampilanSliderLaju(lengan) {
    const jalan = String(lengan || this.state.lanjutanLajur || 'BARAT').toUpperCase();
    const nilai = this._bacaSpawnPerLengan(jalan);
    if (!this.sliderSpawnLaju || !this.labelSpawnLaju) return;

    const fmtSpawn = (v) => `${v.toFixed(2)}/dtk`;
    this.animasikanSliderKe(this.sliderSpawnLaju, nilai, { formatLabelFn: fmtSpawn });
    this._tulisLabelAngka(this.labelSpawnLaju, nilai);
    this.sliderSpawnLaju.dataset.lengan = jalan;
  }

  /**
   * Membaca nilai spawn tersimpan untuk satu lengan (state per-lengan).
   */
  _bacaSpawnPerLengan(lengan) {
    const jalan = String(lengan || '').toUpperCase();
    switch (jalan) {
      case 'UTARA': return Number.isFinite(this.state.spawnUtara) ? this.state.spawnUtara : PengelolaUI.STATE_AWAL.spawnUtara;
      case 'TIMUR': return Number.isFinite(this.state.spawnTimur) ? this.state.spawnTimur : PengelolaUI.STATE_AWAL.spawnTimur;
      case 'SELATAN': return Number.isFinite(this.state.spawnSelatan) ? this.state.spawnSelatan : PengelolaUI.STATE_AWAL.spawnSelatan;
      case 'BARAT':
      default: return Number.isFinite(this.state.spawnBarat) ? this.state.spawnBarat : PengelolaUI.STATE_AWAL.spawnBarat;
    }
  }

  /**
   * Menangani geser slider Laju Spawn dinamis: simpan ke lengan aktif,
   * pindah dropdown ke Kustom, tampilkan tautan mikro + Reset preset.
   */
  _tanganiGeserSliderLaju() {
    const jalan = this.sliderSpawnLaju.dataset.lengan || this.state.lanjutanLajur;
    const nilai = Number(this.sliderSpawnLaju.value);
    if (!Number.isFinite(nilai)) return;

    const min = Number(this.sliderSpawnLaju.min) || 0.05;
    const max = Number(this.sliderSpawnLaju.max) || 0.80;
    const pct = ((nilai - min) / (max - min)) * 100;
    this.sliderSpawnLaju.style.setProperty('--slider-pct', `${pct}%`);

    this._simpanSpawnPerLengan(jalan, nilai);
    this._tulisLabelAngka(this.labelSpawnLaju, nilai);
    this._masukModeKustom();
    this._perbaruiTautanResetPreset();

    if (typeof this.opsi.onSpawnRateChange === 'function') {
      this.opsi.onSpawnRateChange({
        jalur: jalan,
        utara: this.state.spawnUtara,
        timur: this.state.spawnTimur,
        selatan: this.state.spawnSelatan,
        barat: this.state.spawnBarat,
        preset: this.state.preset,
      });
    }
  }

  /**
   * Menyimpan nilai spawn ke state per-lengan tanpa menimpa lengan lain.
   */
  _simpanSpawnPerLengan(lengan, nilai) {
    const jalan = String(lengan || '').toUpperCase();
    switch (jalan) {
      case 'UTARA': this.state.spawnUtara = nilai; break;
      case 'TIMUR': this.state.spawnTimur = nilai; break;
      case 'SELATAN': this.state.spawnSelatan = nilai; break;
      case 'BARAT':
      default: this.state.spawnBarat = nilai; break;
    }
  }

  /**
   * Memindah dropdown Skenario ke Kustom dan menyimpan referensi preset terakhir,
   * lalu menampilkan baris tautan mikro dan tautan Reset preset.
   */
  _masukModeKustom() {
    const referensi = this.state.preset !== 'KUSTOM' ? this.state.preset : this.state.presetTerakhir;
    if (referensi !== 'KUSTOM') {
      this.state.presetTerakhir = referensi;
    }
    this.state.preset = 'KUSTOM';
    this.state.eventAktif = 'kustom';
    if (this.selectPreset) this.selectPreset.value = 'kustom';
    this._perbaruiVisibilitasFase('kustom');
    this._tampilkanBarisTautanMikro(true);
    this._perbaruiTautanResetPreset();
  }

  /**
   * Mengatur visibilitas baris tautan mikro (Diatur manual / Edit di Arus).
   */
  _tampilkanBarisTautanMikro(tampilkan) {
    if (!this.barisTautanMikro) return;
    this.barisTautanMikro.hidden = !tampilkan;
  }

  /**
   * Menampilkan atau menyembunyikan tautan Reset preset di tab Arus.
   * Tautan aktif hanya saat nilai berbeda dari preset terakhir atau mode Kustom.
   */
  _perbaruiTautanResetPreset() {
    if (!this.tautanResetPreset) return;
    const aktif = this.state.preset === 'KUSTOM';
    this.tautanResetPreset.hidden = !aktif;
  }

  /**
   * Mengembalikan seluruh parameter ke referensi preset terakhir (Reset preset).
   */
  resetPreset() {
    const referensi = this.state.presetTerakhir || 'KULIAH_NORMAL';
    this.setPreset(referensi, { pemicuCallback: true });
    this._tampilkanBarisTautanMikro(false);
    this._perbaruiTautanResetPreset();
    this._muatTampilanSliderLaju(this.state.lanjutanLajur);
  }

  /**
   * Mengatur lengan aktif pada tab panel lanjutan (Barat | Timur | Utara | Selatan).
   * Slider komponensi & arah belok berlaku hanya untuk lengan yang dipilih.
   * @param {'BARAT'|'TIMUR'|'UTARA'|'SELATAN'} jalur
   */
  setLanjutanLajur(jalur) {
    const valid = ['BARAT', 'TIMUR', 'UTARA', 'SELATAN'];
    const nilai = String(jalur || '').toUpperCase();
    if (!valid.includes(nilai)) return;

    this.state.lanjutanLajur = nilai;

    for (const tombol of this.tombolLanjutanLajurList) {
      const aktif = String(tombol.dataset.lanjutanLajur || '').toUpperCase() === nilai;
      tombol.classList.toggle('is-aktif', aktif);
      tombol.setAttribute('aria-pressed', aktif ? 'true' : 'false');
      const radio = tombol.querySelector('input[type="radio"]');
      if (radio) radio.checked = aktif;
      if (aktif) this._perbaruiIndikatorPilihan(tombol);
    }

    this._muatTampilanPanelLanjutan(nilai);
    this._muatTampilanSliderLaju(nilai);
  }

  /**
   * Memuat tampilan keenam slider & badge panel lanjutan sesuai parameter
   * komposisi & arah belok milik lengan yang aktif.
   *
   * @param {'BARAT'|'TIMUR'|'UTARA'|'SELATAN'} lenganAktif
   */
  _muatTampilanPanelLanjutan(lenganAktif) {
    const jalan = String(lenganAktif || this.state.lanjutanLajur || 'BARAT').toUpperCase();
    const komposisi = this.#komposisiPerLengan[jalan] || {
      motor: 70,
      mobil: 25,
      truk: 5,
    };
    const arah = this.#arahBelokPerLengan[jalan] || { lurus: 60, kiri: 20, kanan: 20 };

    // Animate slider progress fill & label ke nilai lengan yang dipilih (tidak set .value sinkron di sini
    // agar animasi rAF berjalan dari posisi saat ini ke target)
    const fmtPct = (v) => `${Math.round(v)}%`;
    this.animasikanSliderKe(this.sliderVehMotor, komposisi.motor, { formatLabelFn: fmtPct });
    this.animasikanSliderKe(this.sliderVehMobil, komposisi.mobil, { formatLabelFn: fmtPct });
    this.animasikanSliderKe(this.sliderVehTruk, komposisi.truk, { formatLabelFn: fmtPct });
    this.animasikanSliderKe(this.sliderDirLurus, arah.lurus, { formatLabelFn: fmtPct });
    this.animasikanSliderKe(this.sliderDirKiri, arah.kiri, { formatLabelFn: fmtPct });
    this.animasikanSliderKe(this.sliderDirKanan, arah.kanan, { formatLabelFn: fmtPct });
  }

  /**
   * Menangani perubahan manual slider komponensi kendaraan di panel lanjutan.
   * Membangun peta bobot jenis kendaraan untuk lengan yang sedang dipilih.
   */
  _tanganiGeserSliderVeh() {
    const jalur = this.state.lanjutanLajur;
    const motor = this.sliderVehMotor
      ? Number(this.sliderVehMotor.value)
      : 70;
    const mobil = this.sliderVehMobil
      ? Number(this.sliderVehMobil.value)
      : 25;
    const truk = this.sliderVehTruk
      ? Number(this.sliderVehTruk.value)
      : 5;

    this.labelVehMotor.textContent = `${Math.round(motor)}%`;
    this.labelVehMobil.textContent = `${Math.round(mobil)}%`;
    this.labelVehTruk.textContent = `${Math.round(truk)}%`;

    const min = Number(this.sliderVehMotor.min) || 0;
    const max = Number(this.sliderVehMotor.max) || 100;
    const pctVeh = ((motor - min) / (max - min)) * 100;
    const pctMobil = ((mobil - min) / (max - min)) * 100;
    const pctTruk = ((truk - min) / (max - min)) * 100;
    this.sliderVehMotor.style.setProperty('--slider-pct', `${pctVeh}%`);
    this.sliderVehMobil.style.setProperty('--slider-pct', `${pctMobil}%`);
    this.sliderVehTruk.style.setProperty('--slider-pct', `${pctTruk}%`);

    // Tulis hanya ke objek parameter milik lengan aktif (tidak menimpa lengan lain)
    this.#komposisiPerLengan[jalur] = { motor, mobil, truk };

    this._masukModeKustom();
    this._perbaruiTautanResetPreset();

    if (typeof this.opsi.onSpawnRateChange === 'function') {
      this.opsi.onSpawnRateChange({
        jalur,
        utara: this.state.spawnUtara,
        timur: this.state.spawnTimur,
        selatan: this.state.spawnSelatan,
        barat: this.state.spawnBarat,
        preset: this.state.preset,
        distribusiKendaraan: { MOTOR: motor, MOBIL: mobil, TRUK: truk },
      });
    }
  }

  /**
   * Menangani perubahan manual slider arah belok di panel lanjutan.
   */
  _tanganiGeserSliderDir() {
    const jalur = this.state.lanjutanLajur;
    const lurus = this.sliderDirLurus
      ? Number(this.sliderDirLurus.value)
      : 60;
    const kiri = this.sliderDirKiri
      ? Number(this.sliderDirKiri.value)
      : 20;
    const kanan = this.sliderDirKanan
      ? Number(this.sliderDirKanan.value)
      : 20;

    this.labelDirLurus.textContent = `${Math.round(lurus)}%`;
    this.labelDirKiri.textContent = `${Math.round(kiri)}%`;
    this.labelDirKanan.textContent = `${Math.round(kanan)}%`;

    const min = Number(this.sliderDirLurus.min) || 0;
    const max = Number(this.sliderDirLurus.max) || 100;
    const pctLurus = ((lurus - min) / (max - min)) * 100;
    const pctKiri = ((kiri - min) / (max - min)) * 100;
    const pctKanan = ((kanan - min) / (max - min)) * 100;
    this.sliderDirLurus.style.setProperty('--slider-pct', `${pctLurus}%`);
    this.sliderDirKiri.style.setProperty('--slider-pct', `${pctKiri}%`);
    this.sliderDirKanan.style.setProperty('--slider-pct', `${pctKanan}%`);

    // Tulis hanya ke objek parameter milik lengan aktif (tidak menimpa lengan lain)
    this.#arahBelokPerLengan[jalur] = { lurus, kiri, kanan };

    this._masukModeKustom();
    this._perbaruiTautanResetPreset();

    if (typeof this.opsi.onSpawnRateChange === 'function') {
      this.opsi.onSpawnRateChange({
        jalur,
        utara: this.state.spawnUtara,
        timur: this.state.spawnTimur,
        selatan: this.state.spawnSelatan,
        barat: this.state.spawnBarat,
        preset: this.state.preset,
        distribusiArah: { LURUS: lurus, BELOK_KIRI: kiri, BELOK_KANAN: kanan },
      });
    }
  }

  /* ========================================================================
     4. Notifikasi Toast Minimalis
     ======================================================================== */

  /**
   * Menampilkan pesan toast singkat di pojok kiri atas selama 3 detik.
   *
   * @param {string} pesan - Teks kalimat biasa.
   * @param {'info'|'sukses'|'error'|'peringatan'|'polos'} [tipe='info']
   * @param {number} [durasiMs=3000]
   */
  tampilkanToast(pesan, tipe = 'info', durasiMs = 3000) {
    if (!this.toastEl) return;

    const jenis = String(tipe || 'info').toLowerCase();
    const kelasStatus = ['is-sukses', 'is-error', 'is-peringatan', 'is-info'];
    this.toastEl.classList.remove(...kelasStatus);

    if (jenis === 'sukses' || jenis === 'success') {
      this.toastEl.classList.add('is-sukses');
      if (this.toastIkonEl) this.toastIkonEl.innerHTML = PengelolaUI.IKON_TOAST.sukses;
    } else if (jenis === 'error' || jenis === 'gagal') {
      this.toastEl.classList.add('is-error');
      if (this.toastIkonEl) this.toastIkonEl.innerHTML = PengelolaUI.IKON_TOAST.error;
    } else if (jenis === 'peringatan' || jenis === 'warning') {
      this.toastEl.classList.add('is-peringatan');
      if (this.toastIkonEl) this.toastIkonEl.innerHTML = PengelolaUI.IKON_TOAST.peringatan;
    } else {
      if (jenis === 'info') {
        this.toastEl.classList.add('is-info');
      }
      if (this.toastIkonEl) this.toastIkonEl.innerHTML = '';
    }

    if (this.toastPesanEl) {
      this.toastPesanEl.textContent = String(pesan ?? '');
    } else {
      this.toastEl.textContent = String(pesan ?? '');
    }

    this.toastEl.classList.add('is-tampil');

    if (this._toastTimer !== null) {
      clearTimeout(this._toastTimer);
    }

    this._toastTimer = setTimeout(() => {
      this.sembunyikanToast();
    }, durasiMs);
  }

  /**
   * Menutup notifikasi toast secara manual maupun otomatis.
   */
  sembunyikanToast() {
    if (this._toastTimer !== null) {
      clearTimeout(this._toastTimer);
      this._toastTimer = null;
    }

    if (this.toastEl) {
      this.toastEl.classList.remove('is-tampil', 'is-visible');
    }
  }

  /**
   * Menyinkronkan posisi .segmented-pill pada seluruh segmented control yang aktif.
   */
  _sinkronkanSemuaPill() {
    const aktifMode = this.tombolModeList.find(
      (t) => String(t.dataset.mode || '').toUpperCase() === this.state.mode
    );
    const aktifKecepatan = this.tombolKecepatanList.find(
      (t) => Number(t.dataset.kecepatan ?? t.dataset.speed ?? 0) === this.state.kecepatan
    );

    if (aktifMode) this._perbaruiIndikatorPilihan(aktifMode);
    if (aktifKecepatan) this._perbaruiIndikatorPilihan(aktifKecepatan);
  }

  /**
   * Menggerakkan indikator latar (.segmented-pill) ke slot penuh opsi aktif secara presisi.
   *
   * @param {HTMLElement} tombolAktif
   */
  _perbaruiIndikatorPilihan(tombolAktif) {
    if (!tombolAktif) return;

    const kontrol = tombolAktif.closest('.segmented-control');
    const indikator = kontrol?.querySelector('.segmented-pill, .pilih-indikator');
    if (!kontrol || !indikator) return;

    const daftarTombol = Array.from(kontrol.querySelectorAll('.segmented-btn'));
    const indeksAktif = daftarTombol.indexOf(tombolAktif);
    const gayaKontrol = window.getComputedStyle(kontrol);
    const paddingKiri = parseFloat(gayaKontrol.paddingLeft) || 4;
    const gapKolom = parseFloat(gayaKontrol.columnGap || gayaKontrol.gap) || 0;

    const lebarTombol = tombolAktif.offsetWidth;
    const tinggiTombol = tombolAktif.offsetHeight;
    const atasTombol = tombolAktif.offsetTop;
    const kiriTombol = tombolAktif.offsetLeft;

    if (lebarTombol > 0) {
      indikator.style.width = `${lebarTombol}px`;
      if (tinggiTombol > 0) {
        indikator.style.height = `${tinggiTombol}px`;
        indikator.style.top = `${atasTombol}px`;
      }
      indikator.style.transform = `translateX(${kiriTombol - paddingKiri}px)`;
    } else if (indeksAktif >= 0) {
      indikator.style.width = '';
      const geserPx = indeksAktif * gapKolom;
      indikator.style.transform = `translateX(calc(${indeksAktif * 100}% + ${geserPx}px))`;
    }
  }

  /**
   * Memperbarui posisi dan lebar indikator garis bawah tab skenario.
   * @param {boolean} [animasiMasuk=false] - Jika true, tambahkan class .siap setelah frame berikutnya untuk fade-in.
   */
  #perbaruiIndikatorTabSkenario(animasiMasuk = false) {
    const wadah = document.querySelector('.filter-pil-evaluasi');
    if (!wadah) return;

    const tabAktif = wadah.querySelector('.pil-skenario.aktif');
    const indikator = wadah.querySelector('.indikator-tab-skenario');
    if (!tabAktif || !indikator) return;

    const x = tabAktif.offsetLeft;
    const w = tabAktif.offsetWidth;

    // Hapus class siap terlebih dahulu untuk reset animasi
    indikator.classList.remove('siap');

    // Set posisi dan lebar
    indikator.style.width = `${w}px`;
    indikator.style.transform = `translateX(${x}px)`;

    // Trigger reflow lalu aktifkan class .siap untuk fade-in
    if (animasiMasuk) {
      requestAnimationFrame(() => {
        indikator.classList.add('siap');
      });
    } else {
      // Tanpa animasiMasuk, langsung tampilkan (saat ganti tab)
      indikator.classList.add('siap');
    }
  }

  /**
   * Inisialisasi observer untuk indikator tab skenario (resize & visibility).
   */
  _awasiIndikatorTabSkenario() {
    const wadah = document.querySelector('.filter-pil-evaluasi');
    if (!wadah) return;

    // Initial render: position indicator then fade in
    requestAnimationFrame(() => {
      this.#perbaruiIndikatorTabSkenario(true);
    });

    // ResizeObserver untuk menyinkronkan saat ukuran berubah
    const ro = new ResizeObserver(() => {
      this.#perbaruiIndikatorTabSkenario();
    });
    ro.observe(wadah);
    this._listeners.push({ target: ro, disconnect: () => ro.disconnect() });

    // IntersectionObserver untuk re-sync saat container muncul dari tersembunyi
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting && entry.target.offsetWidth > 0) {
          this.#perbaruiIndikatorTabSkenario(true);
        }
      }
    }, { threshold: 0.1 });
    io.observe(wadah);
    this._listeners.push({ target: io, disconnect: () => io.disconnect() });
  }

  /**
   * Memperbarui counter sesi pada setiap tab skenario.
   */
  _perbaruiCounterTabSkenario() {
    const wadah = document.querySelector('.filter-pil-evaluasi');
    if (!wadah) return;

    const tabs = wadah.querySelectorAll('.pil-skenario');
    const totalSesi = this.#daftarSesi.length;

    for (const tab of tabs) {
      const skenario = tab.dataset.skenario;
      const counterEl = tab.querySelector('.hitung-tab-skenario');
      if (!counterEl) continue;

      let hitung = 0;
      if (skenario === 'semua') {
        hitung = totalSesi;
      } else {
        const labelNormal = this._normalisasiSkenario(skenario);
        hitung = this.#daftarSesi.filter((s) => this._normalisasiSkenario(s.skenario) === labelNormal).length;
      }
      counterEl.textContent = String(hitung);
    }
  }

  /* ========================================================================
     5. Interaksi Laci Detail Log Darurat pada Tabel Riwayat
     ======================================================================== */

  /**
   * Membuka atau menutup baris rincian log darurat di bawah baris sesi yang diklik.
   *
   * @param {HTMLElement} tombolDetail
   */
  _toggleLaciDetailDarurat(tombolDetail) {
    const barisSesi = tombolDetail.closest('tr.baris-sesi') || tombolDetail.closest('tr');
    const targetSelector =
      tombolDetail.dataset.target || tombolDetail.getAttribute('aria-controls');

    let barisDetail = null;
    if (targetSelector) {
      const idBersih = targetSelector.startsWith('#')
        ? targetSelector.slice(1)
        : targetSelector;
      barisDetail = document.getElementById(idBersih);
    }

    if (!barisDetail && barisSesi?.nextElementSibling?.classList.contains('baris-detail-darurat')) {
      barisDetail = barisSesi.nextElementSibling;
    }

    if (!barisDetail) return;

    const akanTerbuka = !barisDetail.classList.contains('is-terbuka');
    barisDetail.classList.toggle('is-terbuka', akanTerbuka);
    barisSesi?.classList.toggle('is-terbuka', akanTerbuka);
    tombolDetail.setAttribute('aria-expanded', akanTerbuka ? 'true' : 'false');

    const labelTombol = tombolDetail.querySelector('.label-detail');
    if (labelTombol) {
      const teksBuka = tombolDetail.dataset.teksBuka || 'Detail';
      const teksTutup = tombolDetail.dataset.teksTutup || 'Tutup';
      labelTombol.textContent = akanTerbuka ? teksTutup : teksBuka;
    }
  }

  /**
   * Mengembalikan salinan state UI saat ini.
   * @returns {Object}
   */
  getState() {
    return { ...this.state };
  }

  /* ========================================================================
     6. Pembaruan Telemetri Live & Riwayat Komparasi
     ======================================================================== */

  /**
   * Format angka dengan koma Indonesia (contoh: 14,2 dtk).
   * @param {number} angka
   * @param {number} [desimal=1]
   * @returns {string}
   */
  _formatAngka(angka, desimal = 1) {
    const nilai = Number.isFinite(angka) ? angka : 0;
    return nilai.toFixed(desimal).replace('.', ',');
  }

  /**
   * Format durasi detik menjadi MM:SS.
   * @param {number} detik
   * @returns {string}
   */
  _formatDurasi(detik) {
    const total = Math.max(0, Math.floor(Number(detik) || 0));
    const menit = Math.floor(total / 60).toString().padStart(2, '0');
    const detikSisa = (total % 60).toString().padStart(2, '0');
    return `${menit}:${detikSisa}`;
  }

  /**
   * Format rata-rata respons darurat ('-') jika belum ada data.
   * @param {number|null} avgResponsDarurat
   * @returns {string}
   */
  _formatResponsDarurat(avgResponsDarurat) {
    if (avgResponsDarurat === null || avgResponsDarurat === undefined) return '-';
    return `${this._formatAngka(avgResponsDarurat)} dtk`;
  }

  /**
   * Menjaga array metadata paralel { smp, kend, waktu } selaras dengan riwayat_smp_60.
   * @param {number[]} riwayat
   * @param {number} aktif
   * @param {number} waktuSimulasi
   */
  _sinkronkanMetaSparkline(riwayat, aktif, waktuSimulasi) {
    const n = riwayat.length;
    if (n === 0) {
      this.#riwayatSparkMeta = [];
      this.#sparkWaktuSampelTerakhir = -1;
      return;
    }

    const detikSekarang = Math.max(0, Math.floor(Number(waktuSimulasi) || 0));
    const meta = this.#riwayatSparkMeta;

    if (n < meta.length) {
      meta.length = 0;
      this.#sparkWaktuSampelTerakhir = -1;
    }

    if (n > meta.length) {
      for (let i = meta.length; i < n; i += 1) {
        const offsetDariAkhir = (n - 1) - i;
        meta.push({
          smp: Number(riwayat[i]) || 0,
          kend: offsetDariAkhir === 0 ? aktif : null,
          waktu: Math.max(0, detikSekarang - offsetDariAkhir),
        });
      }
      this.#sparkWaktuSampelTerakhir = detikSekarang;
      return;
    }

    if (n === 60) {
      const nilaiAkhirBerubah = meta[n - 1].smp !== (Number(riwayat[n - 1]) || 0);
      const waktuMaju = this.#sparkWaktuSampelTerakhir >= 0 && detikSekarang > this.#sparkWaktuSampelTerakhir;
      if (nilaiAkhirBerubah || waktuMaju) {
        let geser = waktuMaju ? Math.min(60, detikSekarang - this.#sparkWaktuSampelTerakhir) : 1;
        // Verifikasi keselarasan ekor array saat geser > 0
        const selaras = (k) => {
          for (let j = k; j < 60; j += 1) {
            if (meta[j].smp !== (Number(riwayat[j - k]) || 0)) return false;
          }
          return true;
        };
        if (!selaras(geser)) {
          for (let k = 1; k < 60; k += 1) {
            if (selaras(k)) {
              geser = k;
              break;
            }
          }
        }
        meta.splice(0, geser);
        for (let i = 60 - geser; i < 60; i += 1) {
          const offsetDariAkhir = 59 - i;
          meta.push({
            smp: Number(riwayat[i]) || 0,
            kend: offsetDariAkhir === 0 ? aktif : null,
            waktu: Math.max(0, detikSekarang - offsetDariAkhir),
          });
        }
        this.#sparkWaktuSampelTerakhir = detikSekarang;
      }
      return;
    }

    // Jika panjang tetap < 60 tapi nilai berbeda, sinkronkan nilai SMP agar tetap akurat
    for (let i = 0; i < n; i += 1) {
      meta[i].smp = Number(riwayat[i]) || 0;
    }
  }

  /**
   * Memperbarui posisi crosshair vertikal, titik penanda bulat, dan tooltip sparkline.
   */
  _perbaruiHoverSparkline() {
    const data = this.#sparkDataAktif;
    if (
      this.#sparkHoverRatioX === null ||
      data.length < 2 ||
      !this.wadahSpark ||
      !this.sparkCrosshair ||
      !this.sparkTitik ||
      !this.sparkTooltip
    ) {
      this._sembunyikanHoverSparkline();
      return;
    }

    const idx = Math.max(0, Math.min(data.length - 1, Math.round(this.#sparkHoverRatioX * (data.length - 1))));
    const titik = data[idx];
    if (!titik) {
      this._sembunyikanHoverSparkline();
      return;
    }

    const xStr = `${titik.xPct}%`;
    const yStr = `${titik.yPct}%`;
    this.sparkCrosshair.style.left = xStr;
    this.sparkCrosshair.classList.add('is-tampil');
    this.sparkTitik.style.left = xStr;
    this.sparkTitik.style.top = yStr;
    this.sparkTitik.classList.add('is-tampil');

    const bagianMeta = [];
    if (titik.kend !== null) bagianMeta.push(`${titik.kend} kend`);
    if (titik.waktu !== null) bagianMeta.push(this._formatDurasi(titik.waktu));

    const barisMeta = bagianMeta.length > 0
      ? `<span class="spark-tooltip-meta">${bagianMeta.join(' · ')}</span>`
      : '';
    this.sparkTooltip.innerHTML = `<span class="spark-tooltip-nilai">${this._formatAngka(titik.smp, 2)} SMP</span>${barisMeta}`;
    this.sparkTooltip.setAttribute('aria-hidden', 'false');
    this.sparkTooltip.classList.add('is-tampil');

    const rect = this.wadahSpark.getBoundingClientRect();
    const tipW = this.sparkTooltip.offsetWidth;
    const tipH = this.sparkTooltip.offsetHeight;
    const dotX = (titik.xPct / 100) * rect.width;
    const dotY = (titik.yPct / 100) * rect.height;
    const offset = 8;

    let left = dotX + offset;
    if (left + tipW > rect.width) {
      left = dotX - tipW - offset;
    }
    left = Math.max(0, Math.min(left, Math.max(0, rect.width - tipW)));

    let top = dotY - tipH / 2;
    top = Math.max(0, Math.min(top, Math.max(0, rect.height - tipH)));

    this.sparkTooltip.style.left = `${Math.round(left)}px`;
    this.sparkTooltip.style.top = `${Math.round(top)}px`;
  }

  /**
   * Menyembunyikan seluruh elemen overlay hover grafik sparkline.
   */
  _sembunyikanHoverSparkline() {
    if (this.sparkCrosshair) this.sparkCrosshair.classList.remove('is-tampil');
    if (this.sparkTitik) this.sparkTitik.classList.remove('is-tampil');
    if (this.sparkTooltip) {
      this.sparkTooltip.classList.remove('is-tampil');
      this.sparkTooltip.setAttribute('aria-hidden', 'true');
    }
  }

  /**
   * Memperbarui semua nilai telemetri live dari snapshot engine.
   * Pembaruan DOM teks dicek throttle ke 200 ms agar tidak memuat main thread
   * setiap frame requestAnimationFrame. Setel `paksa = true` untuk melewati throttle
   * (saat tombol Reset/Simpan/Mulai diklik).
   * @param {Object} snapshot
   * @param {boolean} [paksa=false]
   */
  perbaruiTelemetri(snapshot, paksa = false) {
    if (!snapshot) return;

    this.#lastSnapshot = snapshot;
    const sekarang = performance.now();
    if (!paksa) {
      this.#akumulatorUi += sekarang - (this._waktuTerakhirUi || sekarang);
      this._waktuTerakhirUi = sekarang;
      if (this.#akumulatorUi < 200) {
        return;
      }
      this.#akumulatorUi = 0;
    }

    // Badge mode aktif
    if (this.badgeModeAktif) {
      const mode = String(snapshot.infoPengendali?.mode || 'STATIS').toUpperCase();
      const isResponsif = mode === 'RESPONSIF';
      this.badgeModeAktif.textContent = isResponsif ? 'Responsif' : 'Statis';
      this.badgeModeAktif.classList.toggle('mode-responsif', isResponsif);
      this.badgeModeAktif.classList.toggle('mode-statis', !isResponsif);
    }

    // Status fase live (titik + teks + badge)
    if (this.teksFaseLive || this.titikFase) {
      const aktif = snapshot.pengendali?.jalurAktif || '-';
      const fase = String(snapshot.pengendali?.statusFase || 'MERAH').toUpperCase();
      const sisa = Number(snapshot.pengendali?.sisaWaktu) || 0;
      let warna = 'var(--ts-merah)';
      if (fase === 'HIJAU') warna = 'var(--ts-hijau)';
      else if (fase === 'KUNING') warna = 'var(--ts-kuning)';
      if (this.titikFase) this.titikFase.style.backgroundColor = warna;
      if (this.teksFaseLive) {
        this.teksFaseLive.textContent = `${aktif} ${fase} · ${this._formatAngka(sisa)} dtk`;
      }
    }

    // Durasi sesi
    if (this.outDurasi) {
      const durasi = Number(snapshot.waktuSimulasi) || 0;
      this.outDurasi.textContent = this._formatDurasi(durasi);
    }

    // Rata-rata tunggu (AWT)
    if (this.outAwat) {
      this.animasikanAngkaKe(this.outAwat, Number(snapshot.awtDetik) || 0, {
        durasiMs: 450,
        desimal: 2,
        suffix: ' dtk',
      });
    }

    // Throughput: (total lolos / durasi simulasi detik) * 60 -> kend/mnt
    if (this.outThroughput) {
      const durasi = Number(snapshot.waktuSimulasi) || 0;
      const totalLolos = Number(snapshot.total_lolos) || 0;
      const throughput = durasi > 0 ? (totalLolos / durasi) * 60 : 0;
      this.animasikanAngkaKe(this.outThroughput, throughput, {
        durasiMs: 450,
        desimal: 1,
        suffix: ' kend/mnt',
      });
    }

    // SMP per menit
    if (this.outSmpPerMenit) {
      this.outSmpPerMenit.textContent = `${this._formatAngka(Number(snapshot.smp_per_menit) || 0)} SMP/mnt`;
    }

    // Siklus
    if (this.outSiklus) {
      this.outSiklus.textContent = `Siklus ${Number(snapshot.total_siklus) || 0}`;
    }

    // Tunggu terlama
    if (this.outTungguTerlama) {
      this.animasikanAngkaKe(this.outTungguTerlama, Number(snapshot.tunggu_terlama) || 0, {
        durasiMs: 450,
        desimal: 2,
        suffix: ' dtk',
      });
    }

    // Hijau terbuang
    if (this.outHijauTerbuang) {
      this.outHijauTerbuang.textContent = `${this._formatAngka(Number(snapshot.hijau_terbuang) || 0)} dtk`;
    }

    // Early cut-off
    if (this.outEarlyCutoff) {
      this.outEarlyCutoff.textContent = `${Number(snapshot.early_cut_off_count) || 0} kali`;
    }

    // Starvation guard
    if (this.outStarvation) {
      this.outStarvation.textContent = `${Number(snapshot.starvation_guard_count) || 0} kali`;
    }

    // Darurat respons
    const darurat = snapshot.darurat || {};
    const jumlahSelesai = Number(darurat.jumlahSelesai) || 0;
    if (this.outResponsRata) {
      this.outResponsRata.textContent = this._formatResponsDarurat(
        jumlahSelesai > 0 ? snapshot.rata_respon_darurat : null
      );
    }
    if (this.outResponsCepatLama) {
      const log = Array.isArray(snapshot.log_darurat) ? snapshot.log_darurat : [];
      let tercepat = null;
      let terlama = null;
      for (const e of log) {
        const r = Number(e.waktu_respon_detik) || 0;
        if (tercepat === null || r < tercepat) tercepat = r;
        if (terlama === null || r > terlama) terlama = r;
      }
      this.outResponsCepatLama.textContent =
        tercepat === null ? '- / - dtk' : `${this._formatAngka(tercepat)} / ${this._formatAngka(terlama)} dtk`;
    }
    if (this.outTotalHold) {
      this.outTotalHold.textContent = `${Number(snapshot.total_hold_count) || 0} kali · ${this._formatAngka(Number(snapshot.total_hold_detik) || 0)} dtk`;
    }

    // Komposisi armada (tab Armada)
    if (this.tbodyKomposisi) {
      const komposisi = snapshot.komposisi_lolos || {};
      const totalUnit =
        Number(komposisi.MOTOR) + Number(komposisi.MOBIL) + Number(komposisi.TRUK) + Number(komposisi.AMBULANS);
      const totalSmp = Number(snapshot.total_smp_lolos) || 0;
      if (this.outTotalUnit) this.outTotalUnit.textContent = String(totalUnit || 0);
      if (this.outTotalSmp) this.outTotalSmp.textContent = this._formatAngka(totalSmp, 2);

      const urutanKelas = ['MOTOR', 'MOBIL', 'TRUK', 'AMBULANS'];
      for (let i = 0; i < urutanKelas.length; i += 1) {
        const kelas = urutanKelas[i];
        const baris = this.tbodyKomposisi.children[i];
        if (!baris) continue;
        const unit = Number(komposisi[kelas]) || 0;
        const smp = Number((komposisi[kelas] === undefined ? 0 : komposisi[kelas])) * (kelas === 'MOTOR' ? 0.5 : kelas === 'TRUK' ? 2.5 : 1);
        const selUnit = baris.children[2];
        const selSmp = baris.children[3];
        const selPorsi = baris.querySelector('.bar-porsi');
        const selTeks = baris.querySelector('.teks-porsi');
        if (selUnit) selUnit.textContent = String(unit || 0);
        if (selSmp) selSmp.textContent = this._formatAngka(smp, 2);
        const pct = totalUnit > 0 ? Math.round((unit / totalUnit) * 100) : 0;
        if (selPorsi) selPorsi.style.setProperty('--pct', `${pct}%`);
        if (selTeks) selTeks.textContent = `${pct}%`;
      }
      const barisTotal = this.tbodyKomposisi.querySelector('.baris-total');
      if (barisTotal) {
        const selUnitTot = barisTotal.children[2];
        const selSmpTot = barisTotal.children[3];
        if (selUnitTot) selUnitTot.textContent = String(totalUnit || 0);
        if (selSmpTot) selSmpTot.textContent = this._formatAngka(totalSmp, 2);
      }
      const selTotalPorsi = document.getElementById('out-total-porsi');
      if (selTotalPorsi) {
        selTotalPorsi.textContent = totalUnit > 0 ? '100%' : '0%';
      }
    }

    // Log darurat 3 terakhir (tab Armada)
    if (this.tbodyDarurat) {
      const log = Array.isArray(snapshot.log_darurat) ? snapshot.log_darurat : [];
      const terakhir = log.slice(-3).reverse();
      if (terakhir.length === 0) {
        this.tbodyDarurat.innerHTML = '<tr><td colspan="4">Belum ada kejadian darurat</td></tr>';
      } else {
        this.tbodyDarurat.innerHTML = '';
        for (const e of terakhir) {
          const detik = Number(e.waktu_deteksi_detik) || 0;
          const menit = Math.floor(detik / 60).toString().padStart(2, '0');
          const detikSisa = (detik % 60).toString().padStart(2, '0');
          const tr = document.createElement('tr');
          tr.innerHTML = `
            <td>${menit}:${detikSisa}</td>
            <td>${String(e.jalur_asal || '-')}</td>
            <td class="angka-tabular">${this._formatAngka(Number(e.waktu_respon_detik) || 0)} dtk</td>
            <td>${String(e.status || 'Langsung')}</td>
          `;
          this.tbodyDarurat.appendChild(tr);
        }
      }
    }

    // Tabel Jalur & Lampu (tab Jalur)
    if (this.tbodyJalurBaru) {
      const statusByJalur = new Map();
      for (const s of Array.isArray(snapshot.statusPerJalur) ? snapshot.statusPerJalur : []) {
        if (s?.namaJalur) statusByJalur.set(String(s.namaJalur).toUpperCase(), s);
      }
      const merahBerjalan = snapshot.merah_berjalan_per_jalur || {};
      const merahRata = snapshot.merah_rata_per_jalur || {};
      const lolosPerJalur = snapshot.lolos_per_jalur || {};
      const tungguMaksPerJalur = snapshot.tunggu_maks_per_jalur || {};
      const urutanJalur = ['UTARA', 'TIMUR', 'SELATAN', 'BARAT'];
      this.tbodyJalurBaru.innerHTML = '';
      for (const nama of urutanJalur) {
        const s = statusByJalur.get(nama) || {};
        const tr = document.createElement('tr');
        const isHijau = s.statusLampu === 'HIJAU';
        const isKuning = s.statusLampu === 'KUNING';
        const warna = isHijau ? 'is-hijau' : isKuning ? 'is-kuning' : 'is-merah';
        const lolos = Number(lolosPerJalur[nama]) || 0;
        const merahJalan = this._formatAngka(Number(merahBerjalan[nama]) || 0);
        const merahRataVal = merahRata[nama] === null ? '-' : `${this._formatAngka(Number(merahRata[nama]))} dtk`;
        const tungguMaks = this._formatAngka(Number(tungguMaksPerJalur[nama]) || 0);
        tr.innerHTML = `
          <td>
            <span class="sel-jalur">
              <span class="titik-lampu ${warna}" role="img" aria-label="Lampu ${warna}"></span>
              <span>${String(s.label || nama)}</span>
            </span>
          </td>
          <td class="angka-tabular">${Number(s.jumlahAntrean) || 0} <span class="sel-smp">(${this._formatAngka(Number(s.totalSmp) || 0, 2)})</span></td>
          <td class="angka-tabular">${lolos}</td>
          <td class="angka-tabular">${merahJalan} dtk</td>
          <td class="angka-tabular">${merahRataVal}</td>
          <td class="angka-tabular">${this._formatAngka(Number(s.durasiHijauTerakhir) || 0)} dtk</td>
          <td class="angka-tabular">${tungguMaks} dtk</td>
        `;
        this.tbodyJalurBaru.appendChild(tr);
      }
    }

    // Sparkline (tab Performa)
    if (this.garisSpark && this.isiSpark) {
      const riwayat = Array.isArray(snapshot.riwayat_smp_60) ? snapshot.riwayat_smp_60 : [];
      const riwayatKend = Array.isArray(snapshot.riwayat_antrean_kend_60) ? snapshot.riwayat_antrean_kend_60 : [];
      const aktif = Number(snapshot.total_antrean_aktif) || 0;
      const smpAktif = Number(snapshot.total_smp_aktif) || 0;
      const waktuSimulasi = Number(snapshot.waktuSimulasi) || 0;
      const puncak = riwayat.length > 0 ? Math.max(...riwayat) : 0;
      if (this.outSparkAktif) this.outSparkAktif.textContent = `Aktif: ${aktif} kend (${this._formatAngka(smpAktif, 2)} SMP)`;
      const puncakKend = riwayatKend.length > 0 ? Math.max(...riwayatKend) : 0;
      if (this.outSparkPuncak) this.outSparkPuncak.textContent = `Puncak: ${puncakKend} kend (${this._formatAngka(puncak, 2)} SMP)`;

      // Kondisi simpang: tampilkan selama simulasi berjalan maupun saat dijeda jika sudah ada data sesi
      const adaDataSesi = snapshot.sedangBerjalan || waktuSimulasi > 0 || riwayat.length > 0;
      let kondisi = '-';
      const awt = Number(snapshot.awtDetik) || 0;
      if (adaDataSesi) {
        kondisi = awt <= 15 ? 'Lancar' : awt <= 30 ? 'Sedang' : 'Padat';
      }
      if (this.kondisiSimpang) this.kondisiSimpang.textContent = kondisi;

      // Sinkronkan metadata paralel { smp, kend, waktu } untuk tooltip hover
      this._sinkronkanMetaSparkline(riwayat, aktif, waktuSimulasi);

      // Gambar polyline + area
      if (riwayat.length > 1) {
        const lebar = 540;
        const tinggi = 92;
        const maks = Math.max(...riwayat) || 1;
        const titik = [];
        const area = [];
        const dataAktif = [];
        const langkah = lebar / (riwayat.length - 1);
        for (let i = 0; i < riwayat.length; i += 1) {
          const x = Math.round(i * langkah);
          const y = Math.round(tinggi - (riwayat[i] / maks) * (tinggi - 8));
          titik.push(`${x},${y}`);
          if (i === 0) area.push(`${x},${tinggi}`);
          area.push(`${x},${y}`);
          if (i === riwayat.length - 1) area.push(`${x},${tinggi}`);
          const meta = this.#riwayatSparkMeta[i];
          dataAktif.push({
            xPct: (x / lebar) * 100,
            yPct: (y / tinggi) * 100,
            smp: Number(riwayat[i]) || 0,
            kend: meta && meta.kend !== null ? meta.kend : null,
            waktu: meta && meta.waktu !== null ? meta.waktu : null,
          });
        }
        this.#sparkDataAktif = dataAktif;
        this.garisSpark.setAttribute('points', titik.join(' '));
        this.isiSpark.setAttribute('d', `M${area.join(' L')} Z`);
        if (this.wadahSpark) this.wadahSpark.classList.add('is-aktif-hover');
        if (this.#sparkHoverRatioX !== null) {
          this._perbaruiHoverSparkline();
        }
      } else {
        this.#sparkDataAktif = [];
        this.garisSpark.setAttribute('points', '');
        this.isiSpark.setAttribute('d', '');
        if (this.wadahSpark) this.wadahSpark.classList.remove('is-aktif-hover');
        this._sembunyikanHoverSparkline();
      }
    }

    // Tabel status keempat jalur (kartu lama, jika masih ada di DOM)
    const tbodyLama = document.getElementById('tabel-status-jalur');
    if (tbodyLama && Array.isArray(snapshot.statusPerJalur)) {
      const barisLama = Array.from(tbodyLama.querySelectorAll('tr'));
      const statusByJalur = new Map();
      for (const s of snapshot.statusPerJalur) {
        if (s?.namaJalur) statusByJalur.set(String(s.namaJalur).toUpperCase(), s);
      }
      const urutanJalur = ['UTARA', 'TIMUR', 'SELATAN', 'BARAT'];
      for (let i = 0; i < barisLama.length; i += 1) {
        const baris = barisLama[i];
        const namaJalur = urutanJalur[i];
        const status = statusByJalur.get(namaJalur);
        if (!status) continue;
        const selLampu = baris.querySelector('.titik-lampu');
        if (selLampu) {
          selLampu.className = 'titik-lampu';
          const isHijau = status.statusLampu === 'HIJAU';
          const isKuning = status.statusLampu === 'KUNING';
          selLampu.classList.add(
            isHijau ? 'is-hijau' : isKuning ? 'is-kuning' : 'is-merah'
          );
          const labelAkses =
            isHijau ? 'Lampu hijau' : isKuning ? 'Lampu kuning' : 'Lampu merah';
          selLampu.setAttribute('aria-label', labelAkses);
        }
        const selAntrean = baris.querySelector('.angka-tabular');
        if (selAntrean) {
          const smpTeks = status.totalSmp !== undefined
            ? ` (${this._formatAngka(status.totalSmp, 2)})`
            : '';
          selAntrean.textContent = `${Number(status.jumlahAntrean) || 0}${smpTeks}`;
        }
        const selHijau = baris.querySelector('.sel-hijau-terakhir');
        if (selHijau) {
          const durasi = Number(status.durasiHijauTerakhir) || 0;
          selHijau.textContent = `${this._formatAngka(durasi)} dtk`;
        }
      }
    }
  }

  /**
   * Mengisi kartu komparasi head-to-head dan tabel riwayat sesi dari server.
   * @param {Object} data
   * @param {Object} data.komparasi
   * @param {Object[]} data.riwayat
   */
  perbaruiRiwayatDanKomparasi(data) {
    const riwayat = Array.isArray(data?.riwayat) ? data.riwayat : [];
    const tbody = document.getElementById('tabel-riwayat-sesi');
    if (tbody) {
      tbody.innerHTML = '';

      for (const sesi of riwayat) {
        const baris = document.createElement('tr');
        baris.className = 'baris-sesi';

        const waktu = sesi.dibuat_pada
          ? new Date(sesi.dibuat_pada).toLocaleString('id-ID', {
              day: '2-digit',
              month: 'short',
              year: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
            })
          : '-';

        const modePengendali = String(sesi.mode_kontrol || 'STATIS').toUpperCase();
        const strategiResponsif = sesi.strategi_responsif
          ? String(sesi.strategi_responsif).toUpperCase()
          : null;
        const labelMode = this._formatLabelMode(modePengendali, strategiResponsif);
        const presetTeks = String(sesi.preset_kepadatan || '-');
        const presetFormatted =
          presetTeks.charAt(0).toUpperCase() + presetTeks.slice(1).toLowerCase();

        baris.innerHTML = `
          <td class="angka-tabular">${waktu}</td>
          <td><span class="badge-mode mode-${modePengendali.toLowerCase()}">${labelMode}</span></td>
          <td>${presetFormatted}</td>
          <td class="kolom-angka">${this._formatDurasi(sesi.durasi_detik)}</td>
          <td class="kolom-angka">${this._formatAngka(sesi.awt_detik, 2)} dtk</td>
          <td class="kolom-angka">${Number(sesi.throughput) || 0}</td>
          <td class="kolom-aksi"></td>
        `;

        const selAksi = baris.querySelector('.kolom-aksi');
        if (Number(sesi.jumlah_darurat) > 0 && selAksi) {
          const idDetail = `detail-sesi-${sesi.id}`;
          const daftarLog = Array.isArray(sesi.log_darurat) ? sesi.log_darurat : [];

          const tombol = document.createElement('button');
          tombol.type = 'button';
          tombol.className = 'tombol-detail-log btn-detail-darurat';
          tombol.dataset.target = `#${idDetail}`;
          tombol.setAttribute('aria-controls', idDetail);
          tombol.setAttribute('aria-expanded', 'false');
          tombol.innerHTML = `
            <span class="label-detail">${Number(sesi.jumlah_darurat)} darurat</span>
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="5 8 10 13 15 8" />
            </svg>
          `;
          selAksi.appendChild(tombol);

          const barisDetail = document.createElement('tr');
          barisDetail.id = idDetail;
          barisDetail.className = 'baris-detail-darurat';
          barisDetail.setAttribute('colspan', '7');

          const wadah = document.createElement('div');
          wadah.className = 'laci-log-darurat';

          const header = document.createElement('div');
          header.className = 'laci-log-header';
          header.innerHTML = `
            <span class="laci-log-judul">Rincian respons kendaraan darurat</span>
            <span class="laci-log-jumlah">${daftarLog.length} kejadian tercatat</span>
          `;

          const tabel = document.createElement('table');
          tabel.className = 'tabel-log-darurat';
          tabel.innerHTML = `
            <thead>
              <tr>
                <th scope="col">Urutan</th>
                <th scope="col">Jalur asal</th>
                <th scope="col">Waktu deteksi</th>
                <th scope="col">Waktu melintas</th>
                <th scope="col">Durasi respons</th>
              </tr>
            </thead>
            <tbody>
              ${daftarLog
                .map(
                  (log, idx) => `
                <tr class="animasi-ladder" style="--urutan: ${idx}">
                  <td>${idx + 1}</td>
                  <td>${log?.jalur_asal ?? '-'}</td>
                  <td>${this._formatDurasi(log?.waktu_deteksi_detik)}</td>
                  <td>${this._formatDurasi(log?.waktu_melintas_detik)}</td>
                  <td>${this._formatAngka(log?.durasi_respons_detik, 2)} dtk</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          `;

          wadah.appendChild(header);
          wadah.appendChild(tabel);
          barisDetail.appendChild(wadah);

          tbody.appendChild(baris);
          tbody.appendChild(barisDetail);
        } else if (selAksi) {
          const teks = document.createElement('span');
          teks.className = 'teks-tanpa-darurat';
          teks.textContent = '0 darurat';
          selAksi.appendChild(teks);
          tbody.appendChild(baris);
        } else {
          tbody.appendChild(baris);
        }
      }
    }

    // Sinkronkan daftar sesi ke Bento Grid evaluasi (selalu dijalankan)
    this.setDaftarSesi(data);
  }

  /**
   * Menyimpan daftar sesi dari server dan merender ulang seluruh kartu Bento evaluasi,
   * grafik 5 skenario, serta panel Master-Detail riwayat sesi.
   *
   * @param {Object} data
   * @param {Object} data.komparasi
   * @param {Object[]} data.riwayat
   */
  setDaftarSesi(data) {
    const riwayat = Array.isArray(data?.riwayat) ? data.riwayat : [];
    this.#daftarSesi = riwayat.map((sesi) => {
      const id = Number(sesi.id) || 0;
      const cache = this.#detailCache.get(id);
      const detailJalur = Array.isArray(sesi.detail_jalur)
        ? sesi.detail_jalur
        : cache?.detailJalur || null;
      const komposisiArmada = Array.isArray(sesi.komposisi_armada)
        ? sesi.komposisi_armada
        : cache?.komposisiArmada || null;
      const trenAntrean = Array.isArray(sesi.tren_antrean)
        ? sesi.tren_antrean
        : cache?.trenAntrean || null;
      const detailDimuat = Boolean(detailJalur || komposisiArmada || trenAntrean);
      const mode = String(sesi.mode_kontrol || 'STATIS').toUpperCase();
      const durasiStatis = this.#durasiStatisDariDetail(mode, detailJalur);
      const durasiHijauApi = (sesi.durasi_hijau_statis !== null && sesi.durasi_hijau_statis !== undefined && Number.isFinite(Number(sesi.durasi_hijau_statis)))
        ? Number(sesi.durasi_hijau_statis)
        : null;
      const durasiKuningApi = (sesi.durasi_kuning !== null && sesi.durasi_kuning !== undefined && Number.isFinite(Number(sesi.durasi_kuning)))
        ? Number(sesi.durasi_kuning)
        : null;
      const durasiHijauSeragamApi = typeof sesi.durasi_hijau_statis_seragam === 'boolean'
        ? sesi.durasi_hijau_statis_seragam
        : null;

      return {
        id,
        mode,
        strategiResponsif: sesi.strategi_responsif
          ? String(sesi.strategi_responsif).toUpperCase()
          : null,
        durasiHijauStatis: durasiHijauApi ?? durasiStatis.durasiHijauStatis,
        durasiHijauStatisSeragam: durasiHijauSeragamApi ?? durasiStatis.durasiHijauStatisSeragam,
        durasiKuning: durasiKuningApi ?? durasiStatis.durasiKuning,
        skenario: String(sesi.nama_skenario || '-'),
        durasi: Number(sesi.durasi_detik) || 0,
        awt: Number(sesi.rata_waktu_tunggu) || 0,
        totalKendaraanSelesai: Number(sesi.total_kendaraan_selesai) || 0,
        throughput: Number(sesi.throughput_per_menit) || 0,
        ambulans: Number(sesi.jumlah_darurat) || 0,
        responAmbulans: Number(sesi.jumlah_darurat) > 0 &&
          ['number', 'string'].includes(typeof sesi.rata_respon_darurat) &&
          !(typeof sesi.rata_respon_darurat === 'string' && sesi.rata_respon_darurat.trim() === '') &&
          Number.isFinite(Number(sesi.rata_respon_darurat))
          ? Number(sesi.rata_respon_darurat) : null,
        hijauTerbuangDetik:
          sesi.hijau_terbuang_detik === null || sesi.hijau_terbuang_detik === undefined
            ? null
            : Number(sesi.hijau_terbuang_detik),
        hijauTerbuangPersen:
          sesi.hijau_terbuang_persen === null || sesi.hijau_terbuang_persen === undefined
            ? null
            : Number(sesi.hijau_terbuang_persen),
        jumlahEarlyCutoff:
          sesi.jumlah_early_cutoff === null || sesi.jumlah_early_cutoff === undefined
            ? null
            : Number(sesi.jumlah_early_cutoff),
        jumlahStarvationGuard:
          sesi.jumlah_starvation_guard === null || sesi.jumlah_starvation_guard === undefined
            ? null
            : Number(sesi.jumlah_starvation_guard),
        logDarurat: Array.isArray(sesi.log_darurat) ? sesi.log_darurat : [],
        detailJalur,
        komposisiArmada,
        trenAntrean,
        detailDimuat,
        dibuat_pada: sesi.created_at,
      };
    });

    this._renderBentoEvaluasi();
    this._renderGrafikSkenario();
    this._renderMasterDaftar();
    if (this.#daftarSesi.length > 0 && !this.#sesiTerpilih) {
      this.#sesiTerpilih = this.#daftarSesi[0];
      this._renderDetailSesi(this.#sesiTerpilih);
    } else if (this.#daftarSesi.length === 0) {
      this.#sesiTerpilih = null;
      this._renderDetailKosong();
    }
  }

  /**
   * Menyetel instance ApiService untuk muat/hapus riwayat sesi dari server.
   *
   * @param {ApiService} api
   */
  setApi(api) {
    this.#api = api;
  }

  /**
   * Mengembalikan konfigurasi event aktif (kedatangan/bubaran) untuk payload penyimpanan sesi.
   *
   * @returns {{ event_aktif: string, fase: string, skenario: string }}
   */
  ambilKonfigurasiEvent() {
    return {
      event_aktif: this.state?.eventAktif || 'kuliah_normal',
      fase: this.state?.fase || 'KEDATANGAN',
      skenario: this.state?.skenario || 'KULIAH_NORMAL',
    };
  }

  /**
   * Memuat riwayat sesi dari server dan merender ulang Bento, Master, dan Detail.
   */
  async muatDataRiwayat() {
    if (!this.#api) return;
    try {
      const data = await this.#api.muatRiwayatDanKomparasi();
      const riwayat = Array.isArray(data?.riwayat) ? data.riwayat : [];
      this.setDaftarSesi({ komparasi: data.komparasi, riwayat });
      this._renderMasterDaftar();
      if (this.#daftarSesi.length > 0) {
        this.#sesiTerpilih = this.#daftarSesi[0];
        this._renderDetailSesi(this.#sesiTerpilih);
      } else {
        this.#sesiTerpilih = null;
        this._renderDetailKosong();
      }
    } catch (err) {
      this.setDaftarSesi({ komparasi: null, riwayat: [] });
      this.tampilkanToast(err.message || 'Gagal memuat riwayat.', 'error');
    }
  }

  /**
   * Mengawasi visibility `#bagian-riwayat` agar animasi Bento Grid & daftar sesi
   * berjalan saat pertama kali masuk viewport.
   */
  _awasiScrollRevealBento() {
    const bagian = document.getElementById('bagian-riwayat');
    if (!bagian) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            bagian.classList.add('sudah-terlihat');

            // Header & tombol filter skenario — ladder 35ms per item
            const header = bagian.querySelector('.header-bagian');
            const pilList = bagian.querySelectorAll('.pil-skenario');
            if (header) {
              header.classList.add('animasi-ladder');
              header.style.setProperty('--urutan', '0');
            }
            pilList.forEach((pil, i) => {
              pil.classList.add('animasi-ladder');
              pil.style.setProperty('--urutan', String(i + 1));
            });

            // Keempat kartu Bento Grid — gentle spring 0.58s, delay bertahap
            const kartuList = bagian.querySelectorAll('.bento-kartu');
            const delaiKartu = [40, 120, 200, 280];
            kartuList.forEach((kartu, i) => {
              kartu.classList.add('animasi-masuk');
              kartu.style.animationName = 'springMasukBento';
              kartu.style.animationDuration = '580ms';
              kartu.style.animationTimingFunction = 'cubic-bezier(0.22, 1.28, 0.36, 1)';
              kartu.style.animationFillMode = 'both';
              kartu.style.animationDelay = `${delaiKartu[i] ?? 280}ms`;
              kartu.style.setProperty('--urutan', String(i));
            });

            // Trigger ulang animasi Bento agar angka & diagram mulai saat tampak
            this._renderBentoEvaluasi();
            this._renderGrafikSkenario();
            this._renderMasterDaftar();

            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.18 }
    );
    observer.observe(bagian);
  }

  /**
   * Merender daftar kartu sesi pada panel Master (kiri) berdasarkan #filterMode.
   * Item pertama (terbaru) aktif secara default jika belum ada yang dipilih.
   */
  /**
   * Merender daftar kartu sesi pada panel Master (kiri) berdasarkan #filterMode.
   * Item pertama (terbaru) aktif secara default jika belum ada yang dipilih.
   * @param {Object} [opsi]
   * @param {boolean} [opsi.hindariLadder=false] - Jika true, jangan pasang kelas animasi ladder
   *       (digunakan saat klik baris agar daftar kiri tetap stabil, hanya highlight aktif).
   */
  #kunciStrategiSesi(sesi) {
    if (!sesi || sesi.mode !== 'RESPONSIF') return 'STATIS';
    return sesi.strategiResponsif === 'SIKLUS' ? 'SIKLUS' : 'BOBOT';
  }

  #durasiStatisDariDetail(mode, detailJalur) {
    if (String(mode || 'STATIS').toUpperCase() !== 'STATIS') {
      return { durasiHijauStatis: null, durasiHijauStatisSeragam: null, durasiKuning: null };
    }
    const daftar = Array.isArray(detailJalur)
      ? detailJalur.filter((j) => j && j.durasi_hijau_statis !== null && j.durasi_hijau_statis !== undefined && Number.isFinite(Number(j.durasi_hijau_statis)))
      : [];
    if (daftar.length === 0) {
      return { durasiHijauStatis: null, durasiHijauStatisSeragam: null, durasiKuning: null };
    }

    const nilaiHijau = daftar.map((j) => Number(j.durasi_hijau_statis));
    const nilaiKuning = daftar
      .filter((j) => j.durasi_kuning !== null && j.durasi_kuning !== undefined && Number.isFinite(Number(j.durasi_kuning)))
      .map((j) => Number(j.durasi_kuning));

    const seragamHijau = nilaiHijau.every((n) => Math.abs(n - nilaiHijau[0]) < 0.001);
    const seragamKuning = nilaiKuning.length === 0 || nilaiKuning.every((n) => Math.abs(n - nilaiKuning[0]) < 0.001);

    return {
      durasiHijauStatis: seragamHijau ? nilaiHijau[0] : null,
      durasiHijauStatisSeragam: seragamHijau,
      durasiKuning: seragamKuning && nilaiKuning.length > 0 ? nilaiKuning[0] : null,
    };
  }

  #formatDurasiHijauStatis(detik) {
    const angka = Number(detik);
    if (!Number.isFinite(angka) || angka <= 0) return null;
    return `${Number.isInteger(angka) ? angka.toFixed(0) : this._formatAngka(angka, 1)}d`;
  }

  #labelModeRingkasSesi(sesi) {
    const kunci = this.#kunciStrategiSesi(sesi);
    const durasi = this.#formatDurasiHijauStatis(sesi?.durasiHijauStatis);
    if (kunci === 'STATIS') {
      if (durasi) return `Statis · ${durasi}`;
      if (sesi?.durasiHijauStatisSeragam === false) return 'Statis';
      return 'Statis';
    }
    return kunci === 'SIKLUS' ? 'Siklus' : 'Bobot';
  }

  #labelBadgeInspektur(sesi) {
    const kunci = this.#kunciStrategiSesi(sesi);
    if (kunci === 'STATIS') {
      const durasi = this.#formatDurasiHijauStatis(sesi?.durasiHijauStatis);
      return durasi ? `Statis · ${durasi}` : 'Statis';
    }
    return kunci === 'SIKLUS' ? 'Siklus' : 'Bobot';
  }

  #sesiCocokFilterMode(sesi, filterMode = this.#filterMode) {
    if (filterMode === 'semua') return true;
    return this.#kunciStrategiSesi(sesi) === filterMode.toUpperCase();
  }

  _bersihkanAnimasiTabInspektor() {
    const state = this._animasiTabInspektorAktif;
    if (!state) return;
    if (state.timer) clearTimeout(state.timer);
    if (state.itemTerakhir && state.handler) {
      state.itemTerakhir.removeEventListener('animationend', state.handler);
    }
    for (const panel of Object.values(this.detailTabPanelMap || {})) {
      panel?.classList.remove('inspektor-tab-masuk');
    }
    this._animasiTabInspektorAktif = null;
  }

  _mulaiAnimasiTabInspektor(panel, tab) {
    this._bersihkanAnimasiTabInspektor();
    if (!panel || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const selectorTerakhir = {
      performa: ':scope > .detail-seksi-blok',
      jalur: '.detail-jalur-kartu:nth-child(4)',
      armada: '.detail-log-ambulans > *:last-child',
    }[tab];
    void panel.offsetWidth;
    const itemTerakhir = selectorTerakhir ? panel.querySelector(selectorTerakhir) : null;
    const waktuMulai = performance.now();
    panel.classList.add('inspektor-tab-masuk');

    const state = { panel, itemTerakhir, handler: null, timer: null };
    const selesai = () => {
      if (this._animasiTabInspektorAktif === state) this._bersihkanAnimasiTabInspektor();
    };
    const handler = (event) => {
      if (event.target !== itemTerakhir || event.animationName !== 'inspektorTabMasukSpring') return;
      if (performance.now() - waktuMulai < 330) return;
      selesai();
    };
    if (itemTerakhir) itemTerakhir.addEventListener('animationend', handler);
    state.handler = handler;
    state.timer = setTimeout(selesai, 700);
    this._animasiTabInspektorAktif = state;
  }

  _pilihSesiRiwayat(sesi, { hindariLadder = false, filterBerubah = false } = {}) {
    this._sembunyikanHoverDetailTren();
    const idSebelumnya = this.#sesiTerpilih?.id ?? null;
    const berubah = (sesi?.id ?? null) !== idSebelumnya;
    if (berubah || (filterBerubah && sesi)) this._bersihkanAnimasiTabInspektor();
    this.#sesiTerpilih = sesi;
    this._renderMasterDaftar({ hindariLadder });
    if (berubah) {
      if (this.#sesiTerpilih) this._renderDetailSesi(this.#sesiTerpilih);
      else this._renderDetailKosong();
    }
    if ((berubah || filterBerubah) && this.#sesiTerpilih) {
      const tab = this.#detailTabAktif;
      this._mulaiAnimasiTabInspektor(this.detailTabPanelMap?.[tab], tab);
    }
  }

  _setTabDetail(tab, { instan = false } = {}) {
    const tabValid = ['performa', 'jalur', 'armada'].includes(tab) ? tab : 'performa';
    if (tabValid === this.#detailTabAktif) return;

    this._sembunyikanHoverDetailTren();
    this._bersihkanAnimasiTabInspektor();
    this.#detailTabAktif = tabValid;

    if (this.detailTabBar) {
      this.detailTabBar.dataset.tabAktif = tabValid;
    }
    for (const tombol of this.detailTabBtnList) {
      const aktif = String(tombol.dataset.detailTab || '').toLowerCase() === tabValid;
      tombol.classList.toggle('is-aktif', aktif);
      tombol.setAttribute('aria-selected', String(aktif));
    }

    const wrapper = this.detailTabViewport;
    const panelMasuk = this.detailTabPanelMap?.[tabValid] || null;
    const gerakDikurangi = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const skipAnimasi = Boolean(instan || gerakDikurangi);
    const startHeight = wrapper && !skipAnimasi ? wrapper.getBoundingClientRect().height : 0;

    for (const [kunci, panel] of Object.entries(this.detailTabPanelMap || {})) {
      if (!panel) continue;
      const aktif = kunci === tabValid;
      if (aktif) {
        panel.classList.toggle('is-instan', skipAnimasi);
        if (!skipAnimasi) {
          panel.classList.remove('is-active');
          void panel.offsetWidth;
        }
        panel.classList.add('is-active');
        panel.removeAttribute('inert');
        panel.setAttribute('aria-hidden', 'false');
      } else {
        panel.classList.remove('is-active', 'is-instan', 'inspektor-tab-masuk');
        panel.setAttribute('inert', '');
        panel.setAttribute('aria-hidden', 'true');
      }
    }

    this.#morphTinggiViewport(wrapper, panelMasuk, startHeight, {
      instan: skipAnimasi,
      clipMargin: 14,
    });
    if (!skipAnimasi) this._mulaiAnimasiTabInspektor(panelMasuk, tabValid);
  }

  _renderMasterDaftar({ hindariLadder = false } = {}) {
    const wadah = document.getElementById('daftar-sesi-master');
    const elJumlah = document.getElementById('eval-jumlah-riwayat');
    if (!wadah) return;

    const daftar = this.#daftarSesi.filter((s) => this.#sesiCocokFilterMode(s));

    if (elJumlah) {
      elJumlah.textContent = `${daftar.length} sesi`;
      elJumlah.dataset.target = String(daftar.length);
      if (daftar.length === 0) {
        delete elJumlah.dataset.nilaiTerakhir;
      }
    }

    // Default: pilih sesi terbaru bila belum ada seleksi
    if (!this.#sesiTerpilih || !daftar.some((s) => s.id === this.#sesiTerpilih.id)) {
      this.#sesiTerpilih = daftar.length > 0 ? daftar[0] : null;
    }

    if (daftar.length === 0) {
      wadah.innerHTML = `
        <div class="master-empty">
          <span class="master-empty-teks">Belum ada sesi tersimpan</span>
        </div>
      `;
      if (!this.#sesiTerpilih) {
        this._renderDetailKosong();
      }
      return;
    }

    wadah.innerHTML = '';
    for (const [index, sesi] of daftar.entries()) {
      const aktif = this.#sesiTerpilih && sesi.id === this.#sesiTerpilih.id ? ' aktif' : '';
      const waktu = sesi.dibuat_pada
        ? new Date(sesi.dibuat_pada).toLocaleString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })
        : '-';
      const elKartu = document.createElement('article');
      elKartu.className = `kartu-sesi${aktif}`;
      if (!hindariLadder) elKartu.classList.add('animasi-ladder');
      elKartu.dataset.id = sesi.id;
      elKartu.role = 'button';
      elKartu.tabIndex = 0;
      elKartu.setAttribute('aria-pressed', aktif ? 'true' : 'false');
      if (!hindariLadder) elKartu.style.setProperty('--urutan', String(index));
      const kunciStrategi = this.#kunciStrategiSesi(sesi);
      const durasiBadge = this.#formatDurasiHijauStatis(sesi.durasiHijauStatis);
      const labelModeRiwayat = kunciStrategi === 'STATIS'
        ? (durasiBadge ? `Statis · ${durasiBadge}` : 'Statis')
        : (kunciStrategi === 'SIKLUS' ? 'Siklus' : 'Bobot');
      const kelasDurasi = kunciStrategi === 'STATIS' && durasiBadge ? ' ada-durasi' : '';
      elKartu.innerHTML = `
        <div class="kartu-sesi-kepala">
          <span class="kartu-sesi-mode badge-mode mode-${kunciStrategi.toLowerCase()}${kelasDurasi}">${labelModeRiwayat}</span>
          <span class="kartu-sesi-waktu">${waktu}</span>
        </div>
        <div class="kartu-sesi-isi">
          <span class="kartu-sesi-skenario">${this._escapeHtml(this._labelSkenario(sesi.skenario))}</span>
          <div class="kartu-sesi-metrik">
            <span class="kartu-sesi-metakunci">AWT</span>
            <span class="kartu-sesi-metranilai">${this._formatAngka(sesi.awt, 2)} dtk</span>
            <span class="kartu-sesi-metakunci">Throughput</span>
            <span class="kartu-sesi-metranilai">${this._formatAngka(sesi.throughput, 1)} kend/mnt</span>
          </div>
        </div>
        <div class="kartu-sesi-footer">
          <span class="kartu-sesi-darurat">${sesi.ambulans} darurat</span>
        </div>
      `;
      wadah.appendChild(elKartu);
    }

    // Event klik item master
    for (const el of wadah.querySelectorAll('.kartu-sesi')) {
      const id = Number(el.dataset.id);
      const pilih = () => {
        if (this.#sesiTerpilih?.id === id) return;
        const sesi = this.#daftarSesi.find((s) => s.id === id);
        if (sesi) this._pilihSesiRiwayat(sesi, { hindariLadder: true });
      };
      el.addEventListener('click', pilih);
      el.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          pilih();
        }
      });
    }
  }

  /**
   * Merender panel Detail (kanan) untuk satu sesi yang dipilih.
   * @param {Object} sesi
   */
  _renderDetailSesi(sesi) {
    const elJudul = document.getElementById('detail-judul-sesi');
    const elBadge = document.getElementById('detail-badge-mode');
    const elDurasi = document.getElementById('detail-durasi');
    const elAwat = document.getElementById('detail-awt');
    const elThroughput = document.getElementById('detail-throughput');
    const elAmbulans = document.getElementById('detail-ambulans-count');
    const elSubJudul = document.getElementById('detail-subjudul-sesi');
    const elAwatBadge = document.getElementById('detail-awt-badge');
    const elLog = document.getElementById('detail-log-ambulans');
    const elBtnHapus = document.getElementById('btn-hapus-sesi');
    const elInfoSesi = document.getElementById('detail-info-sesi');

    if (elJudul) {
      elJudul.textContent = `Sesi #${sesi.id} · ${this._labelSkenario(sesi.skenario)}`;
    }
    if (elBadge) {
      const kunciStrategi = this.#kunciStrategiSesi(sesi);
      elBadge.textContent = this.#labelBadgeInspektur(sesi);
      elBadge.className = `detail-badge mode-${kunciStrategi.toLowerCase()}`;
    }
    if (elSubJudul) {
      const totalKeluar = Array.isArray(sesi.komposisiArmada) && sesi.komposisiArmada.length > 0
        ? sesi.komposisiArmada.reduce((acc, a) => acc + (Number(a.jumlah_kendaraan) || 0), 0)
        : (Array.isArray(sesi.detailJalur) && sesi.detailJalur.length > 0
          ? sesi.detailJalur.reduce((acc, j) => acc + (Number(j.total_selesai) || 0), 0)
          : null);
      const lewat = Number(sesi.totalKendaraanSelesai) || 0;
      const masihDiSimpang = totalKeluar !== null ? Math.max(0, lewat - totalKeluar) : null;
      const rincianLewat = totalKeluar === null
        ? `${lewat} melintas`
        : `${lewat} melintas · ${totalKeluar} keluar · ${masihDiSimpang} tersisa`;
      elSubJudul.textContent = `Durasi ${this._formatDurasi(sesi.durasi)} · ${rincianLewat}`;
    }
    if (elDurasi) {
      const durasi = Number(sesi.durasi) || 0;
      elDurasi.dataset.target = String(durasi);
      this.animasikanAngkaKe(elDurasi, durasi, {
        durasiMs: 450,
        desimal: 0,
        formatFn: (v) => this._formatDurasi(Math.max(0, Math.round(Number(v) || 0))),
      });
    }
    if (elAwat) {
      elAwat.dataset.target = String(sesi.awt);
      this.animasikanAngkaKe(elAwat, sesi.awt, { durasiMs: 450, desimal: 2, suffix: ' dtk' });
    }
    if (elThroughput) {
      elThroughput.dataset.target = String(sesi.totalKendaraanSelesai);
      this.animasikanAngkaKe(elThroughput, sesi.totalKendaraanSelesai, { durasiMs: 450, desimal: 0, suffix: ' kend' });
    }
    if (elAmbulans) {
      elAmbulans.dataset.target = String(sesi.ambulans);
      this.animasikanAngkaKe(elAmbulans, sesi.ambulans, { durasiMs: 450, desimal: 0, suffix: ' unit' });
    }
    if (elAwatBadge) elAwatBadge.textContent = `AWT ${this._formatAngka(sesi.awt, 2)} dtk`;

    if (elBtnHapus) {
      elBtnHapus.disabled = false;
      elBtnHapus.onclick = () => this._hapusSesi(sesi.id);
    }

    // Animasi masuk awal hanya sekali saat halaman pertama kali menampilkan detail
    if (!this.#inspekturSudahRenderAwal) {
      this.#inspekturSudahRenderAwal = true;
      const detailPanel = document.getElementById('panel-detail-sesi');
      if (detailPanel) {
        this._transisiMasukDetail(detailPanel);
      }
    }

    if (elLog) {
      const daftarLog = Array.isArray(sesi.logDarurat) ? sesi.logDarurat : [];
      const elLogJudul = document.querySelector('.detail-log-judul');
      const elLogJumlah = document.getElementById('detail-log-jumlah');
      if (elLogJudul && elLogJumlah) {
        elLogJudul.innerHTML = `Catatan Log Ambulans <span id="detail-log-jumlah">(${daftarLog.length} Kejadian)</span>`;
      }
      if (daftarLog.length === 0) {
        const delayAwalLog = this._masterDetailSudahKoreografi ? 40 : 340;
        elLog.innerHTML = `<p class="detail-log-kosong" style="--delay-awal-log: ${delayAwalLog}ms">Tidak ada panggilan darurat pada sesi ini.</p>`;
      } else {
        const delayAwalLog = this._masterDetailSudahKoreografi ? 40 : 340;
        elLog.innerHTML = `
          <table class="tabel-log-darurat">
            <thead>
              <tr>
                <th scope="col">Urutan</th>
                <th scope="col">Jalur asal</th>
                <th scope="col">Deteksi</th>
                <th scope="col">Respon</th>
                <th scope="col">Hold</th>
              </tr>
            </thead>
            <tbody style="--delay-awal-log: ${delayAwalLog}ms;">
              ${daftarLog
                .map(
                  (log, idx) => {
                    const holdDetik = (log?.durasi_hold_detik !== null && log?.durasi_hold_detik !== undefined && Number.isFinite(Number(log.durasi_hold_detik)))
                      ? Number(log.durasi_hold_detik)
                      : null;
                    const adaHold = holdDetik !== null && holdDetik > 0;
                    const badgeHold = adaHold
                      ? `<span class="badge-hold-log is-hold">Phase-Hold ${this._formatAngka(holdDetik, 2)} dtk</span>`
                      : `<span class="badge-hold-log is-langsung">Tanpa Hold</span>`;
                    return `
                  <tr class="baris-log-ambulans-masuk" style="--urutan-log: ${idx}">
                    <td>${idx + 1}</td>
                    <td>${this._escapeHtml(log?.jalur_asal ?? '-')}</td>
                    <td>${this._formatDurasi(log?.waktu_deteksi_detik)}</td>
                    <td>${this._formatAngka(log?.waktu_respon_detik, 2)} dtk</td>
                    <td>${badgeHold}</td>
                  </tr>
                `;
                  }
                )
                .join('')}
            </tbody>
          </table>
        `;
      }
    }

    this.#renderDetailTren(sesi);
    this.#renderDetailJalurDanLampu(sesi);
    this.#renderDetailArmada(sesi);

    if (!sesi.detailDimuat && this.#api && sesi.id > 0) {
      this.#muatDetailSesiLengkap(sesi.id);
    }

    if (elInfoSesi) {
      const waktu = sesi.dibuat_pada
        ? new Date(sesi.dibuat_pada).toLocaleString('id-ID', {
            day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
          })
        : '-';
      elInfoSesi.textContent = `Disimpan ${waktu}`;
    }
  }

  async #muatDetailSesiLengkap(idSesi) {
    try {
      const detail = await this.#api.muatDetailSesi(idSesi);
      const paket = {
        detailJalur: Array.isArray(detail?.detail_jalur) ? detail.detail_jalur : [],
        komposisiArmada: Array.isArray(detail?.komposisi_armada) ? detail.komposisi_armada : [],
        trenAntrean: Array.isArray(detail?.tren_antrean) ? detail.tren_antrean : [],
      };
      this.#detailCache.set(idSesi, paket);

      const target = this.#daftarSesi.find((s) => s.id === idSesi);
      if (target) {
        Object.assign(target, paket, {
          detailDimuat: true,
          ...this.#durasiStatisDariDetail(target.mode, target.detailJalur),
          logDarurat: Array.isArray(detail?.log_darurat) ? detail.log_darurat : target.logDarurat,
          hijauTerbuangDetik:
            detail?.hijau_terbuang_detik === null || detail?.hijau_terbuang_detik === undefined
              ? target.hijauTerbuangDetik
              : Number(detail.hijau_terbuang_detik),
          hijauTerbuangPersen:
            detail?.hijau_terbuang_persen === null || detail?.hijau_terbuang_persen === undefined
              ? target.hijauTerbuangPersen
              : Number(detail.hijau_terbuang_persen),
          jumlahEarlyCutoff:
            detail?.jumlah_early_cutoff === null || detail?.jumlah_early_cutoff === undefined
              ? target.jumlahEarlyCutoff
              : Number(detail.jumlah_early_cutoff),
          jumlahStarvationGuard:
            detail?.jumlah_starvation_guard === null || detail?.jumlah_starvation_guard === undefined
              ? target.jumlahStarvationGuard
              : Number(detail.jumlah_starvation_guard),
        });
        if (this.#sesiTerpilih?.id === idSesi) {
          this.#renderDetailTren(target);
          this.#renderDetailJalurDanLampu(target);
          this.#renderDetailArmada(target);
          const elBadge = document.getElementById('detail-badge-mode');
          if (elBadge) elBadge.textContent = this.#labelBadgeInspektur(target);
          const elSubJudul = document.getElementById('detail-subjudul-sesi');
          if (elSubJudul) {
            const totalKeluar = Array.isArray(target.komposisiArmada) && target.komposisiArmada.length > 0
              ? target.komposisiArmada.reduce((acc, a) => acc + (Number(a.jumlah_kendaraan) || 0), 0)
              : (Array.isArray(target.detailJalur) && target.detailJalur.length > 0
                ? target.detailJalur.reduce((acc, j) => acc + (Number(j.total_selesai) || 0), 0)
                : null);
            const lewat = Number(target.totalKendaraanSelesai) || 0;
            const masihDiSimpang = totalKeluar !== null ? Math.max(0, lewat - totalKeluar) : null;
            const rincianLewat = totalKeluar === null
              ? `${lewat} melintas`
              : `${lewat} melintas · ${totalKeluar} keluar · ${masihDiSimpang} tersisa`;
            elSubJudul.textContent = `Durasi ${this._formatDurasi(target.durasi)} · ${rincianLewat}`;
          }
        }
        this._renderMasterDaftar({ hindariLadder: true });
      }
    } catch {
      // Abaikan diam-diam bila offline/statis; state kosong tetap aman
    }
  }

  _sembunyikanHoverDetailTren(grafik = document.querySelector('.detail-tren-grafik')) {
    if (!grafik) return;
    for (const el of grafik.querySelectorAll('.is-tampil')) el.classList.remove('is-tampil');
    grafik.querySelector('.spark-tooltip')?.setAttribute('aria-hidden', 'true');
  }

  #renderDetailTren(sesi) {
    const wadah = document.getElementById('detail-tren-wadah');
    const meta = document.getElementById('detail-tren-meta');
    if (!wadah) return;

    const titik = Array.isArray(sesi?.trenAntrean) ? sesi.trenAntrean : [];
    if (meta) meta.textContent = `${titik.length} titik`;

    if (titik.length === 0) {
      wadah.innerHTML = `<p class="detail-log-kosong">${sesi?.detailDimuat ? 'Belum ada data tren antrean.' : 'Memuat tren antrean...'}</p>`;
      return;
    }

    if (titik.length < 2) {
      wadah.innerHTML = `<p class="detail-log-kosong">Data tren antrean terlalu sedikit untuk digambar.</p>`;
      return;
    }

    const lebar = 480;
    const tinggi = 104;
    const padX = 8;
    const padY = 10;
    const waktuTitik = titik.map((t, idx) =>
      t.waktu_detik !== null && t.waktu_detik !== undefined && Number.isFinite(Number(t.waktu_detik))
        ? Number(t.waktu_detik)
        : (Number(sesi.durasi) || 0) * idx / (titik.length - 1));
    const maxW = Math.max(...waktuTitik, 1);
    const minW = Math.min(...waktuTitik, 0);
    const rentangW = Math.max(maxW - minW, 1);
    const maxSmp = Math.max(...titik.map((t) => Number(t.antrean_smp) || 0), 1);

    const posisi = titik.map((t, idx) => {
      const x = padX + ((waktuTitik[idx] - minW) / rentangW) * (lebar - padX * 2);
      const y = tinggi - padY - ((Number(t.antrean_smp) || 0) / maxSmp) * (tinggi - padY * 2);
      return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
    });
    const koordinat = posisi.map(({ x, y }, idx) => `${idx === 0 ? 'M' : 'L'}${x},${y}`);

    const dGaris = koordinat.join(' ');
    const xAkhir = titik.length === 1 ? lebar / 2 : lebar - padX;
    const xAwal = titik.length === 1 ? lebar / 2 : padX;
    const dArea = `${dGaris} L${xAkhir.toFixed(1)},${(tinggi - padY).toFixed(1)} L${xAwal.toFixed(1)},${(tinggi - padY).toFixed(1)} Z`;

    wadah.innerHTML = `
      <div class="detail-tren-grafik is-aktif-hover">
      <svg class="detail-tren-svg" viewBox="0 0 ${lebar} ${tinggi}" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="grad-tren-detail" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#2563eb" stop-opacity="0.22" />
            <stop offset="100%" stop-color="#2563eb" stop-opacity="0.01" />
          </linearGradient>
        </defs>
        <path d="${dArea}" fill="url(#grad-tren-detail)"></path>
        <path d="${dGaris}" fill="none" stroke="#2563eb" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path>
      </svg>
      <div class="spark-crosshair" aria-hidden="true"></div>
      <div class="spark-titik" aria-hidden="true"></div>
      <div class="spark-tooltip" role="tooltip" aria-hidden="true"></div>
      </div>
      <div class="detail-tren-sumbu">
        <span>${this._formatDurasi(minW)}</span>
        <span>Puncak ${this._formatAngka(maxSmp, 1)} SMP</span>
        <span>${this._formatDurasi(maxW)}</span>
      </div>
    `;

    const grafik = wadah.querySelector('.detail-tren-grafik');
    const garis = grafik.querySelector('.spark-crosshair');
    const penanda = grafik.querySelector('.spark-titik');
    const tooltip = grafik.querySelector('.spark-tooltip');
    grafik.addEventListener('pointermove', (event) => {
      const rect = grafik.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const xKursor = Math.max(0, Math.min(lebar, (event.clientX - rect.left) / rect.width * lebar));
      let idx = 0;
      for (let i = 1; i < posisi.length; i++) {
        if (Math.abs(posisi[i].x - xKursor) < Math.abs(posisi[idx].x - xKursor)) idx = i;
      }
      const t = titik[idx];
      const x = posisi[idx].x / lebar;
      const y = posisi[idx].y / tinggi;
      garis.style.left = `${x * 100}%`;
      penanda.style.left = `${x * 100}%`;
      penanda.style.top = `${y * 100}%`;
      const kend = t.antrean_kend;
      const waktu = waktuTitik[idx];
      const metaTitik = kend !== null && kend !== undefined && Number.isFinite(Number(kend))
        ? `${Number(kend)} kend · ${this._formatDurasi(waktu)}`
        : this._formatDurasi(waktu);
      tooltip.innerHTML = `<span class="spark-tooltip-nilai">${this._formatAngka(Number(t.antrean_smp) || 0, 2)} SMP</span><span class="spark-tooltip-meta">${metaTitik}</span>`;
      garis.classList.add('is-tampil');
      penanda.classList.add('is-tampil');
      tooltip.classList.add('is-tampil');
      tooltip.setAttribute('aria-hidden', 'false');
      const lebarLokal = grafik.clientWidth;
      const tinggiLokal = grafik.clientHeight;
      const xLokal = x * lebarLokal;
      const yLokal = y * tinggiLokal;
      const tipW = tooltip.offsetWidth;
      const tipH = tooltip.offsetHeight;
      let kiri = xLokal + 8;
      if (kiri + tipW > lebarLokal - 2) kiri = xLokal - tipW - 8;
      tooltip.style.left = `${Math.max(2, Math.min(kiri, lebarLokal - tipW - 2))}px`;
      tooltip.style.top = `${Math.max(2, Math.min(yLokal - tipH / 2, tinggiLokal - tipH - 2))}px`;
    });
    for (const event of ['pointerleave', 'pointercancel']) {
      grafik.addEventListener(event, () => this._sembunyikanHoverDetailTren(grafik));
    }
  }

  #renderDetailJalurDanLampu(sesi) {
    const wadahLampu = document.getElementById('detail-lampu-ringkas');
    const wadahJalur = document.getElementById('detail-jalur-tubuh');
    const meta = document.getElementById('detail-jalur-meta');

    if (wadahLampu) {
      const formatOps = (val, dec, suffix = '') =>
        val === null || val === undefined || !Number.isFinite(Number(val))
          ? '-'
          : `${this._formatAngka(val, dec)}${suffix}`;

      wadahLampu.innerHTML = `
        <div class="detail-lampu-item">
          <span class="detail-lampu-label">Hijau Terbuang</span>
          <span class="detail-lampu-nilai">${formatOps(sesi?.hijauTerbuangDetik, 1, ' dtk')}</span>
        </div>
        <div class="detail-lampu-item">
          <span class="detail-lampu-label">Rasio Terbuang</span>
          <span class="detail-lampu-nilai">${formatOps(sesi?.hijauTerbuangPersen, 1, '%')}</span>
        </div>
        <div class="detail-lampu-item">
          <span class="detail-lampu-label">Early Cutoff</span>
          <span class="detail-lampu-nilai">${formatOps(sesi?.jumlahEarlyCutoff, 0, 'x')}</span>
        </div>
        <div class="detail-lampu-item">
          <span class="detail-lampu-label">Starvation Guard</span>
          <span class="detail-lampu-nilai">${formatOps(sesi?.jumlahStarvationGuard, 0, 'x')}</span>
        </div>
      `;
    }

    if (!wadahJalur) return;
    const daftar = Array.isArray(sesi?.detailJalur) ? sesi.detailJalur : [];
    const modeStatis = this.#kunciStrategiSesi(sesi) === 'STATIS';
    const hijauSeragam = this.#formatDurasiHijauStatis(sesi?.durasiHijauStatis);
    const kuningSeragam = (sesi?.durasiKuning !== null && sesi?.durasiKuning !== undefined && Number.isFinite(Number(sesi.durasiKuning)))
      ? `${Number.isInteger(Number(sesi.durasiKuning)) ? Number(sesi.durasiKuning).toFixed(0) : this._formatAngka(Number(sesi.durasiKuning), 1)}d`
      : null;
    const teksHijauKuning = (hijauSeragam || kuningSeragam)
      ? `Hijau ${hijauSeragam || '-'}${kuningSeragam ? ` · Kuning ${kuningSeragam}` : ''}`
      : null;
    if (meta) {
      if (modeStatis && hijauSeragam && teksHijauKuning) {
        const pill = meta.firstElementChild;
        if (
          !pill ||
          !pill.classList.contains('detail-jalur-meta-pill') ||
          pill.textContent !== teksHijauKuning
        ) {
          meta.innerHTML = `<span class="detail-jalur-meta-pill">${teksHijauKuning}</span>`;
        }
      } else {
        const teksLengan = `${daftar.length} lengan`;
        if (meta.textContent !== teksLengan) meta.textContent = teksLengan;
      }
    }

    if (daftar.length === 0) {
      wadahJalur.innerHTML = `<p class="detail-log-kosong">${sesi?.detailDimuat ? 'Belum ada data detail jalur.' : 'Memuat metrik jalur...'}</p>`;
      return;
    }

    const fmt = (v, d = 1, s = '') =>
      v === null || v === undefined || !Number.isFinite(Number(v)) ? '-' : `${this._formatAngka(v, d)}${s}`;
    const fmtInt = (v) =>
      v === null || v === undefined || !Number.isFinite(Number(v)) ? '-' : String(Math.round(Number(v)));

    const maksSelesai = Math.max(...daftar.map((j) => Number(j.total_selesai) || 0), 1);
    const maksSmp = Math.max(...daftar.map((j) => Number(j.antrean_akhir_smp) || 0), 1);

    const kartu = daftar
      .map((j, idx) => {
        const nama = String(j.jalur || '-').toUpperCase();
        const selesai = Number(j.total_selesai) || 0;
        const antreanKend = Number(j.antrean_akhir_kend);
        const antreanSmp = Number(j.antrean_akhir_smp);
        const smpValid = Number.isFinite(antreanSmp);
        const kendValid = Number.isFinite(antreanKend);
        const pctSelesai = Math.max(0, Math.min(100, (selesai / maksSelesai) * 100));
        const labelAntrean = kendValid ? `${fmtInt(antreanKend)} kend` : (smpValid ? `${this._formatAngka(antreanSmp, 1)} SMP` : '-');
        const hijauStatis = this.#formatDurasiHijauStatis(j.durasi_hijau_statis ?? sesi?.durasiHijauStatis);
        const kuningStatis = fmt(j.durasi_kuning ?? sesi?.durasiKuning, 1, 'd');
        const stripStatis = (modeStatis && !hijauSeragam)
          ? `
            <div class="detail-jalur-statis">
              <span>Hijau ${hijauStatis || '-'}</span>
              <span>·</span>
              <span>Kuning ${kuningStatis}</span>
            </div>
          `
          : '';
        return `
          <article class="detail-jalur-kartu" style="--urutan-jalur:${idx}">
            <div class="detail-jalur-kepala">
              <span class="detail-jalur-nama">${this._escapeHtml(nama)}</span>
              <span class="detail-jalur-smp">${smpValid ? this._formatAngka(antreanSmp, 1) : '-'} <small>SMP</small></span>
            </div>
            ${stripStatis}
            <div class="detail-jalur-bar-wrap" aria-label="Perbandingan kendaraan selesai per lengan">
              <div class="detail-jalur-bar-track">
                <div class="detail-jalur-bar-isi" style="width:${pctSelesai.toFixed(2)}%"></div>
              </div>
              <div class="detail-jalur-bar-meta">
                <span class="detail-jalur-bar-label">Selesai keluar</span>
                <span class="detail-jalur-bar-nilai">${selesai} kend</span>
              </div>
            </div>
            <div class="detail-jalur-metrik">
              <div class="detail-jalur-metrik-item">
                <span class="detail-jalur-metrik-label">Antrean akhir</span>
                <span class="detail-jalur-metrik-nilai">${labelAntrean}</span>
              </div>
              <div class="detail-jalur-metrik-item">
                <span class="detail-jalur-metrik-label">Tunggu maks</span>
                <span class="detail-jalur-metrik-nilai">${fmt(j.tunggu_maks_detik, 2, ' dtk')}</span>
              </div>
              <div class="detail-jalur-metrik-item">
                <span class="detail-jalur-metrik-label">Laju masuk</span>
                <span class="detail-jalur-metrik-nilai">${fmt(j.laju_kedatangan, 2, '/dtk')}</span>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    wadahJalur.innerHTML = `
      <div class="detail-jalur-grid" aria-label="Metrik per lengan">
        ${kartu}
      </div>
    `;
  }
  #renderDetailArmada(sesi) {
    const wadah = document.getElementById('detail-armada-tubuh');
    const meta = document.getElementById('detail-armada-meta');
    if (!wadah) return;

    const armada = Array.isArray(sesi?.komposisiArmada) ? sesi.komposisiArmada : [];
    const totalUnit = armada.reduce((acc, a) => acc + (Number(a.jumlah_kendaraan) || 0), 0);
    const totalSmp = armada.reduce((acc, a) => acc + (Number(a.total_smp) || 0), 0);
    if (meta) meta.textContent = `${totalUnit} unit`;

    if (armada.length === 0) {
      wadah.innerHTML = `<p class="detail-log-kosong">${sesi?.detailDimuat ? 'Belum ada data armada.' : 'Memuat komposisi armada...'}</p>`;
      return;
    }

    const warna = {
      MOTOR: '#2563eb',
      MOBIL: '#0f766e',
      TRUK: '#d97706',
      AMBULANS: '#dc2626',
    };

    const segmen = armada
      .map((a) => {
        const jenis = String(a.jenis_kendaraan || '-').toUpperCase();
        const unit = Number(a.jumlah_kendaraan) || 0;
        const porsi = totalUnit > 0 ? (unit / totalUnit) * 100 : 0;
        return { jenis, unit, porsi, warna: warna[jenis] || '#64748b' };
      })
      .filter((s) => s.unit > 0);

    const barStack = totalUnit > 0
      ? `<div class="detail-armada-stack" aria-label="Komposisi armada proporsional" role="img">
          <div class="detail-armada-stack-track">
            ${segmen.map((s) => `<span class="detail-armada-stack-seg" style="width:${s.porsi.toFixed(2)}%;background:${s.warna}" title="${this._escapeHtml(s.jenis)} ${this._formatAngka(s.porsi, 1)}%"></span>`).join('')}
          </div>
          <div class="detail-armada-stack-legend">
            ${segmen.map((s) => `<span class="detail-armada-legend-item"><span class="detail-armada-dot" style="background:${s.warna}"></span>${this._escapeHtml(s.jenis)} ${this._formatAngka(s.porsi, 1)}%</span>`).join('')}
          </div>
        </div>`
      : `<div class="detail-armada-stack detail-armada-stack-kosong" aria-label="Belum ada kendaraan lolos">
          <div class="detail-armada-stack-track"><span class="detail-armada-stack-seg is-kosong" style="width:100%"></span></div>
          <p class="detail-log-kosong">Belum ada kendaraan keluar kanvas pada sesi ini.</p>
        </div>`;

    const kartu = armada
      .map((a) => {
        const jenis = String(a.jenis_kendaraan || '-').toUpperCase();
        const unit = Number(a.jumlah_kendaraan) || 0;
        const porsi = Number(a.porsi_persen ?? (totalUnit > 0 ? (unit / totalUnit) * 100 : 0)) || 0;
        const smp = Number(a.total_smp ?? ((Number(a.bobot_smp) || 0) * unit)) || 0;
        const dot = warna[jenis] || '#64748b';
        return `
        <div class="detail-armada-kartu" style="--warna-armada:${dot}">
          <div class="detail-armada-kartu-atas">
            <span class="detail-armada-dot" style="background:${dot}"></span>
            <span class="detail-armada-jenis">${this._escapeHtml(jenis)}</span>
            <span class="detail-armada-porsi">${this._formatAngka(porsi, 1)}%</span>
          </div>
          <div class="detail-armada-unit">${unit} <small>unit</small></div>
          <div class="detail-armada-sub">${this._formatAngka(smp, 1)} SMP</div>
        </div>
      `;
      })
      .join('');

    wadah.innerHTML = `
      <div class="detail-armada-wrap">
        ${barStack}
        <div class="detail-armada-grid-kartu" aria-label="Rincian armada per kelas">
          ${kartu}
        </div>
        <p class="detail-armada-total">Total ${totalUnit} unit / ${this._formatAngka(totalSmp, 1)} SMP (kendaraan yang sudah keluar kanvas)</p>
      </div>
    `;
  }

  /**
   * Mengawasi visibility wadah History Master-Detail untuk reveal scroll.
   */
  _awasiScrollRevealHistory() {
    const wadah = document.getElementById('riwayat-master-detail');
    if (!wadah) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            wadah.classList.add('history-terlihat');

            // Ladder pada kartu sesi kiri + perbarui detail kanan agar angka & log beranimasi saat tampak
            this._renderMasterDaftar();
            if (this.#sesiTerpilih) {
              this._renderDetailSesi(this.#sesiTerpilih);
            }

            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.12 }
    );
    observer.observe(wadah);
  }

  /**
   * Jalankan transisi masuk lembut pada kontainer detail saat pergantian sesi.
   *
   * @param {HTMLElement} el
   */
  _transisiMasukDetail(el) {
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (typeof el.animate !== 'function') return;
    el.animate(
      [
        { opacity: 0.45, transform: 'translate3d(0, 8px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
    );
  }

  /**
   * Menyinkronkan kelas aktif pada tombol filter mode panel master.
   */
  _sinkronkanTombolFilterMode() {
    for (const tombol of this._filterModeBtnList) {
      const aktif = tombol.dataset.filterMode === this.#filterMode;
      tombol.classList.toggle('aktif', aktif);
      tombol.setAttribute('aria-pressed', String(aktif));
    }

    // Geser pil indikator filter (Semua=0%, Statis=100%, Responsif=200%)
    const elPil = document.querySelector('.filter-pill-indicator');
    if (elPil) {
      const idx = Array.from(this._filterModeBtnList).findIndex(
        (t) => String(t.dataset.filterMode || '').toLowerCase() === this.#filterMode
      );
      elPil.style.transform = idx >= 0 ? `translateX(${idx * 100}%)` : 'translateX(0%)';
    }
  }

  /**
   * Memformat label mode pengendali termasuk sub-mode strategi responsif jika ada.
   *
   * @param {'STATIS'|'RESPONSIF'|string} mode
   * @param {'SIKLUS'|'BOBOT'|string|null} [strategiResponsif=null]
   * @returns {string}
   */
  _formatLabelMode(mode, strategiResponsif = null) {
    const modeNorm = String(mode || 'STATIS').toUpperCase();
    if (modeNorm !== 'RESPONSIF') {
      return 'Statis';
    }
    const strategiNorm = strategiResponsif ? String(strategiResponsif).toUpperCase() : '';
    if (strategiNorm === 'SIKLUS') {
      return 'Responsif (Siklus)';
    }
    if (strategiNorm === 'BOBOT') {
      return 'Responsif (Bobot)';
    }
    return 'Responsif';
  }

  /**
   * Merender detail panel kosong (belum ada sesi terpilih).
   */
  _renderDetailKosong() {
    const elJudul = document.getElementById('detail-judul-sesi');
    const elBadge = document.getElementById('detail-badge-mode');
    const elSubJudul = document.getElementById('detail-subjudul-sesi');
    const elAwatBadge = document.getElementById('detail-awt-badge');
    const elDurasi = document.getElementById('detail-durasi');
    const elAwat = document.getElementById('detail-awt');
    const elThroughput = document.getElementById('detail-throughput');
    const elAmbulans = document.getElementById('detail-ambulans-count');
    const elLog = document.getElementById('detail-log-ambulans');
    const elLogJumlah = document.getElementById('detail-log-jumlah');
    const elBtnHapus = document.getElementById('btn-hapus-sesi');
    const elInfoSesi = document.getElementById('detail-info-sesi');

    if (elJudul) elJudul.textContent = 'Pilih sesi';
    if (elBadge) {
      elBadge.textContent = '-';
      elBadge.className = 'detail-badge';
    }
    if (elSubJudul) elSubJudul.textContent = 'Belum ada data sesi untuk filter ini.';
    if (elAwatBadge) elAwatBadge.textContent = 'AWT -';
        if (elDurasi) {
      this.batalkanAnimasiAngka(elDurasi);
      delete elDurasi.dataset.nilaiTerakhir;
      elDurasi.textContent = '00:00';
    }
    for (const [el, fallback] of [[elAwat, '- dtk'], [elThroughput, '0 kend'], [elAmbulans, '0 unit']]) {
      if (!el) continue;
      this.batalkanAnimasiAngka(el);
      delete el.dataset.nilaiTerakhir;
      el.textContent = fallback;
    }
    if (elBtnHapus) elBtnHapus.disabled = true;
    if (elLogJumlah) elLogJumlah.textContent = '(0 Kejadian)';
    if (elLog) elLog.innerHTML = `<p class="detail-log-kosong">Pilih sesi untuk melihat rincian.</p>`;
    const wadahTren = document.getElementById('detail-tren-wadah');
    const metaTren = document.getElementById('detail-tren-meta');
    const wadahLampu = document.getElementById('detail-lampu-ringkas');
    const wadahJalur = document.getElementById('detail-jalur-tubuh');
    const metaJalur = document.getElementById('detail-jalur-meta');
    const wadahArmada = document.getElementById('detail-armada-tubuh');
    const metaArmada = document.getElementById('detail-armada-meta');
    if (metaTren) metaTren.textContent = '0 titik';
    if (wadahTren) wadahTren.innerHTML = `<p class="detail-log-kosong">Pilih sesi untuk melihat tren antrean.</p>`;
    if (wadahLampu) wadahLampu.innerHTML = '';
    if (metaJalur) metaJalur.textContent = '4 lengan';
    if (wadahJalur) wadahJalur.innerHTML = `<p class="detail-log-kosong">Pilih sesi untuk melihat metrik jalur.</p>`;
    if (metaArmada) metaArmada.textContent = '0 unit';
    if (wadahArmada) wadahArmada.innerHTML = `<p class="detail-log-kosong">Pilih sesi untuk melihat komposisi armada.</p>`;
    if (elInfoSesi) elInfoSesi.textContent = 'Belum ada sesi terpilih';
  }

  /**
   * Hapus satu sesi melalui API, lalu muat ulang data dan render ulang.
   * @param {number} idSesi
   */
  async _hapusSesi(idSesi) {
    if (!this.#api) return;
    if (!confirm(`Hapus sesi #${idSesi}?`)) return;
    try {
      await this.#api.hapusSesi(idSesi);
      this.#detailCache.delete(idSesi);
      await this.muatDataRiwayat();
      this.tampilkanToast('Sesi berhasil dihapus.', 'sukses');
    } catch (err) {
      this.tampilkanToast(err.message || 'Gagal menghapus sesi.', 'error');
    }
  }

  /**
   * Escape string untuk ditampilkan aman di HTML.
   * @param {string} teks
   * @returns {string}
   */
  _escapeHtml(teks) {
    const el = document.createElement('span');
    el.textContent = teks;
    return el.innerHTML;
  }


  /**
   * Mem-filter daftar sesi berdasarkan pilihan dropdown skenario evaluasi.
   *
   * @param {string} opsiNilai - Nilai atribut value dari <option> dropdown.
   * @returns {Object[]}
   */
  _filterSesiBento(opsiNilai) {
    if (opsiNilai === 'semua') return this.#daftarSesi;

    const label = this._normalisasiSkenario(opsiNilai);
    return this.#daftarSesi.filter((sesi) => this._normalisasiSkenario(sesi.skenario) === label);
  }

  /**
   * Mengubah nama skenario (lama atau baru) menjadi kunci normalisasi tunggal
   * agar filter dropdown kompatibel ke seluruh format.
   *
   * @param {string} skenario
   * @returns {string}
   */
  _normalisasiSkenario(skenario) {
    const teks = String(skenario || '').toLowerCase();
    if (
      teks === 'kuliah_normal' ||
      teks === 'hari kuliah normal' ||
      teks.includes('normal')
    ) {
      return 'kuliah_normal';
    }
    if (teks === 'wisuda' || teks.includes('wisuda')) return 'wisuda';
    if (teks === 'pkkmb' || teks.includes('pkkmb')) return 'pkkmb';
    if (teks === 'gdemanik' || teks.includes('gdemanik') || teks.includes('gde manik') || teks.includes('gde_manik')) return 'gdemanik';
    if (teks === 'pembangunan_malam' || teks.includes('pembangunan')) return 'pembangunan_malam';
    if (teks === 'kustom' || teks.includes('kustom')) return 'kustom';
    return teks;
  }

  /**
   * Mengembalikan label ramah pengguna untuk nama skenario.
   * @param {string} skenario
   * @returns {string}
   */
  _labelSkenario(skenario) {
    const peta = {
      kuliah_normal: 'Kuliah Normal',
      wisuda: 'Wisuda',
      pkkmb: 'PKKMB',
      gdemanik: 'Gde Manik',
      pembangunan_malam: 'Pembangunan Malam',
      kustom: 'Kustom',
    };
    return peta[this._normalisasiSkenario(skenario)] || String(skenario || '-');
  }

  /**
   * Menghitung dan merender kartu Bento asimetris berdasarkan daftar sesi yang telah difilter.
   */
  _renderBentoEvaluasi() {
    const opsi = document.querySelector('.pil-skenario.aktif');
    const opsiNilai = opsi ? String(opsi.dataset.skenario || 'semua') : 'semua';
    const daftar = this._filterSesiBento(opsiNilai);

    // Update session counters on tab bar
    this._perbaruiCounterTabSkenario();

    const statis = daftar.filter((s) => s.mode === 'STATIS');
    const responsif = daftar.filter((s) => s.mode === 'RESPONSIF');
    const siklus = responsif.filter((s) => s.strategiResponsif === 'SIKLUS');
    const bobot = responsif.filter((s) => s.strategiResponsif !== 'SIKLUS');

    const rataField = (arr, key, hanyaPositif = false) => {
      const valid = arr.filter((s) => {
        const val = s[key];
        return ['number', 'string'].includes(typeof val) && !(typeof val === 'string' && val.trim() === '') &&
          Number.isFinite(Number(val)) && (!hanyaPositif || (s.ambulans > 0 && Number(val) >= 0));
      });
      return valid.length > 0
        ? valid.reduce((a, b) => a + (Number(b[key]) || 0), 0) / valid.length
        : null;
    };

    const awtStatis = rataField(statis, 'awt');
    const awtResponsif = rataField(responsif, 'awt');
    const awtSiklus = rataField(siklus, 'awt');
    const awtBobot = rataField(bobot, 'awt');

    const thrStatis = rataField(statis, 'throughput') ?? 0;
    const thrResponsif = rataField(responsif, 'throughput') ?? 0;
    const thrSiklus = rataField(siklus, 'throughput') ?? 0;
    const thrBobot = rataField(bobot, 'throughput') ?? 0;

    const resStatis = rataField(statis, 'responAmbulans', true);
    const resResponsif = rataField(responsif, 'responAmbulans', true);
    const resSiklus = rataField(siklus, 'responAmbulans', true);
    const resBobot = rataField(bobot, 'responAmbulans', true);

    // Kartu Kiri Tinggi — Ringkasan Efisiensi Adaptif
    const elJumlahSesi = document.getElementById('eval-jumlah-sesi');
    if (elJumlahSesi) {
      elJumlahSesi.dataset.target = String(daftar.length);
      if (daftar.length === 0) {
        this.batalkanAnimasiAngka(elJumlahSesi);
        delete elJumlahSesi.dataset.nilaiTerakhir;
        elJumlahSesi.textContent = '0 Sesi Terkalibrasi';
      } else {
        this.animasikanAngkaKe(elJumlahSesi, daftar.length, { desimal: 0, suffix: ' Sesi Terkalibrasi' });
      }
    }

    const elPersen = document.getElementById('eval-selisih-persen');
    const elKeterangan = document.getElementById('eval-keterangan');
    const elPenghematan = document.getElementById('eval-penghematan-per-kendaraan');
    const elGauge = document.getElementById('eval-gauge-progress');
    const elNilaiTengah = document.getElementById('eval-persen-efisiensi');
    const elNilaiStatis = document.getElementById('eval-nilai-statis');
    const elBarStatis = document.getElementById('eval-batang-statis');
    const elNilaiSiklus = document.getElementById('eval-nilai-siklus');
    const elBarSiklus = document.getElementById('eval-batang-siklus');
    const elNilaiBobot = document.getElementById('eval-nilai-bobot');
    const elBarBobot = document.getElementById('eval-batang-bobot');

    const aturMetrikOpsional = (el, nilai, opsi) => {
      if (!el) return;
      if (nilai !== null && nilai !== undefined && Number.isFinite(nilai)) {
        el.dataset.target = String(nilai);
        this.animasikanAngkaKe(el, nilai, opsi);
      } else {
        this.batalkanAnimasiAngka(el);
        delete el.dataset.target;
        delete el.dataset.nilaiTerakhir;
        el.textContent = '-';
      }
    };

    if (awtStatis !== null && awtResponsif !== null && awtStatis > 0) {
      const efisiensi = ((awtStatis - awtResponsif) / awtStatis) * 100;
      const efisiensiClamp = Math.max(0, Math.min(100, efisiensi));
      const lebihCepat = efisiensi > 0;
      const absEfisiensi = Math.abs(efisiensi);

      if (elPersen) {
        this.animasikanAngkaKe(elPersen, absEfisiensi, {
          desimal: 1,
          prefix: lebihCepat ? '-' : '+',
          suffix: '%',
        });
        elPersen.className = `efisiensi-nilai ${lebihCepat ? 'efisiensi-cepat' : ''}`;
        elPersen.dataset.target = absEfisiensi.toFixed(1);
      }
      if (elKeterangan) {
        elKeterangan.textContent = lebihCepat
          ? `Rata-rata Responsif lebih cepat ${this._formatAngka(absEfisiensi, 1)}% dibanding Statis.`
          : `Rata-rata Statis lebih cepat ${this._formatAngka(absEfisiensi, 1)}% dibanding Responsif.`;
      }
      if (elPenghematan) {
        const detik = Math.max(0, awtStatis - awtResponsif);
        this.animasikanAngkaKe(elPenghematan, detik, { desimal: 2, suffix: ' dtk' });
        elPenghematan.dataset.target = detik.toFixed(2);
      }
      if (elNilaiTengah) {
        this.animasikanAngkaKe(elNilaiTengah, absEfisiensi, { desimal: 1, suffix: '%' });
        elNilaiTengah.dataset.target = absEfisiensi.toFixed(1);
      }
      if (elGauge) {
        const r = parseFloat(elGauge.getAttribute('r')) || 66;
        const keliling = 2 * Math.PI * r;
        if (!this.#evaluasiSudahKoreografi) {
          elGauge.style.strokeDasharray = String(keliling);
          elGauge.setAttribute('stroke-dasharray', String(keliling));
          elGauge.style.strokeDashoffset = String(keliling);
          elGauge.setAttribute('stroke-dashoffset', String(keliling));
          this._offsetDonatTerakhir = keliling;
        } else {
          const offsetAwal = this._offsetDonatTerakhir ?? keliling;
          const offsetAkhir = keliling - (efisiensiClamp / 100) * keliling;
          this.#jalankanDonatKe(offsetAwal, offsetAkhir, 650);
        }
      }
    } else {
      for (const el of [elPersen, elPenghematan, elNilaiTengah]) {
        if (!el) continue;
        this.batalkanAnimasiAngka(el);
        delete el.dataset.target;
        delete el.dataset.nilaiTerakhir;
      }
      if (elPersen) {
        elPersen.textContent = '-';
        elPersen.className = 'efisiensi-nilai';
      }
      if (elKeterangan) {
        elKeterangan.textContent = 'Belum cukup data pasangan Statis dan Responsif.';
      }
      if (elPenghematan) elPenghematan.textContent = '- dtk';
      if (elNilaiTengah) elNilaiTengah.textContent = '-';
      if (elGauge) {
        const r = parseFloat(elGauge.getAttribute('r')) || 66;
        const keliling = 2 * Math.PI * r;
        if (!this.#evaluasiSudahKoreografi) {
          elGauge.style.strokeDasharray = String(keliling);
          elGauge.setAttribute('stroke-dasharray', String(keliling));
          elGauge.style.strokeDashoffset = String(keliling);
          elGauge.setAttribute('stroke-dashoffset', String(keliling));
          this._offsetDonatTerakhir = keliling;
        } else {
          elGauge.style.strokeDashoffset = String(this._offsetDonatTerakhir ?? keliling);
        }
      }
    }

    // 3 Batang AWT di Kartu 1 (Statis, Siklus, Bobot)
    const maksAwt = Math.max(awtStatis || 0, awtSiklus || 0, awtBobot || 0, 1);
    const hitungTinggiAwt = (v) => (v !== null && v > 0 ? Math.max(14, Math.round((v / maksAwt) * 120)) : 6);
    const tStatis = hitungTinggiAwt(awtStatis);
    const tSiklus = hitungTinggiAwt(awtSiklus);
    const tBobot = hitungTinggiAwt(awtBobot);

    aturMetrikOpsional(elNilaiStatis, awtStatis, { desimal: 2, suffix: ' dtk' });
    aturMetrikOpsional(elNilaiSiklus, awtSiklus, { desimal: 2, suffix: ' dtk' });
    aturMetrikOpsional(elNilaiBobot, awtBobot, { desimal: 2, suffix: ' dtk' });

    if (elBarStatis || elBarSiklus || elBarBobot) {
      this.#jalankanBarKartu1(
        [
          { el: elBarStatis, awal: this.#tinggiBarStatisTerakhir ?? 6, target: tStatis, simpan: (v) => { this.#tinggiBarStatisTerakhir = v; } },
          { el: elBarSiklus, awal: this.#tinggiBarSiklusTerakhir ?? 6, target: tSiklus, simpan: (v) => { this.#tinggiBarSiklusTerakhir = v; } },
          { el: elBarBobot, awal: this.#tinggiBarBobotTerakhir ?? 6, target: tBobot, simpan: (v) => { this.#tinggiBarBobotTerakhir = v; } },
        ],
        650
      );
    }

    // Kartu Kanan Atas 1 — Kapasitas Lintas (Throughput kend/mnt)
    const elDeltaThr = document.getElementById('eval-delta-throughput');
    const elNilaiThrResp = document.getElementById('eval-throughput-responsif-nilai');
    const elNilaiThrStat = document.getElementById('eval-throughput-statis-nilai');
    const elValThrStat = document.getElementById('eval-throughput-statis');
    const elBarThrStat = document.getElementById('isian-kapasitas-statis');
    const elValThrSiklus = document.getElementById('eval-throughput-siklus');
    const elBarThrSiklus = document.getElementById('isian-kapasitas-siklus');
    const elValThrBobot = document.getElementById('eval-throughput-bobot');
    const elBarThrBobot = document.getElementById('isian-kapasitas-bobot');

    aturMetrikOpsional(elNilaiThrResp, thrResponsif > 0 ? thrResponsif : null, { desimal: 1 });
    aturMetrikOpsional(elNilaiThrStat, thrStatis > 0 ? thrStatis : null, { desimal: 1 });
    aturMetrikOpsional(elValThrStat, thrStatis > 0 ? thrStatis : null, { desimal: 1, suffix: ' kend/mnt' });
    aturMetrikOpsional(elValThrSiklus, thrSiklus > 0 ? thrSiklus : null, { desimal: 1, suffix: ' kend/mnt' });
    aturMetrikOpsional(elValThrBobot, thrBobot > 0 ? thrBobot : null, { desimal: 1, suffix: ' kend/mnt' });

    const maksTp = Math.max(thrStatis, thrSiklus, thrBobot, 1);
    const hitungPersenTp = (v) => (v > 0 ? Math.max(8, Math.round((v / maksTp) * 100)) : 0);
    const persenStatis = hitungPersenTp(thrStatis);
    const persenSiklus = hitungPersenTp(thrSiklus);
    const persenBobot = hitungPersenTp(thrBobot);

    if (elBarThrStat || elBarThrSiklus || elBarThrBobot) {
      this.#jalankanBarThr(
        [
          { el: elBarThrStat, awal: this.#lebarBarThrStatisTerakhir ?? 0, target: persenStatis, simpan: (v) => { this.#lebarBarThrStatisTerakhir = v; } },
          { el: elBarThrSiklus, awal: this.#lebarBarThrSiklusTerakhir ?? 0, target: persenSiklus, simpan: (v) => { this.#lebarBarThrSiklusTerakhir = v; } },
          { el: elBarThrBobot, awal: this.#lebarBarThrBobotTerakhir ?? 0, target: persenBobot, simpan: (v) => { this.#lebarBarThrBobotTerakhir = v; } },
        ],
        650
      );
    }

    if (elDeltaThr) {
      if (thrStatis > 0 && thrResponsif > 0) {
        const delta = ((thrResponsif - thrStatis) / thrStatis) * 100;
        elDeltaThr.dataset.target = delta.toFixed(1);
        this.animasikanAngkaKe(elDeltaThr, delta, { desimal: 1, prefix: delta >= 0 ? '+' : '', suffix: '%' });
      } else {
        this.batalkanAnimasiAngka(elDeltaThr);
        delete elDeltaThr.dataset.target;
        delete elDeltaThr.dataset.nilaiTerakhir;
        elDeltaThr.textContent = '-';
      }
    }

    // Kartu Kanan Atas 2 - Respons Darurat Ambulans
    const elDeltaRes = document.getElementById('eval-delta-respons');
    const elNilaiResResp = document.getElementById('eval-responsif-respons');
    const elNilaiResStat = document.getElementById('eval-statis-respons');
    const elTundaStat = document.getElementById('eval-tunda-statis');
    const elTundaSiklus = document.getElementById('eval-tunda-siklus');
    const elTundaBobot = document.getElementById('eval-tunda-bobot');
    const elBarResStat = document.getElementById('isian-respons-statis');
    const elBarResSiklus = document.getElementById('isian-respons-siklus');
    const elBarResBobot = document.getElementById('isian-respons-bobot');
    const elResponsRingkas = document.getElementById('eval-respons-ringkas');

    aturMetrikOpsional(elNilaiResResp, resResponsif, { desimal: 2 });
    aturMetrikOpsional(elNilaiResStat, resStatis, { desimal: 2 });
    aturMetrikOpsional(elTundaStat, resStatis, { desimal: 2, suffix: ' dtk' });
    aturMetrikOpsional(elTundaSiklus, resSiklus, { desimal: 2, suffix: ' dtk' });
    aturMetrikOpsional(elTundaBobot, resBobot, { desimal: 2, suffix: ' dtk' });

    const maksRes = Math.max(resStatis || 0, resSiklus || 0, resBobot || 0, 1);
    const hitungPersenRes = (v) => (v !== null && v > 0 ? Math.max(8, Math.round((v / maksRes) * 100)) : 0);
    const pResStat = hitungPersenRes(resStatis);
    const pResSiklus = hitungPersenRes(resSiklus);
    const pResBobot = hitungPersenRes(resBobot);
    if (elBarResStat || elBarResSiklus || elBarResBobot) {
      this.#jalankanBarThr(
        [
          { el: elBarResStat, awal: this.#lebarBarResStatisTerakhir ?? 0, target: pResStat, simpan: (v) => { this.#lebarBarResStatisTerakhir = v; } },
          { el: elBarResSiklus, awal: this.#lebarBarResSiklusTerakhir ?? 0, target: pResSiklus, simpan: (v) => { this.#lebarBarResSiklusTerakhir = v; } },
          { el: elBarResBobot, awal: this.#lebarBarResBobotTerakhir ?? 0, target: pResBobot, simpan: (v) => { this.#lebarBarResBobotTerakhir = v; } },
        ],
        650
      );
    }

    if (elResponsRingkas) {
      const totalAmb = daftar.reduce((a, s) => a + (Number(s.ambulans) || 0), 0);
      const teks = totalAmb > 0 ? ` · ${totalAmb} kejadian` : '';
      elResponsRingkas.textContent = teks;
    }

    if (elDeltaRes) {
      if (resStatis !== null && resResponsif !== null && resStatis > 0) {
        const delta = ((resStatis - resResponsif) / resStatis) * 100;
        elDeltaRes.dataset.target = delta.toFixed(1);
        this.animasikanAngkaKe(elDeltaRes, delta, { desimal: 1, prefix: delta >= 0 ? '+' : '', suffix: '%' });
      } else {
        this.batalkanAnimasiAngka(elDeltaRes);
        delete elDeltaRes.dataset.target;
        delete elDeltaRes.dataset.nilaiTerakhir;
        elDeltaRes.textContent = '-';
      }
    }
  }
  /**
   * Mengatur lebar bar progres perbandingan mode.
   *
   * @param {'Statis'|'Responsif'} mode
   * @param {number} proporsi - 0 hingga 1
   */
  _aturBarProgres(mode, proporsi) {
    const bar = document.querySelector(
      `#eval-awt-${mode.toLowerCase()} ~ .bento-baris-progres .bento-progres-lingkaran`
    );
    if (bar) {
      bar.style.width = `${Math.max(0, Math.min(100, proporsi * 100))}%`;
    }
  }

  /**
   * Merender grafik perbandingan 5 skenario di `#eval-grafik-skenario`.
   * Grafik tidak ikut terpotong oleh dropdown filter skenario.
   */
  _renderGrafikSkenario() {
    const wadah = document.getElementById('eval-grafik-skenario');
    if (!wadah) return;

    const skenarioUrutan = [
      { kunci: 'kuliah_normal', label: 'Kuliah Normal' },
      { kunci: 'wisuda', label: 'Wisuda' },
      { kunci: 'pkkmb', label: 'PKKMB' },
      { kunci: 'gdemanik', label: 'Gde Manik' },
      { kunci: 'pembangunan_malam', label: 'Malam' },
      { kunci: 'kustom', label: 'Kustom' },
    ];

    const hitungRata = (arr) =>
      arr.length > 0 ? arr.reduce((a, b) => a + b.awt, 0) / arr.length : null;

    const dataPerSkenario = skenarioUrutan.map(({ kunci, label }) => {
      const sesiSkenario = this.#daftarSesi.filter((s) => this._normalisasiSkenario(s.skenario) === kunci);
      const statis = sesiSkenario.filter((s) => s.mode === 'STATIS');
      const siklus = sesiSkenario.filter((s) => s.mode === 'RESPONSIF' && s.strategiResponsif === 'SIKLUS');
      const bobot = sesiSkenario.filter((s) => s.mode === 'RESPONSIF' && s.strategiResponsif !== 'SIKLUS');
      return {
        kunci,
        label,
        awtStatis: hitungRata(statis),
        awtSiklus: hitungRata(siklus),
        awtBobot: hitungRata(bobot),
        n: sesiSkenario.length,
      };
    });

    const maxAwt = Math.max(
      ...dataPerSkenario.map((d) => Math.max(d.awtStatis || 0, d.awtSiklus || 0, d.awtBobot || 0)),
      0
    );

    wadah.innerHTML = '';
    for (const d of dataPerSkenario) {
      const kolom = document.createElement('div');
      kolom.className = 'grafik-kolom-skenario';

      const tinggiBatang = (v) => (d.n > 0 && v !== null && maxAwt > 0 ? Math.max(6, (v / maxAwt) * 120) : 2);
      const seri = [
        { kunci: 'statis', nama: 'Statis', nilai: d.awtStatis },
        { kunci: 'siklus', nama: 'Siklus', nilai: d.awtSiklus },
        { kunci: 'bobot', nama: 'Bobot', nilai: d.awtBobot },
      ];

      kolom.innerHTML = `
        <div class="grafik-batang-wrapper">
          ${seri
            .map(
              (s) => `
            <div class="grafik-subkolom">
              <span class="grafik-nilai grafik-nilai-${s.kunci} animasi-angka" data-target="${s.nilai !== null ? s.nilai.toFixed(1) : ''}">-</span>
              <div class="grafik-batang bg-${s.kunci}" style="height: ${tinggiBatang(s.nilai)}px" title="${s.nama}: ${s.nilai !== null ? this._formatAngka(s.nilai, 1) : '-'} dtk"></div>
            </div>
          `
            )
            .join('')}
        </div>
        <span class="grafik-label-skenario">${d.label}</span>
      `;
      wadah.appendChild(kolom);

      for (const s of seri) {
        const elNilai = kolom.querySelector(`.grafik-nilai-${s.kunci}`);
        if (elNilai && s.nilai !== null) this.animasikanAngkaKe(elNilai, s.nilai, { desimal: 1 });
      }
    }
  }

  /**
   * Melepas seluruh event listener, timer aktif, dan komponen DispatserDarurat.
   */
  destroy() {
    this.sembunyikanToast();

    if (this.dispatser) {
      this.dispatser.destroy();
      this.dispatser = null;
    }

    for (const { target, eventName, handler, options } of this._listeners) {
      target.removeEventListener(eventName, handler, options);
    }
    this._listeners = [];
  }
}

export default PengelolaUI;
