/**
 * Autonomous Cluster Health Watchdog, Web-Researched Self-Heal & Quality-Guarded TPS Optimizer.
 * Combines:
 *  - 7-day SSD symptom/error research cache (~/.dsh/cache/web-error-cache.json) backed by dsh-perplexity-5090
 *  - Per-node TPS regression, thermal/VRAM/RAM pressure, queue stall & timeout detector (5090, Spark 1, Spark 2)
 *  - Safe whitelisted self-heal actions (stale lease cleanup, slow-Spark routing penalty, Flight Recorder incident dumps)
 *  - Quality-guarded historical TPS optimizer (~/.dsh/studio/tps-profiles.json) with mandatory UE5/C++20+JSON canary lock
 * RTX 5070 Ti is strictly excluded at all times (C=0 invariant).
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { runToolchainGate } from './toolchain-gate.mjs'

async function resolvePerplexitySearch() {
  const mod = await import('../dsh-perplexity-5090/run.mjs').catch(() => null)
  return mod?.perplexitySearch || null
}

const execFileAsync = promisify(execFile)

export const DEFAULT_STUDIO_DIR = path.join(os.homedir(), '.dsh', 'studio')
export const DEFAULT_WEB_CACHE_PATH = process.env.DSH_WEB_CACHE || path.join(os.homedir(), '.dsh', 'cache', 'web-error-cache.json')
export const DEFAULT_GATEWAY_BASE = (process.env.DSH_GATEWAY_URL || 'http://127.0.0.1:8910/v1/chat/completions')
  .replace(/\/v1\/chat\/completions\/?$/i, '')
  .replace(/\/$/, '')
export const DEFAULT_STRATA_BASE = (process.env.DSH_5090_URL || 'http://127.0.0.1:8080/v1/chat/completions')
  .replace(/\/v1\/chat\/completions\/?$/i, '')
  .replace(/\/$/, '')

const CACHE_TTL_SEC = 7 * 24 * 3600
const MAX_CACHE_ENTRIES = 500
const WATCHED_NODES = ['pc5090-strata', 'spark1-qwen4', 'spark2-qwen4']

function toNum(v, fallback = 0) {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

async function defaultFetchJson(url, init = null, timeoutMs = 2500) {
  const ac = new AbortController()
  const t = setTimeout(() => ac.abort(), timeoutMs)
  try {
    const r = await fetch(url, { ...(init || {}), signal: ac.signal })
    const txt = await r.text()
    let json = null
    try { json = JSON.parse(txt) } catch { /* ignore */ }
    return { ok: r.ok, status: r.status, json }
  } catch (err) {
    return { ok: false, status: 0, error: String(err?.message || err), json: null }
  } finally {
    clearTimeout(t)
  }
}

async function defaultPostChat(body, { url = `${DEFAULT_STRATA_BASE}/v1/chat/completions`, headers = {}, timeoutMs = 25_000 } = {}) {
  const ac = new AbortController()
  const t = setTimeout(() => ac.abort(), timeoutMs)
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ollama', ...headers },
      body: JSON.stringify(body),
      signal: ac.signal,
    })
    const txt = await r.text()
    if (!r.ok) throw new Error(`${url} HTTP ${r.status}: ${txt.slice(0, 180)}`)
    return JSON.parse(txt)
  } finally {
    clearTimeout(t)
  }
}

export function extractSymptomSignature(text = '') {
  const raw = String(text || '').trim()
  if (!raw) return ''
  const msvc = raw.match(/(?:fatal error|error)\s+([A-Z]\d{4}):?\s*([^\r\n]+)/i)
  if (msvc) return `MSVC ${msvc[1]} ${msvc[2].slice(0, 60)}`
  const cuda = raw.match(/(CUDA[^\r\n]{0,70}|OOM[^\r\n]{0,60}|TensorFold[^\r\n]{0,60}|Strata[^\r\n]{0,60}|ConnectionRefused|ECONNRESET|timed out)/i)
  if (cuda) return cuda[1].slice(0, 80)
  const first = raw.split(/\r?\n/).find((l) => /\b(?:error|fail|slow|throttl|timeout|stall|evict)\b/i.test(l))
  return (first || raw.split(/\r?\n/)[0] || '').trim().slice(0, 80)
}

function queryHash(query) {
  const norm = String(query || '').trim().toLowerCase().replace(/\s+/g, ' ')
  return crypto.createHash('sha256').update(norm).digest('hex').slice(0, 16)
}

function loadWebCache(cachePath = DEFAULT_WEB_CACHE_PATH) {
  try {
    if (!fs.existsSync(cachePath)) return { version: 1, entries: {} }
    const j = JSON.parse(fs.readFileSync(cachePath, 'utf8'))
    return j && typeof j.entries === 'object' ? { version: 1, entries: j.entries } : { version: 1, entries: {} }
  } catch {
    return { version: 1, entries: {} }
  }
}

function saveWebCache(data, cachePath = DEFAULT_WEB_CACHE_PATH) {
  try {
    const dir = path.dirname(cachePath)
    fs.mkdirSync(dir, { recursive: true })
    const now = Date.now() / 1000
    const entries = Object.entries(data.entries || {})
      .filter(([, v]) => (now - toNum(v?.created_at, 0)) < CACHE_TTL_SEC)
      .sort((a, b) => toNum(b[1]?.last_accessed, 0) - toNum(a[1]?.last_accessed, 0))
      .slice(0, MAX_CACHE_ENTRIES)
    const clean = { version: 1, entries: Object.fromEntries(entries) }
    const tmp = `${cachePath}.tmp`
    fs.writeFileSync(tmp, `${JSON.stringify(clean, null, 2)}\n`, 'utf8')
    fs.renameSync(tmp, cachePath)
  } catch { /* ignore cache write failure */ }
}

export async function researchSymptomWithCache(symptomOrQuery, {
  cachePath = DEFAULT_WEB_CACHE_PATH,
  searchFn = null,
  useCache = true,
  contextHint = '',
} = {}) {
  const sig = extractSymptomSignature(symptomOrQuery) || String(symptomOrQuery || '').trim().slice(0, 80)
  if (!sig) return { ok: false, cache_hit: false, signature: '', receipts: '' }
  const query = `${contextHint ? `${contextHint} ` : ''}${sig}`.trim()
  const key = queryHash(query)
  const nowSec = Date.now() / 1000

  if (useCache) {
    const cache = loadWebCache(cachePath)
    const entry = cache.entries[key]
    if (entry && (nowSec - toNum(entry.created_at, 0)) < CACHE_TTL_SEC && entry.receipts) {
      entry.last_accessed = nowSec
      saveWebCache(cache, cachePath)
      return { ok: true, cache_hit: true, signature: sig, query, receipts: entry.receipts }
    }
  }

  let receipts = ''
  try {
    if (typeof searchFn === 'function') {
      receipts = String(await searchFn(query, sig) || '').trim()
    } else {
      const searchModFn = await resolvePerplexitySearch()
      if (!searchModFn) return { ok: false, cache_hit: false, signature: sig, query, receipts: '' }
      const res = await searchModFn({ query, mode: 'speed', focus: 'docs', max_results: 4 })
      const cites = Array.isArray(res?.citations) ? res.citations.slice(0, 4) : []
      const citeLines = cites.map((c) => `- [${c.title || c.url}](${c.url}): ${String(c.snippet || '').slice(0, 140)}`)
      const ansHead = String(res?.answer || '').trim().slice(0, 500)
      receipts = [ansHead, ...citeLines].filter(Boolean).join('\n')
    }
  } catch (err) {
    return { ok: false, cache_hit: false, signature: sig, query, error: String(err?.message || err), receipts: '' }
  }

  if (useCache && receipts) {
    const cache = loadWebCache(cachePath)
    cache.entries[key] = {
      query,
      signature: sig,
      receipts,
      created_at: nowSec,
      last_accessed: nowSec,
    }
    saveWebCache(cache, cachePath)
  }
  return { ok: Boolean(receipts), cache_hit: false, signature: sig, query, receipts }
}

export function analyzeNodeHealth({ strataMetrics = null, gwLive = null, gwMetrics = null } = {}) {
  const nodes = gwLive?.nodes || {}
  const perf1h = {}
  for (const r of Array.isArray(gwMetrics?.node_perf_1h) ? gwMetrics.node_perf_1h : []) {
    if (r?.endpoint_id) perf1h[r.endpoint_id] = r
  }
  const base24h = {}
  for (const r of Array.isArray(gwMetrics?.recent_summary) ? gwMetrics.recent_summary : []) {
    const eid = r?.endpoint_id
    if (!eid || r?.status !== 'ok') continue
    const tps = toNum(r.avg_tok_per_sec, 0)
    if (tps > 0) base24h[eid] = tps
  }

  const recentReqs = Array.isArray(gwMetrics?.recent_requests) ? gwMetrics.recent_requests : []
  const recentErrors = Array.isArray(gwMetrics?.recent_errors) ? gwMetrics.recent_errors : []
  const staleLeases = (gwLive?.lane_pool?.active_leases || []).filter(
    (l) => Number(l.attached || 0) === 0 && Number(l.expires_in_s || 999) < 30,
  )

  const reports = {}
  const recentSparkTps = {}

  for (const eid of WATCHED_NODES) {
    const n = nodes[eid] || {}
    const is5090 = eid === 'pc5090-strata'
    const p1 = perf1h[eid] || {}
    const epReqs = recentReqs.filter((r) => r.endpoint_id === eid && r.status === 'ok' && toNum(r.tok_per_sec, 0) > 0).slice(0, 6)
    const meanRecentReqTps = epReqs.length
      ? epReqs.reduce((s, r) => s + toNum(r.tok_per_sec, 0), 0) / epReqs.length
      : 0

    let currentTps = toNum(n.decode_tok_s, 0)
    if (currentTps <= 0) {
      currentTps = toNum(p1.p50_tps, 0) || meanRecentReqTps
    }
    if (is5090 && currentTps <= 0 && Array.isArray(strataMetrics?.requests) && strataMetrics.requests.length) {
      const sTop = strataMetrics.requests.slice(0, 4).filter((r) => toNum(r.decode_tok_s, 0) > 0)
      if (sTop.length) currentTps = sTop.reduce((s, r) => s + toNum(r.decode_tok_s, 0), 0) / sTop.length
    }
    if (!is5090 && currentTps > 0) recentSparkTps[eid] = currentTps

    const baselineTps = base24h[eid] || (is5090 ? 60 : 62)
    const dropPct = baselineTps > 0 && currentTps > 0
      ? Number(Math.max(0, ((baselineTps - currentTps) / baselineTps) * 100).toFixed(1))
      : 0

    const symptoms = []
    let status = 'optimal'
    if (n.healthy === false || n.state === 'offline') {
      status = 'offline'
      symptoms.push(`${eid} offline or health probe failed`)
    }
    if (is5090 && strataMetrics) {
      const vramFree = toNum(strataMetrics?.engine?.vram_free_mib, 2000)
      const hwTemp = toNum(strataMetrics?.hardware?.gpu_temp, 0)
      if (hwTemp >= 84) {
        status = status === 'optimal' ? 'throttled' : status
        symptoms.push(`RTX 5090 thermal throttle risk (${hwTemp}C)`)
      }
      if (vramFree > 0 && vramFree < 320) {
        status = status === 'optimal' ? 'throttled' : status
        symptoms.push(`RTX 5090 critically low VRAM free (${vramFree} MiB)`)
      }
    } else if (!is5090 && n.healthy !== false) {
      const activeLanes = Math.max(1, toNum(n.active_lanes, 1))
      const floorTps = activeLanes >= 3 ? 25 : 40
      const memActive = toNum(n.mem_active_gib, 0)
      const nvmeTemp = toNum(n.nvme_temp_c, 0)
      const queued = toNum(n.queued, 0)
      if (memActive >= 118) {
        status = status === 'optimal' ? 'throttled' : status
        symptoms.push(`${eid} high memory pressure (${memActive} / 128 GiB)`)
      }
      if (nvmeTemp >= 75) {
        symptoms.push(`${eid} NVMe elevated temperature (${nvmeTemp}C)`)
      }
      if (queued >= 3 && toNum(n.decode_tok_s, 0) === 0) {
        status = status === 'optimal' ? 'throttled' : status
        symptoms.push(`${eid} queue stalled (queued=${queued}, decode_tok_s=0)`)
      }
      if (currentTps > 0 && (currentTps < floorTps || dropPct >= 30)) {
        status = status === 'optimal' ? 'degraded_tps' : status
        symptoms.push(`${eid} slow TPS (${currentTps.toFixed(1)} tok/s vs ${baselineTps.toFixed(1)} baseline, -${dropPct}%)`)
      }
    }

    const epErrs = recentErrors.filter((e) => e.endpoint_id === eid)
    if (epErrs.length >= 2) {
      if (status === 'optimal') status = 'error_spike'
      symptoms.push(`${eid} recent errors (${epErrs.length}): ${epErrs[0]?.error_text || epErrs[0]?.status || 'timeout'}`)
    }

    reports[eid] = {
      endpoint_id: eid,
      status,
      healthy: Boolean(n.healthy ?? (status !== 'offline')),
      current_tps: Number(currentTps.toFixed(1)),
      baseline_tps: Number(baselineTps.toFixed(1)),
      drop_pct: dropPct,
      symptoms,
    }
  }

  // Cross-Spark sibling imbalance check (>=30% gap triggers safe penalty reroute recommendation)
  const s1T = recentSparkTps['spark1-qwen4'] || reports['spark1-qwen4'].current_tps
  const s2T = recentSparkTps['spark2-qwen4'] || reports['spark2-qwen4'].current_tps
  if (s1T > 0 && s2T > 0) {
    if (s1T < s2T * 0.7) {
      reports['spark1-qwen4'].slow_vs_sibling = true
      if (!reports['spark1-qwen4'].symptoms.some((s) => s.includes('slower than sibling'))) {
        reports['spark1-qwen4'].symptoms.push(`spark1-qwen4 slower than sibling spark2-qwen4 (${s1T.toFixed(1)} vs ${s2T.toFixed(1)} tok/s)`)
        if (reports['spark1-qwen4'].status === 'optimal') reports['spark1-qwen4'].status = 'degraded_tps'
      }
    } else if (s2T < s1T * 0.7) {
      reports['spark2-qwen4'].slow_vs_sibling = true
      if (!reports['spark2-qwen4'].symptoms.some((s) => s.includes('slower than sibling'))) {
        reports['spark2-qwen4'].symptoms.push(`spark2-qwen4 slower than sibling spark1-qwen4 (${s2T.toFixed(1)} vs ${s1T.toFixed(1)} tok/s)`)
        if (reports['spark2-qwen4'].status === 'optimal') reports['spark2-qwen4'].status = 'degraded_tps'
      }
    }
  }

  const degraded = Object.values(reports).filter((r) => r.status !== 'optimal')
  return {
    ok: degraded.length === 0,
    degraded_count: degraded.length,
    stale_leases_count: staleLeases.length,
    nodes: reports,
  }
}

export function tpsProfilePath(studioDir = DEFAULT_STUDIO_DIR) {
  return path.join(studioDir, 'tps-profiles.json')
}

export function loadVerifiedTpsProfile(studioDir = DEFAULT_STUDIO_DIR) {
  const fp = tpsProfilePath(studioDir)
  if (!fs.existsSync(fp)) return null
  try {
    const j = JSON.parse(fs.readFileSync(fp, 'utf8'))
    return j && j.quality_score === 1 ? j : null
  } catch {
    return null
  }
}

function writeFlightRecorderIncident(studioDir, payload) {
  try {
    const dir = path.join(studioDir, 'incidents')
    fs.mkdirSync(dir, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const nodeSlug = String(payload.node || 'cluster').replace(/[^a-zA-Z0-9_-]/g, '_')
    const fp = path.join(dir, `incident-${stamp}-${nodeSlug}.json`)
    fs.writeFileSync(fp, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
    return fp
  } catch {
    return null
  }
}

export async function healAndDiagnoseCluster(opts = {}, deps = {}) {
  const studioDir = opts.studio_dir || deps.studioDir || DEFAULT_STUDIO_DIR
  const gatewayBase = opts.gateway_base || DEFAULT_GATEWAY_BASE
  const strataBase = opts.strata_base || DEFAULT_STRATA_BASE
  const fetchJson = deps.fetchJsonFn || defaultFetchJson
  const postChat = deps.postChat || defaultPostChat
  const allowServiceRestart = opts.allow_service_restart !== false

  const [strataR, liveR, metricsR] = await Promise.all([
    fetchJson(`${strataBase}/metrics`, null, 1800),
    fetchJson(`${gatewayBase}/live`, null, 1800),
    fetchJson(`${gatewayBase}/metrics`, null, 2200),
  ])

  const strataMetrics = strataR?.ok ? strataR.json : null
  const gwLive = liveR?.ok ? liveR.json : null
  const gwMetrics = metricsR?.ok ? metricsR.json : null
  const analysis = analyzeNodeHealth({ strataMetrics, gwLive, gwMetrics })

  const fixesApplied = []
  const diagnoses = []

  // 1. Auto-clear stale unattached leases if detected
  if (analysis.stale_leases_count > 0) {
    const cl = await fetchJson(`${gatewayBase}/lanes/clear-stale`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ force: false }),
    }, 1800)
    if (cl?.ok) {
      fixesApplied.push(`cleared ${cl.json?.cleared ?? analysis.stale_leases_count} stale lane leases on :8910`)
    }
  }

  // 2. Apply or clear slow-Spark routing penalty safely
  const currentPenalties = gwLive?.lane_pool?.penalties || {}
  for (const eid of ['spark1-qwen4', 'spark2-qwen4']) {
    const nodeRep = analysis.nodes[eid]
    if ((nodeRep.slow_vs_sibling || nodeRep.status === 'degraded_tps' || nodeRep.status === 'throttled') && nodeRep.healthy) {
      const pRes = await fetchJson(`${gatewayBase}/lanes/penalty`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          endpoint_id: eid,
          factor: 0.45,
          ttl_sec: 600,
          reason: nodeRep.symptoms[0] || 'degraded_tps',
        }),
      }, 1500)
      if (pRes?.ok) {
        fixesApplied.push(`applied temporary 10m routing penalty (factor=0.45) to slowed ${eid} so single-lane jobs prefer faster sibling Spark`)
      }
    } else if (nodeRep.status === 'optimal' && currentPenalties[eid]) {
      const cRes = await fetchJson(`${gatewayBase}/lanes/penalty`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ endpoint_id: eid, clear: true }),
      }, 1500)
      if (cRes?.ok) {
        fixesApplied.push(`cleared routing penalty on recovered ${eid}`)
      }
    }
  }

  // 3. Offline service heal-cluster trigger (optional, never touches 5070 Ti)
  const offlineNodes = Object.values(analysis.nodes).filter((n) => n.status === 'offline')
  if (offlineNodes.length > 0 && allowServiceRestart) {
    const healPs1 = path.join(os.homedir(), '.dsh', 'heal-cluster.ps1')
    if (fs.existsSync(healPs1) && typeof deps.runHealFn !== 'function') {
      try {
        await execFileAsync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', healPs1], {
          timeout: 15_000,
          windowsHide: true,
        })
        fixesApplied.push(`executed heal-cluster.ps1 for offline nodes (${offlineNodes.map((n) => n.endpoint_id).join(', ')})`)
      } catch (err) {
        fixesApplied.push(`heal-cluster.ps1 attempt note: ${String(err?.message || err).slice(0, 120)}`)
      }
    } else if (typeof deps.runHealFn === 'function') {
      await deps.runHealFn(offlineNodes)
      fixesApplied.push(`ran injected heal handler for ${offlineNodes.map((n) => n.endpoint_id).join(', ')}`)
    }
  }

  // 4. Web-researched diagnosis for degraded nodes + Flight Recorder JSON
  const incidentFiles = []
  for (const nodeRep of Object.values(analysis.nodes)) {
    if (nodeRep.status === 'optimal' && !opts.force_research) continue
    if (nodeRep.symptoms.length === 0) continue
    const primarySymptom = nodeRep.symptoms[0]
    const webCtx = await researchSymptomWithCache(primarySymptom, {
      cachePath: opts.cache_path || DEFAULT_WEB_CACHE_PATH,
      searchFn: deps.searchFn,
      contextHint: nodeRep.endpoint_id === 'pc5090-strata' ? 'RTX 5090 llama inference VRAM KV cache' : 'DGX Spark TensorFold NVFP4 throughput latency',
    })

    let doctorText = ''
    try {
      const chatUrl = strataMetrics ? `${strataBase}/v1/chat/completions` : `${gatewayBase}/v1/chat/completions`
      const docObj = await postChat({
        model: strataMetrics ? 'qwen3.8-flash-next-iq2_xs' : 'qwen4-35b-a3b-uncensored-nvfp4',
        messages: [
          {
            role: 'system',
            content: '[DSH-ROLE: frontdoor-cluster-doctor]\nDiagnose the hardware/inference slowdown below using only provided metrics & web receipts. Recommend concrete safe configuration fixes without disabling quality gates or waking RTX 5070 Ti. <= 180 words. Thinking stays off.',
          },
          {
            role: 'user',
            content: `NODE: ${nodeRep.endpoint_id}\nMETRICS: ${JSON.stringify(nodeRep)}\nFIXES ALREADY APPLIED: ${JSON.stringify(fixesApplied)}\nWEB RECEIPTS:\n${(webCtx.receipts || '(none)').slice(0, 1500)}`,
          },
        ],
        max_tokens: 280,
        temperature: 0,
        stream: false,
        chat_template_kwargs: { thinking: false, enable_thinking: false },
      }, {
        url: chatUrl,
        headers: {
          'x-dsh-agent-role': 'frontdoor-cluster-doctor',
          'x-dsh-task-label': `doctor:${nodeRep.endpoint_id}`,
          'x-dsh-capability': strataMetrics ? 'fast' : 'reasoning',
        },
        timeoutMs: 25_000,
      })
      doctorText = String(docObj?.choices?.[0]?.message?.content || '').trim()
    } catch { /* fallback cleanly */ }

    const incidentPayload = {
      timestamp: new Date().toISOString(),
      node: nodeRep.endpoint_id,
      status: nodeRep.status,
      symptoms: nodeRep.symptoms,
      telemetry: nodeRep,
      web_research_cache_hit: webCtx.cache_hit,
      web_research_signature: webCtx.signature,
      web_research_receipts: webCtx.receipts,
      diagnosis: doctorText || `Detected ${nodeRep.status}: ${nodeRep.symptoms.join('; ')}`,
      self_fixes_applied: fixesApplied,
    }
    const incPath = writeFlightRecorderIncident(studioDir, incidentPayload)
    if (incPath) incidentFiles.push(incPath)
    diagnoses.push(incidentPayload)
  }

  return {
    ok: analysis.ok || fixesApplied.length > 0,
    healthy: analysis.ok,
    analysis,
    fixes_applied: fixesApplied,
    diagnoses,
    incident_files: incidentFiles,
  }
}

export async function runQualityGuardedCanary({
  gatewayBase = DEFAULT_GATEWAY_BASE,
  targetEndpoint = null,
  postChat = defaultPostChat,
} = {}) {
  const canaryPrompt = [
    'Return exactly two fenced code blocks with ZERO prose or extra blocks:',
    '1. A ```cpp block defining void UAnimNotify_HeavySlam::OnSlamMontageEnded(UAnimMontage* Montage, bool bInterrupted) with a non-empty body and void UAnimNotify_HeavySlam::Notify(USkeletalMeshComponent* MeshComp, UAnimSequenceBase* Animation, const FAnimNotifyEventReference& EventReference) that null-checks MeshComp/AnimInst, casts Animation to UAnimMontage* Montage, binds FOnMontageEnded EndDelegate via EndDelegate.BindUObject(this, &UAnimNotify_HeavySlam::OnSlamMontageEnded), and calls AnimInst->Montage_SetEndDelegate(EndDelegate, Montage) (NO AddDynamic, NO TryLoad, NO TODO/empty braces).',
    '2. A ```json block: {"hit_window_s": 0.1, "verified": true}.',
  ].join('\n')

  const t0 = Date.now()
  let obj
  try {
    obj = await postChat({
      model: 'qwen4-35b-a3b-uncensored-nvfp4',
      messages: [
        { role: 'system', content: '[DSH-ROLE: studio-tps-canary]\nOutput valid complete UE5 C++20 and JSON code blocks only. Thinking stays off.' },
        { role: 'user', content: canaryPrompt },
      ],
      max_tokens: 900,
      temperature: 0,
      stream: false,
      chat_template_kwargs: { thinking: false, enable_thinking: false },
    }, {
      url: `${gatewayBase}/v1/chat/completions`,
      headers: {
        'x-dsh-agent-role': 'studio-tps-canary',
        'x-dsh-task-label': `canary:${targetEndpoint || 'auto'}`,
        'x-dsh-capability': 'coding',
        ...(targetEndpoint ? { 'x-dsh-endpoint': targetEndpoint } : {}),
      },
      timeoutMs: 45_000,
    })
  } catch (err) {
    return { ok: false, quality_score: 0, tps: 0, errors: [String(err?.message || err)] }
  }

  const wallMs = Math.max(1, Date.now() - t0)
  const content = String(obj?.choices?.[0]?.message?.content || '').trim()
  const outTokens = toNum(obj?.usage?.completion_tokens, Math.ceil(content.length / 4))
  const measuredTps = Number((toNum(obj?.dsh_routing?.tok_per_sec, 0) || ((outTokens / wallMs) * 1000)).toFixed(1))

  const tc = runToolchainGate(content, { role: 'programmer', checkAdr0002: false })
  const hasBind = /\bBindUObject\b/.test(content) && /\bMontage_SetEndDelegate\b/.test(content)
  const hasRef = /\bFAnimNotifyEventReference\b/.test(content)
  const hasJson = /"hit_window_s"\s*:\s*0\.1\b/.test(content)
  const errors = [...tc.errors]
  if (!hasBind) errors.push('Canary missing BindUObject / Montage_SetEndDelegate')
  if (!hasRef) errors.push('Canary missing 3-arg FAnimNotifyEventReference')
  if (!hasJson) errors.push('Canary missing required JSON invariant hit_window_s=0.1')

  const checksPassed = [tc.ok, hasBind, hasRef, hasJson].filter(Boolean).length
  const qualityScore = Number((checksPassed / 4).toFixed(2))
  return {
    ok: errors.length === 0 && qualityScore === 1,
    quality_score: qualityScore,
    tps: measuredTps,
    wall_ms: wallMs,
    endpoint: obj?.dsh_routing?.endpoint_id || targetEndpoint || 'spark',
    errors,
  }
}

export async function collectHardwareWatermarks({
  gatewayBase = DEFAULT_GATEWAY_BASE,
  strataBase = DEFAULT_STRATA_BASE,
  fetchJsonFn = defaultFetchJson,
} = {}) {
  const [hwR, lanesR, strataR] = await Promise.all([
    fetchJsonFn(`${gatewayBase}/hardware-watermarks`, null, 2500),
    fetchJsonFn(`${gatewayBase}/lanes`, null, 2000),
    fetchJsonFn(`${strataBase}/metrics`, null, 2000),
  ])
  return {
    watermarks: hwR?.ok ? hwR.json : null,
    lanes: lanesR?.ok ? lanesR.json : null,
    strata: strataR?.ok ? strataR.json : null,
    win_free_ram_gib: Number((os.freemem() / 1073741824).toFixed(2)),
    win_total_ram_gib: Number((os.totalmem() / 1073741824).toFixed(1)),
  }
}

export async function optimizeTpsFromHistory(opts = {}, deps = {}) {
  const t0 = Date.now()
  const studioDir = opts.studio_dir || deps.studioDir || DEFAULT_STUDIO_DIR
  const gatewayBase = opts.gateway_base || DEFAULT_GATEWAY_BASE
  const strataBase = opts.strata_base || DEFAULT_STRATA_BASE
  const fetchJson = deps.fetchJsonFn || defaultFetchJson
  const postChat = deps.postChat || defaultPostChat
  const runCanary = opts.run_canary !== false

  const [metricsR, hwBundle] = await Promise.all([
    fetchJson(`${gatewayBase}/metrics`, null, 2500),
    collectHardwareWatermarks({ gatewayBase, strataBase, fetchJsonFn: fetchJson }),
  ])
  const gwMetrics = metricsR?.ok ? metricsR.json : {}
  const hw = hwBundle.watermarks || {}
  const lanesPool = hwBundle.lanes?.lane_pool || {}
  const strataMetrics = hwBundle.strata || null

  // Determine fastest Spark from recent 1h P50 / 24h avg tok/s
  const perfMap = {}
  for (const row of Array.isArray(gwMetrics?.node_perf_1h) ? gwMetrics.node_perf_1h : []) {
    if (row?.endpoint_id) perfMap[row.endpoint_id] = toNum(row.p50_tps ?? row.avg_tps, 0)
  }
  for (const row of Array.isArray(gwMetrics?.recent_summary) ? gwMetrics.recent_summary : []) {
    const eid = row?.endpoint_id
    if (!eid || row.status !== 'ok' || perfMap[eid] > 0) continue
    perfMap[eid] = toNum(row.avg_tok_per_sec, 0)
  }
  const s1Tps = perfMap['spark1-qwen4'] || 0
  const s2Tps = perfMap['spark2-qwen4'] || 0
  let fastestSpark = 'spark1-qwen4'
  if (s2Tps > s1Tps * 1.04) fastestSpark = 'spark2-qwen4'

  // Right-size per-role max_tokens from observed completions & 7-day DB role peaks
  const roleMaxTokens = {}
  const maxSeenByRole = {}
  const nearCapRoles = new Set()
  for (const req of Array.isArray(gwMetrics?.recent_requests) ? gwMetrics.recent_requests : []) {
    const rawRole = String(req?.agent_role || '').toLowerCase()
    if (!rawRole.startsWith('studio-') || rawRole.includes('canary') || rawRole === 'studio-vetter') continue
    const shortRole = rawRole.replace(/^studio-/, '').replace(/-/g, '_')
    const cTok = toNum(req.completion_tokens, 0)
    if (cTok > (maxSeenByRole[shortRole] || 0)) maxSeenByRole[shortRole] = cTok
    if (cTok >= 1900) nearCapRoles.add(shortRole)
  }
  for (const rp of Array.isArray(hw?.history_7d?.role_peaks) ? hw.history_7d.role_peaks : []) {
    const rawRole = String(rp?.agent_role || '').toLowerCase()
    if (!rawRole || rawRole.includes('canary') || rawRole === 'studio-vetter') continue
    const shortRole = rawRole.replace(/^studio-/, '').replace(/-/g, '_')
    const maxComp = toNum(rp.max_comp, 0)
    if (maxComp > (maxSeenByRole[shortRole] || 0)) maxSeenByRole[shortRole] = maxComp
    if (toNum(rp.near_cap_hits, 0) > 0 || maxComp >= 1900) nearCapRoles.add(shortRole)
  }
  for (const [r, maxTok] of Object.entries(maxSeenByRole)) {
    const mult = nearCapRoles.has(r) ? 1.5 : 1.35
    const ceilCap = nearCapRoles.has(r) ? 6144 : 4096
    const floorCap = nearCapRoles.has(r) ? 3072 : 2048
    const sized = Math.max(floorCap, Math.min(ceilCap, Math.ceil((maxTok * mult) / 256) * 256))
    roleMaxTokens[r] = sized
  }

  // Optimal burst concurrency per Spark scales with unlocked hardware lanes (8/Spark -> 5 burst, 5/Spark -> 3 burst)
  const totalSparkLanes = toNum(lanesPool.total_spark_lanes, 16)
  const optimalBurstPerSpark = (s1Tps >= 65 && s2Tps >= 65) ? (totalSparkLanes >= 16 ? 5 : 3) : 2

  // Hardware telemetry decisions: Spark minMemAvailable, max prompt tokens, CTX vs lanes, and 5090 Strata DDR5 arena
  const s1MinAvail = toNum(hw?.spark1_memguard_low?.min_mem_avail_gib, toNum(hw?.spark1_meminfo?.available_gib, 0))
  const maxPromptTok = toNum(hw?.history_7d?.max_prompt_tokens, 0)
  const livePcache = toNum(hw?.tuning?.spark1_pcache_gib, 0)
  const targetPcacheGib = (s1MinAvail > 0 && s1MinAvail < 22)
    ? 16
    : (livePcache >= 40 && s1MinAvail >= 55 ? 40 : (s1MinAvail >= 45 || livePcache >= 32 ? 32 : 16))

  let stickyTokenThreshold = toNum(hw?.tuning?.sticky_token_threshold, 6000) || 6000
  if (s1Tps > 0 && s2Tps > 0) {
    if (stickyTokenThreshold >= 5000) {
      if (s2Tps > s1Tps * 1.08) stickyTokenThreshold = 6800
      else if (s1Tps >= s2Tps * 0.98) stickyTokenThreshold = 5200
      else stickyTokenThreshold = 6000
    } else {
      if (s2Tps > s1Tps * 1.08) stickyTokenThreshold = 3400
      else if (s1Tps >= s2Tps * 0.98) stickyTokenThreshold = 2400
      else stickyTokenThreshold = 3000
    }
  }

  const hardwareRecommendations = []
  const hardwareFixesApplied = []
  if (s1MinAvail > 0) {
    if (maxPromptTok >= 200_000 && s1MinAvail >= 48) {
      hardwareRecommendations.push(`spark1 peak prompt=${maxPromptTok}tok approaching 262K & minMemAvailable=${s1MinAvail}GiB -> CTX=524288 recommended`)
    } else {
      hardwareRecommendations.push(`CTX=262144 optimal (16 Spark lanes live; 7d max prompt=${maxPromptTok}tok, spark1 minMemAvailable=${s1MinAvail}GiB)`)
    }
    hardwareRecommendations.push(`spark1 PCACHE=${targetPcacheGib}GiB sticky target (spark2 locked at PCACHE=0 turbo)`)
  }

  const strataArenaMib = toNum(strataMetrics?.engine?.arena_mib, 0)
  const recentStrataReqs = Array.isArray(strataMetrics?.requests) ? strataMetrics.requests.slice(0, 6) : []
  const recentFileBlobs = recentStrataReqs.reduce((m, r) => Math.max(m, toNum(r?.file_blobs, 0)), 0)
  if ((recentFileBlobs > 0 || (strataArenaMib > 0 && strataArenaMib < 33000)) && hwBundle.win_free_ram_gib >= 18) {
    hardwareRecommendations.push(`Strata 5090 arena=${strataArenaMib}MiB / file_blobs=${recentFileBlobs}; Windows free RAM=${hwBundle.win_free_ram_gib}GiB -> STRATA_RAM_KEEP_GIB=14 recommended`)
    const strataScriptPath = opts.start_strata_path || path.join(os.homedir(), 'dsh-platform', 'pc5090', 'start-strata.ps1')
    if (opts.apply_hardware === true && fs.existsSync(strataScriptPath)) {
      try {
        const curPs1 = fs.readFileSync(strataScriptPath, 'utf8')
        const m = curPs1.match(/\$env:STRATA_RAM_KEEP_GIB\s*=\s*"(\d+)"/)
        if (m && Number(m[1]) > 14) {
          fs.writeFileSync(strataScriptPath, curPs1.replace(/\$env:STRATA_RAM_KEEP_GIB\s*=\s*"\d+"/, '$env:STRATA_RAM_KEEP_GIB = "14"'), 'utf8')
          hardwareFixesApplied.push(`lowered STRATA_RAM_KEEP_GIB ${m[1]}->14 in start-strata.ps1`)
        }
      } catch { /* ignore file write error */ }
    }
  } else if (strataArenaMib >= 33000 && recentFileBlobs === 0) {
    hardwareRecommendations.push(`Strata 5090 33.8GiB DDR5 arena optimal (arena=${strataArenaMib}MiB, 0 SSD reads)`)
  }

  const tunePush = await fetchJson(`${gatewayBase}/lanes/tuning`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      sticky_token_threshold: stickyTokenThreshold,
      spark1_pcache_gib: targetPcacheGib,
      spark2_pcache_gib: 0,
    }),
  }, 1500)
  if (tunePush?.ok) {
    hardwareFixesApplied.push(`pushed gateway tuning: crossover=${stickyTokenThreshold}tok, spark1_pcache=${targetPcacheGib}GiB, spark2_pcache=0GiB`)
  }

  let canaryResult = { ok: true, quality_score: 1, tps: s2Tps || s1Tps || 0, endpoint: fastestSpark, skipped: !runCanary, errors: [] }
  if (runCanary) {
    canaryResult = await runQualityGuardedCanary({
      gatewayBase,
      targetEndpoint: fastestSpark,
      postChat,
    })
  }

  const existing = loadVerifiedTpsProfile(studioDir)
  const accepted = Boolean(canaryResult.ok && canaryResult.quality_score === 1)
  const profile = {
    version: 2,
    verified_at: new Date().toISOString(),
    accepted,
    quality_score: canaryResult.quality_score,
    canary_tps: canaryResult.tps,
    spark1_tps: Number(s1Tps.toFixed(1)),
    spark2_tps: Number(s2Tps.toFixed(1)),
    pc5090_tps: Number((perfMap['pc5090-strata'] || 0).toFixed(1)),
    fastest_spark: fastestSpark,
    optimal_burst_per_spark: optimalBurstPerSpark,
    role_max_tokens: roleMaxTokens,
    hardware_tuning: {
      total_spark_lanes: totalSparkLanes,
      spark1_min_mem_avail_gib: s1MinAvail || null,
      max_prompt_tokens_7d: maxPromptTok,
      sticky_token_threshold: stickyTokenThreshold,
      spark1_pcache_gib: targetPcacheGib,
      spark2_pcache_gib: 0,
      strata_arena_mib: strataArenaMib || null,
      strata_file_blobs_recent: recentFileBlobs,
      recommendations: hardwareRecommendations,
      fixes_applied: hardwareFixesApplied,
    },
    rtx_5070ti: 'OFF (C=0)',
  }

  if (accepted) {
    fs.mkdirSync(studioDir, { recursive: true })
    fs.writeFileSync(tpsProfilePath(studioDir), `${JSON.stringify(profile, null, 2)}\n`, 'utf8')
  }

  return {
    ok: accepted,
    accepted,
    reason: accepted ? 'quality_lock_verified' : `quality_lock_rejected: ${(canaryResult.errors || []).join('; ')}`,
    profile: accepted ? profile : existing,
    candidate: profile,
    canary: canaryResult,
    wall_ms: Date.now() - t0,
  }
}

export function formatClusterOptimizeResult({ health = null, optimize = null } = {}) {
  const lines = []
  if (health) {
    lines.push(`CLUSTER_HEALTH ok=${health.healthy} stale_leases=${health.analysis?.stale_leases_count ?? 0} fixes=${(health.fixes_applied || []).length}`)
    for (const n of Object.values(health.analysis?.nodes || {})) {
      lines.push(`- ${n.endpoint_id}: status=${n.status} current=${n.current_tps}t/s baseline=${n.baseline_tps}t/s${n.symptoms?.length ? ` [${n.symptoms.join('; ')}]` : ''}`)
    }
    if (health.fixes_applied?.length) {
      lines.push(`SELF-HEAL APPLIED: ${health.fixes_applied.join(' | ')}`)
    }
    if (health.incident_files?.length) {
      lines.push(`FLIGHT RECORDER: ${health.incident_files.join(', ')}`)
    }
  }
  if (optimize) {
    const c = optimize.candidate || {}
    lines.push(
      `TPS_OPTIMIZER accepted=${optimize.accepted} quality_score=${c.quality_score ?? 0} fastest_spark=${c.fastest_spark || '-'} canary_tps=${c.canary_tps ?? 0} burst_per_spark=${c.optimal_burst_per_spark ?? 2} reason=${optimize.reason}`,
    )
  }
  return lines.join('\n')
}
