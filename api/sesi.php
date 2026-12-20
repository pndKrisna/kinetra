<?php
/**
 * api/sesi.php - Endpoint REST API Riwayat Sesi Simulasi Kinetra v3.0
 *
 * Mendukung operasi:
 * - GET    : Ambil daftar riwayat sesi (ringan, tanpa tren_antrean) atau detail lengkap (?id=<id>)
 * - POST   : Simpan sesi simulasi baru beserta detail jalur, armada, tren antrean, dan log darurat secara atomik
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

const STRATEGI_RESPONSIF_VALID = [
    'SIKLUS',
    'BOBOT',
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

const JENIS_ARMADA_VALID = [
    'MOTOR',
    'MOBIL',
    'TRUK',
    'AMBULANS',
];

const BOBOT_SMP_DEFAULT = [
    'MOTOR' => 0.50,
    'MOBIL' => 1.00,
    'TRUK' => 2.50,
    'AMBULANS' => 1.00,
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
 * Membuat koneksi PDO ke database MySQL Kinetra.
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
    $dbname = getenv('DB_NAME') ?: 'kinetra';
    $user = getenv('DB_USER') ?: 'root';
    $pass = getenv('DB_PASS') !== false ? (string) getenv('DB_PASS') : '';

    $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4', $host, $port, $dbname);

    return new PDO($dsn, $user, $pass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
}

function sanitasiEnum(mixed $nilai): string
{
    if (!is_string($nilai)) {
        return '';
    }
    return strtoupper(trim($nilai));
}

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

function validasiDesimalOpsional(mixed $nilai, string $field, array &$galat, float $min = 0.0, ?float $maks = null): ?float
{
    if ($nilai === null || $nilai === '') {
        return null;
    }
    $valid = validasiDesimal($nilai, $min, $maks);
    if ($valid === null) {
        $galat[$field] = $maks !== null
            ? sprintf('%s harus null atau angka antara %.2f hingga %.2f.', $field, $min, $maks)
            : sprintf('%s harus null atau angka >= %.2f.', $field, $min);
    }
    return $valid;
}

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

function validasiBulatOpsional(mixed $nilai, string $field, array &$galat, int $min = 0, ?int $maks = null): ?int
{
    if ($nilai === null || $nilai === '') {
        return null;
    }
    $valid = validasiBulat($nilai, $min, $maks);
    if ($valid === null) {
        $galat[$field] = sprintf('%s harus null atau bilangan bulat >= %d.', $field, $min);
    }
    return $valid;
}

function formatLogDarurat(array $baris): array
{
    return [
        'id' => (int) $baris['id'],
        'sesi_id' => (int) $baris['sesi_id'],
        'jalur_asal' => (string) $baris['jalur_asal'],
        'waktu_deteksi_detik' => (float) $baris['waktu_deteksi_detik'],
        'waktu_respon_detik' => (float) $baris['waktu_respon_detik'],
        'durasi_hold_detik' => $baris['durasi_hold_detik'] === null ? null : (float) $baris['durasi_hold_detik'],
        'created_at' => (string) $baris['created_at'],
    ];
}

function formatDetailJalur(array $baris): array
{
    return [
        'jalur' => (string) $baris['jalur'],
        'laju_kedatangan' => (float) $baris['laju_kedatangan'],
        'durasi_hijau_statis' => $baris['durasi_hijau_statis'] === null ? null : (float) $baris['durasi_hijau_statis'],
        'durasi_kuning' => $baris['durasi_kuning'] === null ? null : (float) $baris['durasi_kuning'],
        'antrean_akhir_kend' => $baris['antrean_akhir_kend'] === null ? null : (int) $baris['antrean_akhir_kend'],
        'antrean_akhir_smp' => $baris['antrean_akhir_smp'] === null ? null : (float) $baris['antrean_akhir_smp'],
        'merah_jalan_akhir' => $baris['merah_jalan_akhir'] === null ? null : (float) $baris['merah_jalan_akhir'],
        'tunggu_rata_detik' => $baris['tunggu_rata_detik'] === null ? null : (float) $baris['tunggu_rata_detik'],
        'tunggu_maks_detik' => $baris['tunggu_maks_detik'] === null ? null : (float) $baris['tunggu_maks_detik'],
        'total_selesai' => $baris['total_selesai'] === null ? null : (int) $baris['total_selesai'],
    ];
}

/**
 * Memformat baris sesi_simulasi beserta agregat jalur & log darurat.
 * Untuk endpoint daftar riwayat ($detail === null), tren_antrean tidak disertakan agar ringan.
 */
function formatSesi(array $baris, array $daftarJalur = [], array $logDarurat = [], ?array $detail = null): array
{
    $lajuPerJalur = [
        'UTARA' => 0.0,
        'TIMUR' => 0.0,
        'SELATAN' => 0.0,
        'BARAT' => 0.0,
    ];
    foreach ($daftarJalur as $j) {
        $nama = strtoupper((string) ($j['jalur'] ?? ''));
        if (array_key_exists($nama, $lajuPerJalur)) {
            $lajuPerJalur[$nama] = (float) $j['laju_kedatangan'];
        }
    }

    $jumlahDarurat = count($logDarurat);
    $rataResponDarurat = null;
    $responTercepat = null;
    $responTerlama = null;
    $totalHoldCount = 0;
    $totalHoldDetik = 0.0;

    if ($jumlahDarurat > 0) {
        $daftarRespon = array_map(static fn(array $item): float => (float) $item['waktu_respon_detik'], $logDarurat);
        $rataResponDarurat = round(array_sum($daftarRespon) / $jumlahDarurat, 2);
        $responTercepat = round(min($daftarRespon), 2);
        $responTerlama = round(max($daftarRespon), 2);

        foreach ($logDarurat as $item) {
            if ($item['durasi_hold_detik'] !== null && (float) $item['durasi_hold_detik'] > 0) {
                $totalHoldCount += 1;
                $totalHoldDetik += (float) $item['durasi_hold_detik'];
            }
        }
        $totalHoldDetik = round($totalHoldDetik, 2);
    }

    $konfigEvent = null;
    if (isset($baris['konfigurasi_event']) && $baris['konfigurasi_event'] !== null && $baris['konfigurasi_event'] !== '') {
        $decoded = json_decode((string) $baris['konfigurasi_event'], true);
        $konfigEvent = json_last_error() === JSON_ERROR_NONE ? $decoded : null;
    }

    $durasiHijauStatisRingkas = null;
    $durasiHijauStatisSeragam = null;
    $durasiKuningRingkas = null;
    if (strtoupper((string) $baris['mode_kontrol']) === 'STATIS' && $daftarJalur !== []) {
        $nilaiHijau = [];
        $nilaiKuning = [];
        foreach ($daftarJalur as $j) {
            if (isset($j['durasi_hijau_statis']) && $j['durasi_hijau_statis'] !== null && is_numeric($j['durasi_hijau_statis'])) {
                $nilaiHijau[] = round((float) $j['durasi_hijau_statis'], 2);
            }
            if (isset($j['durasi_kuning']) && $j['durasi_kuning'] !== null && is_numeric($j['durasi_kuning'])) {
                $nilaiKuning[] = round((float) $j['durasi_kuning'], 2);
            }
        }
        if ($nilaiHijau !== []) {
            $unikHijau = array_values(array_unique($nilaiHijau, SORT_NUMERIC));
            $durasiHijauStatisSeragam = count($unikHijau) === 1;
            $durasiHijauStatisRingkas = $durasiHijauStatisSeragam ? $unikHijau[0] : null;
        }
        if ($nilaiKuning !== []) {
            $unikKuning = array_values(array_unique($nilaiKuning, SORT_NUMERIC));
            $durasiKuningRingkas = count($unikKuning) === 1 ? $unikKuning[0] : null;
        }
    }

    $hasil = [
        'id' => (int) $baris['id'],
        'mode_kontrol' => (string) $baris['mode_kontrol'],
        'strategi_responsif' => $baris['strategi_responsif'] === null ? null : (string) $baris['strategi_responsif'],
        'nama_skenario' => (string) $baris['nama_skenario'],
        'laju_utara' => $lajuPerJalur['UTARA'],
        'laju_timur' => $lajuPerJalur['TIMUR'],
        'laju_selatan' => $lajuPerJalur['SELATAN'],
        'laju_barat' => $lajuPerJalur['BARAT'],
        'durasi_detik' => (float) $baris['durasi_detik'],
        'konfigurasi_event' => $konfigEvent,
        'total_kendaraan_selesai' => (int) $baris['total_kendaraan_selesai'],
        'rata_waktu_tunggu' => (float) $baris['rata_waktu_tunggu'],
        'tunggu_terlama' => $baris['tunggu_terlama'] === null ? null : (float) $baris['tunggu_terlama'],
        'rata_panjang_antrean' => (float) $baris['rata_panjang_antrean'],
        'throughput_per_menit' => (float) $baris['throughput_per_menit'],
        'antrean_aktif_akhir' => $baris['antrean_aktif_akhir'] === null ? null : (int) $baris['antrean_aktif_akhir'],
        'antrean_aktif_smp_akhir' => $baris['antrean_aktif_smp_akhir'] === null ? null : (float) $baris['antrean_aktif_smp_akhir'],
        'puncak_antrean_kend' => $baris['puncak_antrean_kend'] === null ? null : (int) $baris['puncak_antrean_kend'],
        'puncak_antrean_smp' => $baris['puncak_antrean_smp'] === null ? null : (float) $baris['puncak_antrean_smp'],
        'hijau_terbuang_detik' => $baris['hijau_terbuang_detik'] === null ? null : (float) $baris['hijau_terbuang_detik'],
        'hijau_terbuang_persen' => $baris['hijau_terbuang_persen'] === null ? null : (float) $baris['hijau_terbuang_persen'],
        'jumlah_early_cutoff' => $baris['jumlah_early_cutoff'] === null ? null : (int) $baris['jumlah_early_cutoff'],
        'jumlah_starvation_guard' => $baris['jumlah_starvation_guard'] === null ? null : (int) $baris['jumlah_starvation_guard'],
        'jumlah_darurat' => $jumlahDarurat,
        'rata_respon_darurat' => $rataResponDarurat,
        'respon_tercepat_detik' => $responTercepat,
        'respon_terlama_detik' => $responTerlama,
        'total_hold_count' => $totalHoldCount,
        'total_hold_detik' => $totalHoldDetik,
        'durasi_hijau_statis' => $durasiHijauStatisRingkas,
        'durasi_hijau_statis_seragam' => $durasiHijauStatisSeragam,
        'durasi_kuning' => $durasiKuningRingkas,
        'created_at' => (string) $baris['created_at'],
        'log_darurat' => $logDarurat,
    ];

    if ($detail !== null) {
        $hasil['detail_jalur'] = array_map('formatDetailJalur', $daftarJalur);
        $hasil['komposisi_armada'] = $detail['komposisi_armada'] ?? [];
        $hasil['tren_antrean'] = $detail['tren_antrean'] ?? [];
    }

    return $hasil;
}

function ambilJalurBySesiIds(PDO $pdo, array $daftarSesiId): array
{
    if ($daftarSesiId === []) {
        return [];
    }

    $placeholder = implode(', ', array_fill(0, count($daftarSesiId), '?'));
    $sql = "
        SELECT
            sesi_id, jalur, laju_kedatangan, durasi_hijau_statis, durasi_kuning,
            antrean_akhir_kend, antrean_akhir_smp, merah_jalan_akhir,
            tunggu_rata_detik, tunggu_maks_detik, total_selesai
        FROM sesi_jalur
        WHERE sesi_id IN ({$placeholder})
        ORDER BY FIELD(jalur, 'UTARA', 'TIMUR', 'SELATAN', 'BARAT')
    ";

    $stmt = $pdo->prepare($sql);
    $stmt->execute(array_values($daftarSesiId));

    $peta = [];
    while ($baris = $stmt->fetch()) {
        $sesiId = (int) $baris['sesi_id'];
        $peta[$sesiId][] = $baris;
    }

    return $peta;
}

function ambilLogDaruratBySesiIds(PDO $pdo, array $daftarSesiId): array
{
    if ($daftarSesiId === []) {
        return [];
    }

    $placeholder = implode(', ', array_fill(0, count($daftarSesiId), '?'));
    $sql = "
        SELECT id, sesi_id, jalur_asal, waktu_deteksi_detik, waktu_respon_detik, durasi_hold_detik, created_at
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

function ambilArmadaBySesiId(PDO $pdo, int $sesiId): array
{
    $stmt = $pdo->prepare("
        SELECT jenis_kendaraan, jumlah_kendaraan, bobot_smp
        FROM sesi_armada
        WHERE sesi_id = :sesi_id
        ORDER BY FIELD(jenis_kendaraan, 'MOTOR', 'MOBIL', 'TRUK', 'AMBULANS')
    ");
    $stmt->execute([':sesi_id' => $sesiId]);
    $rows = $stmt->fetchAll();

    $totalUnit = 0;
    foreach ($rows as $r) {
        $totalUnit += (int) $r['jumlah_kendaraan'];
    }

    return array_map(static function (array $r) use ($totalUnit): array {
        $jenis = (string) $r['jenis_kendaraan'];
        $jumlah = (int) $r['jumlah_kendaraan'];
        $bobot = $r['bobot_smp'] === null ? (BOBOT_SMP_DEFAULT[$jenis] ?? 1.0) : (float) $r['bobot_smp'];
        return [
            'jenis_kendaraan' => $jenis,
            'jumlah_kendaraan' => $jumlah,
            'bobot_smp' => $bobot,
            'total_smp' => round($jumlah * $bobot, 2),
            'porsi_persen' => $totalUnit > 0 ? round(($jumlah / $totalUnit) * 100, 1) : 0.0,
        ];
    }, $rows);
}

function ambilTrenBySesiId(PDO $pdo, int $sesiId): array
{
    $stmt = $pdo->prepare('
        SELECT waktu_detik, antrean_smp, antrean_kend
        FROM sesi_tren_antrean
        WHERE sesi_id = :sesi_id
        ORDER BY waktu_detik ASC, id ASC
    ');
    $stmt->execute([':sesi_id' => $sesiId]);

    $hasil = [];
    while ($r = $stmt->fetch()) {
        $hasil[] = [
            'waktu_detik' => (float) $r['waktu_detik'],
            'antrean_smp' => (float) $r['antrean_smp'],
            'antrean_kend' => $r['antrean_kend'] === null ? null : (int) $r['antrean_kend'],
        ];
    }
    return $hasil;
}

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

const KOLOM_SESI_SELECT = '
    id, mode_kontrol, strategi_responsif, nama_skenario, durasi_detik, konfigurasi_event,
    total_kendaraan_selesai, rata_waktu_tunggu, tunggu_terlama, rata_panjang_antrean,
    throughput_per_menit, antrean_aktif_akhir, antrean_aktif_smp_akhir,
    puncak_antrean_kend, puncak_antrean_smp, hijau_terbuang_detik,
    hijau_terbuang_persen, jumlah_early_cutoff, jumlah_starvation_guard, created_at
';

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

        $stmt = $pdo->prepare('SELECT ' . KOLOM_SESI_SELECT . ' FROM sesi_simulasi WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $id]);
        $baris = $stmt->fetch();

        if ($baris === false) {
            kirimJson(404, [
                'sukses' => false,
                'pesan' => "Sesi simulasi dengan id {$id} tidak ditemukan.",
            ]);
        }

        $petaJalur = ambilJalurBySesiIds($pdo, [$id]);
        $petaLog = ambilLogDaruratBySesiIds($pdo, [$id]);
        $komposisiArmada = ambilArmadaBySesiId($pdo, $id);
        $trenAntrean = ambilTrenBySesiId($pdo, $id);

        kirimJson(200, [
            'sukses' => true,
            'data' => formatSesi(
                $baris,
                $petaJalur[$id] ?? [],
                $petaLog[$id] ?? [],
                [
                    'komposisi_armada' => $komposisiArmada,
                    'tren_antrean' => $trenAntrean,
                ]
            ),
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

    $sql = 'SELECT ' . KOLOM_SESI_SELECT . " FROM sesi_simulasi {$klausaWhere} ORDER BY created_at DESC, id DESC LIMIT :limit OFFSET :offset";

    $stmt = $pdo->prepare($sql);
    foreach ($parameter as $kunci => $nilai) {
        $stmt->bindValue($kunci, $nilai, PDO::PARAM_STR);
    }
    $stmt->bindValue(':limit', $limit, PDO::PARAM_INT);
    $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
    $stmt->execute();

    $daftarBaris = $stmt->fetchAll();
    $daftarIds = array_map(static fn(array $r): int => (int) $r['id'], $daftarBaris);
    $petaJalur = ambilJalurBySesiIds($pdo, $daftarIds);
    $petaLog = ambilLogDaruratBySesiIds($pdo, $daftarIds);

    $hasil = array_map(
        static fn(array $r): array => formatSesi(
            $r,
            $petaJalur[(int) $r['id']] ?? [],
            $petaLog[(int) $r['id']] ?? []
        ),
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

function bindNullableDecimal(PDOStatement $stmt, string $param, ?float $nilai): void
{
    if ($nilai === null) {
        $stmt->bindValue($param, null, PDO::PARAM_NULL);
    } else {
        $stmt->bindValue($param, number_format($nilai, 2, '.', ''), PDO::PARAM_STR);
    }
}

function bindNullableInt(PDOStatement $stmt, string $param, ?int $nilai): void
{
    if ($nilai === null) {
        $stmt->bindValue($param, null, PDO::PARAM_NULL);
    } else {
        $stmt->bindValue($param, $nilai, PDO::PARAM_INT);
    }
}

function tanganiPost(PDO $pdo): void
{
    $input = bacaBodyJson();
    $galat = [];

    $modeKontrol = sanitasiEnum($input['mode_kontrol'] ?? '');
    if (!in_array($modeKontrol, MODE_KONTROL_VALID, true)) {
        $galat['mode_kontrol'] = 'Wajib diisi dengan STATIS atau RESPONSIF.';
    }

    $strategiResponsif = null;
    $rawStrategi = $input['strategi_responsif'] ?? null;
    if ($modeKontrol === 'RESPONSIF') {
        if ($rawStrategi !== null && $rawStrategi !== '') {
            $kandidatStrategi = sanitasiEnum($rawStrategi);
            if (!in_array($kandidatStrategi, STRATEGI_RESPONSIF_VALID, true)) {
                $galat['strategi_responsif'] = 'strategi_responsif harus SIKLUS, BOBOT, atau null.';
            } else {
                $strategiResponsif = $kandidatStrategi;
            }
        }
    } elseif ($modeKontrol === 'STATIS' && $rawStrategi !== null &&
        (!is_string($rawStrategi) || trim($rawStrategi) !== '')) {
        $galat['strategi_responsif'] = 'strategi_responsif harus null untuk mode STATIS.';
    }

    $namaSkenario = sanitasiEnum($input['nama_skenario'] ?? ($input['skenario'] ?? ''));
    if (!in_array($namaSkenario, SKENARIO_VALID, true)) {
        $galat['nama_skenario'] = 'Wajib diisi dengan salah satu skenario valid: ' . implode(', ', SKENARIO_VALID) . '.';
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

    // Field opsional Tab 1 & Tab 2
    $tungguTerlama = validasiDesimalOpsional($input['tunggu_terlama'] ?? null, 'tunggu_terlama', $galat, 0.0, 999999.99);
    $antreanAktifAkhir = validasiBulatOpsional($input['antrean_aktif_akhir'] ?? null, 'antrean_aktif_akhir', $galat, 0);
    $antreanAktifSmpAkhir = validasiDesimalOpsional($input['antrean_aktif_smp_akhir'] ?? null, 'antrean_aktif_smp_akhir', $galat, 0.0, 999999.99);
    $puncakAntreanKend = validasiBulatOpsional($input['puncak_antrean_kend'] ?? null, 'puncak_antrean_kend', $galat, 0);
    $puncakAntreanSmp = validasiDesimalOpsional($input['puncak_antrean_smp'] ?? null, 'puncak_antrean_smp', $galat, 0.0, 999999.99);
    $hijauTerbuangDetik = validasiDesimalOpsional($input['hijau_terbuang_detik'] ?? null, 'hijau_terbuang_detik', $galat, 0.0, 99999999.99);
    $hijauTerbuangPersen = validasiDesimalOpsional($input['hijau_terbuang_persen'] ?? null, 'hijau_terbuang_persen', $galat, 0.0, 100.00);
    $jumlahEarlyCutoff = validasiBulatOpsional($input['jumlah_early_cutoff'] ?? null, 'jumlah_early_cutoff', $galat, 0);
    $jumlahStarvationGuard = validasiBulatOpsional($input['jumlah_starvation_guard'] ?? null, 'jumlah_starvation_guard', $galat, 0);

    $konfigurasiEventJson = null;
    if (array_key_exists('konfigurasi_event', $input) && $input['konfigurasi_event'] !== null) {
        if (!is_array($input['konfigurasi_event'])) {
            $galat['konfigurasi_event'] = 'konfigurasi_event harus null atau objek JSON.';
        } else {
            $konfigurasiEventJson = json_encode($input['konfigurasi_event'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        }
    }

    // Validasi 4 jalur (sesi_jalur)
    $lajuLenganNested = is_array($input['laju_lengan'] ?? null) ? $input['laju_lengan'] : [];
    $detailJalurInput = [];
    if (isset($input['detail_jalur']) && is_array($input['detail_jalur'])) {
        foreach ($input['detail_jalur'] as $k => $v) {
            if (is_array($v)) {
                $nama = sanitasiEnum($v['jalur'] ?? (is_string($k) ? $k : ''));
                if ($nama !== '') {
                    $detailJalurInput[$nama] = $v;
                }
            }
        }
    }

    $jalurValid = [];
    foreach (JALUR_VALID as $namaJalur) {
        $sumberJalur = $detailJalurInput[$namaJalur] ?? [];
        $kunciFlat = 'laju_' . strtolower($namaJalur);
        $rawLaju = $sumberJalur['laju_kedatangan']
            ?? $input[$kunciFlat]
            ?? $lajuLenganNested[$namaJalur]
            ?? null;

        $laju = validasiDesimal($rawLaju, LAJU_MIN, LAJU_MAKS);
        if ($laju === null) {
            $galat[$kunciFlat] = sprintf('Wajib berupa angka antara %.2f hingga %.2f.', LAJU_MIN, LAJU_MAKS);
            continue;
        }

        $jalurValid[$namaJalur] = [
            'jalur' => $namaJalur,
            'laju_kedatangan' => $laju,
            'durasi_hijau_statis' => validasiDesimalOpsional($sumberJalur['durasi_hijau_statis'] ?? null, "detail_jalur.{$namaJalur}.durasi_hijau_statis", $galat, 0.0, 9999.99),
            'durasi_kuning' => validasiDesimalOpsional($sumberJalur['durasi_kuning'] ?? null, "detail_jalur.{$namaJalur}.durasi_kuning", $galat, 0.0, 999.99),
            'antrean_akhir_kend' => validasiBulatOpsional($sumberJalur['antrean_akhir_kend'] ?? null, "detail_jalur.{$namaJalur}.antrean_akhir_kend", $galat, 0),
            'antrean_akhir_smp' => validasiDesimalOpsional($sumberJalur['antrean_akhir_smp'] ?? null, "detail_jalur.{$namaJalur}.antrean_akhir_smp", $galat, 0.0, 999999.99),
            'merah_jalan_akhir' => validasiDesimalOpsional($sumberJalur['merah_jalan_akhir'] ?? null, "detail_jalur.{$namaJalur}.merah_jalan_akhir", $galat, 0.0, 999999.99),
            'tunggu_rata_detik' => validasiDesimalOpsional($sumberJalur['tunggu_rata_detik'] ?? null, "detail_jalur.{$namaJalur}.tunggu_rata_detik", $galat, 0.0, 999999.99),
            'tunggu_maks_detik' => validasiDesimalOpsional($sumberJalur['tunggu_maks_detik'] ?? null, "detail_jalur.{$namaJalur}.tunggu_maks_detik", $galat, 0.0, 999999.99),
            'total_selesai' => validasiBulatOpsional($sumberJalur['total_selesai'] ?? null, "detail_jalur.{$namaJalur}.total_selesai", $galat, 0),
        ];
    }

    // Validasi komposisi armada (sesi_armada)
    $armadaInput = [];
    if (isset($input['komposisi_armada']) && is_array($input['komposisi_armada'])) {
        foreach ($input['komposisi_armada'] as $k => $v) {
            if (is_array($v)) {
                $jenis = sanitasiEnum($v['jenis_kendaraan'] ?? (is_string($k) ? $k : ''));
                if ($jenis !== '') {
                    $armadaInput[$jenis] = $v;
                }
            }
        }
    }

    $armadaValid = [];
    foreach (JENIS_ARMADA_VALID as $jenis) {
        $item = $armadaInput[$jenis] ?? [];
        $jumlah = validasiBulat($item['jumlah_kendaraan'] ?? 0, 0);
        if ($jumlah === null) {
            $galat["komposisi_armada.{$jenis}.jumlah_kendaraan"] = 'jumlah_kendaraan harus bilangan bulat >= 0.';
            continue;
        }
        $bobotDefault = BOBOT_SMP_DEFAULT[$jenis] ?? 1.00;
        $bobot = array_key_exists('bobot_smp', $item)
            ? validasiDesimalOpsional($item['bobot_smp'], "komposisi_armada.{$jenis}.bobot_smp", $galat, 0.0, 99.99)
            : $bobotDefault;

        $armadaValid[] = [
            'jenis_kendaraan' => $jenis,
            'jumlah_kendaraan' => $jumlah,
            'bobot_smp' => $bobot,
        ];
    }

    // Validasi tren antrean (sesi_tren_antrean, opsional)
    $trenValid = [];
    if (array_key_exists('tren_antrean', $input) && $input['tren_antrean'] !== null) {
        if (!is_array($input['tren_antrean']) || !array_is_list($input['tren_antrean'])) {
            $galat['tren_antrean'] = 'Field tren_antrean harus berupa array.';
        } else {
            foreach ($input['tren_antrean'] as $idx => $titik) {
                if (!is_array($titik)) {
                    $galat["tren_antrean.{$idx}"] = 'Setiap item tren_antrean harus berupa objek.';
                    continue;
                }
                $waktu = validasiDesimal($titik['waktu_detik'] ?? null, 0.0, 99999999.99);
                $smp = validasiDesimal($titik['antrean_smp'] ?? null, 0.0, 999999.99);
                $kend = validasiBulatOpsional($titik['antrean_kend'] ?? null, "tren_antrean.{$idx}.antrean_kend", $galat, 0);
                if ($waktu === null || $smp === null) {
                    $galat["tren_antrean.{$idx}"] = 'waktu_detik dan antrean_smp wajib berupa angka >= 0.';
                    continue;
                }
                $trenValid[] = [
                    'waktu_detik' => $waktu,
                    'antrean_smp' => $smp,
                    'antrean_kend' => $kend,
                ];
            }
        }
    }

    // Validasi log darurat (log_darurat, opsional)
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

                $durasiHold = validasiDesimalOpsional(
                    $item['durasi_hold_detik'] ?? null,
                    "log_darurat.{$indeks}.durasi_hold_detik",
                    $galat,
                    0.0,
                    999999.99
                );

                if ($jalurAsal !== '' && $waktuDeteksi !== null && $waktuRespon !== null) {
                    $logDaruratValid[] = [
                        'jalur_asal' => $jalurAsal,
                        'waktu_deteksi_detik' => $waktuDeteksi,
                        'waktu_respon_detik' => $waktuRespon,
                        'durasi_hold_detik' => $durasiHold,
                    ];
                }
            }
        }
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
                mode_kontrol, strategi_responsif, nama_skenario, durasi_detik, konfigurasi_event,
                total_kendaraan_selesai, rata_waktu_tunggu, tunggu_terlama, rata_panjang_antrean,
                throughput_per_menit, antrean_aktif_akhir, antrean_aktif_smp_akhir,
                puncak_antrean_kend, puncak_antrean_smp, hijau_terbuang_detik,
                hijau_terbuang_persen, jumlah_early_cutoff, jumlah_starvation_guard
            ) VALUES (
                :mode_kontrol, :strategi_responsif, :nama_skenario, :durasi_detik, :konfigurasi_event,
                :total_kendaraan_selesai, :rata_waktu_tunggu, :tunggu_terlama, :rata_panjang_antrean,
                :throughput_per_menit, :antrean_aktif_akhir, :antrean_aktif_smp_akhir,
                :puncak_antrean_kend, :puncak_antrean_smp, :hijau_terbuang_detik,
                :hijau_terbuang_persen, :jumlah_early_cutoff, :jumlah_starvation_guard
            )
        ');

        $stmtSesi->bindValue(':mode_kontrol', $modeKontrol, PDO::PARAM_STR);
        if ($strategiResponsif === null) {
            $stmtSesi->bindValue(':strategi_responsif', null, PDO::PARAM_NULL);
        } else {
            $stmtSesi->bindValue(':strategi_responsif', $strategiResponsif, PDO::PARAM_STR);
        }
        $stmtSesi->bindValue(':nama_skenario', $namaSkenario, PDO::PARAM_STR);
        $stmtSesi->bindValue(':durasi_detik', number_format((float) $durasiDetik, 2, '.', ''), PDO::PARAM_STR);
        if ($konfigurasiEventJson === null) {
            $stmtSesi->bindValue(':konfigurasi_event', null, PDO::PARAM_NULL);
        } else {
            $stmtSesi->bindValue(':konfigurasi_event', $konfigurasiEventJson, PDO::PARAM_STR);
        }
        $stmtSesi->bindValue(':total_kendaraan_selesai', (int) $totalKendaraanSelesai, PDO::PARAM_INT);
        $stmtSesi->bindValue(':rata_waktu_tunggu', number_format((float) $rataWaktuTunggu, 2, '.', ''), PDO::PARAM_STR);
        bindNullableDecimal($stmtSesi, ':tunggu_terlama', $tungguTerlama);
        $stmtSesi->bindValue(':rata_panjang_antrean', number_format((float) $rataPanjangAntrean, 2, '.', ''), PDO::PARAM_STR);
        $stmtSesi->bindValue(':throughput_per_menit', number_format((float) $throughputPerMenit, 2, '.', ''), PDO::PARAM_STR);
        bindNullableInt($stmtSesi, ':antrean_aktif_akhir', $antreanAktifAkhir);
        bindNullableDecimal($stmtSesi, ':antrean_aktif_smp_akhir', $antreanAktifSmpAkhir);
        bindNullableInt($stmtSesi, ':puncak_antrean_kend', $puncakAntreanKend);
        bindNullableDecimal($stmtSesi, ':puncak_antrean_smp', $puncakAntreanSmp);
        bindNullableDecimal($stmtSesi, ':hijau_terbuang_detik', $hijauTerbuangDetik);
        bindNullableDecimal($stmtSesi, ':hijau_terbuang_persen', $hijauTerbuangPersen);
        bindNullableInt($stmtSesi, ':jumlah_early_cutoff', $jumlahEarlyCutoff);
        bindNullableInt($stmtSesi, ':jumlah_starvation_guard', $jumlahStarvationGuard);
        $stmtSesi->execute();

        $sesiId = (int) $pdo->lastInsertId();

        // 2. sesi_jalur (4 baris)
        $stmtJalur = $pdo->prepare('
            INSERT INTO sesi_jalur (
                sesi_id, jalur, laju_kedatangan, durasi_hijau_statis, durasi_kuning,
                antrean_akhir_kend, antrean_akhir_smp, merah_jalan_akhir,
                tunggu_rata_detik, tunggu_maks_detik, total_selesai
            ) VALUES (
                :sesi_id, :jalur, :laju_kedatangan, :durasi_hijau_statis, :durasi_kuning,
                :antrean_akhir_kend, :antrean_akhir_smp, :merah_jalan_akhir,
                :tunggu_rata_detik, :tunggu_maks_detik, :total_selesai
            )
        ');
        foreach ($jalurValid as $j) {
            $stmtJalur->bindValue(':sesi_id', $sesiId, PDO::PARAM_INT);
            $stmtJalur->bindValue(':jalur', $j['jalur'], PDO::PARAM_STR);
            $stmtJalur->bindValue(':laju_kedatangan', number_format($j['laju_kedatangan'], 2, '.', ''), PDO::PARAM_STR);
            bindNullableDecimal($stmtJalur, ':durasi_hijau_statis', $j['durasi_hijau_statis']);
            bindNullableDecimal($stmtJalur, ':durasi_kuning', $j['durasi_kuning']);
            bindNullableInt($stmtJalur, ':antrean_akhir_kend', $j['antrean_akhir_kend']);
            bindNullableDecimal($stmtJalur, ':antrean_akhir_smp', $j['antrean_akhir_smp']);
            bindNullableDecimal($stmtJalur, ':merah_jalan_akhir', $j['merah_jalan_akhir']);
            bindNullableDecimal($stmtJalur, ':tunggu_rata_detik', $j['tunggu_rata_detik']);
            bindNullableDecimal($stmtJalur, ':tunggu_maks_detik', $j['tunggu_maks_detik']);
            bindNullableInt($stmtJalur, ':total_selesai', $j['total_selesai']);
            $stmtJalur->execute();
        }

        // 3. sesi_armada (4 baris)
        $stmtArmada = $pdo->prepare('
            INSERT INTO sesi_armada (sesi_id, jenis_kendaraan, jumlah_kendaraan, bobot_smp)
            VALUES (:sesi_id, :jenis_kendaraan, :jumlah_kendaraan, :bobot_smp)
        ');
        foreach ($armadaValid as $a) {
            $stmtArmada->bindValue(':sesi_id', $sesiId, PDO::PARAM_INT);
            $stmtArmada->bindValue(':jenis_kendaraan', $a['jenis_kendaraan'], PDO::PARAM_STR);
            $stmtArmada->bindValue(':jumlah_kendaraan', $a['jumlah_kendaraan'], PDO::PARAM_INT);
            bindNullableDecimal($stmtArmada, ':bobot_smp', $a['bobot_smp']);
            $stmtArmada->execute();
        }

        // 4. sesi_tren_antrean
        if ($trenValid !== []) {
            $stmtTren = $pdo->prepare('
                INSERT INTO sesi_tren_antrean (sesi_id, waktu_detik, antrean_smp, antrean_kend)
                VALUES (:sesi_id, :waktu_detik, :antrean_smp, :antrean_kend)
            ');
            foreach ($trenValid as $t) {
                $stmtTren->bindValue(':sesi_id', $sesiId, PDO::PARAM_INT);
                $stmtTren->bindValue(':waktu_detik', number_format($t['waktu_detik'], 2, '.', ''), PDO::PARAM_STR);
                $stmtTren->bindValue(':antrean_smp', number_format($t['antrean_smp'], 2, '.', ''), PDO::PARAM_STR);
                bindNullableInt($stmtTren, ':antrean_kend', $t['antrean_kend']);
                $stmtTren->execute();
            }
        }

        // 5. log_darurat
        if ($logDaruratValid !== []) {
            $stmtLog = $pdo->prepare('
                INSERT INTO log_darurat (
                    sesi_id, jalur_asal, waktu_deteksi_detik, waktu_respon_detik, durasi_hold_detik
                ) VALUES (
                    :sesi_id, :jalur_asal, :waktu_deteksi_detik, :waktu_respon_detik, :durasi_hold_detik
                )
            ');
            foreach ($logDaruratValid as $log) {
                $stmtLog->bindValue(':sesi_id', $sesiId, PDO::PARAM_INT);
                $stmtLog->bindValue(':jalur_asal', $log['jalur_asal'], PDO::PARAM_STR);
                $stmtLog->bindValue(':waktu_deteksi_detik', number_format($log['waktu_deteksi_detik'], 2, '.', ''), PDO::PARAM_STR);
                $stmtLog->bindValue(':waktu_respon_detik', number_format($log['waktu_respon_detik'], 2, '.', ''), PDO::PARAM_STR);
                bindNullableDecimal($stmtLog, ':durasi_hold_detik', $log['durasi_hold_detik']);
                $stmtLog->execute();
            }
        }

        $pdo->commit();

        $stmtAmbil = $pdo->prepare('SELECT ' . KOLOM_SESI_SELECT . ' FROM sesi_simulasi WHERE id = :id LIMIT 1');
        $stmtAmbil->execute([':id' => $sesiId]);
        $barisBaru = $stmtAmbil->fetch();
        $petaJalur = ambilJalurBySesiIds($pdo, [$sesiId]);
        $petaLog = ambilLogDaruratBySesiIds($pdo, [$sesiId]);

        kirimJson(201, [
            'sukses' => true,
            'pesan' => 'Sesi simulasi berhasil disimpan.',
            'data' => formatSesi($barisBaru, $petaJalur[$sesiId] ?? [], $petaLog[$sesiId] ?? []),
        ]);
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }
}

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
        'pesan' => "Sesi simulasi dengan id {$id} beserta seluruh data terkait berhasil dihapus.",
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
    error_log('[Kinetra API PDOException] ' . $e->getMessage());
    kirimJson(500, [
        'sukses' => false,
        'pesan' => 'Terjadi kesalahan pada koneksi atau operasi database.',
        'detail' => $e->getMessage(),
    ]);
} catch (Throwable $e) {
    error_log('[Kinetra API Error] ' . $e->getMessage());
    kirimJson(500, [
        'sukses' => false,
        'pesan' => 'Terjadi kesalahan internal pada server.',
    ]);
}
