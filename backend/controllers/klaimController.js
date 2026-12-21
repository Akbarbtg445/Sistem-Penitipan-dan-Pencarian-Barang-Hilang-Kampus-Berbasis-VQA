const supabase = require('../config/supabase');
const {
  ErrorPermintaan, STATUS_KLAIM, STATUS_SELESAI, cekId, kirimError, validasiKlaim,
} = require('../utils/validasi');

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