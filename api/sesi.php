<?php

declare(strict_types = 1);

header('Content-Type: application/json; charset=utf-8');

function response(int $http, array $body): void
{
    http_response_code($http);
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

$dsn = 'mysql:host=127.0.0.1;dbname=trafficsense;charset=utf8mb4';
$opts = [
    PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_EMULATE_PREPARES   => false,
];

$method = $_SERVER['REQUEST_METHOD'] ?? '';

$jenisMode = ['STATIS', 'RESPONSIF'];
$jenisPreset = ['SEPI', 'NORMAL', 'PADAT_ASIMETRIS', 'KUSTOM'];
$jenisJalur = ['UTARA', 'TIMUR', 'SELATAN', 'BARAT'];

function validEnum(string $nilai, array $izin): bool
{
    return in_array($nilai, $izin, true);
}

try {
    $pdo = new PDO($dsn, 'root', '', $opts);
} catch (Throwable $e) {
    response(500, ['sukses' => false, 'pesan' => 'Gagal menyambung ke database.', 'data' => null]);
}

if ($method === 'OPTIONS') {
    response(204, ['sukses' => true, 'pesan' => 'Preflight siap.', 'data' => null]);
}

if ($method === 'GET') {
    $stmt = $pdo->prepare('
        SELECT id, mode_pengendali, preset_kepadatan, spawn_rate_us, spawn_rate_tb,
               durasi_detik, awt_detik, throughput, jumlah_darurat,
               avg_respons_darurat, dibuat_pada
        FROM sesi_simulasi
        ORDER BY dibuat_pada DESC, id DESC
        LIMIT 10
    ');
    $stmt->execute();
    $baris = $stmt->fetchAll();

    $riwayat = [];
    foreach ($baris as $s) {
        $id = (int) $s['id'];
        $logStmt = $pdo->prepare('
            SELECT id, urutan, jalur_asal, waktu_deteksi_detik,
                   waktu_melintas_detik, durasi_respons_detik
            FROM log_darurat
            WHERE sesi_id = ?
            ORDER BY urutan ASC, id ASC
        ');
        $logStmt->execute([$id]);
        $log = [];
        foreach ($logStmt->fetchAll() as $l) {
            $log[] = [
                'id'                => (int) $l['id'],
                'urutan'            => (int) $l['urutan'],
                'jalur_asal'        => $l['jalur_asal'],
                'waktu_deteksi_detik'  => (int) $l['waktu_deteksi_detik'],
                'waktu_melintas_detik' => (int) $l['waktu_melintas_detik'],
                'durasi_respons_detik' => (float) $l['durasi_respons_detik'],
            ];
        }
        $riwayat[] = [
            'id'                   => (int) $s['id'],
            'mode_pengendali'      => $s['mode_pengendali'],
            'preset_kepadatan'     => $s['preset_kepadatan'],
            'spawn_rate_us'        => (float) $s['spawn_rate_us'],
            'spawn_rate_tb'        => (float) $s['spawn_rate_tb'],
            'durasi_detik'         => (int) $s['durasi_detik'],
            'awt_detik'            => (float) $s['awt_detik'],
            'throughput'           => (int) $s['throughput'],
            'jumlah_darurat'       => (int) $s['jumlah_darurat'],
            'avg_respons_darurat'  => $s['avg_respons_darurat'] === null ? null : (float) $s['avg_respons_darurat'],
            'dibuat_pada'          => $s['dibuat_pada'],
            'log_darurat'          => $log,
        ];
    }

    $komparasi = [];
    $selisih = null;
    foreach ($jenisMode as $mode) {
        $agg = $pdo->prepare('
            SELECT COUNT(*) AS jumlah_sesi,
                   AVG(awt_detik) AS rata_awt,
                   AVG(throughput) AS rata_throughput
            FROM sesi_simulasi
            WHERE mode_pengendali = ?
        ');
        $agg->execute([$mode]);
        $a = $agg->fetch();
        $komparasi[$mode] = [
            'jumlah_sesi'   => (int) $a['jumlah_sesi'],
            'rata_awt'      => $a['rata_awt'] === null ? null : (float) $a['rata_awt'],
            'rata_throughput'=> $a['rata_throughput'] === null ? null : (float) $a['rata_throughput'],
        ];
    }

    $awtStatis   = $komparasi['STATIS']['rata_awt'];
    $awtResponsif= $komparasi['RESPONSIF']['rata_awt'];
    if ($awtStatis !== null && $awtResponsif !== null && $awtStatis > 0) {
        $selisih = (float) round((($awtStatis - $awtResponsif) / $awtStatis) * 100.0, 2);
    }

    response(200, [
        'sukses' => true,
        'pesan'  => 'Riwayat sesi dan komparasi berhasil dimuat.',
        'data'   => [
            'komparasi' => [
                'STATIS'          => $komparasi['STATIS'],
                'RESPONSIF'       => $komparasi['RESPONSIF'],
                'selisih_awt_persen' => $selisih,
            ],
            'riwayat'   => $riwayat,
        ],
    ]);
}

if ($method === 'POST') {
    $json = file_get_contents('php://input');
    $data = json_decode($json, true);
    if ($data === null || !is_array($data)) {
        response(400, ['sukses' => false, 'pesan' => 'Body JSON tidak valid.', 'data' => null]);
    }

    $wajib = ['mode_pengendali', 'preset_kepadatan', 'spawn_rate_us', 'spawn_rate_tb',
              'durasi_detik', 'awt_detik', 'throughput', 'log_darurat'];
    foreach ($wajib as $k) {
        if (!array_key_exists($k, $data)) {
            response(400, ['sukses' => false, 'pesan' => 'Field wajib "' . $k . '" belum diisi.', 'data' => null]);
        }
    }

    if (!validEnum($data['mode_pengendali'], $jenisMode)) {
        response(400, ['sukses' => false, 'pesan' => 'Mode pengendali tidak valid.', 'data' => null]);
    }
    if (!validEnum($data['preset_kepadatan'], $jenisPreset)) {
        response(400, ['sukses' => false, 'pesan' => 'Preset kepadatan tidak valid.', 'data' => null]);
    }

    foreach ($data['log_darurat'] as $log) {
        if (!is_array($log) || !validEnum($log['jalur_asal'] ?? null, $jenisJalur)) {
            response(400, ['sukses' => false, 'pesan' => 'Jalur asal darurat tidak valid.', 'data' => null]);
        }
    }

    $throughput = (int) $data['throughput'];
    if ($throughput < 5) {
        response(422, ['sukses' => false, 'pesan' => 'Minimal 5 kendaraan melintas untuk menyimpan sesi.', 'data' => null]);
    }

    $jumlahDarurat = (int) count($data['log_darurat']);
    $avgRespons = null;
    if ($jumlahDarurat > 0) {
        $total = 0.0;
        foreach ($data['log_darurat'] as $log) {
            $total += (float) $log['durasi_respons_detik'];
        }
        $avgRespons = (float) round($total / $jumlahDarurat, 2);
    }

    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('
            INSERT INTO sesi_simulasi
            (mode_pengendali, preset_kepadatan, spawn_rate_us, spawn_rate_tb,
             durasi_detik, awt_detik, throughput, jumlah_darurat, avg_respons_darurat)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ');
        $stmt->execute([
            $data['mode_pengendali'],
            $data['preset_kepadatan'],
            (float) $data['spawn_rate_us'],
            (float) $data['spawn_rate_tb'],
            (int) $data['durasi_detik'],
            (float) $data['awt_detik'],
            $throughput,
            $jumlahDarurat,
            $avgRespons,
        ]);
        $sesiId = (int) $pdo->lastInsertId();

        $urutan = 0;
        $logStmt = $pdo->prepare('
            INSERT INTO log_darurat
            (sesi_id, urutan, jalur_asal, waktu_deteksi_detik,
             waktu_melintas_detik, durasi_respons_detik)
            VALUES (?, ?, ?, ?, ?, ?)
        ');
        foreach ($data['log_darurat'] as $log) {
            $urutan++;
            $logStmt->execute([
                $sesiId,
                $urutan,
                $log['jalur_asal'],
                (int) $log['waktu_deteksi_detik'],
                (int) $log['waktu_melintas_detik'],
                (float) $log['durasi_respons_detik'],
            ]);
        }

        $pdo->commit();
        response(201, [
            'sukses' => true,
            'pesan'  => 'Sesi simulasi berhasil disimpan.',
            'data'   => ['id' => $sesiId],
        ]);
    } catch (Throwable $e) {
        $pdo->rollBack();
        response(500, ['sukses' => false, 'pesan' => 'Gagal menyimpan sesi.', 'data' => null]);
    }
}

if ($method === 'DELETE') {
    $idRaw = $_GET['id'] ?? null;
    if ($idRaw === null || !preg_match('/^[1-9][0-9]*$/', (string) $idRaw)) {
        response(400, ['sukses' => false, 'pesan' => 'Parameter id harus bilangan bulat positif.', 'data' => null]);
    }

    $stmt = $pdo->prepare('DELETE FROM sesi_simulasi WHERE id = ?');
    $stmt->execute([(int) $idRaw]);

    if ($stmt->rowCount() === 0) {
        response(404, ['sukses' => false, 'pesan' => 'Sesi tidak ditemukan.', 'data' => null]);
    }

    response(200, ['sukses' => true, 'pesan' => 'Sesi berhasil dihapus.', 'data' => null]);
}

response(405, ['sukses' => false, 'pesan' => 'Metode HTTP tidak didukung.', 'data' => null]);
