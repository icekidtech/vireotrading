import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import OpenAI from 'openai';
import { z } from 'zod';
import type { Env } from '../config/env.js';
import { answerSchema, type Answer } from './ai.schemas.js';

export const PROVIDER_IDS = ['groq', 'openai', 'anthropic'] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

/** One company's model. Adding another means writing one of these and listing it in `createProviders`. */
export interface AiProvider {
  id: ProviderId;
  /** How many candles fit in one request to this provider. */
  candles: number;
  /** Throws when there is no usable answer, so the next provider can be tried. */
  ask(system: string, prompt: string): Promise<Answer>;
}

const TIMEOUT_MS = 40_000;

export function anthropicProvider(client: { beta: { messages: Pick<Anthropic['beta']['messages'], 'parse'> } }, model: string): AiProvider {
  return {
    id: 'anthropic',
    candles: 300,
    async ask(system, prompt) {
      const response = await client.beta.messages.parse({
        model,
        max_tokens: 16_000,
        // If the model declines a request, the API retries it on another model inside the same call.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'medium', format: betaZodOutputFormat(answerSchema) },
        system,
        messages: [{ role: 'user', content: prompt }],
      });
      if (response.stop_reason !== 'end_turn' || !response.parsed_output) throw new Error(`no usable answer: ${response.stop_reason}`);
      return response.parsed_output;
    },
  };
}

type ChatClient = { chat: { completions: Pick<OpenAI['chat']['completions'], 'create'> } };

/** OpenAI, and Groq, which speaks the same API at its own address. */
function chatProvider(id: 'openai' | 'groq', client: ChatClient, model: string, limits: { candles: number; maxTokens: number; effort: 'low' | 'medium' }): AiProvider {
  const { $schema: _, ...schema } = z.toJSONSchema(answerSchema);
  return {
    id,
    candles: limits.candles,
    async ask(system, prompt) {
      const response = await client.chat.completions.create({
        model,
        max_completion_tokens: limits.maxTokens,
        reasoning_effort: limits.effort,
        response_format: { type: 'json_schema', json_schema: { name: 'marks', strict: true, schema } },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: prompt },
        ],
      });
      const choice = response.choices[0];
      if (choice?.finish_reason !== 'stop' || !choice.message.content) throw new Error(`no usable answer: ${choice?.finish_reason ?? 'empty'}`);
      return answerSchema.parse(JSON.parse(choice.message.content));
    },
  };
}

export const openaiProvider = (client: ChatClient, model: string): AiProvider => chatProvider('openai', client, model, { candles: 300, maxTokens: 16_000, effort: 'medium' });

// Groq's free plan allows few tokens a minute, so it is sent less and may answer with less.
export const groqProvider = (client: ChatClient, model: string): AiProvider => chatProvider('groq', client, model, { candles: 100, maxTokens: 3_000, effort: 'low' });

export type ProviderEnv = Pick<Env, 'AI_PROVIDERS' | 'GROQ_API_KEY' | 'GROQ_MODEL' | 'OPENAI_API_KEY' | 'OPENAI_MODEL' | 'ANTHROPIC_API_KEY' | 'ANTHROPIC_MODEL'>;

/** The providers that have a key, in the order they are to be tried. */
export function createProviders(env: ProviderEnv): AiProvider[] {
  // One retry at most: with another provider to turn to, waiting on a failing one helps nobody.
  const options = { timeout: TIMEOUT_MS, maxRetries: 1 };
  const make: Record<ProviderId, () => AiProvider | null> = {
    groq: () => (env.GROQ_API_KEY ? groqProvider(new OpenAI({ ...options, apiKey: env.GROQ_API_KEY, baseURL: 'https://api.groq.com/openai/v1' }), env.GROQ_MODEL) : null),
    openai: () => (env.OPENAI_API_KEY ? openaiProvider(new OpenAI({ ...options, apiKey: env.OPENAI_API_KEY }), env.OPENAI_MODEL) : null),
    anthropic: () => (env.ANTHROPIC_API_KEY ? anthropicProvider(new Anthropic({ ...options, apiKey: env.ANTHROPIC_API_KEY }), env.ANTHROPIC_MODEL) : null),
  };
  return env.AI_PROVIDERS.flatMap((id) => make[id]() ?? []);
}

/**
 * The server must not run without an AI provider: a missing key is a mistake to fix at once, not something to find out
 * when a trader asks. Called at startup, it stops the server with a message that says what to set.
 */
export function requireProviders(providers: AiProvider[]): AiProvider[] {
  if (providers.length === 0) {
    throw new Error('No AI provider is set up. Set GROQ_API_KEY, OPENAI_API_KEY or ANTHROPIC_API_KEY (the provider must also be listed in AI_PROVIDERS, which by default lists all three).');
  }
  return providers;
}
