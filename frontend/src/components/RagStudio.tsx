import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  BookOpen,
  CheckSquare,
  FileText,
  Loader2,
  Search,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../api';
import type { AppSettings, RagDocument, RagQueryResult } from '../types';

interface RagStudioProps {
  settings: AppSettings;
}

export function RagStudio({ settings }: RagStudioProps) {
  const [docs, setDocs] = useState<RagDocument[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [question, setQuestion] = useState('');
  const [topK, setTopK] = useState(4);
  const [querying, setQuerying] = useState(false);
  const [result, setResult] = useState<RagQueryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<'qa' | 'docs'>('qa');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const loadDocs = async () => {
    const list = await api.listRagDocs();
    setDocs(list);
  };

  useEffect(() => {
    loadDocs().catch(() => {});
  }, []);

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setError(null);
    try {
      for (const file of Array.from(files)) {
        await api.uploadRagDoc(file);
      }
      await loadDocs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengunggah dokumen.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleDelete = async (id: string) => {
    await api.deleteRagDoc(id);
    setSelectedIds((prev) => prev.filter((x) => x !== id));
    await loadDocs();
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleQuery = async () => {
    if (!question.trim() || querying) return;
    setQuerying(true);
    setError(null);
    try {
      const res = await api.queryRag({
        question: question.trim(),
        top_k: topK,
        doc_ids: selectedIds.length > 0 ? selectedIds : undefined,
        model: settings.default_model,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses kueri RAG.');
    } finally {
      setQuerying(false);
    }
  };

  return (
    <div className="flex h-full flex-col lg:flex-row overflow-hidden bg-slate-950">
      {/* Mobile View Switcher (< lg) */}
      <div className="flex lg:hidden items-center gap-1.5 border-b border-slate-800/80 bg-slate-900/50 px-3 py-2 shrink-0">
        <button
          onClick={() => setMobileTab('qa')}
          className={`flex-1 rounded-xl py-1.5 text-xs font-semibold transition ${
            mobileTab === 'qa'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Tanya Jawab
        </button>
        <button
          onClick={() => setMobileTab('docs')}
          className={`flex-1 rounded-xl py-1.5 text-xs font-semibold transition ${
            mobileTab === 'docs'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Dokumen ({docs.length})
        </button>
      </div>

      {/* Left: Knowledge Base Manager */}
      <aside
        className={`${
          mobileTab === 'docs' ? 'flex flex-1' : 'hidden'
        } lg:flex lg:flex-none w-full lg:w-88 shrink-0 lg:border-r border-slate-800/80 bg-slate-900/40 flex-col overflow-hidden`}
      >
        <div className="p-4 border-b border-slate-800/80 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-emerald-400" />
              <h3 className="text-sm font-semibold text-white">Knowledge Base</h3>
            </div>
            <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] text-slate-300">
              {docs.length} dokumen
            </span>
          </div>

          <input
            ref={fileRef}
            type="file"
            multiple
            accept=".pdf,.txt,.md,.csv,.json,.py,.ts,.js"
            className="hidden"
            onChange={(e) => handleUpload(e.target.files)}
          />
          <button
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/15 transition disabled:opacity-50"
          >
            {uploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Mengindeks dokumen...
              </>
            ) : (
              <>
                <Upload className="h-4 w-4" />
                Unggah PDF, TXT, MD, CSV
              </>
            )}
          </button>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Dokumen otomatis dipecah menjadi chunk & diindeks dengan Gemini Embeddings atau TF-IDF lokal.
          </p>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {docs.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Belum ada dokumen terindeks. Unggah file untuk memulai RAG.
            </div>
          ) : (
            docs.map((doc) => {
              const checked = selectedIds.includes(doc.id);
              return (
                <div
                  key={doc.id}
                  onClick={() => toggleSelect(doc.id)}
                  className={`group rounded-xl border p-3 cursor-pointer transition ${
                    checked
                      ? 'border-emerald-500/40 bg-emerald-500/10'
                      : 'border-slate-800 bg-slate-900/70 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="mt-0.5 text-emerald-400">
                        {checked ? (
                          <CheckSquare className="h-4 w-4" />
                        ) : (
                          <Square className="h-4 w-4 text-slate-500" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-slate-200">
                          {doc.filename}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400">
                          <span>{doc.chunk_count} chunk</span>
                          <span>•</span>
                          <span>{(doc.char_count / 1000).toFixed(1)}k karakter</span>
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
                            {doc.embedding_mode}
                          </span>
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(doc.id);
                      }}
                      className="opacity-80 lg:opacity-0 lg:group-hover:opacity-100 rounded-md p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400 transition"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Right: RAG Q&A Workspace */}
      <div
        className={`${
          mobileTab === 'qa' ? 'flex' : 'hidden'
        } lg:flex flex-1 flex-col min-w-0 overflow-hidden`}
      >
        <div className="border-b border-slate-800/80 px-4 sm:px-6 py-3 sm:py-4 bg-slate-900/20 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">
              Mesin RAG — Tanya Jawab Dokumen
            </h2>
            <p className="text-xs text-slate-400">
              {selectedIds.length > 0
                ? `Memfilter pencarian pada ${selectedIds.length} dokumen terpilih`
                : 'Mencari di seluruh dokumen Knowledge Base'}
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <span>Top-K Kutipan:</span>
            <select
              value={topK}
              onChange={(e) => setTopK(Number(e.target.value))}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
            >
              {[2, 4, 6, 8].map((k) => (
                <option key={k} value={k}>
                  {k} bagian
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-300">
              {error}
            </div>
          )}

          {!result && !querying && (
            <div className="mx-auto max-w-xl pt-10 text-center space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                <Search className="h-6 w-6" />
              </div>
              <h3 className="text-lg font-semibold text-white">
                Cari Fakta & Jawab Pertanyaan dari Dokumen Anda
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Unggah dokumen di panel kiri (misalnya SOP perusahaan, jurnal PDF, catatan rapat, atau
                katalog produk CSV), lalu ajukan pertanyaan spesifik di kolom bawah.
              </p>
            </div>
          )}

          {querying && (
            <div className="mx-auto max-w-3xl rounded-2xl border border-slate-800 bg-slate-900/60 p-6 flex items-center gap-3 text-sm text-slate-300">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
              Mencari potongan dokumen relevan & menyusun jawaban...
            </div>
          )}

          {result && !querying && (
            <div className="mx-auto max-w-3xl space-y-6">
              {/* Synthesized Answer */}
              <div className="rounded-2xl border border-emerald-500/30 bg-slate-900/80 p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400 uppercase tracking-wider">
                    <Sparkles className="h-4 w-4" />
                    Jawaban Berbasis Dokumen
                  </div>
                  <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] text-slate-300">
                    Mode retrieval: {result.retrieval_mode}
                  </span>
                </div>
                <div className="markdown-body text-sm text-slate-200">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{result.answer}</ReactMarkdown>
                </div>
              </div>

              {/* Citations */}
              {result.sources.length > 0 && (
                <div className="space-y-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Sumber Kutipan ({result.sources.length})
                  </h4>
                  <div className="grid grid-cols-1 gap-3">
                    {result.sources.map((src, idx) => (
                      <div
                        key={src.chunk_id}
                        className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-2"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="inline-flex items-center gap-1.5 font-medium text-indigo-300">
                            <FileText className="h-3.5 w-3.5" />
                            [Sumber {idx + 1}] {src.filename} — Bagian #{src.chunk_index + 1}
                          </span>
                          <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] text-emerald-300">
                            Skor: {src.score.toFixed(3)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
                          {src.text}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Query Bar */}
        <div className="border-t border-slate-800/80 bg-slate-900/40 p-3 sm:p-4 sm:px-6">
          <div className="mx-auto max-w-3xl flex gap-2">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleQuery();
              }}
              placeholder="Tanya berdasarkan dokumen..."
              className="flex-1 min-w-0 rounded-xl border border-slate-700 bg-slate-950 px-3.5 sm:px-4 py-2.5 sm:py-3 text-base sm:text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
            <button
              onClick={handleQuery}
              disabled={!question.trim() || querying}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-3.5 sm:px-5 py-2.5 sm:py-3 text-xs font-semibold text-white hover:bg-emerald-500 transition disabled:opacity-40 shrink-0"
            >
              {querying ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              <span className="hidden sm:inline">Tanya RAG</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
