import { OpenRouterClient, ModelCallResult } from './client.js';
import { z } from 'zod';

// Types for aggregation results
export interface CandidateResponse {
  content: string;
  model: string;
  latencyMs: number;
  tokens: number;
}

export interface AggregationInput {
  prompt: string;
  systemPrompt?: string;
  candidates: CandidateResponse[];
  method: 'vote' | 'synthesis';
  aggregatorModel: string;
}

export interface AggregationResult {
  method: 'vote' | 'synthesis';
  aggregatorModel: string;
  result: ModelCallResult;
  selectedCandidate?: number; // For voting: which candidate was selected (0-based index)
  reasoning?: string; // The model's explanation of its choice/synthesis
}

// Schema for parsing voting results
const VotingResultSchema = z.object({
  winner: z.number().min(0), // 0-based index of winning candidate
  reasoning: z.string()
});

export class Aggregator {
  private client: OpenRouterClient;

  constructor(client: OpenRouterClient) {
    this.client = client;
  }

  /**
   * 🗳️ VOTING AGGREGATION
   * 
   * The aggregator model reviews all candidate responses and selects the best one.
   * This is faster and cheaper since it only requires selection, not generation.
   * 
   * Process:
   * 1. Present all candidates to the voting model
   * 2. Ask it to pick the best one with reasoning
   * 3. Return the selected candidate's content
   */
  async vote(input: AggregationInput): Promise<AggregationResult> {
    console.log(`🗳️ Starting voting aggregation with ${input.aggregatorModel}`);
    console.log(`📊 Evaluating ${input.candidates.length} candidate responses`);

    // Build the voting prompt
    const candidatesText = input.candidates
      .map((candidate, index) => 
        `CANDIDATE ${index + 1} (from ${candidate.model}):\n${candidate.content}\n`
      )
      .join('\n');

    const votingPrompt = `You are an expert judge evaluating different AI responses to select the best one.

ORIGINAL PROMPT: ${input.prompt}

CANDIDATE RESPONSES:
${candidatesText}

Your task is to select the BEST response from the candidates above. Consider:
- Accuracy and correctness
- Clarity and completeness  
- Relevance to the prompt
- Overall quality

Respond in this EXACT format:
WINNER: [number from 1-${input.candidates.length}]
REASONING: [brief explanation of why this response is best]

Choose the winner:`;

    const systemPrompt = `You are an expert judge for AI response evaluation. You must select the single best response from multiple candidates and provide clear reasoning. Always follow the exact format requested.`;

    try {
      const result = await this.client.callModel(
        input.aggregatorModel,
        votingPrompt,
        systemPrompt,
        0.1 // Low temperature for consistent judging
      );

      // Parse the voting result
      const lines = result.content.trim().split('\n');
      const winnerLine = lines.find(line => line.startsWith('WINNER:'));
      const reasoningLine = lines.find(line => line.startsWith('REASONING:'));

      if (!winnerLine) {
        throw new Error('Voting model did not provide a winner in the expected format');
      }

      const winnerMatch = winnerLine.match(/WINNER:\s*(\d+)/);
      if (!winnerMatch) {
        throw new Error('Could not parse winner number from voting response');
      }

      const winnerIndex = parseInt(winnerMatch[1]) - 1; // Convert to 0-based index
      if (winnerIndex < 0 || winnerIndex >= input.candidates.length) {
        throw new Error(`Invalid winner index: ${winnerIndex + 1} (must be 1-${input.candidates.length})`);
      }

      const reasoning = reasoningLine?.replace('REASONING:', '').trim() || 'No reasoning provided';
      const selectedCandidate = input.candidates[winnerIndex];

      console.log(`✅ Voting complete: Selected candidate ${winnerIndex + 1} from ${selectedCandidate.model}`);
      console.log(`💭 Reasoning: ${reasoning}`);

      return {
        method: 'vote',
        aggregatorModel: input.aggregatorModel,
        result: {
          content: selectedCandidate.content,
          model: input.aggregatorModel,
          latencyMs: result.latencyMs,
          promptTokens: result.promptTokens,
          completionTokens: result.completionTokens,
          totalTokens: result.totalTokens,
          cost: result.cost
        },
        selectedCandidate: winnerIndex,
        reasoning
      };

    } catch (error) {
      console.error(`❌ Voting aggregation failed:`, error instanceof Error ? error.message : 'Unknown error');
      throw error;
    }
  }

  /**
   * 🔄 SYNTHESIS AGGREGATION
   * 
   * The aggregator model reads all candidate responses and creates a new, improved response
   * by combining the best elements from each. This can produce higher quality results
   * but is slower and more expensive.
   * 
   * Process:
   * 1. Present all candidates to the synthesis model
   * 2. Ask it to create an improved response using the best parts
   * 3. Return the synthesized response
   */
  async synthesize(input: AggregationInput): Promise<AggregationResult> {
    console.log(`🔄 Starting synthesis aggregation with ${input.aggregatorModel}`);
    console.log(`📊 Synthesizing from ${input.candidates.length} candidate responses`);

    // Build the synthesis prompt
    const candidatesText = input.candidates
      .map((candidate, index) => 
        `RESPONSE ${index + 1} (from ${candidate.model}):\n${candidate.content}\n`
      )
      .join('\n');

    const synthesisPrompt = `You are an expert AI tasked with creating the best possible response by synthesizing multiple candidate responses.

ORIGINAL PROMPT: ${input.prompt}

CANDIDATE RESPONSES TO SYNTHESIZE:
${candidatesText}

Your task is to create an improved response that:
- Combines the best elements from all candidates
- Fixes any errors or inaccuracies you find
- Provides the most complete and helpful answer
- Maintains clarity and coherence

Create your synthesized response below:`;

    const systemPrompt = input.systemPrompt || `You are an expert assistant skilled at synthesizing multiple responses into a single, superior answer. Focus on accuracy, completeness, and clarity.`;

    try {
      const result = await this.client.callModel(
        input.aggregatorModel,
        synthesisPrompt,
        systemPrompt,
        0.3 // Slightly higher temperature for creative synthesis
      );

      console.log(`✅ Synthesis complete: Generated ${result.completionTokens} new tokens`);

      return {
        method: 'synthesis',
        aggregatorModel: input.aggregatorModel,
        result,
        reasoning: 'Synthesized response combining best elements from all candidates'
      };

    } catch (error) {
      console.error(`❌ Synthesis aggregation failed:`, error instanceof Error ? error.message : 'Unknown error');
      throw error;
    }
  }

  /**
   * 🏗️ TWO-LAYER AGGREGATION
   * 
   * Advanced aggregation that applies two layers:
   * - Layer 1: Initial aggregation (vote or synthesis)
   * - Layer 2: Final aggregation (usually synthesis)
   * 
   * This can improve quality by first reducing/improving candidates, then doing final synthesis.
   */
  async twoLayer(
    input: AggregationInput,
    layer1Method: 'vote' | 'synthesis',
    layer1Model: string,
    layer2Method: 'vote' | 'synthesis',
    layer2Model: string,
    groupSize?: number // For grouping candidates in layer 1
  ): Promise<{
    layer1Results: AggregationResult[];
    layer2Result: AggregationResult;
  }> {
    console.log(`🏗️ Starting two-layer aggregation: ${layer1Method} → ${layer2Method}`);
    console.log(`📊 Input: ${input.candidates.length} candidates`);

    const layer1Results: AggregationResult[] = [];

    if (groupSize && groupSize > 1 && input.candidates.length > groupSize) {
      // Group candidates and aggregate each group
      console.log(`📦 Grouping candidates into groups of ${groupSize}`);
      
      for (let i = 0; i < input.candidates.length; i += groupSize) {
        const group = input.candidates.slice(i, i + groupSize);
        console.log(`🔄 Processing group ${Math.floor(i / groupSize) + 1}: ${group.length} candidates`);
        
        const groupInput: AggregationInput = {
          ...input,
          candidates: group,
          method: layer1Method,
          aggregatorModel: layer1Model
        };

        const groupResult = layer1Method === 'vote' 
          ? await this.vote(groupInput)
          : await this.synthesize(groupInput);
        
        layer1Results.push(groupResult);
      }
    } else {
      // Single layer 1 aggregation
      const layer1Input: AggregationInput = {
        ...input,
        method: layer1Method,
        aggregatorModel: layer1Model
      };

      const layer1Result = layer1Method === 'vote'
        ? await this.vote(layer1Input)
        : await this.synthesize(layer1Input);
      
      layer1Results.push(layer1Result);
    }

    console.log(`✅ Layer 1 complete: ${layer1Results.length} intermediate results`);

    // Prepare layer 2 candidates from layer 1 results
    const layer2Candidates: CandidateResponse[] = layer1Results.map((result, index) => ({
      content: result.result.content,
      model: `${result.aggregatorModel} (${result.method})`,
      latencyMs: result.result.latencyMs,
      tokens: result.result.totalTokens
    }));

    // Apply layer 2 aggregation
    const layer2Input: AggregationInput = {
      prompt: input.prompt,
      systemPrompt: input.systemPrompt,
      candidates: layer2Candidates,
      method: layer2Method,
      aggregatorModel: layer2Model
    };

    console.log(`🔄 Starting layer 2: ${layer2Method} aggregation`);
    const layer2Result = layer2Method === 'vote'
      ? await this.vote(layer2Input)
      : await this.synthesize(layer2Input);

    console.log(`✅ Two-layer aggregation complete!`);

    return {
      layer1Results,
      layer2Result
    };
  }

  /**
   * 🎯 MAIN AGGREGATION ENTRY POINT
   * 
   * Convenience method that routes to the appropriate aggregation strategy
   */
  async aggregate(input: AggregationInput): Promise<AggregationResult> {
    if (input.method === 'vote') {
      return this.vote(input);
    } else {
      return this.synthesize(input);
    }
  }
}
