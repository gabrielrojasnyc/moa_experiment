# Mixture-of-Agents (MoA) Experiment Harness

This repository contains a modular experiment harness for running **Mixture-of-Agents** pipelines using models available via [OpenRouter](https://openrouter.ai).  
It evaluates the impact of **ensemble composition** and **aggregation strategy depth** on output quality, latency, and cost across tasks of varying difficulty.

---

## 📌 Purpose

The goal is to produce **reproducible, data-driven comparisons** of:

1. **Model ensembles**  
   - Latest open-source  
   - Newest closed  
   - All non-American  
   - All American

2. **Aggregation strategies**  
   - Depth: 1-layer vs 2-layer  
   - Type: vote vs synthesis

3. **Task difficulty**  
   - Simple, medium, hard prompt buckets

---

## 🎯 Key Features

- **Four curated model combos** (configurable proposers & aggregators).
- **Five experimental conditions**:  
  `baseline_single`, `moa_1l_vote`, `moa_1l_synth`, `moa_2l_vote_synth`, `moa_2l_synth_synth`.
- Prompt bucketing to control difficulty.
- **Spend cap** with real-time token usage tracking.
- **Caching** to avoid redundant proposer calls.
- Pairwise **LLM-as-Judge** evaluations for win-rate.
- Detailed JSONL logs for reproducible analysis.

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


