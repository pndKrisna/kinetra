# Kinetra

Kinetra adalah aplikasi web simulasi persimpangan lalu lintas adaptif 2D. Studi kasusnya adalah simpang Jl. Udayana, Plaza Undiksha, dan Gerbang Rektorat/Gedung Gde Manik di Singaraja, Bali.

## Fitur

- Visualisasi simpang dan pergerakan kendaraan pada HTML5 Canvas.
- Mode lampu **Statis** dan **Responsif**, dengan strategi **Siklus** dan **Bobot** pada mode responsif.
- Delapan skenario bawaan kegiatan kampus dan pengaturan arus kustom per lengan.
- Simulasi motor, mobil, truk, dan pemanggilan ambulans secara manual.
- Telemetri antrean, waktu tunggu, dan throughput, serta penyimpanan dan evaluasi riwayat sesi.

## Prasyarat

- PHP 8+ dengan ekstensi PDO MySQL.
- MySQL 8+.
- Browser modern yang mendukung JavaScript modules dan Canvas.

## Menjalankan secara lokal

1. Buka terminal di direktori proyek.
2. Jalankan MySQL dan impor `sql/schema.sql` melalui klien MySQL atau antarmuka pengelolaan database. Skrip membuat database `kinetra` beserta tabelnya.
3. Atur koneksi database jika diperlukan. API membaca variabel lingkungan `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, dan `DB_PASS`. Nilai bawaan masing-masing adalah `127.0.0.1`, `3306`, `kinetra`, `root`, dan kata sandi kosong.
4. Jalankan server PHP dari direktori proyek.

   ```powershell
   php -S localhost:8000
   ```

5. Buka [http://localhost:8000](http://localhost:8000). Jika menggunakan Laragon, proyek juga dapat dijalankan melalui server web lokal Laragon.

## Penggunaan

1. Pilih mode pengendali dan skenario simulasi pada panel kendali.
2. Atur parameter melalui mode lanjutan bila diperlukan, lalu pilih kecepatan simulasi.
3. Tekan **Mulai** untuk menjalankan simulasi. Gunakan **Jeda** atau **Reset** untuk mengendalikan sesi.
4. Gunakan dispatser untuk memunculkan ambulans pada lengan yang dipilih.
5. Tekan **Simpan sesi** untuk menyimpan hasil ke database. Lihat bagian **Evaluasi Performa & Riwayat Sesi** untuk meninjau hasil.

## Struktur proyek

```text
├── index.html              # Halaman utama
├── api/sesi.php            # API riwayat sesi
├── assets/                 # Gambar dan identitas visual
├── css/                    # Gaya antarmuka dan splash
├── js/
│   ├── config/             # Konstanta dan geometri simpang
│   ├── controllers/        # Pengendali lampu
│   ├── core/               # Mesin simulasi dan antrean
│   ├── entities/           # Jenis kendaraan
│   ├── services/           # Klien API
│   ├── ui/                 # Pengelolaan antarmuka
│   └── view/               # Renderer kanvas
├── sql/schema.sql          # Skema database
└── docs/                   # PRD dan dokumentasi arsitektur
```

## Teknologi

HTML5 Canvas, CSS, JavaScript ES6+ modules tanpa bundler, PHP PDO, dan MySQL.

