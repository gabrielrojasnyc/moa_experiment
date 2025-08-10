/**
 * 🎯 MAIN RUNNER
 * 
 * Orchestrates the complete MoA experiment across all conditions,
 * combos, and difficulty levels with comprehensive tracking.
 */

import { readFile } from 'fs/promises';
import { ExperimentalConditions } from './conditions.js';
import { SpendTracker, SpendEntry } from './spend-tracker.js';
import { JSONLLogger, ExperimentLogEntry } from './logger.js';
import { loadModelsConfig } from './config.js';
import { OpenRouterClient } from './client.js';

export interface RunnerConfig {
  budgetLimitUSD: number;
  maxPromptsPerDifficulty: number;
  shufflePrompts: boolean;
  skipExisting: boolean;
}

export interface ExperimentPlan {
  totalPrompts: number;
  estimatedCostUSD: number;
  breakdown: Array<{
    condition: string;
    combo: string;
    difficulty: string;
    promptCount: number;
  }>;
}

export class ExperimentRunner {
  private conditions: ExperimentalConditions;
  private spendTracker: SpendTracker;
  private logger: JSONLLogger;
  private config: RunnerConfig;
  private client: OpenRouterClient;
  
  constructor(config: Partial<RunnerConfig> = {}) {
    this.config = {
      budgetLimitUSD: 200,
      maxPromptsPerDifficulty: 10,
      shufflePrompts: true,
      skipExisting: false,
      ...config
    };
    
    this.client = new OpenRouterClient({ apiKey: process.env.OPENROUTER_API_KEY || '' });
    this.conditions = new ExperimentalConditions(this.client);
    this.spendTracker = new SpendTracker(this.config.budgetLimitUSD);
    this.logger = new JSONLLogger();
    
    console.log(`🎯 ExperimentRunner initialized`);
    console.log(`   Budget: $${this.config.budgetLimitUSD}`);
    console.log(`   Max prompts per difficulty: ${this.config.maxPromptsPerDifficulty}`);
  }

  /**
   * Load and prepare prompts from JSONL files
   */
  private async loadPrompts(): Promise<Record<string, Array<{ id: string; prompt: string }>>> {
    const difficulties = ['simple', 'medium', 'hard'];
    const prompts: Record<string, Array<{ id: string; prompt: string }>> = {};
    
    for (const difficulty of difficulties) {
      try {
        const content = await readFile(`prompts/${difficulty}.jsonl`, 'utf8');
        const lines = content.trim().split('\n').filter(line => line.trim());
        
        const parsed = lines.map((line, index) => {
          try {
            const obj = JSON.parse(line);
            return {
              id: obj.id || `${difficulty}_${index + 1}`,
              prompt: obj.prompt || obj.question || line
            };
          } catch (error) {
            return {
              id: `${difficulty}_${index + 1}`,
              prompt: line
            };
          }
        });
        
        // Shuffle if requested
        if (this.config.shufflePrompts) {
          this.shuffleArray(parsed);
        }
        
        // Limit to max prompts
        prompts[difficulty] = parsed.slice(0, this.config.maxPromptsPerDifficulty);
        
        console.log(`📖 Loaded ${prompts[difficulty].length} ${difficulty} prompts`);
      } catch (error) {
        console.error(`❌ Failed to load ${difficulty} prompts:`, error);
        prompts[difficulty] = [];
      }
    }
    
    return prompts;
  }

  /**
   * Create experiment execution plan
   */
  async createPlan(): Promise<ExperimentPlan> {
    const modelConfig = await loadModelsConfig('configs/models.yml');
    const combos = Object.keys(modelConfig);
    const conditions = ['baseline_single', 'moa_1l_vote', 'moa_1l_synth', 'moa_2l_vote_synth', 'moa_2l_synth_synth'];
    const difficulties = ['simple', 'medium', 'hard'];
    
    const prompts = await this.loadPrompts();
    const totalPromptsPerDifficulty = Object.values(prompts).reduce((sum, arr) => sum + arr.length, 0) / 3;
    
    let totalPrompts = 0;
    const breakdown: Array<{ condition: string; combo: string; difficulty: string; promptCount: number }> = [];
    
    for (const condition of conditions) {
      for (const combo of combos) {
        for (const difficulty of difficulties) {
          const promptCount = prompts[difficulty]?.length || 0;
          totalPrompts += promptCount;
          
          breakdown.push({
            condition,
            combo,
            difficulty,
            promptCount
          });
        }
      }
    }
    
    // Estimate cost (rough calculation)
    const avgModelsPerCondition = 3; // Baseline uses 1, MoA uses 3-5
    const avgTokensPerModel = 1000;
    const estimatedCostUSD = totalPrompts * avgModelsPerCondition * (avgTokensPerModel / 1000) * 0.01;
    
    return {
      totalPrompts,
      estimatedCostUSD,
      breakdown
    };
  }

  /**
   * Run the complete experiment
   */
  async runExperiment(): Promise<void> {
    console.log(`\n🚀 Starting MoA Experiment`);
    
    // Load existing entries if skipExisting is true
    if (this.config.skipExisting) {
      await this.logger.loadExistingEntries();
    }
    
    // Create and display plan
    const plan = await createPlan();
    console.log(`\n📋 EXPERIMENT PLAN:`);
    console.log(`   Total prompts: ${plan.totalPrompts}`);
    console.log(`   Estimated cost: $${plan.estimatedCostUSD.toFixed(2)}`);
    console.log(`   Budget limit: $${this.config.budgetLimitUSD}`);
    
    if (plan.estimatedCostUSD > this.config.budgetLimitUSD) {
      console.log(`⚠️  Estimated cost exceeds budget!`);
      console.log(`   Consider reducing maxPromptsPerDifficulty or increasing budget`);
      return;
    }
    
    // Load prompts and model config
    const prompts = await this.loadPrompts();
    const modelConfig = await loadModelsConfig('configs/models.yml');
    const combos = Object.keys(modelConfig);
    const conditions = ['baseline_single', 'moa_1l_vote', 'moa_1l_synth', 'moa_2l_vote_synth', 'moa_2l_synth_synth'];
    
    let completedCount = 0;
    let skippedCount = 0;
    
    // Execute experiments
    for (const condition of conditions) {
      console.log(`\n🔬 Running condition: ${condition}`);
      
      for (const combo of combos) {
        console.log(`\n📦 Using combo: ${combo}`);
        
        for (const difficulty of ['simple', 'medium', 'hard'] as const) {
          console.log(`\n📊 Difficulty: ${difficulty}`);
          
          const difficultyPrompts = prompts[difficulty] || [];
          
          for (const promptData of difficultyPrompts) {
            // Check budget before each prompt
            const budgetStatus = this.spendTracker.checkBudgetStatus();
            if (!budgetStatus.withinBudget) {
              console.log(`\n💰 Budget exceeded! Stopping experiment.`);
              this.spendTracker.printStatus();
              await this.generateFinalSummary();
              return;
            }
            
            // Skip if already exists (when skipExisting is true)
            if (this.config.skipExisting) {
              const existing = this.logger.getEntries().find(e => 
                e.promptId === promptData.id &&
                e.condition === condition &&
                e.combo === combo &&
                e.difficulty === difficulty
              );
              
              if (existing) {
                skippedCount++;
                console.log(`⏭️  Skipping existing: ${promptData.id}`);
                continue;
              }
            }
            
            try {
              console.log(`\n🔄 Processing: ${promptData.id} [${condition}/${combo}/${difficulty}]`);
              
              const startTime = Date.now();
              
              // Execute the condition
              const result = await this.executeCondition(condition, combo, modelConfig[combo], promptData);
              
              const endTime = Date.now();
              const totalDurationMs = endTime - startTime;
              
              // Record spend
              const spendEntry: Omit<SpendEntry, 'timestamp'> = {
                promptId: promptData.id,
                condition,
                combo,
                model: result.responseSource || 'unknown',
                promptTokens: 0, // We'll need to extract these from the result
                completionTokens: 0,
                totalTokens: result.totalTokens || 0,
                estimatedCostUSD: result.estimatedCost
              };
              
              this.spendTracker.recordSpend(spendEntry);
              
              // Log experiment entry
              const logEntry: Omit<ExperimentLogEntry, 'timestamp'> = {
                promptId: promptData.id,
                condition,
                combo,
                difficulty,
                prompt: promptData.prompt,
                proposerModels: result.proposeResult?.responses?.map(r => r.model),
                proposerResponses: result.proposeResult?.responses?.map(r => ({
                  model: r.model,
                  response: r.content,
                  cached: false, // We'll need to track this better
                  durationMs: r.latencyMs,
                  tokens: r.totalTokens
                })),
                aggregatorModel: result.aggregateResult?.aggregatorModel,
                aggregationStrategy: result.aggregateResult?.method === 'synthesis' ? 'synthesize' : result.aggregateResult?.method,
                aggregationResponse: result.aggregateResult?.result?.content,
                aggregationDurationMs: result.aggregateResult?.result?.latencyMs,
                aggregationTokens: result.aggregateResult?.result?.totalTokens,
                finalResponse: result.finalResponse,
                totalDurationMs,
                totalTokens: result.totalTokens || 0,
                estimatedCostUSD: result.estimatedCost,
                success: result.success,
                error: result.error,
                cacheHits: result.proposeResult?.cached,
                cacheMisses: result.proposeResult?.fresh
              };
              
              await this.logger.logEntry(logEntry);
              
              completedCount++;
              
              // Print progress every 5 prompts
              if (completedCount % 5 === 0) {
                this.logger.printProgress();
                this.spendTracker.printStatus();
              }
              
            } catch (error) {
              console.error(`❌ Failed to process ${promptData.id}:`, error);
              
              // Log failed entry
              const logEntry: Omit<ExperimentLogEntry, 'timestamp'> = {
                promptId: promptData.id,
                condition,
                combo,
                difficulty,
                prompt: promptData.prompt,
                finalResponse: '',
                totalDurationMs: 0,
                totalTokens: 0,
                success: false,
                error: error instanceof Error ? error.message : String(error)
              };
              
              await this.logger.logEntry(logEntry);
            }
          }
        }
      }
    }
    
    // Generate final summary
    console.log(`\n🏁 Experiment completed!`);
    console.log(`   Completed: ${completedCount}`);
    console.log(`   Skipped: ${skippedCount}`);
    
    await this.generateFinalSummary();
  }

  /**
   * Execute a single condition
   */
  private async executeCondition(
    condition: string, 
    comboName: string, 
    combo: any, 
    promptData: { id: string; prompt: string }
  ) {
    const input = {
      promptId: promptData.id,
      prompt: promptData.prompt,
      combo,
      comboName
    };

    switch (condition) {
      case 'baseline_single':
        return this.conditions.baselineSingle(input);
      case 'moa_1l_vote':
        return this.conditions.moa1lVote(input);
      case 'moa_1l_synth':
        return this.conditions.moa1lSynth(input);
      case 'moa_2l_vote_synth':
        return this.conditions.moa2lVoteSynth(input);
      case 'moa_2l_synth_synth':
        return this.conditions.moa2lSynthSynth(input);
      default:
        throw new Error(`Unknown condition: ${condition}`);
    }
  }

  /**
   * Generate final experiment summary
   */
  private async generateFinalSummary(): Promise<void> {
    console.log(`\n📊 Generating final summary...`);
    
    const summary = await this.logger.generateSummary(this.config.budgetLimitUSD);
    const spendSummary = this.spendTracker.getSummary();
    
    console.log(`\n🎯 EXPERIMENT COMPLETE!`);
    console.log(`   Experiment ID: ${this.logger.getExperimentId()}`);
    console.log(`   Duration: ${summary.startTime} → ${summary.endTime}`);
    console.log(`   Success rate: ${(summary.successRate * 100).toFixed(1)}%`);
    console.log(`   Total cost: $${summary.totalCostUSD.toFixed(4)}`);
    
    console.log(`\n🏆 Top performing conditions (by speed):`);
    summary.fastestConditions.slice(0, 3).forEach((condition, i) => {
      console.log(`   ${i + 1}. ${condition.condition}: ${condition.avgDurationMs.toFixed(0)}ms avg`);
    });
    
    console.log(`\n💰 Most cost-efficient conditions:`);
    summary.mostEfficientConditions.slice(0, 3).forEach((condition, i) => {
      console.log(`   ${i + 1}. ${condition.condition}: $${condition.costPerPrompt.toFixed(4)} per prompt`);
    });
    
    console.log(`\n📝 Results saved to:`);
    console.log(`   Detailed log: logs/${this.logger.getExperimentId()}.jsonl`);
    console.log(`   Summary: logs/${this.logger.getExperimentId()}_summary.json`);
  }

  /**
   * Fisher-Yates shuffle algorithm
   */
  private shuffleArray<T>(array: T[]): void {
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [array[i], array[j]] = [array[j], array[i]];
    }
  }

  /**
   * Get current experiment status
   */
  getStatus() {
    return {
      experimentId: this.logger.getExperimentId(),
      entriesCount: this.logger.getEntriesCount(),
      budgetStatus: this.spendTracker.checkBudgetStatus(),
      spendSummary: this.spendTracker.getSummary()
    };
  }
}

// Helper function to create plan without instantiating full runner
export async function createPlan(config: Partial<RunnerConfig> = {}): Promise<ExperimentPlan> {
  const runner = new ExperimentRunner(config);
  return runner.createPlan();
}
