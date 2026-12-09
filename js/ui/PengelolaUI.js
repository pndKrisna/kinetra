/**
 * PengelolaUI — Modul pengendali interaksi antarmuka lokal TrafficSense.
 * Mengelola drawer sidebar kanan atas, pergerakan sliding active pill,
 * sinkronisasi preset & slider kepadatan, status tombol kendali simulasi,
 * notifikasi toast, serta laci detail riwayat.
 */
export class PengelolaUI {
  static PRESET_KEPADATAN = Object.freeze({
    SEPI: Object.freeze({ us: 0.15, tb: 0.15 }),
    NORMAL: Object.freeze({ us: 0.35, tb: 0.35 }),
    PADAT_ASIMETRIS: Object.freeze({ us: 0.65, tb: 0.15 }),
  });

  static STATE_AWAL = Object.freeze({
    mode: 'STATIS',
    preset: 'NORMAL',
    spawnUs: 0.35,
    spawnTb: 0.35,
    kecepatan: 1,
    berjalan: false,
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
   * @param {(mode: 'STATIS'|'RESPONSIF') => void} [opsi.onModeChange]
   * @param {(rates: { us: number, tb: number, preset: string }) => void} [opsi.onSpawnRateChange]
   * @param {(kecepatan: number) => void} [opsi.onSpeedChange]
   * @param {(berjalan: boolean) => void} [opsi.onStartPause]
   * @param {() => void} [opsi.onReset]
   * @param {() => void} [opsi.onSimpanSesi]
   */
  constructor(opsi = {}) {
    this.opsi = {
      sidebarTerbukaAwal: true,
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

    this._toastTimer = null;
    this._listeners = [];

    this._ambilReferensiDOM();
    this._ikatSemuaEvent();
    this._sinkronkanTampilanAwal();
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
    this.tombolModeList = Array.from(
      document.querySelectorAll('[data-mode]')
    );
    this.badgeModeAktif = document.getElementById('badge-mode-aktif');

    // 3. Preset & slider kepadatan
    this.selectPreset = document.getElementById('input-preset-kepadatan');
    this.sliderSpawnUs = document.getElementById('input-spawn-us');
    this.sliderSpawnTb = document.getElementById('input-spawn-tb');
    this.labelSpawnUs = this._cariLabelSlider(this.sliderSpawnUs, 'val-spawn-us');
    this.labelSpawnTb = this._cariLabelSlider(this.sliderSpawnTb, 'val-spawn-tb');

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

    // Dropdown preset kepadatan
    this._pasangEvent(this.selectPreset, 'change', () => {
      const presetDipilih = String(this.selectPreset.value || '').toUpperCase();
      this.setPreset(presetDipilih);
    });

    // Slider laju kendaraan Utara-Selatan & Timur-Barat
    this._pasangEvent(this.sliderSpawnUs, 'input', () => {
      this._tanganiGeserSliderManual();
    });

    this._pasangEvent(this.sliderSpawnTb, 'input', () => {
      this._tanganiGeserSliderManual();
    });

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

    // Tombol Mulai / Jeda
    this._pasangEvent(this.btnStartPause, 'click', () => {
      this.toggleStartPause();
    });

    // Tombol Reset simulasi
    this._pasangEvent(this.btnReset, 'click', () => {
      this.resetUI();
    });

    // Tombol Simpan Sesi
    this._pasangEvent(this.btnSimpanSesi, 'click', () => {
      if (typeof this.opsi.onSimpanSesi === 'function') {
        this.opsi.onSimpanSesi();
      } else {
        this.tampilkanToast('Sesi berhasil disimpan', 'sukses');
      }
    });

    // Event delegation untuk tombol detail log darurat pada tabel riwayat
    const wadahDelegasi = this.bagianRiwayat || document;
    this._pasangEvent(wadahDelegasi, 'click', (event) => {
      const tombolDetail = event.target.closest('.btn-detail-darurat');
      if (!tombolDetail) return;

      event.preventDefault();
      this._toggleLaciDetailDarurat(tombolDetail);
    });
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

    this.setMode(this.state.mode, { pemicuCallback: false });
    this.setPreset(this.state.preset, { pemicuCallback: false });
    this.setKecepatan(this.state.kecepatan, { pemicuCallback: false });
    this.setStatusBerjalan(this.state.berjalan, { pemicuCallback: false });

    requestAnimationFrame(() => {
      this._sinkronkanSemuaPill();
    });

    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        this._sinkronkanSemuaPill();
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
    }

    if (this.tombolToggleSidebar) {
      this.tombolToggleSidebar.classList.add('is-hidden');
      this.tombolToggleSidebar.setAttribute('aria-expanded', 'true');
    }

    requestAnimationFrame(() => {
      this._sinkronkanSemuaPill();
    });

    if (fokus && this.tombolTutupSidebar) {
      this.tombolTutupSidebar.focus();
    }
  }

  tutupSidebar() {
    this.state.sidebarTerbuka = false;

    if (this.sidebarKendali) {
      this.sidebarKendali.classList.remove('is-open');
      this.sidebarKendali.classList.add('is-collapsed', 'is-tertutup');
      this.sidebarKendali.setAttribute('aria-hidden', 'true');
    }

    if (this.tombolToggleSidebar) {
      this.tombolToggleSidebar.classList.remove('is-hidden');
      this.tombolToggleSidebar.setAttribute('aria-expanded', 'false');
    }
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
  setMode(mode, { pemicuCallback = true } = {}) {
    const modeNorm = String(mode).toUpperCase() === 'RESPONSIF' ? 'RESPONSIF' : 'STATIS';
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
      this.badgeModeAktif.textContent = isResponsif ? 'Responsif' : 'Statis';
      this.badgeModeAktif.classList.toggle('mode-responsif', isResponsif);
      this.badgeModeAktif.classList.toggle('mode-statis', !isResponsif);
    }

    if (pemicuCallback && typeof this.opsi.onModeChange === 'function') {
      this.opsi.onModeChange(modeNorm);
    }
  }

  /**
   * Menerapkan preset kepadatan dan menyelaraskan nilai kedua slider.
   *
   * @param {'SEPI'|'NORMAL'|'PADAT_ASIMETRIS'|'KUSTOM'} preset
   * @param {Object} [opsi]
   * @param {boolean} [opsi.pemicuCallback=true]
   */
  setPreset(preset, { pemicuCallback = true } = {}) {
    const kunci = String(preset || 'NORMAL').toUpperCase();
    this.state.preset = kunci;

    if (this.selectPreset && this.selectPreset.value !== kunci) {
      const adaOpsi = Array.from(this.selectPreset.options).some(
        (opt) => opt.value === kunci
      );
      if (adaOpsi) {
        this.selectPreset.value = kunci;
      }
    }

    const konfigurasi = PengelolaUI.PRESET_KEPADATAN[kunci];
    if (konfigurasi) {
      this._perbaruiNilaiSlider(konfigurasi.us, konfigurasi.tb);

      if (pemicuCallback && typeof this.opsi.onSpawnRateChange === 'function') {
        this.opsi.onSpawnRateChange({
          us: this.state.spawnUs,
          tb: this.state.spawnTb,
          preset: this.state.preset,
        });
      }
    }
  }

  /**
   * Menangani perubahan manual salah satu slider oleh pengguna:
   * memperbarui label angka dan mengubah dropdown preset menjadi 'KUSTOM'.
   */
  _tanganiGeserSliderManual() {
    const us = this.sliderSpawnUs
      ? Number(this.sliderSpawnUs.value)
      : this.state.spawnUs;
    const tb = this.sliderSpawnTb
      ? Number(this.sliderSpawnTb.value)
      : this.state.spawnTb;

    this._perbaruiNilaiSlider(us, tb);
    this.state.preset = 'KUSTOM';

    if (this.selectPreset) {
      const adaOpsiKustom = Array.from(this.selectPreset.options).some(
        (opt) => opt.value === 'KUSTOM'
      );
      if (adaOpsiKustom) {
        this.selectPreset.value = 'KUSTOM';
      }
    }

    if (typeof this.opsi.onSpawnRateChange === 'function') {
      this.opsi.onSpawnRateChange({
        us: this.state.spawnUs,
        tb: this.state.spawnTb,
        preset: this.state.preset,
      });
    }
  }

  /**
   * Memperbarui posisi slider dan teks label angka dengan format 2 desimal.
   *
   * @param {number} nilaiUs
   * @param {number} nilaiTb
   */
  _perbaruiNilaiSlider(nilaiUs, nilaiTb) {
    const us = Number.isFinite(nilaiUs) ? nilaiUs : PengelolaUI.STATE_AWAL.spawnUs;
    const tb = Number.isFinite(nilaiTb) ? nilaiTb : PengelolaUI.STATE_AWAL.spawnTb;

    this.state.spawnUs = us;
    this.state.spawnTb = tb;

    if (this.sliderSpawnUs) {
      this.sliderSpawnUs.value = us.toFixed(2);
    }
    if (this.sliderSpawnTb) {
      this.sliderSpawnTb.value = tb.toFixed(2);
    }

    this._tulisLabelAngka(this.labelSpawnUs, us);
    this._tulisLabelAngka(this.labelSpawnTb, tb);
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
   * Mengembalikan seluruh kontrol UI ke kondisi bawaan (STATIS, NORMAL, 0.35, 1x)
   * dan menampilkan notifikasi toast konfirmasi.
   */
  resetUI() {
    const awal = PengelolaUI.STATE_AWAL;

    this.setStatusBerjalan(false, { pemicuCallback: false });
    this.setMode(awal.mode, { pemicuCallback: false });
    this.setPreset(awal.preset, { pemicuCallback: false });
    this.setKecepatan(awal.kecepatan, { pemicuCallback: false });

    requestAnimationFrame(() => {
      this._sinkronkanSemuaPill();
    });

    if (typeof this.opsi.onReset === 'function') {
      this.opsi.onReset();
    }

    this.tampilkanToast('Simulasi diatur ulang', 'info');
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
    const kiriTombol = tombolAktif.offsetLeft;

    if (lebarTombol > 0) {
      indikator.style.width = `${lebarTombol}px`;
      indikator.style.transform = `translateX(${kiriTombol - paddingKiri}px)`;
    } else if (indeksAktif >= 0) {
      indikator.style.width = '';
      const geserPx = indeksAktif * gapKolom;
      indikator.style.transform = `translateX(calc(${indeksAktif * 100}% + ${geserPx}px))`;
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
   * Memperbarui semua nilai telemetri live dari snapshot engine.
   * @param {Object} snapshot
   */
  perbaruiTelemetri(snapshot) {
    if (!snapshot) return;

    // Badge mode aktif
    if (this.badgeModeAktif) {
      const mode = String(snapshot.infoPengendali?.mode || 'STATIS').toUpperCase();
      const isResponsif = mode === 'RESPONSIF';
      this.badgeModeAktif.textContent = isResponsif ? 'Responsif' : 'Statis';
      this.badgeModeAktif.classList.toggle('mode-responsif', isResponsif);
      this.badgeModeAktif.classList.toggle('mode-statis', !isResponsif);
    }

    // Durasi sesi
    const elDurasi = document.getElementById('out-durasi-sesi');
    if (elDurasi) {
      elDurasi.textContent = this._formatDurasi(snapshot.waktuSimulasi);
    }

    // Rata-rata tunggu (AWT)
    const elAwat = document.getElementById('out-awt-utama');
    if (elAwat) {
      elAwat.textContent = `${this._formatAngka(snapshot.awtDetik)} dtk`;
    }

    // Throughput
    const elThroughput = document.getElementById('out-throughput');
    if (elThroughput) {
      elThroughput.textContent = String(Math.floor(Number(snapshot.totalThroughput) || 0));
    }

    // Rata-rata respons darurat
    const elRespons = document.getElementById('out-avg-respons-darurat');
    if (elRespons) {
      elRespons.textContent = this._formatResponsDarurat(snapshot.avgResponsDarurat);
    }

    // Antrean aktif
    const elAntrean = document.getElementById('out-antrean-aktif');
    if (elAntrean) {
      elAntrean.textContent = `${Number(snapshot.totalAntreanAktif) || 0} kendaraan`;
    }

    // Tabel status keempat jalur
    const tbody = document.getElementById('tabel-status-jalur');
    if (!tbody || !Array.isArray(snapshot.statusPerJalur)) return;

    const barisLama = Array.from(tbody.querySelectorAll('tr'));
    const statusByJalur = new Map();
    for (const s of snapshot.statusPerJalur) {
      statusByJalur.set(String(s.namaJalur).toUpperCase(), s);
    }

    const urutanJalur = ['UTARA', 'TIMUR', 'SELATAN', 'BARAT'];
    const labelJalur = {
      UTARA: 'Utara',
      TIMUR: 'Timur',
      SELATAN: 'Selatan',
      BARAT: 'Barat',
    };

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

  /**
   * Mengisi kartu komparasi head-to-head dan tabel riwayat sesi dari server.
   * @param {Object} data
   * @param {Object} data.komparasi
   * @param {Object[]} data.riwayat
   */
  perbaruiRiwayatDanKomparasi(data) {
    const komparasi = data?.komparasi ?? {};
    const riwayat = Array.isArray(data?.riwayat) ? data.riwayat : [];

    // Kartu komparasi mode Statis
    const elStatis = document.getElementById('comp-awt-statis');
    if (elStatis && komparasi.STATIS) {
      elStatis.textContent = `${this._formatAngka(komparasi.STATIS.rata_awt, 2)} dtk`;
    }

    // Kartu komparasi mode Responsif
    const elResponsif = document.getElementById('comp-awt-responsif');
    if (elResponsif && komparasi.RESPONSIF) {
      elResponsif.textContent = `${this._formatAngka(komparasi.RESPONSIF.rata_awt, 2)} dtk`;
    }

    // Selisih efisiensi persen
    const elSelisih = document.getElementById('comp-selisih-persen');
    if (elSelisih) {
      const selisih = komparasi.selisih_awt_persen;
      if (selisih === null || selisih === undefined) {
        elSelisih.textContent = 'Belum cukup data';
      } else {
        elSelisih.textContent = `${this._formatAngka(selisih, 2)}% lebih efisien`;
      }
    }

    // Tabel riwayat sesi
    const tbody = document.getElementById('tabel-riwayat-sesi');
    if (!tbody) return;
    tbody.innerHTML = '';

    for (const sesi of riwayat) {
      const baris = document.createElement('tr');
      baris.className = 'baris-sesi';

      const waktu = sesi.dibuat_pada ? new Date(sesi.dibuat_pada).toLocaleString('id-ID', {
        day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit',
      }) : '-';

      baris.innerHTML = `
        <td class="angka-tabular">${waktu}</td>
        <td><span class="badge-mode mode-${String(sesi.mode_pengendali).toLowerCase()}">${sesi.mode_pengendali === 'RESPONSIF' ? 'Responsif' : 'Statis'}</span></td>
        <td>${String(sesi.preset_kepadatan || '-').charAt(0).toUpperCase() + String(sesi.preset_kepadatan || '-').slice(1).toLowerCase()}</td>
        <td class="kolom-angka">${this._formatDurasi(sesi.durasi_detik)}</td>
        <td class="kolom-angka">${this._formatAngka(sesi.awt_detik, 2)} dtk</td>
        <td class="kolom-angka">${Number(sesi.throughput) || 0}</td>
        <td class="kolom-aksi"></td>
      `;

      const selAksi = baris.querySelector('.kolom-aksi');
      if (Number(sesi.jumlah_darurat) > 0 && selAksi) {
        const idDetail = `detail-sesi-${sesi.id}`;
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
          <span class="laci-log-jumlah">${Array.isArray(sesi.log_darurat) ? sesi.log_darurat.length : 0} kejadian tercatat</span>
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
            ${Array.isArray(sesi.log_darurat)
              .map((log, idx) => `
                <tr>
                  <td>${idx + 1}</td>
                  <td>${log.jalur_asal}</td>
                  <td>${this._formatDurasi(log.waktu_deteksi_detik)}</td>
                  <td>${this._formatDurasi(log.waktu_melintas_detik)}</td>
                  <td>${this._formatAngka(log.durasi_respons_detik, 2)} dtk</td>
                </tr>
              `).join('')}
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

  /**
   * Melepas seluruh event listener dan timer aktif.
   */
  destroy() {
    this.sembunyikanToast();

    for (const { target, eventName, handler, options } of this._listeners) {
      target.removeEventListener(eventName, handler, options);
    }
    this._listeners = [];
  }
}

export default PengelolaUI;