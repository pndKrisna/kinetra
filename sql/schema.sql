-- sql/schema.sql
-- Skema Database Kinetra v3.0 (5 Tabel Ternormalisasi, MySQL 8+ / InnoDB / utf8mb4)
-- Studi Kasus: Simpang Empat Jl. Udayana - Plaza Undiksha - Gerbang Rektorat (Gde Manik)

CREATE DATABASE IF NOT EXISTS `kinetra`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `kinetra`;

-- 1. Induk sesi simulasi (ramping, metrik ringkas sesi & efisiensi global)
CREATE TABLE IF NOT EXISTS `sesi_simulasi` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `mode_kontrol` ENUM('STATIS', 'RESPONSIF') NOT NULL,
  `strategi_responsif` ENUM('SIKLUS', 'BOBOT') NULL DEFAULT NULL,
  `nama_skenario` ENUM(
    'KULIAH_NORMAL',
    'WISUDA_DATANG',
    'WISUDA_BUBAR',
    'PKKMB_DATANG',
    'PKKMB_BUBAR',
    'GDEMANIK_DATANG',
    'GDEMANIK_BUBAR',
    'PEMBANGUNAN_MALAM',
    'KUSTOM',
    -- Kompatibilitas nama lama
    'HARI_KULIAH_NORMAL',
    'KEDATANGAN_WISUDA',
    'BUBARAN_WISUDA',
    'PKKMB_MAHASISWA_BARU',
    'EVENT_GDE_MANIK'
  ) NOT NULL DEFAULT 'KULIAH_NORMAL',
  `durasi_detik` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `konfigurasi_event` JSON NULL DEFAULT NULL,

  -- Tab 1: Performa
  `total_kendaraan_selesai` INT UNSIGNED NOT NULL DEFAULT 0,
  `rata_waktu_tunggu` DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  `tunggu_terlama` DECIMAL(8,2) NULL DEFAULT NULL,
  `rata_panjang_antrean` DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  `throughput_per_menit` DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  `antrean_aktif_akhir` INT UNSIGNED NULL DEFAULT NULL,
  `antrean_aktif_smp_akhir` DECIMAL(8,2) NULL DEFAULT NULL,
  `puncak_antrean_kend` INT UNSIGNED NULL DEFAULT NULL,
  `puncak_antrean_smp` DECIMAL(8,2) NULL DEFAULT NULL,

  -- Tab 2: Efisiensi lampu (ringkasan global)
  `hijau_terbuang_detik` DECIMAL(10,2) NULL DEFAULT NULL,
  `hijau_terbuang_persen` DECIMAL(5,2) NULL DEFAULT NULL,
  `jumlah_early_cutoff` INT UNSIGNED NULL DEFAULT NULL,
  `jumlah_starvation_guard` INT UNSIGNED NULL DEFAULT NULL,

  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  PRIMARY KEY (`id`),
  INDEX `idx_sesi_skenario` (`nama_skenario`),
  INDEX `idx_sesi_mode_strategi_skenario` (`mode_kontrol`, `strategi_responsif`, `nama_skenario`),
  INDEX `idx_sesi_created_at` (`created_at` DESC),

  CONSTRAINT `chk_sesi_strategi_mode` CHECK (`mode_kontrol` <> 'STATIS' OR `strategi_responsif` IS NULL),
  CONSTRAINT `chk_durasi_detik` CHECK (`durasi_detik` >= 0.00),
  CONSTRAINT `chk_rata_waktu_tunggu` CHECK (`rata_waktu_tunggu` >= 0.00),
  CONSTRAINT `chk_tunggu_terlama` CHECK (`tunggu_terlama` IS NULL OR `tunggu_terlama` >= 0.00),
  CONSTRAINT `chk_rata_panjang_antrean` CHECK (`rata_panjang_antrean` >= 0.00),
  CONSTRAINT `chk_throughput_per_menit` CHECK (`throughput_per_menit` >= 0.00),
  CONSTRAINT `chk_antrean_aktif_smp_akhir` CHECK (`antrean_aktif_smp_akhir` IS NULL OR `antrean_aktif_smp_akhir` >= 0.00),
  CONSTRAINT `chk_puncak_antrean_smp` CHECK (`puncak_antrean_smp` IS NULL OR `puncak_antrean_smp` >= 0.00),
  CONSTRAINT `chk_hijau_terbuang_detik` CHECK (`hijau_terbuang_detik` IS NULL OR `hijau_terbuang_detik` >= 0.00),
  CONSTRAINT `chk_hijau_terbuang_persen` CHECK (`hijau_terbuang_persen` IS NULL OR (`hijau_terbuang_persen` >= 0.00 AND `hijau_terbuang_persen` <= 100.00))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Konfigurasi & hasil akhir per lengan (1:4 ke sesi_simulasi)
CREATE TABLE IF NOT EXISTS `sesi_jalur` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `sesi_id` INT UNSIGNED NOT NULL,
  `jalur` ENUM('UTARA', 'TIMUR', 'SELATAN', 'BARAT') NOT NULL,
  `laju_kedatangan` DECIMAL(4,2) NOT NULL DEFAULT 0.00,
  `durasi_hijau_statis` DECIMAL(6,2) NULL DEFAULT NULL,
  `durasi_kuning` DECIMAL(5,2) NULL DEFAULT NULL,
  `antrean_akhir_kend` INT UNSIGNED NULL DEFAULT NULL,
  `antrean_akhir_smp` DECIMAL(8,2) NULL DEFAULT NULL,
  `merah_jalan_akhir` DECIMAL(8,2) NULL DEFAULT NULL,
  `tunggu_rata_detik` DECIMAL(8,2) NULL DEFAULT NULL,
  `tunggu_maks_detik` DECIMAL(8,2) NULL DEFAULT NULL,
  `total_selesai` INT UNSIGNED NULL DEFAULT NULL,

  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_sesi_jalur` (`sesi_id`, `jalur`),
  INDEX `idx_sesi_jalur_nama` (`jalur`),

  CONSTRAINT `fk_sesi_jalur_sesi`
    FOREIGN KEY (`sesi_id`)
    REFERENCES `sesi_simulasi` (`id`)
    ON DELETE CASCADE
    ON UPDATE CASCADE,
  CONSTRAINT `chk_jalur_laju_kedatangan` CHECK (`laju_kedatangan` >= 0.00 AND `laju_kedatangan` <= 5.00),
  CONSTRAINT `chk_jalur_durasi_hijau_statis` CHECK (`durasi_hijau_statis` IS NULL OR `durasi_hijau_statis` >= 0.00),
  CONSTRAINT `chk_jalur_durasi_kuning` CHECK (`durasi_kuning` IS NULL OR `durasi_kuning` >= 0.00),
  CONSTRAINT `chk_jalur_antrean_akhir_smp` CHECK (`antrean_akhir_smp` IS NULL OR `antrean_akhir_smp` >= 0.00),
  CONSTRAINT `chk_jalur_merah_jalan_akhir` CHECK (`merah_jalan_akhir` IS NULL OR `merah_jalan_akhir` >= 0.00),
  CONSTRAINT `chk_jalur_tunggu_rata_detik` CHECK (`tunggu_rata_detik` IS NULL OR `tunggu_rata_detik` >= 0.00),
  CONSTRAINT `chk_jalur_tunggu_maks_detik` CHECK (`tunggu_maks_detik` IS NULL OR `tunggu_maks_detik` >= 0.00)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Komposisi armada per jenis kendaraan (1:4 ke sesi_simulasi)
-- Porsi (%) tidak disimpan agar tidak redundan; dihitung di query atau UI.
CREATE TABLE IF NOT EXISTS `sesi_armada` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `sesi_id` INT UNSIGNED NOT NULL,
  `jenis_kendaraan` ENUM('MOTOR', 'MOBIL', 'TRUK', 'AMBULANS') NOT NULL,
  `jumlah_kendaraan` INT UNSIGNED NOT NULL DEFAULT 0,
  `bobot_smp` DECIMAL(4,2) NULL DEFAULT NULL,

  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_sesi_armada` (`sesi_id`, `jenis_kendaraan`),
  INDEX `idx_sesi_armada_jenis` (`jenis_kendaraan`),

  CONSTRAINT `fk_sesi_armada_sesi`
    FOREIGN KEY (`sesi_id`)
    REFERENCES `sesi_simulasi` (`id`)
    ON DELETE CASCADE
    ON UPDATE CASCADE,
  CONSTRAINT `chk_armada_bobot_smp` CHECK (`bobot_smp` IS NULL OR `bobot_smp` >= 0.00)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Sampel grafik Tren antrean SMP (1:N ke sesi_simulasi)
CREATE TABLE IF NOT EXISTS `sesi_tren_antrean` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `sesi_id` INT UNSIGNED NOT NULL,
  `waktu_detik` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `antrean_smp` DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  `antrean_kend` INT UNSIGNED NULL DEFAULT NULL,

  PRIMARY KEY (`id`),
  INDEX `idx_tren_sesi_waktu` (`sesi_id`, `waktu_detik`),

  CONSTRAINT `fk_sesi_tren_sesi`
    FOREIGN KEY (`sesi_id`)
    REFERENCES `sesi_simulasi` (`id`)
    ON DELETE CASCADE
    ON UPDATE CASCADE,
  CONSTRAINT `chk_tren_waktu_detik` CHECK (`waktu_detik` >= 0.00),
  CONSTRAINT `chk_tren_antrean_smp` CHECK (`antrean_smp` >= 0.00)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Log kejadian darurat / ambulans (1:N ke sesi_simulasi)
-- Agregat jumlah, rata-rata, tercepat, terlama, dan total hold dihitung dari tabel ini.
CREATE TABLE IF NOT EXISTS `log_darurat` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `sesi_id` INT UNSIGNED NOT NULL,
  `jalur_asal` ENUM('UTARA', 'TIMUR', 'SELATAN', 'BARAT') NOT NULL,
  `waktu_deteksi_detik` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `waktu_respon_detik` DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  `durasi_hold_detik` DECIMAL(8,2) NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  PRIMARY KEY (`id`),
  INDEX `idx_log_darurat_sesi_id` (`sesi_id`),
  INDEX `idx_log_darurat_jalur` (`jalur_asal`),
  INDEX `idx_log_darurat_sesi_waktu` (`sesi_id`, `waktu_deteksi_detik`),

  CONSTRAINT `fk_log_darurat_sesi`
    FOREIGN KEY (`sesi_id`)
    REFERENCES `sesi_simulasi` (`id`)
    ON DELETE CASCADE
    ON UPDATE CASCADE,
  CONSTRAINT `chk_waktu_deteksi_detik` CHECK (`waktu_deteksi_detik` >= 0.00),
  CONSTRAINT `chk_waktu_respon_detik` CHECK (`waktu_respon_detik` >= 0.00),
  CONSTRAINT `chk_durasi_hold_detik` CHECK (`durasi_hold_detik` IS NULL OR `durasi_hold_detik` >= 0.00)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;