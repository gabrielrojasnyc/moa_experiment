/**
 * 🧪 DASHBOARD DEMO
 * 
 * Creates some sample experiment data to showcase the dashboard
 */

import { JSONLLogger, ExperimentLogEntry } from './logger.js';
import { SpendTracker } from './spend-tracker.js';

async function createDemoData() {
    console.log('🎬 Creating dashboard demo data...\n');
    
    // Create a demo experiment
    const logger = new JSONLLogger('demo_experiment');
    const spendTracker = new SpendTracker(50);
    
    console.log(`📝 Demo experiment ID: ${logger.getExperimentId()}`);
    
    // Simulate some experiment entries
    const conditions = ['baseline_single', 'moa_1l_vote', 'moa_1l_synth', 'moa_2l_vote_synth', 'moa_2l_synth_synth'];
    const combos = ['open_source', 'closed_latest', 'non_american', 'american'];
    const difficulties: ('simple' | 'medium' | 'hard')[] = ['simple', 'medium', 'hard'];
    
    let entryCount = 0;
    
    for (let i = 0; i < 10; i++) {
        const condition = conditions[i % conditions.length];
        const combo = combos[i % combos.length];
        const difficulty = difficulties[i % difficulties.length];
        
        // Simulate different performance characteristics
        const baseTime = condition === 'baseline_single' ? 2000 : 4000;
        const variance = Math.random() * 1000;
        const totalDurationMs = baseTime + variance;
        
        const baseTokens = condition === 'baseline_single' ? 800 : 1500;
        const tokenVariance = Math.random() * 500;
        const totalTokens = Math.floor(baseTokens + tokenVariance);
        
        const estimatedCostUSD = (totalTokens / 1000) * 0.01 * (Math.random() * 0.5 + 0.75);
        
        const success = Math.random() > 0.05; // 95% success rate
        
        // Create log entry
        const logEntry: Omit<ExperimentLogEntry, 'timestamp'> = {
            promptId: `demo_prompt_${i + 1}`,
            condition,
            combo,
            difficulty,
            prompt: `Demo prompt ${i + 1}: What is the meaning of life?`,
            proposerModels: condition === 'baseline_single' ? ['gpt-3.5-turbo'] : 
                          ['gpt-3.5-turbo', 'claude-3-haiku', 'llama-3-8b'],
            proposerResponses: [{
                model: 'gpt-3.5-turbo',
                response: `Demo response ${i + 1}`,
                cached: Math.random() > 0.7,
                durationMs: totalDurationMs * 0.6,
                tokens: Math.floor(totalTokens * 0.6)
            }],
            aggregatorModel: condition !== 'baseline_single' ? 'claude-3-sonnet' : undefined,
            aggregationStrategy: condition.includes('vote') ? 'vote' : 
                               condition.includes('synth') ? 'synthesize' : undefined,
            aggregationResponse: condition !== 'baseline_single' ? 
                               `Aggregated response ${i + 1}` : undefined,
            aggregationDurationMs: condition !== 'baseline_single' ? totalDurationMs * 0.4 : undefined,
            aggregationTokens: condition !== 'baseline_single' ? Math.floor(totalTokens * 0.4) : undefined,
            finalResponse: `Final demo response ${i + 1}`,
            totalDurationMs,
            totalTokens,
            estimatedCostUSD,
            success,
            error: success ? undefined : 'Demo error for testing',
            cacheHits: Math.floor(Math.random() * 3),
            cacheMisses: Math.floor(Math.random() * 2)
        };
        
        // Log the entry
        await logger.logEntry(logEntry);
        
        // Record spend
        spendTracker.recordSpend({
            promptId: logEntry.promptId,
            condition,
            combo,
            model: condition === 'baseline_single' ? 'gpt-3.5-turbo' : 'multi-model',
            promptTokens: Math.floor(totalTokens * 0.3),
            completionTokens: Math.floor(totalTokens * 0.7),
            totalTokens,
            estimatedCostUSD
        });
        
        entryCount++;
        console.log(`📊 Created entry ${entryCount}: ${condition}/${combo}/${difficulty} - ${success ? '✅' : '❌'}`);
        
        // Small delay to simulate real-time processing
        await new Promise(resolve => setTimeout(resolve, 500));
    }
    
    // Generate summary
    console.log('\n📊 Generating experiment summary...');
    const summary = await logger.generateSummary(50);
    
    console.log('\n✅ Demo data created successfully!');
    console.log(`   Experiment ID: ${logger.getExperimentId()}`);
    console.log(`   Entries: ${entryCount}`);
    console.log(`   Total cost: $${summary.totalCostUSD.toFixed(4)}`);
    console.log(`   Success rate: ${(summary.successRate * 100).toFixed(1)}%`);
    
    spendTracker.printStatus();
    
    console.log('\n🖥️ Check the dashboard to see the data!');
    console.log('   http://localhost:3000');
}

// Run demo if called directly
if (import.meta.url === `file://${process.argv[1]}`) {
    createDemoData().catch(console.error);
}

export { createDemoData };
