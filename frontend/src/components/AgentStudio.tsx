import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Bot,
  CheckCircle2,
  Cpu,
  Play,
  Sparkles,
  Square,
  Terminal,
  Wrench,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import type { AgentEvent, AgentToolInfo, AppSettings } from '../types';

interface AgentStudioProps {
  settings: AppSettings;
}

const EXAMPLE_GOALS = [
  'Periksa daftar dataset & model ML yang tersedia, tampilkan ringkasan statistik dataset pertama, lalu jelaskan hasilnya.',
  'Cari informasi di Knowledge Base RAG jika ada, dan sebutkan jam & tanggal saat ini.',
  'Hitung bunga majemuk untuk modal Rp10.000.000 dengan bunga 7.5% per tahun selama 8 tahun menggunakan tool matematika, lalu buat tabel proyeksinya.',
];

export function AgentStudio({ settings }: AgentStudioProps) {
  const [tools, setTools] = useState<AgentToolInfo[]>([]);
  const [goal, setGoal] = useState('');
  const [maxSteps, setMaxSteps] = useState(6);
  const [running, setRunning] = useState(false);
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [mobileTab, setMobileTab] = useState<'run' | 'tools'>('run');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    api.listAgentTools().then(setTools).catch(() => {});
  }, []);

  const handleRun = async (customGoal?: string) => {
    const targetGoal = (customGoal ?? goal).trim();
    if (!targetGoal || running) return;
    if (customGoal) setGoal(customGoal);
    setMobileTab('run');

    setEvents([]);
    setRunning(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await api.runAgentStream(
        { goal: targetGoal, model: settings.default_model, max_steps: maxSteps },
        (ev) => setEvents((prev) => [...prev, ev]),
        controller.signal
      );
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setEvents((prev) => [
          ...prev,
          {
            type: 'error',
            message: err instanceof Error ? err.message : 'Eksekusi Agent gagal.',
          },
        ]);
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setRunning(false);
  };

  return (
    <div className="flex h-full flex-col lg:flex-row overflow-hidden bg-slate-950">
      {/* Mobile View Switcher (< lg) */}
      <div className="flex lg:hidden items-center gap-1.5 border-b border-slate-800/80 bg-slate-900/50 px-3 py-2 shrink-0">
        <button
          onClick={() => setMobileTab('run')}
          className={`flex-1 rounded-xl py-1.5 text-xs font-semibold transition ${
            mobileTab === 'run'
              ? 'bg-amber-500 text-slate-950'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Eksekusi Agent
        </button>
        <button
          onClick={() => setMobileTab('tools')}
          className={`flex-1 rounded-xl py-1.5 text-xs font-semibold transition ${
            mobileTab === 'tools'
              ? 'bg-amber-500 text-slate-950'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Tools & Misi ({tools.length})
        </button>
      </div>

      {/* Left: Available Tools & Presets */}
      <aside
        className={`${
          mobileTab === 'tools' ? 'block flex-1' : 'hidden'
        } lg:block lg:flex-none w-full lg:w-84 shrink-0 lg:border-r border-slate-800/80 bg-slate-900/40 p-4 overflow-y-auto space-y-5`}
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Wrench className="h-4 w-4 text-amber-400" />
            Tools Aktif Agent
          </div>
          <p className="text-[11px] text-slate-400">
            Agent Gemini otomatis memilih & mengeksekusi tools di bawah secara bertahap.
          </p>
        </div>

        <div className="space-y-2">
          {tools.map((t) => (
            <div
              key={t.name}
              className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-1"
            >
              <code className="text-[11px] font-semibold text-amber-300">{t.name}()</code>
              <p className="text-[11px] text-slate-400 leading-relaxed">{t.description}</p>
            </div>
          ))}
        </div>

        <div className="space-y-2 pt-2 border-t border-slate-800">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Contoh Misi Cepat
          </p>
          {EXAMPLE_GOALS.map((ex, i) => (
            <button
              key={i}
              onClick={() => handleRun(ex)}
              disabled={running}
              className="w-full text-left rounded-xl border border-slate-800 bg-slate-950/60 p-2.5 text-[11px] text-slate-300 hover:border-amber-500/40 hover:text-white transition disabled:opacity-50"
            >
              {ex}
            </button>
          ))}
        </div>
      </aside>

      {/* Right: Agent Execution Stream */}
      <div
        className={`${
          mobileTab === 'run' ? 'flex' : 'hidden'
        } lg:flex flex-1 flex-col min-w-0 overflow-hidden`}
      >
        <div className="border-b border-slate-800/80 px-4 sm:px-6 py-3 sm:py-4 bg-slate-900/20 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">
              Mesin AI Agent & Tool Orchestrator
            </h2>
            <p className="text-xs text-slate-400">
              Penalaran otonom ReAct / Function Calling terhubung ke kalkulator, RAG, & AutoML
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <span>Maks Langkah:</span>
            <select
              value={maxSteps}
              onChange={(e) => setMaxSteps(Number(e.target.value))}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
            >
              {[4, 6, 8, 10].map((n) => (
                <option key={n} value={n}>
                  {n} langkah
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {events.length === 0 && !running && (
            <div className="mx-auto max-w-xl pt-12 text-center space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
                <Cpu className="h-6 w-6" />
              </div>
              <h3 className="text-lg font-semibold text-white">
                Berikan Tugas Multi-Langkah ke AI Agent
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Agent akan merencanakan langkah, memanggil tool nyata (pencarian RAG, statistik dataset,
                prediksi model ML, atau perhitungan), lalu menyusun kesimpulan akhir.
              </p>
            </div>
          )}

          <div className="mx-auto max-w-3xl space-y-3">
            {events.map((ev, idx) => {
              if (ev.type === 'status') {
                return (
                  <div
                    key={idx}
                    className="flex items-center gap-2 text-xs text-slate-400 px-2"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                    {ev.message}
                  </div>
                );
              }
              if (ev.type === 'thought') {
                return (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 text-xs text-slate-300"
                  >
                    <div className="font-semibold text-indigo-300 mb-1">
                      Langkah {ev.step} • Penalaran Agent
                    </div>
                    <p className="whitespace-pre-wrap">{ev.text}</p>
                  </div>
                );
              }
              if (ev.type === 'tool_call') {
                return (
                  <div
                    key={idx}
                    className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs space-y-1.5"
                  >
                    <div className="flex items-center gap-2 font-semibold text-amber-300">
                      <Terminal className="h-3.5 w-3.5" />
                      Langkah {ev.step} • Memanggil Tool: <code>{ev.tool}</code>
                    </div>
                    <pre className="overflow-x-auto rounded-lg bg-slate-950/80 p-2 text-[11px] text-amber-100">
                      {JSON.stringify(ev.args, null, 2)}
                    </pre>
                  </div>
                );
              }
              if (ev.type === 'tool_result') {
                return (
                  <div
                    key={idx}
                    className="rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-3.5 text-xs space-y-1.5"
                  >
                    <div className="flex items-center gap-2 font-semibold text-cyan-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Hasil Tool <code>{ev.tool}</code>
                    </div>
                    <pre className="max-h-52 overflow-auto rounded-lg bg-slate-950/80 p-2.5 text-[11px] text-slate-300">
                      {JSON.stringify(ev.result, null, 2)}
                    </pre>
                  </div>
                );
              }
              if (ev.type === 'final_answer') {
                return (
                  <div
                    key={idx}
                    className="rounded-2xl border border-emerald-500/35 bg-slate-900/90 p-5 space-y-2.5 shadow-lg"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
                      <Bot className="h-4 w-4" />
                      Jawaban Akhir Agent (Langkah {ev.step})
                    </div>
                    <div className="markdown-body text-sm text-slate-100">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{ev.text}</ReactMarkdown>
                    </div>
                  </div>
                );
              }
              return (
                <div
                  key={idx}
                  className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-300"
                >
                  <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{ev.message}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Agent Goal Input */}
        <div className="border-t border-slate-800/80 bg-slate-900/40 p-3 sm:p-4 sm:px-6">
          <div className="mx-auto max-w-3xl flex gap-2">
            <input
              type="text"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleRun();
              }}
              placeholder="Tuliskan misi untuk AI Agent..."
              className="flex-1 min-w-0 rounded-xl border border-slate-700 bg-slate-950 px-3.5 sm:px-4 py-2.5 sm:py-3 text-base sm:text-sm text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
            />
            {running ? (
              <button
                onClick={handleStop}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-3.5 sm:px-5 py-2.5 sm:py-3 text-xs font-semibold text-white hover:bg-rose-500 transition shrink-0"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span className="hidden sm:inline">Hentikan</span>
              </button>
            ) : (
              <button
                onClick={() => handleRun()}
                disabled={!goal.trim()}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-3.5 sm:px-5 py-2.5 sm:py-3 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition disabled:opacity-40 shrink-0"
              >
                <Play className="h-4 w-4 fill-current" />
                <span className="hidden sm:inline">Jalankan Agent</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
