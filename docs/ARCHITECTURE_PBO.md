# Arsitektur Perangkat Lunak & Kontrak PBO - TrafficSense v2.0

**Versi Dokumen:** 2.0 (Revisi Simpang Jl. Udayana - Plaza Undiksha)  
**Paradigma:** Pemrograman Berorientasi Objek (ES6+ Modules) + Client-Server REST (PHP 8+ PDO & MySQL)  
**Resolusi Logis Kanvas:** `1600 x 900` piksel (`16:9`)  

---

## 1. Ikhtisar Arsitektur & Penerapan Pilar PBO

**TrafficSense v2.0** memisahkan secara tegas konfigurasi geometri jalan, entitas kendaraan 2D, algoritma pengendali lampu lalu lintas, mesin simulasi fisika, lapisan visualisasi hybrid SUMO, dan pengendali antarmuka pengguna.

1. **Enkapsulasi (*Encapsulation*):** Seluruh atribut internal kelas inti (`Kendaraan`, `PengendaliLampu`, `JalurSimulasi`, `SimulasiEngine`, `RendererKanvas`, `PengelolaUI`) menggunakan *private class fields* (`#`) dan hanya mengekspos *getter* atau metode publik yang terkontrol.
2. **Pewarisan (*Inheritance*):** Kelas dasar `Kendaraan` mewariskan perilaku kinematika 2D, progres kurva *Bezier*, rotasi kanvas, dan pencatatan waktu tunggu kepada `Motor`, `Mobil`, `Truk`, dan `Ambulans`. Kelas abstrak `PengendaliLampu` mewariskan manajemen timer fase, siklus 4 lengan, dan pelacakan *starvation* kepada `PengendaliStatis` dan `PengendaliResponsif`.
3. **Polimorfisme (*Polymorphism*):**
   * `SimulasiEngine` dan `RendererKanvas` memanggil `kendaraan.perbarui(dt, batasMaju)` dan `kendaraan.gambar(ctx)` tanpa memeriksa tipe kendaraan (`instanceof`), sementara setiap subclass meng-override `gambarBentuk(ctx)` untuk menggambar siluet spesifiknya.
   * `SimulasiEngine` berkomunikasi dengan pengendali lampu melalui antarmuka seragam `pengendali.perbarui(dt, daftarJalur)` dan `pengendali.deteksiDarurat(idLengan, adaAmbulans)`, sehingga perpindahan mode **Statis** ke **Responsif** terjadi secara polimorfis.
4. **Abstraksi & Pemisahan Tanggung Jawab (*Separation of Concerns*):** `PengendaliResponsif` tidak bergantung pada koordinat piksel maupun kurva *Bezier*; ia hanya membaca total bobot **SMP** dan status sensor dari `JalurSimulasi`, sehingga algoritma kendalinya tetap siap diadaptasi ke sensor lapangan nyata.

---

## 2. Struktur Direktori Proyek v2.0

```text
trafficsense/
├── CLAUDE.md
├── index.html
├── .claude/
│   └── settings.local.json
├── api/
│   └── sesi.php
├── assets/
│   └── img/
│       └── simpang-udayana-hd.png      # [BARU] Citra satelit HD bersih rasio 16:9 (1600x900)
├── css/
│   └── style.css
├── docs/
│   ├── ARCHITECTURE_PBO.md
│   └── PRD.md
├── js/
│   ├── main.js                         # [L6] Titik masuk aplikasi & preload aset gambar
│   ├── config/
│   │   ├── Konstanta.js                # [L0] Konstanta fisika, SMP, durasi lampu, 8 skenario Undiksha
│   │   └── GeometriSimpang.js          # [L0] [BARU] Koordinat simpang asimetris & 12 kurva Bezier
│   ├── entities/
│   │   ├── Kendaraan.js                # [L1] Kelas dasar kendaraan 2D (x, y, heading, progres kurva)
│   │   ├── Motor.js                    # [L1] Subclass Motor (0.5 SMP, 1 sub-slot menyamping)
│   │   ├── Mobil.js                    # [L1] Subclass Mobil (1.0 SMP, 2 sub-slot penuh)
│   │   ├── Truk.js                     # [L1] Subclass Truk/Bus (2.5 SMP, 2 sub-slot penuh)
│   │   └── Ambulans.js                 # [L1] Subclass Ambulans (1.5 SMP, pemicu preemption)
│   ├── controllers/
│   │   ├── PengendaliLampu.js          # [L2] Kelas dasar siklus 4 fase tunggal (B -> T -> U -> S)
│   │   ├── PengendaliStatis.js         # [L2] Implementasi hijau tetap 15.0 detik
│   │   └── PengendaliResponsif.js      # [L2] Implementasi adaptif SMP, early cut-off, preemption
│   ├── core/
│   │   ├── JalurSimulasi.js            # [L3] Manajemen antrean lengan, sub-slot motor, sensor 120px
│   │   └── SimulasiEngine.js           # [L3] Mesin fisika 2D, spawner bobot relatif, telemetri
│   ├── services/
│   │   └── ApiService.js               # [L4] Klien REST async ke api/sesi.php
│   ├── ui/
│   │   └── PengelolaUI.js              # [L5] Kontrol panel utama, Mode lanjutan & dispatser manual
│   └── view/
│       └── RendererKanvas.js           # [L4] Renderer hybrid citra satelit + vektor jalan gaya SUMO
└── sql/
    └── schema.sql
```

*Catatan Perubahan Struktur:* `DispatserDarurat.js` pada v1.0 digabungkan ke dalam `js/ui/PengelolaUI.js` agar seluruh sinkronisasi state antarmuka (panel utama, kartu mengambang `Mode lanjutan`, bilah dispatser ambulans manual bawah, kartu telemetri, dan drawer riwayat) dikelola terpusat dalam satu lapisan presentasi.

---

## 3. Hierarki Lapisan & Grafik Ketergantungan Asiklik (DAG `L0` - `L6`)

Setiap modul hanya boleh mengimpor modul dari lapisan dengan nomor **lebih rendah** untuk mencegah *circular dependency*.

```text
[L6] main.js
  │
  ├──► [L5] PengelolaUI.js
  │      │
  │      ├──► [L4] ApiService.js
  │      ├──► [L3] SimulasiEngine.js
  │      ├──► [L2] PengendaliStatis.js, PengendaliResponsif.js
  │      └──► [L0] Konstanta.js
  │
  ├──► [L4] RendererKanvas.js ──► [L0] Konstanta.js, GeometriSimpang.js
  │
  └──► [L3] SimulasiEngine.js
         │
         ├──► [L3] JalurSimulasi.js ──► [L0] Konstanta.js, GeometriSimpang.js
         ├──► [L2] PengendaliLampu.js ──► [L0] Konstanta.js
         ├──► [L1] Motor.js, Mobil.js, Truk.js, Ambulans.js ──► Kendaraan.js ──► [L0]
         └──► [L0] Konstanta.js, GeometriSimpang.js
```

---

## 4. Kontrak Modul & Spesifikasi Kelas (`L0` - `L6`)

### 4.1 Lapisan `L0`: Konfigurasi & Geometri Statis

#### `js/config/Konstanta.js`
Menyimpan seluruh konstanta domain dan tabel konfigurasi skenario tanpa logika DOM maupun kanvas.
* `DIMENSI_KANVAS`: `{ LEBAR: 1600, TINGGI: 900 }` (`16:9`).
* `ID_LENGAN`: `['BARAT', 'TIMUR', 'UTARA', 'SELATAN']` (urutan siklus 4 fase tunggal).
* `KONFIGURASI_LAJUR`: Mendefinisikan tata lajur `2 - 2 - 2 - 1` (`BARAT: 2`, `TIMUR: 2`, `UTARA: 2`, `SELATAN: 1`), jarak zona sensor `120` piksel sebelum garis henti, lebar lajur `34` piksel, serta offset lateral sub-slot motor (`KIRI: -8`, `KANAN: +8`).
* `BOBOT_SMP`: `{ MOTOR: 0.5, MOBIL: 1.0, TRUK: 2.5, AMBULANS: 1.5 }`.
* `PARAMETER_LAMPU`:
  * Statis: `{ HIJAU: 15.0, KUNING: 2.5, ALL_RED: 1.0 }`.
  * Responsif: `{ HIJAU_MIN: 6.0, HIJAU_MAKS: 24.0, HIJAU_MIN_PREEMPTION: 3.0, KUNING: 2.5, ALL_RED: 1.0, STARVATION_MAKS: 45.0, FAKTOR_SMP: 1.6 }`.
* `SKENARIO_EVENT`: Objek berisi 8 preset kampus Undiksha (`normal`, `wisuda_datang`, `wisuda_bubar`, `pkkmb_datang`, `pkkmb_bubar`, `gdemanik_datang`, `gdemanik_bubar`, `proyek_malam`) ditambah `kustom`. Setiap entri menyimpan `label`, `grup`, serta konfigurasi per lengan `{ intensitas, bobotKendaraan: { motor, mobil, truk }, bobotBelok: { lurus, kiri, kanan } }`.

#### `js/config/GeometriSimpang.js`
Menyimpan peta koordinat piksel `1600 x 900` untuk Simpang Jl. Udayana - Plaza Undiksha dan utilitas matematika lintasan kurva.
* **Data Struktur Jalan Vektor (`PETA_JALAN`):**
  * `poligonAspal`: Daftar titik koordinat poligon badan jalan hitam (mempertahankan celah **Taman Median Jl. Udayana** pada lengan Barat/Timur dan median **Plaza Undiksha** pada lengan Utara).
  * `markaPutusPutus`: Segmen garis pembagi 2 lajur pada lengan Barat, Timur, dan Utara.
  * `garisKuningSelatan`: Segmen garis pemisah dua arah pada lengan Selatan (1 lajur masuk, 1 lajur keluar).
  * `zebraCross`: Posisi, lebar, dan sudut kemiringan marka penyeberangan di mulut keempat lengan.
  * `garisHenti`: Titik awal `(x1, y1)`, titik akhir `(x2, y2)`, dan titik pusat label *countdown* untuk tiap lengan.
* **Tabel Lajur & 12 Kurva Bezier (`LINTASAN_LENGAN`):**
  * Untuk setiap lengan (`BARAT`, `TIMUR`, `UTARA`, `SELATAN`), mendefinisikan daftar lajur masuk (`indexLajur: 0` untuk kiri/pinggir, `indexLajur: 1` untuk kanan/median pada lengan 2-lajur; `indexLajur: 0` tunggal pada `SELATAN`), titik `spawn`, titik `stopLine`, vektor arah masuk, dan batas titik `sensorStart` (`120 px` sebelum `stopLine`).
  * Untuk setiap kombinasi `(lenganAsal, indexLajur, arahBelok)` (`LURUS`, `KIRI`, `KANAN`), menyimpan kurva *Quadratic Bezier* `(P0, P1, P2)` atau *Cubic Bezier* `(P0, P1, P2, P3)` yang menghubungkan `stopLine` lengan asal ke titik masuk lajur keluar lengan tujuan, beserta segmen lurus keluar hingga luar batas kanvas (`exitPoint`).
* **Metode Utilitas Publik:**
  * `evaluasiBezier(kurva, t)` -> mengembalikan `{ x, y, heading, panjangEstimasi }` pada parameter `t` (`0.0` - `1.0`) menggunakan turunan pertama kurva (`Math.atan2(dy, dx)`).
  * `hitungPanjangKurva(kurva, segmen = 24)` -> mengembalikan panjang lintasan dalam piksel agar kecepatan linier (`px/dtk`) dikonversi secara konstan menjadi laju perubahan `dt_kurva` tanpa percepatan semu saat menikung.

---

### 4.2 Lapisan `L1`: Entitas Kendaraan 2D

#### `js/entities/Kendaraan.js`
Kelas dasar seluruh entitas lalu lintas.
* **Atribut Privat (`#`):**
  * `#id`, `#jenis`, `#bobotSmp`, `#panjang`, `#lebar`, `#kecepatanMaks`, `#akselerasi`
  * `#lenganAsal`, `#indexLajur`, `#subSlot` (`'KIRI'`, `'KANAN'`, atau `'PENUH'`)
  * `#arahBelok` (`'LURUS'`, `'KIRI'`, `'KANAN'`)
  * `#faseGerak` (`'PENDEKATAN'`, `'PERSIMPANGAN'`, `'KELUAR'`)
  * `#x`, `#y`, `#heading`, `#kecepatanSaatIni`
  * `#jarakPendekatan` (sisa jarak menuju `stopLine`), `#progresKurva` (`0.0` - `1.0`), `#jarakKeluar`
  * `#waktuTunggu` (akumulasi detik saat kecepatan `< 2 px/dtk` pada fase `PENDEKATAN`), `#sudahLewatGarisHenti`
* **Metode Utama:**
  * `perbarui(dt, kecepatanTarget, harusBerhentiDiGaris)`: Memperbarui kecepatan dengan akselerasi/deselerasi halus, memajukan posisi pada fase `PENDEKATAN` (berhenti tepat di `stopLine` jika lampu merah/kuning), lalu beralih ke fase `PERSIMPANGAN` mengikuti kurva *Bezier* dari `GeometriSimpang`, dan berlanjut lurus di fase `KELUAR` hingga keluar kanvas.
  * `gambar(ctx)`: Menyimpan state kanvas (`ctx.save()`), melakukan translasi ke `(#x, #y)` dan rotasi `ctx.rotate(#heading)`, memanggil hook `this.gambarBentuk(ctx)`, lalu memulihkan state (`ctx.restore()`).
  * `gambarBentuk(ctx)`: Metode abstrak (melempar `Error` jika tidak di-override subclass).

#### Subclass Kendaraan
* **`Motor.js`:** `bobotSmp = 0.5`, dimensi `16 x 8 px`, `subSlot` tunggal (`'KIRI'` atau `'KANAN'`). Menggambar bodi motor ramping, stang, dan helm pengendara.
* **`Mobil.js`:** `bobotSmp = 1.0`, dimensi `30 x 16 px`, `subSlot = 'PENUH'`. Menggambar bodi sedan/MPV dengan kaca depan, atap, dan lampu belakang.
* **`Truk.js`:** `bobotSmp = 2.5`, dimensi `46 x 18 px`, `subSlot = 'PENUH'`, kecepatan puncak lebih rendah. Menggambar kabin depan dan bak kargo panjang.
* **`Ambulans.js`:** `bobotSmp = 1.5`, dimensi `34 x 17 px`, `subSlot = 'PENUH'`, atribut tambahan `#waktuDeteksiSensor` dan `#stroboFase` untuk animasi lampu sirine merah-biru berkedip serta label status saat memicu *preemption*.

---

### 4.3 Lapisan `L2`: Pengendali Lampu Lalu Lintas (4 Fase Tunggal)

#### `js/controllers/PengendaliLampu.js`
Kelas dasar pengendali siklus 4 lengan bergantian satu per satu (`BARAT -> TIMUR -> UTARA -> SELATAN`).
* **Atribut Privat (`#`):** `#indeksFaseAktif`, `#statusLampu` (`'HIJAU'`, `'KUNING'`, `'ALL_RED'`, `'HOLD'`), `#sisaWaktuFase`, `#durasiHijauBerjalan`, `#durasiHijauTerakhirPerLengan`, `#waktuTungguLengan` (tracker *starvation*), `#antreanDarurat` (FIFO array ID lengan).
* **Metode Publik:** `perbarui(dt, petaJalur)`, `getStatusLengan(idLengan)`, `getSisaWaktu()`, `getLenganAktif()`, `getDurasiHijauTerakhir(idLengan)`, `reset()`, serta hook `hitungDurasiHijau(jalur)` dan `cekPemotonganDini(jalur, petaJalur)`.

#### `js/controllers/PengendaliStatis.js`
* Meng-override `hitungDurasiHijau()` untuk selalu mengembalikan `15.0` detik.
* Mengabaikan antrean SMP dan sinyal ambulans (`cekPemotonganDini()` selalu `false`).

#### `js/controllers/PengendaliResponsif.js`
* **Durasi Hijau Adaptif:** Menghitung $\text{clamp}(6.0 + \text{totalSMP} \times 1.6,\; 6.0,\; 24.0)$ detik saat fase hijau dimulai.
* **Early Cut-Off:** Apabila `#durasiHijauBerjalan >= 6.0` dan lengan aktif sudah tidak memiliki kendaraan menunggu di belakang garis henti sementara minimal satu lengan lain memiliki antrean (`jumlahAntrean > 0`), fase langsung dialihkan ke `'KUNING'` (`2.5` detik).
* **Starvation Guard:** Saat memilih fase hijau berikutnya setelah `'ALL_RED'`, memeriksa apakah ada lengan berantrean dengan `#waktuTungguLengan >= 45.0` detik untuk didahulukan.
* **Emergency Preemption (FIFO) & `HOLD`:**
  * Jika lengan yang memiliki ambulans di zona sensor (`120 px`) sedang berstatus `'MERAH'`, pengendali memotong fase hijau lengan lain (setelah hijau berjalan minimal `3.0` detik) melalui `'KUNING'` (`2.5` detik) dan `'ALL_RED'` (`1.0` detik) langsung menuju lengan ambulans.
  * Jika timer hijau habis sementara ambulans pada lengan aktif masih berada di dalam zona sensor atau di dalam fase `'PERSIMPANGAN'`, status berubah menjadi `'HOLD'` hingga ambulans melintasi garis keluar simpang, lalu segera masuk `'KUNING'`.

---

### 4.4 Lapisan `L3`: Manajemen Lajur & Mesin Simulasi 2D

#### `js/core/JalurSimulasi.js`
Merepresentasikan satu lengan persimpangan (`BARAT`, `TIMUR`, `UTARA`, atau `SELATAN`) beserta daftar kendaraan yang sedang berada di lengan dan lintasan keluarnya.
* **Atribut Privat (`#`):** `#idLengan`, `#jumlahLajurMasuk`, `#daftarKendaraan`.
* **Aturan Penempatan Lajur & Sub-Slot (`tentukanPenempatan(jenis, arahBelok)`):**
  1. Pada lengan 2-lajur (`BARAT`, `TIMUR`, `UTARA`):
     * `arahBelok === 'KIRI'` -> wajib `indexLajur = 0` (lajur kiri/pinggir).
     * `arahBelok === 'KANAN'` -> wajib `indexLajur = 1` (lajur kanan/median).
     * `arahBelok === 'LURUS'` -> memilih otomatis `indexLajur` (`0` atau `1`) yang memiliki **total beban SMP antrean lebih kecil** saat kendaraan lahir.
  2. Pada lengan 1-lajur (`SELATAN`): semua arah (`LURUS`, `KIRI`, `KANAN`) menggunakan `indexLajur = 0`.
  3. **Sub-Slot Menyamping untuk `Motor`:** Memeriksa kendaraan paling belakang pada `indexLajur` terpilih. Jika kendaraan paling belakang adalah `Motor` yang hanya menempati satu sub-slot (`'KIRI'` atau `'KANAN'`), motor baru ditempatkan pada sub-slot pasangannya yang kosong sehingga **maksimal 2 motor berhenti sejajar berdampingan**. Untuk `Mobil`, `Truk`, dan `Ambulans`, selalu diberikan `subSlot = 'PENUH'`.
* **Metode Telemetri Lengan:** `hitungJumlahAntrean()`, `hitungTotalSmp()`, `adaAmbulansDiSensor()`, `adaAmbulansDiSimpang()`.

#### `js/core/SimulasiEngine.js`
Orkestrator utama fisika simulasi, pengundian kendaraan berbobot relatif, dan kalkulasi metrik.
* **Pengundian Bobot Relatif Independen (`pilihBerdasarkanBobot(petaBobot)`):**
  * Menerima objek bobot bebas `0 - 100` (contoh: `{ motor: 70, mobil: 30, truk: 0 }` atau `{ lurus: 45, kiri: 20, kanan: 35 }`).
  * Menghitung total $\sum w_i$; jika total bernilai `0`, mengembalikan kunci pertama sebagai pengaman. Jika total `> 0`, menarik angka acak `r` pada rentang `[0, total)` untuk menentukan kategori terpilih tanpa memengaruhi nilai slider lain.
* **Deteksi Jarak Aman 2D (`hitungBatasKecepatan(kendaraan)`):**
  * **Fase `PENDEKATAN`:** Memeriksa kendaraan di depan pada `lenganAsal` dan `indexLajur` yang sama dengan sub-slot yang bertabrakan (`'PENUH'` bertabrakan dengan semua; `'KIRI'` hanya dengan `'KIRI'` atau `'PENUH'`; `'KANAN'` hanya dengan `'KANAN'` atau `'PENUH'`).
  * **Fase `PERSIMPANGAN` & `KELUAR`:** Memeriksa jarak Euclidean 2D $\sqrt{(x_1 - x_2)^2 + (y_1 - y_2)^2}$ terhadap kendaraan lain yang berada pada lintasan kurva atau lajur keluar yang sama (serta sudut arah hadap searah `< 45°`), sehingga motor yang menyusul truk lambat saat berbelok tetap menjaga jarak aman tanpa saling menembus.
* **Dispatser Ambulans Manual (`picuAmbulansManual(idLengan)`):**
  * Hanya dipanggil lewat aksi klik pengguna pada bilah bawah. Memastikan titik *spawn* pada `idLengan` tidak tertutup kendaraan lain sebelum menambahkan instans `Ambulans` dan mengembalikan status keberhasilan serta sisa kapasitas ke `PengelolaUI`.
* **Agregasi Metrik Telemetri (`getTelemetri()`):**
  * Mengembalikan `durasiSesi`, `rataRataTunggu` (AWT seluruh kendaraan yang sedang mengantre maupun yang telah melintas), `throughput` (total kendaraan melewati simpang), `rataRataResponsDarurat`, dan rincian antrean/SMP/hijau terakhir untuk keempat lengan.

---

### 4.5 Lapisan `L4`: Renderer Hybrid SUMO & Layanan API

#### `js/view/RendererKanvas.js`
Merender simulasi ke elemen `<canvas>` dengan sistem koordinat logis `1600 x 900` yang diskalakan menggunakan `devicePixelRatio` dan rasio aspek layar penuh.
* **Preload & Graceful Fallback Citra Satelit:** Memuat `assets/img/simpang-udayana-hd.png` secara asinkron. Jika gambar gagal dimuat atau belum tersedia, kanvas tetap merender latar netral `#2b332c` sebagai cadangan tanpa menghentikan simulasi.
* **Urutan 6 Lapisan Gambar (`render(engine)`):**
  1. **Lapisan 1 (Citra Satelit):** `ctx.drawImage(this.#gambarSatelit, 0, 0, 1600, 900)`.
  2. **Lapisan 2 (Badan Jalan Vektor):** Poligon aspal hitam tajam (`#1c1f24`) dengan tepi pembatas jalan (`#9ca3af`), membiarkan taman median satelit tetap terbuka di tengah Jl. Udayana dan Plaza Undiksha.
  3. **Lapisan 3 (Marka Jalan & Zebra Cross):** Garis putih putus-putus pembagi 2 lajur, garis kuning tengah di lengan Selatan, marka *zebra cross* putih melintang di keempat mulut simpang (tanpa lampu penyeberang), serta garis putus-putus penanda batas zona sensor `120 px`.
  4. **Lapisan 4 (Garis Henti Dinamis & Countdown):** Bilah tebal tepat sebelum *zebra cross* berwarna hijau (`#22c55e`), kuning (`#eab308`), atau merah (`#ef4444`) mengikuti status `PengendaliLampu`, disertai lencana angka sisa detik hijau (atau teks `HOLD` saat ambulans menahan fase).
  5. **Lapisan 5 (Kendaraan 2D):** Menggambar seluruh kendaraan aktif yang telah dirotasi sesuai sudut kurva, dilengkapi efek kilatan sirine dan balon status (`Prioritas darurat` / `Jalur dibuka`) pada `Ambulans`.
  6. **Lapisan 6 (Overlay Debug Opsional):** Grid koordinat `100 px` dan kurva *Bezier* tipis hanya jika flag debug diaktifkan saat kalibrasi.

#### `js/services/ApiService.js`
Membungkus komunikasi HTTP `fetch` dengan `api/sesi.php`:
* `ambilDaftarSesi()`: `GET api/sesi.php` -> memuat riwayat pengujian tersimpan dari MySQL.
* `simpanSesi(payload)`: `POST api/sesi.php` -> mengirim metrik sesi dan array log darurat; menangani respons error validasi HTTP `422` (`throughput < 5`).
* `hapusSesi(idSesi)`: `DELETE api/sesi.php?id={idSesi}` -> menghapus satu baris riwayat sesi.

---

### 4.6 Lapisan `L5` & `L6`: Pengelola UI & Bootstrap Aplikasi

#### `js/ui/PengelolaUI.js`
Mengelola seluruh interaksi DOM tanpa menyisipkan teks komentar atau badge tutorial dekoratif:
* **Panel Kontrol Utama (`top: 16px`, `right: 16px`, `width: 314px`):** Sakelar `Statis` vs `Responsif`, dropdown 8 skenario Undiksha + `Kustom`, 4 slider intensitas terpisah (`0.05` - `0.80` kend/dtk), pemilih kecepatan (`1x`, `2x`, `4x`), tombol `Mulai/Jeda`, `Reset`, `Simpan sesi`, serta tombol pembuka/penutup `Mode lanjutan`.
* **Kartu Mengambang `Mode lanjutan` (`top: 16px`, `right: 342px`, `width: 286px`):** Menampilkan tab 4 lengan (`Barat`, `Timur`, `Utara`, `Selatan`) dan 6 slider bobot independen (`0 - 100`) untuk jenis kendaraan (`Motor`, `Mobil`, `Truk / Bus`) dan arah belok (`Lurus`, `Belok kiri`, `Belok kanan`) dengan kalkulasi persentase efektif langsung di samping tiap nilai slider. Menggeser slider apa pun secara manual otomatis memindahkan dropdown skenario ke `Kustom`.
* **Bilah Dispatser Ambulans (`bottom: 16px`, tengah bawah):** Tombol pilihan lengan asal eksplisit (`Barat`, `Timur`, `Utara`, `Selatan`) dan tombol panggil manual.
* **Kartu Ringkasan Telemetri (`bottom: 16px`, `right: 16px`) & Drawer Komparasi/Riwayat (`bottom: 16px`, `left: 16px`):** Memperbarui angka metrik langsung setiap frame dan merender perbandingan mode Statis vs Responsif dari database MySQL.

#### `js/main.js`
Menginisialisasi instans `GeometriSimpang`, `SimulasiEngine`, `RendererKanvas`, `ApiService`, dan `PengelolaUI`, menunggu proses muat awal citra satelit (`await renderer.muatAset()`), lalu menjalankan loop animasi `requestAnimationFrame`.

---

## 5. Kontrak Backend PHP PDO & Skema MySQL

### 5.1 Tabel Database (`sql/schema.sql` - Tetap Utuh)
* **`sesi_simulasi`:** Menyimpan `id`, `mode_pengendali` (`'STATIS'` / `'RESPONSIF'`), `preset_kepadatan` (`VARCHAR(40)`), `laju_kedatangan_rata`, `durasi_detik`, `total_kendaraan_lewat`, `rata_rata_tunggu_detik`, `waktu_respons_darurat_detik`, dan `dibuat_pada`.
* **`log_darurat`:** Menyimpan detail kejadian *preemption* ambulans (`sesi_id` FK `ON DELETE CASCADE`, `jalur_asal`, `waktu_deteksi_detik`, `waktu_lintas_detik`, `durasi_respons_detik`).

### 5.2 Pembaruan Validasi `api/sesi.php`
Daftar nilai `preset_kepadatan` yang valid pada metode `POST` diperbarui menjadi:
```php
$daftarPresetValid = [
    'normal',
    'wisuda_datang',
    'wisuda_bubar',
    'pkkmb_datang',
    'pkkmb_bubar',
    'gdemanik_datang',
    'gdemanik_bubar',
    'proyek_malam',
    'kustom'
];
```
Aturan validasi `total_kendaraan_lewat < 5` tetap mengembalikan HTTP `422 Unprocessable Entity` agar data sesi yang terlalu singkat tidak mencemari grafik komparasi.