# ARCHITECTURE_PBO: TrafficSense — Spesifikasi Arsitektur Berorientasi Objek (ES6+ Modules)

## 1. Struktur Direktori & Aturan Native ES6 Module

### 1.1 Pohon Berkas Proyek (`trafficsense/`)

```text
trafficsense/
├── index.html                        # Entry point SPA & kontrak DOM (PRD §5)
├── CLAUDE.md                         # Panduan & batasan pengembangan Claude Code
├── docs/
│   ├── ARCHITECTURE_PBO.md           # Spesifikasi arsitektur PBO, 4 pilar & kontrak kelas
│   └── PRD.md                        # Spesifikasi fungsional, rumus, DOM, DB & API
├── css/
│   └── style.css                     # Desain utama (Layered Neutral, Charcoal, Cobalt Blue)
├── sql/
│   └── schema.sql                    # DDL MySQL trafficsense (PRD §6.1)
├── api/
│   └── sesi.php                      # Endpoint REST JSON GET/POST/DELETE (PRD §6.2)
└── js/
    ├── main.js                       # Composition root L6 (inisialisasi & dependency wiring)
    ├── config/
    │   └── Konstanta.js              # L0: Konstanta immutable geometri, fisika, SMP & timer
    ├── entities/                     # L1: Hierarki kelas entitas kendaraan
    │   ├── Kendaraan.js              # Base class entitas kendaraan & fisika gerak 1D
    │   ├── Motor.js                  # Subclass konkret Kendaraan (MOTOR, SMP 0.5)
    │   ├── Mobil.js                  # Subclass konkret Kendaraan (MOBIL, SMP 1.0)
    │   ├── Truk.js                   # Subclass konkret Kendaraan (TRUK, SMP 2.5)
    │   └── Ambulans.js               # Subclass konkret Kendaraan (AMBULANS + state darurat)
    ├── controllers/                  # L2: Hierarki strategi pengendali lampu lalu lintas
    │   ├── PengendaliLampu.js        # Abstract base class strategi pengendali lampu
    │   ├── PengendaliStatis.js       # Subclass konkret siklus tetap (15.0 dtk hijau)
    │   └── PengendaliResponsif.js    # Subclass konkret durasi SMP adaptif & preemption FIFO
    ├── core/                         # L3: Mesin simulasi & manajemen antrean 2 sub-lajur
    │   ├── JalurSimulasi.js          # State satu lengan (antrean KIRI/KANAN, sensor, lampu)
    │   └── SimulasiEngine.js         # Koordinator loop rAF, spawner, strategi & metrik
    ├── view/                         # L4: Lapisan visualisasi kanvas
    │   └── RendererKanvas.js         # Renderer HTML5 Canvas 2D fullscreen responsif
    ├── services/                     # L4: Komunikasi jaringan backend
    │   └── ApiService.js             # Klien HTTP asinkron (fetch) ke api/sesi.php
    └── ui/                           # L5: Pengendali interaksi DOM
        ├── DispatserDarurat.js       # Carousel melayang pemicu ambulans & cooldown
        └── PengelolaUI.js            # Pengelola sidebar, pill animasi, KPI live & riwayat
```

### 1.2 Batasan Native Browser ES6 Module

1. **Ekstensi `.js` Eksplisit:** Setiap pernyataan `import` lokal wajib menyertakan ekstensi `.js` (contoh: `import { Kendaraan } from './Kendaraan.js';`).
2. **Satu Kelas per File:** Setiap file dalam `entities/`, `controllers/`, `core/`, `view/`, `services/`, dan `ui/` mengekspor satu kelas utama yang namanya sama dengan nama file PascalCase-nya (menggunakan named export `export class NamaKelas`, serta boleh menyertakan `export default NamaKelas` untuk kompatibilitas modul yang sudah ada).
3. **Pemisahan Tanggung Jawab (Separation of Concerns):**
   * Modul pada `config/`, `entities/`, `controllers/`, dan `core/` dilarang mengakses `document`, `window.alert`, atau DOM API apa pun.
   * `view/RendererKanvas.js` hanya berinteraksi dengan `CanvasRenderingContext2D` dan membaca state tanpa memutasi model simulasi.
   * `ui/PengelolaUI.js` dan `ui/DispatserDarurat.js` adalah satu-satunya modul yang boleh membaca dan memutasi elemen DOM HTML.

### 1.3 Matriks Ketergantungan Directed Acyclic Graph (DAG)

Impor sirkular dilarang keras. Setiap lapisan hanya boleh mengimpor modul dari lapisan di bawahnya:

| Lapisan | Modul | Sumber Impor yang Diizinkan |
| :--- | :--- | :--- |
| **L0 (Config)** | `config/Konstanta.js` | (Tidak ada — nol impor internal) |
| **L1 (Entities)** | `entities/Kendaraan.js`, `Motor.js`, `Mobil.js`, `Truk.js`, `Ambulans.js` | L0 (`Kendaraan.js` hanya dari L0; subclass dari `Kendaraan.js` & L0) |
| **L2 (Controllers)** | `controllers/PengendaliLampu.js`, `PengendaliStatis.js`, `PengendaliResponsif.js` | L0, L1 |
| **L3 (Core Engine)** | `core/JalurSimulasi.js`, `core/SimulasiEngine.js` | L0, L1, L2 (`JalurSimulasi` hanya mengimpor `Kendaraan.js` & L0) |
| **L4 (View & API)** | `view/RendererKanvas.js`, `services/ApiService.js` | L0, L1, L3 |
| **L5 (UI Binding)** | `ui/DispatserDarurat.js`, `ui/PengelolaUI.js` | L0 |
| **L6 (Bootstrap)** | `main.js` | L0 – L5 |

## 2. Penerapan Empat Pilar PBO

### 2.1 Enkapsulasi (Private Fields `#` & Mutasi Terkontrol)

State baru pada mesin simulasi, pengendali lampu, dan pelacakan darurat wajib menggunakan private fields ES6 (`#`) agar tidak dimodifikasi sembarangan dari luar kelas:

| Kelas | Properti Privat (`#`) | Akses & Permukaan Mutasi Terkontrol |
| :--- | :--- | :--- |
| `Kendaraan` | `#id`, `#jalur`, `#subLajur`, `#kecepatan`, `#kecepatanMaks`, `#akselerasi`, `#deselerasi`, `#bobotSmp`, `#waktuTunggu`, `#sudahLewatGaris` | Koordinat visual `x`, `y`, `arah`, `lebar`, `panjang`, `warna`, `jenis` tetap diekspos sebagai properti/getter agar kompatibel dengan `RendererKanvas.js`. Kinematika & status melintas dimutasi hanya di dalam `perbarui(...)`. |
| `Ambulans` | `#waktuDeteksiDetik`, `#statusLampuAwal`, `#sudahTercatatLog` | Waktu masuk zona sensor dikunci sekali lewat `onMasukSensor(...)`; log respons darurat dihasilkan sekali lewat `onLewatGarisHenti(...)`. |
| `JalurSimulasi` | `#namaJalur`, `#konfig`, `#antreanKiri`, `#antreanKanan`, `#statusLampu`, `#sisaWaktuLampu`, `#isHold`, `#durasiHijauTerakhir` | Antrean `KIRI` dan `KANAN` tidak pernah diekspos mentah (`getDaftarKendaraan()` mengembalikan salinan array gabungan). Mutasi hanya lewat `tambahKendaraan()`, `perbarui()`, `setStatusLampu()`, dan `reset()`. |
| `PengendaliStatis` & `PengendaliResponsif` | `#faseAktif`, `#indeksJalurAktif`, `#sisaWaktuFase`, `#waktuTungguJalur`, `#antreanDarurat` (pada `PengendaliResponsif`) | Transisi fase (`HIJAU`, `KUNING`, `ALL_RED`, `HOLD`) diisolasi di dalam `perbarui(...)` dan `reset(...)`. |
| `SimulasiEngine` | `#daftarJalur`, `#pengendaliAktif`, `#isBerjalan`, `#timeScale`, `#waktuSimulasi`, `#totalThroughput`, `#akumulasiWaktuTunggu`, `#totalKendaraanTercipta`, `#logDaruratSesi` | Pergantian mode pengendali hanya lewat `setPengendali(mode)` yang memicu `reset()` secara atomik. |

### 2.2 Abstraksi (Abstract Base Classes & Penyembunyian Kompleksitas)

1. **`PengendaliLampu` (`controllers/PengendaliLampu.js` — Abstract):**
   * Penjaga konstruktor: `if (new.target === PengendaliLampu) throw new TypeError('Kelas abstrak PengendaliLampu tidak dapat diinstansiasi langsung.');`
   * Menyembunyikan mesin status sinyal lalu lintas di balik `perbarui(dt, daftarJalur, waktuSimulasi)`, `getInfoStatus()`, dan `reset(daftarJalur)`.
   * Method abstrak `hitungDurasiHijau(jalur)` dan `perbarui(...)` melempar `Error` jika tidak di-override subclass.
2. **`Kendaraan` (`entities/Kendaraan.js`):**
   * Menyembunyikan perhitungan jarak pengereman ($D_{\text{rem}} = 14 + \frac{v^2}{2d}$), penguncian Point-of-No-Return saat melewati garis henti, dan akumulasi waktu tunggu di balik `perbarui(...)`.
   * Rendering mengikuti pola Template Method yang sudah terpasang: `gambar(ctx)` melakukan `save` $\rightarrow$ `translate` $\rightarrow$ `rotate` $\rightarrow$ `gambarBentuk(ctx)` $\rightarrow$ `restore`.
3. **Service & View Abstraction:**
   * `ApiService` menyembunyikan `fetch()`, header JSON, dan pemetaan kode HTTP error (`422`, `500`) di balik method asinkron semantik.
   * `RendererKanvas` menyembunyikan seluruh primitif gambar Canvas 2D dan balon status di balik `render(daftarLajur, daftarKendaraan)`.

### 2.3 Pewarisan (Inheritance `extends` & `super(...)`)

1. **Hierarki Kendaraan (`entities/`):**
   * `Kendaraan` (Superclass)
     * `Motor extends Kendaraan` (`MOTOR`: `14x26` px, $v_{\max}=155$, $a=110$, $d=200$, $\text{SMP}=0.5$)
     * `Mobil extends Kendaraan` (`MOBIL`: `24x44` px, $v_{\max}=135$, $a=85$, $d=170$, $\text{SMP}=1.0$)
     * `Truk extends Kendaraan` (`TRUK`: `28x68` px, $v_{\max}=100$, $a=55$, $d=135$, $\text{SMP}=2.5$)
     * `Ambulans extends Kendaraan` (`AMBULANS`: `26x48` px, $v_{\max}=175$, $a=120$, $d=210$, $\text{SMP}=1.0$, plus pelacakan darurat & `faseStrobo`)
2. **Hierarki Pengendali Lampu (`controllers/`):**
   * `PengendaliLampu` (Abstract Superclass — memiliki `URUTAN_ROTASI` dan `terapkanStatusSemuaJalur(...)`)
     * `PengendaliStatis extends PengendaliLampu`
     * `PengendaliResponsif extends PengendaliLampu`

### 2.4 Polimorfisme (Dynamic Dispatch Tanpa Rantai `switch`/`instanceof`)

Kode dilarang memeriksa tipe kelas kendaraan atau pengendali memakai `instanceof` atau `switch (obj.jenis)` untuk menentukan perilaku:

1. **Polimorfisme Strategi Pengendali:** `SimulasiEngine` cukup memanggil `this.#pengendaliAktif.perbarui(dt, this.#daftarJalur, this.#waktuSimulasi)`. Menukar `PengendaliStatis` dengan `PengendaliResponsif` otomatis mengubah kalkulasi durasi hijau, early cut-off, starvation guard, dan preemption ambulans.
2. **Polimorfisme Rendering Kanvas:** `RendererKanvas` melakukan iterasi atas `daftarKendaraan` dan memanggil `kendaraan.gambar(ctx)` secara seragam; masing-masing subclass menggambar bentuknya sendiri melalui `gambarBentuk(ctx)`.
3. **Polimorfisme Lifecycle Hook Darurat:** `JalurSimulasi.perbarui(...)` memanggil `kendaraan.onMasukSensor(...)` saat kendaraan memasuki zona sensor (`240 px`) dan menangkap nilai kembalian `kendaraan.perbarui(...)` (yang memicu `onLewatGarisHenti(...)`). Pada `Kendaraan` standar kedua hook tersebut bernilai no-op / `null`, sedangkan `Ambulans` meng-override keduanya untuk mencatat waktu deteksi serta menghasilkan objek `log_darurat`.

## 3. Kontrak Antarmuka Kelas & Modul (Signatures)

### 3.1 `js/config/Konstanta.js`

Seluruh objek konstanta dibekukan dengan `Object.freeze`:

* `export const URUTAN_ROTASI = Object.freeze(['UTARA', 'TIMUR', 'SELATAN', 'BARAT']);`
* `export const KONFIG_JALUR = Object.freeze({ UTARA: ..., TIMUR: ..., SELATAN: ..., BARAT: ... });`
  * Struktur per lengan (selaras dengan `RendererKanvas.SUB_LAJUR`): `{ nama, sumbu: 'x'|'y', arahMasuk: number, tandaGerak: 1|-1, subLajur: { KIRI: number, KANAN: number }, garisHenti: number, sensorMin: number, sensorMax: number }` (PRD §3.2).
* `export const SPEK_KENDARAAN = Object.freeze({ MOTOR: ..., MOBIL: ..., TRUK: ..., AMBULANS: ... });`
  * Struktur per jenis: `{ jenis, lebar, panjang, kecepatanMaks, akselerasi, deselerasi, bobotSmp, bobotSpawn }` (PRD §3.3 & §4.3).
* `export const KINEMATIKA = Object.freeze({ GAP_MIN: 14, SPAWN_GUARD_MIN: 24, MARGIN_SPAWN_LAYAR: 60, AMBANG_BERHENTI: 5, MAX_DELTA_TIME: 0.05, COOLDOWN_AMBULANS: 3.0 });`
* `export const TIMER_LAMPU = Object.freeze({ STATIS_HIJAU: 15.0, STATIS_KUNING: 2.5, STATIS_ALL_RED: 1.0, RESPONSIF_HIJAU_DASAR: 6.0, RESPONSIF_PER_SMP: 1.6, RESPONSIF_HIJAU_MIN: 6.0, RESPONSIF_HIJAU_MAKS: 24.0, RESPONSIF_EARLY_CUTOFF_MIN: 5.0, RESPONSIF_STARVATION_MAKS: 45.0, RESPONSIF_KUNING: 2.5, RESPONSIF_ALL_RED: 1.0, DARURAT_KUNING: 2.0, DARURAT_ALL_RED: 0.8 });`
* `export const PRESET_KEPADATAN = Object.freeze({ SEPI: Object.freeze({ us: 0.15, tb: 0.15 }), NORMAL: Object.freeze({ us: 0.35, tb: 0.35 }), PADAT_ASIMETRIS: Object.freeze({ us: 0.65, tb: 0.15 }) });`

### 3.2 `js/entities/`

#### `Kendaraan` (`js/entities/Kendaraan.js`)

* **Constructor:** `constructor({ id = null, jalur = 'BARAT', subLajur = 'KIRI', x = 0, y = 0, arah = Kendaraan.ARAH.TIMUR, lebar = 24, panjang = 44, warna = '#D98A6C', jenis = 'KENDARAAN', kecepatanMaks = 135, akselerasi = 85, deselerasi = 170, bobotSmp = 1.0 } = {})`
* **Getters:** `id`, `jalur`, `subLajur`, `kecepatan`, `bobotSmp`, `waktuTunggu`, `sudahLewatGaris`
* **Methods:**
  * `getPosisiBumperDepan(): number` — Koordinat skalar bemper depan sepanjang sumbu gerak (`y + panjang / 2` untuk `UTARA`, `y - panjang / 2` untuk `SELATAN`, `x - panjang / 2` untuk `TIMUR`, `x + panjang / 2` untuk `BARAT`).
  * `getPosisiBumperBelakang(): number` — Koordinat skalar bemper belakang sepanjang sumbu gerak.
  * `hitungJarakPengereman(): number` — Mengembalikan `KINEMATIKA.GAP_MIN + (this.#kecepatan ** 2) / (2 * this.#deselerasi)`.
  * `onMasukSensor(waktuSimulasi: number, statusLampuSaatIni: string): void` — Hook virtual (default no-op).
  * `onLewatGarisHenti(waktuSimulasi: number, statusLampuSaatIni: string): object | null` — Hook virtual (default `null`).
  * `perbarui(dt: number, jarakHambatan: number, statusLampu: string, koordinatGarisHenti: number, waktuSimulasi: number): object | null` — Memperbarui kecepatan, posisi (`x`, `y`), `#waktuTunggu`, mengunci `#sudahLewatGaris = true` saat bemper depan melewati `koordinatGarisHenti`, serta mengembalikan hasil `this.onLewatGarisHenti(...)`.
  * `gambar(ctx: CanvasRenderingContext2D): void` & `gambarBentuk(ctx: CanvasRenderingContext2D): void` — Pertahankan implementasi yang sudah ada.

#### `Motor`, `Mobil`, `Truk` (`js/entities/Motor.js`, `Mobil.js`, `Truk.js`)

* Mempertahankan `gambarBentuk(ctx)` dan palet warna yang sudah terpasang, serta meneruskan opsi `{ id, jalur, subLajur, x, y, arah, ... }` beserta parameter kinematika dari `SPEK_KENDARAAN` ke `super(...)`.

#### `Ambulans` (`js/entities/Ambulans.js`)

* **Getters:** `waktuDeteksiDetik`, `sudahMasukSensor`, `sedangDiZonaPrioritas` (bernilai `true` sejak masuk zona sensor hingga melewati garis henti; dibaca `RendererKanvas` untuk menampilkan balon status di atas ambulans).
* **Methods:**
  * `onMasukSensor(waktuSimulasi: number, statusLampuSaatIni: string): void` — Idempoten; mengunci `#waktuDeteksiDetik` dan `#statusLampuAwal` saat pertama kali menyentuh zona sensor.
  * `perbarui(dt: number, jarakHambatan: number, statusLampu: string, koordinatGarisHenti: number, waktuSimulasi: number): object | null` — Memajukan kedip `faseStrobo` lalu memanggil `super.perbarui(...)`.
  * `onLewatGarisHenti(waktuSimulasi: number, statusLampuSaatIni: string): { jalur_asal: string, waktu_deteksi_detik: number, waktu_melintas_detik: number, durasi_respons_detik: number } | null` — Menghitung selisih waktu respons dan mengembalikan payload log satu kali (sesuai skema `log_darurat` PRD §6.1).

### 3.3 `js/core/JalurSimulasi.js`

* **Constructor:** `constructor(namaJalur: 'UTARA' | 'TIMUR' | 'SELATAN' | 'BARAT')`
* **Getters:** `namaJalur`, `konfig`, `statusLampu`, `sisaWaktuLampu`, `isHold`, `durasiHijauTerakhir`
* **Methods:**
  * `setStatusLampu(statusBaru: 'HIJAU' | 'KUNING' | 'MERAH', sisaWaktu?: number, isHold?: boolean, durasiHijauBaru?: number): void`
  * `pilihSubLajurTersedia(batasDunia: object): 'KIRI' | 'KANAN' | null` — Memilih sub-lajur (`KIRI` atau `KANAN`) yang memiliki ruang kosong aman (`>= KINEMATIKA.SPAWN_GUARD_MIN`) di titik kelahiran luar layar.
  * `tambahKendaraan(kendaraan: Kendaraan): boolean` — Menambahkan kendaraan ke `#antreanKiri` atau `#antreanKanan` sesuai `kendaraan.subLajur`.
  * `getDaftarKendaraan(): Kendaraan[]` — Mengembalikan gabungan salinan `[...this.#antreanKiri, ...this.#antreanKanan]`.
  * `getKendaraanDiSensor(): Kendaraan[]` — Kendaraan dengan `!sudahLewatGaris` yang berada di rentang `[sensorMin, sensorMax]` pada kedua sub-lajur.
  * `hitungAntreanAktif(): number` — Jumlah kendaraan dengan `!sudahLewatGaris` pada kedua sub-lajur.
  * `hitungTotalSmpSensor(): number` — Akumulasi `kendaraan.bobotSmp` pada zona sensor (`0.5` Motor, `1.0` Mobil, `2.5` Truk).
  * `adaAmbulansAktif(): boolean` — Bernilai `true` jika ada `Ambulans` dengan `!sudahLewatGaris` pada salah satu sub-lajur.
  * `perbarui(dt: number, waktuSimulasi: number, batasDunia: object): { throughputBaru: number, totalWaktuTungguBaru: number, logDaruratBaru: object[] }` — Memperbarui fisika `KIRI` dan `KANAN` secara terpisah agar antrean paralel tidak saling mengunci, mengevaluasi sensor, dan menghapus kendaraan yang keluar batas layar.
  * `reset(): void`

### 3.4 `js/controllers/`

#### `PengendaliLampu` (`js/controllers/PengendaliLampu.js` — Abstract)

* **Constructor:** `constructor(namaMode: 'STATIS' | 'RESPONSIF')`
* **Getters:** `namaMode`
* **Methods:**
  * `terapkanStatusSemuaJalur(daftarJalur: Map<string, JalurSimulasi>, jalurHijau: string | null, statusFase: 'HIJAU' | 'KUNING' | 'MERAH', sisaWaktu?: number, isHold?: boolean, durasiHijau?: number): void`
  * `hitungDurasiHijau(jalur: JalurSimulasi): number` — Abstract.
  * `perbarui(dt: number, daftarJalur: Map<string, JalurSimulasi>, waktuSimulasi: number): void` — Abstract.
  * `getInfoStatus(): { mode: string, jalurAktif: string | null, fase: string, sisaWaktu: number, isHold: boolean, daruratAktif: boolean, jalurDarurat: string | null }` — Abstract.
  * `reset(daftarJalur?: Map<string, JalurSimulasi>): void` — Abstract.

#### `PengendaliStatis` & `PengendaliResponsif`

* Mengimplementasikan seluruh aturan pada PRD §4.1 (siklus tetap `15.0` dtk hijau, `2.5` dtk kuning, `1.0` dtk all-red) dan PRD §4.2 (durasi adaptif
     $\text{clamp}(4.0 + \frac{\text{SMP}}{2} \times 1.5,\; 6.0,\; 24.0)$, early cut-off `6.0` dtk, starvation guard `45.0` dtk, serta preemption FIFO dengan mode `Hold`).

### 3.5 `js/core/SimulasiEngine.js`, `js/services/ApiService.js`, & `js/main.js`

#### `SimulasiEngine` (`js/core/SimulasiEngine.js`)

* **Constructor:** `constructor(rendererKanvas: RendererKanvas)`
* **Methods:**
  * `mulai(): void`, `jeda(): void`, `toggleMulaiJeda(): boolean`, `reset(): void`
  * `setPengendali(mode: 'STATIS' | 'RESPONSIF'): void`
  * `setPresetKepadatan(preset: 'SEPI' | 'NORMAL' | 'PADAT_ASIMETRIS' | 'KUSTOM'): void`
  * `setSpawnRate({ us, tb }: { us: number, tb: number }): void`
  * `setTimeScale(skala: 1 | 2 | 4): void`
  * `picuAmbulansManual(namaJalur: 'UTARA' | 'TIMUR' | 'SELATAN' | 'BARAT'): boolean`
  * `onTick(callback: (snapshot: object) => void): void`
  * `getSnapshotTelemetri(): { isBerjalan: boolean, waktuSimulasi: number, awtDetik: number, totalThroughput: number, totalAntreanAktif: number, avgResponsDarurat: number | null, infoPengendali: object, statusPerJalur: object[] }`
  * `eksporPayloadSesi(): object` — Menghasilkan payload JSON sesuai kontrak `POST api/sesi.php` (PRD §6.2).

#### `ApiService` (`js/services/ApiService.js`)

* **Constructor:** `constructor(baseUrl = 'api/sesi.php')`
* **Methods:**
  * `async muatRiwayatDanKomparasi(): Promise<{ komparasi: object, riwayat: object[] }>`
  * `async simpanSesi(payloadSesi: object): Promise<{ sukses: boolean, pesan: string, data: object }>`
  * `async hapusSesi(idSesi: number): Promise<{ sukses: boolean, pesan: string }>`

#### `main.js` (`js/main.js`)

* Menginisialisasi `RendererKanvas`, `SimulasiEngine`, `ApiService`, `PengelolaUI`, dan `DispatserDarurat`, menghubungkan seluruh callback kontrol dan tick telemetri *real-time*, serta memuat riwayat sesi awal dari MySQL.

## 4. Pipeline Eksekusi Per-Frame & Invarian Arsitektur

1. **Pipeline Frame (`SimulasiEngine` via `requestAnimationFrame`):**
   1. Hitung langkah waktu terskala yang dibatasi: `dt = Math.min(rawDeltaSec, KINEMATIKA.MAX_DELTA_TIME) * timeScale`.
   2. Tambahkan `#waktuSimulasi += dt`.
   3. Perbarui mesin status lampu via `this.#pengendaliAktif.perbarui(dt, this.#daftarJalur, this.#waktuSimulasi)`.
   4. Jalankan spawner stokastik per lengan berdasarkan laju `US` dan `TB` (bobot `45%` Motor, `40%` Mobil, `15%` Truk) pada sub-lajur `KIRI` atau `KANAN` yang tersedia melalui `jalur.pilihSubLajurTersedia(batasDunia)`.
   5. Perbarui tiap `JalurSimulasi`: hitung jarak aman 1D ke kendaraan tepat di depannya pada sub-lajur yang sama dan ke garis henti jika lampu tidak `HIJAU`, picu `onMasukSensor`, perbarui kinematika, kumpulkan `throughputBaru`, `totalWaktuTungguBaru`, dan `logDaruratBaru`, lalu hapus kendaraan yang sudah melewati batas layar seberang.
   6. Bangun objek status lampu keempat lengan serta daftar seluruh kendaraan aktif, lalu panggil `this.#rendererKanvas.render(statusLampuKeempatLengan, semuaKendaraan)` (yang turut menggambar balon status dinamis di atas ambulans aktif).
   7. Kirim snapshot telemetri ke `PengelolaUI` untuk memperbarui angka KPI dan tabel 4 jalur.
2. **Invarian Wajib:**
   * Setiap `JalurSimulasi` menjaga `#antreanKiri` dan `#antreanKanan` selalu terurut dari kendaraan paling depan (terdekat ke keluar) hingga paling belakang (terdekat ke titik spawn), sehingga pencarian kendaraan di depan pada sub-lajur yang sama selalu $O(1)$ (`index - 1`).
   * Mengganti mode (`STATIS` $\leftrightarrow$ `RESPONSIF`) atau menekan `#btn-reset` mereset `#waktuSimulasi`, `#totalThroughput`, `#akumulasiWaktuTunggu`, `#totalKendaraanTercipta`, `#logDaruratSesi`, keempat `JalurSimulasi`, pengendali lampu aktif, serta cooldown `DispatserDarurat` secara serentak.