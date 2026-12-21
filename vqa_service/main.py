import os
import io
import re
import json
import time
import base64
import requests
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from PIL import Image
from dotenv import load_dotenv

ENV_PATH = Path(__file__).resolve().parent.parent / "backend" / ".env"
load_dotenv(dotenv_path=ENV_PATH, override=True)

app = FastAPI(
    title="Campus Lost & Found VQA Service",
    root_path="/api/vqa/py" if os.getenv("VERCEL") else ""
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"


def get_openrouter_key() -> str:
    return (os.getenv("OPENROUTER_API_KEY") or "").strip().strip('"').strip("'")


class AnalyzeRequest(BaseModel):
    imageBase64: str


class AskRequest(BaseModel):
    imageBase64: str
    question: str


class InputTidakValid(ValueError):
    """Kesalahan data dari pengguna; pesannya aman ditampilkan."""


MAKS_BYTE = 10 * 1024 * 1024
MAKS_PIKSEL = 40_000_000


def compress_to_data_url(data_url: str) -> str:
    # Hanya menerima base64. URL sengaja ditolak supaya layanan ini tidak bisa
    # dipakai orang lain untuk membuka alamat internal (SSRF).
    if not data_url:
        raise InputTidakValid("Gambar wajib disertakan.")
    encoded = data_url.split(",", 1)[1] if data_url.startswith("data:") and "," in data_url else data_url
    if len(encoded) * 3 / 4 > MAKS_BYTE:
        raise InputTidakValid("Ukuran gambar maksimal 10 MB.")

    try:
        img_bytes = base64.b64decode(encoded, validate=True)
        img = Image.open(io.BytesIO(img_bytes), formats=["JPEG", "PNG", "WEBP"])
        terlalu_besar = img.width * img.height > MAKS_PIKSEL
        if not terlalu_besar:
            img = img.convert("RGB")
    except Exception as err:
        raise InputTidakValid("File bukan gambar JPG, PNG, atau WEBP yang valid.") from err
    if terlalu_besar:
        raise InputTidakValid("Resolusi gambar terlalu besar.")

    img.thumbnail((1280, 1280))

    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=88)
    b64_small = base64.b64encode(buf.getvalue()).decode("utf-8")
    return f"data:image/jpeg;base64,{b64_small}"


def rapikan_hasil(parsed) -> dict:
    """Jawaban model tidak selalu sesuai format, jadi tipe dan panjangnya dipaksa di sini."""
    if not isinstance(parsed, dict):
        parsed = {}

    def teks(nilai, default: str) -> str:
        if isinstance(nilai, list):
            nilai = ", ".join(str(v) for v in nilai if isinstance(v, (str, int, float)))
        if not isinstance(nilai, str) or not nilai.strip() or nilai.strip() == "...":
            return default
        return nilai.strip()[:100]

    daftar = parsed.get("teks")
    daftar = daftar if isinstance(daftar, list) else []
    jenis = str(parsed.get("jenis") or "barang").strip().lower()
    return {
        "jenis": jenis if jenis in ("barang", "orang", "hewan", "lainnya") else "barang",
        "kategori": teks(parsed.get("kategori"), "Lainnya"),
        "warna": teks(parsed.get("warna"), "Tidak terdeteksi"),
        "bahan": teks(parsed.get("bahan"), "Tidak terdeteksi"),
        "teks": [str(t).strip()[:60] for t in daftar if isinstance(t, (str, int, float)) and str(t).strip()][:5],
    }


def ke_http_error(nama: str, err: Exception) -> HTTPException:
    if isinstance(err, InputTidakValid):
        return HTTPException(status_code=400, detail=str(err))
    print(f"ERROR {nama}:", err)
    return HTTPException(status_code=502, detail="Layanan AI gagal memproses gambar.")


def get_free_vision_models() -> list[str]:
    return [
        "google/gemini-3.8-flash",  # berbayar: butuh saldo atau BYOK, kalau gagal lanjut ke bawah
        "google/gemma-4-31b-it:free",
        "google/gemma-4-26b-a4b-it:free",
        "nvidia/nemotron-3.5-super-vl:free",
        "openrouter/free",
    ]


def call_vision_llm(messages: list, temperature: float = 0.2) -> str:
    api_key = get_openrouter_key()
    if not api_key:
        raise RuntimeError(f"OPENROUTER_API_KEY belum diisi di environment atau {ENV_PATH}")

    candidates = get_free_vision_models()
    last_error = ""

    for model_id in candidates:
        try:
            resp = requests.post(
                f"{OPENROUTER_BASE_URL}/chat/completions",
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {api_key}",
                    "HTTP-Referer": "https://vqaservice.vercel.app",
                    "X-Title": "UMY Campus Lost and Found VQA",
                },
                json={
                    "model": model_id,
                    "messages": messages,
                    "temperature": temperature,
                    "max_tokens": 1500,
                },
                timeout=40,
            )
            if resp.status_code == 200:
                data = resp.json()
                choices = data.get("choices") or []
                if choices:
                    msg = choices[0].get("message") or {}
                    content = msg.get("content")
                    if isinstance(content, str) and content.strip():
                        return content.strip()
                last_error = f"[{model_id}] HTTP 200 tetapi content kosong/None"
            else:
                last_error = f"[{model_id}] HTTP {resp.status_code}: {resp.text[:200]}"
                if resp.status_code == 429:
                    time.sleep(0.5)
        except Exception as err:
            last_error = f"[{model_id}] Exception: {err}"

    raise RuntimeError(f"Semua kandidat model vision gagal. Terakhir: {last_error}")


def extract_json_object(raw_text: str) -> dict:
    cleaned = (raw_text or "").strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s*```$", "", cleaned).strip()

    match = re.search(r"\{.*\}", cleaned, flags=re.DOTALL)
    candidate = match.group(0) if match else cleaned

    try:
        return json.loads(candidate)
    except json.JSONDecodeError:
        def grab_field(key: str, default: str) -> str:
            m = re.search(rf'"{key}"\s*:\s*"([^"\n\r]*)', candidate)
            return m.group(1).strip() if m and m.group(1).strip() else default

        teks_items = []
        teks_match = re.search(r'"teks"\s*:\s*\[([^\]]*)', candidate, flags=re.DOTALL)
        if teks_match:
            teks_items = [t.strip() for t in re.findall(r'"([^"\n\r]+)"', teks_match.group(1)) if t.strip()]

        return {
            "kategori": grab_field("kategori", "Lainnya"),
            "warna": grab_field("warna", "Tidak terdeteksi"),
            "bahan": grab_field("bahan", "Tidak terdeteksi"),
            "teks": teks_items[:5],
        }


@app.post("/analyze")
async def analyze_image(req: AnalyzeRequest):
    try:
        image_url = compress_to_data_url(req.imageBase64)

        raw_text = call_vision_llm(
            messages=[
                {
                    "role": "user",
                    "content": [
                        {
                            "type": "text",
                            "text": (
                                "Analisis gambar ini secara teliti untuk sistem Lost & Found kampus. "
                                "Fokus pada objek utama atau elemen paling menonjol meskipun latar belakang ramai/rumit. "
                                "Kembalikan HANYA 1 baris JSON valid tanpa markdown dan tanpa tanda kutip ganda di dalam isi teks: "
                                '{"jenis": "...", "kategori": "...", "warna": "...", "bahan": "...", "teks": ["..."]}. '
                                "Aturan: 'jenis' berisi salah satu dari barang, orang, hewan, atau lainnya, sesuai objek utama foto "
                                "(foto bersama, selfie, atau wajah = orang); 'kategori' maksimal 3 kata; 'warna' maksimal 3 warna dominan; "
                                "'bahan' perkiraan material/jenis visual; 'teks' maksimal 5 teks/label paling penting (masing-masing maks 4 kata)."
                            ),
                        },
                        {"type": "image_url", "image_url": {"url": image_url}},
                    ],
                }
            ],
            temperature=0.1,
        )

        hasil = rapikan_hasil(extract_json_object(raw_text))
        if hasil["jenis"] in ("orang", "hewan"):
            raise InputTidakValid(
                f"Foto ini terdeteksi berisi {hasil['jenis']}. Sistem ini khusus barang, unggah foto barangnya saja."
            )
        return {
            "status": "success",
            "data": hasil,
        }
    except Exception as e:
        raise ke_http_error("/analyze", e)


@app.post("/ask")
async def ask_image(req: AskRequest):
    try:
        pertanyaan = req.question.strip()
        if not 3 <= len(pertanyaan) <= 300:
            raise InputTidakValid("Pertanyaan harus 3 sampai 300 karakter.")
        image_url = compress_to_data_url(req.imageBase64)

        answer = call_vision_llm(
            messages=[
                {
                    "role": "user",
                    "content": [
                        {
                            "type": "text",
                            "text": (
                                "Kamu adalah asisten AI Lost & Found kampus UMY. "
                                "Jawab pertanyaan pengguna berikut secara singkat, jelas, dan akurat dalam Bahasa Indonesia berdasarkan foto ini.\n"
                                f"Pertanyaan: {pertanyaan}"
                            ),
                        },
                        {"type": "image_url", "image_url": {"url": image_url}},
                    ],
                }
            ],
            temperature=0.3,
        )

        return {
            "status": "success",
            "answer": answer,
        }
    except Exception as e:
        raise ke_http_error("/ask", e)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000)