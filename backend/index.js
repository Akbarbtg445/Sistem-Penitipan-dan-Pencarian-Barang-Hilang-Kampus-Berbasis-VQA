const express = require('express');
const cors = require('cors');
require('dotenv').config();

const klaimRoutes = require('./routes/klaimRoutes');
const laporanRoutes = require('./routes/laporanRoutes');
const vqaRoutes = require('./routes/vqaRoutes');
const profilRoutes = require('./routes/profilRoutes');
const pesanRoutes = require('./routes/pesanRoutes');

const { ErrorPermintaan, kirimError } = require('./utils/validasi');

const app = express();

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

app.use('/api/klaim', klaimRoutes);
app.use('/api/laporan', laporanRoutes);
app.use('/api/vqa', vqaRoutes);
app.use('/api/profil', profilRoutes);
app.use('/api/pesan', pesanRoutes);

app.use('/api', (req, res) => {
  res.status(404).json({ status: 'error', message: 'Endpoint tidak ditemukan.' });
});

// JSON rusak atau body terlalu besar: balas JSON, bukan halaman HTML bawaan Express
app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') {
    return kirimError(res, 'body', new ErrorPermintaan('Ukuran data terlalu besar.', 413));
  }
  if (err.type === 'entity.parse.failed') {
    return kirimError(res, 'body', new ErrorPermintaan('Format data tidak valid.'));
  }
  return kirimError(res, 'server', err);
});

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`Server backend berjalan di http://localhost:${PORT}`);
  });
}

module.exports = app;