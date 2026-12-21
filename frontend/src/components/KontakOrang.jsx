import { Mail, MessageCircle, UserRound } from "lucide-react";

// Ubah 08xxxx menjadi 628xxxx untuk link wa.me
function linkWa(noWa, pesan) {
  const nomor = String(noWa || "").replace(/\D/g, "").replace(/^0/, "62");
  return `https://wa.me/${nomor}?text=${encodeURIComponent(pesan)}`;
}

// Kartu kontak singkat: nama, email, dan tombol WhatsApp / Email
export default function KontakOrang({ peran, nama, email, noWa, barang }) {
  const pesan = `Halo${nama ? ` ${nama}` : ""}, saya menghubungi dari SITIPU UMY soal barang "${barang}".`;
  return (
    <div className="kontak-orang">
      <div className="kontak-orang-head">
        <span className="kontak-orang-ikon"><UserRound size={16} /></span>
        <div>
          <span className="muted small">{peran}</span>
          <strong>{nama || email}</strong>
          {nama && <span className="muted small">{email}</span>}
        </div>
      </div>
      <div className="kontak-orang-aksi">
        {noWa ? (
          <a className="btn-save" href={linkWa(noWa, pesan)} target="_blank" rel="noreferrer">
            <MessageCircle size={15} /> WhatsApp
          </a>
        ) : (
          <span className="muted small">Belum mengisi nomor WhatsApp.</span>
        )}
        <a className="btn-cancel" href={`mailto:${email}?subject=${encodeURIComponent(`Barang ${barang} (SITIPU UMY)`)}&body=${encodeURIComponent(pesan)}`}>
          <Mail size={15} /> Email
        </a>
      </div>
    </div>
  );
}