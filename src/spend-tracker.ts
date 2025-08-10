/**
 * 💰 SPEND TRACKER
 * 
 * Monitors real-time token usage and estimated costs across the experiment.
 * Enforces budget limits to prevent runaway expenses.
 */

export interface SpendEntry {
  timestamp: string;
  promptId: string;
  condition: string;
  combo: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUSD?: number;
}

export interface SpendSummary {
  totalTokens: number;
  totalEstimatedCostUSD: number;
  entriesCount: number;
  topModels: Array<{ model: string; tokens: number; cost: number }>;
  spendByCombos: Record<string, { tokens: number; cost: number }>;
  spendByConditions: Record<string, { tokens: number; cost: number }>;
}

export class SpendTracker {
  private entries: SpendEntry[] = [];
  private budgetLimitUSD: number;
  private currentSpendUSD: number = 0;

  constructor(budgetLimitUSD: number = 200) {
    this.budgetLimitUSD = budgetLimitUSD;
    console.log(`💰 SpendTracker initialized with $${budgetLimitUSD} budget limit`);
  }

  /**
   * Record a new spend entry
   */
  recordSpend(entry: Omit<SpendEntry, 'timestamp'>): void {
    const fullEntry: SpendEntry = {
      ...entry,
      timestamp: new Date().toISOString()
    };

    this.entries.push(fullEntry);
    
    if (fullEntry.estimatedCostUSD) {
      this.currentSpendUSD += fullEntry.estimatedCostUSD;
    }

    console.log(`💸 Recorded: ${fullEntry.model} - ${fullEntry.totalTokens} tokens ($${(fullEntry.estimatedCostUSD || 0).toFixed(4)})`);
    console.log(`💰 Total spend: $${this.currentSpendUSD.toFixed(4)} / $${this.budgetLimitUSD}`);
  }

  /**
   * Check if we're approaching or over budget
   */
  checkBudgetStatus(): { 
    withinBudget: boolean; 
    spentUSD: number; 
    budgetUSD: number; 
    percentUsed: number;
    warning?: string;
  } {
    const percentUsed = (this.currentSpendUSD / this.budgetLimitUSD) * 100;
    
    let warning: string | undefined;
    if (percentUsed >= 100) {
      warning = 'BUDGET EXCEEDED - Experiment should stop';
    } else if (percentUsed >= 90) {
      warning = 'Budget 90% used - Consider stopping soon';
    } else if (percentUsed >= 75) {
      warning = 'Budget 75% used - Monitor closely';
    }

    return {
      withinBudget: percentUsed < 100,
      spentUSD: this.currentSpendUSD,
      budgetUSD: this.budgetLimitUSD,
      percentUsed,
      warning
    };
  }

  /**
   * Get comprehensive spend summary
   */
  getSummary(): SpendSummary {
    const totalTokens = this.entries.reduce((sum, entry) => sum + entry.totalTokens, 0);
    const totalEstimatedCostUSD = this.entries.reduce((sum, entry) => sum + (entry.estimatedCostUSD || 0), 0);

    // Top models by spend
    const modelSpend = new Map<string, { tokens: number; cost: number }>();
    this.entries.forEach(entry => {
      const current = modelSpend.get(entry.model) || { tokens: 0, cost: 0 };
      modelSpend.set(entry.model, {
        tokens: current.tokens + entry.totalTokens,
        cost: current.cost + (entry.estimatedCostUSD || 0)
      });
    });

    const topModels = Array.from(modelSpend.entries())
      .map(([model, stats]) => ({ model, ...stats }))
      .sort((a, b) => b.cost - a.cost)
      .slice(0, 5);

    // Spend by combos
    const comboSpend: Record<string, { tokens: number; cost: number }> = {};
    this.entries.forEach(entry => {
      if (!comboSpend[entry.combo]) {
        comboSpend[entry.combo] = { tokens: 0, cost: 0 };
      }
      comboSpend[entry.combo].tokens += entry.totalTokens;
      comboSpend[entry.combo].cost += entry.estimatedCostUSD || 0;
    });

    // Spend by conditions  
    const conditionSpend: Record<string, { tokens: number; cost: number }> = {};
    this.entries.forEach(entry => {
      if (!conditionSpend[entry.condition]) {
        conditionSpend[entry.condition] = { tokens: 0, cost: 0 };
      }
      conditionSpend[entry.condition].tokens += entry.totalTokens;
      conditionSpend[entry.condition].cost += entry.estimatedCostUSD || 0;
    });

    return {
      totalTokens,
      totalEstimatedCostUSD,
      entriesCount: this.entries.length,
      topModels,
      spendByCombos: comboSpend,
      spendByConditions: conditionSpend
    };
  }

  /**
   * Estimate cost for a planned operation (before executing)
   */
  estimateCost(models: string[], estimatedTokensPerModel: number = 1000): number {
    // Rough estimation: $0.01 per 1000 tokens (average across different models)
    const totalTokens = models.length * estimatedTokensPerModel;
    return (totalTokens / 1000) * 0.01;
  }

  /**
   * Check if a planned operation would exceed budget
   */
  canAfford(models: string[], estimatedTokensPerModel: number = 1000): boolean {
    const estimatedCost = this.estimateCost(models, estimatedTokensPerModel);
    return (this.currentSpendUSD + estimatedCost) <= this.budgetLimitUSD;
  }

  /**
   * Export spend data for analysis
   */
  exportData(): SpendEntry[] {
    return [...this.entries]; // Return copy
  }

  /**
   * Print budget status to console
   */
  printStatus(): void {
    const status = this.checkBudgetStatus();
    console.log(`\n💰 BUDGET STATUS:`);
    console.log(`   Spent: $${status.spentUSD.toFixed(4)} / $${status.budgetUSD} (${status.percentUsed.toFixed(1)}%)`);
    console.log(`   Remaining: $${(status.budgetUSD - status.spentUSD).toFixed(4)}`);
    
    if (status.warning) {
      console.log(`   ⚠️  ${status.warning}`);
    } else {
      console.log(`   ✅ Within budget`);
    }

    const summary = this.getSummary();
    console.log(`\n📊 SPEND BREAKDOWN:`);
    console.log(`   Total entries: ${summary.entriesCount}`);
    console.log(`   Total tokens: ${summary.totalTokens.toLocaleString()}`);
    
    console.log(`\n🏆 Top Models by Cost:`);
    summary.topModels.slice(0, 3).forEach((model, i) => {
      console.log(`   ${i + 1}. ${model.model}: $${model.cost.toFixed(4)} (${model.tokens.toLocaleString()} tokens)`);
    });
  }
}
