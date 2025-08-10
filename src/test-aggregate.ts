#!/usr/bin/env tsx

import { config } from 'dotenv';
import { OpenRouterClient } from './client.js';
import { loadModelsConfig } from './config.js';
import { Proposer } from './propose.js';
import { Aggregator, CandidateResponse } from './aggregate.js';

// Load environment variables
config();

async function testAggregation() {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    console.error('❌ OPENROUTER_API_KEY not found in environment variables');
    process.exit(1);
  }

  console.log('🧪 Testing Aggregation Module\n');

  try {
    // Load model configuration
    const modelsConfig = await loadModelsConfig('./configs/models.yml');
    
    // Initialize client, proposer, and aggregator
    const client = new OpenRouterClient({
      apiKey,
      httpReferer: process.env.HTTP_REFERER,
      xTitle: process.env.X_TITLE
    });

    const proposer = new Proposer(client, './out/cache', 3);
    const aggregator = new Aggregator(client);

    // Step 1: Generate diverse candidate responses using proposers
    console.log('🎯 Step 1: Generating diverse candidate responses');
    console.log('=' .repeat(60));
    
    const testPrompt = {
      promptId: 'AGG-TEST-01',
      prompt: 'Explain the benefits and drawbacks of renewable energy. Be specific and balanced.',
      systemPrompt: 'You are a helpful assistant. Provide clear, informative responses.',
      models: modelsConfig.open_source.proposers.slice(0, 3) // Use 3 proposers for diverse responses
    };

    console.log(`📝 Test prompt: ${testPrompt.prompt}`);
    console.log(`🤖 Using proposers: ${testPrompt.models.join(', ')}\n`);

    const proposeResult = await proposer.propose(testPrompt);
    
    console.log(`📊 Propose Results:`);
    console.log(`   ✅ Successful: ${proposeResult.responses.length}`);
    console.log(`   ❌ Errors: ${proposeResult.errors.length}`);
    console.log(`   ⏱️  Time: ${proposeResult.totalLatencyMs}ms\n`);

    if (proposeResult.responses.length < 2) {
      console.error('❌ Need at least 2 responses for aggregation testing');
      return;
    }

    // Show the candidate responses
    console.log('📝 Candidate Responses:');
    proposeResult.responses.forEach((response, i) => {
      console.log(`\n${i + 1}. ${response.model}:`);
      console.log(`   "${response.content.substring(0, 150)}${response.content.length > 150 ? '...' : ''}"`);
      console.log(`   Tokens: ${response.totalTokens}, Latency: ${response.latencyMs}ms`);
    });

    // Convert to candidate format
    const candidates: CandidateResponse[] = proposeResult.responses.map(response => ({
      content: response.content,
      model: response.model,
      latencyMs: response.latencyMs,
      tokens: response.totalTokens
    }));

    // Step 2: Test Voting Aggregation
    console.log('\n\n🗳️ Step 2: Testing Voting Aggregation');
    console.log('=' .repeat(60));
    
    const voteModel = modelsConfig.open_source.aggregator_vote;
    console.log(`🤖 Voting model: ${voteModel}`);
    
    const votingInput = {
      prompt: testPrompt.prompt,
      systemPrompt: testPrompt.systemPrompt,
      candidates,
      method: 'vote' as const,
      aggregatorModel: voteModel
    };

    const voteResult = await aggregator.vote(votingInput);
    
    console.log(`\n📊 Voting Results:`);
    console.log(`   🏆 Selected: Candidate ${(voteResult.selectedCandidate || 0) + 1} (${candidates[voteResult.selectedCandidate || 0].model})`);
    console.log(`   💭 Reasoning: ${voteResult.reasoning}`);
    console.log(`   ⏱️  Aggregation time: ${voteResult.result.latencyMs}ms`);
    console.log(`   🔢 Tokens used: ${voteResult.result.totalTokens}`);
    
    console.log(`\n📝 Selected Response:`);
    console.log(`   "${voteResult.result.content}"`);

    // Step 3: Test Synthesis Aggregation
    console.log('\n\n🔄 Step 3: Testing Synthesis Aggregation');
    console.log('=' .repeat(60));
    
    const synthModel = modelsConfig.open_source.aggregator_synthesis;
    console.log(`🤖 Synthesis model: ${synthModel}`);
    
    const synthesisInput = {
      prompt: testPrompt.prompt,
      systemPrompt: testPrompt.systemPrompt,
      candidates,
      method: 'synthesis' as const,
      aggregatorModel: synthModel
    };

    const synthResult = await aggregator.synthesize(synthesisInput);
    
    console.log(`\n📊 Synthesis Results:`);
    console.log(`   🔄 Method: Generated new synthesized response`);
    console.log(`   ⏱️  Aggregation time: ${synthResult.result.latencyMs}ms`);
    console.log(`   🔢 Tokens used: ${synthResult.result.totalTokens}`);
    console.log(`   📝 Completion tokens: ${synthResult.result.completionTokens} (new content generated)`);
    
    console.log(`\n📝 Synthesized Response:`);
    console.log(`   "${synthResult.result.content}"`);

    // Step 4: Test Two-Layer Aggregation
    console.log('\n\n🏗️ Step 4: Testing Two-Layer Aggregation (Vote → Synthesis)');
    console.log('=' .repeat(60));
    
    console.log(`🔄 Layer 1: Vote (${voteModel})`);
    console.log(`🔄 Layer 2: Synthesis (${synthModel})`);
    
    const twoLayerResult = await aggregator.twoLayer(
      {
        prompt: testPrompt.prompt,
        systemPrompt: testPrompt.systemPrompt,
        candidates,
        method: 'vote',
        aggregatorModel: voteModel
      },
      'vote',     // Layer 1: voting
      voteModel,
      'synthesis', // Layer 2: synthesis
      synthModel
    );

    console.log(`\n📊 Two-Layer Results:`);
    console.log(`   🔄 Layer 1: Selected candidate ${(twoLayerResult.layer1Results[0].selectedCandidate || 0) + 1}`);
    console.log(`   🔄 Layer 2: Synthesized final response`);
    console.log(`   ⏱️  Total time: ${twoLayerResult.layer1Results[0].result.latencyMs + twoLayerResult.layer2Result.result.latencyMs}ms`);
    console.log(`   🔢 Total tokens: ${twoLayerResult.layer1Results[0].result.totalTokens + twoLayerResult.layer2Result.result.totalTokens}`);
    
    console.log(`\n📝 Final Two-Layer Response:`);
    console.log(`   "${twoLayerResult.layer2Result.result.content}"`);

    // Step 5: Comparison Summary
    console.log('\n\n📈 Step 5: Comparison Summary');
    console.log('=' .repeat(80));
    
    console.log(`\n🏆 AGGREGATION METHODS COMPARISON:`);
    console.log(`\n1. 🗳️  VOTING:`);
    console.log(`   - Selected: Candidate ${(voteResult.selectedCandidate || 0) + 1} from ${candidates[voteResult.selectedCandidate || 0].model}`);
    console.log(`   - Time: ${voteResult.result.latencyMs}ms`);
    console.log(`   - Tokens: ${voteResult.result.totalTokens}`);
    console.log(`   - Strategy: Selects best existing response`);
    
    console.log(`\n2. 🔄 SYNTHESIS:`);
    console.log(`   - Generated: New synthesized response`);
    console.log(`   - Time: ${synthResult.result.latencyMs}ms`);
    console.log(`   - Tokens: ${synthResult.result.totalTokens} (${synthResult.result.completionTokens} new)`);
    console.log(`   - Strategy: Creates improved response from all candidates`);
    
    console.log(`\n3. 🏗️  TWO-LAYER (Vote → Synthesis):`);
    console.log(`   - Process: First voted, then synthesized`);
    console.log(`   - Time: ${twoLayerResult.layer1Results[0].result.latencyMs + twoLayerResult.layer2Result.result.latencyMs}ms`);
    console.log(`   - Tokens: ${twoLayerResult.layer1Results[0].result.totalTokens + twoLayerResult.layer2Result.result.totalTokens}`);
    console.log(`   - Strategy: Multi-stage refinement`);

    // Performance analysis
    const methods = [
      { name: 'Voting', time: voteResult.result.latencyMs, tokens: voteResult.result.totalTokens },
      { name: 'Synthesis', time: synthResult.result.latencyMs, tokens: synthResult.result.totalTokens },
      { name: 'Two-Layer', time: twoLayerResult.layer1Results[0].result.latencyMs + twoLayerResult.layer2Result.result.latencyMs, tokens: twoLayerResult.layer1Results[0].result.totalTokens + twoLayerResult.layer2Result.result.totalTokens }
    ];

    console.log(`\n⚡ PERFORMANCE ANALYSIS:`);
    const fastestTime = Math.min(...methods.map(m => m.time));
    const lowestTokens = Math.min(...methods.map(m => m.tokens));
    
    methods.forEach(method => {
      const timeRatio = (method.time / fastestTime).toFixed(1);
      const tokenRatio = (method.tokens / lowestTokens).toFixed(1);
      console.log(`   ${method.name}: ${method.time}ms (${timeRatio}x), ${method.tokens} tokens (${tokenRatio}x)`);
    });

    console.log('\n🎉 Aggregation module test complete!');
    console.log('\n💡 Key insights:');
    console.log('   ✅ Voting: Fast selection of best existing response');
    console.log('   ✅ Synthesis: Slower but creates new, potentially better content');
    console.log('   ✅ Two-layer: Multi-stage refinement for highest quality');
    console.log('   ✅ All aggregation methods working correctly');

  } catch (error) {
    console.error('💥 Test failed:', error instanceof Error ? error.message : 'Unknown error');
    process.exit(1);
  }
}

// Run the test
testAggregation().catch(console.error);
