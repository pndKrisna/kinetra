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
    dock.className = 'dispatser-dock';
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

      tombol.addEventListener('click', (event) => this._handleSlotClick(event, index));

      const entriSlot = {
        index,
        jalur: item.jalur,
        label: item.label,
        tooltip: item.tooltip,
        rotasi: item.rotasi,
        el: tombol,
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
    const targetIndex = Math.max(0, Math.min(maksIndex, Math.round(Number(index) || 0)));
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
    const kunciJalur = String(jalur).toUpperCase();
    const slot = this._slotByJalur.get(kunciJalur);
    if (!slot) return;

    const durasiMs = Math.max(0, Number(durasiDetik) * 1000);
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
    const kunciJalur = String(jalur).toUpperCase();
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
    if (!this._isPointerDown || event.pointerId !== this._pointerId) return;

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

    this._dockEl.classList.remove('is-dragging');
    this._dockEl.style.setProperty('--dispatser-drag-x', '0px');

    if (
      this._trackEl.hasPointerCapture &&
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

export default DispatserDarurat;