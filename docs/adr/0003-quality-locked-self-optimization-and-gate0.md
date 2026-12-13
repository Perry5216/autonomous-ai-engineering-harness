# ADR-0003: Quality-Locked Self-Optimization, Gate 0 Toolchain Execution, and Postgres Lesson Memory

- **Status**: Accepted (Production v2)
- **Date**: 2026-12-13

## Context
Two failure modes plague self-improving agent harnesses:
1. **"Green When Untrue"**: Pure LLM-as-judge loops occasionally approve syntactically broken code, empty stub braces (`TODO` / `NotImplemented`), deprecated API traps (`AddDynamic` in notify handlers, Blender `edit_bones` mutation outside Edit Mode), or tests that pass trivially.
2. **Goodhart's Law on Speed**: Auto-tuners that optimize purely for `tok/s` and throughput can silently select quantized parameters, truncated context caps, or high concurrency settings that degrade complex C++20/JSON structural correctness.

## Decision
Require three coupled invariants across every autonomous repair and tuning loop:
1. **Deterministic Gate 0 First (`runToolchainGate`)**: All fenced JSON, ESM/JS (`node --check`), Python AST / `bpy` / optional headless **Blender 5.2**, UE5 C++20 API traps, and ADR-0002 checks run *before* alternate-Spark LLM review.
2. **Postgres Self-Learning Lesson Loop (`lesson-memory.mjs`)**: When a task fails Gate 0 or vetting and subsequently repairs cleanly (`repaired && finalPass`), the RTX 5090 distills a single imperative rule saved to PostgreSQL (`/lessons`) + local JSONL (`lessons.jsonl`) and injected as `KNOWN PAST PITFALLS` into future Draft 1 prompts.
3. **Quality-Locked TPS Optimizer (`cluster-optimizer.mjs`)**: Concurrency, node selection, and per-role token ceilings are only persisted to `tps-profiles.json` when a deterministic UE5 C++20 (`FAnimNotifyEventReference` + `BindUObject` + `Montage_SetEndDelegate`) + JSON canary passes Gate 0 with **`quality_score === 1.0`**. Chronic slowdowns trigger a 7-day SSD-cached web lookup and write immutable Flight Recorder incident dumps.

## Trade-offs & Alternatives Rejected
- **Rejected**: Running headless MSVC/Blender binaries only at the end of multi-ticket batches (wastes Spark tokens fixing broken intermediates late).
- **Accepted overhead**: Running the deterministic canary once per optimization pass adds ~1–2s, in exchange for an absolute guardrail against speed-induced regressions.

## Measured Production Impact
- Live hardware verification rejected a `quality_score = 0.75` candidate profile automatically and locked only the verified **`quality_score = 1.0` @ `153.9 tok/s`** profile on `spark1-qwen4` alongside headless **Blender 5.2** Gate 0 validation.
