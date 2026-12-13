# Autonomous AI Engineering Harness
### Asymmetric Tandem Architecture: Spark Cluster (DRI) + NVIDIA RTX 5090 Blackwell (Fast Reflex & Triage)

[![Node Test Suite](https://img.shields.io/badge/Node_Test_Suite-9%2F9_PASSING_(npm_test)-00C853?style=for-the-badge&logo=node.js)](#30-second-reviewer-quick-verify-zero-gpu-required)
[![Orchestrated Workload](https://img.shields.io/badge/Orchestrated_Workload-90,600+_TASKS_%7C_148K_TURNS-00b4d8?style=for-the-badge)](#)
[![Verified Checkpoints](https://img.shields.io/badge/Verified_C++20_Checkpoints-656_PASSING-00C853?style=for-the-badge&logo=checkmarx)](#)
[![Spark Cluster](https://img.shields.io/badge/Spark_Cluster-16--LANE_DUAL_SPARK_+_2x5090_(520.7_tok%2Fs)-brightgreen?style=for-the-badge&logo=apachespark)](#1c-iterative-peak-tuning--60s-full-cluster-burn-adr-0004)
[![RTX 5090 Blackwell](https://img.shields.io/badge/RTX_5090_Blackwell-ONLINE_(:8080_400W_LOCKED)-76B900?style=for-the-badge&logo=nvidia)](#)
[![Studio Roster](https://img.shields.io/badge/Studio_Roster-34_AGENTS_/_5_DIVISIONS-8b5cf6?style=for-the-badge)](#)
[![Live Simulation Showcase](https://img.shields.io/badge/Live_Showcase-PLANETARY_SIMULATION-ff6b6b?style=for-the-badge&logo=googlechrome)](https://perry5216.github.io/autonomous-ai-engineering-harness/showcase/)
[![Dual Gate Policy](https://img.shields.io/badge/Gate_Policy-ZERO_MOCK_PASSES-blueviolet?style=for-the-badge)](#)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue?style=for-the-badge)](LICENSE)

> **Live Production Harness**: This repository documents and ships core verification modules from a bare-metal **18-Lane Dual DGX Spark (8+8 @ 262K) + RTX 5090 Blackwell (2 lanes)** autonomous software engineering & game development studio sustaining **`520.72 tok/s`** (`620.9 tok/s` peak 10s bucket, `181/181` OK) across C++20, Python/Blender, and Node.js systems without human intervention.

### 30-Second Reviewer Quick-Verify (Zero GPU Required)

```bash
git clone https://github.com/Perry5216/autonomous-ai-engineering-harness.git
cd autonomous-ai-engineering-harness
npm test   # Runs Gate 0 toolchain, ADR-0002, 18-lane affinity, hardware-watermark optimizer, benchmark & worktree tests (9/9)
```

- **Architecture Deep-Dives**: [v2 18-Lane Self-Optimizing Studio](docs/v2-10lane-self-optimizing-studio.md) · [ADR-0001: Asymmetric Routing](docs/adr/0001-asymmetric-10lane-dual-spark-5090-routing.md) · [ADR-0002: God-Class Ban](docs/adr/0002-subsystem-decoupling-and-god-class-ban.md) · [ADR-0003: Quality-Locked Optimizer & Gate 0](docs/adr/0003-quality-locked-self-optimization-and-gate0.md) · **[ADR-0004: 18-Lane Peak Tuning (`520.7 tok/s`)](docs/adr/0004-18lane-asymmetric-ram-pcache-and-520tps-peak-tuning.md)**
- **Live Interactive Surfaces**: [GitHub Pages Telemetry Board](https://perry5216.github.io/autonomous-ai-engineering-harness/) · [Interactive Planetary Simulation Showcase](https://perry5216.github.io/autonomous-ai-engineering-harness/showcase/)

---

## 1. Live Production Scale & Telemetry (Dec 2026)

| Metric | Live Verified State | Verification Source |
|---|---|---|
| **Orchestrated Agent & Tool Workload** | **90,600+ Tasks (838 Subagents)** | Orchestrator session telemetry + subagent ledger |
| **Logged Cluster Inference Turns** | **148,251 Spark Turns · 3,070 Web Recon Runs** | `spark-shim` & `web-shim` event streams (`5.16M` tokens / `1,925` calls in 24h gateway window) |
| **Active Cluster Topology** | **18 / 18 Lanes: 16 Dual DGX Spark (`262K` ctx) + 2 RTX 5090 (`400W`)** | Gateway `:8910` + `RTX 5070 Ti` LLM-isolated (`C=0`; dedicated on-demand GPU Voice STT/TTS) |
| **60s Sustained Cluster Burn** | **`520.72 tok/s` Sustained (`620.9 tok/s` Peak 10s Bucket)** | `181/181` OK (`0` failed), `356,246` tokens in `65.74s` ([benchmark receipt](telemetry/benchmarks/cluster-burn-60s-18lane-2026-12-13.json)) |
| **Quality-Locked Canary Throughput** | **158.5 tok/s (`quality_score = 1.0`, `Xover = 5200 tok`)** | Deterministic UE5 C++20 + JSON canary (`spark1-qwen4` `PCACHE=40G`) + Headless **Blender 5.2** Gate 0 |
| **Target C++20 Checkpoints (`ezEngine`)** | **656 / 656 Deterministic Checkpoints** | 5 Native Suites (`SubterraneanAndAI`: 241, `EndgameAndReadiness`: 159, `IndustryAndRooms`: 135, `CoreAndPawns`: 117, `PluginTest`: 4) |
| **Target Git HEAD & Audit State** | **`c44421983` (`dev`, 7,297 commits)** | Round 25 collision/raycast audit green (`Stage11 = 3,720 µs`, `0` leaks) |
| **Automated Harness & CI Tests** | **117 Verified Assertions (`108` Local + `9/9` CI `npm test`)** | `77` circuit, `27` web-recon, `4` cluster-monitor, `9` standalone CI (`npm test`), `0` failures |
| **Flight Recorder Incidents Triaged** | **16 Normalized Incident Dumps** | [telemetry/incidents/](telemetry/incidents/) & [`telemetry/live-telemetry.json`](telemetry/live-telemetry.json) |

- **Interactive Simulation Showcase**: Launch the [Live Subterranean Cartography & Colonist Simulation Showcase](https://perry5216.github.io/autonomous-ai-engineering-harness/showcase/) directly in your browser.
- **Interactive Visual Dashboard**: Open [docs/index.html](https://perry5216.github.io/autonomous-ai-engineering-harness/) for the dark-mode real-time terminal and telemetry board.  
- **Flight Recorder Incident Dump**: Inspect raw MSVC compiler error dumps, RTX 5090 Blackwell AST diagnoses, and surgical diffs in [telemetry/incidents/incident-2026-10-17-msvc-circular-include.json](telemetry/incidents/incident-2026-10-17-msvc-circular-include.json).

---

## 1B. v2.1 Evolution (Dec 2026): 18-Lane Dual-Spark Studio, Vetted Local Web Recon & Quality-Locked Self-Optimizer

Since the October single-endpoint harness, the system has been expanded into an **18-lane distributed dual-Spark + RTX 5090 Front-Door studio** with pure-RAM ChatML prefix caching, live multi-agent local web research, headless Blender/Node/Python/C++20 pre-gates, Postgres self-learning lesson memory, and a hardware-watermark quality-locked throughput optimizer (**deep-dive: [docs/v2-10lane-self-optimizing-studio.md](docs/v2-10lane-self-optimizing-studio.md) · [ADR-0004](docs/adr/0004-18lane-asymmetric-ram-pcache-and-520tps-peak-tuning.md)**):

```mermaid
flowchart TD
    Coord["Orchestrator + 34-Role / 5-Division Studio"] --> Front5090["RTX 5090 Blackwell (:8080, 2 Lanes)\nStrata qwen3.8-flash-next · 33.8G Arena · 400W"]
    Coord --> Router8910["Gateway Router (:8910) · 18 Total Lanes\nChatML Boundary Affinity + Fast Overflow"]
    Router8910 --> S1["DGX Spark 1 (8 Lanes @ 262K)\nQwen4-35B NVFP4 · PCACHE=40GiB RAM"]
    Router8910 --> S2["DGX Spark 2 (8 Lanes @ 262K)\nQwen4-35B NVFP4 · PCACHE=0 Turbo"]
    S1 --> Gate0["Gate 0 Real Toolchain\nBlender 5.2 / Node --check / AST / UE5 C++20"]
    S2 --> Gate0
    Gate0 -->|Pass| CrossVet["Alternate-Spark Vetter + Worktree Merge"]
    Gate0 -->|Fail -> Repair| Lessons["Postgres /lessons Memory + SSD Web Doctor"]
    Lessons -->|Inject Known Pitfalls| Router8910
    Voice5070["RTX 5070 Ti (LLM C=0)\nOn-Demand Whisper small.en + Piper TTS"] -.-> Coord
```

| Capability | Oct 2026 Baseline (v1) | Dec 2026 Peak (v2.1 Verified) | Reference Module |
|---|---|---|---|
| **Worker Parallelism** | Single Spark endpoint (`:8877`) | **18/18 Lanes (`8+8` Dual-Spark `262K` + `2` RTX 5090)** with pure-RAM `PCACHE=40G`, boundary affinity (`Xover=5200`) & fast overflow | [`lane-manager.mjs`](scripts/v2-10lane-harness/lane-manager.mjs) |
| **Front-Door + Web Recon** | RTX 5090 reflex + 2-hit snippet lookup | **RTX 5090 (`:8080`, `227.1 tok/s` native, `1.44G` PLE cache) + 3-Gear `Perry // Nexus` (`:3000`)** (`27/27` tests passing) | [`docs/v2-10lane-self-optimizing-studio.md`](docs/v2-10lane-self-optimizing-studio.md) |
| **Display / Voice GPU** | Shared desktop context | **RTX 5070 Ti LLM `C=0` isolated** + on-demand CUDA Voice (**Whisper `small.en` `186ms` + Piper TTS `235ms`**; `0` VRAM when OFF) | [ADR-0004](docs/adr/0004-18lane-asymmetric-ram-pcache-and-520tps-peak-tuning.md) |
| **Gate 0 Real Toolchain** | MSVC / ADR-0002 on C++ repo | **Multi-stack pre-vetting gate** (JSON, Node `--check`, Python AST + **headless Blender 5.2** `bpy` smoke, UE5 C++20 + ADR-0002, `77/77` circuit tests passing) | [`toolchain-gate.mjs`](scripts/v2-10lane-harness/toolchain-gate.mjs) |
| **Self-Learning Memory** | Per-run ephemeral retries | **Postgres `studio_lessons` distiller** injecting past failure pitfalls into future Draft 1 | [`lesson-memory.mjs`](scripts/v2-10lane-harness/lesson-memory.mjs) |
| **Worktree Sandboxing** | Single repo `dev` branch | **Multi-repo Worktree Wave** with isolated branch gates & zero-residue failure prune | [`worktree-wave.mjs`](scripts/v2-10lane-harness/worktree-wave.mjs) |
| **Self-Healing & TPS Opt** | Static manual config | **Hardware-Watermark Flight Recorder + Quality-Locked Canary (`quality_score = 1.0`, `158.5 tok/s` on `spark1-qwen4`)** | [`cluster-optimizer.mjs`](scripts/v2-10lane-harness/cluster-optimizer.mjs) |

---

## 1C. Iterative Peak Tuning & 60s Full-Cluster Burn ([ADR-0004](docs/adr/0004-18lane-asymmetric-ram-pcache-and-520tps-peak-tuning.md))

Systematic 60-second 18-lane stress burns isolated and eliminated disk-checkpoint CPU stalls on Spark 1 (`--prompt-cache-disk` -> pure-RAM `PCACHE=40GiB`), monolithic prompt cache misses (routing completed ChatML `system` prefixes via `_cacheable_prefix_tokens`), and redundant `253 MiB` conversation-cache snapshots + SSD PLE reads on RTX 5090 (`--conversation-cache-min-tokens 2048 --conversation-cache-park-gain 512 --ple-row-cache 16777216`):

| Burn Round | Sustained Cluster Out | Peak 10s Bucket | Requests OK | Spark 1 (`out / TTFT / cached`) | Spark 2 (`out / TTFT`) | RTX 5090 (`out / native / TTFT`) |
|---|---|---|---|---|---|---|
| **Round 0 Baseline** | `429.03 tok/s` | `508.2 tok/s` | `139 / 139` | `112.42 t/s` · `1,702 ms` · `n/a` | `180.01 t/s` · `357 ms` | `136.60 t/s` · `208.6 t/s` · `354 ms` |
| **Round 1 (HW + Strata + GW)** | `444.98 tok/s` | `515.2 tok/s` | `144 / 144` | `112.88 t/s` · `1,661 ms` · `525` | `179.01 t/s` · `423 ms` | **`153.09 t/s`** · `224.9 t/s` · `308 ms` |
| **Round 2 Peak (ChatML Cache)** | **`520.72 tok/s`** (**+21.4%**) | **`620.9 tok/s`** | **`181 / 181`** | **`178.84 t/s`** (**+59.1%**) · **`583 ms`** · **`197,760`** (`87.5%`) | **`190.36 t/s`** · `360 ms` | **`151.52 t/s`** · **`227.1 t/s`** · **`299 ms`** |

- **Benchmark Receipt**: [`telemetry/benchmarks/cluster-burn-60s-18lane-2026-12-13.json`](telemetry/benchmarks/cluster-burn-60s-18lane-2026-12-13.json)
- **Thermal & Memory Headroom Under Full 18-Lane Load**: RTX 5090 `67.73°C` peak (`400.00 W` cap, `1,269 MiB` free VRAM); Spark 1 `64°C` (`61.75 GiB` free RAM); Spark 2 `66°C` (`80.20 GiB` free RAM).

---

## 2. System Architecture: Asymmetric Tandem Loop

Most autonomous agent setups fail on large native codebases because they either:
1. **Hallucinate test passes** by mocking assertions or accepting non-zero exit codes.
2. **Produce architectural drift** by dumping hundreds of lines into god-classes.
3. **Get stuck in infinite loops** when compilers (MSVC, Clang) throw complex template or circular dependency errors.

This harness eliminates these failure modes using an **Asymmetric Tandem Architecture**:

```mermaid
flowchart TD
    subgraph Orchestration ["Autonomous Loop Controller"]
        Ticket[Dependency-Ordered Spec / Ticket DAG] --> Runner[Autonomous Overnight Runner]
    end

    subgraph Generation ["Primary DRI (Deep Reasoning Engine)"]
        Runner -->|Dispatch Spec & Context| Spark[Spark Cluster :8877\nqwen3.8-flash-next]
        Spark -->|Generates C++20 Subsystem & Tests| Diff[Workspace Modifications]
    end

    subgraph ArchitecturalGuard ["Gate 1: Architectural Linter (ADR 0002)"]
        Diff --> Linter{Decoupled Subsystem Linter}
        Linter -->|God-Class / Header Bloat| Reject1[Instant Reject & Reprompt]
        Reject1 --> Spark
        Linter -->|Clean Composition| Gate2[Gate 2: Native Compiler & Tests]
    end

    subgraph CompilerGate ["Gate 2: Deterministic Verification"]
        Gate2 --> MSVC[CMake / MSVC Build]
        MSVC -->|Compile Error| Triage
        MSVC -->|Build Ok| TestExe[Execute Native Test Binaries]
        TestExe -->|Failed Assert / Non-Zero Exit| Triage
        TestExe -->|Exit 0 + All Sentinels Present| Gate3[Gate 3: Standards Review]
    end

    subgraph ReflexEngine ["RTX 5090 Blackwell Reflex Triage (:8080 @ 198.8 tok/s)"]
        Triage[Fast Diagnostic Engine] -->|AST / Compiler Dump| Model5090[Qwen3.8-Flash-Next on 5090 Blackwell]
        Model5090 -->|Minimal Patch / Root Cause <2.5s| InjectFix[Inject High-Priority Repair Prompt]
        InjectFix --> Spark
    end

    subgraph StandardsReview ["Gate 3: Standards & Fowler Smell Gate"]
        Gate3 --> SmellCheck[RTX 5090 Fowler Reviewer\nDetects Duplication & Mysterious Names]
        SmellCheck --> Commit[Git Auto-Commit & Portfolio Telemetry Sync]
    end

    Commit --> Next[Advance to Next Ticket / Module]
```

### Two-Tier Token Budgeting: Latency Discipline vs. Whole-Module Headroom
A critical production insight discovered through live profiling:
- **Tier 1 (Reflex Triage - 2,048 tokens / 512 reasoning budget)**: Compiler triage must return in < 2,500 ms. Unconstrained generation causes models to write essays while the build pipeline is frozen. A strict 2,048-token limit with a 512-token reasoning budget guarantees rapid, sub-3-second AST error recovery.
- **Tier 2 (Whole Subsystem Synthesis - 32,768 tokens / 4,096 reasoning budget)**: For generating complete translation units (e.g. SIMD spatial partitioning, full KD-Trees), partial code causes incomplete types. The RTX 5090 maintains **32,768 tokens resident in INT8 KV VRAM** (within a 131,072-token window), sustaining **198.8 tokens/second** without spilling to host memory.
- **Preventing Chain-of-Thought Starvation**: Solved the frontier failure mode where models exhaust their output limit inside <think> tags (`[strata] the reply reached max tokens while still thinking`) by reserving explicit reasoning budgets before code emission begins.

---

## 3. Autonomous Playtesting, Living Simulation & AI Self-Building Loop

Beyond static code generation, this harness features a **closed-loop simulation playtester and self-building engine** that plays the game like a human player, audits the living simulation, and writes the next batch of C++20 code:

<p align="center">
  <img src="telemetry/playtest/heatmap_latest.svg" width="750" alt="Project Deep-Mantle Live Simulation Spatial Heatmap & HUD Telemetry">
</p>

<p align="center">
  <em>Live animated SVG generated autonomously by the overnight loop: pulsing archotech resonance, moving conveyor belts, and real-time colonist thought chronicles.</em>
</p>

- **Headless In-Engine Playtesting**: The AI executes intensive headless simulation runs (5,500 deterministic ticks @ 400 TPS) via `ColonyView.exe`.
- **Visual "Eyes" VLM Art Direction (Feature 1)**: RTX 5090 Blackwell audits the visual presentation, color theory (dark basalt vs neon conduits), HUD hierarchy, and dynamic lighting falloff.
- **Fitts's Law UI Ergonomics (Feature 2)**: Simulates human motor latency across 99 buttons with Fitts's Law Index of Difficulty, guaranteeing emergency responses take $< 1,000$ ms.
- **Automated Highlight Reel & Interactive Viewport (Feature 3)**: Dynamically generates animated SVGs and [interactive_cavern_viewer.html](telemetry/playtest/interactive_cavern_viewer.html) viewable in any browser.
- **Genetic Flow-State Balance Auto-Tuner (Feature 4)**: Evaluates multi-seed Monte Carlo survival curves and continuously tunes difficulty into Csikszentmihalyi's optimal Flow Channel.
- **Adversarial Red-Team Storyteller (Feature 5)**: DGX Spark acts as an adversarial dungeon master finding Single Points of Failure (SPOFs) and stress-testing cascading multi-hazard crises.
- **DGX Spark Work Batch Drafter**: Formulates structured C++20 backlogs (`BATCH-07` through `BATCH-50`) and auto-synthesizes zero-heap systems via `run_ai_batch.py`.

| Metric | Result | Evaluation |
|---|---|---|
| **Simulation Campaign Ticks** | **5,500 Ticks @ 400 TPS** | 100% Deterministic (Zero Desync) |
| **Reflex QA Review Streaming** | **200.5 tok/s** | RTX 5090 Blackwell (:8080) Live Stream |
| **Commercial QA Score** | **94 / 100** | **APPROVED FOR NEXT PHASE** |
| **Visual Art Polish Score** | **95 / 100** | RTX 5090 VLM Aesthetic Director |
| **Fitts's Law UI Ergonomics** | **92 / 100 (< 680ms MT)** | Zero Emergency Bottlenecks |
| **Flow-State Balance Channel** | **Optimal Flow ($\Phi = 0.98$)** | Genetic Biome Balance Auto-Tuning |
| **Adversarial Red-Team Audit** | **Resilient (18/100 Vulnerability)** | DGX Spark Structural Stress-Testing |
| **Interactive Buttons Audited** | **99 / 99 PASS** | 100% Hit-Test & Callback Pass Rate |
| **Spatial Pathing Heatmap** | **16,500 Steps / 0 Deadlocks** | Zero A-B-A-B Stuck Loops |
| **Monte-Carlo Balance Fuzzing** | **100% Survival (3 Biomes)** | Basalt, Hydrothermal, Cryogenic |
| **Ascension Victory Megastructure** | **12.5 Terawatts Locked** | Module 100 Monolith + Module 120 Dyson Beam |

```mermaid
flowchart LR
    Sim[5,500-Tick Simulation\nColonyView.exe] -->|Living Telemetry| QA[RTX 5090 Reflex QA\nScore: 94/100]
    Sim -->|Viewport Render| VLM[RTX 5090 VLM\nArt Direction: 95/100]
    Sim -->|HUD Layout| Fitts[Fitts's Law Ergonomics\nEmergency MT < 680ms]
    Sim -->|Monte Carlo Seeds| Flow[Genetic Balance Tuner\nFlow Channel Optimization]
    Sim -->|Topology SPOF| Red[DGX Spark Red Team\nCascading Crisis Fuzzing]
    QA --> Director[DGX Spark Lead Designer\nFormulates Next Batch]
    Director --> Builder[run_ai_batch.py\nSynthesizes C++20 & Tests]
    Builder --> MSVC[CMake / MSVC Build\nZero-Heap Invariants]
    MSVC -->|Exit Code 0| Sim
```

- **Dedicated Architecture Guide**: Read the full technical breakdown in [docs/autonomous-playtest-closed-loop.md](docs/autonomous-playtest-closed-loop.md).
- **Master Playtest Docket**: Inspect the 20-section QA report in [telemetry/playtest/ColonyPlaytest_Spark_5090_ClosedLoop.md](telemetry/playtest/ColonyPlaytest_Spark_5090_ClosedLoop.md).
- **Interactive Cavern Viewport**: Open [telemetry/playtest/interactive_cavern_viewer.html](telemetry/playtest/interactive_cavern_viewer.html) in your browser.
- **Balance Auto-Tuning Deltas**: Inspect the genetic balance configuration in [telemetry/playtest/ColonyBalanceTuning_Latest.json](telemetry/playtest/ColonyBalanceTuning_Latest.json).
- **Drafted Engineering Backlog**: Inspect the AI-formulated backlog in [telemetry/playtest/ColonyPlaytest_NextWorkBatch.md](telemetry/playtest/ColonyPlaytest_NextWorkBatch.md).

---

## 4. Deterministic Ticket DAG & Autonomous State Machine

Instead of executing unconstrained chat prompts or flat to-do lists, the harness enforces a **Git-native, dependency-ordered Directed Acyclic Graph (DAG)** of Markdown tickets:

- **Strict Topological Sorting**: Tasks declare explicit prerequisites (`**Blocked by:** 30, 31`). High-level systems cannot run until low-level dependencies are compiled and verified green.
- **Git-Native Versioning**: Tickets reside in `.scratch/<feature>/issues/<NN>-<slug>.md` alongside the code and test suites. No dependency on flaky external SaaS trackers.
- **Fail-Safe State Machine**:

```mermaid
stateDiagram-v2
    [*] --> Discovered: Scanner finds *.md tickets
    Discovered --> Blocked: Blockers != 'done'
    Discovered --> Ready: All Blockers == 'done'
    Blocked --> Ready: Upstream Tickets Reach 'done'
    Ready --> InProgress: Claimed by Overnight Runner

    state InProgress {
        [*] --> WorktreeSandbox: Provision Ephemeral Git Worktree
        WorktreeSandbox --> CodeGen: Dispatch to Spark Cluster (:8877)
        CodeGen --> Gate1_ADR: ADR 0002 Decoupling Linter
        Gate1_ADR --> Gate2_BuildTest: CMake / MSVC + Native Sentinels
        Gate2_BuildTest --> Gate3_Smell: RTX 5090 Blackwell Fowler Review
    }

    InProgress --> TriageRetry: Gate Fails & Retries < MaxAttempts
    state TriageRetry {
        [*] --> FastReflex: 5090 Diagnoses Root Cause (<2s)
        FastReflex --> InjectRepair: Formulate Minimal Surgical Patch
    }
    InjectRepair --> CodeGen

    InProgress --> TerminalFail: Retries >= MaxAttempts (Loop Halts)
    InProgress --> Done: All Gates Verified Green

    state Done {
        [*] --> CommitGit: Commit with Semantic Hash
        CommitGit --> FastForward: Atomic FF-Merge to dev
        FastForward --> UpdateMarkdown: Status = done
        UpdateMarkdown --> SyncPortfolio: Auto-Push Telemetry to GitHub
    }
    Done --> [*]
```

---

## 5. Controlling Agentic Chaos: Git Worktree Sandboxing & Atomic Promotion

Deploying autonomous coding agents directly onto an active working directory is a recipe for state pollution:
- **Index Lock Contention**: Concurrent file scanners, IDE linters, and build tools collide on `.git/index.lock`.
- **Dirty Workspace Poisoning**: An agent that fails midway through an edit leaves dirty uncompilable files that ruin subsequent agent runs.
- **Operator Lockout**: Developers cannot inspect or edit code while an overnight loop is modifying their working directory.

This harness eliminates entropy leakage via **Worktree-Per-Task Sandboxing**:

```mermaid
flowchart TD
    subgraph RepoHost ["Primary Git Repository (dev/main)"]
        MainBranch[Pristine Branch: dev\nALWAYS COMPILED & GREEN]
        GitStore[(Shared .git/objects Store)]
    end

    subgraph Spawn ["Ephemeral Provisioning"]
        MainBranch -->|git worktree add -b agent/task-NN| Sandbox[Isolated Worktree Sandbox\n.worktrees/agent-task-NN]
        GitStore -.->|Zero-Copy Disk Sharing| Sandbox
    end

    subgraph SandboxedExecution ["Sandboxed Agent Turn"]
        Sandbox --> Turn[Agent Modifications & MSVC Compile]
        Turn --> GateCheck{Dual-Gate Verification}
    end

    subgraph PromotionResolution ["Atomic Promotion vs Zero-Residue Rollback"]
        GateCheck -->|PASS: Exit 0 + Sentinels| Promote[Fast-Forward Merge to dev]
        Promote --> PrunePass[git worktree remove --force\nClean Prune]
        PrunePass --> MainBranch

        GateCheck -->|FAIL: Retries Exhausted| Rollback[git worktree remove --force\ngit branch -D agent/task-NN]
        Rollback --> Pristine[dev Remains 100% Pristine\nZero State Poisoning]
    end
```

### Key Worktree Invariants:
1. **Zero Blast Radius**: All agent file generation, CMake cache generation, and compilation take place inside ephemeral worktree paths.
2. **Atomic Promotion**: Changes only touch integration branches via fast-forward merges after binary compilation and test sentinels are 100% verified.
3. **Zero-Residue Teardown**: Failed attempts are forcefully pruned at the filesystem and Git ref level (`git worktree remove --force`), eliminating half-baked files.
4. **Zero Clone Overhead**: Worktrees share `.git/objects` directly, requiring 0 bytes of network transit and near-instant provisioning.

---

## 6. Autonomous Flight Recorder: Live Self-Healing Incidents

Whenever a native compiler failure, architectural rejection, or runtime error occurs, the harness automatically routes the raw diagnostics to the **RTX 5090 Blackwell Reflex Engine (< 3,000ms latency)** to diagnose the root cause, synthesize a minimal patch, and record an immutable incident flight record:

| Incident ID | Target Subsystem | Failure Trigger | Triage / Latency | Post-Repair Status |
|---|---|---|---|---|
| [INC-20261213-184318](telemetry/incidents/incident-2026-12-13-v2-spark-lane-lease-recovery.json) | Dual DGX Spark 10-Lane Pool (`spark2-qwen4` `:8910` /lanes) | Transient Upstream Exception Spike & Lane Lease Recovery Check | 5090 / Watchdog (0.1s) | **RESOLVED_AUTONOMOUSLY** |
| [INC-20261213-184317](telemetry/incidents/incident-2026-12-13-v2-multimodal-corrupt-png-guard.json) | DSH Cluster Front-Door (`pc5090-strata` `:8080` & `:8910` `/v1/chat/completions`) | Cluster Watchdog Error Spike: 1x HTTP 400 broken PNG chunk + 10x HTTP 502 `structured_output_failed` (`duplicate JSON key`) | 5090 / Watchdog (0.7s) | **RESOLVED_AUTONOMOUSLY** |
| [INC-20261017-194436](telemetry/incidents/incident-2026-10-17-xenomorph-pupation-overflow.json) | ezEngine ColonyPlugin - Module 78 (Alien Xenobiology & Pheromonal Swarm Broods) | Deterministic Checkpoint 242 Failure (Exit Code 1) | 5090 / Watchdog (1.8s) | **RESOLVED_AUTONOMOUSLY** |
| [INC-2026-10-17-009](telemetry/incidents/incident-2026-10-17-transport-pod-reentry-ablation.json) | `ezColonyTransportPodSystem` | State Transition Tick Latency | 5090 Reflex Triage | **Resolved (Checkpoints 254-259 Green)** |
| [INC-20261017-180931](telemetry/incidents/incident-2026-10-17-static-container-bounds.json) | ezEngine ColonyPlugin - Module 55 (Hospitality & Guest Quarters) | Gate 3 / 5090 Blackwell Code Review Failure (STATUS: REJECT) | 5090 / Watchdog (2s) | **RESOLVED_AUTONOMOUSLY** |
| [INC-20261017-191807](telemetry/incidents/incident-2026-10-17-pharmacology-staging-order.json) | ezEngine ColonyPlugin - Module 69 (Advanced Pharmacology) | Deterministic Checkpoint 215 Failure (Exit Code 1) | 5090 / Watchdog (2.2s) | **RESOLVED_AUTONOMOUSLY** |
| [INC-20261017-183001](telemetry/incidents/incident-2026-10-17-msvc-ezfloat32-primitive.json) | ezEngine ColonyPlugin - Module 57 (Combat Extended Ballistics) | CMake / MSVC C++20 Native Compilation Failure | 5090 / Watchdog (2s) | **RESOLVED_AUTONOMOUSLY** |
| [INC-2026-10-17-012](telemetry/incidents/incident-2026-10-17-msvc-dll-macro-naming.json) | `ColonyFungalSporeSystem` / `ColonyOrbitalLaserShieldSystem` | MSVC C2447 / C2825 syntax error caused by misspelled export macro `EZ_COLONY_PLUGIN_DLL` | 5090 / Spark (CP 290) | **RESOLVED** |
| [INC-20261017-030015](telemetry/incidents/incident-2026-10-17-msvc-circular-include.json) | ezEngine ColonyPlugin - Module 31 | CMake / MSVC C++20 Native Compilation Failure | 5090 / Watchdog (2.8s) | **RESOLVED_AUTONOMOUSLY** |
| [INC-20261017-175247](telemetry/incidents/incident-2026-10-17-msvc-c2601-local-function.json) | ezEngine ColonyPlugin - Module 53 (Deep Anomaly & Void Containment) | CMake / MSVC C++20 Native Compilation Failure | 5090 / Watchdog (1.8s) | **RESOLVED_AUTONOMOUSLY** |
| [INC-20261017-192900](telemetry/incidents/incident-2026-10-17-geothermal-eruption-transition.json) | ezEngine ColonyPlugin - Module 74 (Geothermal Steam Well Venting & Seismology) | Deterministic Checkpoint 230 Failure (Exit Code 1) | 5090 / Watchdog (1.8s) | **RESOLVED_AUTONOMOUSLY** |
| [INC-20261017-204735](telemetry/incidents/incident-2026-10-17-geothermal-casing-collapse.json) | ezEngine ColonyPlugin - Module 113 (Deep Crust Geothermal Fracturing & Superheated Brine Desalination) | Deterministic Checkpoint 349 Failure (Exit Code 1) | 5090 / Watchdog (1.4s) | **TRIAGED_AND_RESOLVED** |
| [INC-2026-10-17-013](telemetry/incidents/incident-2026-10-17-fusion-power-initialization.json) | `ColonyFusionTorusSystem` | Fusion reactor net power output lagged one tick behind burning plasma ignition transition | 5090 / Spark (CP 303) | **RESOLVED** |
| [INC-20261017-183045](telemetry/incidents/incident-2026-10-17-cmake-buildtype-mismatch.json) | ezEngine BuildSystem (CMake / MSVC) | CMake Build Re-generation Failure | 5090 / Watchdog (1.7s) | **RESOLVED_AUTONOMOUSLY** |
| [INC-2026-10-17-010](telemetry/incidents/incident-2026-10-17-cloning-nutrient-starvation.json) | `ezColonyCloningSystem` | Fluid Depletion Edge Evaluation | 5090 Reflex Triage | **Resolved (Checkpoints 278-283 Green)** |
| [INC-2026-10-17-011](telemetry/incidents/incident-2026-10-17-acid-rain-corrosion-rate.json) | `ColonyAcidRainSystem` | Acid precipitation chemical burn blight threshold unsatisfied due to sluggish corrosion multiplier | 5090 / Spark (CP 289) | **RESOLVED** |


### Deep Case Study: Autonomous Circular Dependency & Buffer Triage

During tonight's overnight run, the engine autonomously triaged and resolved a complex circular dependency and buffer state bug across three C++ subsystems without human intervention:

```
[2026-10-17 03:00:15] FATAL: MSVC C2061: syntax error: identifier 'ezColonyWorldModule'
[2026-10-17 03:00:15] Engaged RTX 5090 Blackwell Reflex Engine (< 3,000ms latency)
```

#### The Root Cause (Diagnosed in 2,766ms by RTX 5090 Blackwell)
1. **Header Inclusion Cycle**: `ColonyRoomComponent.h` included `ColonyWorldModule.h`, while `ColonyWorldModule.h` included `ColonyRoomComponent.h`.
2. **Buffer Invalidation**: `ezDynamicArray` in `RegenerateAllRooms` called `SetCount(uiTotalCells, -1)` without a prior `Clear()`, causing stale room IDs to persist across simulation ticks.

#### The Autonomous Fix
- Injected forward declarations: `class ezColonyWorldModule;` and `struct ezColonyCell;` in `ColonyRoomComponent.h`.
- Aligned `struct ezColonyRoomMap;` forward declaration in `ColonyWeatherSystem.h`.
- Added explicit buffer reset `ref_map.m_RoomIndexPerCell.Clear()` before reallocation.
- Result: **Compilation succeeded in 1.4s, and all test checkpoints passed cleanly.**

---

## 7. Core Invariants: Zero "Green When Untrue"

1. **Dual Verification Mandatory**:
   A test is only considered passing if **both** conditions hold:
   - Binary return code is strictly zero: `$LASTEXITCODE -eq 0`.
   - Every required stdout checkpoint sentinel is emitted in order (e.g. `checkpoint: room 5-factor impressiveness calculation ok`).
2. **ADR 0002 Architectural Decoupling**:
   The automated harness linter rejects any patch that dumps subsystem logic directly into core engine God-classes. Every domain (Electricity, Fluid Dynamics, Room Impressiveness, Pathfinding) must have dedicated subsystem headers and compose cleanly via accessors.
3. **Hardware Isolation**:
   The RTX 5090 Blackwell is dedicated exclusively to ultra-low-latency reflex inference and compiler triage, while the multi-node Spark cluster handles deep multi-file implementation.

---

## 8. Active Feature Modules Verified

| Module | Feature Name | Verification Gate | Status |
|---|---|---|---|
| M30 | Logic Circuit Automation and Fortress Lockdown | Dual Exit Code 0 + Sentinel | Verified Green |
| M31 | room impressiveness and automatic role classification | Dual Exit Code 0 + Sentinel | Verified Green |
| M32 | colonist comfort need, dining etiquette, and ate without table | Dual Exit Code 0 + Sentinel | Verified Green |
| M33 | joy and recreation systems | Dual Exit Code 0 + Sentinel | Verified Green |
| M34 | walk-in sub-zero food freezers and rot prevention | Dual Exit Code 0 + Sentinel | Verified Green |
| M35 | pawn psychology traits, mental breaks and social dynamics | Dual Exit Code 0 + Sentinel | Verified Green |
| M36 | advanced medical, organ anatomy, surgery and infection race | Dual Exit Code 0 + Sentinel | Verified Green |
| M37 | 24-hour timetables, work priorities and inventory policies | Dual Exit Code 0 + Sentinel | Verified Green |
| M38 | multi-octave coherent worldgen, clustered ore veins and river floodplains | Dual Exit Code 0 + Sentinel | Verified Green |
| M39 | storyteller incident symphony and multi-personality directors | Dual Exit Code 0 + Sentinel | Verified Green |
| M43 | plumbing, water aquifer extraction, sanitation fixtures and waterborne disease | Dual Exit Code 0 + Sentinel | Verified Green |
| M44 | cellular atmospheric gas dynamics, fire smoke conflagration, asphyxiation and air scrubbers | Dual Exit Code 0 + Sentinel | Verified Green |
| M45 | genetic splicing, metabolic budget balancing, xenogerms and xenotype implantation | Dual Exit Code 0 + Sentinel | Verified Green |
| M46 | deep bionics, surgical theater sterility, and immunosuppressive maintenance | Dual Exit Code 0 + Sentinel | Verified Green |
| M47 | mental ideology, memes and ritual assemblies | Dual Exit Code 0 + Sentinel | Verified Green |
| M48 | ballistic siege artillery and destructible cover | Dual Exit Code 0 + Sentinel | Verified Green |
| M49 | agronomy chemistry, soil nitrogen and crop succession | Dual Exit Code 0 + Sentinel | Verified Green |
| M50 | Planetary Overworld Hex Map, Caravans and Geopolitics | Dual Exit Code 0 + Sentinel | Verified Green |
| M51 | mechanoid hive warfare and autonomous defense clusters | Dual Exit Code 0 + Sentinel | Verified Green |
| M52 | faction tactical raids and caravan outpost battles | Dual Exit Code 0 + Sentinel | Verified Green |
| M53 | deep anomaly and void entity containment | Dual Exit Code 0 + Sentinel | Verified Green |
| M54 | high-density prison labor and colonist recruitment | Dual Exit Code 0 + Sentinel | Verified Green |
| M55 | Hospitality, Guest Quarters and Faction Tourism Economy | Dual Exit Code 0 + Sentinel | Verified Green |
| M56 | Advanced Spatial Architecture, Structural Load Bearing and Placement Depth | Dual Exit Code 0 + Sentinel | Verified Green |
| M57 | Combat Extended Ballistics, Cover Deflection and Armor Penetration | Dual Exit Code 0 + Sentinel | Verified Green |
| M58 | Unified Action Engine & Decoupled Manager Orchestration | Dual Exit Code 0 + Sentinel | Verified Green |
| M59 | Cross-Cutting Simulation Bridges & RmlUi Context Menu | Dual Exit Code 0 + Sentinel | Verified Green |
| M65 | Hydraulic Phase Dynamics, Ice Bridges & Aquaculture | Dual Exit Code 0 + Sentinel | Verified Green |
| M66 | Dynamic Geopolitical World Warfare & Outpost Frontlines | Dual Exit Code 0 + Sentinel | Verified Green |
| M67 | Pneumatic Tube Logistics & High-Throughput Delivery | Dual Exit Code 0 + Sentinel | Verified Green |
| M68 | Historical Engraving & Colony Legends Social Memory | Dual Exit Code 0 + Sentinel | Verified Green |
| M69 | Advanced Pharmacology, Anesthesia & Organ Preservation | Dual Exit Code 0 + Sentinel | Verified Green |
| M70 | Micro-Climate Thermodynamics, Greenhouses & Crop Blights | Dual Exit Code 0 + Sentinel | Verified Green |
| M71 | Psychic Drone Phenomena, Emanators & Neural Suppression | Dual Exit Code 0 + Sentinel | Verified Green |
| M72 | Tailoring, Textile Blends & Armor Durability Degradation | Dual Exit Code 0 + Sentinel | Verified Green |
| M73 | Subterranean Cavern Ecosystems & Bioluminescent Flora | Dual Exit Code 0 + Sentinel | Verified Green |
| M500 | 5090 Synthesized: aquifer blowout and bulkhead blast door system | Dual Exit Code 0 + Sentinel | Verified Green |
| M501 | 5090 Synthesized: mining elevator shaft system and pass 536 checkpoints | Dual Exit Code 0 + Sentinel | Verified Green |
| M502 | 5090 Synthesized: piston air displacement shockwaves and pass 534 checkpoints | Dual Exit Code 0 + Sentinel | Verified Green |
| M503 | Month 3: 5-Era Research Tree, Bill Queue, Module Gating & Material Substitution System | Dual Exit Code 0 + Sentinel | Verified Green |
| M504 | Month 4: 2D Vector Sprite Atlas, Layered Pawn Equipment Rendering & Animated Workstations | Dual Exit Code 0 + Sentinel | Verified Green |
| M505 | Month 5: Tectonic Conductor AI Storyteller, Telemetry Vulnerability Profiler & Brutalist Codex History | Dual Exit Code 0 + Sentinel | Verified Green |
| M506 | Month 6: Commercial Sound Synthesis, Steamworks Achievement/Mod Hooks & 1000-Pawn Benchmark | Dual Exit Code 0 + Sentinel | Verified Green |


---

## 9. Running & Verifying the Harness, Playtester & Sandboxes

```bash
# Run standalone zero-GPU v2 unit, Gate 0, ADR-0002, affinity, & real git worktree suite
npm test
```

```powershell
# Run full harness integrity, ADR, incident schema & v2 test verification
powershell -ExecutionPolicy Bypass -File ./scripts/verify-harness.ps1

# Run the autonomous closed-loop playtester and next engineering batch synthesizer
powershell -ExecutionPolicy Bypass -File ./scripts/autonomous-playtest-loop.ps1

# Run the autonomous overnight ticket runner on any repo
powershell -ExecutionPolicy Bypass -File ./scripts/run-tickets.ps1 -RepoPath "C:/path/to/project"

# Run the ADR 0002 architectural decoupling linter
powershell -ExecutionPolicy Bypass -File ./scripts/Test-ArchitecturalDecoupling.ps1

# Spawn an isolated worktree sandbox for an agent task
powershell -ExecutionPolicy Bypass -File ./scripts/Invoke-AgentWorktree.ps1 -RepoPath "C:/path/to/project" -TaskId "32"

# Synchronize portfolio telemetry and push live stats to GitHub
powershell -ExecutionPolicy Bypass -File ./scripts/sync-portfolio.ps1
```

---

### Author
**Anthony Perry**  
Autonomous AI Systems & Applied AI Engineering  
GitHub: [@Perry5216](https://github.com/Perry5216) | [LinkedIn](https://www.linkedin.com/in/anthony-perry-33b7a01a0/)