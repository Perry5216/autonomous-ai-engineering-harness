/**
 * Dynamic Agent Lane Manager & Elastic Work-Stealing Pool for Perry's DSH Cluster.
 * Coordinates across :8910 gateway's atomic /lanes/acquire + /lanes/release broker so:
 *  - Idle Spark lanes (Spark 1 + Spark 2, 16 lanes total, 8 per Spark) auto-parallelize single tasks
 *  - Fast-finishing shards release their lane leases immediately for waiting agents
 *  - Websearch (PERRY // NEXUS :3000 & dsh-perplexity-5090) and DSH agents share one pool
 *  - RTX 5070 Ti is strictly excluded from LLM compute (C=0; dedicated on-demand Voice STT/TTS)
 */
import crypto from 'node:crypto'

export const DEFAULT_GATEWAY_BASE = (process.env.DSH_GATEWAY_URL || 'http://127.0.0.1:8910/v1/chat/completions')
  .replace(/\/v1\/chat\/completions\/?$/i, '')
  .replace(/\/$/, '')

async function defaultFetchJson(url, init = null, timeoutMs = 1500) {
  const ac = new AbortController()
  const t = setTimeout(() => ac.abort(), timeoutMs)
  try {
    const r = await fetch(url, { ...(init || {}), signal: ac.signal })
    const txt = await r.text()
    let json = null
    try { json = JSON.parse(txt) } catch { /* non-json */ }
    return { ok: r.ok, status: r.status, json }
  } catch {
    return { ok: false, status: 0, json: null }
  } finally {
    clearTimeout(t)
  }
}

export function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n))
}

export function computeAffinityEndpoint(affinityKey = '', opts = {}) {
  const {
    promptTokens = 0,
    userTurns = 1,
    isOneShot = false,
    cacheablePrefixTokens = 0,
    stickyTokenThreshold = 6000,
  } = opts || {}
  const key = String(affinityKey || '').trim().toLowerCase()
  const thresh = Math.max(1000, Number(stickyTokenThreshold || 6000))
  if (isOneShot || /^(oneshot|search|nexus|vet|bench|turbo):/.test(key)) {
    return 'spark2-qwen4'
  }
  if (/^(long|repo|session|sticky):/.test(key)) {
    return 'spark1-qwen4'
  }
  if (Number(cacheablePrefixTokens) >= 1024 || Number(promptTokens) >= thresh || Number(userTurns) >= 3) {
    return 'spark1-qwen4'
  }
  if (Number(promptTokens) > 0 && Number(promptTokens) < thresh && Number(cacheablePrefixTokens) < 1024 && Number(userTurns) <= 1 && !key.includes(':')) {
    return 'spark2-qwen4'
  }
  if (key.includes(':')) {
    return 'spark1-qwen4'
  }
  if (!key) return null
  const hex = crypto.createHash('sha1').update(key).digest('hex').slice(0, 8)
  const num = Number.parseInt(hex, 16)
  return (num % 2 === 0) ? 'spark1-qwen4' : 'spark2-qwen4'
}

export function createLaneManager({
  gatewayUrl = DEFAULT_GATEWAY_BASE,
  fetchJsonFn = defaultFetchJson,
  ttlMs = 350,
  spark1Cap = 8,
  spark2Cap = 8,
} = {}) {
  const base = String(gatewayUrl || DEFAULT_GATEWAY_BASE).replace(/\/$/, '')
  const activeLeases = new Map()
  const waitQueue = []
  let cachedPool = null
  let cachedAt = 0
  let rrIdx = 0
  let pumping = false

  function countLocalByEndpoint(epId) {
    let n = 0
    for (const l of activeLeases.values()) {
      if (l.endpoint_id === epId) n += 1
    }
    return n
  }

  function buildLocalFallbackPool(laneBoard = []) {
    const s1Busy = Math.min(spark1Cap, countLocalByEndpoint('spark1-qwen4'))
    const s2Busy = Math.min(spark2Cap, countLocalByEndpoint('spark2-qwen4'))
    const total = spark1Cap + spark2Cap
    const busy = s1Busy + s2Busy
    return {
      total_spark_lanes: total,
      busy_spark_lanes: busy,
      reserved_spark_lanes: activeLeases.size,
      free_spark_lanes: Math.max(0, total - busy),
      spark1_free: Math.max(0, spark1Cap - s1Busy),
      spark2_free: Math.max(0, spark2Cap - s2Busy),
      frontdoor_5090_free: 2,
      utilization_pct: Number(((busy / Math.max(1, total)) * 100).toFixed(1)),
      active_leases: [...activeLeases.values()],
      lane_board: laneBoard,
      queued_waiters: waitQueue.length,
      rtx_5070ti: 'OFF (C=0)',
      source: 'local',
    }
  }

  async function getPoolSnapshot({ forceRefresh = false } = {}) {
    const now = Date.now()
    if (!forceRefresh && cachedPool && (now - cachedAt) < ttlMs) {
      return { ...cachedPool, queued_waiters: waitQueue.length }
    }
    const r = await fetchJsonFn(`${base}/lanes`, null, 1400)
    if (r?.ok && r.json?.lane_pool) {
      const lp = r.json.lane_pool
      const snap = {
        total_spark_lanes: Number(lp.total_spark_lanes ?? (spark1Cap + spark2Cap)),
        busy_spark_lanes: Number(lp.busy_spark_lanes ?? 0),
        reserved_spark_lanes: Number(lp.reserved_spark_lanes ?? 0),
        free_spark_lanes: Number(lp.free_spark_lanes ?? 0),
        spark1_free: Number(lp.spark1_free ?? 0),
        spark2_free: Number(lp.spark2_free ?? 0),
        frontdoor_5090_free: Number(lp.frontdoor_5090_free ?? 2),
        utilization_pct: Number(lp.utilization_pct ?? 0),
        active_leases: Array.isArray(lp.active_leases) ? lp.active_leases : [],
        lane_board: Array.isArray(r.json.lane_board) ? r.json.lane_board : [],
        queued_waiters: waitQueue.length,
        local_active_leases: activeLeases.size,
        affinity_stats: lp.affinity_stats || null,
        penalties: lp.penalties || null,
        rtx_5070ti: 'OFF (C=0)',
        source: 'gateway',
      }
      cachedPool = snap
      cachedAt = now
      return snap
    }
    const fallback = buildLocalFallbackPool()
    cachedPool = fallback
    cachedAt = now
    return fallback
  }

  function tryAcquireLocally({ owner, role, label, kind, requested, reserveHeadroom, preferredEndpoint, excludeEndpoint, affinityKey = '', maxActivePerSpark = 8 }) {
    const cap = clamp(Number(maxActivePerSpark || 8), 1, 8)
    const s1Free = Math.max(0, Math.min(spark1Cap, cap) - countLocalByEndpoint('spark1-qwen4'))
    const s2Free = Math.max(0, Math.min(spark2Cap, cap) - countLocalByEndpoint('spark2-qwen4'))
    const freeMap = { 'spark1-qwen4': s1Free, 'spark2-qwen4': s2Free }
    const totalFree = Math.max(0, spark1Cap - countLocalByEndpoint('spark1-qwen4')) + Math.max(0, spark2Cap - countLocalByEndpoint('spark2-qwen4'))
    const grantable = Math.max(0, Math.min(requested, totalFree - reserveHeadroom))
    const allEps = ['spark1-qwen4', 'spark2-qwen4'].filter((e) => e !== excludeEndpoint)
    const eligible = preferredEndpoint && !/5070/.test(preferredEndpoint)
      ? [preferredEndpoint].filter((e) => freeMap[e] != null && e !== excludeEndpoint)
      : allEps
    const stickyEp = (!preferredEndpoint && affinityKey) ? computeAffinityEndpoint(affinityKey) : null

    const assignments = []
    for (let i = 0; i < grantable; i += 1) {
      let best = null
      let bestFree = -1
      if (i === 0 && stickyEp && eligible.includes(stickyEp) && (freeMap[stickyEp] || 0) > 0) {
        best = stickyEp
        bestFree = freeMap[stickyEp]
      } else {
        for (let off = 0; off < eligible.length; off += 1) {
          const eid = eligible[(off + rrIdx) % eligible.length]
          if ((freeMap[eid] || 0) > bestFree) {
            bestFree = freeMap[eid] || 0
            best = eid
          }
        }
        rrIdx += 1
      }
      if (!best || bestFree <= 0) break
      freeMap[best] -= 1
      const lid = `local_${crypto.randomBytes(6).toString('hex')}`
      const rec = {
        lease_id: lid,
        endpoint_id: best,
        owner,
        role,
        kind,
        label,
        remote: false,
        granted_at: Date.now(),
      }
      activeLeases.set(lid, rec)
      assignments.push({ lease_id: lid, endpoint_id: best })
    }
    return assignments
  }

  async function requestGatewayLeases({
    owner = 'studio',
    role = 'worker',
    label = '',
    kind = 'primary',
    requested = 1,
    reserveHeadroom = 0,
    preferredEndpoint = null,
    excludeEndpoint = null,
    affinityKey = '',
    maxActivePerSpark = 8,
    ttlSec = 90,
  } = {}) {
    if (preferredEndpoint && /5070/.test(String(preferredEndpoint))) {
      throw new Error('RTX 5070 Ti is strictly excluded from AI compute (C=0 invariant)')
    }
    const cleanLabel = String(label || '').replace(/[^\x20-\x7E]+/g, ' ').trim().slice(0, 96)
    const cleanAffinity = String(affinityKey || '').replace(/[^\x20-\x7E]+/g, ' ').trim().slice(0, 96)
    const res = await fetchJsonFn(`${base}/lanes/acquire`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        owner,
        role,
        label: cleanLabel,
        kind,
        requested,
        reserve_headroom: reserveHeadroom,
        preferred_endpoint: preferredEndpoint || null,
        exclude_endpoint: excludeEndpoint || null,
        affinity_key: cleanAffinity,
        max_active_per_spark: clamp(Number(maxActivePerSpark || 8), 1, 8),
        ttl_sec: ttlSec,
      }),
    }, 1600)
    cachedAt = 0

    if (res?.ok && res.json) {
      const slots = Array.isArray(res.json.slot_assignments) ? res.json.slot_assignments : []
      for (const s of slots) {
        activeLeases.set(s.lease_id, {
          lease_id: s.lease_id,
          endpoint_id: s.endpoint_id,
          owner,
          role,
          kind,
          label: cleanLabel,
          remote: true,
          granted_at: Date.now(),
        })
      }
      return {
        source: 'gateway',
        granted: slots.length,
        slot_assignments: slots,
        lease_ids: slots.map((s) => s.lease_id),
        lane_pool: res.json.lane_pool || null,
      }
    }

    const localSlots = tryAcquireLocally({
      owner,
      role,
      label: cleanLabel,
      kind,
      requested,
      reserveHeadroom,
      preferredEndpoint,
      excludeEndpoint,
      affinityKey: cleanAffinity,
      maxActivePerSpark,
    })
    return {
      source: 'local',
      granted: localSlots.length,
      slot_assignments: localSlots,
      lease_ids: localSlots.map((s) => s.lease_id),
      lane_pool: buildLocalFallbackPool(),
    }
  }

  async function releaseLeases(leaseIds = []) {
    const ids = Array.isArray(leaseIds) ? leaseIds.filter(Boolean) : [leaseIds].filter(Boolean)
    if (!ids.length) return { released: 0 }
    const remoteIds = []
    for (const lid of ids) {
      const rec = activeLeases.get(lid)
      if (rec?.remote) remoteIds.push(lid)
      activeLeases.delete(lid)
    }
    cachedAt = 0
    if (remoteIds.length) {
      await fetchJsonFn(`${base}/lanes/release`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ lease_ids: remoteIds }),
      }, 1600)
    }
    void pumpWaiters()
    return { released: ids.length }
  }

  async function pumpWaiters() {
    if (pumping || waitQueue.length === 0) return
    pumping = true
    try {
      while (waitQueue.length > 0) {
        // Prioritize primary agent work ahead of optional burst waiters, FIFO within tier
        let pickIdx = waitQueue.findIndex((w) => w.kind === 'primary')
        if (pickIdx < 0) pickIdx = 0
        const waiter = waitQueue[pickIdx]
        const res = await requestGatewayLeases(waiter.opts)
        if (res.granted >= 1) {
          waitQueue.splice(pickIdx, 1)
          clearTimeout(waiter.timer)
          clearInterval(waiter.poll)
          waiter.resolve({
            lease_id: res.slot_assignments[0].lease_id,
            endpoint_id: res.slot_assignments[0].endpoint_id,
            waited_ms: Date.now() - waiter.enqueuedAt,
            source: res.source,
          })
        } else {
          break
        }
      }
    } finally {
      pumping = false
    }
  }

  async function acquirePrimaryLease({
    owner = 'studio',
    role = 'worker',
    label = '',
    preferredEndpoint = null,
    excludeEndpoint = null,
    affinityKey = '',
    timeoutMs = 180_000,
    pollMs = 250,
  } = {}) {
    const t0 = Date.now()
    const opts = {
      owner,
      role,
      label,
      kind: 'primary',
      requested: 1,
      reserveHeadroom: 0,
      preferredEndpoint,
      excludeEndpoint,
      affinityKey,
    }
    if (waitQueue.length === 0) {
      const immediate = await requestGatewayLeases(opts)
      if (immediate.granted >= 1) {
        return {
          lease_id: immediate.slot_assignments[0].lease_id,
          endpoint_id: immediate.slot_assignments[0].endpoint_id,
          waited_ms: 0,
          source: immediate.source,
        }
      }
    }
    return await new Promise((resolve, reject) => {
      const waiter = {
        kind: 'primary',
        opts,
        enqueuedAt: t0,
        resolve,
        reject,
        timer: null,
        poll: null,
      }
      waiter.timer = setTimeout(() => {
        const idx = waitQueue.indexOf(waiter)
        if (idx >= 0) waitQueue.splice(idx, 1)
        clearInterval(waiter.poll)
        reject(new Error(`Timed out waiting for a free Spark lane after ${timeoutMs}ms (role=${role})`))
      }, timeoutMs)
      waiter.poll = setInterval(() => {
        void pumpWaiters()
      }, pollMs)
      waitQueue.push(waiter)
    })
  }

  async function computeBurstBudget({ activePeers = 1, maxShards = 3, reserveHeadroom = 2 } = {}) {
    if (waitQueue.length > 0) return { budget: 1, reason: 'waiters_queued', free: 0 }
    const snap = await getPoolSnapshot({ forceRefresh: true })
    const headroom = Math.max(0, Number(reserveHeadroom))
    const availForBurst = Math.max(0, snap.free_spark_lanes - headroom)
    const perAgent = Math.floor(availForBurst / Math.max(1, Number(activePeers || 1)))
    const budget = clamp(perAgent, 1, Math.max(1, Number(maxShards || 3)))
    return { budget, free: snap.free_spark_lanes, snap, reason: budget > 1 ? 'idle_headroom_available' : 'sparks_busy_or_reserved' }
  }

  async function acquireBurstLeases({
    owner = 'studio',
    role = 'worker',
    label = '',
    activePeers = 1,
    maxShards = 5,
    reserveHeadroom = 2,
    preferredEndpoint = null,
    affinityKey = '',
    maxActivePerSpark = 8,
    ttlSec = 90,
  } = {}) {
    const check = await computeBurstBudget({ activePeers, maxShards, reserveHeadroom })
    if (check.budget < 2) {
      return {
        ok: false,
        granted: 0,
        leases: [],
        lease_ids: [],
        endpoints_used: [],
        reason: check.reason,
        pool: check.snap || null,
      }
    }
    const res = await requestGatewayLeases({
      owner,
      role,
      label,
      kind: 'burst',
      requested: check.budget,
      reserveHeadroom,
      preferredEndpoint,
      affinityKey,
      maxActivePerSpark,
      ttlSec,
    })
    if (res.granted < 2) {
      if (res.lease_ids.length) await releaseLeases(res.lease_ids)
      return {
        ok: false,
        granted: 0,
        leases: [],
        lease_ids: [],
        endpoints_used: [],
        reason: 'insufficient_idle_slots_on_acquire',
        pool: res.lane_pool || null,
      }
    }
    return {
      ok: true,
      granted: res.granted,
      leases: res.slot_assignments,
      lease_ids: res.lease_ids,
      endpoints_used: [...new Set(res.slot_assignments.map((s) => s.endpoint_id))],
      pool: res.lane_pool || null,
    }
  }

  async function runElasticPool(items, maxConcurrency, workerFn) {
    const list = Array.isArray(items) ? items : []
    const workers = Math.max(1, Math.min(Number(maxConcurrency || 4), list.length || 1))
    const out = new Array(list.length)
    let cursor = 0
    const runner = async () => {
      while (true) {
        const i = cursor
        cursor += 1
        if (i >= list.length) break
        out[i] = await workerFn(list[i], i)
      }
    }
    await Promise.all(Array.from({ length: workers }, () => runner()))
    return out
  }

  return {
    getPoolSnapshot,
    acquirePrimaryLease,
    computeBurstBudget,
    acquireBurstLeases,
    releaseLeases,
    runElasticPool,
    getWaiterCount: () => waitQueue.length,
    getLocalLeaseCount: () => activeLeases.size,
  }
}

export function formatLaneStatus(snap) {
  const s = snap || {}
  const lines = [
    `CLUSTER LANE POOL (${s.source || 'gateway'}): free=${s.free_spark_lanes ?? 0}/${s.total_spark_lanes ?? 16} Sparks (S1=${s.spark1_free ?? 0}/8 free, S2=${s.spark2_free ?? 0}/8 free) | util=${s.utilization_pct ?? 0}% | 5090_free=${s.frontdoor_5090_free ?? 2}/2 | waiters=${s.queued_waiters ?? 0} | RTX 5070 Ti=${s.rtx_5070ti || 'OFF (C=0)'}`,
  ]
  const leases = Array.isArray(s.active_leases) ? s.active_leases : []
  lines.push(`ACTIVE LEASES (${leases.length}):${leases.length ? '' : ' none'}`)
  for (const l of leases) {
    lines.push(`- ${l.lease_id} [${l.owner}:${l.role} (${l.kind})] -> ${l.endpoint_id} attached=${l.attached ?? 0} ttl=${l.expires_in_s ?? '?'}s "${l.label || ''}"`)
  }
  const board = Array.isArray(s.lane_board) ? s.lane_board : []
  if (board.length) {
    lines.push('', '| Lane | Endpoint | Status | Role | Task | Elapsed |', '|---|---|---|---|---|---:|')
    for (const slot of board) {
      lines.push(`| ${slot.lane_id} | ${slot.endpoint_id} | ${slot.status} | ${slot.agent_role || '-'} | ${(slot.task_label || '-').slice(0, 48)} | ${slot.elapsed_s ?? 0}s |`)
    }
  }
  return lines.join('\n')
}

export const globalLaneManager = createLaneManager()
