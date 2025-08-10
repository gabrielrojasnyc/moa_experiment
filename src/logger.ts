/**
 * 📝 JSONL LOGGER
 * 
 * Structured logging system for experiment results.
 * Each line is a valid JSON object for easy analysis.
 */

import { writeFile, appendFile, readFile } from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';

export interface ExperimentLogEntry {
  timestamp: string;
  promptId: string;
  condition: string;
  combo: string;
  difficulty: 'simple' | 'medium' | 'hard';
  
  // Input
  prompt: string;
  
  // Proposer stage
  proposerModels?: string[];
  proposerResponses?: Array<{
    model: string;
    response: string;
    cached: boolean;
    durationMs: number;
    tokens?: number;
  }>;
  
  // Aggregation stage  
  aggregatorModel?: string;
  aggregationStrategy?: 'vote' | 'synthesize' | 'two_layer';
  aggregationResponse?: string;
  aggregationDurationMs?: number;
  aggregationTokens?: number;
  
  // Final result
  finalResponse: string;
  
  // Performance metrics
  totalDurationMs: number;
  totalTokens: number;
  estimatedCostUSD?: number;
  
  // Metadata
  success: boolean;
  error?: string;
  cacheHits?: number;
  cacheMisses?: number;
}

export interface ExperimentSummary {
  experimentId: string;
  startTime: string;
  endTime?: string;
  totalPrompts: number;
  completedPrompts: number;
  successRate: number;
  totalDurationMs: number;
  totalTokens: number;
  totalCostUSD: number;
  budgetLimitUSD: number;
  
  // Performance by condition
  conditionStats: Record<string, {
    completed: number;
    successRate: number;
    avgDurationMs: number;
    avgTokens: number;
    avgCostUSD: number;
  }>;
  
  // Performance by difficulty  
  difficultyStats: Record<string, {
    completed: number;
    successRate: number;
    avgDurationMs: number;
    avgTokens: number;
  }>;
  
  // Top performers
  fastestConditions: Array<{ condition: string; avgDurationMs: number }>;
  mostEfficientConditions: Array<{ condition: string; costPerPrompt: number }>;
}

export class JSONLLogger {
  private logFile: string;
  private summaryFile: string;
  private experimentId: string;
  private startTime: string;
  private entries: ExperimentLogEntry[] = [];

  constructor(experimentId: string = `exp_${Date.now()}`) {
    this.experimentId = experimentId;
    this.startTime = new Date().toISOString();
    
    // Create logs directory if it doesn't exist
    const logsDir = path.join(process.cwd(), 'logs');
    
    this.logFile = path.join(logsDir, `${experimentId}.jsonl`);
    this.summaryFile = path.join(logsDir, `${experimentId}_summary.json`);
    
    console.log(`📝 JSONLLogger initialized: ${this.logFile}`);
  }

  /**
   * Log a single experiment entry
   */
  async logEntry(entry: Omit<ExperimentLogEntry, 'timestamp'>): Promise<void> {
    const fullEntry: ExperimentLogEntry = {
      ...entry,
      timestamp: new Date().toISOString()
    };

    this.entries.push(fullEntry);

    // Append to JSONL file
    const jsonLine = JSON.stringify(fullEntry) + '\n';
    
    try {
      await appendFile(this.logFile, jsonLine, 'utf8');
      
      console.log(`📝 Logged: ${fullEntry.promptId} [${fullEntry.condition}] - ${fullEntry.success ? '✅' : '❌'} (${fullEntry.totalDurationMs}ms)`);
    } catch (error) {
      console.error(`❌ Failed to write log entry:`, error);
    }
  }

  /**
   * Load existing log entries from file
   */
  async loadExistingEntries(): Promise<ExperimentLogEntry[]> {
    if (!existsSync(this.logFile)) {
      return [];
    }

    try {
      const content = await readFile(this.logFile, 'utf8');
      const lines = content.trim().split('\n').filter(line => line.trim());
      
      const entries: ExperimentLogEntry[] = [];
      for (const line of lines) {
        try {
          entries.push(JSON.parse(line));
        } catch (parseError) {
          console.warn(`⚠️ Skipped malformed log line: ${line.substring(0, 50)}...`);
        }
      }
      
      this.entries = entries;
      console.log(`📖 Loaded ${entries.length} existing log entries`);
      return entries;
    } catch (error) {
      console.error(`❌ Failed to load existing entries:`, error);
      return [];
    }
  }

  /**
   * Generate and save experiment summary
   */
  async generateSummary(budgetLimitUSD: number = 200): Promise<ExperimentSummary> {
    const endTime = new Date().toISOString();
    const completedEntries = this.entries.filter(e => e.success);
    
    // Overall stats
    const totalDurationMs = this.entries.reduce((sum, e) => sum + e.totalDurationMs, 0);
    const totalTokens = this.entries.reduce((sum, e) => sum + e.totalTokens, 0);
    const totalCostUSD = this.entries.reduce((sum, e) => sum + (e.estimatedCostUSD || 0), 0);
    
    // Stats by condition
    const conditionStats: Record<string, any> = {};
    const conditionGroups = this.groupBy(this.entries, 'condition');
    
    for (const [condition, entries] of Object.entries(conditionGroups)) {
      const successful = entries.filter(e => e.success);
      conditionStats[condition] = {
        completed: successful.length,
        successRate: successful.length / entries.length,
        avgDurationMs: successful.reduce((sum, e) => sum + e.totalDurationMs, 0) / (successful.length || 1),
        avgTokens: successful.reduce((sum, e) => sum + e.totalTokens, 0) / (successful.length || 1),
        avgCostUSD: successful.reduce((sum, e) => sum + (e.estimatedCostUSD || 0), 0) / (successful.length || 1)
      };
    }
    
    // Stats by difficulty
    const difficultyStats: Record<string, any> = {};
    const difficultyGroups = this.groupBy(this.entries, 'difficulty');
    
    for (const [difficulty, entries] of Object.entries(difficultyGroups)) {
      const successful = entries.filter(e => e.success);
      difficultyStats[difficulty] = {
        completed: successful.length,
        successRate: successful.length / entries.length,
        avgDurationMs: successful.reduce((sum, e) => sum + e.totalDurationMs, 0) / (successful.length || 1),
        avgTokens: successful.reduce((sum, e) => sum + e.totalTokens, 0) / (successful.length || 1)
      };
    }
    
    // Rankings
    const fastestConditions = Object.entries(conditionStats)
      .map(([condition, stats]) => ({ condition, avgDurationMs: stats.avgDurationMs }))
      .sort((a, b) => a.avgDurationMs - b.avgDurationMs);
      
    const mostEfficientConditions = Object.entries(conditionStats)
      .map(([condition, stats]) => ({ condition, costPerPrompt: stats.avgCostUSD }))
      .sort((a, b) => a.costPerPrompt - b.costPerPrompt);

    const summary: ExperimentSummary = {
      experimentId: this.experimentId,
      startTime: this.startTime,
      endTime,
      totalPrompts: this.entries.length,
      completedPrompts: completedEntries.length,
      successRate: completedEntries.length / (this.entries.length || 1),
      totalDurationMs,
      totalTokens,
      totalCostUSD,
      budgetLimitUSD,
      conditionStats,
      difficultyStats,
      fastestConditions,
      mostEfficientConditions
    };

    // Save summary to file
    try {
      await writeFile(this.summaryFile, JSON.stringify(summary, null, 2), 'utf8');
      console.log(`📊 Summary saved: ${this.summaryFile}`);
    } catch (error) {
      console.error(`❌ Failed to save summary:`, error);
    }

    return summary;
  }

  /**
   * Print experiment progress
   */
  printProgress(): void {
    const total = this.entries.length;
    const successful = this.entries.filter(e => e.success).length;
    const failed = total - successful;
    
    console.log(`\n📊 EXPERIMENT PROGRESS:`);
    console.log(`   Total entries: ${total}`);
    console.log(`   Successful: ${successful} (${((successful / (total || 1)) * 100).toFixed(1)}%)`);
    console.log(`   Failed: ${failed}`);
    
    if (total > 0) {
      const avgDuration = this.entries.reduce((sum, e) => sum + e.totalDurationMs, 0) / total;
      const avgTokens = this.entries.reduce((sum, e) => sum + e.totalTokens, 0) / total;
      
      console.log(`   Avg duration: ${avgDuration.toFixed(0)}ms`);
      console.log(`   Avg tokens: ${avgTokens.toFixed(0)}`);
    }
    
    // Recent entries
    const recent = this.entries.slice(-3);
    if (recent.length > 0) {
      console.log(`\n📝 Recent entries:`);
      recent.forEach(entry => {
        const status = entry.success ? '✅' : '❌';
        console.log(`   ${status} ${entry.promptId} [${entry.condition}] - ${entry.totalDurationMs}ms`);
      });
    }
  }

  /**
   * Helper function to group array by property
   */
  private groupBy<T>(array: T[], key: keyof T): Record<string, T[]> {
    return array.reduce((groups, item) => {
      const value = String(item[key]);
      if (!groups[value]) groups[value] = [];
      groups[value].push(item);
      return groups;
    }, {} as Record<string, T[]>);
  }

  /**
   * Get experiment ID
   */
  getExperimentId(): string {
    return this.experimentId;
  }

  /**
   * Get current entries count
   */
  getEntriesCount(): number {
    return this.entries.length;
  }

  /**
   * Export entries for analysis
   */
  getEntries(): ExperimentLogEntry[] {
    return [...this.entries]; // Return copy
  }
}

// Ensure logs directory exists
import { mkdir } from 'fs/promises';
const logsDir = path.join(process.cwd(), 'logs');
mkdir(logsDir, { recursive: true }).catch(() => {
  // Directory might already exist, ignore error
});
