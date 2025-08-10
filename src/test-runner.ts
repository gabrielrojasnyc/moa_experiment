/**
 * 🧪 RUNNER TESTS
 * 
 * Tests for the main experiment runner orchestration
 */

import { ExperimentRunner, createPlan } from './runner.js';
import { writeFile, mkdir } from 'fs/promises';
import path from 'path';

// Mock prompt data for testing
const testPrompts = {
  simple: [
    { id: 'simple_1', prompt: 'What is 2 + 2?' },
    { id: 'simple_2', prompt: 'Name a color.' }
  ],
  medium: [
    { id: 'medium_1', prompt: 'Explain photosynthesis briefly.' }
  ],
  hard: [
    { id: 'hard_1', prompt: 'Analyze the economic implications of quantum computing.' }
  ]
};

async function setupTestPrompts() {
  const promptsDir = 'prompts';
  await mkdir(promptsDir, { recursive: true });
  
  // Create test prompt files
  for (const [difficulty, prompts] of Object.entries(testPrompts)) {
    const content = prompts.map(p => JSON.stringify(p)).join('\n');
    await writeFile(path.join(promptsDir, `${difficulty}.jsonl`), content);
  }
  
  console.log('✅ Test prompts created');
}

async function testRunnerInitialization() {
  console.log('\n🧪 Testing Runner Initialization...');
  
  try {
    const runner = new ExperimentRunner({
      budgetLimitUSD: 50,
      maxPromptsPerDifficulty: 2,
      shufflePrompts: false
    });
    
    const status = runner.getStatus();
    console.log(`✅ Runner initialized with experiment ID: ${status.experimentId}`);
    console.log(`   Budget: $${status.budgetStatus.budgetUSD}`);
    console.log(`   Entries: ${status.entriesCount}`);
    
    return true;
  } catch (error) {
    console.error('❌ Runner initialization failed:', error);
    return false;
  }
}

async function testPlanCreation() {
  console.log('\n🧪 Testing Plan Creation...');
  
  try {
    const plan = await createPlan({
      budgetLimitUSD: 100,
      maxPromptsPerDifficulty: 3
    });
    
    console.log(`✅ Plan created successfully`);
    console.log(`   Total prompts: ${plan.totalPrompts}`);
    console.log(`   Estimated cost: $${plan.estimatedCostUSD.toFixed(4)}`);
    console.log(`   Breakdown items: ${plan.breakdown.length}`);
    
    // Validate plan structure
    const conditions = new Set(plan.breakdown.map(b => b.condition));
    const combos = new Set(plan.breakdown.map(b => b.combo));
    const difficulties = new Set(plan.breakdown.map(b => b.difficulty));
    
    console.log(`   Unique conditions: ${conditions.size}`);
    console.log(`   Unique combos: ${combos.size}`);
    console.log(`   Unique difficulties: ${difficulties.size}`);
    
    // Expected conditions
    const expectedConditions = ['baseline_single', 'moa_1l_vote', 'moa_1l_synth', 'moa_2l_vote_synth', 'moa_2l_synth_synth'];
    const hasAllConditions = expectedConditions.every(c => conditions.has(c));
    
    if (hasAllConditions) {
      console.log(`✅ All expected conditions present`);
    } else {
      console.log(`⚠️ Missing conditions: ${expectedConditions.filter(c => !conditions.has(c))}`);
    }
    
    return plan.totalPrompts > 0 && plan.estimatedCostUSD > 0;
  } catch (error) {
    console.error('❌ Plan creation failed:', error);
    return false;
  }
}

async function testBudgetTracking() {
  console.log('\n🧪 Testing Budget Tracking...');
  
  try {
    const runner = new ExperimentRunner({ budgetLimitUSD: 10 });
    const status = runner.getStatus();
    
    console.log(`✅ Budget tracking initialized`);
    console.log(`   Budget limit: $${status.budgetStatus.budgetUSD}`);
    console.log(`   Current spend: $${status.budgetStatus.spentUSD}`);
    console.log(`   Percent used: ${status.budgetStatus.percentUsed}%`);
    console.log(`   Within budget: ${status.budgetStatus.withinBudget}`);
    
    const isValid = status.budgetStatus.budgetUSD === 10 && 
                   status.budgetStatus.spentUSD === 0 &&
                   status.budgetStatus.withinBudget === true;
    
    if (isValid) {
      console.log(`✅ Budget tracking working correctly`);
    } else {
      console.log(`❌ Budget tracking has issues`);
    }
    
    return isValid;
  } catch (error) {
    console.error('❌ Budget tracking test failed:', error);
    return false;
  }
}

async function testPlanBreakdown() {
  console.log('\n🧪 Testing Plan Breakdown...');
  
  try {
    const plan = await createPlan({ maxPromptsPerDifficulty: 2 });
    
    // Group by condition
    const byCondition = plan.breakdown.reduce((acc, item) => {
      acc[item.condition] = (acc[item.condition] || 0) + item.promptCount;
      return acc;
    }, {} as Record<string, number>);
    
    console.log(`✅ Plan breakdown analysis:`);
    Object.entries(byCondition).forEach(([condition, count]) => {
      console.log(`   ${condition}: ${count} prompts`);
    });
    
    // Group by combo
    const byCombo = plan.breakdown.reduce((acc, item) => {
      acc[item.combo] = (acc[item.combo] || 0) + item.promptCount;
      return acc;
    }, {} as Record<string, number>);
    
    console.log(`\n� By combo:`);
    Object.entries(byCombo).forEach(([combo, count]) => {
      console.log(`   ${combo}: ${count} prompts`);
    });
    
    return Object.keys(byCondition).length === 5 && Object.keys(byCombo).length >= 3;
  } catch (error) {
    console.error('❌ Plan breakdown test failed:', error);
    return false;
  }
}

// Main test runner
export async function runAllTests() {
  console.log('🎯 RUNNER MODULE TESTS');
  console.log('='.repeat(50));
  
  // Setup
  await setupTestPrompts();
  
  const tests = [
    { name: 'Runner Initialization', fn: testRunnerInitialization },
    { name: 'Plan Creation', fn: testPlanCreation },
    { name: 'Budget Tracking', fn: testBudgetTracking },
    { name: 'Plan Breakdown', fn: testPlanBreakdown }
  ];
  
  let passed = 0;
  let total = tests.length;
  
  for (const test of tests) {
    try {
      const result = await test.fn();
      if (result) {
        passed++;
        console.log(`✅ ${test.name} PASSED`);
      } else {
        console.log(`❌ ${test.name} FAILED`);
      }
    } catch (error) {
      console.log(`❌ ${test.name} ERROR:`, error);
    }
  }
  
  console.log('\n' + '='.repeat(50));
  console.log(`🎯 RUNNER TESTS COMPLETE: ${passed}/${total} passed (${((passed/total)*100).toFixed(1)}%)`);
  
  if (passed === total) {
    console.log('🎉 All runner tests passed! Ready for full experiment execution.');
  } else {
    console.log('⚠️ Some tests failed. Review issues before running experiments.');
  }
  
  return { passed, total, success: passed === total };
}

// Run tests if this file is executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  runAllTests().catch(console.error);
}
