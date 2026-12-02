# SolaForm — Biyoklimatik 3B Mimari Platform

Türkiye’nin farklı iklim ve topografi koşullarına göre pasif iklimlendirme ilkeleriyle ev tasarlayan **SolaForm**’un sinematik 3B tanıtım arayüzü (`main`) ve canlı FastAPI kural motoru + parametrik 3B/PDF tasarım stüdyosu (`feat/bioclimatic-engine`).

---

## Git Dalları (Branches)

| Dal | İçerik |
| --- | --- |
| **`main`** | Saf frontend tanıtım sürümü — Blender Cycles AgX ışık haritalı 3B ana sahne, Yüzen Buzlu Cam Dock, **Arazi**, **Sistem** (3B kabartmalı Cycles PBR duvar kesiti + yüksek detaylı mimari güneş/saçak kesiti + 4+1 kat planı), **Tipolojiler**, **Başla**, Siyah/Beyaz tema ve mobil duyarlı tasarım. |
| **`feat/bioclimatic-engine`** | Uçtan uca çalışan ürün sürümü — Python FastAPI backend (9-noktalı DEM topografi/eğim, Open-Meteo 365 günlük iklim/rüzgâr arşivi, OSM Overpass çevre taraması, 20 değişkenli TS 825 kural motoru), haritadan serbest parsel/poligon seçimi, 1K PBR Parametrik 3B Ev Stüdyosu ve 4 sayfalık indirilebilir Türkçe PDF mimari rapor. |

---

## Hızlı Kurulum

### 1. Depoyu Klonla ve Frontend Bağımlılıklarını Kur

```bash
git clone https://github.com/onuracar-dev/solaform.git
cd solaform
npm install
```

### 2. Sadece Frontend Sürümünü (`main`) Çalıştır

```bash
git checkout main
npm run dev
```

Tarayıcıda aç: `http://localhost:5173`

> **Not (Windows PowerShell):** `npm` politika uyarısı verirse `npm.cmd install` ve `npm.cmd run dev` komutlarını kullanabilirsiniz.

---

### 3. Tam Backend + Parametrik 3B Stüdyo + PDF Sürümünü (`feat/bioclimatic-engine`) Çalıştır

```bash
git checkout feat/bioclimatic-engine
```

**1. Terminal — Python FastAPI Backend (Port `8000`):**

*Windows PowerShell:*
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

*macOS / Linux:*
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

**2. Terminal — Frontend Vite Sunucusu (Port `5173`, `/api` isteklerini otomatik `127.0.0.1:8000`’e yönlendirir):**

```bash
npm run dev
```

Tarayıcıda aç:
- **Ana Sayfa (3B Sinematik Tur):** `http://localhost:5173/#/`
- **Arazi (Serbest Parsel / Poligon Seçimi & Canlı Analiz):** `http://localhost:5173/#/arazi`
- **Sistem (3B PBR Duvar Kesiti & Güneş/Saçak Simülatörü):** `http://localhost:5173/#/sistem`
- **Tipolojiler (5 İklim Bölgesi Koleksiyonu):** `http://localhost:5173/#/tipolojiler`
- **Başla (Canlı 3B Parametrik Ev Stüdyosu & 4 Sayfalık PDF Rapor):** `http://localhost:5173/#/basla`
- **Backend API Dokümantasyonu (Swagger UI):** `http://127.0.0.1:8000/docs`

---

## Backend API Uç Noktaları (`feat/bioclimatic-engine`)

- `GET /api/health` — Servis sağlık kontrolü
- `GET /api/geocode?q=Sapanca` — Türkiye içi il, ilçe, köy araması
- `POST /api/analyze-site` — Koordinat/poligon için gerçek rakım, DEM eğim/bakı, 365 günlük iklim/rüzgâr ve OSM çevre analizi
- `POST /api/generate-design` — 15–20 biyoklimatik değişkenle TS 825 duvar kesiti, cephe WWR, saçak/çatı, havalandırma, enerji hesabı ve 3B model parametreleri üretimi
- `POST /api/export-pdf` — 3B sahne görselleri, vektörel güneş kesiti ve teknik tablolarla 4 sayfalık Türkçe UTF-8 mimari PDF raporu çıktısı

## Production Build

```bash
npm run build
npm run preview
```
