#!/usr/bin/env node

/**
 * 🎯 MOA EXPERIMENT CLI
 * 
 * Command-line interface for running Mixture-of-Agents experiments
 */

import { Command } from 'commander';
import { ExperimentRunner, createPlan } from './runner.js';
import { readFile } from 'fs/promises';
import { existsSync } from 'fs';

const program = new Command();

// Load package.json for version info
async function getVersion(): Promise<string> {
  try {
    const packageJson = await readFile('package.json', 'utf8');
    const pkg = JSON.parse(packageJson);
    return pkg.version || '1.0.0';
  } catch {
    return '1.0.0';
  }
}

program
  .name('moa')
  .description('🎯 Mixture-of-Agents Experiment Harness')
  .version(await getVersion());

// Plan command - show what would be executed
program
  .command('plan')
  .description('📋 Create and display experiment execution plan')
  .option('-b, --budget <amount>', 'Budget limit in USD', '200')
  .option('-m, --max-prompts <count>', 'Max prompts per difficulty level', '10')
  .option('--no-shuffle', 'Disable prompt shuffling')
  .action(async (options) => {
    console.log('📋 Creating experiment plan...\n');
    
    try {
      const plan = await createPlan({
        budgetLimitUSD: parseFloat(options.budget),
        maxPromptsPerDifficulty: parseInt(options.maxPrompts),
        shufflePrompts: options.shuffle !== false
      });
      
      console.log('📊 EXPERIMENT PLAN');
      console.log('='.repeat(50));
      console.log(`Total prompts: ${plan.totalPrompts}`);
      console.log(`Estimated cost: $${plan.estimatedCostUSD.toFixed(4)}`);
      console.log(`Budget limit: $${options.budget}`);
      console.log(`Max prompts per difficulty: ${options.maxPrompts}`);
      
      if (plan.estimatedCostUSD > parseFloat(options.budget)) {
        console.log('⚠️  WARNING: Estimated cost exceeds budget!');
      } else {
        console.log('✅ Estimated cost within budget');
      }
      
      // Breakdown by condition
      const byCondition = plan.breakdown.reduce((acc, item) => {
        acc[item.condition] = (acc[item.condition] || 0) + item.promptCount;
        return acc;
      }, {} as Record<string, number>);
      
      console.log('\n📋 Prompts by condition:');
      Object.entries(byCondition).forEach(([condition, count]) => {
        console.log(`   ${condition}: ${count} prompts`);
      });
      
      // Breakdown by combo
      const byCombo = plan.breakdown.reduce((acc, item) => {
        acc[item.combo] = (acc[item.combo] || 0) + item.promptCount;
        return acc;
      }, {} as Record<string, number>);
      
      console.log('\n📦 Prompts by model combo:');
      Object.entries(byCombo).forEach(([combo, count]) => {
        console.log(`   ${combo}: ${count} prompts`);
      });
      
      // Breakdown by difficulty
      const byDifficulty = plan.breakdown.reduce((acc, item) => {
        acc[item.difficulty] = (acc[item.difficulty] || 0) + item.promptCount;
        return acc;
      }, {} as Record<string, number>);
      
      console.log('\n📊 Prompts by difficulty:');
      Object.entries(byDifficulty).forEach(([difficulty, count]) => {
        console.log(`   ${difficulty}: ${count} prompts`);
      });
      
    } catch (error) {
      console.error('❌ Failed to create plan:', error);
      process.exit(1);
    }
  });

// Run command - execute the full experiment
program
  .command('run')
  .description('🚀 Execute the complete MoA experiment')
  .option('-b, --budget <amount>', 'Budget limit in USD', '200')
  .option('-m, --max-prompts <count>', 'Max prompts per difficulty level', '10')
  .option('--no-shuffle', 'Disable prompt shuffling')
  .option('--skip-existing', 'Skip prompts that already have results')
  .option('--dry-run', 'Show plan but don\'t execute')
  .action(async (options) => {
    if (options.dryRun) {
      console.log('🔍 DRY RUN MODE - No actual API calls will be made\n');
      // Show the plan instead
      try {
        const plan = await createPlan({
          budgetLimitUSD: parseFloat(options.budget),
          maxPromptsPerDifficulty: parseInt(options.maxPrompts),
          shufflePrompts: options.shuffle !== false
        });
        
        console.log('📊 DRY RUN PLAN');
        console.log('='.repeat(50));
        console.log(`Total prompts: ${plan.totalPrompts}`);
        console.log(`Estimated cost: $${plan.estimatedCostUSD.toFixed(4)}`);
        console.log('✅ This is what would be executed (no API calls made)');
      } catch (error) {
        console.error('❌ Failed to create dry run plan:', error);
        process.exit(1);
      }
      return;
    }
    
    console.log('🚀 Starting MoA experiment...\n');
    
    // Check prerequisites
    if (!process.env.OPENROUTER_API_KEY) {
      console.error('❌ OPENROUTER_API_KEY environment variable is required');
      console.error('   Please set your OpenRouter API key:');
      console.error('   export OPENROUTER_API_KEY="your-key-here"');
      process.exit(1);
    }
    
    // Check if prompt files exist
    const promptFiles = ['prompts/simple.jsonl', 'prompts/medium.jsonl', 'prompts/hard.jsonl'];
    const missingFiles = promptFiles.filter(file => !existsSync(file));
    
    if (missingFiles.length > 0) {
      console.error('❌ Missing prompt files:');
      missingFiles.forEach(file => console.error(`   ${file}`));
      console.error('\n   Please ensure all prompt files are present.');
      process.exit(1);
    }
    
    try {
      const runner = new ExperimentRunner({
        budgetLimitUSD: parseFloat(options.budget),
        maxPromptsPerDifficulty: parseInt(options.maxPrompts),
        shufflePrompts: options.shuffle !== false,
        skipExisting: options.skipExisting
      });
      
      console.log('🎯 Runner initialized. Starting experiment...\n');
      
      // Run the experiment
      await runner.runExperiment();
      
      console.log('\n🎉 Experiment completed successfully!');
      
    } catch (error) {
      console.error('\n❌ Experiment failed:', error);
      process.exit(1);
    }
  });

// Status command - show current experiment status
program
  .command('status')
  .description('📊 Show current experiment status')
  .action(async () => {
    console.log('📊 EXPERIMENT STATUS');
    console.log('='.repeat(50));
    
    try {
      // Check for recent log files
      const { readdir } = await import('fs/promises');
      const logsDir = 'logs';
      
      if (!existsSync(logsDir)) {
        console.log('📝 No experiment logs found');
        console.log('   Run "moa plan" to see what would be executed');
        console.log('   Run "moa run" to start an experiment');
        return;
      }
      
      const logFiles = await readdir(logsDir);
      const jsonlFiles = logFiles.filter(f => f.endsWith('.jsonl')).sort().reverse();
      
      if (jsonlFiles.length === 0) {
        console.log('📝 No experiment logs found');
        return;
      }
      
      console.log(`📝 Found ${jsonlFiles.length} experiment log files:`);
      jsonlFiles.slice(0, 5).forEach(file => {
        console.log(`   ${file}`);
      });
      
      // Show summary of most recent experiment
      const recentFile = jsonlFiles[0];
      console.log(`\n📊 Most recent experiment: ${recentFile}`);
      
      // Try to load summary file
      const summaryFile = recentFile.replace('.jsonl', '_summary.json');
      if (existsSync(`logs/${summaryFile}`)) {
        const summary = JSON.parse(await readFile(`logs/${summaryFile}`, 'utf8'));
        console.log(`   Duration: ${summary.startTime} → ${summary.endTime || 'ongoing'}`);
        console.log(`   Completed: ${summary.completedPrompts}/${summary.totalPrompts} (${(summary.successRate * 100).toFixed(1)}%)`);
        console.log(`   Total cost: $${summary.totalCostUSD.toFixed(4)}`);
        console.log(`   Budget: $${summary.budgetLimitUSD}`);
      }
      
    } catch (error) {
      console.error('❌ Failed to get status:', error);
    }
  });

// Test command - run validation tests
program
  .command('test')
  .description('🧪 Run validation tests')
  .action(async () => {
    console.log('🧪 Running MoA validation tests...\n');
    
    try {
      const { runAllTests } = await import('./test-runner.js');
      const result = await runAllTests();
      
      if (result.success) {
        console.log('\n✅ All tests passed! System is ready for experiments.');
      } else {
        console.log('\n❌ Some tests failed. Please review and fix issues.');
        process.exit(1);
      }
    } catch (error) {
      console.error('❌ Test execution failed:', error);
      process.exit(1);
    }
  });

// Dashboard command - start web dashboard
program
  .command('dashboard')
  .description('🖥️ Start the web dashboard for monitoring experiments')
  .option('-p, --port <port>', 'Port for dashboard server', '3000')
  .action(async (options) => {
    console.log('🖥️ Starting MoA Dashboard...\n');
    
    try {
      const { DashboardServer } = await import('./dashboard-server.js');
      const server = new DashboardServer(parseInt(options.port));
      
      await server.start();
      
      console.log(`\n🌐 Dashboard available at: http://localhost:${options.port}`);
      console.log('📊 Real-time experiment monitoring active');
      console.log('⏹️  Press Ctrl+C to stop');
      
      // Graceful shutdown
      process.on('SIGINT', async () => {
        console.log('\n🛑 Shutting down dashboard server...');
        await server.stop();
        process.exit(0);
      });
      
    } catch (error) {
      console.error('❌ Failed to start dashboard:', error);
      process.exit(1);
    }
  });

// Examples command - show usage examples
program
  .command('examples')
  .description('📚 Show usage examples')
  .action(() => {
    console.log('📚 MOA EXPERIMENT EXAMPLES');
    console.log('='.repeat(50));
    
    console.log('\n1️⃣ Quick test with small budget:');
    console.log('   moa plan --budget 10 --max-prompts 2');
    console.log('   moa run --budget 10 --max-prompts 2');
    
    console.log('\n2️⃣ Full experiment:');
    console.log('   moa plan --budget 200 --max-prompts 10');
    console.log('   moa run --budget 200 --max-prompts 10');
    
    console.log('\n3️⃣ Resume existing experiment:');
    console.log('   moa run --skip-existing');
    
    console.log('\n4️⃣ Check what would run (dry run):');
    console.log('   moa run --dry-run');
    
    console.log('\n5️⃣ Monitor progress:');
    console.log('   moa status');
    
    console.log('\n6️⃣ Validate system:');
    console.log('   moa test');
    
    console.log('\n7️⃣ Start web dashboard:');
    console.log('   moa dashboard');
    console.log('   moa dashboard --port 8080');
    
    console.log('\n🔧 Configuration:');
    console.log('   export OPENROUTER_API_KEY="your-key-here"');
    console.log('   export OPENROUTER_HTTP_REFERER="your-site.com"  # optional');
    
    console.log('\n📁 Required files:');
    console.log('   prompts/simple.jsonl   # Simple prompts');
    console.log('   prompts/medium.jsonl   # Medium complexity');
    console.log('   prompts/hard.jsonl     # Hard prompts');
    console.log('   configs/models.yml     # Model combinations');
    
    console.log('\n📊 Output files:');
    console.log('   logs/exp_*.jsonl       # Detailed experiment logs');
    console.log('   logs/exp_*_summary.json # Experiment summaries');
  });

// Error handling
try {
  await program.parseAsync();
} catch (error: any) {
  if (error?.code === 'commander.helpDisplayed') {
    // This is normal when --help is used
    process.exit(0);
  } else if (error?.code === 'commander.unknownOption' || error?.code === 'commander.unknownCommand') {
    console.error(`❌ ${error.message}`);
    console.error('\n💡 Use "moa --help" to see available commands');
    console.error('   Use "moa examples" to see usage examples');
    process.exit(1);
  } else {
    console.error('❌ Unexpected error:', error);
    process.exit(1);
  }
}
