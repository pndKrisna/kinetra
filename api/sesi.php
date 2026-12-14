<?php
/**
 * api/sesi.php — Endpoint REST API Riwayat Sesi Simulasi TrafficSense v2.0
 *
 * Mendukung operasi:
 * - GET    : Ambil daftar riwayat sesi (beserta log_darurat) atau detail berdasarkan ?id / filter ?skenario & ?mode
 * - POST   : Simpan sesi simulasi baru beserta batch log_darurat secara atomik
 * - DELETE : Hapus sesi simulasi berdasarkan ?id atau body JSON {"id": ...} (ON DELETE CASCADE)
 */

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Accept');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

const MODE_KONTROL_VALID = [
    'STATIS',
    'RESPONSIF',
];

const SKENARIO_VALID = [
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
    'EVENT_GDE_MANIK',
];

const JALUR_VALID = [
    'UTARA',
    'TIMUR',
    'SELATAN',
    'BARAT',
];

const LAJU_MIN = 0.00;
const LAJU_MAKS = 5.00;
const LIMIT_DEFAULT = 50;
const LIMIT_MAKS = 200;

/**
 * Mengirim respons JSON terstandar dan menghentikan eksekusi.
 *
 * @param int   $kodeStatus
 * @param array $payload
 * @return void
 */
function kirimJson(int $kodeStatus, array $payload): void
{
    http_response_code($kodeStatus);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/**
 * Membuat koneksi PDO ke database MySQL TrafficSense.
 * Mendukung konfigurasi opsional melalui api/koneksi.php atau variabel lingkungan.
 *
 * @return PDO
 */
function buatKoneksiPdo(): PDO
{
    $fileKoneksi = __DIR__ . '/koneksi.php';
    if (is_file($fileKoneksi)) {
        $hasil = require $fileKoneksi;
        if ($hasil instanceof PDO) {
            return $hasil;
        }
        if (isset($pdo) && $pdo instanceof PDO) {
            return $pdo;
        }
    }

    $host = getenv('DB_HOST') ?: '127.0.0.1';
    $port = getenv('DB_PORT') ?: '3306';
    $dbname = getenv('DB_NAME') ?: 'trafficsense';
    $user = getenv('DB_USER') ?: 'root';
    $pass = getenv('DB_PASS') !== false ? (string) getenv('DB_PASS') : '';

    $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4', $host, $port, $dbname);

    return new PDO($dsn, $user, $pass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
}

/**
 * Membersihkan dan menormalisasi string enumerasi menjadi huruf kapital.
 *
 * @param mixed $nilai
 * @return string
 */
function sanitasiEnum(mixed $nilai): string
{
    if (!is_string($nilai)) {
        return '';
    }
    return strtoupper(trim($nilai));
}

/**
 * Memvalidasi ID bilangan bulat positif.
 *
 * @param mixed $nilai
 * @return int|null
 */
function validasiIdPositif(mixed $nilai): ?int
{
    if (is_bool($nilai) || $nilai === null) {
        return null;
    }

    $terfilter = filter_var($nilai, FILTER_VALIDATE_INT, [
        'options' => ['min_range' => 1],
    ]);

    return $terfilter === false ? null : (int) $terfilter;
}

/**
 * Memvalidasi angka desimal pada rentang tertentu.
 *
 * @param mixed      $nilai
 * @param float      $min
 * @param float|null $maks
 * @return float|null
 */
function validasiDesimal(mixed $nilai, float $min = 0.0, ?float $maks = null): ?float
{
    if (is_bool($nilai) || is_array($nilai) || is_object($nilai) || $nilai === null || $nilai === '') {
        return null;
    }
    if (!is_numeric($nilai)) {
        return null;
    }

    $angka = (float) $nilai;
    if (!is_finite($angka) || $angka < $min) {
        return null;
    }
    if ($maks !== null && $angka > $maks) {
        return null;
    }

    return round($angka, 2);
}

/**
 * Memvalidasi bilangan bulat non-negatif.
 *
 * @param mixed    $nilai
 * @param int      $min
 * @param int|null $maks
 * @return int|null
 */
function validasiBulat(mixed $nilai, int $min = 0, ?int $maks = null): ?int
{
    if (is_bool($nilai) || is_array($nilai) || is_object($nilai) || $nilai === null || $nilai === '') {
        return null;
    }

    $opsi = ['min_range' => $min];
    if ($maks !== null) {
        $opsi['max_range'] = $maks;
    }

    $terfilter = filter_var($nilai, FILTER_VALIDATE_INT, ['options' => $opsi]);
    return $terfilter === false ? null : (int) $terfilter;
}

/**
 * Memformat baris database log_darurat ke tipe JSON native.
 *
 * @param array<string, mixed> $baris
 * @return array<string, mixed>
 */
function formatLogDarurat(array $baris): array
{
    return [
        'id' => (int) $baris['id'],
        'sesi_id' => (int) $baris['sesi_id'],
        'jalur_asal' => (string) $baris['jalur_asal'],
        'waktu_deteksi_detik' => (float) $baris['waktu_deteksi_detik'],
        'waktu_respon_detik' => (float) $baris['waktu_respon_detik'],
        'created_at' => (string) $baris['created_at'],
    ];
}

/**
 * Memformat baris database sesi_simulasi ke tipe JSON native beserta daftar log_darurat.
 *
 * @param array<string, mixed>              $baris
 * @param array<int, array<string, mixed>>  $logDarurat
 * @return array<string, mixed>
 */
function formatSesi(array $baris, array $logDarurat = []): array
{
    return [
        'id' => (int) $baris['id'],
        'mode_kontrol' => (string) $baris['mode_kontrol'],
        'nama_skenario' => (string) $baris['nama_skenario'],
        'laju_utara' => (float) $baris['laju_utara'],
        'laju_timur' => (float) $baris['laju_timur'],
        'laju_selatan' => (float) $baris['laju_selatan'],
        'laju_barat' => (float) $baris['laju_barat'],
        'durasi_detik' => (float) $baris['durasi_detik'],
        'total_kendaraan_selesai' => (int) $baris['total_kendaraan_selesai'],
        'rata_waktu_tunggu' => (float) $baris['rata_waktu_tunggu'],
        'rata_panjang_antrean' => (float) $baris['rata_panjang_antrean'],
        'throughput_per_menit' => (float) $baris['throughput_per_menit'],
        'jumlah_darurat' => (int) $baris['jumlah_darurat'],
        'rata_respon_darurat' => $baris['rata_respon_darurat'] === null
            ? null
            : (float) $baris['rata_respon_darurat'],
        'created_at' => (string) $baris['created_at'],
        'log_darurat' => $logDarurat,
    ];
}

/**
 * Mengambil seluruh log_darurat untuk sekumpulan sesi_id dalam satu kueri (anti N+1).
 *
 * @param PDO        $pdo
 * @param array<int> $daftarSesiId
 * @return array<int, array<int, array<string, mixed>>>
 */
function ambilLogDaruratBySesiIds(PDO $pdo, array $daftarSesiId): array
{
    if ($daftarSesiId === []) {
        return [];
    }

    $placeholder = implode(', ', array_fill(0, count($daftarSesiId), '?'));
    $sql = "
        SELECT id, sesi_id, jalur_asal, waktu_deteksi_detik, waktu_respon_detik, created_at
        FROM log_darurat
        WHERE sesi_id IN ({$placeholder})
        ORDER BY waktu_deteksi_detik ASC, id ASC
    ";

    $stmt = $pdo->prepare($sql);
    $stmt->execute(array_values($daftarSesiId));

    $petaLog = [];
    while ($baris = $stmt->fetch()) {
        $sesiId = (int) $baris['sesi_id'];
        $petaLog[$sesiId][] = formatLogDarurat($baris);
    }

    return $petaLog;
}

/**
 * Membaca dan mendecode body request JSON.
 *
 * @return array<string, mixed>
 */
function bacaBodyJson(): array
{
    $mentah = file_get_contents('php://input');
    if ($mentah === false || trim($mentah) === '') {
        kirimJson(400, [
            'sukses' => false,
            'pesan' => 'Body permintaan JSON tidak boleh kosong.',
        ]);
    }

    try {
        $terdecode = json_decode($mentah, true, 512, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        kirimJson(400, [
            'sukses' => false,
            'pesan' => 'Format JSON tidak valid.',
        ]);
    }

    if (!is_array($terdecode) || array_is_list($terdecode)) {
        kirimJson(400, [
            'sukses' => false,
            'pesan' => 'Payload JSON harus berupa objek.',
        ]);
    }

    return $terdecode;
}

/**
 * Menangani permintaan GET /api/sesi.php.
 *
 * @param PDO $pdo
 * @return void
 */
function tanganiGet(PDO $pdo): void
{
    if (isset($_GET['id'])) {
        $id = validasiIdPositif($_GET['id']);
        if ($id === null) {
            kirimJson(400, [
                'sukses' => false,
                'pesan' => 'Parameter id harus berupa bilangan bulat positif.',
            ]);
        }

        $stmt = $pdo->prepare('
            SELECT
                id, mode_kontrol, nama_skenario,
                laju_utara, laju_timur, laju_selatan, laju_barat,
                durasi_detik, total_kendaraan_selesai,
                rata_waktu_tunggu, rata_panjang_antrean, throughput_per_menit,
                jumlah_darurat, rata_respon_darurat, created_at
            FROM sesi_simulasi
            WHERE id = :id
            LIMIT 1
        ');
        $stmt->execute([':id' => $id]);
        $baris = $stmt->fetch();

        if ($baris === false) {
            kirimJson(404, [
                'sukses' => false,
                'pesan' => "Sesi simulasi dengan id {$id} tidak ditemukan.",
            ]);
        }

        $petaLog = ambilLogDaruratBySesiIds($pdo, [$id]);

        kirimJson(200, [
            'sukses' => true,
            'data' => formatSesi($baris, $petaLog[$id] ?? []),
        ]);
    }

    $kondisi = [];
    $parameter = [];

    $filterSkenario = $_GET['skenario'] ?? $_GET['nama_skenario'] ?? null;
    if ($filterSkenario !== null && trim((string) $filterSkenario) !== '') {
        $skenario = sanitasiEnum($filterSkenario);
        if (!in_array($skenario, SKENARIO_VALID, true)) {
            kirimJson(400, [
                'sukses' => false,
                'pesan' => 'Nilai filter skenario tidak valid.',
                'skenario_valid' => SKENARIO_VALID,
            ]);
        }
        $kondisi[] = 'nama_skenario = :nama_skenario';
        $parameter[':nama_skenario'] = $skenario;
    }

    $filterMode = $_GET['mode'] ?? $_GET['mode_kontrol'] ?? null;
    if ($filterMode !== null && trim((string) $filterMode) !== '') {
        $mode = sanitasiEnum($filterMode);
        if (!in_array($mode, MODE_KONTROL_VALID, true)) {
            kirimJson(400, [
                'sukses' => false,
                'pesan' => 'Nilai filter mode_kontrol tidak valid.',
                'mode_valid' => MODE_KONTROL_VALID,
            ]);
        }
        $kondisi[] = 'mode_kontrol = :mode_kontrol';
        $parameter[':mode_kontrol'] = $mode;
    }

    $limit = LIMIT_DEFAULT;
    if (isset($_GET['limit']) && trim((string) $_GET['limit']) !== '') {
        $limitValid = validasiBulat($_GET['limit'], 1, LIMIT_MAKS);
        if ($limitValid === null) {
            kirimJson(400, [
                'sukses' => false,
                'pesan' => sprintf('Parameter limit harus berupa bilangan bulat antara 1 hingga %d.', LIMIT_MAKS),
            ]);
        }
        $limit = $limitValid;
    }

    $offset = 0;
    if (isset($_GET['offset']) && trim((string) $_GET['offset']) !== '') {
        $offsetValid = validasiBulat($_GET['offset'], 0);
        if ($offsetValid === null) {
            kirimJson(400, [
                'sukses' => false,
                'pesan' => 'Parameter offset harus berupa bilangan bulat >= 0.',
            ]);
        }
        $offset = $offsetValid;
    }

    $klausaWhere = $kondisi !== [] ? 'WHERE ' . implode(' AND ', $kondisi) : '';

    $stmtHitung = $pdo->prepare("SELECT COUNT(*) FROM sesi_simulasi {$klausaWhere}");
    $stmtHitung->execute($parameter);
    $total = (int) $stmtHitung->fetchColumn();

    $sql = "
        SELECT
            id, mode_kontrol, nama_skenario,
            laju_utara, laju_timur, laju_selatan, laju_barat,
            durasi_detik, total_kendaraan_selesai,
            rata_waktu_tunggu, rata_panjang_antrean, throughput_per_menit,
            jumlah_darurat, rata_respon_darurat, created_at
        FROM sesi_simulasi
        {$klausaWhere}
        ORDER BY created_at DESC, id DESC
        LIMIT :limit OFFSET :offset
    ";

    $stmt = $pdo->prepare($sql);
    foreach ($parameter as $kunci => $nilai) {
        $stmt->bindValue($kunci, $nilai, PDO::PARAM_STR);
    }
    $stmt->bindValue(':limit', $limit, PDO::PARAM_INT);
    $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
    $stmt->execute();

    $daftarBaris = $stmt->fetchAll();
    $daftarIds = array_map(static fn(array $r): int => (int) $r['id'], $daftarBaris);
    $petaLog = ambilLogDaruratBySesiIds($pdo, $daftarIds);

    $hasil = array_map(
        static fn(array $r): array => formatSesi($r, $petaLog[(int) $r['id']] ?? []),
        $daftarBaris
    );

    kirimJson(200, [
        'sukses' => true,
        'total' => $total,
        'limit' => $limit,
        'offset' => $offset,
        'data' => $hasil,
    ]);
}

/**
 * Menangani permintaan POST /api/sesi.php.
 *
 * @param PDO $pdo
 * @return void
 */
function tanganiPost(PDO $pdo): void
{
    $input = bacaBodyJson();
    $galat = [];

    $modeKontrol = sanitasiEnum($input['mode_kontrol'] ?? '');
    if (!in_array($modeKontrol, MODE_KONTROL_VALID, true)) {
        $galat['mode_kontrol'] = 'Wajib diisi dengan STATIS atau RESPONSIF.';
    }

    $namaSkenario = sanitasiEnum($input['nama_skenario'] ?? ($input['skenario'] ?? ''));
    if (!in_array($namaSkenario, SKENARIO_VALID, true)) {
        $galat['nama_skenario'] = 'Wajib diisi dengan salah satu skenario valid: ' . implode(', ', SKENARIO_VALID) . '.';
    }

    $lajuLenganNested = is_array($input['laju_lengan'] ?? null) ? $input['laju_lengan'] : [];
    $nilaiLaju = [
        'laju_utara' => $input['laju_utara'] ?? ($lajuLenganNested['UTARA'] ?? null),
        'laju_timur' => $input['laju_timur'] ?? ($lajuLenganNested['TIMUR'] ?? null),
        'laju_selatan' => $input['laju_selatan'] ?? ($lajuLenganNested['SELATAN'] ?? null),
        'laju_barat' => $input['laju_barat'] ?? ($lajuLenganNested['BARAT'] ?? null),
    ];

    $lajuValid = [];
    foreach ($nilaiLaju as $kolom => $nilai) {
        $tervalidasi = validasiDesimal($nilai, LAJU_MIN, LAJU_MAKS);
        if ($tervalidasi === null) {
            $galat[$kolom] = sprintf('Wajib berupa angka antara %.2f hingga %.2f.', LAJU_MIN, LAJU_MAKS);
        } else {
            $lajuValid[$kolom] = $tervalidasi;
        }
    }

    $durasiDetik = validasiDesimal($input['durasi_detik'] ?? null, 0.0, 99999999.99);
    if ($durasiDetik === null || $durasiDetik <= 0) {
        $galat['durasi_detik'] = 'Durasi simulasi harus lebih dari 0 detik.';
    }

    $totalKendaraanSelesai = validasiBulat($input['total_kendaraan_selesai'] ?? null, 0);
    if ($totalKendaraanSelesai === null) {
        $galat['total_kendaraan_selesai'] = 'Wajib berupa bilangan bulat >= 0.';
    } elseif ($totalKendaraanSelesai < 5) {
        $galat['total_kendaraan_selesai'] = 'Minimal 5 kendaraan harus melewati persimpangan sebelum sesi dapat disimpan.';
    }

    $rataWaktuTunggu = validasiDesimal($input['rata_waktu_tunggu'] ?? null, 0.0, 999999.99);
    if ($rataWaktuTunggu === null) {
        $galat['rata_waktu_tunggu'] = 'Wajib berupa angka >= 0.';
    }

    $rataPanjangAntrean = validasiDesimal($input['rata_panjang_antrean'] ?? null, 0.0, 999999.99);
    if ($rataPanjangAntrean === null) {
        $galat['rata_panjang_antrean'] = 'Wajib berupa angka >= 0.';
    }

    $throughputPerMenit = validasiDesimal($input['throughput_per_menit'] ?? null, 0.0, 999999.99);
    if ($throughputPerMenit === null) {
        $galat['throughput_per_menit'] = 'Wajib berupa angka >= 0.';
    }

    $logDaruratValid = [];
    if (array_key_exists('log_darurat', $input) && $input['log_darurat'] !== null) {
        if (!is_array($input['log_darurat']) || !array_is_list($input['log_darurat'])) {
            $galat['log_darurat'] = 'Field log_darurat harus berupa array daftar kejadian.';
        } else {
            foreach ($input['log_darurat'] as $indeks => $item) {
                if (!is_array($item)) {
                    $galat["log_darurat.{$indeks}"] = 'Setiap item log_darurat harus berupa objek.';
                    continue;
                }

                $jalurAsal = sanitasiEnum($item['jalur_asal'] ?? '');
                if (!in_array($jalurAsal, JALUR_VALID, true)) {
                    $galat["log_darurat.{$indeks}.jalur_asal"] = 'jalur_asal harus UTARA, TIMUR, SELATAN, atau BARAT.';
                }

                $waktuDeteksi = validasiDesimal(
                    $item['waktu_deteksi_detik'] ?? ($item['waktu_deteksi'] ?? null),
                    0.0,
                    99999999.99
                );
                if ($waktuDeteksi === null) {
                    $galat["log_darurat.{$indeks}.waktu_deteksi_detik"] = 'waktu_deteksi_detik wajib berupa angka >= 0.';
                }

                $waktuRespon = validasiDesimal(
                    $item['waktu_respon_detik'] ?? ($item['waktu_respon'] ?? null),
                    0.0,
                    999999.99
                );
                if ($waktuRespon === null) {
                    $galat["log_darurat.{$indeks}.waktu_respon_detik"] = 'waktu_respon_detik wajib berupa angka >= 0.';
                }

                if ($jalurAsal !== '' && $waktuDeteksi !== null && $waktuRespon !== null) {
                    $logDaruratValid[] = [
                        'jalur_asal' => $jalurAsal,
                        'waktu_deteksi_detik' => $waktuDeteksi,
                        'waktu_respon_detik' => $waktuRespon,
                    ];
                }
            }
        }
    }

    if (array_key_exists('jumlah_darurat', $input) && $input['jumlah_darurat'] !== null && $input['jumlah_darurat'] !== '') {
        $jumlahDarurat = validasiBulat($input['jumlah_darurat'], 0);
        if ($jumlahDarurat === null) {
            $galat['jumlah_darurat'] = 'jumlah_darurat harus berupa bilangan bulat >= 0.';
        }
    } else {
        $jumlahDarurat = count($logDaruratValid);
    }

    $rataResponDarurat = null;
    if (array_key_exists('rata_respon_darurat', $input) && $input['rata_respon_darurat'] !== null && $input['rata_respon_darurat'] !== '') {
        $rataResponDarurat = validasiDesimal($input['rata_respon_darurat'], 0.0, 999999.99);
        if ($rataResponDarurat === null) {
            $galat['rata_respon_darurat'] = 'rata_respon_darurat harus null atau angka >= 0.';
        }
    } elseif ($logDaruratValid !== []) {
        $totalRespon = array_sum(array_column($logDaruratValid, 'waktu_respon_detik'));
        $rataResponDarurat = round($totalRespon / count($logDaruratValid), 2);
    }

    if ($galat !== []) {
        kirimJson(422, [
            'sukses' => false,
            'pesan' => 'Validasi data sesi simulasi gagal.',
            'errors' => $galat,
        ]);
    }

    $pdo->beginTransaction();

    try {
        $stmtSesi = $pdo->prepare('
            INSERT INTO sesi_simulasi (
                mode_kontrol,
                nama_skenario,
                laju_utara,
                laju_timur,
                laju_selatan,
                laju_barat,
                durasi_detik,
                total_kendaraan_selesai,
                rata_waktu_tunggu,
                rata_panjang_antrean,
                throughput_per_menit,
                jumlah_darurat,
                rata_respon_darurat
            ) VALUES (
                :mode_kontrol,
                :nama_skenario,
                :laju_utara,
                :laju_timur,
                :laju_selatan,
                :laju_barat,
                :durasi_detik,
                :total_kendaraan_selesai,
                :rata_waktu_tunggu,
                :rata_panjang_antrean,
                :throughput_per_menit,
                :jumlah_darurat,
                :rata_respon_darurat
            )
        ');

        $stmtSesi->bindValue(':mode_kontrol', $modeKontrol, PDO::PARAM_STR);
        $stmtSesi->bindValue(':nama_skenario', $namaSkenario, PDO::PARAM_STR);
        $stmtSesi->bindValue(':laju_utara', number_format($lajuValid['laju_utara'], 2, '.', ''), PDO::PARAM_STR);
        $stmtSesi->bindValue(':laju_timur', number_format($lajuValid['laju_timur'], 2, '.', ''), PDO::PARAM_STR);
        $stmtSesi->bindValue(':laju_selatan', number_format($lajuValid['laju_selatan'], 2, '.', ''), PDO::PARAM_STR);
        $stmtSesi->bindValue(':laju_barat', number_format($lajuValid['laju_barat'], 2, '.', ''), PDO::PARAM_STR);
        $stmtSesi->bindValue(':durasi_detik', number_format((float) $durasiDetik, 2, '.', ''), PDO::PARAM_STR);
        $stmtSesi->bindValue(':total_kendaraan_selesai', (int) $totalKendaraanSelesai, PDO::PARAM_INT);
        $stmtSesi->bindValue(':rata_waktu_tunggu', number_format((float) $rataWaktuTunggu, 2, '.', ''), PDO::PARAM_STR);
        $stmtSesi->bindValue(':rata_panjang_antrean', number_format((float) $rataPanjangAntrean, 2, '.', ''), PDO::PARAM_STR);
        $stmtSesi->bindValue(':throughput_per_menit', number_format((float) $throughputPerMenit, 2, '.', ''), PDO::PARAM_STR);
        $stmtSesi->bindValue(':jumlah_darurat', (int) $jumlahDarurat, PDO::PARAM_INT);
        if ($rataResponDarurat === null) {
            $stmtSesi->bindValue(':rata_respon_darurat', null, PDO::PARAM_NULL);
        } else {
            $stmtSesi->bindValue(':rata_respon_darurat', number_format($rataResponDarurat, 2, '.', ''), PDO::PARAM_STR);
        }
        $stmtSesi->execute();

        $sesiId = (int) $pdo->lastInsertId();

        if ($logDaruratValid !== []) {
            $stmtLog = $pdo->prepare('
                INSERT INTO log_darurat (
                    sesi_id,
                    jalur_asal,
                    waktu_deteksi_detik,
                    waktu_respon_detik
                ) VALUES (
                    :sesi_id,
                    :jalur_asal,
                    :waktu_deteksi_detik,
                    :waktu_respon_detik
                )
            ');

            foreach ($logDaruratValid as $log) {
                $stmtLog->execute([
                    ':sesi_id' => $sesiId,
                    ':jalur_asal' => $log['jalur_asal'],
                    ':waktu_deteksi_detik' => number_format($log['waktu_deteksi_detik'], 2, '.', ''),
                    ':waktu_respon_detik' => number_format($log['waktu_respon_detik'], 2, '.', ''),
                ]);
            }
        }

        $pdo->commit();

        $stmtAmbil = $pdo->prepare('
            SELECT
                id, mode_kontrol, nama_skenario,
                laju_utara, laju_timur, laju_selatan, laju_barat,
                durasi_detik, total_kendaraan_selesai,
                rata_waktu_tunggu, rata_panjang_antrean, throughput_per_menit,
                jumlah_darurat, rata_respon_darurat, created_at
            FROM sesi_simulasi
            WHERE id = :id
            LIMIT 1
        ');
        $stmtAmbil->execute([':id' => $sesiId]);
        $barisBaru = $stmtAmbil->fetch();
        $petaLog = ambilLogDaruratBySesiIds($pdo, [$sesiId]);

        kirimJson(201, [
            'sukses' => true,
            'pesan' => 'Sesi simulasi berhasil disimpan.',
            'data' => formatSesi($barisBaru, $petaLog[$sesiId] ?? []),
        ]);
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }
}

/**
 * Menangani permintaan DELETE /api/sesi.php.
 *
 * @param PDO $pdo
 * @return void
 */
function tanganiDelete(PDO $pdo): void
{
    $nilaiId = $_GET['id'] ?? null;

    if ($nilaiId === null) {
        $mentah = file_get_contents('php://input');
        if ($mentah !== false && trim($mentah) !== '') {
            try {
                $body = json_decode($mentah, true, 512, JSON_THROW_ON_ERROR);
                if (is_array($body) && array_key_exists('id', $body)) {
                    $nilaiId = $body['id'];
                }
            } catch (JsonException) {
                kirimJson(400, [
                    'sukses' => false,
                    'pesan' => 'Format JSON pada permintaan DELETE tidak valid.',
                ]);
            }
        }
    }

    $id = validasiIdPositif($nilaiId);
    if ($id === null) {
        kirimJson(400, [
            'sukses' => false,
            'pesan' => 'Parameter id wajib diisi dengan bilangan bulat positif.',
        ]);
    }

    $stmt = $pdo->prepare('DELETE FROM sesi_simulasi WHERE id = :id');
    $stmt->execute([':id' => $id]);

    if ($stmt->rowCount() === 0) {
        kirimJson(404, [
            'sukses' => false,
            'pesan' => "Sesi simulasi dengan id {$id} tidak ditemukan.",
        ]);
    }

    kirimJson(200, [
        'sukses' => true,
        'pesan' => "Sesi simulasi dengan id {$id} beserta log darurat terkait berhasil dihapus.",
        'data' => ['id' => $id],
    ]);
}

try {
    $metode = strtoupper($_SERVER['REQUEST_METHOD'] ?? '');

    if (!in_array($metode, ['GET', 'POST', 'DELETE'], true)) {
        header('Allow: GET, POST, DELETE, OPTIONS');
        kirimJson(405, [
            'sukses' => false,
            'pesan' => "Metode HTTP {$metode} tidak diizinkan.",
        ]);
    }

    $pdo = buatKoneksiPdo();

    match ($metode) {
        'GET' => tanganiGet($pdo),
        'POST' => tanganiPost($pdo),
        'DELETE' => tanganiDelete($pdo),
    };
} catch (PDOException $e) {
    error_log('[TrafficSense API PDOException] ' . $e->getMessage());
    kirimJson(500, [
        'sukses' => false,
        'pesan' => 'Terjadi kesalahan pada koneksi atau operasi database.',
        'detail' => $e->getMessage(),
    ]);
} catch (Throwable $e) {
    error_log('[TrafficSense API Error] ' . $e->getMessage());
    kirimJson(500, [
        'sukses' => false,
        'pesan' => 'Terjadi kesalahan internal pada server.',
    ]);
}