## 🚀 Execution Plan – Mixture-of-Agents Harness

This plan defines the step-by-step process to **design, build, and run** the MoA experiment harness.

## ✅ COMPLETED - Production Results Available

**Status**: Core implementation complete with validated production results  
**Latest Experiment**: exp_1754892017159 (August 11, 2025)  
**Results**: 93.33% success rate across 150 prompts, 5 model combinations  

### 🏆 Key Findings
- **non_american models**: 100% success, fastest performance (3.8s)
- **Geographic diversity**: Significantly improves reliability vs closed/American models
- **Voting vulnerabilities**: closed_latest shows 70% failure rate in voting strategies
- **Production ready**: Framework validated for production model selection

---

### **Phase 0 – Project Setup**

1. **Repository Structure**
   - Create folders:
     ```
     configs/
     prompts/
     src/
     out/
     out/cache/
     ```
   - Ensure `out/` is gitignored except `.gitkeep` placeholders.

2. **Environment Variables**
   - Add `.env.example` with:
     ```env
     OPENROUTER_API_KEY=
     HTTP_REFERER=https://your-domain-or-project
     X_TITLE=MoA-Harness
     SPEND_CAP_USD=200
     ```
   - Document how to copy to `.env` and fill API key.

3. **Dependencies**
   - For **JavaScript/TypeScript**:
     - `dotenv`, `yaml`, `zod`, `p-limit`, `p-retry`, `commander`
     - Optional: `tsx` for running TS directly, `typescript` for types.
   - For **Python** (alternative):
     - `requests`, `pyyaml`, `typer`, `python-dotenv`

4. **Config Files**
   - `configs/models.yml` – Lists proposers & aggregators for each combo.
   - `configs/run-matrix.yml` – All combos × conditions to run.

---

### **Phase 1 – Prompt Dataset Preparation**

1. **Buckets**
   - `simple.jsonl` – factual or short-answer prompts.
   - `medium.jsonl` – multi-step writing or moderate coding tasks.
   - `hard.jsonl` – multi-hop reasoning, long-form synthesis.

2. **Format**
   - Each line in JSONL:
     ```json
     {
       "id": "M-01",
       "bucket": "medium",
       "task": "coding",
       "prompt": "Write a Python function that..."
     }
     ```

3. **Ground Truth**
   - Include ~10 prompts across all buckets with deterministic answers (for auto-scoring).

4. **Validation**
   - Script to ensure no duplicate `id`s, correct JSONL format, valid bucket labels.

---

### **Phase 2 – Core Modules Implementation**

1. **`src/client`**
   - Wrapper for OpenRouter API calls.
   - Features:
     - Retry with exponential backoff for 429/5xx errors.
     - Record latency, prompt/completion token counts.
     - Throw descriptive errors if API fails.

2. **`src/propose`**
   - Runs all proposer models in parallel for a given prompt.
   - Caching:
     - Save proposer output to `/out/cache/{prompt_id}-{model}.json`.
     - Skip API call if cached.

3. **`src/aggregate`**
   - **vote()** – Uses a cheap model to select the best candidate.
   - **synth()** – Uses a strong model to merge candidates into one answer.
   - Support **2-layer** mode:
     - `vote → synth`
     - `synth → synth` (split proposers into groups first).

4. **`src/judge`**
   - Pairwise comparison between two answers using a judge model.
   - Output:
     ```json
     {
       "winner": "A|B|tie",
       "scores": {"A": 85, "B": 92},
       "justification": "..."
     }
     ```

5. **`src/runner`**
   - Reads prompts, configs, and runs selected combo × condition.
   - Tracks spend in real-time; stops if `SPEND_CAP_USD` exceeded.
   - Logs per-prompt JSON:
     - Prompt metadata.
     - Model list & outputs.
     - Aggregation result.
     - Token usage & cost.
     - Latency.

6. **`src/eval`**
   - Processes logs to compute:
     - Win-rate vs baseline.
     - Latency p50/p95.
     - Cost per prompt/win.
   - Outputs `metrics.csv` and `summary.md`.

---

### **Phase 3 – Smoke Test**

1. Prepare **3 prompts** in each bucket (total 9).
2. Run:
   ```bash
   npm run dev -- --combo open_source --prompts ./prompts --out ./out