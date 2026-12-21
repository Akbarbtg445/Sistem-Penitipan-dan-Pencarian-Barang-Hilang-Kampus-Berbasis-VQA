import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { X, CheckCircle2, Send, Pencil } from "lucide-react";
import { useReports } from "../context/ReportsContext";
import { useAuth } from "../context/AuthContext";

function fileToBase64(file, maxSize = 1024, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxSize || height > maxSize) {
          if (width > height) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          } else {
            width = Math.round((width * maxSize) / height);
            height = maxSize;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d").drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function PreviewModal({ title, rows, files = [], report, onClose }) {
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const { addReport } = useReports();
  const { user } = useAuth();
  const [error, setError] = useState("");
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);

  const send = async () => {
    try {
      setLoading(true);
      setError("");
      let imageBase64 = null;
      if (files.length > 0) {
        imageBase64 = await fileToBase64(files[0]);
      }

      await addReport({
        ...report,
        reporterEmail: user?.email,
        imageBase64,
      });
      setSent(true);
    } catch (err) {
      setError(err.message || "Laporan gagal dikirim. Coba lagi.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={sent ? undefined : onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        {sent ? (
          <div className="modal-done">
            <CheckCircle2 size={54} />
            <h3>Laporan Berhasil Dikirim</h3>
            <p>
              Terima kasih. Laporanmu sudah tersimpan dan langsung tampil di
              web, jadi bisa segera dilihat oleh pengguna lain.
            </p>
            <button className="btn-primary" onClick={() => navigate("/riwayat")}>
              Lihat Riwayat Laporan
            </button>
          </div>
        ) : (
          <>
            <div className="modal-head">
              <div>
                <span className="modal-eyebrow">PRATINJAU</span>
                <h3>{title}</h3>
              </div>
              <button className="icon-btn" onClick={onClose} aria-label="Tutup">
                <X size={18} />
              </button>
            </div>

            <div className="modal-body">
              <p className="muted small">
                Periksa kembali data di bawah sebelum laporan dikirim.
              </p>

              {urls.length > 0 && (
                <div className="modal-photos">
                  {urls.map((u, i) => (
                    <img key={u} src={u} alt={`Foto ${i + 1}`} />
                  ))}
                </div>
              )}

              <dl className="modal-rows">
                {rows.map(({ label, value }) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value || "-"}</dd>
                  </div>
                ))}
              </dl>
              {error && <div className="form-error" role="alert">{error}</div>}
            </div>

            <div className="modal-foot">
              <button className="btn-cancel" onClick={onClose} disabled={loading}>
                <Pencil size={14} /> Kembali &amp; Ubah
              </button>
              <button className="btn-save" onClick={send} disabled={loading}>
                <Send size={15} /> {loading ? "Mengunggah & Menyimpan..." : "Kirim Laporan"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}