const supabase = require('../config/supabase');
const { ErrorPermintaan, STATUS_SELESAI, cekEmailKampus, cekId, kirimError, validasiLaporan } = require('../utils/validasi');
const { panggilPython } = require('./vqaController');

// Foto temuan dicek AI: tolak kalau isinya orang atau hewan.
// Kalau layanan AI sedang bermasalah, laporan tetap boleh dikirim.
async function pastikanFotoBarang(imageBase64) {
  try {
    await panggilPython('analyze', { imageBase64 }, 25000);
  } catch (err) {
    if (err instanceof ErrorPermintaan && err.kode === 400) throw err;
    console.error('Cek foto AI dilewati:', err.message);
  }
}

// Upload foto yang sudah lolos bacaFoto() ke Supabase Storage bucket 'foto_barang'
async function uploadFotoKeStorage(foto, folderPrefix) {
  if (!foto) return null;

  const fileName = `${folderPrefix}/${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${foto.ext}`;

  const { error: uploadError } = await supabase.storage
    .from('foto_barang')
    .upload(fileName, foto.buffer, {
      contentType: foto.mime,
      upsert: false,
    });

  // Jangan lanjut menyimpan laporan seolah-olah fotonya berhasil masuk
  if (uploadError) {
    console.error('Gagal upload ke Storage:', uploadError.message);
    throw new ErrorPermintaan('Foto gagal diunggah, laporan belum tersimpan. Coba lagi.', 502);
  }

  const { data: publicData } = supabase.storage
    .from('foto_barang')
    .getPublicUrl(fileName);

  return publicData?.publicUrl || null;
}

exports.buatLaporan = async (req, res) => {
  try {
    const d = validasiLaporan(req.body);
    const { isLost } = d;
    const namaTabel = isLost ? 'laporan_kehilangan' : 'barang_temuan';
    const waktuTimestamp = `${d.date}T${d.time}:00`;

    if (!isLost) await pastikanFotoBarang(req.body.imageBase64);

    const uploadedUrl = await uploadFotoKeStorage(d.foto, isLost ? 'kehilangan' : 'temuan');

    const deskripsiLengkap = d.catatan
      ? `${d.description} (Catatan: ${d.catatan})`
      : d.description;

    const payload = isLost
      ? {
          nama_barang: d.title,
          kategori: d.category,
          kategori_barang: d.category,
          warna_barang: d.warna || 'Tidak disebutkan',
          ciri_khusus: deskripsiLengkap,
          deskripsi_ciri: deskripsiLengkap,
          lokasi_hilang: d.place,
          tanggal_hilang: d.date,
          waktu_hilang: waktuTimestamp,
          foto_referensi: uploadedUrl || 'https://placehold.co/600x400?text=Foto+Referensi',
          email_pelapor: d.reporterEmail,
          status_laporan: 'MENCARI',
        }
      : {
          nama_barang: d.title,
          kategori: d.category,
          kategori_barang: d.category,
          ciri_khusus: d.description,
          deskripsi_barang: d.description,
          lokasi_ditemukan: d.place,
          pos_penyimpanan: d.pickupAt,
          tanggal_ditemukan: d.date,
          waktu_ditemukan: waktuTimestamp,
          foto_barang: uploadedUrl,
          email_penemu: d.reporterEmail,
          status_barang: 'TERSEDIA', // langsung tampil, tanpa menunggu verifikasi admin
        };

    const { data, error } = await supabase
      .from(namaTabel)
      .insert([payload])
      .select()
      .single();

    if (error) throw error;
    res.status(201).json({ status: 'success', data });
  } catch (error) {
    kirimError(res, 'simpan laporan', error);
  }
};

exports.ambilLaporan = async (req, res) => {
  try {
    const [resTemuan, resHilang] = await Promise.all([
      supabase
        .from('barang_temuan')
        .select('*')
        .order('created_at', { ascending: false }),
      supabase
        .from('laporan_kehilangan')
        .select('*')
        .order('created_at', { ascending: false }),
    ]);

    if (resTemuan.error) throw resTemuan.error;
    if (resHilang.error) throw resHilang.error;

    // Barang yang sedang diklaim tidak ditampilkan di beranda (tetap ada di Daftar Temuan)
    const { data: klaimAktif } = await supabase
      .from('klaim_barang')
      .select('id_temuan')
      .in('status_klaim', ['DIAJUKAN', 'DIPROSES', 'DISETUJUI']);
    const sedangDiklaim = new Set((klaimAktif || []).map((k) => k.id_temuan));

    const formattedTemuan = (resTemuan.data || []).map((item) => ({
      id: item.id_temuan,
      type: 'found',
      category: (item.kategori || item.kategori_barang || 'LAINNYA').toUpperCase(),
      title: item.nama_barang || item.kategori_barang || 'Barang Temuan',
      color: item.warna_barang || '-',
      description: item.deskripsi_barang || item.ciri_khusus || '-',
      place: item.lokasi_ditemukan || '-',
      foundAt: item.lokasi_ditemukan || '-',
      pickupAt: item.pos_penyimpanan || 'Pos Satpam Induk',
      date: item.tanggal_ditemukan || '-',
      time: item.waktu_ditemukan ? String(item.waktu_ditemukan).slice(11, 16) : '-',
      image: item.foto_barang || '',
      reporterEmail: item.email_penemu || '-',
      adaKlaim: sedangDiklaim.has(item.id_temuan),
      // Data lama berstatus MENUNGGU_VERIFIKASI ditampilkan sebagai TERSEDIA.
      status: !item.status_barang || item.status_barang === 'MENUNGGU_VERIFIKASI' ? 'TERSEDIA' : item.status_barang,
      tone: STATUS_SELESAI.includes(item.status_barang) ? 'green' : 'yellow',
    }));

    const formattedHilang = (resHilang.data || []).map((item) => ({
      id: item.id_laporan,
      type: 'lost',
      category: (item.kategori || item.kategori_barang || 'LAINNYA').toUpperCase(),
      title: item.nama_barang || item.kategori_barang || 'Barang Hilang',
      color: item.warna_barang || '-',
      description: item.deskripsi_ciri || item.ciri_khusus || '-',
      place: item.lokasi_hilang || '-',
      foundAt: item.lokasi_hilang || '-',
      pickupAt: 'Menunggu Temuan',
      date: item.tanggal_hilang || '-',
      time: item.waktu_hilang ? String(item.waktu_hilang).slice(11, 16) : '-',
      image: item.foto_referensi || '',
      reporterEmail: item.email_pelapor || '-',
      status: item.status_laporan || 'MENCARI',
      tone: STATUS_SELESAI.includes(item.status_laporan) ? 'green' : 'yellow',
    }));

    res.status(200).json({
      status: 'success',
      data: [...formattedTemuan, ...formattedHilang],
    });
  } catch (error) {
    kirimError(res, 'ambil laporan', error);
  }
};

exports.ubahStatusLaporan = async (req, res) => {
  try {
    const { id } = req.params;
    const { type, email } = req.body || {};

    if (!cekId(id)) throw new ErrorPermintaan('ID laporan tidak valid.');
    if (type !== 'lost' && type !== 'found') throw new ErrorPermintaan('Jenis laporan harus "lost" atau "found".');
    const emailSalah = cekEmailKampus(email);
    if (emailSalah) throw new ErrorPermintaan(emailSalah);

    const isLost = type === 'lost';
    const namaTabel = isLost ? 'laporan_kehilangan' : 'barang_temuan';
    const kolomId = isLost ? 'id_laporan' : 'id_temuan';
    const kolomStatus = isLost ? 'status_laporan' : 'status_barang';
    const kolomEmail = isLost ? 'email_pelapor' : 'email_penemu';

    const { data: lama, error: cariError } = await supabase
      .from(namaTabel)
      .select('*')
      .eq(kolomId, id)
      .maybeSingle();
    if (cariError) throw cariError;
    if (!lama) throw new ErrorPermintaan('Laporan tidak ditemukan.', 404);
    if (String(lama[kolomEmail] || '').toLowerCase() !== email.trim().toLowerCase()) {
      throw new ErrorPermintaan('Hanya pelapor yang bisa mengubah status laporan ini.', 403);
    }
    if (STATUS_SELESAI.includes(lama[kolomStatus])) {
      throw new ErrorPermintaan('Laporan ini sudah selesai.', 409);
    }

    const { data, error } = await supabase
      .from(namaTabel)
      .update({ [kolomStatus]: isLost ? 'SELESAI' : 'DIAMBIL' })
      .eq(kolomId, id)
      .select()
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new ErrorPermintaan('Status gagal diubah. Periksa izin database.', 500);

    res.status(200).json({ status: 'success', data });
  } catch (error) {
    kirimError(res, 'update status', error);
  }
};