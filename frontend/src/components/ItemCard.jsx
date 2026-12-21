import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { MapPin, Building2, Clock, Package, X, Send, CheckCircle2 } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useNotif } from "../context/NotifContext";
import KontakOrang from "./KontakOrang";
import { BATAS, MASIH_DIBAWA, cekTeks } from "../utils/validasi";

export default function ItemCard({ item }) {
  const { user } = useAuth();
  const { klaimAktif, klaimPerBarang, muatKlaim } = useNotif();
  const [searchParams] = useSearchParams();
  const [lihatStatus, setLihatStatus] = useState(false);
  const [openClaim, setOpenClaim] = useState(false);
  const [bukti, setBukti] = useState("");
  const [loading, setLoading] = useState(false);
  const [claimed, setClaimed] = useState(false);
  const [error, setError] = useState("");

  const status = String(item.status || "").toUpperCase();
  const selesai = status === "DIKEMBALIKAN" || status === "DIAMBIL";
  const milikSendiri = !!user?.email && item.reporterEmail === user.email;
  const sudahKlaim = klaimAktif.has(item.id);
  const klaimku = klaimPerBarang.get(item.id);

  // Dibuka dari notifikasi klaim: langsung tampilkan status klaim barang ini
  const dariNotif = searchParams.get("klaim") === String(item.id);
  useEffect(() => {
    if (dariNotif && klaimku) setLihatStatus(true);
  }, [dariNotif, klaimku]);

  const handleClaim = async (e) => {
    e.preventDefault();
    const salah = cekTeks(bukti, "Bukti kepemilikan", BATAS.bukti);
    setError(salah);
    if (salah) return;
    try {
      setLoading(true);
      const res = await fetch("/api/klaim/ajukan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id_temuan: item.id,
          email_pengklaim: user?.email,
          nama_pengklaim: user?.name,
          bukti_kepemilikan: bukti.trim(),
        }),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.message || "Gagal mengajukan klaim");

      setClaimed(true);
      muatKlaim();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <article className="card">
        <div className="card-media">
          {item.image ? (
            <img src={item.image} alt={item.title} />
          ) : (
            <div className="card-placeholder">
              <Package size={40} />
            </div>
          )}
          <span className="tag tag-yellow">{selesai ? "Sudah Dikembalikan" : "Menunggu Pengambilan"}</span>
          {status === "TERVERIFIKASI" && <span className="tag tag-green">Terverifikasi Satpam</span>}
        </div>

        <div className="card-body">
          <div className="card-cat">{item.category}</div>
          <h3 className="card-title">{item.title}</h3>
          <p className="card-desc">{item.description}</p>

          <div className="card-info">
            <div>
              <MapPin size={13} /> Ditemukan di: <strong>{item.foundAt}</strong>
            </div>
            <div>
              <Building2 size={13} /> Diambil di: <strong>{item.pickupAt}</strong>
            </div>
          </div>

          <div className="card-foot">
            <span className="muted small">
              <Clock size={12} /> {item.time}
            </span>
            <button
              className="btn-primary btn-sm"
              disabled={(selesai && !klaimku) || milikSendiri}
              title={milikSendiri ? "Ini barang temuan yang kamu laporkan" : undefined}
              onClick={() => {
                if (klaimku) {
                  setLihatStatus(true);
                  return;
                }
                setClaimed(false);
                setBukti("");
                setError("");
                setOpenClaim(true);
              }}
            >
              {klaimku ? "Lihat Status Klaim" : "Klaim Barang"}
            </button>
          </div>
        </div>
      </article>

      {openClaim && (
        <div className="modal-overlay" onClick={() => !loading && setOpenClaim(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            {claimed ? (
              <div className="modal-done">
                <CheckCircle2 size={54} />
                <h3>Pengajuan Klaim Terkirim</h3>
                {item.pickupAt === MASIH_DIBAWA ? (
                  <p>
                    Bukti kepemilikan untuk <strong>{item.title}</strong> telah
                    dicatat. Barang ini masih dibawa penemunya. Tekan tombol{" "}
                    <strong>Lihat Status Klaim</strong> untuk menghubungi penemu lewat
                    WhatsApp atau email, lalu janjian serah terima dengan membawa KTM.
                  </p>
                ) : (
                  <p>
                    Bukti kepemilikan untuk <strong>{item.title}</strong> telah
                    dicatat. Silakan bawa KTM asli ke <strong>{item.pickupAt}</strong>{" "}
                    untuk verifikasi petugas.
                  </p>
                )}
                <p className="muted small">
                  Pastikan nomor WhatsApp-mu sudah diisi di <Link to="/profil">Profil</Link> supaya
                  penemu atau petugas bisa menghubungimu.
                </p>
                <button className="btn-primary" onClick={() => setOpenClaim(false)}>
                  Tutup
                </button>
              </div>
            ) : (
              <form noValidate onSubmit={handleClaim}>
                <div className="modal-head">
                  <div>
                    <span className="modal-eyebrow">VERIFIKASI KEPEMILIKAN</span>
                    <h3>Klaim: {item.title}</h3>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setOpenClaim(false)}
                    aria-label="Tutup"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="modal-body">
                  <p className="muted small" style={{ marginBottom: 12 }}>
                    Sebutkan ciri khusus tersembunyi, isi di dalam barang, atau bukti
                    kepemilikan yang hanya diketahui oleh pemilik asli.
                  </p>
                  <label className="flabel">
                    Bukti / Ciri Kepemilikan <span className="req">*</span>
                  </label>
                  <textarea
                    className="finput-solo"
                    rows={4}
                    required
                    maxLength={BATAS.bukti[1]}
                    aria-invalid={!!error}
                    value={bukti}
                    onChange={(e) => setBukti(e.target.value)}
                    placeholder="Contoh: Di dalam dompet terdapat KTM atas nama saya (NIM 2024...) dan stiker kecil di bagian dalam."
                  />
                  {error && <small className="ferror" role="alert">{error}</small>}
                </div>

                <div className="modal-foot">
                  <button
                    type="button"
                    className="btn-cancel"
                    onClick={() => setOpenClaim(false)}
                    disabled={loading}
                  >
                    Batal
                  </button>
                  <button type="submit" className="btn-save" disabled={loading}>
                    <Send size={15} /> {loading ? "Mengirim..." : "Ajukan Klaim"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {lihatStatus && klaimku && (
        <div className="modal-overlay" onClick={() => setLihatStatus(false)}>
          <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <span className="modal-eyebrow">STATUS KLAIM</span>
                <h3>{item.title}</h3>
              </div>
              <button type="button" className="icon-btn" onClick={() => setLihatStatus(false)} aria-label="Tutup">
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <p>
                Status klaimmu: <strong>{klaimku.barang_selesai && klaimku.status !== "DISETUJUI" ? "BARANG SUDAH DIAMBIL" : klaimku.status}</strong>
              </p>
              {klaimku.penemu ? (
                <>
                  <p className="muted small">
                    Barang ini masih dibawa penemunya. Hubungi penemu untuk janjian
                    bertemu, dan tunjukkan KTM saat serah terima.
                  </p>
                  <KontakOrang
                    peran="Penemu barang"
                    nama={klaimku.penemu.nama}
                    email={klaimku.penemu.email}
                    noWa={klaimku.penemu.no_wa}
                    barang={item.title}
                  />
                </>
              ) : (
                <p className="muted small">
                  Barang disimpan di <strong>{klaimku.lokasi_barang || item.pickupAt}</strong>. Bawa KTM asli
                  ke pos tersebut untuk verifikasi petugas.
                </p>
              )}
            </div>
            <div className="modal-foot">
              <button type="button" className="btn-cancel" onClick={() => setLihatStatus(false)}>Tutup</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}