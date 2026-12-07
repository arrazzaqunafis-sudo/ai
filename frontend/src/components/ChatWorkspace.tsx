import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Bot,
  Camera,
  Check,
  Copy,
  History,
  ImagePlus,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { AppSettings, ChatAttachment, ChatConversation, ChatSummary } from '../types';

interface ChatWorkspaceProps {
  settings: AppSettings;
  onOpenSettings: () => void;
}

const STARTER_PROMPTS = [
  'Buatkan arsitektur sistem rekomendasi produk e-commerce berbasis AI beserta penjelasannya.',
  'Jelaskan perbedaan Supervised, Unsupervised, dan Reinforcement Learning dengan contoh nyata.',
  'Buatkan script Python FastAPI sederhana untuk API prediksi sentimen.',
  'Bantu saya merancang strategi prompt engineering agar output JSON selalu konsisten.',
];

export function ChatWorkspace({ settings, onOpenSettings }: ChatWorkspaceProps) {
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [activeChat, setActiveChat] = useState<ChatConversation | null>(null);
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [streamText, setStreamText] = useState('');
  const [showConfig, setShowConfig] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const loadChats = async () => {
    const list = await api.listChats();
    setChats(list);
    if (list.length > 0 && !activeChat) {
      const conv = await api.getChat(list[0].id);
      setActiveChat(conv);
    }
  };

  useEffect(() => {
    loadChats().catch(() => {});
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeChat?.messages.length, streamText]);

  const handleNewChat = async () => {
    const conv = await api.createChat({
      model: settings.default_model,
      system_prompt: settings.system_prompt,
      temperature: settings.temperature,
    });
    setActiveChat(conv);
    setChats((prev) => [
      {
        id: conv.id,
        title: conv.title,
        model: conv.model,
        message_count: 0,
        created_at: conv.created_at,
        updated_at: conv.updated_at,
      },
      ...prev,
    ]);
    setError(null);
  };

  const handleSelectChat = async (id: string) => {
    const conv = await api.getChat(id);
    setActiveChat(conv);
    setShowHistory(false);
    setError(null);
  };

  const handleDeleteChat = async (id: string) => {
    await api.deleteChat(id);
    const remaining = chats.filter((c) => c.id !== id);
    setChats(remaining);
    if (activeChat?.id === id) {
      if (remaining.length > 0) {
        setActiveChat(await api.getChat(remaining[0].id));
      } else {
        setActiveChat(null);
      }
    }
  };

  const handleImagePick = (files: FileList | null) => {
    if (!files) return;
    Array.from(files).forEach((file) => {
      if (!file.type.startsWith('image/')) return;
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || '');
        const b64 = res.split(',')[1] || '';
        setAttachments((prev) => [
          ...prev,
          { name: file.name, mime_type: file.type, data_base64: b64 },
        ]);
      };
      reader.readAsDataURL(file);
    });
  };

  const handleSend = async (customText?: string) => {
    const text = (customText ?? input).trim();
    if ((!text && attachments.length === 0) || streaming) return;

    if (!settings.has_api_key) {
      setError('Gemini API key belum diatur. Silakan atur API key terlebih dahulu di menu Pengaturan & API.');
      onOpenSettings();
      return;
    }

    setError(null);
    let targetConv = activeChat;
    if (!targetConv) {
      targetConv = await api.createChat({
        model: settings.default_model,
        system_prompt: settings.system_prompt,
        temperature: settings.temperature,
      });
      setActiveChat(targetConv);
    }

    const optimisticUser = {
      id: `tmp-${Date.now()}`,
      role: 'user' as const,
      content: text,
      attachments: [...attachments],
    };

    setActiveChat((prev) =>
      prev ? { ...prev, messages: [...prev.messages, optimisticUser] } : targetConv
    );
    if (!customText) setInput('');
    const usedAttachments = [...attachments];
    setAttachments([]);
    setStreaming(true);
    setStreamText('');

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await api.streamChat(
        targetConv.id,
        {
          content: text,
          model: targetConv.model,
          system_prompt: targetConv.system_prompt,
          temperature: targetConv.temperature,
          attachments: usedAttachments,
        },
        (ev) => {
          if (ev.type === 'delta') {
            setStreamText((prev) => prev + ev.text);
          } else if (ev.type === 'done') {
            setActiveChat(ev.conversation);
            setStreamText('');
            api.listChats().then(setChats).catch(() => {});
          } else if (ev.type === 'error') {
            setError(ev.message);
          }
        },
        controller.signal
      );
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setError(err instanceof Error ? err.message : 'Gagal mengirim pesan.');
        setActiveChat((prev) =>
          prev
            ? { ...prev, messages: prev.messages.filter((m) => m.id !== optimisticUser.id) }
            : prev
        );
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setStreaming(false);
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleMetaUpdate = async (patch: { model?: string; system_prompt?: string; temperature?: number }) => {
    if (!activeChat) return;
    const updated = await api.updateChat(activeChat.id, patch);
    setActiveChat(updated);
    api.listChats().then(setChats).catch(() => {});
  };

  return (
    <div className="relative flex h-full overflow-hidden">
      {/* Mobile History Drawer (< md) */}
      {showHistory && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-xs"
            onClick={() => setShowHistory(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[82vw] flex-col border-r border-slate-800 bg-slate-900 pt-safe pb-safe shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Riwayat Chat
              </span>
              <button
                onClick={() => setShowHistory(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-3 border-b border-slate-800/80">
              <button
                onClick={() => {
                  handleNewChat();
                  setShowHistory(false);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 transition shadow-lg shadow-indigo-500/20"
              >
                <Plus className="h-4 w-4" />
                Percakapan Baru
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {chats.length === 0 ? (
                <div className="px-3 py-8 text-center text-xs text-slate-500">
                  Belum ada riwayat percakapan.
                </div>
              ) : (
                chats.map((c) => {
                  const selected = activeChat?.id === c.id;
                  return (
                    <div
                      key={c.id}
                      onClick={() => handleSelectChat(c.id)}
                      className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 cursor-pointer transition ${
                        selected
                          ? 'bg-indigo-500/15 text-indigo-200 border border-indigo-500/30'
                          : 'text-slate-300 hover:bg-slate-800/60 border border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <MessageSquare className="h-4 w-4 shrink-0 text-slate-400" />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium">{c.title}</p>
                          <p className="truncate text-[10px] text-slate-500">{c.model}</p>
                        </div>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteChat(c.id);
                        }}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400 transition"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Conversations Sidebar (Desktop) */}
      <aside className="hidden md:flex w-68 flex-col border-r border-slate-800/90 bg-slate-900/40">
        <div className="p-3 border-b border-slate-800/80">
          <button
            onClick={handleNewChat}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 transition shadow-lg shadow-indigo-500/20"
          >
            <Plus className="h-4 w-4" />
            Percakapan Baru
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {chats.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-slate-500">
              Belum ada riwayat percakapan.
            </div>
          ) : (
            chats.map((c) => {
              const selected = activeChat?.id === c.id;
              return (
                <div
                  key={c.id}
                  onClick={() => handleSelectChat(c.id)}
                  className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 cursor-pointer transition ${
                    selected
                      ? 'bg-indigo-500/15 text-indigo-200 border border-indigo-500/30'
                      : 'text-slate-300 hover:bg-slate-800/60 border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <MessageSquare className="h-4 w-4 shrink-0 text-slate-400" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium">{c.title}</p>
                      <p className="truncate text-[10px] text-slate-500">{c.model}</p>
                    </div>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteChat(c.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 rounded-md p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400 transition"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Chat Area */}
      <div className="flex flex-1 flex-col min-w-0 bg-slate-950">
        {/* Header Bar */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 px-3 sm:px-5 py-2.5 sm:py-3 bg-slate-900/30">
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={() => setShowHistory(true)}
              className="md:hidden rounded-lg border border-slate-700/80 bg-slate-900 p-2 text-slate-300 hover:bg-slate-800 shrink-0"
              title="Riwayat Percakapan"
            >
              <History className="h-4 w-4" />
            </button>
            <button
              onClick={handleNewChat}
              className="md:hidden rounded-lg bg-indigo-600 p-2 text-white shrink-0"
              title="Percakapan Baru"
            >
              <Plus className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-semibold text-white truncate">
                {activeChat?.title || 'AI Chat & Multimodal'}
              </h2>
              <p className="hidden sm:block text-[11px] text-slate-400">
                Streaming respons real-time & dukungan input gambar (multimodal)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <select
              value={activeChat?.model || settings.default_model}
              onChange={(e) => handleMetaUpdate({ model: e.target.value })}
              className="max-w-[128px] sm:max-w-none truncate rounded-lg border border-slate-700 bg-slate-900 px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
            >
              {settings.available_models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <button
              onClick={() => setShowConfig((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2 sm:px-2.5 py-1.5 text-xs transition ${
                showConfig
                  ? 'border-indigo-500/50 bg-indigo-500/15 text-indigo-300'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
              title="Parameter"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Parameter</span>
            </button>
          </div>
        </div>

        {/* Collapsible System Prompt & Temperature Drawer */}
        {showConfig && activeChat && (
          <div className="border-b border-slate-800 bg-slate-900/60 px-5 py-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row gap-4">
              <div className="flex-1 space-y-1">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  System Prompt Percakapan
                </label>
                <textarea
                  rows={2}
                  value={activeChat.system_prompt}
                  onChange={(e) =>
                    setActiveChat({ ...activeChat, system_prompt: e.target.value })
                  }
                  onBlur={(e) => handleMetaUpdate({ system_prompt: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="w-full sm:w-48 space-y-1">
                <div className="flex justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <span>Temperature</span>
                  <span className="text-indigo-300">{activeChat.temperature.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={activeChat.temperature}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    setActiveChat({ ...activeChat, temperature: val });
                    handleMetaUpdate({ temperature: val });
                  }}
                  className="w-full accent-indigo-500 mt-2"
                />
              </div>
            </div>
          </div>
        )}

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6 space-y-6">
          {!settings.has_api_key && (
            <div className="mx-auto max-w-2xl rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 flex items-center justify-between gap-4">
              <div className="text-xs text-amber-200">
                <p className="font-semibold">Gemini API Key belum dikonfigurasi</p>
                <p className="text-amber-300/80 mt-0.5">
                  Masukkan API key Anda di menu Pengaturan untuk mengaktifkan Chat & Agent Gemini.
                </p>
              </div>
              <button
                onClick={onOpenSettings}
                className="shrink-0 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition"
              >
                Atur API Key
              </button>
            </div>
          )}

          {(!activeChat || activeChat.messages.length === 0) && !streaming ? (
            <div className="mx-auto max-w-2xl pt-8 text-center space-y-6">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-xl shadow-indigo-500/25">
                <Sparkles className="h-7 w-7" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-xl font-semibold text-white">
                  Selamat datang di AetherAI Chat Engine
                </h3>
                <p className="text-sm text-slate-400">
                  Tanyakan apa saja, unggah gambar untuk dianalisis, atau pilih contoh prompt di bawah.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                {STARTER_PROMPTS.map((p, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleSend(p)}
                    className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 text-xs text-slate-300 hover:border-indigo-500/50 hover:bg-slate-900 transition"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-5">
              {activeChat?.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex gap-3.5 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {msg.role === 'assistant' && (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-600/20 border border-indigo-500/30 text-indigo-400">
                      <Bot className="h-4 w-4" />
                    </div>
                  )}

                  <div
                    className={`group relative max-w-[85%] rounded-2xl px-4 py-3 text-sm ${
                      msg.role === 'user'
                        ? 'bg-indigo-600 text-white shadow-md shadow-indigo-950/40'
                        : 'border border-slate-800 bg-slate-900/80 text-slate-200'
                    }`}
                  >
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="mb-2.5 flex flex-wrap gap-2">
                        {msg.attachments.map((att, i) => (
                          <img
                            key={i}
                            src={`data:${att.mime_type};base64,${att.data_base64}`}
                            alt={att.name}
                            className="max-h-48 rounded-lg border border-white/15 object-cover"
                          />
                        ))}
                      </div>
                    )}
                    {msg.role === 'assistant' ? (
                      <div className="markdown-body">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                      </div>
                    ) : (
                      <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                    )}

                    {msg.role === 'assistant' && (
                      <button
                        onClick={() => handleCopy(msg.id, msg.content)}
                        className="mt-2 inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-300 transition"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-400" /> Disalin
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" /> Salin
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {msg.role === 'user' && (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-800 border border-slate-700 text-slate-300">
                      <User className="h-4 w-4" />
                    </div>
                  )}
                </div>
              ))}

              {streaming && (
                <div className="flex gap-3.5 justify-start">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-600/20 border border-indigo-500/30 text-indigo-400">
                    <Loader2 className="h-4 w-4 animate-spin" />
                  </div>
                  <div className="max-w-[85%] rounded-2xl border border-slate-800 bg-slate-900/80 px-4 py-3 text-sm text-slate-200">
                    {streamText ? (
                      <div className="markdown-body">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{streamText}</ReactMarkdown>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400 animate-pulse">
                        Sedang berpikir...
                      </span>
                    )}
                  </div>
                </div>
              )}

              {error && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-300">
                  {error}
                </div>
              )}
              <div ref={bottomRef} />
            </div>
          )}
        </div>

        {/* Input Composer */}
        <div className="border-t border-slate-800/80 bg-slate-900/40 px-3 sm:px-8 py-2.5 sm:py-4">
          <div className="mx-auto max-w-3xl space-y-2.5">
            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {attachments.map((att, idx) => (
                  <div
                    key={idx}
                    className="relative rounded-xl border border-slate-700 bg-slate-900 p-1"
                  >
                    <img
                      src={`data:${att.mime_type};base64,${att.data_base64}`}
                      alt={att.name}
                      className="h-16 w-16 rounded-lg object-cover"
                    />
                    <button
                      onClick={() =>
                        setAttachments((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="absolute -right-1.5 -top-1.5 rounded-full bg-slate-800 p-0.5 text-slate-300 hover:text-white border border-slate-600"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-end gap-1 sm:gap-2 rounded-2xl border border-slate-700/80 bg-slate-950 p-1.5 sm:p-2 focus-within:border-indigo-500/70 transition">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => handleImagePick(e.target.files)}
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => handleImagePick(e.target.files)}
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                title="Lampirkan gambar dari galeri"
                className="rounded-xl p-2 sm:p-2.5 text-slate-400 hover:bg-slate-800 hover:text-indigo-300 transition shrink-0"
              >
                <ImagePlus className="h-5 w-5" />
              </button>
              <button
                onClick={() => cameraInputRef.current?.click()}
                title="Ambil foto dengan kamera"
                className="sm:hidden rounded-xl p-2 text-slate-400 hover:bg-slate-800 hover:text-indigo-300 transition shrink-0"
              >
                <Camera className="h-5 w-5" />
              </button>
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="Ketik pesan ke AI..."
                className="max-h-36 flex-1 min-w-0 resize-none bg-transparent py-2 text-base sm:text-sm text-white placeholder:text-slate-500 focus:outline-none"
              />
              {streaming ? (
                <button
                  onClick={handleStop}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 sm:px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-rose-500 transition shrink-0"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span className="hidden sm:inline">Stop</span>
                </button>
              ) : (
                <button
                  onClick={() => handleSend()}
                  disabled={!input.trim() && attachments.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 sm:px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 transition disabled:opacity-40 shrink-0"
                >
                  <Send className="h-4 w-4" />
                  <span className="hidden sm:inline">Kirim</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
