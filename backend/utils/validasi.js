// Validasi sisi server. Validasi di frontend bisa dilewati (Postman, curl, devtools),
// jadi semua data dari klien dicek ulang di sini sebelum menyentuh database.
// Angka dan daftar harus sama dengan frontend/src/utils/validasi.js (dicek oleh `npm test`).

const KATEGORI = [
    'Botol & Tumbler',
    'Elektronik & Gadget',
    'Dompet & Kartu KTM',
    'Kunci & Kendaraan',
    'Pakaian & Tas',
    'Lainnya',
  ];
  
  const POS_SATPAM = [
    'Pos Satpam AR Fachruddin A (Lantai Dasar)',
    'Pos Satpam Siti Walidah (F6)',
    'Pos Satpam Perpustakaan & Pasca',
    'Pos Satpam Lapangan Bintang',
  ];
  
  const MASIH_DIBAWA = 'Masih dibawa pelapor';
  
  const BATAS = {
    nama: [3, 100],
    ciri: [20, 1000],
    lokasi: [3, 255],
    catatan: [0, 500],
    bukti: [10, 1000],
    pertanyaan: [3, 300],
    hariMundur: 365,
  };
  
  const MAKS_FOTO_BYTE = 4 * 1024 * 1024;
  const STATUS_KLAIM = ['DISETUJUI', 'DITOLAK'];
  const STATUS_SELESAI = ['DIKEMBALIKAN', 'DIAMBIL', 'DITEMUKAN'];
  const STATUS_LAPORAN = { lost: ['MENCARI', 'DITEMUKAN'], found: ['DIAMBIL'] };
  
  // Error yang pesannya aman dan memang ditujukan untuk pengguna
  class ErrorPermintaan extends Error {
    constructor(pesan, kode = 400, errors) {
      super(pesan);
      this.kode = kode;
      this.errors = errors;
    }
  }
  
  // Satu pintu untuk membalas error. Detail error internal cukup di log server.
  function kirimError(res, konteks, error) {
    if (error instanceof ErrorPermintaan) {
      return res.status(error.kode).json({ status: 'error', message: error.message, errors: error.errors });
    }
    console.error(`Error ${konteks}:`, error?.message || error);
    return res.status(500).json({ status: 'error', message: 'Terjadi kesalahan di server. Coba lagi beberapa saat.' });
  }
  
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const cekUuid = (v) => typeof v === 'string' && UUID.test(v);
  const cekId = (v) => cekUuid(v) || /^[1-9]\d{0,17}$/.test(String(v ?? ''));
  
  const rapikan = (v) => (typeof v === 'string' ? v.trim() : '');
  
  function cekTeks(nilai, label, [min, maks], wajib = true) {
    if (nilai !== undefined && nilai !== null && typeof nilai !== 'string') return `${label} harus berupa teks.`;
    const s = rapikan(nilai);
    if (!s) return wajib ? `${label} wajib diisi.` : '';
    if (s.length < min) return `${label} minimal ${min} karakter (sekarang ${s.length}).`;
    if (s.length > maks) return `${label} maksimal ${maks} karakter (sekarang ${s.length}).`;
    if (/(\p{L})\1{5,}|lorem ipsum/iu.test(s)) return `${label} belum jelas, tuliskan dengan kata-kata.`;
    if (wajib && (!/\p{L}/u.test(s) || /^(.)\1+$/iu.test(s.replace(/\s/g, '')))) {
      return `${label} belum jelas, tuliskan dengan kata-kata.`;
    }
    return '';
  }
  
  function cekEmailKampus(email) {
    const s = rapikan(email).toLowerCase();
    if (!s) return 'Email wajib diisi.';
    if (s.length > 254 || !/^[a-z0-9]+([._%+-][a-z0-9]+)*@([a-z0-9-]+\.)*umy\.ac\.id$/.test(s)) {
      return 'Gunakan email kampus, contoh: nama@mail.umy.ac.id.';
    }
    return '';
  }
  
  // Aplikasi ini khusus barang. Yang dicek kata pertama namanya, supaya "Dompet cowok" tetap boleh.
const BUKAN_BARANG = /^(?:(?:telah|ada|di ?temukan|menemukan|nemu|kehilangan|hilang|dicari|mencari|seorang|seekor|sebuah|se?sosok)\s+)*(?:manusia|orang|cowok?|cewek?|laki-laki|pria|wanita|perempuan|bayi|balita|anak (?:kecil|hilang|laki-laki|perempuan)|mahasiswa|mahasiswi|dosen|pacar|jodoh|mantan|teman|kucing|anjing|hewan)(?![\p{L}-])/iu;

function cekNamaBarang(nama) {
  const salah = cekTeks(nama, 'Nama barang', BATAS.nama);
  if (salah) return salah;
  if (BUKAN_BARANG.test(nama.trim())) {
    return 'Nama barang tidak valid.';
  }
  return '';
}
  function cekTanggal(tanggal, label, sekarang = Date.now()) {
    if (!tanggal) return `${label} wajib diisi.`;
    const d = /^\d{4}-\d{2}-\d{2}$/.test(tanggal) ? new Date(`${tanggal}T00:00:00Z`) : null;
    if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== tanggal) {
      return `${label} tidak valid.`;
    }
    const hariIni = new Date(sekarang + 7 * 3600 * 1000).toISOString().slice(0, 10); // WIB
    if (tanggal > hariIni) return `${label} tidak boleh melebihi hari ini.`;
    const batas = new Date(Date.parse(`${hariIni}T00:00:00Z`) - BATAS.hariMundur * 86400000);
    if (d < batas) return `${label} maksimal ${BATAS.hariMundur} hari ke belakang.`;
    return '';
  }
  
  // Cek isi file (magic bytes), bukan cuma label "data:image/..." yang bisa dipalsukan.
  function bacaFoto(dataUrl) {
    const m = typeof dataUrl === 'string'
      && dataUrl.slice(0, 40).match(/^data:image\/(?:jpeg|jpg|png|webp);base64,/);
    if (!m) throw new ErrorPermintaan('Foto harus berformat JPG, PNG, atau WEBP.');
  
    const b64 = dataUrl.slice(m[0].length);
    if (b64.length * 0.75 > MAKS_FOTO_BYTE) throw new ErrorPermintaan('Ukuran foto maksimal 4 MB.', 413);
  
    const buffer = Buffer.from(b64, 'base64');
    let ext = null;
    if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) ext = 'jpeg';
    else if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) ext = 'png';
    else if (buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') ext = 'webp';
    if (!ext) throw new ErrorPermintaan('Isi file bukan foto JPG, PNG, atau WEBP yang valid.');
  
    return { buffer, ext, mime: `image/${ext}` };
  }
  
  function lemparJikaAda(errors) {
    const isi = Object.fromEntries(Object.entries(errors).filter(([, v]) => v));
    const pesan = Object.values(isi);
    if (pesan.length) throw new ErrorPermintaan(pesan.join(' '), 400, isi);
  }
  
  // Mengembalikan data laporan yang sudah bersih, atau melempar ErrorPermintaan.
  function validasiLaporan(body, sekarang = Date.now()) {
    const b = body || {};
    if (b.type !== 'lost' && b.type !== 'found') {
      throw new ErrorPermintaan('Jenis laporan harus "lost" atau "found".');
    }
    const isLost = b.type === 'lost';
    const warna = b.warna || b.color;
  
    let time = '';
    const adaJam = b.time !== undefined && b.time !== null && b.time !== '';
    if (adaJam || !isLost) {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.time)) time = 'Jam harus berformat JJ:MM.';
    }
    const date = cekTanggal(b.date, 'Tanggal', sekarang);
    // Toleransi 5 menit untuk jam perangkat yang sedikit meleset
    if (!date && !time && adaJam && Date.parse(`${b.date}T${b.time}:00+07:00`) > sekarang + 5 * 60 * 1000) {
      time = 'Tanggal dan waktu kejadian tidak boleh melebihi waktu saat ini.';
    }
  
    lemparJikaAda({
      title: cekNamaBarang(b.title),
      category: KATEGORI.includes(b.category) ? '' : 'Kategori tidak tersedia.',
      description: cekTeks(b.description, 'Ciri khusus', BATAS.ciri),
      place: cekTeks(b.place, 'Lokasi', BATAS.lokasi),
      warna: cekTeks(warna, 'Warna', [0, 50], false),
      catatan: cekTeks(b.catatan, 'Catatan', BATAS.catatan, false),
      pickupAt: isLost || [...POS_SATPAM, MASIH_DIBAWA].includes(b.pickupAt) ? '' : 'Pos penyimpanan tidak tersedia.',
      reporterEmail: cekEmailKampus(b.reporterEmail),
      imageBase64: !isLost && !b.imageBase64 ? 'Foto barang temuan wajib disertakan.' : '',
      date,
      time,
    });
  
    return {
      isLost,
      title: rapikan(b.title),
      category: b.category,
      description: rapikan(b.description),
      place: rapikan(b.place),
      warna: rapikan(warna),
      catatan: rapikan(b.catatan),
      pickupAt: b.pickupAt,
      reporterEmail: rapikan(b.reporterEmail).toLowerCase(),
      date: b.date,
      time: b.time || '00:00',
      foto: b.imageBase64 ? bacaFoto(b.imageBase64) : null,
    };
  }
  
  function validasiKlaim(body) {
    const b = body || {};
    lemparJikaAda({
      id_temuan: cekUuid(b.id_temuan) ? '' : 'ID barang temuan tidak valid.',
      email_pengklaim: cekEmailKampus(b.email_pengklaim),
      nama_pengklaim: cekTeks(b.nama_pengklaim, 'Nama pengklaim', [2, 100]),
      bukti_kepemilikan: cekTeks(b.bukti_kepemilikan, 'Bukti kepemilikan', BATAS.bukti),
    });
    return {
      id_temuan: b.id_temuan,
      id_pengklaim: cekUuid(b.id_pengklaim) ? b.id_pengklaim : null,
      email_pengklaim: rapikan(b.email_pengklaim).toLowerCase(),
      nama_pengklaim: rapikan(b.nama_pengklaim),
      bukti_kepemilikan: rapikan(b.bukti_kepemilikan),
    };
  }
  
  module.exports = {
    KATEGORI, POS_SATPAM, MASIH_DIBAWA, BATAS, STATUS_KLAIM, STATUS_SELESAI, STATUS_LAPORAN,
    ErrorPermintaan, kirimError, cekId, cekTeks, cekEmailKampus, cekTanggal, bacaFoto,
    validasiLaporan, validasiKlaim,
  };