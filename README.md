# Mixture-of-Agents (MoA) Experiment Harness

This repository contains a modular experiment harness for running **Mixture-of-Agents** pipelines using models available via [OpenRouter](https://openrouter.ai).  
It evaluates the impact of **ensemble composition** and **aggregation strategy depth** on output quality, latency, and cost across tasks of varying difficulty.

## 🚀 Latest Results

**Experiment exp_1754892017159** (August 11, 2025) tested 150 prompts across 5 model combinations:

| Model Combination | Success Rate | Avg Duration | Performance |
|------------------|-------------|--------------|-------------|
| **non_american** | 100% | 3.8s | ⭐⭐⭐⭐⭐ Outstanding |
| **gabe_combination** | 100% | 9.9s | ⭐⭐⭐⭐⭐ Excellent |
| **open_source** | 100% | 23.0s | ⭐⭐⭐⭐⭐ Excellent |
| **american** | 96.7% | 30.0s | ⭐⭐⭐⭐ Very Good |
| **closed_latest** | 70% | 16.1s | ⭐⭐ Poor |

**Key Finding**: Geographic/organizational diversity in model selection significantly improves performance and reliability.

---

## 📌 Purpose

The goal is to produce **reproducible, data-driven comparisons** of:

1. **Model ensembles**  
   - Latest open-source  
   - Newest closed  
   - All non-American  
   - All American

2. **Model combinations**  
   - **non_american**: Top performer (100% success, 3.8s avg)
   - **gabe_combination**: Balanced excellence (100% success, 9.9s avg)  
   - **open_source**: Comprehensive analysis (100% success, 23s avg)
   - **american**: High quality (96.7% success, 30s avg)
   - **closed_latest**: Reliability issues (70% success, voting failures)

3. **Task difficulty**  
   - Simple, medium, hard prompt buckets

---

## 🎯 Key Features

- **Five curated model combinations** with proven performance differentials
- **Five experimental conditions**:  
  `baseline_single`, `voting_layer1`, `synthesis_layer1`, `voting_synthesis_layer2`, `synthesis_synthesis_layer2`
- **Validated performance**: 93.33% overall success rate across 150 prompts
- **Prompt bucketing** to control difficulty (simple, medium, hard)
- **Spend cap** with real-time token usage tracking
- **Intelligent caching** to avoid redundant proposer calls
- **Comprehensive logging** with detailed performance metrics
- **Production insights** for model combination selection

---

## 🏗 Architecture Overview

### Flow Diagram

┌─────────────────┐
│ prompts/*.jsonl │
└───────┬─────────┘
▼
┌─────────┐
│ runner │ Loads configs, selects combo + condition
└────┬────┘
▼
┌───────────────┐
│ propose() │ Parallel proposer calls → candidates
└───────┬───────┘
▼
┌───────────────┐
│ aggregate() │ vote() or synth() (1L or 2L)
└───────┬───────┘
▼
[ Final Answer ]
│
├──► Log JSONL (per-prompt data)
└──► judge() → Win-rate vs baseline



### Module Responsibilities
- **`client`** – OpenRouter API wrapper with retries, latency, usage, and cost.
- **`propose`** – Runs proposers with a fixed system prompt and user task.
- **`aggregate`** – Vote and synthesis aggregators (supports multi-layer).
- **`judge`** – Pairwise LLM-as-judge evaluation module.
- **`runner`** – Orchestrates execution, logging, spend caps.
- **`eval`** – Post-processing for metrics and charts.
- **`util`** – Helpers for config parsing, JSONL, and cost math.

---

## 📂 Prompt Structure

Prompts are stored as `.jsonl`:

```json
{"id":"H-07","bucket":"hard","task":"reasoning","prompt":"You are given 3 constraints ... Produce FINAL: ..."}


