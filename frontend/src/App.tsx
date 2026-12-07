import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  BrainCircuit,
  CheckCircle2,
  Cpu,
  Download,
  MessageSquare,
  Settings,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { api } from './api';
import { AgentStudio } from './components/AgentStudio';
import { AutoMLStudio } from './components/AutoMLStudio';
import { ChatWorkspace } from './components/ChatWorkspace';
import { RagStudio } from './components/RagStudio';
import { SettingsModal } from './components/SettingsModal';
import type { AppSettings, EngineTab } from './types';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const NAV_ITEMS: { id: EngineTab; label: string; shortLabel: string; sub: string; icon: typeof MessageSquare }[] = [
  { id: 'chat', label: 'AI Chat', shortLabel: 'Chat', sub: 'Multimodal & Streaming', icon: MessageSquare },
  { id: 'rag', label: 'RAG Dokumen', shortLabel: 'RAG', sub: 'Tanya-Jawab PDF/TXT', icon: BookOpen },
  { id: 'automl', label: 'AutoML', shortLabel: 'AutoML', sub: 'Latih & Prediksi CSV', icon: BrainCircuit },
  { id: 'agent', label: 'AI Agent', shortLabel: 'Agent', sub: 'Tools & Multi-Langkah', icon: Cpu },
];

export function App() {
  const [activeTab, setActiveTab] = useState<EngineTab>('chat');
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [backendOffline, setBackendOffline] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);

  const refreshSettings = useCallback(() => {
    api
      .getSettings()
      .then((s) => {
        setSettings(s);
        setBackendOffline(false);
      })
      .catch(() => {
        setBackendOffline(true);
      });
  }, []);

  useEffect(() => {
    refreshSettings();
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsStandalone(standalone);

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
  }, [refreshSettings]);

  const handleInstallApp = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  const currentSettings: AppSettings = settings || {
    has_api_key: false,
    api_key_masked: '',
    default_model: 'gemini-3.5-flash-lite',
    embedding_model: 'text-embedding-004',
    temperature: 0.7,
    system_prompt: '',
    available_models: [
      { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash-Lite', description: '' },
      { id: 'gemini-3.1-flash-lite', name: 'Gemini 3.1 Flash-Lite', description: '' },
      { id: 'gemini-3.5-flash', name: 'Gemini 3.5 Flash', description: '' },
    ],
  };

  const activeNavItem = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  return (
    <div className="flex h-dvh w-screen flex-col sm:flex-row overflow-hidden bg-slate-950 text-slate-100">
      {/* Desktop Sidebar Navigation (>= sm) */}
      <nav className="hidden sm:flex sm:flex-col items-stretch justify-between border-r border-slate-800/90 bg-slate-900/75 w-56 p-3.5 shrink-0">
        <div className="flex items-center gap-2.5 pb-4 border-b border-slate-800/80">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 text-white shadow-lg shadow-indigo-500/25">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight text-white">AetherAI Engine</h1>
            <p className="text-[10px] text-slate-400">Studio Mesin AI Terpadu</p>
          </div>
        </div>

        {/* Engine Switcher */}
        <div className="flex flex-col gap-1.5 flex-1 py-4 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition shrink-0 ${
                  active
                    ? 'bg-indigo-600/20 text-white border border-indigo-500/40 shadow-sm'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-indigo-400' : ''}`} />
                <div className="min-w-0">
                  <p className="text-xs font-semibold leading-tight">{item.label}</p>
                  <p className="text-[10px] text-slate-400 truncate">{item.sub}</p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Footer Status & Settings */}
        <div className="flex flex-col gap-2 pt-3 border-t border-slate-800/80">
          <div className="flex items-center justify-between rounded-xl bg-slate-950/70 border border-slate-800 px-3 py-2 text-[11px]">
            <span className="text-slate-400">
              {backendOffline ? 'Server Backend' : 'Gemini API'}
            </span>
            {backendOffline ? (
              <span className="inline-flex items-center gap-1 text-rose-400 font-medium">
                <ShieldAlert className="h-3.5 w-3.5" /> Offline
              </span>
            ) : currentSettings.has_api_key ? (
              <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                <CheckCircle2 className="h-3.5 w-3.5" /> Aktif
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                <ShieldAlert className="h-3.5 w-3.5" /> Kosong
              </span>
            )}
          </div>
          {installPrompt && !isStandalone && (
            <button
              onClick={handleInstallApp}
              className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600/20 border border-indigo-500/40 px-3 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-600/30 transition"
            >
              <Download className="h-4 w-4" />
              Install Aplikasi
            </button>
          )}
          <button
            onClick={() => setShowSettings(true)}
            className="flex items-center justify-start gap-2.5 rounded-xl border border-slate-700/80 bg-slate-800/70 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition"
          >
            <Settings className="h-4 w-4 text-slate-300" />
            <span>Pengaturan & API</span>
          </button>
        </div>
      </nav>

      {/* Mobile Top Header (< sm) */}
      <header className="flex sm:hidden items-center justify-between border-b border-slate-800/90 bg-slate-900/90 px-3.5 py-2.5 pt-safe shrink-0 backdrop-blur-md">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 text-white shadow-md shadow-indigo-500/25">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xs font-bold tracking-tight text-white truncate">AetherAI</h1>
            <p className="text-[10px] text-slate-400 truncate">{activeNavItem.label}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {installPrompt && !isStandalone && (
            <button
              onClick={handleInstallApp}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-sm"
            >
              <Download className="h-3.5 w-3.5" />
              Install
            </button>
          )}
          <button
            onClick={() => setShowSettings(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-800/80 px-2.5 py-1.5 text-[11px] font-medium text-slate-200"
          >
            {backendOffline ? (
              <span className="h-2 w-2 rounded-full bg-rose-500" />
            ) : currentSettings.has_api_key ? (
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
            ) : (
              <span className="h-2 w-2 rounded-full bg-amber-400" />
            )}
            <Settings className="h-3.5 w-3.5 text-slate-300" />
            <span>API & HP</span>
          </button>
        </div>
      </header>

      {backendOffline && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-500/30 bg-rose-500/15 px-4 py-2 text-xs text-rose-200 sm:hidden">
          <span>Server backend FastAPI belum aktif / belum terhubung.</span>
          <button
            onClick={refreshSettings}
            className="rounded-lg bg-rose-500/30 px-2.5 py-1 font-semibold text-white"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* Main Engine Viewport */}
      <main className="flex-1 min-w-0 min-h-0 overflow-hidden flex flex-col">
        {backendOffline && (
          <div className="hidden sm:flex items-center justify-between gap-3 border-b border-rose-500/30 bg-rose-500/10 px-5 py-2.5 text-xs text-rose-200 shrink-0">
            <span>
              <strong>Backend Server belum terhubung</strong> (port 8000 tidak merespons). Jalankan{' '}
              <code className="rounded bg-rose-950/60 px-1.5 py-0.5 text-rose-100">.\start.ps1</code> atau{' '}
              <code className="rounded bg-rose-950/60 px-1.5 py-0.5 text-rose-100">.\start-mobile.ps1</code>, atau atur URL server di Pengaturan.
            </span>
            <button
              onClick={refreshSettings}
              className="shrink-0 rounded-lg border border-rose-400/40 bg-rose-500/20 px-3 py-1 font-semibold text-white hover:bg-rose-500/30 transition"
            >
              Cek Ulang
            </button>
          </div>
        )}
        <div className="flex-1 min-w-0 min-h-0 overflow-hidden">
          {activeTab === 'chat' && (
            <ChatWorkspace
              settings={currentSettings}
              onOpenSettings={() => setShowSettings(true)}
            />
          )}
          {activeTab === 'rag' && <RagStudio settings={currentSettings} />}
          {activeTab === 'automl' && <AutoMLStudio />}
          {activeTab === 'agent' && <AgentStudio settings={currentSettings} />}
        </div>
      </main>

      {/* Mobile Bottom Tab Navigation (< sm) */}
      <nav className="flex sm:hidden items-stretch justify-around border-t border-slate-800/90 bg-slate-900/95 px-1.5 pt-1.5 pb-safe shrink-0 backdrop-blur-md">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 transition ${
                active
                  ? 'text-indigo-400 bg-indigo-500/10'
                  : 'text-slate-400 active:bg-slate-800/60'
              }`}
            >
              <Icon className={`h-5 w-5 ${active ? 'text-indigo-400' : 'text-slate-400'}`} />
              <span className="text-[10px] font-semibold leading-tight">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {showSettings && (
        <SettingsModal
          settings={currentSettings}
          onClose={() => setShowSettings(false)}
          onUpdated={(s) => setSettings(s)}
          onRefreshSettings={refreshSettings}
          canInstallApp={Boolean(installPrompt) && !isStandalone}
          isStandalone={isStandalone}
          onInstallApp={handleInstallApp}
        />
      )}
    </div>
  );
}

export default App;
