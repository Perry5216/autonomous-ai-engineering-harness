# v2.1 Architecture: 18-Lane Dual-Spark Studio, Vetted Local Web Recon & Quality-Locked Self-Optimizer

This document details the **v2 / v2.1 evolution** of the Autonomous AI Engineering Harness, expanding the original October single-endpoint tandem loop (`:8877` + RTX 5090 triage) into an **18-lane distributed engineering studio** (`8+8` Dual DGX Spark @ `262K` + `2` RTX 5090 lanes, **`520.72 tok/s` sustained**), **multi-agent local answer & verification engine**, **headless toolchain Gate 0**, and **hardware-watermark quality-locked cluster optimizer** ([ADR-0004](adr/0004-18lane-asymmetric-ram-pcache-and-520tps-peak-tuning.md)).

---

## 1. Hardware Topology & GPU Isolation

```mermaid
flowchart TD
    Operator["Operator / Orchestrator (Antigravity + DSH NEXT)"] --> FrontDoor["RTX 5090 Blackwell Front-Door (:8080, 2 Lanes)\nqwen3.8-flash-next-iq2_xs (33.8G Arena · 1.44G PLE · 400W)"]
    Operator --> Gateway["Gateway Router & Lease Pool (:8910)\nChatML Boundary Affinity + Fast Overflow"]

    Gateway --> Spark1["DGX Spark 1 (:8910 pool, 8 Lanes @ 262K)\nQwen4-35B NVFP4 · PCACHE=40GiB Pure RAM"]
    Gateway --> Spark2["DGX Spark 2 (:8910 pool, 8 Lanes @ 262K)\nQwen4-35B NVFP4 · PCACHE=0 Turbo"]

    Spark1 --> Gate0["Gate 0 Real Toolchain & ADR-0002\ntoolchain-gate.mjs"]
    Spark2 --> Gate0
    Gate0 -->|Fail + Error| LessonLoop["Repair -> Postgres Lesson Memory\nlesson-memory.mjs"]
    LessonLoop -->|Inject Past Pitfalls| Gateway
    Gate0 -->|Pass| CrossVet["Cross-Spark Vetter & Worktree Merge\nworktree-wave.mjs"]

    Watchdog["Health Watchdog & Hardware-Watermark TPS Optimizer\ncluster-optimizer.mjs"] -.->|7-Day SSD Error Cache| FrontDoor
    Watchdog -.->|Canary quality_score == 1.0| Gateway

    GPU5070["RTX 5070 Ti Display GPU (LLM ISOLATED: C=0 · Dedicated On-Demand Voice STT/TTS)"]:::isolated

    classDef isolated fill:#222,stroke:#ff5252,color:#ff8a80,stroke-dasharray: 5 5
```

| Layer | v1 Baseline (Oct 2026) | v2.1 Peak Architecture (Dec 2026) |
|---|---|---|
| **Worker Compute** | Single Spark endpoint (`:8877`) | **Dual DGX Spark 16-Lane Pool (`:8910`, `8` lanes × `2` nodes @ `262K` ctx)** running `Qwen4-35B NVFP4` (`520.72 tok/s` sustained cluster burn) |
| **Front-Door Reflex GPU** | RTX 5090 Blackwell (reflex triage only) | **RTX 5090 Blackwell (`:8080`, Strata `qwen3.8-flash-next-iq2_xs`, 2 pipelined lanes)** with `33.8 GiB` DDR5 arena + `1.44 GiB` PLE cache + `min_tokens=2048` (`227.1 tok/s` native) |
| **Display / Voice GPU** | Shared desktop context | **RTX 5070 Ti isolated (`C=0` for LLM)** with dedicated on-demand **Whisper `small.en` FP16 + Piper Neural TTS** (unloads to `0` VRAM when OFF) |
| **Web Research** | 2-hit `ddgs` search snippet lookup | **3-Gear Multi-Agent Engine (`Perry // Nexus`, `:3000`)**: Hop-1/Hop-2 gap-closer + up to `12–14` idle Spark vetters + 3-wave Deep Research + SearXNG + Playwright SPA fallback |
| **Agent Roster** | Generic coding + reviewer loop | **34-Role / 5-Division Studio** (Executive, Software Engineering, 2D/3D Game Dev incl. UE5 & Blender/Cascadeur, Creative Production, Quality/Security/Release) sharing unified `.md` contracts |
| **Routing & Caching** | Round-robin stateless queue | **ChatML Boundary Affinity (`_cacheable_prefix_tokens`, `Xover=5200`)**: Spark 1 (`PCACHE=40GiB` RAM) achieves `87.5%` cached prompt hits (`-66%` TTFT); Spark 2 runs bare-metal `PCACHE=0` turbo |

---

## 2. Multi-Agent Local Web Research (`Perry // Nexus`, `:3000`)

Instead of relying on thin single-query snippets:
1. **Gear 0 (Turbo Quick)**: `compactKeywordQuery` → local **SearXNG** → RTX 5090 synthesis with 7-day shared Postgres query cache (`fresh=true` bypasses cache).
2. **Gear 1 / Gear 2 (Balanced & Pro Army)**: Executes Hop-1 gap detection, spawns **parallel DGX Spark source vetters** ONLY when `:8910` lanes are idle (yielding cleanly to active studio build agents), crawls JS-gated docs selectively via `/render-spa` Playwright fallback, and blends high-scoring local `dsh-core` RAG memories.
3. **Deep Research Mode**: 3-wave iterative gap-closer emitting live SSE progress (`deep_step`), inline image/video/site references, and structured JSON receipts for autonomous tools.
4. **Prompt-Injection Defense**: Every fetched page passes through `sanitizeWebText` + `wrapUntrustedEvidence` before reaching reasoning context.

---

## 3. Six Core Autonomous Reliability & Self-Optimization Upgrades

Reference modules live under [`scripts/v2-10lane-harness/`](../scripts/v2-10lane-harness/):

### 3.1 Gate 0 Real Toolchain Execution & ADR-0002 Decoupling Linter ([`toolchain-gate.mjs`](../scripts/v2-10lane-harness/toolchain-gate.mjs))
Before an external vetter burns compute reviewing code, Gate 0 extracts fenced code blocks and enforces real deterministic checks:
- **JSON**: strict `JSON.parse` validation.
- **JavaScript / ESM / MJS**: real `node --check` syntax validation.
- **Python & Blender `bpy`**: Python AST syntax check + static safety rules (catching `edit_bones` mutations outside `mode_set(mode='EDIT')` / `enter_editmode=True`) + optional headless **Blender 5.2** execution (`--background --python`).
- **UE5 / C++20**: delimiter balance, hollow-stub/TODO rejection, banned-pattern guards (`AddDynamic` in non-UObject notify helpers, legacy `TryLoad` asset loads, 2-arg `Notify` overrides missing `FAnimNotifyEventReference`).
- **ADR-0002 Architectural Decoupling**: blocks monolithic god-class dumps or header bloat.

### 3.2 Self-Improving Repair Lesson Memory ([`lesson-memory.mjs`](../scripts/v2-10lane-harness/lesson-memory.mjs))
Whenever a ticket fails Gate 0 / vetter verification and succeeds on repair (`repaired && finalPass`), `distillRepairLesson` extracts the stack tag (`ue5-cpp`, `blender-py`, `node-esm`, etc.) and root cause, persists it to Postgres (`GET/POST /lessons` on `:8910` with local JSONL fallback under `~/.dsh/studio/lessons/`), and injects **`KNOWN PAST PITFALLS`** into future Draft 1 prompts.

### 3.3 Sticky KV Affinity & Dynamic Slow-Node Penalty ([`lane-manager.mjs`](../scripts/v2-10lane-harness/lane-manager.mjs))
Consistent FNV-1a hashing (`computeAffinityEndpoint`) routes related file/subsystem waves onto the same Spark node when lanes are free so vLLM/TensorFold KV prefix caches stay warm, spilling cleanly to the sibling Spark only when lanes saturate—while reserving `vetter` traffic for the alternate Spark to preserve independent cross-checking.

### 3.4 Multi-Workspace Zero-Residue Worktree Wave ([`worktree-wave.mjs`](../scripts/v2-10lane-harness/worktree-wave.mjs))
Extends worktree sandboxing across multiple registered repositories (`~/.dsh/stack/workspaces.json`), inspecting ready unblocked tickets, dispatching parallel isolated branches (`dsh/<repo>/ticket-<id>`), enforcing Gate 0 in-worktree, queuing green branches for fast-forward merge, and tearing down failed sandboxes with zero workspace residue.

### 3.5 Active Cluster Monitor Cockpit (`dsh-cluster-monitor`)
Upgrades passive telemetry into an interactive control cockpit showing combined **`Σ t/s`**, **`↑ in` / `↓ out`** token accounting, hard **`RTX 5070Ti off (C=0)`** status verification, stale-lease clearing, error alert acknowledgments, 3-node quick latency/throughput benches, Flight Recorder incidents, and pending worktree merge counts.

### 3.6 Health Watchdog, Cached Web-Researched Diagnosis & Quality-Guarded TPS Optimizer ([`cluster-optimizer.mjs`](../scripts/v2-10lane-harness/cluster-optimizer.mjs))
- **Symptom Watchdog**: Monitors `:8910/metrics` (`node_perf_1h`, `recent_errors`) and `:8080`, automatically clearing stale lane leases, applying a temporary routing penalty (`factor = 0.45`, 10m TTL) to slowed Spark nodes, and diagnosing chronic symptoms via a **7-day SSD-cached web search** (`~/.dsh/cache/web-error-cache.json`) into immutable **Flight Recorder** JSON reports (`~/.dsh/studio/incidents/`).
- **Strict Quality Lock**: Historical `tok/s` tuning (`role_max_tokens`, `optimal_burst_per_spark`, `fastest_spark`) runs a deterministic **UE5 C++20 (`FAnimNotifyEventReference` + `BindUObject` + `Montage_SetEndDelegate`) + JSON canary**. `~/.dsh/studio/tps-profiles.json` is written **only** if `quality_score === 1.0`.
