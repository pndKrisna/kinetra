# CLAUDE.md - Panduan Pengembangan TrafficSense v2.0

## Ringkasan Proyek
TrafficSense v2.0 adalah aplikasi web simulasi lalu lintas SPA berbasis **HTML5 Canvas 2D**, **Vanilla JavaScript (ES6+ OOP Modules tanpa bundler)**, **CSS**, **PHP 8+ (PDO)**, dan **MySQL** (Laragon). Aplikasi ini memodelkan **Simpang Empat Jl. Udayana – Plaza Undiksha – Gerbang Rektorat (Gde Manik)** dengan konfigurasi lajur kiri Indonesia asimetris **2-2-2-1**.

## Arsitektur Modul (L0 - L6)
- `js/config/Konstanta.js` (L0): Konstanta aturan lajur 2-2-2-1, spesifikasi kendaraan, timer lampu, motor sejajar, dan 5 skenario kampus.
- `js/config/GeometriSimpang.js` (L0): Satu-satunya sumber kebenaran (*single source of truth*) untuk koordinat kanvas logis `1600 x 900`, poligon badan jalan, kapsul median, zebra cross, garis henti, batang sinyal, dan 15 kurva Cubic Bezier (`KURVA_LINTASAN`).
- `js/entities/Kendaraan.js` (L1): Superclass `Kendaraan` dan subclass `Motor`, `Mobil`, `Truk`, `Ambulans` dengan pergerakan kurva Bezier dan antrean motor sejajar.
- `js/controllers/PengendaliLampu.js` (L2): `PengendaliStatis` dan `PengendaliResponsif` (adaptif SMP + *preemption* ambulans FIFO dengan fase `Hold`).
- `js/core/JalurSimulasi.js` & `js/core/SimulasiEngine.js` (L3): Manajemen antrean per lengan, sensor SMP, loop simulasi, dan telemetri.
- `js/view/RendererKanvas.js` (L4): Rendering hybrid citra satelit HD (`assets/img/simpang-udayana-hd.png`) + lapisan jalan vektor gaya SUMO.
- `js/services/ApiService.js` (L5) & `js/ui/PengelolaUI.js` (L6): Integrasi REST API `api/sesi.php` dan antarmuka kontrol.

## Aturan Ketat Modifikasi Geometri & Visual Kanvas
1. **Sinkronisasi `GeometriSimpang.js` dan `RendererKanvas.js`**: Setiap pergeseran koordinat jalan, median, zebra cross, atau garis henti wajib memperbarui titik `p0` / `p3` yang relevan pada `KURVA_LINTASAN` di `GeometriSimpang.js` agar kendaraan tetap berhenti dan berbelok tepat pada marka.
2. **Bagian Terkunci (JANGAN DIUBAH)**: Kemiringan lengan `SELATAN` (Gerbang Rektorat) serta posisi trotoar/kereb sudut tenggara (pertemuan lengan `SELATAN` dan `TIMUR`) sudah presisi. Jangan mengubah koordinat sudut tenggara maupun arah sumbu lengan `SELATAN` kecuali diminta secara eksplisit.
3. **Anatomi Visual Jalan Gaya SUMO**:
   - Latar utama: `assets/img/simpang-udayana-hd.png` penuh `1600 x 900` px tanpa celah tepi.
   - Tepi luar jalan: Aspal hitam pekat (`#050505`), dibingkai **kereb putih tipis** (`~1.5-2 px`), lalu **trotoar abu-abu** (`~6-7 px`) di sisi terluar. Sudut pertemuan lengan Selatan memakai sambungan tajam (`miter`).
   - Median tengah jalan (`BARAT`, `TIMUR`, `UTARA`): Kapsul berujung setengah lingkaran dengan bagian dalam berlubang (menampilkan taman satelit asli) dan dibingkai **kereb putih tipis saja** (tanpa trotoar abu-abu).
   - Zebra cross: Bilah putih melintasi area leher median sehingga median tampak terpotong rapi oleh garis penyeberangan, menyisakan ujung setengah lingkaran median di sisi persimpangan.
4. **Kontrak Ekspor**: Jangan pernah menghapus atau mengubah nama named exports yang sudah ada di `GeometriSimpang.js` maupun `RendererKanvas.js`.

## Verifikasi Perubahan
Setiap perubahan pada file JS diverifikasi dengan melakukan Hard Reload (`Ctrl + Shift + R`) pada `http://trafficsense.test` di browser dan memastikan tidak ada error di DevTools Console.