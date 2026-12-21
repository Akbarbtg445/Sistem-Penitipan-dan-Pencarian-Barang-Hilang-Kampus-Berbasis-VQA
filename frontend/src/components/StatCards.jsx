import { Package, CheckCircle2, Clock } from "lucide-react";
import { useReports } from "../context/ReportsContext";
import { waktuWIB } from "../utils/validasi";

const SELESAI = ["DIAMBIL", "SELESAI", "DIKEMBALIKAN"];

// Dipakai juga oleh Beranda untuk menyaring daftar barang saat kotak diklik
export const filterStatus = {
  menunggu: (r) => !SELESAI.includes(String(r.status || "").toUpperCase()),
  kembali: (r) => SELESAI.includes(String(r.status || "").toUpperCase()),
  hariIni: (r) => r.date === waktuWIB().tanggal,
};

export default function StatCards({ aktif, onPilih }) {
  const { reports } = useReports();
  const foundItems = reports.filter((r) => r.type === "found");
  const hitung = (id) => foundItems.filter(filterStatus[id]).length;

  const stats = [
    { id: "menunggu", label: "Menunggu Pengambilan", value: `${hitung("menunggu")} Barang`, icon: Package, tone: "orange" },
    { id: "kembali", label: "Berhasil Dikembalikan", value: `${hitung("kembali")} Barang`, icon: CheckCircle2, tone: "green" },
    { id: "hariIni", label: "Laporan Baru Hari Ini", value: `${hitung("hariIni")} Temuan`, icon: Clock, tone: "blue" },
  ];

  return (
    <div className="stats">
      {stats.map(({ id, label, value, icon: Icon, tone }) => (
        <button
          key={id}
          type="button"
          className={`stat stat-klik ${aktif === id ? "stat-aktif" : ""}`}
          aria-pressed={aktif === id}
          onClick={() => onPilih(aktif === id ? null : id)}
        >
          <div className={`stat-icon ${tone}`}>
            <Icon size={18} />
          </div>
          <div>
            <div className="stat-label">{label}</div>
            <div className="stat-value">{value}</div>
          </div>
        </button>
      ))}
    </div>
  );
}