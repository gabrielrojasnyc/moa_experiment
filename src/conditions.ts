import { OpenRouterClient } from './client.js';
import { Proposer, ProposerResults } from './propose.js';
import { Aggregator, AggregationResult } from './aggregate.js';
import { ModelCombo } from './config.js';

// Types for experimental conditions
export interface ConditionInput {
  promptId: string;
  prompt: string;
  systemPrompt?: string;
  combo: ModelCombo;
  comboName: string;
}

export interface ConditionResult {
  condition: string;
  promptId: string;
  comboName: string;
  success: boolean;
  totalTimeMs: number;
  totalTokens: number;
  estimatedCost?: number;
  
  // Phase results
  proposeResult?: ProposerResults;
  aggregateResult?: AggregationResult;
  twoLayerResults?: {
    layer1: AggregationResult;
    layer2: AggregationResult;
  };
  
  // Final output
  finalResponse: string;
  responseSource: string; // Which model/method produced the final response
  
  // Error info
  error?: string;
}

/**
 * 🎯 EXPERIMENTAL CONDITIONS HANDLER
 * 
 * Implements the 5 experimental conditions defined in our research design:
 * 1. baseline_single - Single model (no MoA)
 * 2. moa_1l_vote - Propose → Vote
 * 3. moa_1l_synth - Propose → Synthesis  
 * 4. moa_2l_vote_synth - Propose → Vote → Synthesis
 * 5. moa_2l_synth_synth - Propose → Group Synthesis → Final Synthesis
 */
export class ExperimentalConditions {
  private client: OpenRouterClient;
  private proposer: Proposer;
  private aggregator: Aggregator;

  constructor(client: OpenRouterClient, cacheDir: string = './out/cache') {
    this.client = client;
    this.proposer = new Proposer(client, cacheDir, 3); // 3 concurrent calls
    this.aggregator = new Aggregator(client);
  }

  /**
   * 📝 BASELINE_SINGLE: Single model response (no MoA)
   * 
   * Uses the first proposer model directly without any aggregation.
   * This serves as our control condition to measure MoA effectiveness against.
   */
  async baselineSingle(input: ConditionInput): Promise<ConditionResult> {
    console.log(`🔍 Running baseline_single for ${input.promptId}`);
    const startTime = Date.now();

    try {
      // Use the first proposer model as our baseline
      const model = input.combo.proposers[0];
      console.log(`📱 Using baseline model: ${model}`);

      const result = await this.client.callModel(
        model,
        input.prompt,
        input.systemPrompt
      );

      const totalTime = Date.now() - startTime;

      return {
        condition: 'baseline_single',
        promptId: input.promptId,
        comboName: input.comboName,
        success: true,
        totalTimeMs: totalTime,
        totalTokens: result.totalTokens,
        estimatedCost: result.cost,
        finalResponse: result.content,
        responseSource: model
      };

    } catch (error) {
      const totalTime = Date.now() - startTime;
      console.error(`❌ baseline_single failed:`, error instanceof Error ? error.message : 'Unknown error');
      
      return {
        condition: 'baseline_single',
        promptId: input.promptId,
        comboName: input.comboName,
        success: false,
        totalTimeMs: totalTime,
        totalTokens: 0,
        finalResponse: '',
        responseSource: 'error',
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * 🗳️ MOA_1L_VOTE: Propose → Vote (1-layer voting)
   * 
   * 1. Run all proposer models in parallel
   * 2. Use voting aggregator to select the best response
   */
  async moa1lVote(input: ConditionInput): Promise<ConditionResult> {
    console.log(`🗳️ Running moa_1l_vote for ${input.promptId}`);
    const startTime = Date.now();

    try {
      // Step 1: Generate proposals
      const proposeResult = await this.proposer.propose({
        promptId: input.promptId,
        prompt: input.prompt,
        systemPrompt: input.systemPrompt,
        models: input.combo.proposers
      });

      if (proposeResult.responses.length === 0) {
        throw new Error('No successful proposals generated');
      }

      // Step 2: Vote on best response
      const candidates = proposeResult.responses.map(response => ({
        content: response.content,
        model: response.model,
        latencyMs: response.latencyMs,
        tokens: response.totalTokens
      }));

      const aggregateResult = await this.aggregator.vote({
        prompt: input.prompt,
        systemPrompt: input.systemPrompt,
        candidates,
        method: 'vote',
        aggregatorModel: input.combo.aggregator_vote
      });

      const totalTime = Date.now() - startTime;
      const totalTokens = proposeResult.responses.reduce((sum, r) => sum + r.totalTokens, 0) + 
                         aggregateResult.result.totalTokens;

      return {
        condition: 'moa_1l_vote',
        promptId: input.promptId,
        comboName: input.comboName,
        success: true,
        totalTimeMs: totalTime,
        totalTokens,
        proposeResult,
        aggregateResult,
        finalResponse: aggregateResult.result.content,
        responseSource: `vote_selected_${aggregateResult.selectedCandidate !== undefined ? candidates[aggregateResult.selectedCandidate].model : 'unknown'}`
      };

    } catch (error) {
      const totalTime = Date.now() - startTime;
      console.error(`❌ moa_1l_vote failed:`, error instanceof Error ? error.message : 'Unknown error');
      
      return {
        condition: 'moa_1l_vote',
        promptId: input.promptId,
        comboName: input.comboName,
        success: false,
        totalTimeMs: totalTime,
        totalTokens: 0,
        finalResponse: '',
        responseSource: 'error',
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * 🔄 MOA_1L_SYNTH: Propose → Synthesis (1-layer synthesis)
   * 
   * 1. Run all proposer models in parallel
   * 2. Use synthesis aggregator to create new combined response
   */
  async moa1lSynth(input: ConditionInput): Promise<ConditionResult> {
    console.log(`🔄 Running moa_1l_synth for ${input.promptId}`);
    const startTime = Date.now();

    try {
      // Step 1: Generate proposals
      const proposeResult = await this.proposer.propose({
        promptId: input.promptId,
        prompt: input.prompt,
        systemPrompt: input.systemPrompt,
        models: input.combo.proposers
      });

      if (proposeResult.responses.length === 0) {
        throw new Error('No successful proposals generated');
      }

      // Step 2: Synthesize responses
      const candidates = proposeResult.responses.map(response => ({
        content: response.content,
        model: response.model,
        latencyMs: response.latencyMs,
        tokens: response.totalTokens
      }));

      const aggregateResult = await this.aggregator.synthesize({
        prompt: input.prompt,
        systemPrompt: input.systemPrompt,
        candidates,
        method: 'synthesis',
        aggregatorModel: input.combo.aggregator_synthesis
      });

      const totalTime = Date.now() - startTime;
      const totalTokens = proposeResult.responses.reduce((sum, r) => sum + r.totalTokens, 0) + 
                         aggregateResult.result.totalTokens;

      return {
        condition: 'moa_1l_synth',
        promptId: input.promptId,
        comboName: input.comboName,
        success: true,
        totalTimeMs: totalTime,
        totalTokens,
        proposeResult,
        aggregateResult,
        finalResponse: aggregateResult.result.content,
        responseSource: `synthesis_${aggregateResult.aggregatorModel}`
      };

    } catch (error) {
      const totalTime = Date.now() - startTime;
      console.error(`❌ moa_1l_synth failed:`, error instanceof Error ? error.message : 'Unknown error');
      
      return {
        condition: 'moa_1l_synth',
        promptId: input.promptId,
        comboName: input.comboName,
        success: false,
        totalTimeMs: totalTime,
        totalTokens: 0,
        finalResponse: '',
        responseSource: 'error',
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * 🏗️ MOA_2L_VOTE_SYNTH: Propose → Vote → Synthesis (2-layer)
   * 
   * 1. Run all proposer models in parallel
   * 2. Use voting to select best response
   * 3. Use synthesis to enhance the selected response
   */
  async moa2lVoteSynth(input: ConditionInput): Promise<ConditionResult> {
    console.log(`🏗️ Running moa_2l_vote_synth for ${input.promptId}`);
    const startTime = Date.now();

    try {
      // Step 1: Generate proposals
      const proposeResult = await this.proposer.propose({
        promptId: input.promptId,
        prompt: input.prompt,
        systemPrompt: input.systemPrompt,
        models: input.combo.proposers
      });

      if (proposeResult.responses.length === 0) {
        throw new Error('No successful proposals generated');
      }

      // Step 2 & 3: Two-layer aggregation (vote → synthesis)
      const candidates = proposeResult.responses.map(response => ({
        content: response.content,
        model: response.model,
        latencyMs: response.latencyMs,
        tokens: response.totalTokens
      }));

      const twoLayerResults = await this.aggregator.twoLayer(
        {
          prompt: input.prompt,
          systemPrompt: input.systemPrompt,
          candidates,
          method: 'vote',
          aggregatorModel: input.combo.aggregator_vote
        },
        'vote',
        input.combo.aggregator_vote,
        'synthesis',
        input.combo.aggregator_synthesis
      );

      const totalTime = Date.now() - startTime;
      const totalTokens = proposeResult.responses.reduce((sum, r) => sum + r.totalTokens, 0) + 
                         twoLayerResults.layer1Results[0].result.totalTokens +
                         twoLayerResults.layer2Result.result.totalTokens;

      return {
        condition: 'moa_2l_vote_synth',
        promptId: input.promptId,
        comboName: input.comboName,
        success: true,
        totalTimeMs: totalTime,
        totalTokens,
        proposeResult,
        twoLayerResults: {
          layer1: twoLayerResults.layer1Results[0],
          layer2: twoLayerResults.layer2Result
        },
        finalResponse: twoLayerResults.layer2Result.result.content,
        responseSource: `2layer_vote_synth_${twoLayerResults.layer2Result.aggregatorModel}`
      };

    } catch (error) {
      const totalTime = Date.now() - startTime;
      console.error(`❌ moa_2l_vote_synth failed:`, error instanceof Error ? error.message : 'Unknown error');
      
      return {
        condition: 'moa_2l_vote_synth',
        promptId: input.promptId,
        comboName: input.comboName,
        success: false,
        totalTimeMs: totalTime,
        totalTokens: 0,
        finalResponse: '',
        responseSource: 'error',
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * 🔄🔄 MOA_2L_SYNTH_SYNTH: Propose → Group Synthesis → Final Synthesis (2-layer)
   * 
   * 1. Run all proposer models in parallel
   * 2. Group synthesis: Split proposers into groups, synthesize each group
   * 3. Final synthesis: Synthesize the group results
   */
  async moa2lSynthSynth(input: ConditionInput): Promise<ConditionResult> {
    console.log(`🔄🔄 Running moa_2l_synth_synth for ${input.promptId}`);
    const startTime = Date.now();

    try {
      // Step 1: Generate proposals
      const proposeResult = await this.proposer.propose({
        promptId: input.promptId,
        prompt: input.prompt,
        systemPrompt: input.systemPrompt,
        models: input.combo.proposers
      });

      if (proposeResult.responses.length === 0) {
        throw new Error('No successful proposals generated');
      }

      // Step 2 & 3: Two-layer synthesis (group synthesis → final synthesis)
      const candidates = proposeResult.responses.map(response => ({
        content: response.content,
        model: response.model,
        latencyMs: response.latencyMs,
        tokens: response.totalTokens
      }));

      // Group size of 2 for synthesis→synthesis (split proposers into groups)
      const groupSize = Math.max(2, Math.floor(candidates.length / 2));
      
      const twoLayerResults = await this.aggregator.twoLayer(
        {
          prompt: input.prompt,
          systemPrompt: input.systemPrompt,
          candidates,
          method: 'synthesis',
          aggregatorModel: input.combo.aggregator_synthesis
        },
        'synthesis',
        input.combo.aggregator_synthesis,
        'synthesis',
        input.combo.aggregator_synthesis,
        groupSize
      );

      const totalTime = Date.now() - startTime;
      
      // Calculate total tokens from all layers
      let totalTokens = proposeResult.responses.reduce((sum, r) => sum + r.totalTokens, 0);
      twoLayerResults.layer1Results.forEach(result => {
        totalTokens += result.result.totalTokens;
      });
      totalTokens += twoLayerResults.layer2Result.result.totalTokens;

      return {
        condition: 'moa_2l_synth_synth',
        promptId: input.promptId,
        comboName: input.comboName,
        success: true,
        totalTimeMs: totalTime,
        totalTokens,
        proposeResult,
        twoLayerResults: {
          layer1: twoLayerResults.layer1Results[0], // First group result as representative
          layer2: twoLayerResults.layer2Result
        },
        finalResponse: twoLayerResults.layer2Result.result.content,
        responseSource: `2layer_synth_synth_${twoLayerResults.layer2Result.aggregatorModel}`
      };

    } catch (error) {
      const totalTime = Date.now() - startTime;
      console.error(`❌ moa_2l_synth_synth failed:`, error instanceof Error ? error.message : 'Unknown error');
      
      return {
        condition: 'moa_2l_synth_synth',
        promptId: input.promptId,
        comboName: input.comboName,
        success: false,
        totalTimeMs: totalTime,
        totalTokens: 0,
        finalResponse: '',
        responseSource: 'error',
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * 🎯 EXECUTE CONDITION: Main entry point for running any experimental condition
   */
  async executeCondition(condition: string, input: ConditionInput): Promise<ConditionResult> {
    switch (condition) {
      case 'baseline_single':
        return this.baselineSingle(input);
      case 'moa_1l_vote':
        return this.moa1lVote(input);
      case 'moa_1l_synth':
        return this.moa1lSynth(input);
      case 'moa_2l_vote_synth':
        return this.moa2lVoteSynth(input);
      case 'moa_2l_synth_synth':
        return this.moa2lSynthSynth(input);
      default:
        throw new Error(`Unknown condition: ${condition}`);
    }
  }
}
