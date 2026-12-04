import { useEffect, useState } from 'react';
import {
  BookOpen,
  BrainCircuit,
  CheckCircle2,
  Cpu,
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

const NAV_ITEMS: { id: EngineTab; label: string; sub: string; icon: typeof MessageSquare }[] = [
  { id: 'chat', label: 'AI Chat', sub: 'Multimodal & Streaming', icon: MessageSquare },
  { id: 'rag', label: 'RAG Dokumen', sub: 'Tanya-Jawab PDF/TXT', icon: BookOpen },
  { id: 'automl', label: 'AutoML', sub: 'Latih & Prediksi CSV', icon: BrainCircuit },
  { id: 'agent', label: 'AI Agent', sub: 'Tools & Multi-Langkah', icon: Cpu },
];

export function App() {
  const [activeTab, setActiveTab] = useState<EngineTab>('chat');
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    api.getSettings().then(setSettings).catch(() => {});
  }, []);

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

  return (
    <div className="flex h-screen w-screen flex-col sm:flex-row overflow-hidden bg-slate-950 text-slate-100">
      {/* Primary Navigation Rail */}
      <nav className="flex sm:flex-col items-center sm:items-stretch justify-between border-b sm:border-b-0 sm:border-r border-slate-800/90 bg-slate-900/75 px-3 py-2.5 sm:w-56 sm:p-3.5 shrink-0">
        <div className="flex items-center gap-2.5 sm:pb-4 sm:border-b sm:border-slate-800/80">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 text-white shadow-lg shadow-indigo-500/25">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="hidden sm:block">
            <h1 className="text-sm font-bold tracking-tight text-white">AetherAI Engine</h1>
            <p className="text-[10px] text-slate-400">Studio Mesin AI Terpadu</p>
          </div>
        </div>

        {/* Engine Switcher */}
        <div className="flex sm:flex-col gap-1.5 sm:flex-1 sm:py-4 overflow-x-auto">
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
                <div className="hidden sm:block min-w-0">
                  <p className="text-xs font-semibold leading-tight">{item.label}</p>
                  <p className="text-[10px] text-slate-400 truncate">{item.sub}</p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Footer Status & Settings */}
        <div className="flex sm:flex-col gap-2 sm:pt-3 sm:border-t sm:border-slate-800/80">
          <div className="hidden sm:flex items-center justify-between rounded-xl bg-slate-950/70 border border-slate-800 px-3 py-2 text-[11px]">
            <span className="text-slate-400">Gemini API</span>
            {currentSettings.has_api_key ? (
              <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                <CheckCircle2 className="h-3.5 w-3.5" /> Aktif
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                <ShieldAlert className="h-3.5 w-3.5" /> Kosong
              </span>
            )}
          </div>
          <button
            onClick={() => setShowSettings(true)}
            className="flex items-center justify-center sm:justify-start gap-2.5 rounded-xl border border-slate-700/80 bg-slate-800/70 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition"
          >
            <Settings className="h-4 w-4 text-slate-300" />
            <span className="hidden sm:inline">Pengaturan & API</span>
          </button>
        </div>
      </nav>

      {/* Main Engine Viewport */}
      <main className="flex-1 min-w-0 min-h-0 overflow-hidden">
        {activeTab === 'chat' && (
          <ChatWorkspace
            settings={currentSettings}
            onOpenSettings={() => setShowSettings(true)}
          />
        )}
        {activeTab === 'rag' && <RagStudio settings={currentSettings} />}
        {activeTab === 'automl' && <AutoMLStudio />}
        {activeTab === 'agent' && <AgentStudio settings={currentSettings} />}
      </main>

      {showSettings && (
        <SettingsModal
          settings={currentSettings}
          onClose={() => setShowSettings(false)}
          onUpdated={(s) => setSettings(s)}
        />
      )}
    </div>
  );
}

export default App;
