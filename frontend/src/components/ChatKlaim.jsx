import { useEffect, useRef, useState } from "react";
import { Send, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useNotif } from "../context/NotifContext";
import { waktuWIB } from "../utils/validasi";

const MAKS_PESAN = 500;

function jam(iso) {
  const ms = Date.parse(iso || "");
  if (Number.isNaN(ms)) return "";
  const w = waktuWIB(ms);
  return w.tanggal === waktuWIB().tanggal ? w.jam : `${w.tanggal.slice(8, 10)}/${w.tanggal.slice(5, 7)} ${w.jam}`;
}

// Jendela chat penemu <-> pengklaim. Pesan dicek ulang tiap 4 detik selama terbuka.
export default function ChatKlaim({ idKlaim, lawan, barang, onClose }) {
  const { user } = useAuth();
  const { tandaiChatDibaca } = useNotif();
  const [pesan, setPesan] = useState([]);
  const [teks, setTeks] = useState("");
  const [error, setError] = useState("");
  const [memuat, setMemuat] = useState(true);
  const [mengirim, setMengirim] = useState(false);
  const bawah = useRef(null);

  const email = user?.email || "";
  const url = `/api/pesan?id_klaim=${encodeURIComponent(idKlaim)}&email=${encodeURIComponent(email)}`;

  useEffect(() => {
    let aktif = true;
    const muat = async () => {
      try {
        const res = await fetch(url);
        const json = await res.json();
        if (!res.ok) throw new Error(json.message || "Gagal memuat pesan.");
        if (!aktif) return;
        setPesan(json.data || []);
        setError("");
      } catch (err) {
        if (aktif) setError(err.message);
      } finally {
        if (aktif) setMemuat(false);
      }
    };
    muat();
    const jeda = setInterval(muat, 4000);
    return () => {
      aktif = false;
      clearInterval(jeda);
    };
  }, [url]);

  // Pesan terbaru dianggap sudah dibaca, dan layar digeser ke bawah
  const terakhir = pesan[pesan.length - 1];
  useEffect(() => {
    if (terakhir) tandaiChatDibaca(idKlaim, terakhir.dibuat);
    bawah.current?.scrollIntoView({ block: "end" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [terakhir?.id]);

  const kirim = async (e) => {
    e.preventDefault();
    const isi = teks.trim();
    if (!isi || mengirim) return;
    setMengirim(true);
    try {
      const res = await fetch("/api/pesan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id_klaim: idKlaim, email, isi }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || "Pesan gagal dikirim.");
      setPesan((p) => [...p, json.data]);
      setTeks("");
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setMengirim(false);
    }
  };

  return (
    <div className="modal-overlay chat-overlay" onClick={onClose}>
      <div className="modal chat-klaim" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <span className="modal-eyebrow">CHAT · {barang}</span>
            <h3>{lawan}</h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Tutup chat">
            <X size={18} />
          </button>
        </div>

        <div className="chat-isi">
          <p className="chat-info">
            Chat ini hanya bisa dibaca kamu dan {lawan}. Jangan bagikan password atau data pribadi
            yang tidak perlu. Serah terima sebaiknya di pos satpam atau tempat ramai.
          </p>
          {memuat && <p className="muted small">Memuat pesan...</p>}
          {!memuat && pesan.length === 0 && !error && (
            <p className="muted small chat-kosong">Belum ada pesan. Mulai dengan menyapa dan atur waktu serah terima.</p>
          )}
          {pesan.map((p) => (
            <div key={p.id} className={`chat-gelembung ${p.dari_saya ? "saya" : "lawan"}`}>
              <span>{p.isi}</span>
              <small>{jam(p.dibuat)}</small>
            </div>
          ))}
          <div ref={bawah} />
        </div>

        {error && <div className="ferror chat-error" role="alert">{error}</div>}

        <form className="chat-form" onSubmit={kirim}>
          <input
            className="finput-solo"
            value={teks}
            onChange={(e) => setTeks(e.target.value)}
            maxLength={MAKS_PESAN}
            placeholder="Tulis pesan..."
            aria-label="Tulis pesan"
          />
          <button type="submit" className="btn-save" disabled={!teks.trim() || mengirim} aria-label="Kirim pesan">
            <Send size={15} />
          </button>
        </form>
      </div>
    </div>
  );
}