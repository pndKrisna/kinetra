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
