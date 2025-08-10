import { writeFile, readFile, mkdir } from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';
import pLimit from 'p-limit';
import { OpenRouterClient, ModelCallResult } from './client.js';
import { z } from 'zod';

// Schema for cached proposer results
const CachedProposerResultSchema = z.object({
  content: z.string(),
  model: z.string(),
  latencyMs: z.number(),
  promptTokens: z.number(),
  completionTokens: z.number(),
  totalTokens: z.number(),
  cost: z.number().optional(),
  timestamp: z.string(),
  promptHash: z.string() // To ensure cache validity
});

export type CachedProposerResult = z.infer<typeof CachedProposerResultSchema>;

export interface ProposerInput {
  promptId: string;
  prompt: string;
  systemPrompt?: string;
  models: string[];
}

export interface ProposerResults {
  promptId: string;
  prompt: string;
  systemPrompt?: string;
  responses: ModelCallResult[];
  cached: number; // Number of responses loaded from cache
  fresh: number;  // Number of new API calls made
  errors: Array<{
    model: string;
    error: string;
  }>;
  totalLatencyMs: number; // Time for all parallel calls
}

export class Proposer {
  private client: OpenRouterClient;
  private cacheDir: string;
  private concurrencyLimit: number;

  constructor(
    client: OpenRouterClient, 
    cacheDir: string = './out/cache',
    concurrencyLimit: number = 4 // Limit parallel API calls to avoid rate limiting
  ) {
    this.client = client;
    this.cacheDir = cacheDir;
    this.concurrencyLimit = concurrencyLimit;
  }

  /**
   * Generate a simple hash for prompt content to detect changes
   */
  private generatePromptHash(prompt: string, systemPrompt?: string): string {
    const content = `${systemPrompt || ''}|||${prompt}`;
    // Simple hash - for production, consider crypto.createHash
    let hash = 0;
    for (let i = 0; i < content.length; i++) {
      const char = content.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return hash.toString(36);
  }

  /**
   * Get cache file path for a specific prompt + model combination
   */
  private getCacheFilePath(promptId: string, model: string): string {
    // Clean model name for filename (replace slashes with dashes)
    const cleanModelName = model.replace(/\//g, '-');
    return path.join(this.cacheDir, `${promptId}-${cleanModelName}.json`);
  }

  /**
   * Try to load a cached result for a prompt + model combination
   */
  private async loadFromCache(
    promptId: string, 
    model: string, 
    promptHash: string
  ): Promise<ModelCallResult | null> {
    try {
      const cacheFile = this.getCacheFilePath(promptId, model);
      
      if (!existsSync(cacheFile)) {
        return null;
      }

      const cacheContent = await readFile(cacheFile, 'utf-8');
      const cached = CachedProposerResultSchema.parse(JSON.parse(cacheContent));
      
      // Verify prompt hasn't changed
      if (cached.promptHash !== promptHash) {
        console.log(`⚠️  Cache invalid for ${model} (prompt changed), will refresh`);
        return null;
      }

      console.log(`💾 Cache hit for ${model}`);
      return {
        content: cached.content,
        model: cached.model,
        latencyMs: cached.latencyMs,
        promptTokens: cached.promptTokens,
        completionTokens: cached.completionTokens,
        totalTokens: cached.totalTokens,
        cost: cached.cost
      };

    } catch (error) {
      console.warn(`⚠️  Failed to load cache for ${model}:`, error instanceof Error ? error.message : 'Unknown error');
      return null;
    }
  }

  /**
   * Save a result to cache
   */
  private async saveToCache(
    promptId: string, 
    result: ModelCallResult, 
    promptHash: string
  ): Promise<void> {
    try {
      // Ensure cache directory exists
      await mkdir(this.cacheDir, { recursive: true });

      const cacheData: CachedProposerResult = {
        ...result,
        timestamp: new Date().toISOString(),
        promptHash
      };

      const cacheFile = this.getCacheFilePath(promptId, result.model);
      await writeFile(cacheFile, JSON.stringify(cacheData, null, 2));
      
      console.log(`💾 Cached result for ${result.model}`);
    } catch (error) {
      console.warn(`⚠️  Failed to save cache for ${result.model}:`, error instanceof Error ? error.message : 'Unknown error');
    }
  }

  /**
   * Execute a single proposer model (with caching)
   */
  private async executeProposer(
    promptId: string,
    prompt: string,
    model: string,
    systemPrompt?: string,
    promptHash?: string
  ): Promise<{ result: ModelCallResult; fromCache: boolean } | null> {
    const hash = promptHash || this.generatePromptHash(prompt, systemPrompt);

    // Try cache first
    const cached = await this.loadFromCache(promptId, model, hash);
    if (cached) {
      return { result: cached, fromCache: true };
    }

    // Make API call
    try {
      console.log(`🚀 Calling ${model}...`);
      const result = await this.client.callModel(model, prompt, systemPrompt);
      
      // Save to cache
      await this.saveToCache(promptId, result, hash);
      
      return { result, fromCache: false };
    } catch (error) {
      console.error(`❌ ${model} failed:`, error instanceof Error ? error.message : 'Unknown error');
      return null;
    }
  }

  /**
   * Run all proposer models in parallel for a given prompt
   */
  async propose(input: ProposerInput): Promise<ProposerResults> {
    const startTime = Date.now();
    const promptHash = this.generatePromptHash(input.prompt, input.systemPrompt);
    
    console.log(`\n🎯 Running proposers for prompt: ${input.promptId}`);
    console.log(`📝 Prompt: ${input.prompt.substring(0, 100)}${input.prompt.length > 100 ? '...' : ''}`);
    console.log(`🤖 Models: ${input.models.join(', ')}`);

    // Create concurrency limiter
    const limit = pLimit(this.concurrencyLimit);

    // Execute all proposers in parallel (with concurrency limit)
    const results = await Promise.allSettled(
      input.models.map(model =>
        limit(() => this.executeProposer(
          input.promptId,
          input.prompt,
          model,
          input.systemPrompt,
          promptHash
        ))
      )
    );

    // Process results
    const responses: ModelCallResult[] = [];
    const errors: Array<{ model: string; error: string }> = [];
    let cached = 0;
    let fresh = 0;

    results.forEach((result, index) => {
      const model = input.models[index];
      
      if (result.status === 'fulfilled' && result.value) {
        responses.push(result.value.result);
        if (result.value.fromCache) {
          cached++;
        } else {
          fresh++;
        }
      } else {
        const errorMsg = result.status === 'rejected' 
          ? result.reason instanceof Error ? result.reason.message : 'Unknown error'
          : 'No response received';
        errors.push({ model, error: errorMsg });
      }
    });

    const totalLatencyMs = Date.now() - startTime;

    console.log(`✅ Completed in ${totalLatencyMs}ms`);
    console.log(`📊 Results: ${responses.length} success, ${errors.length} errors`);
    console.log(`💾 Cache: ${cached} cached, ${fresh} fresh calls`);

    return {
      promptId: input.promptId,
      prompt: input.prompt,
      systemPrompt: input.systemPrompt,
      responses,
      cached,
      fresh,
      errors,
      totalLatencyMs
    };
  }
}
