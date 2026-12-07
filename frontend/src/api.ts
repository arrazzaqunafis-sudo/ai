import type {
  AgentEvent,
  AgentToolInfo,
  AppSettings,
  ChatAttachment,
  ChatConversation,
  ChatSummary,
  MLDataset,
  MLModelMeta,
  PredictResponse,
  RagDocument,
  RagQueryResult,
} from './types';

const SERVER_URL_KEY = 'aether_server_url';

export function getApiBaseUrl(): string {
  try {
    return (localStorage.getItem(SERVER_URL_KEY) || '').trim().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function setApiBaseUrl(url: string): string {
  const cleaned = url.trim().replace(/\/+$/, '');
  try {
    if (cleaned) {
      localStorage.setItem(SERVER_URL_KEY, cleaned);
    } else {
      localStorage.removeItem(SERVER_URL_KEY);
    }
  } catch {
    // ignore storage restriction
  }
  return cleaned;
}

function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const base = getApiBaseUrl();
  return base ? `${base}${path}` : path;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(resolveApiUrl(url), init);
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      msg = data.detail || data.message || msg;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

async function streamPostSSE<T>(
  url: string,
  body: unknown,
  onEvent: (event: T) => void,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch(resolveApiUrl(url), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      msg = data.detail || data.message || msg;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  if (!res.body) {
    throw new Error('Streaming response body kosong.');
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split('\n\n');
    buffer = parts.pop() || '';
    for (const part of parts) {
      const lines = part.split('\n');
      for (const line of lines) {
        if (line.startsWith('data: ')) {
          const jsonStr = line.slice(6).trim();
          if (jsonStr) {
            try {
              onEvent(JSON.parse(jsonStr) as T);
            } catch {
              // ignore malformed SSE fragment
            }
          }
        }
      }
    }
  }
}

export const api = {
  // Settings & Health
  checkHealth: () =>
    request<{ status: string; has_api_key: boolean; default_model: string }>('/api/health'),
  getSettings: () => request<AppSettings>('/api/settings'),
  updateSettings: (payload: Partial<{
    gemini_api_key: string;
    default_model: string;
    embedding_model: string;
    temperature: number;
    system_prompt: string;
  }>) =>
    request<AppSettings>('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  clearApiKey: () =>
    request<AppSettings>('/api/settings/clear-key', { method: 'POST' }),
  testConnection: (payload: { gemini_api_key?: string; model?: string }) =>
    request<{ ok: boolean; model: string; message: string }>('/api/settings/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  // Chat
  listChats: () => request<ChatSummary[]>('/api/chats'),
  createChat: (payload?: { title?: string; model?: string; system_prompt?: string; temperature?: number }) =>
    request<ChatConversation>('/api/chats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {}),
    }),
  getChat: (chatId: string) => request<ChatConversation>(`/api/chats/${chatId}`),
  updateChat: (chatId: string, payload: { title?: string; model?: string; system_prompt?: string; temperature?: number }) =>
    request<ChatConversation>(`/api/chats/${chatId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  deleteChat: (chatId: string) =>
    request<{ deleted: boolean }>(`/api/chats/${chatId}`, { method: 'DELETE' }),
  streamChat: (
    chatId: string,
    payload: {
      content: string;
      model?: string;
      system_prompt?: string;
      temperature?: number;
      attachments?: ChatAttachment[];
    },
    onEvent: (ev: { type: 'delta'; text: string } | { type: 'done'; conversation: ChatConversation } | { type: 'error'; message: string }) => void,
    signal?: AbortSignal
  ) => streamPostSSE(`/api/chats/${chatId}/stream`, payload, onEvent, signal),

  // RAG
  listRagDocs: () => request<RagDocument[]>('/api/rag/documents'),
  uploadRagDoc: async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<RagDocument>('/api/rag/upload', { method: 'POST', body: fd });
  },
  deleteRagDoc: (docId: string) =>
    request<{ deleted: boolean }>(`/api/rag/documents/${docId}`, { method: 'DELETE' }),
  queryRag: (payload: { question: string; top_k?: number; doc_ids?: string[]; model?: string }) =>
    request<RagQueryResult>('/api/rag/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  // AutoML
  listDatasets: () => request<MLDataset[]>('/api/ml/datasets'),
  uploadDataset: async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<MLDataset>('/api/ml/datasets/upload', { method: 'POST', body: fd });
  },
  createSampleDataset: (sample_name: 'iris' | 'customer_churn' | 'house_prices') =>
    request<MLDataset>('/api/ml/datasets/sample', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sample_name }),
    }),
  deleteDataset: (datasetId: string) =>
    request<{ deleted: boolean }>(`/api/ml/datasets/${datasetId}`, { method: 'DELETE' }),
  listModels: () => request<MLModelMeta[]>('/api/ml/models'),
  trainModel: (payload: {
    dataset_id: string;
    target_column: string;
    task_type: string;
    algorithm: string;
    test_size: number;
    model_name?: string;
  }) =>
    request<MLModelMeta>('/api/ml/train', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  deleteModel: (modelId: string) =>
    request<{ deleted: boolean }>(`/api/ml/models/${modelId}`, { method: 'DELETE' }),
  predictModel: (modelId: string, features: Record<string, unknown>) =>
    request<PredictResponse>(`/api/ml/models/${modelId}/predict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ features }),
    }),
  explainModel: (modelId: string) =>
    request<{ model_id: string; explanation: string }>(`/api/ml/models/${modelId}/explain`, {
      method: 'POST',
    }),

  // Agent
  listAgentTools: () => request<AgentToolInfo[]>('/api/agent/tools'),
  runAgentStream: (
    payload: { goal: string; model?: string; max_steps?: number },
    onEvent: (ev: AgentEvent) => void,
    signal?: AbortSignal
  ) => streamPostSSE('/api/agent/run', payload, onEvent, signal),
};
