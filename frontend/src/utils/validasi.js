// Aturan validasi form. Aturan yang sama dicek ulang di backend/utils/validasi.js;
// kalau mengubah angka atau daftar di sini, ubah juga di sana (dicek oleh `npm test` di backend).

export const KATEGORI = [
  "Botol & Tumbler",
  "Elektronik & Gadget",
  "Dompet & Kartu KTM",
  "Kunci & Kendaraan",
  "Pakaian & Tas",
  "Lainnya",
];

export const POS_SATPAM = [
  "Pos Satpam AR Fachruddin A (Lantai Dasar)",
  "Pos Satpam Siti Walidah (F6)",
  "Pos Satpam Perpustakaan & Pasca",
  "Pos Satpam Lapangan Bintang",
];

export const MASIH_DIBAWA = "Masih dibawa pelapor";

export const BATAS = {
  nama: [3, 100],
  ciri: [20, 1000],
  lokasi: [3, 255],
  catatan: [0, 500],
  bukti: [10, 1000],
  pertanyaan: [3, 300],
  hariMundur: 365,
};

export const TIPE_FOTO = ["image/jpeg", "image/png", "image/webp"];
export const ACCEPT_FOTO = TIPE_FOTO.join(",");
const MAKS_FOTO_MB = 10; // ukuran file asli; sebelum dikirim foto dikompres

// Kampus memakai WIB, jadi "hari ini" tidak ikut zona waktu perangkat.
export function waktuWIB(ms = Date.now()) {
  const iso = new Date(ms + 7 * 3600 * 1000).toISOString();
  return { tanggal: iso.slice(0, 10), jam: iso.slice(11, 16) };
}

export function mundurHari(tanggal, hari) {
  return new Date(Date.parse(`${tanggal}T00:00:00Z`) - hari * 86400000)
    .toISOString()
    .slice(0, 10);
}

export function cekTeks(nilai, label, [min, maks], wajib = true) {
  const s = typeof nilai === "string" ? nilai.trim() : "";
  if (!s) return wajib ? `${label} wajib diisi.` : "";
  if (s.length < min) return `${label} minimal ${min} karakter (sekarang ${s.length}).`;
  if (s.length > maks) return `${label} maksimal ${maks} karakter (sekarang ${s.length}).`;
  if (/(\p{L})\1{5,}|lorem ipsum|asdf|qwer|zxcv|hjkl|\p{L}{25,}/iu.test(s)) return `${label} belum jelas, tuliskan dengan kata-kata.`;
  if (wajib && (!/\p{L}/u.test(s) || /^(.)\1+$/iu.test(s.replace(/\s/g, "")))) {
    return `${label} belum jelas, tuliskan dengan kata-kata.`;
  }
  return "";
}

// Aplikasi ini khusus barang. Yang dicek kata pertama namanya, supaya "Dompet cowok" tetap boleh.
const BUKAN_BARANG = /^(?:(?:telah|ada|di ?temukan|menemukan|nemu|kehilangan|hilang|dicari|mencari|seorang|seekor|sebuah|se?sosok)\s+)*(?:manusia|orang|cowok?|cewek?|laki-laki|pria|wanita|perempuan|bayi|balita|anak (?:kecil|hilang|laki-laki|perempuan)|mahasiswa|mahasiswi|dosen|pacar|jodoh|mantan|teman|kucing|anjing|hewan)(?![\p{L}-])/iu;

export function cekNamaBarang(nama) {
  const salah = cekTeks(nama, "Nama barang", BATAS.nama);
  if (salah) return salah;
  if (BUKAN_BARANG.test(nama.trim())) {
    return "Laporan ini khusus barang. Untuk orang atau hewan, hubungi pos satpam terdekat.";
  }
  return "";
}

export function cekTanggal(tanggal, label, sekarang = Date.now()) {
  if (!tanggal) return `${label} wajib diisi.`;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(tanggal) ? new Date(`${tanggal}T00:00:00Z`) : null;
  if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== tanggal) {
    return `${label} tidak valid.`;
  }
  const hariIni = waktuWIB(sekarang).tanggal;
  if (tanggal > hariIni) return `${label} tidak boleh melebihi hari ini.`;
  if (tanggal < mundurHari(hariIni, BATAS.hariMundur)) {
    return `${label} maksimal ${BATAS.hariMundur} hari ke belakang.`;
  }
  return "";
}

export function cekEmailKampus(email) {
  const s = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!s) return "Email wajib diisi.";
  if (!/^[a-z0-9]+([._%+-][a-z0-9]+)*@([a-z0-9-]+\.)*umy\.ac\.id$/.test(s)) {
    return "Gunakan email kampus, contoh: nama@mail.umy.ac.id.";
  }
  return "";
}

// Hasil: 08xxxxxxxxxx, atau "" kalau bukan nomor HP Indonesia.
export function normalisasiHp(nomor) {
  const s = String(nomor || "").replace(/[\s.()-]/g, "").replace(/^(\+?62)/, "0");
  return /^08\d{8,11}$/.test(s) ? s : "";
}

export function cekHp(nomor) {
  if (!String(nomor || "").trim()) return "Nomor WhatsApp wajib diisi.";
  return normalisasiHp(nomor) ? "" : "Nomor WhatsApp tidak valid, contoh: 0812-3456-7890.";
}

export function cekFoto(file) {
  if (!TIPE_FOTO.includes(file?.type)) return `${file?.name || "File"}: format harus JPG, PNG, atau WEBP.`;
  if (file.size === 0) return `${file.name}: file kosong.`;
  if (file.size > MAKS_FOTO_MB * 1024 * 1024) return `${file.name}: ukuran maksimal ${MAKS_FOTO_MB} MB.`;
  return "";
}

export function cekRentang(rentang, tanggal, sekarang = Date.now()) {
  const s = String(rentang || "").trim();
  if (!s) return "Perkiraan rentang waktu wajib diisi.";
  const jam = "([01]?\\d|2[0-3])[.:]([0-5]\\d)";
  const m = s.match(new RegExp(`^${jam}(?:\\s*(?:-|–|s/d|sampai)\\s*${jam})?(?:\\s*WIB)?$`, "i"));
  if (!m) return "Tulis dengan format jam, contoh: 13.00 - 15.00.";
  const awal = Number(m[1]) * 60 + Number(m[2]);
  const akhir = m[3] === undefined ? awal : Number(m[3]) * 60 + Number(m[4]);
  if (akhir < awal) return "Jam akhir tidak boleh sebelum jam awal.";
  const kini = waktuWIB(sekarang);
  const [h, mnt] = kini.jam.split(":").map(Number);
  if (tanggal === kini.tanggal && akhir > h * 60 + mnt) {
    return "Rentang waktu hari ini tidak boleh melebihi jam saat ini.";
  }
  return "";
}

// Buang field yang tidak punya error
const ringkas = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v));

export function validasiKehilangan(f, sekarang = Date.now()) {
  return ringkas({
    nama: cekNamaBarang(f.nama),
    kategori: KATEGORI.includes(f.kategori) ? "" : "Pilih kategori yang tersedia.",
    ciri: cekTeks(f.ciri, "Ciri khusus", BATAS.ciri),
    lokasi: cekTeks(f.lokasi, "Lokasi", BATAS.lokasi),
    tglHilang: cekTanggal(f.tglHilang, "Tanggal", sekarang),
    rentang: cekRentang(f.rentang, f.tglHilang, sekarang),
    catatan: cekTeks(f.catatan, "Catatan", BATAS.catatan, false),
  });
}

export function validasiTemuan(f, jumlahFoto, sekarang = Date.now()) {
  const kini = waktuWIB(sekarang);
  let jam = "";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(f.jam)) jam = "Jam wajib diisi.";
  else if (f.tanggal === kini.tanggal && f.jam > kini.jam) jam = "Jam tidak boleh melebihi waktu saat ini.";

  return ringkas({
    foto: jumlahFoto > 0 ? "" : "Sertakan minimal 1 foto barang temuan.",
    nama: cekNamaBarang(f.nama),
    kategori: KATEGORI.includes(f.kategori) ? "" : "Pilih kategori yang tersedia.",
    deskripsi: cekTeks(f.deskripsi, "Ciri khusus", BATAS.ciri),
    area: f.area ? "" : "Pilih area ditemukannya barang.",
    detail: cekTeks(f.detail, "Lokasi", [f.area === "Lainnya" ? 3 : 0, 150], f.area === "Lainnya"),
    tanggal: cekTanggal(f.tanggal, "Tanggal", sekarang),
    jam,
    pos: f.penyerahan !== "satpam" || POS_SATPAM.includes(f.pos) ? "" : "Pilih pos satpam penerima.",
  });
}