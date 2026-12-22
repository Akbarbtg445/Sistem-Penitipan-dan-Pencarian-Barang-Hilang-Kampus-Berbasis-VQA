import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Home, Phone, Mail, Check, Pencil, Lock, ShieldCheck,
  ArrowRight, Headset, FileText, LogOut,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useReports } from "../context/ReportsContext";
import { cekEmailKampus, cekHp, normalisasiHp } from "../utils/validasi";
import "../styles/profile.css";

export default function Profile() {
  const { user, logout } = useAuth();
  const { laporanSaya: reports } = useReports();
  const navigate = useNavigate();

  // Nomor WhatsApp disimpan di database (tabel profil_pengguna) supaya bisa dilihat
  // penemu / pengklaim saat ada klaim. Salinan di perangkat dipakai kalau server gagal.
  const kunciProfil = `profil:${user?.email || ""}`;
  const bacaProfil = () => {
    try {
      return { phone: "", ...JSON.parse(localStorage.getItem(kunciProfil)), email: user?.email || "" };
    } catch {
      return { phone: "", email: user?.email || "" };
    }
  };

  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(bacaProfil);
  const [form, setForm] = useState(bacaProfil);
  const [pesanSimpan, setPesanSimpan] = useState("");
  useEffect(() => {
    const data = bacaProfil();
    setSaved(data);
    setForm(data);
    if (!user?.email) return;
    fetch(`/api/profil?email=${encodeURIComponent(user.email)}`)
      .then((r) => r.json())
      .then((json) => {
        if (json?.data?.no_wa) {
          const dariServer = { ...data, phone: json.data.no_wa };
          setSaved(dariServer);
          setForm(dariServer);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kunciProfil]);

  const [err, setErr] = useState({});
  const [konfirmasiKeluar, setKonfirmasiKeluar] = useState(false);

  const hasNim = user?.nim && user.nim !== "-";
  const hasPhone = saved.phone.trim() !== "";

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((f) => ({ ...f, [name]: type === "checkbox" ? checked : value }));
  };

  const cancelEdit = () => {
    setPesanSimpan("");
    setForm(saved);
    setErr({});
    setEditing(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const salah = { phone: form.phone.trim() ? cekHp(form.phone) : "", email: cekEmailKampus(form.email) };
    setErr(salah);
    if (salah.phone || salah.email) return;
    const bersih = { ...form, phone: form.phone.trim() ? normalisasiHp(form.phone) : "", email: form.email.trim().toLowerCase() };
    setForm(bersih);
    setSaved(bersih);
    setEditing(false);
    try {
      localStorage.setItem(kunciProfil, JSON.stringify({ phone: bersih.phone }));
    } catch {
      /* penyimpanan browser tidak tersedia */
    }
    if (!bersih.phone) {
      setPesanSimpan("Profil tersimpan.");
      return;
    }
    try {
      const res = await fetch("/api/profil", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: user?.email, nama: user?.name || user?.email, no_wa: bersih.phone }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message);
      setPesanSimpan("Nomor WhatsApp tersimpan.");
    } catch {
      setPesanSimpan("Nomor tersimpan di perangkat ini, tapi gagal dikirim ke server. Coba lagi nanti.");
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <>
      <div className="breadcrumb">
        <div className="breadcrumb-inner">
          <Home size={13} />
          <Link to="/">Beranda</Link> / <span>Akun Pengguna</span> /{" "}
          <strong>Pengaturan Profil &amp; Kontak SSO</strong>
        </div>
      </div>

      <main className="profile-page">
        <section className="pcard">
          <div className="p-eyebrow">PROFIL MAHASISWA &amp; INFORMASI KONTAK</div>
          <div className="p-title-row">
            <h1>Data Akun Terintegrasi SSO</h1>
            <span className="p-badge p-badge-green">Terverifikasi SSO</span>
            <span className="p-badge p-badge-gray">Aktif</span>
          </div>

          <div className="p-user">
            <div className="p-avatar">{user?.short?.[0] || "U"}</div>
            <div>
              <div className="p-name">
                {user?.name || "Pengguna"} <span className="p-role">Mahasiswa</span>
              </div>
              {hasNim && <div className="p-nim">NIM: {user.nim}</div>}
              <div className="p-prodi">
                {user?.fakultas || "-"}
                {user?.angkatan ? ` · Angkatan ${user.angkatan}` : ""}
              </div>
            </div>
          </div>

          <form noValidate onSubmit={handleSubmit}>
            <div className="p-field">
              <div className="p-label-row">
                <label htmlFor="phone">
                  Nomor WhatsApp <span className="muted small">(opsional)</span>
                </label>
                {hasPhone ? (
                  <span className="p-badge p-badge-green">Tersimpan</span>
                ) : (
                  <span className="p-badge p-badge-gray">Belum Diisi</span>
                )}
              </div>
              <div className={`p-input ${editing ? "" : "is-readonly"}`}>
                <Phone size={16} />
                <input
                  id="phone"
                  name="phone"
                  type="tel"
                  value={form.phone}
                  onChange={handleChange}
                  readOnly={!editing}
                  placeholder="Belum diisi, contoh: +62 812-xxxx-xxxx"
                />
              </div>
              {err.phone && <div className="ferror" role="alert">{err.phone}</div>}
              {pesanSimpan && !editing && <div className="muted small" role="status">{pesanSimpan}</div>}
              <small>
                {hasPhone
                  ? "Nomor ini hanya untuk petugas dan tidak ditampilkan ke pengguna lain."
                  : "Opsional. Nomor ini hanya untuk petugas dan tidak ditampilkan ke pengguna lain."}
              </small>
            </div>

            <div className="p-field">
              <div className="p-label-row">
                <label htmlFor="email">
                  Email SSO / Notifikasi Kampus <span className="req">*</span>
                </label>
                <span className="p-badge p-badge-green">Terhubung &amp; Terverifikasi</span>
              </div>
              <div className={`p-input ${editing ? "" : "is-readonly"}`}>
                <Mail size={16} />
                <input
                  id="email"
                  name="email"
                  type="email"
                  value={form.email}
                  onChange={handleChange}
                  readOnly={!editing}
                  required
                />
              </div>
              {err.email && <div className="ferror" role="alert">{err.email}</div>}
            </div>

            <div className="p-check-box">
              <p>
                <Lock size={12} /> Penemu dan pengklaim berkomunikasi lewat chat di dalam
                SITIPU, jadi email dan nomor WhatsApp-mu tidak terlihat oleh mereka.
              </p>
            </div>

            {editing ? (
              <div className="p-actions">
                <button type="submit" className="btn-save">
                  <Check size={16} /> Perbarui Kontak
                </button>
                <button type="button" className="btn-cancel" onClick={cancelEdit}>
                  Batal
                </button>
              </div>
            ) : (
              <div className="p-actions">
                <button type="button" className="btn-edit" onClick={() => setEditing(true)}>
                  <Pencil size={15} /> Perbarui Kontak
                </button>
              </div>
            )}
          </form>
        </section>

        <aside className="p-side">
          <section className="pcard">
            <div className="side-head">
              <div className="side-title">
                <ShieldCheck size={16} /> Keamanan Akun SSO UMY
              </div>
              <span className="p-badge p-badge-green">Aman</span>
            </div>
            <dl className="sec-list">
              <div><dt>ID Pengguna SSO:</dt><dd>{user?.email || "-"}</dd></div>
              <div><dt>Jenis Akun:</dt><dd>Email kampus UMY</dd></div>
              <div><dt>Status Sesi:</dt><dd className="ok">✓ Aktif di perangkat ini</dd></div>
            </dl>
          </section>

          <section className="pcard">
            <div className="side-head">
              <div className="side-title">Laporan Terdaftar Saya</div>
              <span className="p-badge p-badge-gray">{reports.length} Laporan</span>
            </div>

            {reports.length === 0 ? (
              <div className="empty-mini">
                <FileText size={22} />
                <p>Belum ada laporan terdaftar.</p>
                <Link to="/lapor" className="link">Buat laporan pertama</Link>
              </div>
            ) : (
              <div className="rep-list">
                {reports.slice(0, 3).map((r) => (
                  <div key={r.id} className="rep">
                    <div className="rep-icon"><FileText size={14} /></div>
                    <div className="rep-text">
                      <strong>{r.title}</strong>
                      <span>{r.place}</span>
                    </div>
                    <span className={`rep-status ${r.tone}`}>{r.status}</span>
                  </div>
                ))}
              </div>
            )}

            <Link to="/riwayat" className="side-link">
              Buka Riwayat &amp; Klaim Temuan Lengkap <ArrowRight size={13} />
            </Link>
          </section>

          <section className="help">
            <div className="help-icon"><Headset size={16} /></div>
            <div>
              <strong>Kendala Nomor WhatsApp atau Identitas?</strong>
              <p>
                Kunjungi langsung <b>Pos Induk Keamanan Gedung AR Fachruddin A
                (Lantai Dasar)</b> atau hubungi Call Center Satpam UMY di (0274)
                387656 ext. 110.
              </p>
            </div>
          </section>

          <section className="pcard logout-card">
            <div>
              <strong>Keluar dari Akun</strong>
              <p>Akhiri sesi login di perangkat ini.</p>
            </div>
            <button className="btn-logout" onClick={() => setKonfirmasiKeluar(true)}>
              <LogOut size={15} /> Logout
            </button>
          </section>
        </aside>
      </main>

      {konfirmasiKeluar && (
        <div className="modal-overlay" onClick={() => setKonfirmasiKeluar(false)}>
          <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <span className="modal-eyebrow">KELUAR AKUN</span>
                <h3>Yakin ingin keluar?</h3>
              </div>
            </div>
            <div className="modal-body">
              <p className="muted small">Kamu perlu login lagi untuk membuat laporan atau mengajukan klaim.</p>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn-cancel" onClick={() => setKonfirmasiKeluar(false)} autoFocus>
                Batal
              </button>
              <button type="button" className="btn-save" onClick={handleLogout}>
                <LogOut size={15} /> Ya, Keluar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}