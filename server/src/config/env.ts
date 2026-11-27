import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  localStorePath:
    process.env.LOCAL_STORE_PATH ||
    path.resolve(__dirname, '../../data/local-store.json'),

  // Supabase
  supabaseUrl: process.env.SUPABASE_URL || '',
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY || '',
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',

  // AI Inference (Covexcode / OpenAI-compatible)
  covexcodeApiKey: process.env.COVEXCODE_API_KEY || '',
  covexcodeBaseUrl: process.env.COVEXCODE_BASE_URL || '',
  covexcodeModel: process.env.COVEXCODE_MODEL || '',

  openaiApiKey: process.env.OPENAI_API_KEY || '',
  openaiBaseUrl: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
  openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',

  aiMaxTokens: Number(process.env.AI_MAX_TOKENS || 1800),
  aiTimeoutMs: Number(process.env.AI_TIMEOUT_MS || 20000),
  aiMaxRetries: Number(process.env.AI_MAX_RETRIES || 2),

  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60000),
  rateLimitMaxRequests: Number(process.env.RATE_LIMIT_MAX_REQUESTS || 150),
  aiRateLimitMaxRequests: Number(process.env.AI_RATE_LIMIT_MAX_REQUESTS || 30),
};

export function isSupabaseConfigured(): boolean {
  return Boolean(env.supabaseUrl && env.supabaseAnonKey && env.supabaseServiceRoleKey);
}

export function getActiveAIConfig(): {
  configured: boolean;
  provider: 'covexcode' | 'openai' | 'fallback';
  apiKey: string;
  baseUrl: string;
  model: string;
} {
  if (env.covexcodeApiKey && env.covexcodeBaseUrl && env.covexcodeModel) {
    return {
      configured: true,
      provider: 'covexcode',
      apiKey: env.covexcodeApiKey,
      baseUrl: env.covexcodeBaseUrl.replace(/\/+$/, ''),
      model: env.covexcodeModel,
    };
  }
  if (env.openaiApiKey) {
    return {
      configured: true,
      provider: 'openai',
      apiKey: env.openaiApiKey,
      baseUrl: env.openaiBaseUrl.replace(/\/+$/, ''),
      model: env.openaiModel,
    };
  }
  return {
    configured: false,
    provider: 'fallback',
    apiKey: '',
    baseUrl: '',
    model: 'rule-based-deterministic-v1',
  };
}
