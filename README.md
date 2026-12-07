# AetherAI Engine — Studio Mesin AI Terpadu

Aplikasi web mesin AI serbaguna berbasis **FastAPI + Google Gemini API + scikit-learn** dan **React + TypeScript + Tailwind CSS**.

## Fitur Utama

1. **AI Chat & Multimodal Workspace**
   - Streaming respons real-time (SSE) dengan dukungan model Gemini (`gemini-2.5-flash`, `gemini-2.5-pro`, `gemini-2.0-flash`, atau custom model).
   - Unggah gambar untuk tanya jawab multimodal.
   - Manajemen riwayat percakapan, *system prompt*, dan *temperature* per percakapan.

2. **RAG (Tanya-Jawab Dokumen)**
   - Unggah file `.pdf`, `.txt`, `.md`, `.csv`, `.json`.
   - Otomatis melakukan *chunking* dan indexing menggunakan **Gemini Embeddings** (dengan fallback **TF-IDF lokal** agar tetap berjalan offline).
   - Jawaban menyertakan kutipan sumber dan skor relevansi.

3. **AutoML Studio (Machine Learning Lokal)**
   - Unggah dataset `.csv` atau muat dataset contoh 1-klik (*Iris*, *Customer Churn*, *Harga Properti*).
   - Pelatihan otomatis membandingkan *Random Forest*, *Gradient Boosting*, *Logistic/Ridge Regression*, dan *Decision Tree*.
   - Menampilkan leaderboard algoritma, metrik evaluasi, *feature importance*, simulator prediksi real-time, serta tombol **Analisis Model dengan Gemini AI**.

4. **AI Agent & Tool Runner**
   - Agen otonom berbasis *Function Calling* dengan live step trace (`Thought -> Tool Call -> Tool Result -> Final Answer`).
   - Tools bawaan: Kalkulator Matematika, Waktu Saat Ini, Pencarian Knowledge Base RAG, Daftar Aset ML, Statistik Dataset, dan Prediksi Model ML.

## Cara Menjalankan

### 1. Cara Cepat (PowerShell)
```powershell
.\start.ps1
```
Lalu buka `http://localhost:5173` di browser dan masukkan **Gemini API Key** di menu **Pengaturan & API**.

### 2. Mode Produksi (Satu Server FastAPI)
Pastikan frontend sudah dibuild (`npm.cmd run build` di `frontend/`), lalu jalankan backend:
```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```
Buka `http://127.0.0.1:8000`.

### 3. Mode Aplikasi HP (Android & iPhone / PWA)
Jalankan skrip mobile agar server dapat diakses dari HP di jaringan Wi-Fi yang sama:
```powershell
.\start-mobile.ps1
```
Lalu buka alamat `http://<IP-LAN-PC>:8000` di browser HP:
- **Android (Chrome / Edge):** Ketuk menu `⋮` → **Instal aplikasi** / **Tambahkan ke layar utama**.
- **iPhone / iPad (Safari):** Ketuk ikon **Bagikan (Share)** → **Tambah ke Layar Utama**.
- **Pengaturan Server:** Jika frontend dijalankan terpisah, atur alamat server backend di **Pengaturan & API → Alamat Server Backend**.
