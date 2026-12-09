/**
 * ApiService — Klien HTTP asinkron (fetch) ke endpoint REST api/sesi.php.
 * Tidak mengakses DOM.
 */
export class ApiService {
  #baseUrl;

  constructor(baseUrl = 'api/sesi.php') {
    this.#baseUrl = baseUrl;
  }

  async muatRiwayatDanKomparasi() {
    const res = await fetch(`${this.#baseUrl}`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.pesan || 'Gagal memuat riwayat dan komparasi.');
    }

    const json = await res.json();
    if (!json.sukses || !json.data) {
      throw new Error(json.pesan || 'Respons server tidak valid.');
    }

    return { komparasi: json.data.komparasi, riwayat: json.data.riwayat };
  }

  async simpanSesi(payloadSesi) {
    const res = await fetch(`${this.#baseUrl}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(payloadSesi),
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.sukses) {
      throw new Error(json.pesan || 'Gagal menyimpan sesi.');
    }

    return { sukses: true, pesan: json.pesan || 'Sesi berhasil disimpan.', data: json.data || null };
  }

  async hapusSesi(idSesi) {
    const res = await fetch(`${this.#baseUrl}?id=${encodeURIComponent(idSesi)}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.sukses) {
      throw new Error(json.pesan || 'Gagal menghapus sesi.');
    }

    return { sukses: true, pesan: json.pesan || 'Sesi berhasil dihapus.' };
  }
}

export default ApiService;
