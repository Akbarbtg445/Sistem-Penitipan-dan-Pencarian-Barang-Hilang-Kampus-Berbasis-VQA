import { createContext, useContext, useState, useEffect, useMemo } from "react";
import { useAuth } from "./AuthContext";

const ReportsContext = createContext();

export function ReportsProvider({ children }) {
  const [reports, setReports] = useState([]);
  const { user } = useAuth();

  // Laporan milik pengguna yang sedang login (untuk Riwayat dan Profil)
  const laporanSaya = useMemo(
    () => reports.filter((r) => user?.email && r.reporterEmail === user.email),
    [reports, user?.email]
  );

  // Laporan yang sudah dilihat di halaman Riwayat, disimpan per akun: { id: status }
  const kunciDilihat = `riwayat-dilihat:${user?.email || ""}`;
  const [dilihat, setDilihat] = useState({});
  useEffect(() => {
    try {
      setDilihat(JSON.parse(localStorage.getItem(kunciDilihat)) || {});
    } catch {
      setDilihat({});
    }
  }, [kunciDilihat]);

  // Laporan baru atau yang statusnya berubah sejak terakhir membuka Riwayat
  const belumDibaca = laporanSaya.filter((r) => dilihat[r.id] !== r.status).length;

  const tandaiDibaca = () => {
    if (!user?.email || laporanSaya.length === 0) return;
    const semua = Object.fromEntries(laporanSaya.map((r) => [r.id, r.status]));
    setDilihat(semua);
    try {
      localStorage.setItem(kunciDilihat, JSON.stringify(semua));
    } catch {
      /* penyimpanan browser tidak tersedia */
    }
  };

  const fetchReports = async () => {
    try {
      const res = await fetch("/api/laporan");
      const json = await res.json();
      if (json.status === "success" && Array.isArray(json.data)) {
        setReports(json.data);
      }
    } catch (err) {
      console.error("Gagal memuat laporan dari backend:", err);
    }
  };

  // Data laporan dimuat ulang tiap 30 detik dan setiap kali tab dibuka kembali,
  // supaya laporan baru dari pengguna lain muncul tanpa perlu refresh.
  useEffect(() => {
    fetchReports();
    const jeda = setInterval(fetchReports, 30000);
    const saatKembali = () => document.visibilityState === "visible" && fetchReports();
    document.addEventListener("visibilitychange", saatKembali);
    return () => {
      clearInterval(jeda);
      document.removeEventListener("visibilitychange", saatKembali);
    };
  }, []);

  const addReport = async (newReport) => {
    const res = await fetch("/api/laporan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newReport),
    });

    const json = await res.json();
    if (!res.ok) {
      throw new Error(json.message || "Gagal menyimpan laporan ke database");
    }

    await fetchReports();
    return json.data;
  };

  return (
    <ReportsContext.Provider value={{ reports, laporanSaya, belumDibaca, tandaiDibaca, addReport, fetchReports }}>
      {children}
    </ReportsContext.Provider>
  );
}

export function useReports() {
  return useContext(ReportsContext);
}