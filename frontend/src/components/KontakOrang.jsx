import { useEffect, useState } from "react";
import { MessageCircle, UserRound } from "lucide-react";
import { useNotif } from "../context/NotifContext";
import ChatKlaim from "./ChatKlaim";

// Kartu lawan bicara: nama saja (tanpa email / nomor) dan tombol chat di dalam SITIPU
export default function KontakOrang({ peran, nama, idKlaim, barang, bukaOtomatis = false }) {
  const { chatBelumDibaca } = useNotif();
  const [buka, setBuka] = useState(false);
  const adaBaru = chatBelumDibaca(idKlaim);

  useEffect(() => {
    if (bukaOtomatis) setBuka(true);
  }, [bukaOtomatis]);

  return (
    <div className="kontak-orang">
      <div className="kontak-orang-head">
        <span className="kontak-orang-ikon"><UserRound size={16} /></span>
        <div>
          <span className="muted small">{peran}</span>
          <strong>{nama}</strong>
        </div>
      </div>
      <div className="kontak-orang-aksi">
        <button type="button" className="btn-save" onClick={() => setBuka(true)}>
          <MessageCircle size={15} /> Kirim Pesan
          {adaBaru && <span className="chat-titik" aria-label="Ada pesan baru" />}
        </button>
      </div>
      {buka && <ChatKlaim idKlaim={idKlaim} lawan={nama} barang={barang} onClose={() => setBuka(false)} />}
    </div>
  );
}