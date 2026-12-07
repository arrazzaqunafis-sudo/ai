import { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Globe,
  KeyRound,
  Loader2,
  ShieldAlert,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { api, getApiBaseUrl, setApiBaseUrl } from '../api';
import type { AppSettings } from '../types';

interface SettingsModalProps {
  settings: AppSettings;
  onClose: () => void;
  onUpdated: (s: AppSettings) => void;
  onRefreshSettings?: () => void;
  canInstallApp?: boolean;
  isStandalone?: boolean;
  onInstallApp?: () => void;
}

export function SettingsModal({
  settings,
  onClose,
  onUpdated,
  onRefreshSettings,
  canInstallApp,
  isStandalone,
  onInstallApp,
}: SettingsModalProps) {
  const [apiKey, setApiKey] = useState('');
  const [defaultModel, setDefaultModel] = useState(settings.default_model);
  const [customModel, setCustomModel] = useState('');
  const [temperature, setTemperature] = useState(settings.temperature);
  const [systemPrompt, setSystemPrompt] = useState(settings.system_prompt);
  const [serverUrl, setServerUrl] = useState(() => getApiBaseUrl());
  const [serverStatus, setServerStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [checkingServer, setCheckingServer] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const effectiveModel = customModel.trim() || defaultModel;

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      setApiBaseUrl(serverUrl);
      const updated = await api.updateSettings({
        ...(apiKey.trim() ? { gemini_api_key: apiKey.trim() } : {}),
        default_model: effectiveModel,
        temperature,
        system_prompt: systemPrompt,
      });
      onUpdated(updated);
      setApiKey('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setSaving(false);
    }
  };

  const handleTestServer = async () => {
    setCheckingServer(true);
    setServerStatus(null);
    try {
      const normalized = setApiBaseUrl(serverUrl);
      setServerUrl(normalized);
      const health = await api.checkHealth();
      onRefreshSettings?.();
      setServerStatus({
        ok: health.status === 'ok',
        message: `Terhubung ke server (${normalized || window.location.origin}) • Model: ${health.default_model}`,
      });
    } catch (err) {
      setServerStatus({
        ok: false,
        message:
          err instanceof Error
            ? `Gagal terhubung ke server: ${err.message}`
            : 'Gagal terhubung ke server backend.',
      });
    } finally {
      setCheckingServer(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.testConnection({
        gemini_api_key: apiKey.trim() || undefined,
        model: effectiveModel,
      });
      setTestResult({ ok: res.ok, message: res.message });
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Koneksi gagal.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleClearKey = async () => {
    setSaving(true);
    try {
      const updated = await api.clearApiKey();
      onUpdated(updated);
      setApiKey('');
      setTestResult(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm sm:p-4">
      <div className="flex max-h-[92dvh] w-full max-w-xl flex-col rounded-t-2xl sm:rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden pb-safe sm:pb-0">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 sm:px-6 py-3.5 sm:py-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-white">Pengaturan & Aplikasi HP</h2>
              <p className="text-[11px] sm:text-xs text-slate-400">Konfigurasi Gemini API, Server & Instalasi Mobile</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* API Key */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Google Gemini API Key
              </label>
              {settings.has_api_key ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Tersimpan ({settings.api_key_masked})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-300">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Belum diatur
                </span>
              )}
            </div>
            <div className="flex gap-2">
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={
                  settings.has_api_key
                    ? 'Masukkan key baru untuk mengganti (opsional)...'
                    : 'AIzaSy...'
                }
                className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
              />
              {settings.has_api_key && (
                <button
                  onClick={handleClearKey}
                  disabled={saving}
                  title="Hapus API key tersimpan"
                  className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 text-rose-400 hover:bg-rose-500/20 transition"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
            <p className="text-xs text-slate-400">
              Key disimpan secara lokal di <code className="text-slate-300">backend/data/config.json</code>.
              AutoML & pencarian dokumen TF-IDF tetap berjalan walau tanpa API key.
            </p>
          </div>

          {/* Model Selection */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Model Gemini Default
              </label>
              <select
                value={defaultModel}
                onChange={(e) => setDefaultModel(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
              >
                {settings.available_models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.id})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Atau Custom Model ID
              </label>
              <input
                type="text"
                value={customModel}
                onChange={(e) => setCustomModel(e.target.value)}
                placeholder="mis. gemini-3.5-flash-lite"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Temperature */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Temperature Kreativitas
              </label>
              <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs font-mono text-indigo-300">
                {temperature.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.05}
              value={temperature}
              onChange={(e) => setTemperature(parseFloat(e.target.value))}
              className="w-full accent-indigo-500"
            />
          </div>

          {/* System Prompt */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              System Prompt Default
            </label>
            <textarea
              rows={3}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {/* Mobile App Install & Backend Server URL */}
          <div className="rounded-2xl border border-indigo-500/25 bg-indigo-500/5 p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-300">
                <Smartphone className="h-4 w-4" />
                Aplikasi HP (Android & iPhone)
              </div>
              {isStandalone && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-400">
                  <CheckCircle2 className="h-3 w-3" /> Terpasang
                </span>
              )}
            </div>

            {canInstallApp && onInstallApp && (
              <button
                onClick={onInstallApp}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 transition shadow-md shadow-indigo-500/20"
              >
                <Download className="h-4 w-4" />
                Install AetherAI ke Layar Utama HP
              </button>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px] text-slate-300">
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 space-y-1">
                <p className="font-semibold text-white">Android (Chrome / Edge)</p>
                <p className="text-slate-400 leading-relaxed">
                  Buka alamat server lewat Chrome, lalu ketuk menu <strong>⋮ → Instal aplikasi</strong> atau{' '}
                  <strong>Tambahkan ke layar utama</strong>.
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 space-y-1">
                <p className="font-semibold text-white">iPhone / iPad (Safari)</p>
                <p className="text-slate-400 leading-relaxed">
                  Buka lewat <strong>Safari</strong>, ketuk tombol <strong>Bagikan (Share ↑)</strong> lalu pilih{' '}
                  <strong>Tambah ke Layar Utama</strong>.
                </p>
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                <Globe className="h-3.5 w-3.5 text-slate-400" />
                Alamat Server Backend (Opsional)
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.target.value)}
                  placeholder="Kosongkan = otomatis, atau mis. http://192.168.1.10:8000"
                  className="flex-1 min-w-0 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-base sm:text-xs text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  onClick={handleTestServer}
                  disabled={checkingServer}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 transition shrink-0 disabled:opacity-50"
                >
                  {checkingServer && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Uji
                </button>
              </div>
              {serverStatus && (
                <p
                  className={`text-[11px] ${
                    serverStatus.ok ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {serverStatus.message}
                </p>
              )}
            </div>
          </div>

          {/* Test Result */}
          {testResult && (
            <div
              className={`rounded-xl border p-3 text-xs ${
                testResult.ok
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
              }`}
            >
              <p className="font-semibold mb-0.5">
                {testResult.ok ? 'Koneksi Berhasil' : 'Koneksi Gagal'}
              </p>
              <p className="opacity-90 break-words">{testResult.message}</p>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              {error}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-900/80 px-4 sm:px-6 py-3.5 sm:py-4 shrink-0">
          <button
            onClick={handleTest}
            disabled={testing}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-3.5 sm:px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 transition disabled:opacity-50"
          >
            {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Uji Gemini
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="rounded-xl px-3 sm:px-4 py-2 text-xs font-medium text-slate-400 hover:text-white transition"
            >
              Batal
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 sm:px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 transition disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Simpan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
