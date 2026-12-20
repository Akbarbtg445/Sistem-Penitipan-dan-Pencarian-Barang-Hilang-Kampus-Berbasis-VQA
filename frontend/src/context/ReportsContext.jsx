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

  useEffect(() => {
    fetchReports();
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
    <ReportsContext.Provider value={{ reports, laporanSaya, addReport, fetchReports }}>
      {children}
    </ReportsContext.Provider>
  );
}

export function useReports() {
  return useContext(ReportsContext);
}