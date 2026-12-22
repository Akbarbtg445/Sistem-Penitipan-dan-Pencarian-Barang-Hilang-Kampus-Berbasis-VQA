const supabase = require('../config/supabase');
const {
  ErrorPermintaan, STATUS_KLAIM, STATUS_SELESAI, cekEmailKampus, cekId, kirimError, validasiKlaim,
} = require('../utils/validasi');
const { ambilProfilBanyak } = require('./profilController');
const { namaDariEmail, pesanTerakhir } = require('./pesanController');

async function ambilBarang(id_temuan) {
  const { data, error } = await supabase
    .from('barang_temuan')
    .select('id_temuan, status_barang, email_penemu')
    .eq('id_temuan', id_temuan)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new ErrorPermintaan('Barang temuan tidak ditemukan.', 404);
  if (STATUS_SELESAI.includes(data.status_barang)) {
    throw new ErrorPermintaan('Barang ini sudah dikembalikan kepada pemiliknya.', 409);
  }
  return data;
}

// Mengajukan klaim barang temuan
exports.ajukanKlaim = async (req, res) => {
  try {
    const klaim = validasiKlaim(req.body);
    const barang = await ambilBarang(klaim.id_temuan);
    if (String(barang.email_penemu || '').toLowerCase() === klaim.email_pengklaim) {
      throw new ErrorPermintaan('Kamu yang melaporkan temuan ini, jadi tidak bisa mengklaimnya.', 409);
    }

    const { data: klaimLama, error: cekError } = await supabase
      .from('klaim_barang')
      .select('id_klaim')
      .eq('id_temuan', klaim.id_temuan)
      .eq('email_pengklaim', klaim.email_pengklaim)
      .eq('status_klaim', 'DIAJUKAN')
      .limit(1);
    if (cekError) throw cekError;
    if (klaimLama.length > 0) {
      throw new ErrorPermintaan('Kamu sudah mengajukan klaim untuk barang ini. Tunggu verifikasi petugas.', 409);
    }

    const { data, error } = await supabase
      .from('klaim_barang')
      .insert([{ ...klaim, status_klaim: 'DIAJUKAN' }])
      .select()
      .single();

    if (error) throw error;

    res.status(201).json({
      status: 'success',
      message: 'Klaim berhasil diajukan, menunggu verifikasi satpam.',
      data,
    });
  } catch (error) {
    kirimError(res, 'ajukan klaim', error);
  }
};

// Klaim yang berkaitan dengan satu akun, dipakai untuk notifikasi:
// - masuk: klaim orang lain atas barang temuan yang dilaporkan akun ini
// - keluar: klaim yang diajukan akun ini
exports.klaimSaya = async (req, res) => {
  try {
    const email = String(req.query.email || '').trim().toLowerCase();
    const salah = cekEmailKampus(email);
    if (salah) throw new ErrorPermintaan(salah);

    const { data: temuanSaya, error: e1 } = await supabase
      .from('barang_temuan')
      .select('id_temuan, nama_barang, status_barang')
      .eq('email_penemu', email);
    if (e1) throw e1;

    const idSaya = (temuanSaya || []).map((b) => b.id_temuan);
    const [resMasuk, resKeluar] = await Promise.all([
      idSaya.length
        ? supabase.from('klaim_barang').select('*').in('id_temuan', idSaya)
        : Promise.resolve({ data: [], error: null }),
      supabase.from('klaim_barang').select('*').eq('email_pengklaim', email),
    ]);
    if (resMasuk.error) throw resMasuk.error;
    if (resKeluar.error) throw resKeluar.error;

    // Nama barang untuk klaim yang diajukan akun ini
    const idLain = [...new Set((resKeluar.data || []).map((k) => k.id_temuan))];
    const { data: barangLain, error: e2 } = idLain.length
      ? await supabase
        .from('barang_temuan')
        .select('id_temuan, nama_barang, status_barang, email_penemu, pos_penyimpanan')
        .in('id_temuan', idLain)
      : { data: [], error: null };
    if (e2) throw e2;

    const barang = new Map([...(temuanSaya || []), ...(barangLain || [])].map((b) => [b.id_temuan, b]));
    const klaimMasuk = (resMasuk.data || []).filter((k) => k.email_pengklaim !== email);
    const profil = await ambilProfilBanyak((barangLain || []).map((b) => b.email_penemu));
    const pesan = await pesanTerakhir([...klaimMasuk, ...(resKeluar.data || [])].map((k) => k.id_klaim));
    const ringkasPesan = (k) => {
      const p = pesan.get(String(k.id_klaim));
      return p ? { dari_saya: p.pengirim === email, isi: p.isi, dibuat: p.dibuat } : null;
    };

    const rapikan = (k) => ({
      id_klaim: k.id_klaim,
      id_temuan: k.id_temuan,
      nama_barang: barang.get(k.id_temuan)?.nama_barang || 'Barang temuan',
      barang_selesai: STATUS_SELESAI.includes(barang.get(k.id_temuan)?.status_barang),
      nama_pengklaim: k.nama_pengklaim || 'Seseorang',
      status: k.status_klaim,
      waktu: k.created_at || k.tanggal_klaim || k.waktu_klaim || null,
    });

    res.status(200).json({
      status: 'success',
      data: {
        // Penemu melihat nama & bukti dari orang yang mengklaim barangnya.
        // Email dan nomor WhatsApp tidak dikirim: komunikasi lewat chat SITIPU.
        masuk: klaimMasuk.map((k) => ({
          ...rapikan(k),
          bukti_kepemilikan: k.bukti_kepemilikan || '',
          pesan_terakhir: ringkasPesan(k),
        })),
        // Pengklaim melihat nama penemu (tanpa kontak pribadi) dan lokasi barang
        keluar: (resKeluar.data || []).map((k) => {
          const b = barang.get(k.id_temuan) || {};
          const emailPenemu = String(b.email_penemu || '').toLowerCase();
          return {
            ...rapikan(k),
            lokasi_barang: b.pos_penyimpanan || '',
            nama_penemu: profil.get(emailPenemu)?.nama || namaDariEmail(emailPenemu),
            pesan_terakhir: ringkasPesan(k),
          };
        }),
      },
    });
  } catch (error) {
    kirimError(res, 'ambil klaim saya', error);
  }
};

// Satpam memverifikasi dan mencatat riwayat serah terima
exports.verifikasiKlaim = async (req, res) => {
  try {
    const { id_klaim } = req.params;
    const { status_klaim, id_petugas } = req.body || {};

    if (!cekId(id_klaim)) throw new ErrorPermintaan('ID klaim tidak valid.');
    if (!STATUS_KLAIM.includes(status_klaim)) {
      throw new ErrorPermintaan(`Status klaim harus salah satu dari: ${STATUS_KLAIM.join(', ')}.`);
    }
    if (id_petugas && !cekId(id_petugas)) throw new ErrorPermintaan('ID petugas tidak valid.');

    const { data: klaim, error: cariError } = await supabase
      .from('klaim_barang')
      .select('*')
      .eq('id_klaim', id_klaim)
      .maybeSingle();
    if (cariError) throw cariError;
    if (!klaim) throw new ErrorPermintaan('Klaim tidak ditemukan.', 404);
    if (klaim.status_klaim !== 'DIAJUKAN') {
      throw new ErrorPermintaan(`Klaim ini sudah diproses (${klaim.status_klaim}).`, 409);
    }
    if (status_klaim === 'DISETUJUI') await ambilBarang(klaim.id_temuan);

    // Syarat DIAJUKAN diulang di sini supaya dua petugas tidak memproses klaim yang sama
    const { data: klaimUpdate, error: klaimError } = await supabase
      .from('klaim_barang')
      .update({ status_klaim })
      .eq('id_klaim', id_klaim)
      .eq('status_klaim', 'DIAJUKAN')
      .select()
      .maybeSingle();
    if (klaimError) throw klaimError;
    if (!klaimUpdate) throw new ErrorPermintaan('Klaim ini baru saja diproses petugas lain.', 409);

    if (status_klaim === 'DISETUJUI') {
      const { id_temuan, id_pengklaim } = klaimUpdate;

      const { error: riwayatError } = await supabase.from('riwayat_serah_terima').insert([{
        id_temuan,
        id_penerima: id_pengklaim || null,
        id_petugas: id_petugas || null,
        tanggal_serah_terima: new Date().toISOString(),
      }]);
      if (riwayatError) throw riwayatError;

      const { error: barangError } = await supabase
        .from('barang_temuan')
        .update({ status_barang: 'DIKEMBALIKAN' })
        .eq('id_temuan', id_temuan);
      if (barangError) throw barangError;
    }

    res.status(200).json({
      status: 'success',
      message: `Klaim berhasil diproses dengan status: ${status_klaim}`,
    });
  } catch (error) {
    kirimError(res, 'verifikasi klaim', error);
  }
};