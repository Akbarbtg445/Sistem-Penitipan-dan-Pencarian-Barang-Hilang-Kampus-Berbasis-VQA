import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "./AuthContext";
import { useReports } from "./ReportsContext";
import { waktuWIB } from "../utils/validasi";

const SELESAI = ["DIAMBIL", "SELESAI", "DIKEMBALIKAN"];
const NotifContext = createContext(null);

function jamWIB(iso) {
  const ms = Date.parse(iso || "");
  if (Number.isNaN(ms)) return "";
  const w = waktuWIB(ms);
  return `${w.tanggal} ${w.jam}`;
}

const TEKS_KLAIM_SAYA = {
  DIAJUKAN: ["Klaim kamu sudah diajukan", "sedang menunggu verifikasi petugas satpam. Bawa KTM saat mengambil barang."],
  DIPROSES: ["Klaim kamu sedang diproses", "sedang dicek petugas satpam."],
  DISETUJUI: ["Klaim kamu disetujui", "silakan ambil di pos satpam dengan membawa KTM."],
  DITOLAK: ["Klaim kamu ditolak", "tidak bisa diserahkan karena bukti kepemilikan belum sesuai."],
};

// Notifikasi dibuat dari data laporan dan klaim:
// 1. Laporan milik pengguna yang statusnya sudah selesai
// 2. Barang temuan baru yang kategorinya sama dengan laporan kehilangan pengguna
// 3. Ada orang yang mengklaim barang temuan yang dilaporkan pengguna
// 4. Status klaim yang diajukan pengguna
// 5. Ada laporan kehilangan orang lain yang mirip dengan barang temuan pengguna
// 6. Laporan pengguna yang baru dibuat (7 hari terakhir) sudah tampil di web
// 7. Pesan chat baru dari penemu / pengklaim yang belum dibaca
function buatNotifikasi(laporanSaya, reports, klaim, adaPesanBaru) {
  const hasil = [];

  laporanSaya
    .filter((r) => SELESAI.includes(String(r.status).toUpperCase()))
    .forEach((r) =>
      hasil.push({
        id: `status:${r.id}:${r.status}`,
        label: r.type === "lost" ? "Barang Hilang" : "Barang Temuan",
        title: r.type === "lost" ? "Laporan kehilangan selesai" : "Barang temuanmu sudah dikembalikan",
        body: `${r.title} berstatus ${r.status}.`,
        time: r.date,
        to: `/riwayat?id=${r.id}`,
      })
    );

  const temuanAktif = reports.filter(
    (r) => r.type === "found" && !SELESAI.includes(String(r.status).toUpperCase())
  );
  laporanSaya
    .filter((r) => r.type === "lost" && String(r.status).toUpperCase() === "MENCARI")
    .forEach((hilang) =>
      temuanAktif
        .filter((t) => t.category === hilang.category && t.date >= hilang.date)
        .forEach((t) =>
          hasil.push({
            id: `cocok:${hilang.id}:${t.id}`,
            label: "Barang Hilang",
            title: "Ada temuan yang mungkin cocok",
            body: `${t.title} ditemukan di ${t.foundAt}. Cek apakah ini ${hilang.title} milikmu.`,
            time: t.date,
            to: "/daftar-temuan",
          })
        )
    );

  // 5. Pelapor temuan diberi tahu kalau ada yang kehilangan barang sejenis
  const hilangOrangLain = reports.filter(
    (r) =>
      r.type === "lost" &&
      String(r.status).toUpperCase() === "MENCARI" &&
      !laporanSaya.some((s) => s.id === r.id)
  );
  laporanSaya
    .filter((r) => r.type === "found" && !SELESAI.includes(String(r.status).toUpperCase()))
    .forEach((temuan) =>
      hilangOrangLain
        .filter((h) => h.category === temuan.category && h.date <= temuan.date)
        .forEach((h) =>
          hasil.push({
            id: `dicari:${temuan.id}:${h.id}`,
            label: "Barang Temuan",
            title: "Ada yang kehilangan barang sejenis",
            body: `Seseorang melaporkan kehilangan ${h.title} di ${h.place}. Mungkin ${temuan.title} yang kamu temukan adalah miliknya.`,
            time: h.date,
            to: `/riwayat?id=${temuan.id}`,
          })
        )
    );

  // 6. Konfirmasi laporan baru sudah tampil (hanya 7 hari terakhir)
  const batas = waktuWIB(Date.now() - 7 * 86400000).tanggal;
  laporanSaya
    .filter((r) => !SELESAI.includes(String(r.status).toUpperCase()) && r.date >= batas)
    .forEach((r) =>
      hasil.push({
        id: `terbit:${r.id}`,
        label: r.type === "lost" ? "Barang Hilang" : "Barang Temuan",
        title: "Laporanmu sudah tampil",
        body: `${r.title} sudah bisa dilihat pengguna lain.`,
        time: r.date,
        to: `/riwayat?id=${r.id}`,
      })
    );

  klaim.masuk.forEach((k) =>
    hasil.push({
      id: `klaim-masuk:${k.id_klaim}:${k.status}`,
      label: "Klaim Barang",
      title: "Ada yang mengklaim barang temuanmu",
      body: `${k.nama_pengklaim} mengajukan klaim untuk ${k.nama_barang}. Petugas satpam akan memverifikasi bukti kepemilikannya.`,
      time: jamWIB(k.waktu),
      to: `/riwayat?id=${k.id_temuan}`,
    })
  );

  klaim.keluar.forEach((k) => {
    if (k.barang_selesai && k.status !== "DISETUJUI") {
      hasil.push({
        id: `klaim-selesai:${k.id_klaim}`,
        label: "Klaim Barang",
        title: "Barang yang kamu klaim sudah diambil",
        body: `${k.nama_barang} sudah ditandai diambil. Kalau kamu belum menerimanya, hubungi pos satpam.`,
        time: jamWIB(k.waktu),
        to: "/daftar-temuan",
      });
      return;
    }
    const [title, isi] = TEKS_KLAIM_SAYA[k.status] || TEKS_KLAIM_SAYA.DIAJUKAN;
    hasil.push({
      id: `klaim-saya:${k.id_klaim}:${k.status}`,
      label: "Klaim Barang",
      title,
      body: `Klaim untuk ${k.nama_barang} ${isi}`,
      time: jamWIB(k.waktu),
      to: `/daftar-temuan?klaim=${k.id_temuan}`,
    });
  });

  const notifPesan = (k, lawan, to) => {
    if (!adaPesanBaru(k)) return;
    const isi = k.pesan_terakhir.isi;
    hasil.push({
      id: `pesan:${k.id_klaim}:${k.pesan_terakhir.dibuat}`,
      label: "Pesan",
      title: `Pesan baru dari ${lawan}`,
      body: `${k.nama_barang}: "${isi.length > 80 ? `${isi.slice(0, 80)}...` : isi}"`,
      time: jamWIB(k.pesan_terakhir.dibuat),
      to,
    });
  };
  klaim.masuk.forEach((k) => notifPesan(k, k.nama_pengklaim, `/riwayat?id=${k.id_temuan}&chat=${k.id_klaim}`));
  klaim.keluar.forEach((k) => notifPesan(k, k.nama_penemu || "penemu", `/daftar-temuan?klaim=${k.id_temuan}&chat=1`));

  return hasil.sort((a, b) => String(b.time).localeCompare(String(a.time))).slice(0, 20);
}

const KLAIM_KOSONG = { masuk: [], keluar: [] };

export function NotifProvider({ children }) {
  const { user } = useAuth();
  const { reports, laporanSaya } = useReports();
  const email = user?.email || "";

  // Klaim diambil dari server saat login, lalu dicek ulang tiap 20 detik
  // dan setiap kali tab dibuka kembali, supaya notifikasi klaim cepat muncul.
  const [klaim, setKlaim] = useState(KLAIM_KOSONG);
  const muatKlaim = useCallback(async () => {
    if (!email) {
      setKlaim(KLAIM_KOSONG);
      return;
    }
    try {
      const res = await fetch(`/api/klaim/saya?email=${encodeURIComponent(email)}`);
      const json = await res.json();
      if (res.ok && json.data) setKlaim({ ...KLAIM_KOSONG, ...json.data });
    } catch {
      /* jaringan bermasalah: coba lagi di putaran berikutnya */
    }
  }, [email]);

  useEffect(() => {
    muatKlaim();
    const jeda = setInterval(muatKlaim, 20000);
    const saatKembali = () => document.visibilityState === "visible" && muatKlaim();
    document.addEventListener("visibilitychange", saatKembali);
    return () => {
      clearInterval(jeda);
      document.removeEventListener("visibilitychange", saatKembali);
    };
  }, [muatKlaim]);

  // Pesan chat terakhir yang sudah dibaca, per klaim: { id_klaim: waktu pesan }
  const kunciChat = `chat-dibaca:${email}`;
  const [chatDibaca, setChatDibaca] = useState({});
  useEffect(() => {
    try {
      setChatDibaca(JSON.parse(localStorage.getItem(kunciChat)) || {});
    } catch {
      setChatDibaca({});
    }
  }, [kunciChat]);

  const tandaiChatDibaca = useCallback(
    (idKlaim, dibuat) => {
      setChatDibaca((lama) => {
        if (String(lama[idKlaim] || "") >= String(dibuat || "")) return lama;
        const baru = { ...lama, [idKlaim]: dibuat };
        try {
          localStorage.setItem(kunciChat, JSON.stringify(baru));
        } catch {
          /* penyimpanan browser tidak tersedia */
        }
        return baru;
      });
    },
    [kunciChat]
  );

  const adaPesanBaru = useCallback(
    (k) =>
      !!k.pesan_terakhir &&
      !k.pesan_terakhir.dari_saya &&
      String(k.pesan_terakhir.dibuat) > String(chatDibaca[k.id_klaim] || ""),
    [chatDibaca]
  );
  const chatBelumDibaca = (idKlaim) =>
    [...klaim.masuk, ...klaim.keluar].some((k) => String(k.id_klaim) === String(idKlaim) && adaPesanBaru(k));

  // Status dibaca/dihapus disimpan per akun supaya tidak muncul lagi setelah refresh
  const kunci = `notif:${email}`;
  const [simpanan, setSimpanan] = useState({ dibaca: [], dihapus: [] });
  useEffect(() => {
    try {
      setSimpanan({ dibaca: [], dihapus: [], ...JSON.parse(localStorage.getItem(kunci)) });
    } catch {
      setSimpanan({ dibaca: [], dihapus: [] });
    }
  }, [kunci]);

  const simpan = (baru) => {
    setSimpanan(baru);
    try {
      localStorage.setItem(kunci, JSON.stringify(baru));
    } catch {
      /* penyimpanan browser tidak tersedia */
    }
  };

  const notifs = useMemo(
    () =>
      buatNotifikasi(laporanSaya, reports, klaim, adaPesanBaru)
        .filter((n) => !simpanan.dihapus.includes(n.id))
        .map((n) => ({ ...n, read: simpanan.dibaca.includes(n.id) })),
    [laporanSaya, reports, klaim, simpanan, adaPesanBaru]
  );

  // Barang yang klaimnya masih berjalan, supaya tombol klaim tidak bisa ditekan dua kali
  // Klaim terakhir milik pengguna untuk tiap barang (dipakai jendela "Lihat Status Klaim")
  const klaimPerBarang = useMemo(
    () => new Map(klaim.keluar.map((k) => [k.id_temuan, k])),
    [klaim]
  );

  const klaimAktif = useMemo(
    () =>
      new Set(
        klaim.keluar
          .filter((k) => ["DIAJUKAN", "DIPROSES"].includes(k.status) && !k.barang_selesai)
          .map((k) => k.id_temuan)
      ),
    [klaim]
  );

  const unread = notifs.filter((n) => !n.read).length;
  const markRead = (id) => simpan({ ...simpanan, dibaca: [...new Set([...simpanan.dibaca, id])] });
  const markAllRead = () =>
    simpan({ ...simpanan, dibaca: [...new Set([...simpanan.dibaca, ...notifs.map((n) => n.id)])] });
  const remove = (id) => simpan({ ...simpanan, dihapus: [...new Set([...simpanan.dihapus, id])] });
  const clearAll = () =>
    simpan({ ...simpanan, dihapus: [...new Set([...simpanan.dihapus, ...notifs.map((n) => n.id)])] });

  return (
    <NotifContext.Provider value={{ notifs, unread, markRead, markAllRead, remove, clearAll, klaim, klaimAktif, klaimPerBarang, muatKlaim, chatBelumDibaca, tandaiChatDibaca }}>
      {children}
    </NotifContext.Provider>
  );
}

export const useNotif = () => useContext(NotifContext);