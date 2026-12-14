-- sql/schema.sql
-- Skema Database TrafficSense v2.0 (MySQL 8+ / InnoDB / utf8mb4)
-- Studi Kasus: Simpang Empat Jl. Udayana – Plaza Undiksha – Gerbang Rektorat (Gde Manik)

CREATE DATABASE IF NOT EXISTS `trafficsense`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `trafficsense`;

CREATE TABLE IF NOT EXISTS `sesi_simulasi` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `mode_kontrol` ENUM('STATIS', 'RESPONSIF') NOT NULL,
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
    // Kompatibilitas nama lama
    'HARI_KULIAH_NORMAL',
    'KEDATANGAN_WISUDA',
    'BUBARAN_WISUDA',
    'PKKMB_MAHASISWA_BARU',
    'EVENT_GDE_MANIK'
  ) NOT NULL DEFAULT 'KULIAH_NORMAL',
  `laju_utara` DECIMAL(4,2) NOT NULL DEFAULT 0.15,
  `laju_timur` DECIMAL(4,2) NOT NULL DEFAULT 0.35,
  `laju_selatan` DECIMAL(4,2) NOT NULL DEFAULT 0.10,
  `laju_barat` DECIMAL(4,2) NOT NULL DEFAULT 0.35,
  `durasi_detik` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `total_kendaraan_selesai` INT UNSIGNED NOT NULL DEFAULT 0,
  `rata_waktu_tunggu` DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  `rata_panjang_antrean` DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  `throughput_per_menit` DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  `jumlah_darurat` INT UNSIGNED NOT NULL DEFAULT 0,
  `rata_respon_darurat` DECIMAL(8,2) NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_sesi_skenario` (`nama_skenario`),
  INDEX `idx_sesi_mode_skenario` (`mode_kontrol`, `nama_skenario`),
  INDEX `idx_sesi_created_at` (`created_at` DESC),
  CONSTRAINT `chk_laju_utara` CHECK (`laju_utara` >= 0.00 AND `laju_utara` <= 5.00),
  CONSTRAINT `chk_laju_timur` CHECK (`laju_timur` >= 0.00 AND `laju_timur` <= 5.00),
  CONSTRAINT `chk_laju_selatan` CHECK (`laju_selatan` >= 0.00 AND `laju_selatan` <= 5.00),
  CONSTRAINT `chk_laju_barat` CHECK (`laju_barat` >= 0.00 AND `laju_barat` <= 5.00),
  CONSTRAINT `chk_durasi_detik` CHECK (`durasi_detik` >= 0.00),
  CONSTRAINT `chk_rata_waktu_tunggu` CHECK (`rata_waktu_tunggu` >= 0.00),
  CONSTRAINT `chk_rata_panjang_antrean` CHECK (`rata_panjang_antrean` >= 0.00),
  CONSTRAINT `chk_throughput_per_menit` CHECK (`throughput_per_menit` >= 0.00),
  CONSTRAINT `chk_rata_respon_darurat` CHECK (`rata_respon_darurat` IS NULL OR `rata_respon_darurat` >= 0.00)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `log_darurat` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `sesi_id` INT UNSIGNED NOT NULL,
  `jalur_asal` ENUM('UTARA', 'TIMUR', 'SELATAN', 'BARAT') NOT NULL,
  `waktu_deteksi_detik` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `waktu_respon_detik` DECIMAL(8,2) NOT NULL DEFAULT 0.00,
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
  CONSTRAINT `chk_waktu_respon_detik` CHECK (`waktu_respon_detik` >= 0.00)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;