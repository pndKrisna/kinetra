# CLAUDE.md — Panduan Pengembangan TrafficSense

## 1. Sumber Kebenaran Spesifikasi
- Selalu baca **`PRD.md`** sebelum menulis atau mengubah kode untuk memastikan kesesuaian koordinat kanvas, rumus fisika, algoritma lampu, ID DOM, dan kontrak API.
- Jika terdapat file dokumentasi arsitektur di folder `docs/`, gunakan sebagai acuan struktur modul tanpa bertentangan dengan `PRD.md`.

## 2. Perlindungan Antarmuka yang Sudah Selesai
File berikut sudah melalui tahap desain akhir dan **dilarang dirombak tampilan maupun gayanya**:
- `css/style.css` dan `css/dispatser-darurat.css` (jangan ubah palet Layered Neutral `#F4F5F7` + `#FFFFFF`, Charcoal `#272A30`, Cobalt Blue hero card, font `Poppins`, maupun animasinya).
- `js/ui/DispatserDarurat.js` (pertahankan komponen carousel dan callback `onDispatch`).
- `index.html` (jangan ubah tata letak maupun ID DOM yang sudah ada; perubahan pada `index.html` hanya diperbolehkan untuk mengganti `<script type="module">` pratinjau menjadi pemanggilan `./js/main.js`).

## 3. Arsitektur PBO & Standar Kode
- **Stack:** JavaScript ES6+ OOP Modules murni (`type="module"`), HTML5 Canvas 2D, Vanilla CSS, PHP 8+ PDO, dan MySQL.
- **Pilar PBO:** Terapkan enkapsulasi properti/method privat (`#`), pewarisan (`Kendaraan` dan `PengendaliLampu`), serta polimorfisme secara nyata.
- **Hirarki Modul (DAG L0 ke L6):**
  - `L0`: `js/config/Konstanta.js`
  - `L1`: `js/entities/{Kendaraan,Motor,Mobil,Truk,Ambulans}.js`
  - `L2`: `js/controllers/{PengendaliLampu,PengendaliStatis,PengendaliResponsif}.js`
  - `L3`: `js/core/{JalurSimulasi,SimulasiEngine}.js`
  - `L4`: `js/view/RendererKanvas.js`, `js/services/ApiService.js`
  - `L5`: `js/ui/{DispatserDarurat,PengelolaUI}.js`
  - `L6`: `js/main.js`
- **Konvensi Penamaan:** Gunakan Bahasa Indonesia yang konsisten dengan file yang sudah ada (`RendererKanvas`, `PengelolaUI`, `DispatserDarurat`).
- **Teks UI Dinamis (Anti-AI-Slop):** Gunakan *sentence case* yang singkat dan alami untuk seluruh teks status, balon ambulans, dan toast. Dilarang memakai huruf kapital semua (`ALL CAPS`), tanda hubung panjang (`--`), atau format `Label: NILAI` dengan warna mencolok.

## 4. Larangan Keras (Hard Prohibitions)
1. **Dilarang** membuat fitur belok kiri/kanan atau pindah sub-lajur di tengah persimpangan.
2. **Dilarang** membuat simulasi tabrakan fisik (*crash*/*collision damage*); pergerakan wajib memakai model *1D longitudinal car-following* dengan jarak aman pengereman.
3. **Dilarang** menambahkan AI/ML, IoT, autentikasi pengguna (*login*/*register*), efek suara/audio, atau library/CDN eksternal (Tailwind, Bootstrap, React, jQuery, Chart.js, ikon CDN).

## 5. Backend PHP & Database MySQL (Laragon)
- Database MySQL bernama `trafficsense` dengan tabel `sesi_simulasi` dan `log_darurat` (`sql/schema.sql`).
- Endpoint REST berada di `api/sesi.php` menggunakan PHP PDO dengan *prepared statements* dan respons JSON `{ "sukses": boolean, "pesan": string, "data": ... }`.
- Validasi server wajib menolak penyimpanan sesi (`HTTP 422`) jika `throughput < 5`.

## 6. Pengujian Lokal
- Jalankan server lokal dengan PHP built-in server (`php -S localhost:8000`) atau Laragon (`http://localhost/trafficsense/`). Jangan membuka aplikasi lewat protokol `file:///`.