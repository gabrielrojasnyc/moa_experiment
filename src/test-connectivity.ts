#!/usr/bin/env tsx

import { config } from 'dotenv';
import { OpenRouterClient } from './client.js';
import { loadModelsConfig, getAllModels } from './config.js';
import pLimit from 'p-limit';

// Load environment variables
config();

async function testConnectivity() {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    console.error('❌ OPENROUTER_API_KEY not found in environment variables');
    console.log('💡 Please copy .env.example to .env and add your API key');
    process.exit(1);
  }

  console.log('🚀 Testing connectivity to all models...\n');

  try {
    // Load model configuration
    const modelsConfig = await loadModelsConfig('./configs/models.yml');
    const allModels = getAllModels(modelsConfig);
    
    console.log(`📋 Found ${allModels.length} unique models across all combos:\n`);
    
    // Initialize client
    const client = new OpenRouterClient({
      apiKey,
      httpReferer: process.env.HTTP_REFERER,
      xTitle: process.env.X_TITLE
    });

    // Test models with concurrency limit to avoid rate limiting
    const limit = pLimit(3); // Test 3 models at a time
    const results = await Promise.allSettled(
      allModels.map(model => 
        limit(() => client.testModel(model))
      )
    );

    // Summary
    console.log('\n📊 Connectivity Test Results:');
    console.log('═'.repeat(50));
    
    const successful = results.filter(r => r.status === 'fulfilled' && r.value === true);
    const failed = results.filter(r => r.status === 'rejected' || (r.status === 'fulfilled' && r.value === false));
    
    console.log(`✅ Successful: ${successful.length}/${allModels.length}`);
    console.log(`❌ Failed: ${failed.length}/${allModels.length}`);
    
    if (failed.length > 0) {
      console.log('\n🔍 Failed Models:');
      failed.forEach((result, index) => {
        const model = allModels[results.indexOf(result)];
        if (result.status === 'rejected') {
          console.log(`   - ${model}: ${result.reason}`);
        } else {
          console.log(`   - ${model}: Connection test failed`);
        }
      });
    }

    // Show combo breakdown
    console.log('\n📦 Model Combos:');
    for (const [comboName, combo] of Object.entries(modelsConfig)) {
      console.log(`\n${comboName}:`);
      console.log(`  Proposers: ${combo.proposers.join(', ')}`);
      console.log(`  Aggregator (synthesis): ${combo.aggregator_synthesis}`);
      console.log(`  Aggregator (vote): ${combo.aggregator_vote}`);
    }

    if (failed.length === 0) {
      console.log('\n🎉 All models are accessible! Ready to run experiments.');
    } else {
      console.log(`\n⚠️  ${failed.length} models failed connectivity test. Check API access or model availability.`);
    }

  } catch (error) {
    console.error('💥 Failed to test connectivity:', error instanceof Error ? error.message : 'Unknown error');
    process.exit(1);
  }
}

// Run the test
testConnectivity().catch(console.error);
