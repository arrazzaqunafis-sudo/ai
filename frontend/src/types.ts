export type EngineTab = 'chat' | 'rag' | 'automl' | 'agent';

export interface ModelOption {
  id: string;
  name: string;
  description: string;
}

export interface AppSettings {
  has_api_key: boolean;
  api_key_masked: string;
  default_model: string;
  embedding_model: string;
  temperature: number;
  system_prompt: string;
  available_models: ModelOption[];
}

export interface ChatAttachment {
  name: string;
  mime_type: string;
  data_base64: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  attachments?: ChatAttachment[];
  created_at?: string;
}

export interface ChatSummary {
  id: string;
  title: string;
  model: string;
  message_count: number;
  created_at?: string;
  updated_at?: string;
}

export interface ChatConversation {
  id: string;
  title: string;
  model: string;
  system_prompt: string;
  temperature: number;
  created_at?: string;
  updated_at?: string;
  messages: ChatMessage[];
}

export interface RagDocument {
  id: string;
  filename: string;
  char_count: number;
  chunk_count: number;
  embedding_mode: string;
  created_at: string;
}

export interface RagSource {
  chunk_id: string;
  doc_id: string;
  filename: string;
  chunk_index: number;
  score: number;
  text: string;
}

export interface RagQueryResult {
  answer: string;
  retrieval_mode: string;
  sources: RagSource[];
}

export interface DatasetColumn {
  name: string;
  dtype: string;
  kind: 'numeric' | 'categorical';
  unique_count: number;
  missing_count: number;
  sample_values: (string | number | null)[];
  min?: number;
  max?: number;
  mean?: number;
}

export interface MLDataset {
  id: string;
  name: string;
  created_at: string;
  row_count: number;
  col_count: number;
  columns: DatasetColumn[];
  preview: Record<string, unknown>[];
}

export interface FeatureSchemaItem {
  name: string;
  kind: 'numeric' | 'categorical';
  default: string | number;
  min?: number;
  max?: number;
  options?: string[];
}

export interface MLModelMeta {
  id: string;
  name: string;
  dataset_id: string;
  dataset_name: string;
  target_column: string;
  task_type: 'classification' | 'regression';
  best_algorithm: string;
  train_rows: number;
  test_rows: number;
  metrics: {
    primary_metric: string;
    primary_score: number;
    accuracy?: number;
    f1_weighted?: number;
    precision_weighted?: number;
    recall_weighted?: number;
    labels?: string[];
    confusion_matrix?: number[][];
    r2?: number;
    rmse?: number;
    mae?: number;
    sample_predictions?: { actual: number; predicted: number }[];
  };
  leaderboard: {
    algorithm: string;
    primary_metric: string;
    primary_score: number;
    secondary: Record<string, number>;
  }[];
  feature_importances: { feature: string; importance: number }[];
  feature_schema: FeatureSchemaItem[];
  created_at: string;
}

export interface PredictResponse {
  model_id: string;
  target_column: string;
  task_type: 'classification' | 'regression';
  prediction: string | number;
  probabilities: Record<string, number> | null;
  input_used: Record<string, unknown>;
}

export interface AgentToolInfo {
  name: string;
  description: string;
}

export type AgentEvent =
  | { type: 'status'; message: string }
  | { type: 'thought'; step: number; text: string }
  | { type: 'tool_call'; step: number; tool: string; args: Record<string, unknown> }
  | { type: 'tool_result'; step: number; tool: string; result: unknown }
  | { type: 'final_answer'; step: number; text: string }
  | { type: 'error'; message: string };
