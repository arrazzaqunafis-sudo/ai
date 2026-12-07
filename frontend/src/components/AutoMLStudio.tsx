import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Activity,
  BarChart3,
  BrainCircuit,
  Database,
  Loader2,
  Play,
  Sparkles,
  Table2,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../api';
import type { MLDataset, MLModelMeta, PredictResponse } from '../types';

export function AutoMLStudio() {
  const [datasets, setDatasets] = useState<MLDataset[]>([]);
  const [models, setModels] = useState<MLModelMeta[]>([]);
  const [selectedDataset, setSelectedDataset] = useState<MLDataset | null>(null);
  const [selectedModel, setSelectedModel] = useState<MLModelMeta | null>(null);
  const [viewMode, setViewMode] = useState<'dataset' | 'model'>('dataset');

  // Training form
  const [targetCol, setTargetCol] = useState('');
  const [taskType, setTaskType] = useState<'auto' | 'classification' | 'regression'>('auto');
  const [algorithm, setAlgorithm] = useState('auto');
  const [testSize, setTestSize] = useState(0.2);

  // Loading states
  const [uploading, setUploading] = useState(false);
  const [training, setTraining] = useState(false);
  const [predicting, setPredicting] = useState(false);
  const [explaining, setExplaining] = useState(false);

  // Prediction & AI Explanation
  const [featureInputs, setFeatureInputs] = useState<Record<string, string | number>>({});
  const [prediction, setPrediction] = useState<PredictResponse | null>(null);
  const [aiExplanation, setAiExplanation] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<'sidebar' | 'workbench'>('sidebar');

  const fileRef = useRef<HTMLInputElement | null>(null);

  const refreshAll = async () => {
    const [ds, ms] = await Promise.all([api.listDatasets(), api.listModels()]);
    setDatasets(ds);
    setModels(ms);
    if (!selectedDataset && ds.length > 0) {
      selectDataset(ds[0]);
    }
    if (!selectedModel && ms.length > 0) {
      selectModel(ms[0], false);
    }
  };

  useEffect(() => {
    refreshAll().catch(() => {});
  }, []);

  const selectDataset = (ds: MLDataset) => {
    setSelectedDataset(ds);
    const lastCol = ds.columns[ds.columns.length - 1]?.name || '';
    setTargetCol(lastCol);
    setViewMode('dataset');
    setMobileTab('workbench');
    setError(null);
  };

  const selectModel = (m: MLModelMeta, switchView = true) => {
    setSelectedModel(m);
    const defaults: Record<string, string | number> = {};
    m.feature_schema.forEach((f) => {
      defaults[f.name] = f.default;
    });
    setFeatureInputs(defaults);
    setPrediction(null);
    setAiExplanation(null);
    if (switchView) {
      setViewMode('model');
      setMobileTab('workbench');
    }
    setError(null);
  };

  const handleUpload = async (file: File | null) => {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const ds = await api.uploadDataset(file);
      const list = await api.listDatasets();
      setDatasets(list);
      selectDataset(ds);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengunggah CSV.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleLoadSample = async (sample: 'iris' | 'customer_churn' | 'house_prices') => {
    setUploading(true);
    setError(null);
    try {
      const ds = await api.createSampleDataset(sample);
      const list = await api.listDatasets();
      setDatasets(list);
      selectDataset(ds);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat dataset contoh.');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteDataset = async (id: string) => {
    await api.deleteDataset(id);
    const list = await api.listDatasets();
    setDatasets(list);
    if (selectedDataset?.id === id) {
      setSelectedDataset(list[0] || null);
    }
  };

  const handleDeleteModel = async (id: string) => {
    await api.deleteModel(id);
    const list = await api.listModels();
    setModels(list);
    if (selectedModel?.id === id) {
      if (list[0]) selectModel(list[0]);
      else {
        setSelectedModel(null);
        setViewMode('dataset');
      }
    }
  };

  const handleTrain = async () => {
    if (!selectedDataset || !targetCol || training) return;
    setTraining(true);
    setError(null);
    try {
      const trained = await api.trainModel({
        dataset_id: selectedDataset.id,
        target_column: targetCol,
        task_type: taskType,
        algorithm,
        test_size: testSize,
      });
      const list = await api.listModels();
      setModels(list);
      selectModel(trained, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal melatih model.');
    } finally {
      setTraining(false);
    }
  };

  const handlePredict = async () => {
    if (!selectedModel || predicting) return;
    setPredicting(true);
    setError(null);
    try {
      const res = await api.predictModel(selectedModel.id, featureInputs);
      setPrediction(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menjalankan prediksi.');
    } finally {
      setPredicting(false);
    }
  };

  const handleExplain = async () => {
    if (!selectedModel || explaining) return;
    setExplaining(true);
    setError(null);
    try {
      const res = await api.explainModel(selectedModel.id);
      setAiExplanation(res.explanation);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menganalisis model dengan Gemini.');
    } finally {
      setExplaining(false);
    }
  };

  return (
    <div className="flex h-full flex-col lg:flex-row overflow-hidden bg-slate-950">
      {/* Mobile View Switcher (< lg) */}
      <div className="flex lg:hidden items-center gap-1.5 border-b border-slate-800/80 bg-slate-900/50 px-3 py-2 shrink-0">
        <button
          onClick={() => setMobileTab('sidebar')}
          className={`flex-1 rounded-xl py-1.5 text-xs font-semibold transition ${
            mobileTab === 'sidebar'
              ? 'bg-violet-600 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Data & Model ({datasets.length}/{models.length})
        </button>
        <button
          onClick={() => setMobileTab('workbench')}
          className={`flex-1 rounded-xl py-1.5 text-xs font-semibold transition ${
            mobileTab === 'workbench'
              ? 'bg-violet-600 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Latih & Prediksi
        </button>
      </div>

      {/* Left Sidebar: Datasets & Trained Models */}
      <aside
        className={`${
          mobileTab === 'sidebar' ? 'flex flex-1' : 'hidden'
        } lg:flex lg:flex-none w-full lg:w-84 shrink-0 lg:border-r border-slate-800/80 bg-slate-900/40 flex-col overflow-y-auto`}
      >
        <div className="p-4 border-b border-slate-800/80 space-y-3">
          <div className="flex items-center gap-2">
            <BrainCircuit className="h-4 w-4 text-violet-400" />
            <h3 className="text-sm font-semibold text-white">AutoML Workbench</h3>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={(e) => handleUpload(e.target.files?.[0] || null)}
          />
          <button
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-violet-500 transition disabled:opacity-50"
          >
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            Unggah Dataset CSV
          </button>

          <div className="space-y-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Dataset Contoh (1-Klik)
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                onClick={() => handleLoadSample('iris')}
                disabled={uploading}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-300 hover:border-violet-500/50 hover:text-white transition"
              >
                Iris
              </button>
              <button
                onClick={() => handleLoadSample('customer_churn')}
                disabled={uploading}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-300 hover:border-violet-500/50 hover:text-white transition"
              >
                Churn
              </button>
              <button
                onClick={() => handleLoadSample('house_prices')}
                disabled={uploading}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-300 hover:border-violet-500/50 hover:text-white transition"
              >
                Properti
              </button>
            </div>
          </div>
        </div>

        {/* Datasets List */}
        <div className="p-3 space-y-2 border-b border-slate-800/80">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Dataset ({datasets.length})
            </span>
          </div>
          {datasets.length === 0 ? (
            <p className="px-1 py-2 text-xs text-slate-500">Belum ada dataset.</p>
          ) : (
            datasets.map((ds) => (
              <div
                key={ds.id}
                onClick={() => selectDataset(ds)}
                className={`group flex items-center justify-between gap-2 rounded-xl border p-2.5 cursor-pointer transition ${
                  viewMode === 'dataset' && selectedDataset?.id === ds.id
                    ? 'border-violet-500/50 bg-violet-500/15 text-white'
                    : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Database className="h-3.5 w-3.5 shrink-0 text-violet-400" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium">{ds.name}</p>
                    <p className="text-[10px] text-slate-400">
                      {ds.row_count} baris • {ds.col_count} kolom
                    </p>
                  </div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteDataset(ds.id);
                  }}
                  className="opacity-80 lg:opacity-0 lg:group-hover:opacity-100 rounded p-1 text-slate-400 hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        {/* Trained Models List */}
        <div className="p-3 space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Model Terlatih ({models.length})
            </span>
          </div>
          {models.length === 0 ? (
            <p className="px-1 py-2 text-xs text-slate-500">Belum ada model terlatih.</p>
          ) : (
            models.map((m) => (
              <div
                key={m.id}
                onClick={() => selectModel(m)}
                className={`group flex items-center justify-between gap-2 rounded-xl border p-2.5 cursor-pointer transition ${
                  viewMode === 'model' && selectedModel?.id === m.id
                    ? 'border-indigo-500/50 bg-indigo-500/15 text-white'
                    : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Activity className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium">{m.name}</p>
                    <p className="text-[10px] text-slate-400">
                      {m.task_type} • {m.metrics.primary_metric.toUpperCase()}{' '}
                      {(m.metrics.primary_score * (m.task_type === 'classification' ? 100 : 1)).toFixed(
                        m.task_type === 'classification' ? 1 : 3
                      )}
                      {m.task_type === 'classification' ? '%' : ''}
                    </p>
                  </div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteModel(m.id);
                  }}
                  className="opacity-80 lg:opacity-0 lg:group-hover:opacity-100 rounded p-1 text-slate-400 hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div
        className={`${
          mobileTab === 'workbench' ? 'block' : 'hidden'
        } lg:block flex-1 overflow-y-auto p-4 sm:p-6 space-y-6`}
      >
        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-300">
            {error}
          </div>
        )}

        {/* Top View Switcher */}
        {(selectedDataset || selectedModel) && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <h2 className="text-base font-semibold text-white">
                {viewMode === 'dataset'
                  ? `Inspeksi & Latih Model: ${selectedDataset?.name || ''}`
                  : `Evaluasi & Prediksi Model: ${selectedModel?.name || ''}`}
              </h2>
              <p className="text-xs text-slate-400">
                Engine scikit-learn lokal (tanpa biaya API) + interpretasi opsional Gemini AI
              </p>
            </div>
            <div className="flex rounded-xl border border-slate-800 bg-slate-900 p-1 text-xs">
              <button
                onClick={() => setViewMode('dataset')}
                disabled={!selectedDataset}
                className={`rounded-lg px-3 py-1.5 font-medium transition ${
                  viewMode === 'dataset'
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-400 hover:text-white disabled:opacity-40'
                }`}
              >
                Dataset & Latih
              </button>
              <button
                onClick={() => setViewMode('model')}
                disabled={!selectedModel}
                className={`rounded-lg px-3 py-1.5 font-medium transition ${
                  viewMode === 'model'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-white disabled:opacity-40'
                }`}
              >
                Hasil & Prediksi
              </button>
            </div>
          </div>
        )}

        {!selectedDataset && !selectedModel && (
          <div className="mx-auto max-w-xl pt-14 text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-500/15 border border-violet-500/30 text-violet-400">
              <BrainCircuit className="h-7 w-7" />
            </div>
            <h3 className="text-xl font-semibold text-white">
              Mesin Machine Learning & AutoML
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Unggah dataset CSV Anda atau klik salah satu <strong>Dataset Contoh</strong> di panel
              kiri untuk melatih model klasifikasi maupun regresi secara otomatis.
            </p>
          </div>
        )}

        {/* DATASET + TRAINER VIEW */}
        {viewMode === 'dataset' && selectedDataset && (
          <div className="space-y-6">
            {/* Training Controls */}
            <div className="rounded-2xl border border-violet-500/30 bg-slate-900/70 p-5 space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Sparkles className="h-4 w-4 text-violet-400" />
                Konfigurasi Pelatihan AutoML
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Kolom Target (Prediksi)
                  </label>
                  <select
                    value={targetCol}
                    onChange={(e) => setTargetCol(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  >
                    {selectedDataset.columns.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name} ({c.kind})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Jenis Tugas ML
                  </label>
                  <select
                    value={taskType}
                    onChange={(e) =>
                      setTaskType(e.target.value as 'auto' | 'classification' | 'regression')
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  >
                    <option value="auto">Deteksi Otomatis</option>
                    <option value="classification">Klasifikasi (Kategori)</option>
                    <option value="regression">Regresi (Angka)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Algoritma
                  </label>
                  <select
                    value={algorithm}
                    onChange={(e) => setAlgorithm(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  >
                    <option value="auto">AutoML (Bandingkan Semua)</option>
                    <option value="RandomForest">Random Forest</option>
                    <option value="GradientBoosting">Gradient Boosting</option>
                    <option value="DecisionTree">Decision Tree</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <span>Data Uji (Test Split)</span>
                    <span className="text-violet-300">{Math.round(testSize * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={0.4}
                    step={0.05}
                    value={testSize}
                    onChange={(e) => setTestSize(parseFloat(e.target.value))}
                    className="w-full accent-violet-500 mt-2"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  onClick={handleTrain}
                  disabled={training || !targetCol}
                  className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-violet-500 transition disabled:opacity-50 shadow-lg shadow-violet-600/20"
                >
                  {training ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Melatih & Mengevaluasi Model...
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4 fill-current" />
                      Latih Model AI Sekarang
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Column Summary */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                <BarChart3 className="h-4 w-4 text-indigo-400" />
                Ringkasan Kolom ({selectedDataset.row_count} baris × {selectedDataset.col_count} kolom)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                {selectedDataset.columns.map((c) => (
                  <div
                    key={c.name}
                    className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-100 truncate">{c.name}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] ${
                          c.kind === 'numeric'
                            ? 'bg-cyan-500/15 text-cyan-300'
                            : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {c.kind}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Unik: {c.unique_count} • Kosong: {c.missing_count}
                      {c.mean !== undefined ? ` • Rata²: ${c.mean}` : ''}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Preview Table */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                <Table2 className="h-4 w-4 text-emerald-400" />
                Pratinjau Data (12 Baris Pertama)
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      {selectedDataset.columns.map((c) => (
                        <th key={c.name} className="px-3 py-2 font-semibold whitespace-nowrap">
                          {c.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {selectedDataset.preview.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-800/30">
                        {selectedDataset.columns.map((c) => (
                          <td key={c.name} className="px-3 py-2 text-slate-300 whitespace-nowrap">
                            {String(row[c.name] ?? '')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* MODEL EVALUATION & PREDICTION VIEW */}
        {viewMode === 'model' && selectedModel && (
          <div className="space-y-6">
            {/* Metrics Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                <p className="text-[11px] text-slate-400">Algoritma Terbaik</p>
                <p className="mt-1 text-base font-bold text-white">{selectedModel.best_algorithm}</p>
                <p className="text-[11px] text-indigo-300 capitalize">{selectedModel.task_type}</p>
              </div>

              {selectedModel.task_type === 'classification' ? (
                <>
                  <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
                    <p className="text-[11px] text-emerald-300">Akurasi (Test)</p>
                    <p className="mt-1 text-2xl font-bold text-white">
                      {((selectedModel.metrics.accuracy || 0) * 100).toFixed(1)}%
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                    <p className="text-[11px] text-slate-400">F1-Score (Weighted)</p>
                    <p className="mt-1 text-2xl font-bold text-white">
                      {((selectedModel.metrics.f1_weighted || 0) * 100).toFixed(1)}%
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                    <p className="text-[11px] text-slate-400">Precision / Recall</p>
                    <p className="mt-1 text-lg font-bold text-white">
                      {((selectedModel.metrics.precision_weighted || 0) * 100).toFixed(1)}% /{' '}
                      {((selectedModel.metrics.recall_weighted || 0) * 100).toFixed(1)}%
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
                    <p className="text-[11px] text-emerald-300">R² Score</p>
                    <p className="mt-1 text-2xl font-bold text-white">
                      {(selectedModel.metrics.r2 || 0).toFixed(4)}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                    <p className="text-[11px] text-slate-400">RMSE</p>
                    <p className="mt-1 text-2xl font-bold text-white">
                      {(selectedModel.metrics.rmse || 0).toFixed(2)}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                    <p className="text-[11px] text-slate-400">MAE</p>
                    <p className="mt-1 text-2xl font-bold text-white">
                      {(selectedModel.metrics.mae || 0).toFixed(2)}
                    </p>
                  </div>
                </>
              )}
            </div>

            {/* Leaderboard & Feature Importance */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Leaderboard Perbandingan Algoritma
                </h4>
                <div className="space-y-2.5">
                  {selectedModel.leaderboard.map((row) => {
                    const pct =
                      selectedModel.task_type === 'classification'
                        ? Math.max(0, Math.min(100, row.primary_score * 100))
                        : Math.max(0, Math.min(100, row.primary_score * 100));
                    return (
                      <div key={row.algorithm} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-slate-200">{row.algorithm}</span>
                          <span className="font-mono text-indigo-300">
                            {row.primary_metric.toUpperCase()}:{' '}
                            {selectedModel.task_type === 'classification'
                              ? `${(row.primary_score * 100).toFixed(1)}%`
                              : row.primary_score.toFixed(4)}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Fitur Paling Berpengaruh (Feature Importance)
                </h4>
                {selectedModel.feature_importances.length === 0 ? (
                  <p className="text-xs text-slate-500">Tidak tersedia untuk algoritma ini.</p>
                ) : (
                  <div className="space-y-2.5">
                    {selectedModel.feature_importances.slice(0, 6).map((fi) => (
                      <div key={fi.feature} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-200 truncate">{fi.feature}</span>
                          <span className="font-mono text-emerald-300">
                            {(fi.importance * 100).toFixed(1)}%
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{ width: `${Math.min(100, fi.importance * 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Live Prediction Form */}
            <div className="rounded-2xl border border-indigo-500/30 bg-slate-900/70 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-white">
                    Simulator Prediksi Real-Time (Target: {selectedModel.target_column})
                  </h4>
                  <p className="text-xs text-slate-400">
                    Masukkan nilai fitur untuk menguji prediksi model secara langsung
                  </p>
                </div>
                <button
                  onClick={handleExplain}
                  disabled={explaining}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3.5 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25 transition disabled:opacity-50"
                >
                  {explaining ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  Analisis Model dengan Gemini AI
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {selectedModel.feature_schema.map((field) => (
                  <div key={field.name} className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-300">
                      {field.name}
                    </label>
                    {field.kind === 'categorical' && field.options ? (
                      <select
                        value={String(featureInputs[field.name] ?? field.default)}
                        onChange={(e) =>
                          setFeatureInputs((prev) => ({
                            ...prev,
                            [field.name]: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                      >
                        {field.options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="number"
                        step="any"
                        value={featureInputs[field.name] ?? field.default}
                        onChange={(e) =>
                          setFeatureInputs((prev) => ({
                            ...prev,
                            [field.name]: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                      />
                    )}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                <button
                  onClick={handlePredict}
                  disabled={predicting}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 transition disabled:opacity-50"
                >
                  {predicting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4 fill-current" />
                  )}
                  Jalankan Prediksi
                </button>

                {prediction && (
                  <div className="flex-1 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-[11px] text-emerald-300">
                        Hasil Prediksi ({prediction.target_column})
                      </p>
                      <p className="text-xl font-bold text-white">{String(prediction.prediction)}</p>
                    </div>
                    {prediction.probabilities && (
                      <div className="flex flex-wrap gap-2">
                        {Object.entries(prediction.probabilities).map(([cls, pr]) => (
                          <span
                            key={cls}
                            className="rounded-lg bg-slate-950/80 border border-slate-700 px-2.5 py-1 text-xs text-slate-200"
                          >
                            {cls}: <strong className="text-emerald-300">{(pr * 100).toFixed(1)}%</strong>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {aiExplanation && (
                <div className="mt-4 rounded-xl border border-indigo-500/30 bg-slate-950/80 p-4 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-indigo-300">
                    <Sparkles className="h-4 w-4" />
                    Interpretasi Data Scientist (Gemini AI)
                  </div>
                  <div className="markdown-body text-xs text-slate-200">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{aiExplanation}</ReactMarkdown>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
