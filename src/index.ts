import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import {
  NoSuchModelError,
  type LanguageModelV4,
  type ProviderV4,
} from '@ai-sdk/provider';
import { loadApiKey, type FetchFunction } from '@ai-sdk/provider-utils';

export const QUICKROUTER_MODELS = [
  'gpt-6.2-astra',
  'gpt-6.2-sol',
  'gpt-6.1-terra',
  'claude-opus-5-5',
  'claude-fable-5-2',
  'claude-sonnet-5-5',
  'claude-haiku-5-5',
  'gemini-4-carbon',
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'deepseek-v4.1-flash',
  'deepseek-v4-pro',
  'grok-4.7',
] as const;

export type QuickRouterChatModelId =
  | (typeof QUICKROUTER_MODELS)[number]
  | (string & {});

export interface QuickRouterProviderSettings {
  /** Key sent in the Authorization header. Defaults to QUICKROUTER_API_KEY. */
  apiKey?: string;
  /** API prefix, including /v1. Defaults to https://api.quickrouter.ai/v1. */
  baseURL?: string;
  /** Headers passed to the Chat Completions endpoint. */
  headers?: Record<string, string>;
  /** Fetch implementation used for API requests. */
  fetch?: FetchFunction;
  /** Prefix for AI SDK provider metadata. Defaults to quickrouter. */
  name?: string;
  /** Send a JSON Schema on compatible routes. Defaults to true. */
  supportsStructuredOutputs?: boolean;
}

export interface QuickRouterProvider extends ProviderV4 {
  (modelId: QuickRouterChatModelId): LanguageModelV4;
  chatModel(modelId: QuickRouterChatModelId): LanguageModelV4;
  languageModel(modelId: QuickRouterChatModelId): LanguageModelV4;
}

export function createQuickRouter(
  settings: QuickRouterProviderSettings = {},
): QuickRouterProvider {
  const { apiKey, baseURL, headers, fetch, name, supportsStructuredOutputs } =
    settings;
  const compatible = createOpenAICompatible({
    baseURL: baseURL ?? 'https://api.quickrouter.ai/v1',
    name: name ?? 'quickrouter',
    apiKey: () =>
      loadApiKey({
        apiKey,
        environmentVariableName: 'QUICKROUTER_API_KEY',
        description: 'QuickRouter',
      }),
    headers,
    fetch,
    supportsStructuredOutputs: supportsStructuredOutputs ?? true,
  });
  const chatModel = (modelId: QuickRouterChatModelId) =>
    compatible.chatModel(modelId);

  return Object.assign(chatModel, {
    specificationVersion: compatible.specificationVersion,
    chatModel,
    languageModel: chatModel,
    embeddingModel(modelId: string): never {
      throw new NoSuchModelError({ modelId, modelType: 'embeddingModel' });
    },
    imageModel(modelId: string): never {
      throw new NoSuchModelError({ modelId, modelType: 'imageModel' });
    },
  });
}

export const quickrouter = createQuickRouter();
