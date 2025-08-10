import { z } from 'zod';
import pRetry from 'p-retry';

// Types for OpenRouter API
const OpenRouterResponseSchema = z.object({
  id: z.string(),
  model: z.string(),
  choices: z.array(z.object({
    message: z.object({
      content: z.string(),
      role: z.string()
    }),
    finish_reason: z.string()
  })),
  usage: z.object({
    prompt_tokens: z.number(),
    completion_tokens: z.number(),
    total_tokens: z.number()
  }).optional()
});

export type OpenRouterResponse = z.infer<typeof OpenRouterResponseSchema>;

export interface ModelCallResult {
  content: string;
  model: string;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  cost?: number;
}

export interface ClientConfig {
  apiKey: string;
  httpReferer?: string;
  xTitle?: string;
  baseUrl?: string;
}

export class OpenRouterClient {
  private config: ClientConfig;
  private baseUrl: string;

  constructor(config: ClientConfig) {
    this.config = config;
    this.baseUrl = config.baseUrl || 'https://openrouter.ai/api/v1';
  }

  async callModel(
    model: string,
    prompt: string,
    systemPrompt?: string,
    temperature: number = 0.7
  ): Promise<ModelCallResult> {
    const startTime = Date.now();

    const messages = [];
    if (systemPrompt) {
      messages.push({ role: 'system', content: systemPrompt });
    }
    messages.push({ role: 'user', content: prompt });

    const headers: Record<string, string> = {
      'Authorization': `Bearer ${this.config.apiKey}`,
      'Content-Type': 'application/json'
    };

    if (this.config.httpReferer) {
      headers['HTTP-Referer'] = this.config.httpReferer;
    }
    if (this.config.xTitle) {
      headers['X-Title'] = this.config.xTitle;
    }

    const body = {
      model,
      messages,
      temperature,
      max_tokens: 1000 // Reasonable default for testing
    };

    try {
      const response = await pRetry(
        async () => {
          const res = await fetch(`${this.baseUrl}/chat/completions`, {
            method: 'POST',
            headers,
            body: JSON.stringify(body)
          });

          if (!res.ok) {
            const errorText = await res.text();
            const error = new Error(`HTTP ${res.status}: ${errorText}`);
            
            // Retry on 429 (rate limit) and 5xx errors
            if (res.status === 429 || res.status >= 500) {
              throw error;
            }
            
            // Don't retry on 4xx errors (except 429)
            const nonRetryableError = new Error(`Non-retryable error: ${error.message}`);
            (nonRetryableError as any).code = 'NON_RETRYABLE';
            throw nonRetryableError;
          }

          return res;
        },
        {
          retries: 3,
          factor: 2,
          minTimeout: 1000,
          onFailedAttempt: (error) => {
            console.warn(`Attempt ${error.attemptNumber} failed for model ${model}: ${error.message}`);
          },
          shouldRetry: (error) => {
            return !(error as any).code || (error as any).code !== 'NON_RETRYABLE';
          }
        }
      );

      const data = await response.json();
      const parsed = OpenRouterResponseSchema.parse(data);
      
      const latencyMs = Date.now() - startTime;
      const content = parsed.choices[0]?.message?.content || '';
      
      return {
        content,
        model: parsed.model,
        latencyMs,
        promptTokens: parsed.usage?.prompt_tokens || 0,
        completionTokens: parsed.usage?.completion_tokens || 0,
        totalTokens: parsed.usage?.total_tokens || 0
      };

    } catch (error) {
      const latencyMs = Date.now() - startTime;
      console.error(`Error calling model ${model}:`, error);
      throw new Error(`Failed to call model ${model}: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  // Test connectivity to a specific model
  async testModel(model: string): Promise<boolean> {
    try {
      const result = await this.callModel(
        model,
        'Hello! Please respond with just "OK" to confirm connectivity.',
        'You are a helpful assistant. Respond briefly and clearly.'
      );
      
      console.log(`✅ ${model}: Connected (${result.latencyMs}ms)`);
      return true;
    } catch (error) {
      console.error(`❌ ${model}: Failed - ${error instanceof Error ? error.message : 'Unknown error'}`);
      return false;
    }
  }
}
