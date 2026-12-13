# ADR-0002: Subsystem Decoupling and Composition-Root God-Class Ban

- **Status**: Accepted & Enforced at Gate 0
- **Date**: 2026-10-16 (Extended to v2 Multi-Language Linter 2026-12-13)

## Context
Unconstrained autonomous coding agents repeatedly take the shortest path to passing an immediate test: dumping new state arrays, simulation ticks, and helper logic directly into central composition roots (`ColonyWorldModule`, `ColonyGrid`, `app.py`, or monolithic entrypoints). Over multiple overnight batches, this produces circular header includes (`MSVC C2061`), header bloat, and fragile God-classes.

## Decision
Enforce **ADR-0002 Decoupling** programmatically before any LLM reviewer runs (`checkAdr0002Decoupling` in [`toolchain-gate.mjs`](../../scripts/v2-10lane-harness/toolchain-gate.mjs)):
1. Every new domain capability must encapsulate its state and update loop in a dedicated subsystem module/header (`ezColony*System`, `Colony*Component`, or modular `.mjs`/`.py` unit).
2. Central composition files (`*WorldModule*`, `*Grid*`, `app.py`, etc.) may expose thin accessors or registration wiring only; diffs adding excessive net lines (`> 90` lines to a protected hub or oversized single-block dumps) are automatically rejected and queued for modular split.
3. Prefer static fixed-capacity containers (`ezStaticArray`) and explicit state cleanup over ad-hoc dynamic heap allocations inside tick loops.

## Trade-offs & Alternatives Rejected
- **Rejected**: Relying solely on system-prompt reminders ("keep code clean") — agents ignore soft instructions under retry pressure.
- **Accepted trade-off**: Occasional false-positive rejections on legitimate bulk wiring are explicitly resolved via focused refactor repairs that leave cleaner boundaries.

## Measured Production Impact
- Scaled the `ezEngine` Colony Simulation target cleanly across `43+` subsystem modules and `656 / 656` deterministic checkpoints (`Stage11` benchmark `3,720 µs`, `0` leaks) without architectural collapse.
