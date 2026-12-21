import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "./AuthContext";
import { useReports } from "./ReportsContext";

const SELESAI = ["DIAMBIL", "SELESAI", "DIKEMBALIKAN"];
const NotifContext = createContext(null);

// Notifikasi dibuat dari data laporan:
// 1. Laporan milik pengguna yang statusnya sudah selesai
// 2. Barang temuan baru yang kategorinya sama dengan laporan kehilangan pengguna
function buatNotifikasi(laporanSaya, reports) {
  const hasil = [];

  laporanSaya
    .filter((r) => SELESAI.includes(String(r.status).toUpperCase()))
    .forEach((r) =>
      hasil.push({
        id: `status:${r.id}:${r.status}`,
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
            title: "Ada temuan yang mungkin cocok",
            body: `${t.title} ditemukan di ${t.foundAt}. Cek apakah ini ${hilang.title} milikmu.`,
            time: t.date,
            to: "/daftar-temuan",
          })
        )
    );

  return hasil.sort((a, b) => String(b.time).localeCompare(String(a.time))).slice(0, 20);
}

export function NotifProvider({ children }) {
  const { user } = useAuth();
  const { reports, laporanSaya } = useReports();

  // Status dibaca/dihapus disimpan per akun supaya tidak muncul lagi setelah refresh
  const kunci = `notif:${user?.email || ""}`;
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
      buatNotifikasi(laporanSaya, reports)
        .filter((n) => !simpanan.dihapus.includes(n.id))
        .map((n) => ({ ...n, read: simpanan.dibaca.includes(n.id) })),
    [laporanSaya, reports, simpanan]
  );

  const unread = notifs.filter((n) => !n.read).length;
  const markRead = (id) => simpan({ ...simpanan, dibaca: [...new Set([...simpanan.dibaca, id])] });
  const markAllRead = () =>
    simpan({ ...simpanan, dibaca: [...new Set([...simpanan.dibaca, ...notifs.map((n) => n.id)])] });
  const remove = (id) => simpan({ ...simpanan, dihapus: [...new Set([...simpanan.dihapus, id])] });
  const clearAll = () =>
    simpan({ ...simpanan, dihapus: [...new Set([...simpanan.dihapus, ...notifs.map((n) => n.id)])] });

  return (
    <NotifContext.Provider value={{ notifs, unread, markRead, markAllRead, remove, clearAll }}>
      {children}
    </NotifContext.Provider>
  );
}

export const useNotif = () => useContext(NotifContext);