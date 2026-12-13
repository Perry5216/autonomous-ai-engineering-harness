import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { runToolchainGate, checkAdr0002Decoupling } from './toolchain-gate.mjs'
import {
  inferStackTag,
  distillRepairLesson,
  recordLesson,
  loadRelevantLessons,
  formatLessonsPromptBlock,
} from './lesson-memory.mjs'
import { computeAffinityEndpoint, createLaneManager } from './lane-manager.mjs'
import {
  analyzeNodeHealth,
  researchSymptomWithCache,
  optimizeTpsFromHistory,
  tpsProfilePath,
} from './cluster-optimizer.mjs'
import { runWorktreeTicket, readMergeQueue } from './worktree-wave.mjs'

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(THIS_DIR, '..', '..')

test('Gate 0 runToolchainGate & ADR-0002 catch real syntax/API/bloat traps and pass clean code', () => {
  const badJs = '```js\nexport function broken( { return 1 }\n```'
  const rBadJs = runToolchainGate(badJs, { checkAdr0002: false })
  assert.equal(rBadJs.ok, false)
  assert.match(rBadJs.errors.join('\n'), /JS syntax error/i)

  const badBpy = [
    '```python',
    'import bpy',
    'arm = bpy.data.objects["Rig"].data',
    'b = arm.edit_bones.new("Spine")',
    '```',
  ].join('\n')
  const rBadBpy = runToolchainGate(badBpy, { role: 'blender_3d', checkAdr0002: false })
  assert.equal(rBadBpy.ok, false)
  assert.match(rBadBpy.errors.join('\n'), /edit_bones/i)

  const badUe5 = [
    '```cpp',
    'void UAnimNotify_Slam::Notify(USkeletalMeshComponent* MeshComp, UAnimSequenceBase* Animation) {',
    '  FOnMontageEnded EndDel;',
    '  EndDel.BindDynamic(this, &UAnimNotify_Slam::OnEnd);',
    '}',
    '```',
  ].join('\n')
  const rBadUe5 = runToolchainGate(badUe5, { role: 'programmer', checkAdr0002: false })
  assert.equal(rBadUe5.ok, false)
  assert.match(rBadUe5.errors.join('\n'), /AddDynamic|FAnimNotifyEventReference/i)

  const bloatDiff = Array.from({ length: 45 }, (_, i) => `+  float m_fBloatField${i} = 0.0f;`).join('\n')
  const rBloat = checkAdr0002Decoupling(`diff --git a/ColonyWorldModule.h b/ColonyWorldModule.h\n--- a/ColonyWorldModule.h\n+++ b/ColonyWorldModule.h\n${bloatDiff}`)
  assert.equal(rBloat.ok, false)
  assert.match(rBloat.errors.join('\n'), /ADR-0002/i)

  const cleanPayload = [
    '```cpp',
    'void UAnimNotify_HeavySlam::OnSlamMontageEnded(UAnimMontage* Montage, bool bInterrupted) {',
    '  if (!Montage) return;',
    '}',
    'void UAnimNotify_HeavySlam::Notify(USkeletalMeshComponent* MeshComp, UAnimSequenceBase* Animation, const FAnimNotifyEventReference& EventReference) {',
    '  if (!MeshComp) return;',
    '  UAnimInstance* AnimInst = MeshComp->GetAnimInstance();',
    '  UAnimMontage* Montage = Cast<UAnimMontage>(Animation);',
    '  if (!AnimInst || !Montage) return;',
    '  FOnMontageEnded EndDelegate;',
    '  EndDelegate.BindUObject(this, &UAnimNotify_HeavySlam::OnSlamMontageEnded);',
    '  AnimInst->Montage_SetEndDelegate(EndDelegate, Montage);',
    '}',
    '```',
    '',
    '```json',
    '{"hit_window_s": 0.1, "verified": true}',
    '```',
  ].join('\n')
  const rClean = runToolchainGate(cleanPayload, { role: 'programmer', checkAdr0002: false })
  assert.equal(rClean.ok, true, `Expected clean payload to pass, got: ${rClean.errors.join('; ')}`)
})

test('Self-learning lesson loop distills fixes, persists locally, and formats KNOWN PAST PITFALLS', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-lessons-'))
  try {
    assert.equal(inferStackTag('Implement UAnimNotify class using BindUObject and Montage_SetEndDelegate', ''), 'ue5')
    const rule = await distillRepairLesson({
      role: 'programmer',
      stackTag: 'ue5',
      task: 'Notify slam end delegate',
      critique: 'Always use BindUObject + Montage_SetEndDelegate instead of AddDynamic on FOnMontageEnded.',
    })
    assert.match(rule, /BindUObject/i)

    const saved = await recordLesson(
      {
        role: 'programmer',
        stackTag: 'ue5',
        ruleText: rule,
        triggerSummary: 'Gate 0 caught AddDynamic on non-UObject notify',
      },
      {
        studioDir: tmpDir,
        gatewayBase: 'http://127.0.0.1:1', // exercise deterministic offline fallback cleanly
      },
    )
    assert.equal(saved.ok, true)

    const loaded = await loadRelevantLessons({
      role: 'programmer',
      stackTag: 'ue5',
      studioDir: tmpDir,
      gatewayBase: 'http://127.0.0.1:1',
    })
    assert.equal(loaded.length >= 1, true)
    const block = formatLessonsPromptBlock(loaded)
    assert.match(block, /KNOWN PAST PITFALLS/)
    assert.match(block, /BindUObject/)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test('Sticky KV Affinity sticks to hashed Spark when free, spills when saturated, and fences RTX 5070 Ti', async () => {
  const affinityKey = 'ColonyPhysicsSystem.cpp'
  const expectedPrimary = computeAffinityEndpoint(affinityKey)
  assert.ok(expectedPrimary === 'spark1-qwen4' || expectedPrimary === 'spark2-qwen4')

  let s1Busy = 0
  let s2Busy = 0
  const mgr = createLaneManager({
    gatewayUrl: 'http://127.0.0.1:8910',
    fetchJsonFn: async (url, init) => {
      const u = String(url)
      if (u.endsWith('/lanes')) {
        return {
          ok: true,
          status: 200,
          json: {
            lane_pool: {
              total_spark_lanes: 10,
              busy_spark_lanes: s1Busy + s2Busy,
              free_spark_lanes: 10 - (s1Busy + s2Busy),
              spark1_free: Math.max(0, 5 - s1Busy),
              spark2_free: Math.max(0, 5 - s2Busy),
              rtx_5070ti: 'OFF (C=0)',
            },
          },
        }
      }
      if (u.endsWith('/lanes/acquire')) {
        const body = JSON.parse(init.body)
        let chosen = body.preferred_endpoint || expectedPrimary
        if (chosen === 'spark1-qwen4' && s1Busy >= 5) chosen = 'spark2-qwen4'
        if (chosen === 'spark2-qwen4' && s2Busy >= 5) chosen = 'spark1-qwen4'
        if (chosen === 'spark1-qwen4') s1Busy += 1
        else s2Busy += 1
        return { ok: true, status: 200, json: { slot_assignments: [{ lease_id: `l-${chosen}`, endpoint_id: chosen }] } }
      }
      if (u.endsWith('/lanes/release')) return { ok: true, status: 200, json: { released: true } }
      return { ok: false, status: 404, json: null }
    },
  })

  const lease1 = await mgr.acquirePrimaryLease({ role: 'studio-programmer', affinityKey, preferredEndpoint: expectedPrimary })
  assert.equal(lease1.endpoint_id, expectedPrimary)
  await mgr.releaseLeases([lease1.lease_id])

  // Saturate primary and confirm clean spill to sibling Spark
  if (expectedPrimary === 'spark1-qwen4') s1Busy = 5
  else s2Busy = 5
  const expectedSpill = expectedPrimary === 'spark1-qwen4' ? 'spark2-qwen4' : 'spark1-qwen4'
  const spill = await mgr.acquirePrimaryLease({ role: 'studio-programmer', affinityKey, preferredEndpoint: expectedPrimary })
  assert.equal(spill.endpoint_id, expectedSpill)
  await mgr.releaseLeases([spill.lease_id])

  // Hard GPU fence check: RTX 5070 Ti cannot be targeted
  await assert.rejects(
    () => mgr.acquirePrimaryLease({ role: 'studio-programmer', preferredEndpoint: '5070ti' }),
    /5070 Ti/i,
  )
})

test('Cluster health watchdog caches web diagnosis and TPS optimizer enforces quality_score === 1 lock', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-opt-'))
  try {
    const cacheFile = path.join(tmpDir, 'web-cache.json')
    let searchCount = 0
    const mockSearch = async (query) => {
      searchCount += 1
      return `Receipt for ${query}: verify KV prefix reuse and PCIe link state.`
    }
    const r1 = await researchSymptomWithCache('spark2 HTTP 500 timeout burst=4', { cachePath: cacheFile, searchFn: mockSearch })
    const r2 = await researchSymptomWithCache('spark2 HTTP 500 timeout burst=4', { cachePath: cacheFile, searchFn: mockSearch })
    assert.equal(r1.ok, true)
    assert.equal(r1.cache_hit, false)
    assert.equal(r2.cache_hit, true)
    assert.equal(searchCount, 1, 'SSD cache should prevent repeat network web query for same symptom')

    const health = analyzeNodeHealth({
      strataMetrics: { ok: true, tok_per_sec: 185.0 },
      gwLive: {
        nodes: {
          'pc5090-strata': { healthy: true },
          'spark1-qwen4': { healthy: true },
          'spark2-qwen4': { healthy: true },
        },
        lane_pool: {
          active_leases: [{ lease_id: 'l-stale-1', attached: 0, expires_in_s: 5 }],
          penalties: {},
        },
      },
      gwMetrics: {
        node_perf_1h: [
          { endpoint_id: 'pc5090-strata', p50_tps: 185, error_count: 0 },
          { endpoint_id: 'spark1-qwen4', p50_tps: 102, error_count: 0 },
          { endpoint_id: 'spark2-qwen4', p50_tps: 19, error_count: 3 },
        ],
        recent_summary: [
          { endpoint_id: 'spark1-qwen4', status: 'ok', avg_tok_per_sec: 95 },
          { endpoint_id: 'spark2-qwen4', status: 'ok', avg_tok_per_sec: 92 },
        ],
        recent_requests: [],
        recent_errors: [{ endpoint_id: 'spark2-qwen4', error_text: 'timeout' }],
      },
    })
    assert.equal(health.ok, false)
    assert.equal(health.stale_leases_count, 1)
    assert.equal(health.nodes['spark2-qwen4'].slow_vs_sibling, true)

    const studioDir = path.join(tmpDir, 'studio')
    const rejected = await optimizeTpsFromHistory(
      { studio_dir: studioDir, run_canary: true },
      {
        fetchJsonFn: async () => ({
          ok: true,
          json: {
            node_perf_1h: [
              { endpoint_id: 'spark1-qwen4', p50_tps: 150 },
              { endpoint_id: 'spark2-qwen4', p50_tps: 120 },
            ],
            recent_requests: [],
          },
        }),
        postChat: async () => ({
          choices: [{ message: { content: '```cpp\nvoid bad() { /* TODO */ }\n```' } }],
          dsh_routing: { endpoint_id: 'spark1-qwen4', tok_per_sec: 210 },
        }),
      },
    )
    assert.equal(rejected.accepted, false)
    assert.equal(fs.existsSync(tpsProfilePath(studioDir)), false)

    const accepted = await optimizeTpsFromHistory(
      { studio_dir: studioDir, run_canary: true },
      {
        fetchJsonFn: async () => ({
          ok: true,
          json: {
            node_perf_1h: [
              { endpoint_id: 'spark1-qwen4', p50_tps: 150 },
              { endpoint_id: 'spark2-qwen4', p50_tps: 120 },
            ],
            recent_requests: [{ agent_role: 'studio-programmer', completion_tokens: 1800 }],
          },
        }),
        postChat: async () => ({
          choices: [{
            message: {
              content: [
                '```cpp',
                'void UAnimNotify_HeavySlam::OnSlamMontageEnded(UAnimMontage* Montage, bool bInterrupted) { if (!Montage) return; }',
                'void UAnimNotify_HeavySlam::Notify(USkeletalMeshComponent* MeshComp, UAnimSequenceBase* Animation, const FAnimNotifyEventReference& EventReference) {',
                '  if (!MeshComp) return;',
                '  UAnimInstance* AnimInst = MeshComp->GetAnimInstance();',
                '  UAnimMontage* Montage = Cast<UAnimMontage>(Animation);',
                '  if (!AnimInst || !Montage) return;',
                '  FOnMontageEnded EndDelegate;',
                '  EndDelegate.BindUObject(this, &UAnimNotify_HeavySlam::OnSlamMontageEnded);',
                '  AnimInst->Montage_SetEndDelegate(EndDelegate, Montage);',
                '}',
                '```',
                '```json',
                '{"hit_window_s": 0.1, "verified": true}',
                '```',
              ].join('\n'),
            },
          }],
          dsh_routing: { endpoint_id: 'spark1-qwen4', tok_per_sec: 153.9 },
        }),
      },
    )
    assert.equal(accepted.accepted, true)
    assert.equal(accepted.canary.quality_score, 1)
    assert.equal(fs.existsSync(tpsProfilePath(studioDir)), true)
    const saved = JSON.parse(fs.readFileSync(tpsProfilePath(studioDir), 'utf8'))
    assert.equal(saved.rtx_5070ti, 'OFF (C=0)')
    assert.equal(saved.fastest_spark, 'spark1-qwen4')
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test('runWorktreeTicket isolates edits on git branch, queues merge on Gate 0 pass, and prunes on failure', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-wt-ci-'))
  const repoDir = path.join(tmpRoot, 'repo')
  const queuePath = path.join(tmpRoot, 'merge-queue.json')
  try {
    fs.mkdirSync(path.join(repoDir, '.scratch', 'demo', 'issues'), { recursive: true })
    fs.writeFileSync(path.join(repoDir, 'app.mjs'), 'export const ok = 1\n', 'utf8')
    fs.writeFileSync(
      path.join(repoDir, '.scratch', 'demo', 'issues', '01-good.md'),
      '# 01: Valid module\n**Status:** open\n**Blocked by:** none\n',
      'utf8',
    )
    fs.writeFileSync(
      path.join(repoDir, '.scratch', 'demo', 'issues', '02-bad.md'),
      '# 02: Broken syntax\n**Status:** open\n**Blocked by:** none\n',
      'utf8',
    )
    execFileSync('git', ['init', '-b', 'main'], { cwd: repoDir })
    execFileSync('git', ['config', 'user.name', 'CI'], { cwd: repoDir })
    execFileSync('git', ['config', 'user.email', 'ci@local'], { cwd: repoDir })
    execFileSync('git', ['add', '-A'], { cwd: repoDir })
    execFileSync('git', ['commit', '-m', 'init'], { cwd: repoDir })

    const featureDir = path.join(repoDir, '.scratch', 'demo')
    const passRes = await runWorktreeTicket({
      repoRoot: repoDir,
      featureDir,
      queuePath,
      ticket: { id: '01', title: 'Valid module', role: 'programmer' },
      execTicketFn: async (_t, _fd, { repoRoot: wt }) => {
        fs.writeFileSync(path.join(wt, 'app.mjs'), 'export const ok = 2\n', 'utf8')
        return { ok: true, stages: [] }
      },
    })
    assert.equal(passRes.ok, true)
    assert.equal(passRes.worktree_isolated, true)
    assert.equal(passRes.queue_id, 'demo-01')
    assert.equal(readMergeQueue({ queuePath })[0]?.status, 'ready_to_merge')
    assert.equal(fs.readFileSync(path.join(repoDir, 'app.mjs'), 'utf8').trim(), 'export const ok = 1')

    const failRes = await runWorktreeTicket({
      repoRoot: repoDir,
      featureDir,
      queuePath,
      ticket: { id: '02', title: 'Broken syntax', role: 'programmer' },
      execTicketFn: async (_t, _fd, { repoRoot: wt }) => {
        fs.writeFileSync(path.join(wt, 'app.mjs'), 'export function broken( { return 0 }\n', 'utf8')
        return { ok: true, stages: [] }
      },
    })
    assert.equal(failRes.ok, false)
    assert.equal(failRes.rolled_back, true)
    const branches = execFileSync('git', ['branch', '--list', 'dsh/demo/ticket-02'], { cwd: repoDir, encoding: 'utf8' }).trim()
    assert.equal(branches, '', 'Failed worktree branch must be pruned cleanly')
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true })
  }
})

test('Public telemetry and Flight Recorder incidents parse cleanly with zero empty fields', () => {
  const telemPath = path.join(REPO_ROOT, 'telemetry', 'live-telemetry.json')
  const telem = JSON.parse(fs.readFileSync(telemPath, 'utf8'))
  assert.ok(telem.verifiedCheckpoints >= 656)
  assert.ok(Array.isArray(telem.incidents) && telem.incidents.length >= 14)

  const incDir = path.join(REPO_ROOT, 'telemetry', 'incidents')
  const files = fs.readdirSync(incDir).filter((n) => n.endsWith('.json'))
  assert.ok(files.length >= 14)
  for (const name of files) {
    const raw = fs.readFileSync(path.join(incDir, name), 'utf8')
    const obj = JSON.parse(raw)
    const sub = obj.target_subsystem || obj.subsystem || ''
    const trig = obj.trigger || obj.title || obj.category || ''
    const st = obj.verification_post_repair?.status || obj.status || ''
    assert.ok(obj.incident_id, `${name} missing incident_id`)
    assert.ok(sub.length > 0, `${name} missing subsystem`)
    assert.ok(trig.length > 0, `${name} missing trigger/title`)
    assert.ok(st.length > 0, `${name} missing status`)
    const leakRe = new RegExp([['5216', 'p'].join(''), '192\\.168\\.', '100\\.89\\.'].join('|'), 'i')
    assert.equal(leakRe.test(raw), false, `${name} leaked private path/IP`)
  }
})

test('18-lane asymmetric pool routes ChatML system-boundary prefixes to Spark 1 (PCACHE=40G) and one-shots to Spark 2 (PCACHE=0)', async () => {
  assert.equal(computeAffinityEndpoint('', { cacheablePrefixTokens: 2048, promptTokens: 2400, userTurns: 1 }), 'spark1-qwen4')
  assert.equal(computeAffinityEndpoint('', { cacheablePrefixTokens: 0, promptTokens: 2800, userTurns: 1 }), 'spark2-qwen4')
  assert.equal(computeAffinityEndpoint('nexus:deep-search'), 'spark2-qwen4')
  assert.equal(computeAffinityEndpoint('long:session-1'), 'spark1-qwen4')

  const mgr = createLaneManager({
    fetchJsonFn: async () => ({ ok: false, status: 0, json: null }),
  })
  const snap = await mgr.getPoolSnapshot({ forceRefresh: true })
  assert.equal(snap.total_spark_lanes, 16)
  assert.equal(snap.spark1_free, 8)
  assert.equal(snap.spark2_free, 8)
})

test('Hardware-watermark v2 auto-tuner scales burst=5 on 16 Spark lanes, ratchets role caps, and pushes crossover tuning', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-hw-v2-'))
  try {
    const studioDir = path.join(tmpDir, 'studio')
    const posted = []
    const fetchJsonFn = async (url, init) => {
      const u = String(url)
      if (u.endsWith('/hardware-watermarks')) {
        return {
          ok: true,
          json: {
            spark1_memguard_low: { min_mem_avail_gib: 61.8 },
            history_7d: {
              max_prompt_tokens: 18500,
              role_peaks: [{ agent_role: 'studio-programmer', max_comp: 2048, near_cap_hits: 3 }],
            },
            tuning: { sticky_token_threshold: 6000, spark1_pcache_gib: 40, spark2_pcache_gib: 0 },
          },
        }
      }
      if (u.endsWith('/lanes')) {
        return { ok: true, json: { lane_pool: { total_spark_lanes: 16, busy_spark_lanes: 0, free_spark_lanes: 16 } } }
      }
      if (u.endsWith('/lanes/tuning')) {
        posted.push(JSON.parse(init.body))
        return { ok: true, json: { ok: true } }
      }
      if (u.includes(':8080/metrics')) {
        return { ok: true, json: { engine: { arena_mib: 33812 }, requests: [{ file_blobs: 0 }] } }
      }
      return {
        ok: true,
        json: {
          node_perf_1h: [
            { endpoint_id: 'pc5090-strata', p50_tps: 227.1 },
            { endpoint_id: 'spark1-qwen4', p50_tps: 178.8 },
            { endpoint_id: 'spark2-qwen4', p50_tps: 190.4 },
          ],
          recent_requests: [],
        },
      }
    }
    const res = await optimizeTpsFromHistory(
      { studio_dir: studioDir, run_canary: true },
      {
        fetchJsonFn,
        postChat: async () => ({
          dsh_routing: { endpoint_id: 'spark1-qwen4', tok_per_sec: 158.5 },
          usage: { completion_tokens: 90 },
          choices: [{
            message: {
              content: '```cpp\nvoid UAnimNotify_HeavySlam::Notify(USkeletalMeshComponent* MeshComp, UAnimSequenceBase* Animation, const FAnimNotifyEventReference& EventReference) {\n  if (UAnimInstance* AnimInst = MeshComp ? MeshComp->GetAnimInstance() : nullptr) {\n    FOnMontageEnded EndDel;\n    EndDel.BindUObject(this, &UAnimNotify_HeavySlam::OnEnd);\n    AnimInst->Montage_SetEndDelegate(EndDel);\n  }\n}\n```\n```json\n{"hit_window_s": 0.1, "verified": true}\n```',
            },
          }],
        }),
      },
    )
    assert.equal(res.ok, true)
    assert.equal(res.profile.version, 2)
    assert.equal(res.profile.optimal_burst_per_spark, 5)
    assert.equal(res.profile.hardware_tuning.spark1_pcache_gib, 40)
    assert.equal(res.profile.hardware_tuning.sticky_token_threshold, 6000)
    assert.equal(res.profile.role_max_tokens.programmer >= 3072, true)
    assert.equal(posted.length, 1)
    assert.equal(posted[0].spark1_pcache_gib, 40)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test('60-second 18-lane stress-burn benchmark receipt and ADR-0004 contain valid metrics and zero private leaks', () => {
  const benchPath = path.join(REPO_ROOT, 'telemetry', 'benchmarks', 'cluster-burn-60s-18lane-2026-12-13.json')
  const raw = fs.readFileSync(benchPath, 'utf8')
  const bench = JSON.parse(raw)
  assert.equal(bench.cluster_topology.total_lanes, 18)
  const r2 = bench.progression.find((p) => p.round === 2)
  assert.equal(r2.requests_ok, 181)
  assert.equal(r2.requests_failed, 0)
  assert.equal(r2.sustained_wall_out_tps, 520.72)
  assert.equal(r2.peak_10s_bucket_out_tps, 620.9)
  assert.equal(r2.hardware_watermarks.rtx5070ti.ai_compute_violations, 0)

  const adr4 = fs.readFileSync(path.join(REPO_ROOT, 'docs', 'adr', '0004-18lane-asymmetric-ram-pcache-and-520tps-peak-tuning.md'), 'utf8')
  const leakRe = new RegExp([['5216', 'p'].join(''), '192\\.168\\.', '100\\.89\\.', '100\\.90\\.'].join('|'), 'i')
  assert.equal(leakRe.test(raw), false, 'Benchmark receipt leaked private path/IP')
  assert.equal(leakRe.test(adr4), false, 'ADR-0004 leaked private path/IP')
})
