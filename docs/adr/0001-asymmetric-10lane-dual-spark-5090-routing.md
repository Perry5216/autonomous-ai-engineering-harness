# ADR-0001: Asymmetric Routing Across RTX 5090 Front-Door, 10-Lane Dual DGX Spark, and Hard RTX 5070 Ti Isolation

- **Status**: Superseded in part by [ADR-0004](0004-18lane-asymmetric-ram-pcache-and-520tps-peak-tuning.md) (18-Lane Pool `8+8+2`, `PCACHE=40G`, `520.7 tok/s` Peak)
- **Date**: 2026-12-13

## Context
Running single-endpoint synchronous LLM loops creates three bottlenecks on bare-metal workstations:
1. Heavy coding synthesis queues behind slow web lookups or compiler triage, starving fast interactive turns.
2. Round-robin stateless dispatch thrashes KV prefix caches between nodes when editing multi-file C++ or Python modules.
3. Allowing background AI jobs onto the primary display GPU degrades viewport rendering and frame pacing during active debugging.

## Decision
Partition the cluster cleanly into three strictly typed hardware tiers coordinated by an atomic gateway router (`:8910`):
1. **RTX 5090 Blackwell (`:8080`, Strata `qwen3.8-flash-next-iq2_xs`)**: Dedicated exclusively to ultra-low-latency Front-Door routing, compiler triage, lesson distillation, VLM inspection, and Hop-1/Hop-2 web research synthesis (`Perry // Nexus :3000`).
2. **Dual DGX Spark 10-Lane Pool (`:8910`, `5 lanes × 2 nodes`, `Qwen4-35B NVFP4`)**: Handles deep implementation, multi-axis code reviews, and idle-capacity web source vetting.
   - Requests include `x-dsh-affinity-key` (FNV-1a hashed via `computeAffinityEndpoint`) so consecutive edits in the same subsystem reuse warm KV prefix caches, spilling to the sibling Spark only when lanes saturate.
   - Cross-Spark vetters are isolated onto `alternateEndpoint(primary)` so a model node never grades its own generation.
3. **RTX 5070 Ti Hard Isolation (`C=0`)**: Excluded from all gateway pools, bench probes, and compute workloads at runtime (`rtx_5070ti: "OFF (C=0)"`).

## Trade-offs & Alternatives Rejected
- **Rejected**: Uniform round-robin pooling across all three local GPUs (destroys display latency and drops KV hit rates).
- **Accepted complexity**: Explicit `/lanes/acquire`, `/lanes/release`, and `/lanes/penalty` lease bookkeeping in the gateway so web search yields immediately when studio build agents claim all 10 Spark lanes.

## Measured Production Impact
- Sustains `10 / 10` Spark compute lanes alongside sub-2-second RTX 5090 Front-Door triage (`5.16M` tokens routed over a recent 24h gateway window; `148,251` logged Spark turns).
- Zero compute allocations verified on the RTX 5070 Ti via live `nvidia-smi` audits.
