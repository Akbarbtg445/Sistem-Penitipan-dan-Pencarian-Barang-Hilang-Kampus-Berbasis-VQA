import { useState } from "react";
import { Link } from "react-router-dom";
import { Megaphone, Phone, MapPin, X } from "lucide-react";
import { POS_SATPAM } from "../utils/validasi";

export default function CtaBanner() {
  const [kontak, setKontak] = useState(false);

  return (
    <section className="cta">
      <div className="cta-left">
        <div className="cta-icon">
          <Megaphone size={22} />
        </div>
        <div>
          <h3>Menemukan barang milik teman di kampus?</h3>
          <p>
            Segera titipkan ke Pos Satpam gedung terdekat atau catat laporan
            melalui sistem ini agar mempermudah pemilik asli melacak barangnya.
          </p>
        </div>
      </div>
      <div className="cta-actions">
        <Link to="/lapor/temuan" className="btn-yellow">Laporkan Penemuan</Link>
        <button type="button" className="btn-ghost" onClick={() => setKontak(true)}>Kontak Pos Satpam</button>
      </div>

      {kontak && (
        <div className="modal-overlay" onClick={() => setKontak(false)}>
          <div className="modal kontak-satpam" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <span className="modal-eyebrow">KONTAK POS SATPAM</span>
                <h3>Hubungi petugas keamanan</h3>
              </div>
              <button type="button" className="icon-btn" onClick={() => setKontak(false)} aria-label="Tutup">
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <p className="muted small">Call Center Satpam UMY, ext. 110:</p>
              <a className="btn-save kontak-telp" href="tel:+62274387656,110">
                <Phone size={15} /> (0274) 387656 ext. 110
              </a>
              <p className="muted small" style={{ marginTop: 14 }}>Atau datang langsung ke pos terdekat:</p>
              <ul className="kontak-pos">
                {POS_SATPAM.map((pos) => (
                  <li key={pos}><MapPin size={14} /> {pos}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}