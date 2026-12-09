# Product Requirements Document (PRD) — TrafficSense

## 1. Ringkasan Proyek & Batasan Ruang Lingkup

**TrafficSense** adalah aplikasi web *Single-Page Application* (SPA) berbasis **Pemrograman Berorientasi Objek (PBO)** yang mensimulasikan pengaturan lampu lalu lintas persimpangan empat lengan (`UTARA`, `TIMUR`, `SELATAN`, `BARAT`) secara adaptif dibandingkan dengan siklus waktu tetap (*statis*), lengkap dengan prioritas kendaraan darurat (*ambulance preemption*) dan pencatatan riwayat evaluasi ke database.

### 1.1 Tumpukan Teknologi (Tech Stack)

* **Visualisasi:** HTML5 Canvas 2D API (responsif layar penuh dengan dukungan `devicePixelRatio`).
* **Antarmuka & Gaya:** HTML5 semantik dan Vanilla CSS murni (tanpa Tailwind CSS, Bootstrap, atau framework CSS eksternal).
* **Logika & Arsitektur:** JavaScript ES6+ OOP Modules (`type="module"`) dengan enkapsulasi properti/method privat (`#`).
* **Backend & Database:** PHP 8+ (PDO dengan *prepared statements*) dan MySQL pada lingkungan server lokal Laragon.

### 1.2 Aturan Dasar Lalu Lintas

* **Lajur Kiri (Indonesia):** Kendaraan bergerak di sisi kiri jalan dari arah datangnya.
* **Dua Sub-Lajur Sejajar per Arah:** Setiap arah (`MASUK` dan `KELUAR`) selebar `80 px` dibagi oleh marka garis putus-putus menjadi dua sub-lajur selebar `40 px`, yaitu **`KIRI`** (sisi bahu jalan/luar) dan **`KANAN`** (sisi pembatas tengah/dalam).
* **Pergerakan Lurus:** Seluruh kendaraan bergerak lurus melintasi persimpangan tanpa manuver belok kiri maupun belok kanan.

### 1.3 Larangan Keras (Hard Prohibitions)

Fitur berikut **dilarang** diimplementasikan di dalam kode:

1. Manuver belok kendaraan atau perpindahan sub-lajur di tengah persimpangan.
2. Simulasi tabrakan fisik (*crash*/*collision damage*) antar-kendaraan; pergerakan memakai model *1D longitudinal car-following* dengan jarak aman pengereman.
3. Kecerdasan buatan (*AI*), *Machine Learning*, *Computer Vision*, atau integrasi perangkat keras IoT.
4. Tampilan multi-persimpangan, kontrol *zoom* kamera, atau *panning* kanvas manual.
5. Sistem autentikasi pengguna (*login*, *register*, *session user*).
6. Library atau framework eksternal (React, Vue, jQuery, Chart.js, Framer Motion, Tailwind, Bootstrap, ikon CDN eksternal).
7. Efek suara atau audio dalam bentuk apa pun.

## 2. Arsitektur Sistem & Pemisahan Modul PBO

Aplikasi disusun mengikuti arsitektur berlapis (*Directed Acyclic Graph* dari `L0` hingga `L6`) tanpa ketergantungan sirkular:

```text
trafficsense/
├── index.html                      # Entry point SPA & kontrak DOM (PRD §5)
├── CLAUDE.md                       # Panduan & batasan pengembangan Claude Code
├── docs/
│   ├── ARCHITECTURE_PBO.md         # Spesifikasi arsitektur PBO, 4 pilar & kontrak kelas
│   └── PRD.md                      # Spesifikasi fungsional, rumus, DOM, DB & API
├── css/
│   ├── style.css                   # Desain utama (Layered Neutral, Charcoal, Cobalt Blue)
├── js/
│   ├── main.js                     # Entry point L6: orkestrasi Engine, Renderer, UI, & ApiService
│   ├── config/
│   │   └── Konstanta.js            # L0: Konfigurasi fisika, SMP, durasi lampu, & preset
│   ├── entities/                   # L1: Hierarki kelas entitas kendaraan
│   │   ├── Kendaraan.js            # Base class kendaraan (koordinat pusat, arah, bounding box)
│   │   ├── Motor.js                # Subclass sepeda motor (SMP 0.5)
│   │   ├── Mobil.js                # Subclass mobil penumpang (SMP 1.0)
│   │   ├── Truk.js                 # Subclass truk kargo (SMP 2.5)
│   │   └── Ambulans.js             # Subclass kendaraan darurat prioritas
│   ├── controllers/                # L2: Hierarki strategi pengendali lampu lalu lintas
│   │   ├── PengendaliLampu.js      # Abstract base class siklus fase & manajemen Hold darurat
│   │   ├── PengendaliStatis.js     # Siklus waktu tetap (fixed-time round-robin)
│   │   └── PengendaliResponsif.js  # Siklus adaptif berbasis bobot SMP & preemption FIFO
│   ├── core/                       # L3: Mesin simulasi, spawner, & kalkulator metrik
│   │   ├── JalurSimulasi.js        # State satu lengan (antrean 2 sub-lajur, sensor, lampu)
│   │   └── SimulasiEngine.js       # Loop requestAnimationFrame, fisika 1D, & agregasi KPI
│   ├── view/                       # L4: Lapisan visualisasi kanvas
│   │   └── RendererKanvas.js       # Render peta Mini Motorways, lampu SUMO, kendaraan, & balon ambulans
│   ├── services/                   # L4: Komunikasi jaringan backend
│   │   └── ApiService.js           # Fetch wrapper ke endpoint PHP PDO (GET, POST, DELETE)
│   └── ui/                         # L5: Pengendali interaksi DOM
│       ├── DispatserDarurat.js     # Carousel melayang pemicu ambulans & cooldown per jalur
│       └── PengelolaUI.js          # Kendali sidebar, pill animasi, KPI live, toast, & riwayat
├── api/
│   └── sesi.php                    # REST endpoint PHP PDO (simpan, muat 10 sesi, hapus sesi)
└── sql/
    └── schema.sql                  # Definisi tabel MySQL `sesi_simulasi` dan `log_darurat`
```

## 3. Spesifikasi Kanvas, Geometri Jalan, & Entitas Kendaraan

### 3.1 Sistem Koordinat Kanvas Responsif (`RendererKanvas.js`)

* Kanvas (`#kanvas-simulasi`) mengisi penuh `#viewport-simulasi` (`100vw x 100vh`, `min-height: 600px`).
* Titik pusat persimpangan logis `(400, 400)` selalu dipetakan tepat ke tengah layar `(lebar / 2, tinggi / 2)` melalui translasi `offsetX = lebar / 2 - 400` dan `offsetY = tinggi / 2 - 400`.
* Kotak pusat persimpangan berada pada rentang koordinat logis `x ∈ [320, 480]` dan `y ∈ [320, 480]` (`160 px x 160 px`).

### 3.2 Koordinat Lajur, Sub-Lajur, Garis Henti, & Zona Sensor

| Lengan | Sumbu Gerak | Arah Masuk (rad) | Garis Henti | Sub-Lajur KIRI (Luar) | Sub-Lajur KANAN (Dalam) | Rentang Zona Sensor (240 px) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `UTARA` | `+Y` | `Math.PI / 2` | `y = 310` | `x = 460` | `x = 420` | `y ∈ [70, 310]` |
| `TIMUR` | `-X` | `Math.PI` | `x = 490` | `y = 460` | `y = 420` | `x ∈ [490, 730]` |
| `SELATAN` | `-Y` | `-Math.PI / 2` | `y = 490` | `x = 340` | `x = 380` | `y ∈ [490, 730]` |
| `BARAT` | `+X` | `0` | `x = 310` | `y = 340` | `y = 380` | `x ∈ [70, 310]` |

> **Catatan:** Lajur `KELUAR` berada pada sisi berlawanan terhadap sumbu pusat `400` (misalnya untuk `UTARA` keluar ke utara pada `x = 340` dan `x = 380`).

### 3.3 Spesifikasi 4 Jenis Entitas Kendaraan

| Kelas Entitas | Identifier | Lebar (px) | Panjang (px) | Bobot SMP | Kecepatan Maks (px/dtk) | Perilaku Khusus |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `Motor` | `MOTOR` | `14` | `26` | `0.5` | `155` | Akselerasi cepat, dapat memadati kedua sub-lajur |
| `Mobil` | `MOBIL` | `24` | `44` | `1.0` | `135` | Kendaraan standar acuan SMP |
| `Truk` | `TRUK` | `28` | `68` | `2.5` | `100` | Bodi dua bagian (bak kargo + kabin), akselerasi lebih lambat |
| `Ambulans` | `AMBULANS` | `26` | `48` | Prioritas | `175` | Sirine strobo aktif, memicu preemption & balon status di kanvas |

### 3.4 Fisika Pergerakan 1D & Jarak Aman

* Kendaraan dilahirkan (*spawn*) di luar batas layar (`batas.atas - 60`, `batas.bawah + 60`, `batas.kiri - 60`, atau `batas.kanan + 60`) pada sub-lajur `KIRI` atau `KANAN` yang memiliki ruang kosong cukup di titik masuk.
* Setiap kendaraan menghitung jarak bersih dari bemper depan ke bemper belakang kendaraan tepat di depannya pada sub-lajur yang sama (`jarakMinimum = 14 px`).
* Jika lampu lengan berstatus `MERAH` atau `KUNING` dan bemper depan kendaraan belum melewati garis henti, kendaraan melakukan deselerasi halus hingga berhenti tepat di belakang garis henti (atau di belakang antrean terakhir). Jika kendaraan sudah terlanjur melewati garis henti saat lampu berubah ke `KUNING`, kendaraan terus melaju melintasi persimpangan.
* Kendaraan dihapus dari memori setelah seluruh badannya keluar melewati tepi viewport seberang.

### 3.5 Konvensi Lampu Lalu Lintas SUMO & Balon Ambulans

* **`MERAH` & `KUNING`:** Batang lampu digambar melintang tegak lurus menutup penuh kedua sub-lajur masuk pada garis henti (`x1, y1 -> x2, y2` pada `KONFIG_SINYAL.tertutup`).
* **`HIJAU` & `HOLD`:** Batang lampu berotasi $90^\circ$ sejajar bahu luar lajur masuk (`KONFIG_SINYAL.terbuka`), disertai balon indikator hijau dengan ekor segitiga berisi teks hitung mundur `X.XXs` (font monospace) atau `Hold` saat ditahan untuk ambulans.
* **Balon Penunjuk Ambulans Dinamis di Kanvas (Wajib Ditambahkan di `RendererKanvas.js`):**
  * Selama objek `Ambulans` berada di dalam zona sensor hingga melewati garis henti persimpangan, `RendererKanvas` menggambar balon status ringkas tepat di atas koordinat `(ambulans.x, ambulans.y)` yang bergerak mengikuti posisi ambulans secara *real-time* (misalnya teks `"Prioritas darurat"` atau `"Jalur dibuka"`).
  * Status darurat di kanvas ditampilkan hanya melalui balon dinamis ini dan tidak menggunakan `#toast-notifikasi`.

## 4. Algoritma Kendali Lampu & Metrik Telemetri

### 4.1 Pengendali Statis (`PengendaliStatis`)

* Menjalankan siklus berurutan searah jarum jam: `UTARA -> TIMUR -> SELATAN -> BARAT`.
* Durasi tetap tiap fase: Hijau `15.0` detik, Kuning `2.5` detik, All-Red jeda aman `1.0` detik sebelum lengan berikutnya hijau.
* Tidak merespons kepadatan antrean maupun kedatangan ambulans.

### 4.2 Pengendali Responsif (`PengendaliResponsif`)

1. **Penentuan Durasi Hijau Adaptif (Berbasis Total SMP Zona Sensor):**
   * Menghitung total bobot SMP seluruh kendaraan di dalam zona sensor (`240 px`) pada lengan yang akan mendapat giliran:
     $$\text{SMP}_{\text{jalur}} = 0.5 \cdot N_{\text{motor}} + 1.0 \cdot N_{\text{mobil}} + 2.5 \cdot N_{\text{truk}}$$
   * Durasi hijau dihitung proporsional dengan kapasitas pelepasan 2 sub-lajur paralel
     dan start-up lost time 4.0 detik:
     $$T_{\text{hijau}} = \text{clamp}\left(4.0 + \frac{\text{SMP}_{\text{jalur}}}{2} \cdot 1.5,\; 6.0,\; 24.0\right)\text{ detik}$$
   * **Early Cut-Off (Pemotongan Hijau Dini):** Setelah hijau berjalan minimal `5.0` detik, jika zona sensor dan antrean pada lengan tersebut sudah kosong sepenuhnya sementara lengan lain memiliki antrean, lampu langsung beralih ke `KUNING`.
   * **Starvation Guard:** Lengan yang memiliki antrean tidak boleh menunggu lebih dari `45.0` detik tanpa mendapat giliran hijau.
2. **Preemption Kendaraan Darurat (Antrean FIFO):**
   * Saat `Ambulans` terdeteksi masuk ke zona sensor sebuah lengan, lengan tersebut masuk ke antrean prioritas FIFO.
   * **Jika lengan ambulans sedang `HIJAU`:** Timer hitung mundur hijau berjalan normal. Apabila sisa waktu hijau habis (`0.00s`) sebelum ambulans melewati garis henti persimpangan, status berubah menjadi `Hold` (menahan hijau tetap terbuka) sampai ambulans melintas, lalu langsung beralih ke `KUNING`.
   * **Jika lengan ambulans sedang `MERAH`:** Lengan yang sedang hijau segera dipotong ke `KUNING` (`2.0` detik) lalu All-Red (`0.8` detik), kemudian langsung membuka hijau (`Hold`) untuk lengan ambulans hingga ambulans melintas.

### 4.3 Preset Kepadatan & Laju Kelahiran (`spawn_rate`)

Nilai `spawn_rate` menyatakan probabilitas/laju rata-rata kelahiran kendaraan per detik per arah (`0.05` hingga `0.80` kendaraan/dtk) dengan komposisi acak sekitar `45%` Motor, `40%` Mobil, dan `15%` Truk:

* **`SEPI`:** Utara-Selatan = `0.15`/dtk, Timur-Barat = `0.15`/dtk.
* **`NORMAL`:** Utara-Selatan = `0.35`/dtk, Timur-Barat = `0.35`/dtk.
* **`PADAT_ASIMETRIS`:** Utara-Selatan = `0.65`/dtk, Timur-Barat = `0.15`/dtk.
* **`KUSTOM`:** Aktif otomatis apabila pengguna menggeser salah satu slider secara manual.

### 4.4 Rumus Metrik Evaluasi

* **Waktu Tunggu Kendaraan (`waktuTunggu`):** Akumulasi waktu (detik simulasi) ketika kecepatan kendaraan berada di bawah `5 px/dtk` sebelum melewati garis henti.
* **Average Waiting Time (AWT):**
  $$\text{AWT} = \frac{\sum \text{waktuTunggu seluruh kendaraan (selesai + aktif)}}{\text{Total kendaraan terlayani + antrean aktif}}$$
* **Throughput:** Jumlah total kendaraan yang berhasil melewati garis henti persimpangan selama sesi berjalan.
* **Rata-Rata Respons Darurat:** Selisih waktu sejak `Ambulans` masuk ke zona sensor hingga melewati garis henti persimpangan (`waktuMelintas - waktuDeteksi`), dirata-ratakan untuk seluruh ambulans pada sesi tersebut.

## 5. Sistem Desain UI/UX & Inventaris Komponen DOM

### 5.1 Identitas Visual & Aturan Anti-AI-Slop

* **Tipografi:** Google Fonts Poppins (`400`, `500`, `600`, `700`), `letter-spacing: -0.015em` pada judul dan nilai KPI, serta `font-variant-numeric: tabular-nums` pada seluruh angka dinamis.
* **Palet Warna (Layered Neutral Surfaces + Charcoal + 1 Hero Accent Card):**
  * Permukaan panel wadah utama: `#F4F5F7` (`border-radius: 20px`, `border: 1px solid rgba(15, 23, 42, 0.07)`).
  * Kartu sub-komponen dalam: `#FFFFFF` (`border-radius: 14px`).
  * Kontrol primer & indikator aktif: Charcoal `#272A30` / `#3B3E47` dengan teks `#FFFFFF`.
  * **1 Hero Accent Card (Cobalt Blue):** Gradien `linear-gradient(135deg, #2563EB 0%, #3B82F6 100%)` diterapkan secara eksklusif pada kartu sorotan Rata-rata tunggu (`#out-awt-utama`) di panel telemetri kanan bawah dan kartu Rata-rata tunggu pada kolom Mode Responsif di bagian perbandingan langsung.
  * Warna hijau (`#22c55e`), kuning (`#f59e0b`), dan merah (`#ef4444`) dibatasi hanya untuk indikator lampu lalu lintas dan ikon status toast.
* **Koreografi Animasi:** Kurva `cubic-bezier(0.22, 1, 0.36, 1)` untuk pembukaan sidebar berbasis `clip-path`, stagger masuk grup kontrol (`35ms` per baris), dan *sliding active pill* penuh slot pada pilihan mode serta kecepatan.
* **Aturan Penulisan Teks UI:** Gunakan *sentence case* yang ringkas dan alami; hindari huruf kapital semua (`ALL CAPS`), tanda hubung panjang (`—`), maupun pola `Label: NILAI` dengan kontras warna mencolok.

### 5.2 Pemetaan Komponen UI & ID DOM Wajib

| Bagian UI | Posisi & Perilaku | ID / Selector DOM Utama | Status Implementasi |
| :--- | :--- | :--- | :--- |
| **Section 1: Kanvas Simulasi** | Fullscreen `100vw x 100vh` | `#viewport-simulasi`, `#kanvas-simulasi` | Tampilan & entitas statis selesai; menunggu loop `SimulasiEngine` & balon ambulans |
| **Section 3: Sidebar Kendali** | Floating drawer kanan atas (`position: absolute`, lebar `320px`) | `#tombol-toggle-sidebar`, `#sidebar-kendali`, `#btn-tutup-sidebar`, `input[name="mode"]`, `#input-preset-kepadatan`, `#input-spawn-us`, `#val-spawn-us`, `#input-spawn-tb`, `#val-spawn-tb`, `input[name="speed"]`, `#btn-start-pause`, `#btn-reset`, `#btn-simpan-sesi` | Interaksi UI lokal di `PengelolaUI.js` selesai; menunggu sambungan ke `SimulasiEngine` & `ApiService` |
| **Section 4: Dispatser Ambulans** | Floating carousel tengah bawah (`position: absolute`) | `#wadah-dispatser` (`.dispatser-dock`, `.dispatser-slot`, `.dispatser-tooltip`) | Komponen `DispatserDarurat.js` selesai; menunggu sambungan spawn `Ambulans` & cooldown waktu simulasi |
| **Section 5: Ringkasan Telemetri** | Kartu horizontal 2 kolom di kanan bawah (`position: absolute`, lebar maks `560px`) | `#kartu-statistik`, `#badge-mode-aktif`, `#out-durasi-sesi`, `#out-awt-utama`, `#out-throughput`, `#out-avg-respons-darurat`, `#out-antrean-aktif`, `#tabel-status-jalur` | Tata letak selesai; saat ini masih berisi angka placeholder statis dan menunggu pembaruan *real-time* per frame |
| **Section 6: Komparasi & Riwayat** | Area bawah layar (*below the fold*, `max-width: 1120px`) | `#bagian-riwayat`, `#comp-awt-statis`, `#comp-awt-responsif`, `#comp-selisih-persen`, `#tabel-riwayat-sesi`, `.btn-detail-darurat` | Tata letak & interaksi laci detail selesai; menunggu data dinamis dari MySQL via `ApiService` |
| **Section 7: Toast Notifikasi** | Melayang di pojok kiri atas (`position: fixed`), khusus umpan balik CRUD & reset | `#toast-notifikasi` (`.toast-ikon`, `.toast-pesan`), format `[teks]` atau `[ikon] [teks]` | Fungsi `tampilkanToast()` siap; harus disambungkan ke respons `POST`/`DELETE` MySQL & validasi minimal 5 kendaraan |

## 6. Skema Database MySQL & Kontrak API PHP PDO

### 6.1 Skema Tabel (`sql/schema.sql`)

```sql
CREATE DATABASE IF NOT EXISTS trafficsense
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE trafficsense;

CREATE TABLE IF NOT EXISTS sesi_simulasi (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  mode_pengendali ENUM('STATIS', 'RESPONSIF') NOT NULL,
  preset_kepadatan ENUM('SEPI', 'NORMAL', 'PADAT_ASIMETRIS', 'KUSTOM') NOT NULL,
  spawn_rate_us DECIMAL(4, 2) NOT NULL,
  spawn_rate_tb DECIMAL(4, 2) NOT NULL,
  durasi_detik INT UNSIGNED NOT NULL,
  awt_detik DECIMAL(6, 2) NOT NULL,
  throughput INT UNSIGNED NOT NULL,
  jumlah_darurat INT UNSIGNED NOT NULL DEFAULT 0,
  avg_respons_darurat DECIMAL(6, 2) NULL,
  dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_mode_dibuat (mode_pengendali, dibuat_pada DESC)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS log_darurat (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  sesi_id INT UNSIGNED NOT NULL,
  urutan TINYINT UNSIGNED NOT NULL,
  jalur_asal ENUM('UTARA', 'TIMUR', 'SELATAN', 'BARAT') NOT NULL,
  waktu_deteksi_detik INT UNSIGNED NOT NULL,
  waktu_melintas_detik INT UNSIGNED NOT NULL,
  durasi_respons_detik DECIMAL(6, 2) NOT NULL,
  CONSTRAINT fk_log_sesi
    FOREIGN KEY (sesi_id) REFERENCES sesi_simulasi(id)
    ON DELETE CASCADE
) ENGINE=InnoDB;
```

### 6.2 Kontrak Endpoint `api/sesi.php`

Seluruh respons menggunakan header `Content-Type: application/json; charset=utf-8` dengan struktur `{ "sukses": boolean, "pesan": string, "data": ... }`.

1. **`GET api/sesi.php`**
   * Mengambil 10 sesi terakhir (`ORDER BY dibuat_pada DESC, id DESC LIMIT 10`) beserta daftar `log_darurat` masing-masing sesi.
   * Menghitung agregasi komparasi Head-to-Head langsung dari seluruh baris tabel `sesi_simulasi` (`jumlah_sesi`, `rata_awt`, `rata_throughput` untuk masing-masing `STATIS` dan `RESPONSIF`, serta persentase penghematan waktu tunggu).
2. **`POST api/sesi.php`**
   * Menerima payload JSON data sesi dan array `log_darurat`.
   * **Validasi Server:** Menolak penyimpanan dengan status HTTP `422` jika `throughput < 5` (pesan: `"Minimal 5 kendaraan melintas untuk menyimpan sesi"`).
   * Menyimpan ke `sesi_simulasi` dan `log_darurat` dalam satu transaksi PDO (`beginTransaction` / `commit`).
3. **`DELETE api/sesi.php?id={id}`** *(opsional untuk pengelolaan riwayat)*
   * Menghapus satu sesi berdasarkan `id` (otomatis menghapus `log_darurat` terkait melalui `ON DELETE CASCADE`).

### 6.3 Aturan Render Tabel Riwayat (`#tabel-riwayat-sesi`)

* Jika `jumlah_darurat > 0`, render tombol `.tombol-detail-log.btn-detail-darurat` berlabel `"{jumlah_darurat} darurat"` yang membuka baris laci rincian `log_darurat` di bawahnya.
* Jika `jumlah_darurat === 0`, jangan render tombol interaktif; tampilkan teks statis redup `<span class="teks-tanpa-darurat">0 darurat</span>`.