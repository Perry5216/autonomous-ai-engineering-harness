/**
 * Self-Improving Repair -> Lesson Memory Loop for Perry's DSH Studio.
 * Whenever a vetted task fails Gate 0 / Gates 1-4 and self-repairs into VERDICT: PASS,
 * the RTX 5090 (or deterministic extractor fallback) distills the fix into a single
 * durable imperative rule persisted in both:
 *  - ~/.dsh/studio/lessons.jsonl (fast offline SSD store)
 *  - Gateway PostgreSQL `studio_lessons` via POST /lessons
 * Subsequent tasks for matching (role, stack_tag) automatically retrieve top pitfalls.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const DEFAULT_STUDIO_DIR = path.join(os.homedir(), '.dsh', 'studio')
const DEFAULT_GATEWAY_BASE = (process.env.DSH_GATEWAY_URL || 'http://127.0.0.1:8910/v1/chat/completions')
  .replace(/\/v1\/chat\/completions\/?$/i, '')
  .replace(/\/$/, '')

let lessonCache = { ts: 0, key: '', rows: [] }

export function inferStackTag(task = '', contextText = '') {
  const hay = `${String(task || '')}\n${String(contextText || '').slice(0, 3000)}`.toLowerCase()
  if (/\b(?:uproperty|uclass|uanimnotify|uanimmontage|ufunction|uecp|unreal|gameplayability|statetree|binduobject)\b/.test(hay)) return 'ue5'
  if (/\b(?:ezengine|ezcolony|colonymodule|ezworldmodule|ezstringview|rmlui)\b/.test(hay)) return 'ezengine'
  if (/\b(?:bpy|blender|edit_bones|fbx|armature|vertex_groups)\b/.test(hay)) return 'blender'
  if (/\b(?:cascadeur|csc|fulcrum|keyframe_interval|ballistic)\b/.test(hay)) return 'cascadeur'
  if (/\b(?:gdscript|godot|characterbody|scene_tree|\.tscn)\b/.test(hay)) return 'godot'
  if (/\b(?:pgvector|postgres|psql|psycopg|migration|sql)\b/.test(hay)) return 'postgres'
  if (/\b(?:node:test|fastify|express|react|mjs|npm|package\.json)\b/.test(hay)) return 'node'
  return 'general'
}

export function lessonHash(role, ruleText) {
  const norm = `${String(role || 'all').trim().toLowerCase()}:${String(ruleText || '').trim().toLowerCase().replace(/\s+/g, ' ')}`
  return crypto.createHash('sha1').update(norm).digest('hex').slice(0, 16)
}

export function fallbackExtractRule(critique = '') {
  const lines = String(critique || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^VERDICT\s*:/i.test(l) && !/^REPAIR REQUIRED/i.test(l))
  const priority = lines.find((l) => /Toolchain Gate 0:|Ground-truth failures:|F1|FINDING|GATE_1|GATE_3|FAIL/i.test(l)) || lines[0] || ''
  return priority
    .replace(/^[-*]\s*/, '')
    .replace(/^(?:Toolchain Gate 0:|Ground-truth failures:)\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
}

export async function distillRepairLesson({
  role = 'general',
  stackTag = 'general',
  task = '',
  critique = '',
  postChat = null,
  fast5090Url = 'http://127.0.0.1:8080/v1/chat/completions',
  fast5090Model = 'qwen3.8-flash-next-iq2_xs',
} = {}) {
  const fb = fallbackExtractRule(critique)
  if (typeof postChat !== 'function' || !critique) {
    return fb
  }
  try {
    const res = await postChat({
      model: fast5090Model,
      messages: [
        {
          role: 'system',
          content: '[DSH-ROLE: frontdoor-lesson-distiller]\nDistill the vetting/compiler failure below into ONE reusable imperative coding/design rule (<= 26 words, no markdown headers, no preamble). Output ONLY the single rule sentence. Thinking stays off.',
        },
        {
          role: 'user',
          content: `ROLE: ${role}\nSTACK: ${stackTag}\nTASK: ${String(task || '').slice(0, 320)}\nFAILURE TO PREVENT NEXT TIME:\n${String(critique || '').slice(0, 1400)}`,
        },
      ],
      max_tokens: 90,
      temperature: 0,
      stream: false,
      chat_template_kwargs: { thinking: false, enable_thinking: false },
    }, {
      url: fast5090Url,
      headers: {
        'x-dsh-agent-role': 'frontdoor-lesson-distiller',
        'x-dsh-task-label': `lesson:${String(role).slice(0, 32)}:${String(stackTag).slice(0, 16)}`,
        'x-dsh-capability': 'fast',
      },
      timeoutMs: 8000,
    })
    const txt = String(res?.choices?.[0]?.message?.content || '').trim().split(/\r?\n/)[0].replace(/^[-*]\s*/, '').slice(0, 220)
    return txt || fb
  } catch {
    return fb
  }
}

export function lessonsFilePath(studioDir = DEFAULT_STUDIO_DIR) {
  return path.join(studioDir, 'lessons.jsonl')
}

export function readLocalLessons(studioDir = DEFAULT_STUDIO_DIR) {
  const fp = lessonsFilePath(studioDir)
  if (!fs.existsSync(fp)) return []
  const byId = new Map()
  try {
    const raw = fs.readFileSync(fp, 'utf8')
    for (const line of raw.split(/\r?\n/)) {
      const t = line.trim()
      if (!t) continue
      try {
        const obj = JSON.parse(t)
        if (!obj?.rule_text) continue
        const lid = obj.lesson_id || lessonHash(obj.role, obj.rule_text)
        const prev = byId.get(lid)
        if (prev) {
          prev.hits = Math.max(Number(prev.hits || 1), Number(obj.hits || 1))
          if (obj.last_seen && (!prev.last_seen || obj.last_seen > prev.last_seen)) prev.last_seen = obj.last_seen
        } else {
          byId.set(lid, { ...obj, lesson_id: lid, hits: Number(obj.hits || 1) })
        }
      } catch { /* skip bad row */ }
    }
  } catch { /* ignore */ }
  return [...byId.values()]
}

export async function recordLesson(
  { role = 'general', stackTag = 'general', ruleText = '', triggerSummary = '' } = {},
  { studioDir = DEFAULT_STUDIO_DIR, gatewayBase = DEFAULT_GATEWAY_BASE, fetchFn = globalThis.fetch } = {},
) {
  const cleanRule = String(ruleText || '').replace(/\s+/g, ' ').trim().slice(0, 240)
  if (!cleanRule) return { ok: false, reason: 'empty rule_text' }
  const cleanRole = String(role || 'general').trim().toLowerCase()
  const cleanStack = String(stackTag || 'general').trim().toLowerCase()
  const lid = lessonHash(cleanRole, cleanRule)
  const now = new Date().toISOString()

  fs.mkdirSync(studioDir, { recursive: true })
  const existing = readLocalLessons(studioDir)
  let updated = false
  let targetEntry = null
  for (const row of existing) {
    if (row.lesson_id === lid) {
      row.hits = Number(row.hits || 1) + 1
      row.last_seen = now
      row.stack_tag = cleanStack || row.stack_tag || 'general'
      targetEntry = row
      updated = true
      break
    }
  }
  if (!updated) {
    targetEntry = {
      lesson_id: lid,
      role: cleanRole,
      stack_tag: cleanStack,
      rule_text: cleanRule,
      trigger_summary: String(triggerSummary || '').replace(/\s+/g, ' ').trim().slice(0, 140),
      hits: 1,
      created_at: now,
      last_seen: now,
    }
    existing.push(targetEntry)
  }
  fs.writeFileSync(lessonsFilePath(studioDir), `${existing.map((r) => JSON.stringify(r)).join('\n')}\n`, 'utf8')
  lessonCache = { ts: 0, key: '', rows: [] }

  if (typeof fetchFn === 'function' && gatewayBase) {
    try {
      await fetchFn(`${gatewayBase}/lessons`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          role: cleanRole,
          stack_tag: cleanStack,
          rule_text: cleanRule,
          trigger_summary: targetEntry.trigger_summary,
        }),
        signal: AbortSignal.timeout(1200),
      })
    } catch { /* local store already persisted */ }
  }

  return { ok: true, lesson: targetEntry }
}

export async function loadRelevantLessons({
  role = 'general',
  stackTag = 'general',
  limit = 4,
  studioDir = DEFAULT_STUDIO_DIR,
  gatewayBase = DEFAULT_GATEWAY_BASE,
  fetchFn = globalThis.fetch,
} = {}) {
  const cleanRole = String(role || 'general').trim().toLowerCase()
  const cleanStack = String(stackTag || 'general').trim().toLowerCase()
  const maxRows = Math.max(1, Math.min(12, Number(limit) || 4))
  const cacheKey = `${studioDir}|${cleanRole}|${cleanStack}|${maxRows}`
  const now = Date.now()
  if (lessonCache.key === cacheKey && (now - lessonCache.ts) < 4000) {
    return lessonCache.rows
  }

  const byId = new Map()
  for (const row of readLocalLessons(studioDir)) {
    if (!cleanRole || cleanRole === 'all' || row.role === cleanRole || row.role === 'all') {
      byId.set(row.lesson_id, row)
    }
  }

  if (typeof fetchFn === 'function' && gatewayBase) {
    try {
      const qs = new URLSearchParams({ role: cleanRole, stack: cleanStack, limit: String(maxRows) })
      const r = await fetchFn(`${gatewayBase}/lessons?${qs.toString()}`, { signal: AbortSignal.timeout(700) })
      if (r?.ok) {
        const j = await r.json()
        for (const row of Array.isArray(j?.lessons) ? j.lessons : []) {
          if (!row?.rule_text) continue
          const lid = row.lesson_id || lessonHash(row.role, row.rule_text)
          if (!byId.has(lid)) byId.set(lid, { ...row, lesson_id: lid })
        }
      }
    } catch { /* offline gateway safe */ }
  }

  const sorted = [...byId.values()]
    .sort((a, b) => {
      const stackDiff = (b.stack_tag === cleanStack ? 1 : 0) - (a.stack_tag === cleanStack ? 1 : 0)
      if (stackDiff !== 0) return stackDiff
      const hitDiff = Number(b.hits || 1) - Number(a.hits || 1)
      if (hitDiff !== 0) return hitDiff
      return String(b.last_seen || '').localeCompare(String(a.last_seen || ''))
    })
    .slice(0, maxRows)

  lessonCache = { ts: now, key: cacheKey, rows: sorted }
  return sorted
}

export function formatLessonsPromptBlock(lessons = []) {
  const rows = Array.isArray(lessons) ? lessons.filter((l) => l?.rule_text) : []
  if (!rows.length) return ''
  return [
    'KNOWN PAST PITFALLS FOR THIS ROLE (learned from prior vetted repairs — DO NOT REPEAT):',
    ...rows.map((l) => `- [${l.stack_tag || 'general'} | x${l.hits || 1}] ${l.rule_text}`),
  ].join('\n')
}
