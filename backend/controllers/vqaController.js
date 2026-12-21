const supabase = require('../config/supabase');
const { BATAS, ErrorPermintaan, bacaFoto, cekTeks, kirimError } = require('../utils/validasi');

const PYTHON_VQA_URL =
  process.env.PYTHON_VQA_URL ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}/api/vqa/py` : 'http://127.0.0.1:8000');

async function panggilPython(path, body, timeoutMs) {
  let pyRes;
  try {
    pyRes = await fetch(`${PYTHON_VQA_URL}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined,
    });
  } catch (err) {
    console.error('Layanan VQA tidak bisa dihubungi:', err.message);
    throw new ErrorPermintaan('Layanan AI sedang tidak tersedia. Coba lagi nanti.', 502);
  }
  if (pyRes.ok) return pyRes.json();

  const teks = await pyRes.text();
  console.error(`Layanan VQA error ${pyRes.status}:`, teks.slice(0, 500));
  if (pyRes.status === 400) {
    let detail;
    try { detail = JSON.parse(teks).detail; } catch { /* bukan JSON */ }
    throw new ErrorPermintaan(typeof detail === 'string' ? detail : 'Foto tidak bisa diproses.');
  }
  throw new ErrorPermintaan('Layanan AI gagal memproses permintaan. Coba lagi nanti.', 502);
}

exports.panggilPython = panggilPython;

exports.analyzeVqa = async (req, res) => {
  try {
    const { imageBase64, extraKeywords = [] } = req.body || {};
    if (!imageBase64) throw new ErrorPermintaan('Gambar wajib disertakan.');
    bacaFoto(imageBase64);
    if (!Array.isArray(extraKeywords) || extraKeywords.length > 10
      || extraKeywords.some((k) => typeof k !== 'string' || k.length > 50)) {
      throw new ErrorPermintaan('Kata kunci tambahan maksimal 10, masing-masing maksimal 50 karakter.');
    }

    // 1. Teruskan ke layanan Python VQA (main.py)
    const pyJson = await panggilPython('analyze', { imageBase64 });
    const hasil = pyJson.data;
    if (!hasil) throw new ErrorPermintaan('Layanan AI tidak mengembalikan hasil. Coba lagi.', 502);

    // 2. Ambil barang_temuan & laporan_kehilangan dari Supabase secara paralel
    const [resTemuan, resHilang] = await Promise.all([
      supabase
        .from('barang_temuan')
        .select('*')
        .neq('status_barang', 'DIAMBIL')
        .neq('status_barang', 'DIKEMBALIKAN')
        .order('created_at', { ascending: false }),
      supabase
        .from('laporan_kehilangan')
        .select('*')
        .eq('status_laporan', 'MENCARI')
        .order('created_at', { ascending: false }),
    ]);

    if (resTemuan.error) throw resTemuan.error;
    if (resHilang.error) throw resHilang.error;

    const semuaTemuan = resTemuan.data || [];
    const semuaHilang = resHilang.data || [];

    const rawKeywords = [
      hasil.kategori,
      hasil.warna,
      hasil.bahan,
      ...(Array.isArray(hasil.teks) ? hasil.teks : []),
      ...(Array.isArray(extraKeywords) ? extraKeywords : []),
    ]
      .filter((v) => v && v !== 'Lainnya' && v !== 'Tidak terdeteksi')
      .flatMap((v) => String(v).split(/[\s,/()-]+/))
      .map((k) => k.trim().toLowerCase())
      .filter((k) => k.length > 2);

    const keywords = [...new Set(rawKeywords)];

    // Kata dari kategori bernilai 2, kata lain (warna, bahan, teks) bernilai 1.
    // Barang baru ditampilkan kalau nilainya minimal 2, supaya satu kata kebetulan
    // (misalnya warna "putih") tidak dianggap cocok.
    const kataKategori = new Set(
      String(hasil.kategori || '').toLowerCase().split(/[\s,/()-]+/).filter((k) => k.length > 2)
    );
    const hitungNilai = (hay) => keywords.reduce(
      (n, kw) => (hay.includes(kw) ? n + (kataKategori.has(kw) ? 2 : 1) : n), 0
    );
    const skor = (nilai) => Math.min(95, 40 + nilai * 12);

    // Skor kecocokan dengan Barang Temuan
    const foundMatches = semuaTemuan
      .map((item) => {
        const hay = `${item.nama_barang || ''} ${item.kategori || ''} ${item.kategori_barang || ''} ${item.deskripsi_barang || ''} ${item.ciri_khusus || ''}`.toLowerCase();
        const hit = hitungNilai(hay);
        const score = skor(hit);
        return {
          id: item.id_temuan,
          type: 'found',
          title: item.nama_barang || item.kategori_barang || 'Barang Temuan',
          category: item.kategori || item.kategori_barang || '-',
          place: item.pos_penyimpanan || item.lokasi_ditemukan || 'Pos Satpam Kampus',
          description: item.deskripsi_barang || item.ciri_khusus || '-',
          date: item.tanggal_ditemukan || '-',
          image: item.foto_barang || '',
          score,
          hit,
        };
      })
      .filter((m) => m.hit >= 2)
      .sort((a, b) => b.hit - a.hit)
      .slice(0, 6);

    // Skor kecocokan dengan Laporan Kehilangan
    const lostMatches = semuaHilang
      .map((item) => {
        const hay = `${item.nama_barang || ''} ${item.kategori || ''} ${item.kategori_barang || ''} ${item.warna_barang || ''} ${item.deskripsi_ciri || ''} ${item.ciri_khusus || ''}`.toLowerCase();
        const hit = hitungNilai(hay);
        const score = skor(hit);
        return {
          id: item.id_laporan,
          type: 'lost',
          title: item.nama_barang || item.kategori_barang || 'Barang Hilang',
          category: item.kategori || item.kategori_barang || '-',
          color: item.warna_barang || '-',
          place: item.lokasi_hilang || '-',
          // Ciri khusus laporan kehilangan bersifat privat: dipakai untuk verifikasi klaim
          description: 'Ciri khusus disembunyikan untuk verifikasi pemilik.',
          date: item.tanggal_hilang || '-',
          image: item.foto_referensi || '',
          score,
          hit,
        };
      })
      .filter((m) => m.hit >= 2)
      .sort((a, b) => b.hit - a.hit)
      .slice(0, 6);

    // 3. Catat ke tabel vqa_log di Supabase
    await supabase.from('vqa_log').insert([{
      id_temuan: foundMatches[0]?.id || null,
      vqa_kategori: (hasil.kategori || 'Lainnya').slice(0, 100),
      vqa_warna: (hasil.warna || '-').slice(0, 100),
      vqa_ciri: `Bahan: ${hasil.bahan || '-'} | Teks: ${(hasil.teks || []).join(', ')}`,
      is_dikoreksi: false,
    }]);

    res.status(200).json({
      status: 'success',
      result: hasil,
      matches: foundMatches,
      lostMatches,
    });
  } catch (error) {
    kirimError(res, 'VQA analyze', error);
  }
};

exports.askVqa = async (req, res) => {
  try {
    const { imageBase64 } = req.body || {};
    if (!imageBase64) throw new ErrorPermintaan('Gambar wajib disertakan.');
    bacaFoto(imageBase64);
    const pesanSalah = cekTeks(req.body.question, 'Pertanyaan', BATAS.pertanyaan);
    if (pesanSalah) throw new ErrorPermintaan(pesanSalah);
    const question = req.body.question.trim();

    const pyJson = await panggilPython('ask', { imageBase64, question });

    // Simpan log tanya jawab ke vqa_log
    await supabase.from('vqa_log').insert([{
      vqa_kategori: 'Tanya Jawab VQA',
      vqa_ciri: `Tanya: ${question} | Jawab: ${pyJson.answer}`,
      pertanyaan: question,
      jawaban_ai: pyJson.answer,
      is_dikoreksi: false,
    }]);

    res.status(200).json({
      status: 'success',
      answer: pyJson.answer,
    });
  } catch (error) {
    kirimError(res, 'VQA ask', error);
  }
};