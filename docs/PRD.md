# Product Requirements Document (PRD) - TrafficSense v2.0

**Nama Proyek:** TrafficSense v2.0 (Simpang Jl. Udayana - Plaza Undiksha)  
**Tipe Aplikasi:** Single-Page Application (SPA) Simulasi Lalu Lintas Mikroskopis 2D  
**Arsitektur:** Pemrograman Berorientasi Objek (ES6+ Modules), HTML5 Canvas 2D, Vanilla CSS3, PHP 8+ (PDO), MySQL (Laragon)  
**Studi Kasus:** Simpang Empat Tidak Simetris (*Staggered Intersection*) Jl. Udayana - Plaza Undiksha - Gerbang Rektorat / Gedung Gde Manik, Singaraja, Bali  

---

## 1. Tujuan & Ruang Lingkup Revisi v2.0

**TrafficSense v2.0** merupakan kembaran digital (*Digital Twin*) berbasis web yang menyimulasikan kendali lampu lalu lintas adaptif pada kondisi geometris nyata **Simpang Jl. Udayana - Plaza Undiksha**. Revisi v2.0 memperluas fondasi PBO versi pertama dengan mengganti simpang simetris generik menjadi simpang asimetris berlatar citra satelit HD bergaya **SUMO (*Simulation of Urban MObility*)**, mendukung pergerakan kendaraan lurus serta berbelok kiri dan kanan, antrean motor sejajar, kontrol bobot independen per lengan, serta 8 skenario operasional dan event kampus Undiksha.

### Sasaran Utama
1. Memodelkan geometri simpang tidak simetris Jl. Udayana (dengan median jalan dan perbedaan jumlah lajur antar-lengan) secara presisi pada kanvas `1600 x 900` piksel (`16:9`).
2. Menyimulasikan pergerakan kendaraan 2D (lurus, belok kiri, belok kanan) menggunakan kurva lintasan tetap (*Quadratic/Cubic Bezier*) dengan rotasi bodi dinamis dan pengecekan jarak aman.
3. Menyediakan 8 preset skenario aktivitas Kampus Undiksha serta panel `Mode lanjutan` dengan kontrol bobot independen (`0 - 100`) per lengan.
4. Membandingkan kinerja waktu tunggu rata-rata (*Average Waiting Time* / AWT), *throughput*, dan waktu respons darurat antara mode pengendali **Statis** dan **Responsif** ke database MySQL.

---

## 2. Batasan Teknis & Larangan Keras (*Strict Constraints*)

* **Tanpa Framework Eksternal:** Dilarang menggunakan React, Vue, Angular, Tailwind CSS, Bootstrap, jQuery, Chart.js, Three.js, atau library animasi pihak ketiga. Seluruh UI menggunakan HTML5, Vanilla CSS3, dan JavaScript ES6+ murni.
* **Tanpa Algoritma Pathfinding Graf:** Dilarang menggunakan A*, Dijkstra, atau navmesh dinamis. Seluruh rute pergerakan menggunakan tabel kurva *Bezier* statis per pasangan `(lenganAsal, arahBelok)`.
* **Tanpa Simulasi Pejalan Kaki & Lampu Penyeberangan:** Tidak ada agen pejalan kaki maupun fase lampu penyeberangan. Marka *zebra cross* digambar sebagai elemen visual jalan di depan garis henti kendaraan tanpa indikator sinyal pejalan kaki.
* **Tanpa Integrasi Kamera AI / CCTV Fisik:** Kepadatan event dimodelkan melalui parameter laju kedatangan, bobot jenis kendaraan, dan bobot arah belok berbasis Satuan Mobil Penumpang (**SMP**).
* **Tanpa Kemunculan Ambulans Otomatis / Acak:** Ambulans hanya dapat dimunculkan secara manual oleh pengguna melalui bilah dispatser di bagian bawah layar.
* **UI Bersih Tanpa Teks Komentar / Tutorial:** Dilarang menyisipkan badge penjelasan fungsi fitur, teks petunjuk penggunaan, atau catatan dekoratif di dalam antarmuka pengguna.

---

## 3. Spesifikasi Kanvas & Geometri Simpang (`2 - 2 - 2 - 1`)

### 3.1 Resolusi & Sistem Visual Hybrid SUMO
* **Resolusi Logis Kanvas:** `1600 x 900` piksel (rasio aspek `16:9`), diskalakan responsif memenuhi layar penuh (*viewport*) tanpa distorsi rasio.
* **Lapisan Latar (*Background Layer*):** Citra satelit HD bersih kawasan Simpang Jl. Udayana Undiksha (`assets/img/simpang-udayana-hd.png`).
* **Lapisan Vektor Jalan (*Road Overlay*):** Badan jalan aspal hitam tajam, pembatas tepi jalan, **Taman Median Jl. Udayana**, marka garis putus-putus pembagi lajur, garis tengah kuning pada lengan Selatan, *zebra cross* putih melintang, serta **garis henti dinamis** berwarna Merah, Kuning, atau Hijau tepat sebelum *zebra cross* lengkap dengan label *countdown* detik hijau (atau teks `HOLD` saat ditahan ambulans).

### 3.2 Tata Lajur 4 Lengan (Aturan Lajur Kiri Indonesia)

| ID Lengan | Lokasi Nyata | Posisi & Geometri | Konfigurasi Lajur | Aturan Arah Pergerakan |
| :--- | :--- | :--- | :--- | :--- |
| `BARAT` | Jl. Udayana (arah Kota / Seririt) | Lengan horizontal kiri, terpisah median tengah | **2 Masuk** (sisi atas), **2 Keluar** (sisi bawah) | Lajur Kiri (pinggir): `LURUS`, `KIRI`<br>Lajur Kanan (median): `LURUS`, `KANAN` |
| `TIMUR` | Jl. Udayana (arah Banyuning / Penarukan) | Lengan horizontal kanan, terpisah median tengah | **2 Masuk** (sisi bawah), **2 Keluar** (sisi atas) | Lajur Kiri (pinggir): `LURUS`, `KIRI`<br>Lajur Kanan (median): `LURUS`, `KANAN` |
| `UTARA` | Akses Plaza Undiksha | Lengan vertikal atas, bergeser (*staggered*) ke timur, terpisah median | **2 Masuk** (sisi kanan), **2 Keluar** (sisi kiri) | Lajur Kiri (pinggir): `LURUS`, `KIRI`<br>Lajur Kanan (median): `LURUS`, `KANAN` |
| `SELATAN` | Gerbang Rektorat / Gedung Gde Manik | Lengan serong bawah, bergeser (*staggered*) ke barat | **1 Masuk** (sisi kiri), **1 Keluar** (sisi kanan) | 1 Lajur Masuk melayani **semua arah** (`LURUS`, `KIRI`, `KANAN`) |

---

## 4. Entitas Kendaraan, Bobot SMP & Antrean Sejajar

Seluruh kendaraan mewarisi kelas dasar `Kendaraan` dengan atribut privat (`#`), koordinat 2D `(x, y)`, progres lintasan kurva `t` (`0.0` hingga `1.0`), sudut rotasi bodi `heading` (dihitung dari vektor tangen kurva `Math.atan2(dy, dx)`), dan target arah belok (`LURUS`, `KIRI`, `KANAN`).

### 4.1 Spesifikasi Kelas Entitas

| Kelas | Bobot SMP | Lebar Sub-Slot | Kapasitas Sejajar | Karakteristik Pergerakan |
| :--- | :---: | :---: | :---: | :--- |
| `Motor` | `0.5` | **1 Sub-Slot** (`KIRI` / `KANAN`) | **Maks. 2 motor berdampingan** dalam 1 lajur | Dapat mengisi celah sub-slot menyamping di samping motor lain saat antre berhenti di lampu merah atau di belakang kendaraan lain. |
| `Mobil` | `1.0` | **2 Sub-Slot** (penuh 1 lajur) | 1 baris tunggal per lajur | Kecepatan standar; mendominasi arus saat Wisuda dan tamu event. |
| `Truk` | `2.5` | **2 Sub-Slot** (penuh 1 lajur) | 1 baris tunggal per lajur | Bodi panjang, akselerasi dan kecepatan belok lebih lambat. |
| `Ambulans` | `1.5` | **2 Sub-Slot** (penuh 1 lajur) | 1 baris tunggal per lajur | Sirine visual aktif; memicu *preemption* saat memasuki zona sensor `120 px` sebelum garis henti. |

### 4.2 Aturan Kinematika, Belok & Keselamatan Lintasan
* **Pergerakan Kurva:** Dari titik *spawn* hingga garis henti, kendaraan bergerak lurus sepanjang sub-lajur lengan asal. Setelah melewati garis henti saat lampu hijau, kendaraan mengikuti kurva *Bezier* menuju lajur keluar tujuan sambil merotasi bodi secara halus, lalu melaju lurus keluar batas kanvas.
* **Pencegahan Tabrakan:** Kendaraan menjaga jarak aman (*gap*) terhadap kendaraan di depannya pada sub-lajur yang sama maupun lintasan kurva yang sama. Kotak persimpangan dikosongkan selama jeda *all-red* (`1,0` detik) sebelum fase lengan berikutnya menyala hijau.
* **Dispatser Ambulans (Manual Only):** Ambulans tidak pernah lahir otomatis. Pengguna memilih salah satu lengan asal (`BARAT`, `TIMUR`, `UTARA`, atau `SELATAN`) pada bilah dispatser bawah lalu menekan tombol panggil untuk memunculkan 1 ambulans pada lengan tersebut.

---

## 5. Sistem Pengendali Lampu Lalu Lintas (4 Fase Tunggal)

Siklus lampu menggunakan **4 fase bergantian satu lengan hijau per satu waktu** dengan urutan tetap: `BARAT` -> `TIMUR` -> `UTARA` -> `SELATAN` -> ulangi `BARAT`. Pendekatan satu lengan aktif per fase mencegah konflik persilangan kendaraan yang berbelok kanan di tengah simpang tidak simetris. Seluruh kendaraan pada lengan berstatus Merah (termasuk arah `KIRI`) wajib berhenti di belakang garis henti.

### 5.1 Mode Statis (`PengendaliStatis`)
* **Durasi Hijau:** Tetap `15,0` detik per lengan.
* **Durasi Kuning:** Tetap `2,5` detik.
* **Durasi All-Red:** Tetap `1,0` detik (jeda pengosongan simpang).
* Tidak terpengaruh panjang antrean maupun keberadaan ambulans.

### 5.2 Mode Responsif (`PengendaliResponsif`)
* **Durasi Hijau Adaptif (`6,0` - `24,0` detik):** Dihitung saat fase hijau dimulai berdasarkan akumulasi bobot **SMP** kendaraan yang mengantre di lengan tersebut.
* **Early Cut-Off:** Jika waktu hijau sudah berjalan minimal `6,0` detik dan seluruh antrean pada lengan aktif telah habis melintas sementara minimal satu lengan lain memiliki antrean, fase hijau langsung dipotong ke Kuning (`2,5` detik).
* **Starvation Guard (`45,0` detik):** Jika suatu lengan memiliki antrean dan telah menunggu mencapai `45,0` detik, lengan tersebut diprioritaskan mendapat giliran hijau berikutnya.
* **Emergency Preemption (Antrean FIFO):**
  * Saat ambulans terdeteksi di zona sensor (`120 px` sebelum garis henti) pada lengan yang sedang Merah, pengendali memotong fase hijau aktif (menghormati durasi minimum hijau `3,0` detik jika baru menyala, lalu masuk Kuning `2,5` detik dan All-Red `1,0` detik) dan langsung menyalakan Hijau untuk lengan ambulans.
  * Apabila timer hijau habis saat ambulans masih berada di dalam zona sensor atau di tengah simpang, status fase berubah menjadi **`HOLD`** hingga ambulans melewati batas keluar simpang, lalu segera beralih ke Kuning.

---

## 6. Matriks 8 Skenario Event Undiksha & Sistem Bobot Relatif

### 6.1 Mekanisme Bobot Relatif Independen (`0 - 100`)
Pengaturan komposisi kendaraan (`Motor`, `Mobil`, `Truk`) dan arah belok (`Lurus`, `Kiri`, `Kanan`) per lengan menggunakan **3 slider independen** bernilai `0` hingga `100`. Menggeser satu slider **tidak mengubah nilai slider lainnya**. Probabilitas kemunculan setiap opsi dihitung secara dinamis:

$$P_i = \frac{w_i}{\sum_{j=1}^{3} w_j}$$

Jika pengguna mengatur salah satu bobot ke `0` (misalnya `Truk = 0`), peluang kemunculannya menjadi `0%`. Apabila ketiga slider digeser ke `0` secara bersamaan, sistem menahan nilai `1` pada slider terakhir yang diubah atau menetapkan probabilitas default `100%` pada opsi pertama agar pembagian nol tidak terjadi.

### 6.2 Tabel Parameter 8 Skenario Bawaan (+ `Kustom`)

Setiap skenario mengonfigurasi **intensitas kedatangan** (`kend/dtk`), **bobot kendaraan** (`Motor : Mobil : Truk`), dan **bobot arah belok** (`Lurus : Kiri : Kanan`) untuk keempat lengan sekaligus:

| Key Skenario | Nama Tampil di UI | Lengan | Intensitas (`kend/dtk`) | Bobot Kendaraan (`Motor : Mobil : Truk`) | Bobot Belok (`Lurus : Kiri : Kanan`) |
| :--- | :--- | :--- | :---: | :---: | :---: |
| `normal` | **Hari Kuliah Normal** *(Baseline)* | `BARAT`<br>`TIMUR`<br>`UTARA`<br>`SELATAN` | `0.35`<br>`0.35`<br>`0.15`<br>`0.10` | `70 : 25 : 5`<br>`70 : 25 : 5`<br>`85 : 15 : 0`<br>`80 : 20 : 0` | `75 : 15 : 10`<br>`75 : 15 : 10`<br>`30 : 35 : 35`<br>`20 : 40 : 40` |
| `wisuda_datang` | **Kedatangan Wisuda** *(Pagi)* | `BARAT`<br>`TIMUR`<br>`UTARA`<br>`SELATAN` | `0.65`<br>`0.65`<br>`0.20`<br>`0.10` | `35 : 60 : 5`<br>`35 : 60 : 5`<br>`50 : 50 : 0`<br>`40 : 60 : 0` | `40 : 20 : 40`<br>`40 : 40 : 20`<br>`40 : 30 : 30`<br>`20 : 40 : 40` |
| `wisuda_bubar` | **Bubaran Wisuda** *(Siang)* | `BARAT`<br>`TIMUR`<br>`UTARA`<br>`SELATAN` | `0.40`<br>`0.40`<br>`0.25`<br>`0.75` | `45 : 50 : 5`<br>`45 : 50 : 5`<br>`55 : 45 : 0`<br>`35 : 65 : 0` | `70 : 15 : 15`<br>`70 : 15 : 15`<br>`30 : 35 : 35`<br>`10 : 45 : 45` |
| `pkkmb_datang` | **Kedatangan PKKMB** *(Pagi)* | `BARAT`<br>`TIMUR`<br>`UTARA`<br>`SELATAN` | `0.60`<br>`0.60`<br>`0.30`<br>`0.15` | `85 : 12 : 3`<br>`85 : 12 : 3`<br>`90 : 10 : 0`<br>`85 : 15 : 0` | `45 : 20 : 35`<br>`45 : 35 : 20`<br>`40 : 30 : 30`<br>`20 : 40 : 40` |
| `pkkmb_bubar` | **Bubaran PKKMB** *(Sore)* | `BARAT`<br>`TIMUR`<br>`UTARA`<br>`SELATAN` | `0.35`<br>`0.35`<br>`0.55`<br>`0.65` | `80 : 17 : 3`<br>`80 : 17 : 3`<br>`90 : 10 : 0`<br>`88 : 12 : 0` | `75 : 15 : 10`<br>`75 : 15 : 10`<br>`25 : 40 : 35`<br>`15 : 45 : 40` |
| `gdemanik_datang` | **Kedatangan Event Gde Manik / GOR** | `BARAT`<br>`TIMUR`<br>`UTARA`<br>`SELATAN` | `0.55`<br>`0.55`<br>`0.20`<br>`0.15` | `55 : 40 : 5`<br>`55 : 40 : 5`<br>`70 : 30 : 0`<br>`60 : 35 : 5` | `45 : 20 : 35`<br>`45 : 35 : 20`<br>`35 : 35 : 30`<br>`20 : 40 : 40` |
| `gdemanik_bubar` | **Bubaran Event Gde Manik / GOR** | `BARAT`<br>`TIMUR`<br>`UTARA`<br>`SELATAN` | `0.40`<br>`0.40`<br>`0.25`<br>`0.60` | `55 : 40 : 5`<br>`55 : 40 : 5`<br>`70 : 30 : 0`<br>`50 : 45 : 5` | `70 : 15 : 15`<br>`70 : 15 : 15`<br>`30 : 35 : 35`<br>`15 : 45 : 40` |
| `proyek_malam` | **Pembangunan Proyek Kampus** *(Malam)* | `BARAT`<br>`TIMUR`<br>`UTARA`<br>`SELATAN` | `0.12`<br>`0.12`<br>`0.05`<br>`0.15` | `30 : 25 : 45`<br>`30 : 25 : 45`<br>`50 : 30 : 20`<br>`15 : 20 : 65` | `65 : 15 : 20`<br>`65 : 20 : 15`<br>`30 : 35 : 35`<br>`15 : 45 : 40` |

*Menggeser slider intensitas atau bobot di panel lanjutan secara manual otomatis mengubah pilihan dropdown skenario menjadi **`Kustom`**.*

---

## 7. Spesifikasi Antarmuka Pengguna (UI/UX Layout)

Seluruh antarmuka memakai tipografi **Poppins**, palet terang bersih dengan aturan kontras **60-30-10** (aksen biru kobalt `#2563EB` dan permukaan netral gelap/terang yang konsisten), dan mengambang di atas kanvas layar penuh tanpa tumpang-tindih.

1. **Panel Kontrol Utama (`top: 16px`, `right: 16px`, `width: 314px`):**
   * Judul `TrafficSense` dan subjudul `Kendali persimpangan adaptif`.
   * Sakelar segmen **Mode pengendali**: `Statis` | `Responsif`.
   * Dropdown **Skenario simulasi** dengan pengelompokan `<optgroup>` untuk 8 skenario Undiksha + `Kustom`.
   * **Intensitas arus per lengan**: 4 slider terpisah (`0.05` - `0.80` kend/dtk) untuk `Barat (Jl. Udayana)`, `Timur (Jl. Udayana)`, `Utara (Plaza Undiksha)`, dan `Selatan (Rektorat / Gde Manik)`.
   * Pemilih **Kecepatan simulasi**: `1x` | `2x` | `4x`.
   * Tombol aksi `Mulai` / `Jeda`, `Reset`, dan `Simpan sesi`.
   * Tombol sakelar **`Mode lanjutan`** di bagian bawah kartu utama untuk membuka atau menutup kartu konfigurasi bobot.
2. **Kartu Mengambang `Mode lanjutan` (`top: 16px`, `right: 342px`, `width: 286px`):**
   * Tertutup secara default; muncul tepat di sebelah kiri panel utama saat `Mode lanjutan` diaktifkan.
   * Header bertuliskan `Mode lanjutan` dengan tombol tutup `×`.
   * Tab pemilih 4 lengan: `Barat` | `Timur` | `Utara` | `Selatan`.
   * Kelompok **Bobot jenis kendaraan**: 3 slider independen (`0 - 100`) untuk `Motor`, `Mobil`, dan `Truk / Bus` beserta label nilai bobot dan persentase efektif *real-time* (contoh: `70 (70%)`).
   * Kelompok **Bobot arah belok**: 3 slider independen (`0 - 100`) untuk `Lurus`, `Belok kiri`, dan `Belok kanan` beserta label nilai bobot dan persentase efektif *real-time*.
3. **Bilah Dispatser Ambulans (`bottom: 16px`, tengah bawah):**
   * Pemilih lengan asal eksplisit (`Barat`, `Timur`, `Utara`, `Selatan`) dan tombol pemicu manual ambulans.
4. **Kartu Ringkasan Telemetri (`bottom: 16px`, `right: 16px`, dapat diciutkan):**
   * Menampilkan Durasi sesi, Rata-rata tunggu (AWT), Kendaraan lewat (*throughput*), Waktu respons darurat, serta tabel rincian 4 lengan (Antrean unit, Total SMP, dan Durasi hijau terakhir).
5. **Drawer Komparasi & Riwayat (`bottom: 16px`, `left: 16px`, dapat diciutkan):**
   * Menampilkan grafik/tabel perbandingan kinerja mode **Statis** vs **Responsif** dan daftar sesi tersimpan dari MySQL beserta tombol hapus.

---

## 8. Persistensi Database & Endpoint API

* **Skema Database (`sql/schema.sql`):** Tetap menggunakan tabel `sesi_simulasi` dan `log_darurat` pada database `trafficsense` (kolom `preset_kepadatan` menyimpan key dari 8 skenario baru atau `kustom`).
* **Validasi Backend (`api/sesi.php`):** Daftar nilai `preset_kepadatan` yang diterima pada request `POST` diperbarui mencakup: `normal`, `wisuda_datang`, `wisuda_bubar`, `pkkmb_datang`, `pkkmb_bubar`, `gdemanik_datang`, `gdemanik_bubar`, `proyek_malam`, dan `kustom`. Sesi dengan `throughput < 5` tetap ditolak dengan kode status HTTP `422`.

---

## 9. Kriteria Penerimaan (*Acceptance Criteria*)

1. Kanvas `1600 x 900` menampilkan citra satelit HD Simpang Jl. Udayana dengan jalan vektor, taman median, *zebra cross* tanpa lampu penyeberangan, dan garis henti merah/kuning/hijau yang selaras dengan tata lajur `2 - 2 - 2 - 1`.
2. Kendaraan berbelok mulus ke kiri dan kanan mengikuti kurva dengan orientasi bodi yang akurat, serta maksimal 2 motor berhenti sejajar dalam 1 lajur sementara mobil dan truk antre 1 baris.
3. Memilih salah satu dari 8 skenario Undiksha otomatis memperbarui keempat slider intensitas dan seluruh bobot di `Mode lanjutan`, dan menggeser satu slider bobot tidak mengubah posisi slider lainnya.
4. Ambulans hanya muncul saat tombol panggil manual ditekan pada lengan yang dipilih, dan mode **Responsif** berhasil melakukan *preemption* maupun `Hold` dengan aman di simpang asimetris.
5. Pengujian skenario event pada mode **Statis** maupun **Responsif** berhasil disimpan dan ditampilkan kembali pada panel komparasi dan riwayat MySQL.