const supabase = require('../config/supabase');
const { ErrorPermintaan, cekEmailKampus, kirimError } = require('../utils/validasi');

// Chat antara penemu barang dan orang yang mengklaim, di dalam SITIPU.
// Email dan nomor masing-masing tidak pernah dikirim ke lawan bicara.

const MAKS_PESAN = 500;

function ambilEmail(nilai) {
  const email = String(nilai || '').trim().toLowerCase();
  const salah = cekEmailKampus(email);
  if (salah) throw new ErrorPermintaan(salah);
  return email;
}

function ambilIdKlaim(nilai) {
  const id = String(nilai ?? '').trim();
  if (!/^[\w-]{1,64}$/.test(id)) throw new ErrorPermintaan('ID klaim tidak valid.');
  return id;
}

// Nama tampilan dari email kampus, misalnya budi.santoso.ft24@... -> "Budi Santoso"
function namaDariEmail(email) {
  const bagian = String(email || '').split('@')[0].split(/[._-]+/).filter((k) => k && !/\d/.test(k));
  const nama = bagian.map((k) => k[0].toUpperCase() + k.slice(1)).join(' ');
  return nama || 'Pengguna SITIPU';
}
exports.namaDariEmail = namaDariEmail;

// Hanya pengklaim dan penemu barang yang boleh membaca / menulis chat klaim ini
async function cekAkses(idKlaim, email) {
  const { data: klaim, error } = await supabase
    .from('klaim_barang')
    .select('id_klaim, id_temuan, email_pengklaim')
    .eq('id_klaim', idKlaim)
    .maybeSingle();
  if (error) throw error;
  if (!klaim) throw new ErrorPermintaan('Klaim tidak ditemukan.', 404);

  const { data: barang, error: e2 } = await supabase
    .from('barang_temuan')
    .select('email_penemu')
    .eq('id_temuan', klaim.id_temuan)
    .maybeSingle();
  if (e2) throw e2;

  const penemu = String(barang?.email_penemu || '').toLowerCase();
  const pengklaim = String(klaim.email_pengklaim || '').toLowerCase();
  if (email !== penemu && email !== pengklaim) {
    throw new ErrorPermintaan('Kamu tidak terlibat dalam klaim ini.', 403);
  }
}

const rapikan = (email) => (p) => ({
  id: p.id,
  dari_saya: p.pengirim === email,
  isi: p.isi,
  dibuat: p.dibuat,
});

exports.ambilPesan = async (req, res) => {
  try {
    const email = ambilEmail(req.query.email);
    const idKlaim = ambilIdKlaim(req.query.id_klaim);
    await cekAkses(idKlaim, email);

    const { data, error } = await supabase
      .from('pesan_klaim')
      .select('id, pengirim, isi, dibuat')
      .eq('id_klaim', idKlaim)
      .order('dibuat', { ascending: true });
    if (error) throw error;

    const urut = [...(data || [])].sort((a, b) => String(a.dibuat).localeCompare(String(b.dibuat)));
    res.status(200).json({ status: 'success', data: urut.map(rapikan(email)) });
  } catch (error) {
    kirimError(res, 'ambil pesan', error);
  }
};

exports.kirimPesan = async (req, res) => {
  try {
    const b = req.body || {};
    const email = ambilEmail(b.email);
    const idKlaim = ambilIdKlaim(b.id_klaim);
    const isi = String(b.isi || '').trim();
    if (!isi) throw new ErrorPermintaan('Pesan tidak boleh kosong.');
    if (isi.length > MAKS_PESAN) throw new ErrorPermintaan(`Pesan maksimal ${MAKS_PESAN} karakter.`);
    await cekAkses(idKlaim, email);

    const { data, error } = await supabase
      .from('pesan_klaim')
      .insert({ id_klaim: idKlaim, pengirim: email, isi, dibuat: new Date().toISOString() })
      .select('id, pengirim, isi, dibuat')
      .single();
    if (error) throw error;

    res.status(201).json({ status: 'success', data: rapikan(email)(data) });
  } catch (error) {
    kirimError(res, 'kirim pesan', error);
  }
};

// Pesan terakhir tiap klaim, untuk notifikasi. Tabel belum dibuat = dianggap kosong.
exports.pesanTerakhir = async (idKlaimList) => {
  const ids = [...new Set(idKlaimList.map(String))];
  if (ids.length === 0) return new Map();
  const { data, error } = await supabase
    .from('pesan_klaim')
    .select('id_klaim, pengirim, isi, dibuat')
    .in('id_klaim', ids);
  if (error) {
    console.error('Tabel pesan_klaim belum siap:', error.message);
    return new Map();
  }
  const terakhir = new Map();
  (data || []).forEach((p) => {
    const lama = terakhir.get(String(p.id_klaim));
    if (!lama || String(p.dibuat) > String(lama.dibuat)) terakhir.set(String(p.id_klaim), p);
  });
  return terakhir;
};