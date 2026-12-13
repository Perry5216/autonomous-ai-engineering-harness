# ADR-0004: 18-Lane Cluster Unlock, Pure-RAM Prefix Caching, Strata Snapshot/PLE Tuning & 520.7 tok/s Peak Stabilization

- **Status**: Accepted (Production v2.1 Peak)
- **Date**: 2026-12-13

## Context
After deploying the initial 10-lane Dual DGX Spark + RTX 5090 topology (ADR-0001), telemetry audits and 60-second sustained 18-lane burns (`16` Spark NVFP4 lanes @ `262K` context + `2` RTX 5090 Front-Door lanes) revealed four concrete software/configuration bottlenecks leaving ~91 tok/s of sustained throughput and massive RAM headroom unused:

1. **Asymmetric Spark 1 Slowdown (`-37.5%` vs Spark 2)**:
   - Round 0 60s burn showed Spark 1 sustaining `112.42 tok/s` (`1,702 ms` avg TTFT, **`100%` peak CPU**) while hardware-identical Spark 2 sustained `180.01 tok/s` (`356.7 ms` avg TTFT, `5.6%` peak CPU).
   - **Root causes**: (a) `--prompt-cache-disk` serialized prefix checkpoints to NVMe even though `73.5 GiB` unified RAM remained free, and (b) empirical prefix probes proved TensorFold only caches prefixes ending at completed ChatML message boundaries (`<|im_end|>\n`, e.g., `system` + `user` or multi-turn history = `99.3%` cached), whereas monolithic single-turn `user` prompts re-prefilled every iteration (`15` cached tokens).
2. **RTX 5090 Snapshot Eviction Thrash & Micro-SSD PLE Reads**:
   - `daytime-5090.engine.log` showed `57` per-minute `253 MiB` RAM conversation-cache snapshots with `reused_kv_bytes=0` because `--conversation-cache-min-tokens 256` parked short (~800–1,000 token) one-shot triage/search requests only to immediately evict them.
   - Meanwhile, the default `90 MiB` `--ple-row-cache` left hot PLE n-gram rows hitting the SSD while `26.3 GiB` of host DDR5 sat unused.
3. **Gateway Affinity & Fast Overflow**:
   - Gateway routing originally estimated total tokens (`>= 3000`) rather than **cacheable prior-message boundary tokens** (`messages[:-1]`), sending non-reusable single-turn prompts onto cached Spark 1 (paying DFlash2's post-hit overhead without cache savings) and stalling 3rd+ burst `fast` calls behind 5090 semaphores instead of spilling to idle Spark lanes.
4. **Idle Model Cleanliness & RTX 5070 Ti Dedicated Voice Engine**:
   - Retiring ~271 GB of unused Ollama/quant models eliminated accidental model swaps on the 5090, while decoupling the RTX 5070 Ti toggle from legacy `:11435` Ollama onto an on-demand GPU **Whisper (`small.en`) + Piper Neural TTS** microservice (`C=0` when toggled OFF) kept LLM compute strictly isolated.

## Decisions & Changes Applied
1. **Single-Model Hardware Exclusivity & 18-Lane Pool (`8 + 8 + 2`)**:
   - Locked Spark 1 & Spark 2 (`TensorFold 1.3.8 + DFlash2 fast-plus`, `qwen4-35b-a3b-uncensored-nvfp4`, `8` lanes each @ `262,144` context) and RTX 5090 (`Strata 0.1.73`, `qwen3.8-flash-next-iq2_xs`, `400.00 W` cap untouched, `0` Ollama processes).
   - Empirical 15-second 5090 concurrency A/B (`conc=1` vs `conc=2`) proved pipelining **`max_concurrent: 2`** yields **`+6.9%`** higher sustained wall output (`173.5` vs `162.3 tok/s`, `280.7` vs `270.2 tok/s` native) by overlapping gateway/HTTP serialization.
2. **Keep Control/Search Docker Stack on Spark 1**:
   - `docker stats` + `ip -br addr` confirmed all 10 Spark 1 containers consume **`1.12 GiB` / `121.6 GiB` RAM (`0.92%`)**, `3.62%` CPU, and **`0%` GPU**, while Spark 1 holds the active LAN uplink (`enP7s7`) for SearXNG/Nexus web egress and Spark 2 stays 100% bare-metal over the **200GbE ConnectX-7** wire (`enP7s7 DOWN`). Moving containers to Spark 2 would degrade network routing for zero tok/s gain.
3. **Spark 1 Pure-RAM `PCACHE=40 GiB` (Drop `--prompt-cache-disk`)**:
   - Increased `--prompt-cache-gib` from `32` -> **`40`** in pure unified RAM and removed `--prompt-cache-disk`, leaving **`61.75 GiB`** RAM still free under full 18-lane load while holding Spark 1 peak temps cooler (`64 C` vs `68 C`).
4. **Strata `user_args` Tuning (`400.00 W` Locked)**:
   - Set `--conversation-cache-min-tokens 2048 --conversation-cache-park-gain 512` (eliminating `57/min` one-shot evictions -> `parked=0` on short triage requests) and bumped `--ple-row-cache 16777216` (`~1.44 GiB` in idle host DDR5) alongside the `33,812 MiB` pinned DDR5 expert arena (`0` SSD expert reads).
5. **Gateway Boundary-Aware Routing (`_cacheable_prefix_tokens`) & Self-Optimizer `v2`**:
   - Gateway now routes to `spark1-qwen4` (`PCACHE=40G`) only when `cacheable_prefix_tokens >= 1024` (completed ChatML prior messages) or `est_tokens >= 5200..6000` or `user_turns >= 3`, keeping single-turn requests on bare-metal turbo `spark2-qwen4` (`PCACHE=0`) and spilling saturated `fast` bursts to idle Sparks.
   - `cluster-optimizer.mjs` reads 7-day `/hardware-watermarks`, scales `optimal_burst_per_spark` up to `5`, ratchets `role_max_tokens` up to `6144` for near-cap roles, and locks optimization behind the `Quality=1.0` UE5 C++20 + JSON canary.

## Measured Impact (3-Round 60s Burn Progression, `0` Errors)
Receipt: [`telemetry/benchmarks/cluster-burn-60s-18lane-2026-12-13.json`](../../telemetry/benchmarks/cluster-burn-60s-18lane-2026-12-13.json)

| Round | Sustained Out | Peak 10s Bucket | Requests OK | Spark 1 (`out / TTFT / cached`) | Spark 2 (`out / TTFT`) | RTX 5090 (`out / native / TTFT`) |
|---|---|---|---|---|---|---|
| **Round 0 Baseline** | `429.03 tok/s` | `508.2 tok/s` | `139 / 139` | `112.42 t/s` · `1,702 ms` · `n/a` | `180.01 t/s` · `357 ms` | `136.60 t/s` · `208.6 t/s` · `354 ms` |
| **Round 1 (HW + Strata + GW)** | `444.98 tok/s` | `515.2 tok/s` | `144 / 144` | `112.88 t/s` · `1,661 ms` · `525` | `179.01 t/s` · `423 ms` | **`153.09 t/s`** · `224.9 t/s` · `308 ms` |
| **Round 2 (Peak w/ ChatML Cache)** | **`520.72 tok/s`** | **`620.9 tok/s`** | **`181 / 181`** | **`178.84 t/s`** · **`583 ms`** · **`197,760` (`87.5%`)** | **`190.36 t/s`** · `360 ms` | **`151.52 t/s`** · **`227.1 t/s`** · **`299 ms`** |

- **Sustained cluster throughput**: **+21.4%** (`429.03 -> 520.72 tok/s`, **`356,246` tokens** in `65.74s` with **`0` failed requests**).
- **Post-burn Quality Canary**: **`quality_score = 1.0`** at **`158.5 tok/s`**, `Xover = 5200 tok`, `S1 PCACHE = 40G`.
- **Thermals & Safety Envelope**: RTX 5090 peaked at `67.73 C` under its `400.00 W` cap (`1,269 MiB` free VRAM); Spark 1 peaked at `64 C` (`61.75 GiB` free RAM); Spark 2 peaked at `66 C` (`80.20 GiB` free RAM).
