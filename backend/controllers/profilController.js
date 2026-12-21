const supabase = require('../config/supabase');
const { ErrorPermintaan, cekEmailKampus, cekTeks, kirimError } = require('../utils/validasi');

// Nomor HP Indonesia: 08xxxxxxxxx (boleh diketik +62 / 62 / pakai spasi atau strip)
function normalisasiHp(nomor) {
  const s = String(nomor || '').replace(/[\s.()-]/g, '').replace(/^(\+?62)/, '0');
  return /^08\d{8,11}$/.test(s) ? s : '';
}

function ambilEmail(nilai) {
  const email = String(nilai || '').trim().toLowerCase();
  const salah = cekEmailKampus(email);
  if (salah) throw new ErrorPermintaan(salah);
  return email;
}

// Ambil profil (nama & nomor WhatsApp) beberapa email sekaligus.
// Kalau tabel profil belum dibuat, hasilnya kosong supaya fitur lain tetap jalan.
async function ambilProfilBanyak(emails) {
  const daftar = [...new Set(emails.filter(Boolean).map((e) => String(e).toLowerCase()))];
  if (daftar.length === 0) return new Map();
  const { data, error } = await supabase
    .from('profil_pengguna')
    .select('email, nama, no_wa')
    .in('email', daftar);
  if (error) {
    console.error('Tabel profil_pengguna belum siap:', error.message);
    return new Map();
  }
  return new Map((data || []).map((p) => [p.email, p]));
}
exports.ambilProfilBanyak = ambilProfilBanyak;

exports.ambilProfil = async (req, res) => {
  try {
    const email = ambilEmail(req.query.email);
    const profil = (await ambilProfilBanyak([email])).get(email);
    res.status(200).json({ status: 'success', data: profil || { email, nama: '', no_wa: '' } });
  } catch (error) {
    kirimError(res, 'ambil profil', error);
  }
};

exports.simpanProfil = async (req, res) => {
  try {
    const b = req.body || {};
    const email = ambilEmail(b.email);
    const salahNama = cekTeks(b.nama, 'Nama', [2, 100]);
    if (salahNama) throw new ErrorPermintaan(salahNama);
    const no_wa = normalisasiHp(b.no_wa);
    if (!no_wa) throw new ErrorPermintaan('Nomor WhatsApp tidak valid, contoh: 0812-3456-7890.');

    const { data, error } = await supabase
      .from('profil_pengguna')
      .upsert({ email, nama: String(b.nama).trim(), no_wa, diperbarui: new Date().toISOString() })
      .select('email, nama, no_wa')
      .single();
    if (error) throw error;

    res.status(200).json({ status: 'success', data });
  } catch (error) {
    kirimError(res, 'simpan profil', error);
  }
};