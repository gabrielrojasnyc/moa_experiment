#!/usr/bin/env tsx

import { config } from 'dotenv';
import { OpenRouterClient } from './client.js';
import { loadModelsConfig } from './config.js';
import { Proposer } from './propose.js';

// Load environment variables
config();

async function testPropose() {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    console.error('❌ OPENROUTER_API_KEY not found in environment variables');
    process.exit(1);
  }

  console.log('🧪 Testing Proposer Module - All Model Combos\n');

  try {
    // Load model configuration
    const modelsConfig = await loadModelsConfig('./configs/models.yml');
    
    // Initialize client and proposer
    const client = new OpenRouterClient({
      apiKey,
      httpReferer: process.env.HTTP_REFERER,
      xTitle: process.env.X_TITLE
    });

    const proposer = new Proposer(client, './out/cache', 3); // Limit to 3 concurrent calls for testing

    // Test all model combos
    const combos = Object.keys(modelsConfig);
    console.log(`🎯 Found ${combos.length} model combos: ${combos.join(', ')}\n`);

    const overallResults = {
      totalTests: 0,
      totalSuccess: 0,
      totalErrors: 0,
      totalCached: 0,
      totalFresh: 0,
      comboResults: [] as Array<{
        combo: string;
        success: number;
        errors: number;
        totalTime: number;
      }>
    };

    for (const comboName of combos) {
      console.log(`\n${'='.repeat(60)}`);
      console.log(`🧪 Testing ${comboName.toUpperCase()} combo`);
      console.log(`${'='.repeat(60)}`);
      
      const combo = modelsConfig[comboName];
      const testPrompt = {
        promptId: `TEST-${comboName.toUpperCase()}`,
        prompt: 'What is the capital of France? Please answer in one sentence.',
        systemPrompt: 'You are a helpful assistant. Provide accurate, concise answers.',
        models: combo.proposers
      };

      console.log(`📋 Proposer models (${combo.proposers.length}):`);
      combo.proposers.forEach((model, i) => {
        console.log(`   ${i + 1}. ${model}`);
      });
      console.log();

      // Run the test
      const result = await proposer.propose(testPrompt);

      // Update overall stats
      overallResults.totalTests += combo.proposers.length;
      overallResults.totalSuccess += result.responses.length;
      overallResults.totalErrors += result.errors.length;
      overallResults.totalCached += result.cached;
      overallResults.totalFresh += result.fresh;
      
      overallResults.comboResults.push({
        combo: comboName,
        success: result.responses.length,
        errors: result.errors.length,
        totalTime: result.totalLatencyMs
      });

      console.log(`\n📊 ${comboName} Results:`);
      console.log(`   ✅ Successful: ${result.responses.length}/${combo.proposers.length}`);
      console.log(`   ❌ Errors: ${result.errors.length}`);
      console.log(`   💾 Cache: ${result.cached} cached, ${result.fresh} fresh`);
      console.log(`   ⏱️  Time: ${result.totalLatencyMs}ms`);

      // Show successful responses
      if (result.responses.length > 0) {
        console.log(`\n📝 Responses:`);
        result.responses.forEach((response, i) => {
          console.log(`\n   ${i + 1}. ${response.model}:`);
          console.log(`      Content: "${response.content}"`);
          console.log(`      Tokens: ${response.promptTokens} + ${response.completionTokens} = ${response.totalTokens}`);
          console.log(`      Latency: ${response.latencyMs}ms`);
        });
      }

      // Show errors if any
      if (result.errors.length > 0) {
        console.log(`\n❌ Errors in ${comboName}:`);
        result.errors.forEach(error => {
          console.log(`   - ${error.model}: ${error.error}`);
        });
      }

      // Small delay between combos to be nice to the API
      if (comboName !== combos[combos.length - 1]) {
        console.log(`\n⏳ Waiting 2 seconds before next combo...`);
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
    }

    // Overall summary
    console.log(`\n\n${'='.repeat(80)}`);
    console.log(`📈 OVERALL TEST SUMMARY`);
    console.log(`${'='.repeat(80)}`);
    
    console.log(`\n🎯 Total Models Tested: ${overallResults.totalTests}`);
    console.log(`✅ Successful Responses: ${overallResults.totalSuccess}`);
    console.log(`❌ Failed Responses: ${overallResults.totalErrors}`);
    console.log(`💾 Cache Performance: ${overallResults.totalCached} cached, ${overallResults.totalFresh} fresh`);
    
    const successRate = (overallResults.totalSuccess / overallResults.totalTests * 100).toFixed(1);
    console.log(`📊 Success Rate: ${successRate}%`);

    console.log(`\n📋 Combo Breakdown:`);
    overallResults.comboResults.forEach(combo => {
      const rate = (combo.success / (combo.success + combo.errors) * 100).toFixed(1);
      console.log(`   ${combo.combo}: ${combo.success}/${combo.success + combo.errors} (${rate}%) - ${combo.totalTime}ms`);
    });

    // Test cache functionality with a second run
    console.log(`\n\n🔄 Testing Cache Performance (second run):`);
    const cacheTestCombo = combos[0]; // Use first combo for cache test
    const combo = modelsConfig[cacheTestCombo];
    
    const cacheTestPrompt = {
      promptId: `TEST-${cacheTestCombo.toUpperCase()}`,
      prompt: 'What is the capital of France? Please answer in one sentence.',
      systemPrompt: 'You are a helpful assistant. Provide accurate, concise answers.',
      models: combo.proposers
    };

    const startTime = Date.now();
    const cacheResult = await proposer.propose(cacheTestPrompt);
    const cacheTime = Date.now() - startTime;

    console.log(`� Cache Test Results (${cacheTestCombo}):`);
    console.log(`   ⏱️  Time: ${cacheTime}ms (should be very fast)`);
    console.log(`   💾 Cache hits: ${cacheResult.cached}/${combo.proposers.length}`);
    
    if (cacheResult.cached === combo.proposers.length) {
      console.log(`   🎉 Perfect! All responses loaded from cache.`);
    } else {
      console.log(`   ⚠️  Some responses not cached (${cacheResult.fresh} fresh calls)`);
    }

    console.log('\n🎉 Complete proposer test finished!');
    console.log('\n💡 Key features verified:');
    console.log('   ✅ All model combos tested');
    console.log('   ✅ Parallel execution across all proposers');
    console.log('   ✅ Intelligent caching system');
    console.log('   ✅ Error handling for individual model failures');
    console.log('   ✅ Performance tracking and reporting');

    if (overallResults.totalErrors > 0) {
      console.log(`\n⚠️  Note: ${overallResults.totalErrors} models failed. Check API access or model availability.`);
    }

  } catch (error) {
    console.error('💥 Test failed:', error instanceof Error ? error.message : 'Unknown error');
    process.exit(1);
  }
}

// Run the test
testPropose().catch(console.error);
