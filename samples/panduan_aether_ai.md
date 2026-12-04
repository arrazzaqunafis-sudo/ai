# Panduan Internal AetherAI Studio

AetherAI Studio adalah platform mesin kecerdasan buatan terpadu yang menggabungkan empat kapabilitas utama:

1. **AI Chat & Multimodal Workspace**: Mendukung streaming respons secara real-time, pemilihan model Gemini (Gemini 2.5 Flash, Gemini 2.5 Pro, Gemini 2.0 Flash), pengaturan *system prompt* dan *temperature*, serta analisis gambar.
2. **RAG (Retrieval-Augmented Generation)**: Dokumen PDF, TXT, Markdown, dan CSV dipecah menjadi potongan teks (*chunk*) sekitar 850 karakter dengan *overlap* 160 karakter. Pencarian menggunakan Gemini Embeddings API atau TF-IDF lokal secara otomatis.
3. **AutoML Studio**: Mendukung klasifikasi dan regresi menggunakan `scikit-learn` (Random Forest, Gradient Boosting, Logistic/Ridge Regression, dan Decision Tree), lengkap dengan metrik akurasi/F1/R²/RMSE, *feature importance*, serta simulator prediksi langsung.
4. **AI Agent Orchestrator**: Agen otonom berbasis *function calling* yang terhubung langsung ke kalkulator matematika aman, pencarian Knowledge Base RAG, inspeksi dataset CSV, dan inferensi model ML terlatih.

## Kebijakan Keamanan & Penyimpanan
- Semua percakapan, indeks dokumen RAG, dataset CSV, dan model ML tersimpan secara lokal di folder `backend/data/`.
- API key Gemini hanya digunakan untuk berkomunikasi dengan Google Gemini API dan dapat diubah atau dihapus kapan saja melalui menu Pengaturan.
