/**
 * Multi-Workspace Autonomous Git Worktree Pipeline.
 * Isolates every ticket wave execution inside `<repo>/.worktrees/dsh-<feature>-<id>`
 * on branch `dsh/<feature>/ticket-<id>`, verifies with Gate 0 + ADR-0002 + build/tests,
 * queues verified branches in `~/.dsh/stack/data/merge-queue.json` for 1-click merge,
 * and force-cleans failed worktrees leaving primary branches 100% clean.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { runToolchainGate } from './toolchain-gate.mjs'

function isDone(ticket) {
  return /^(done|complete|completed|closed|verified)$/i.test(String(ticket?.status || '').trim())
}

function loadTickets(featureDir) {
  const issuesDir = path.join(featureDir, 'issues')
  if (!fs.existsSync(issuesDir)) return []
  return fs.readdirSync(issuesDir)
    .filter((n) => n.endsWith('.md'))
    .sort()
    .map((n) => {
      const body = fs.readFileSync(path.join(issuesDir, n), 'utf8')
      const idMatch = n.match(/^(\d+)/) || body.match(/^#\s*(\d+)/m)
      const statusMatch = body.match(/\*\*Status:\*\*\s*([^\r\n]+)/i)
      const blockedMatch = body.match(/\*\*Blocked\s*by:\*\*\s*([^\r\n]+)/i)
      const titleMatch = body.match(/^#\s+(.+)$/m)
      const roleMatch = body.match(/\*\*Role:\*\*\s*([^\r\n]+)/i)
      const blockedRaw = blockedMatch ? blockedMatch[1].trim() : ''
      const blockedBy = /none|^-$|^$/i.test(blockedRaw) ? [] : (blockedRaw.match(/\d+/g) || [])
      return {
        id: idMatch ? idMatch[1] : n.replace(/\.md$/, ''),
        title: titleMatch ? titleMatch[1].trim() : n,
        status: statusMatch ? statusMatch[1].trim() : 'open',
        role: roleMatch ? roleMatch[1].trim() : 'programmer',
        blockedBy,
      }
    })
}

function markDone(mdPath, note = '') {
  if (!fs.existsSync(mdPath)) return
  let text = fs.readFileSync(mdPath, 'utf8')
  if (/\*\*Status:\*\*/i.test(text)) {
    text = text.replace(/(\*\*Status:\*\*\s*)([^\r\n]+)/i, '$1done')
  } else {
    text = `${text.trimEnd()}\n\n**Status:** done${note ? ` (${note})` : ''}\n`
  }
  fs.writeFileSync(mdPath, text, 'utf8')
}

async function resolveExecuteTicket() {
  const mod = await import('./ticket-runner.mjs').catch(() => null)
  return mod?.executeTicket || null
}

export const DEFAULT_WORKSPACES_CONFIG = path.join(os.homedir(), '.dsh', 'stack', 'workspaces.json')
export const DEFAULT_MERGE_QUEUE_PATH = path.join(os.homedir(), '.dsh', 'stack', 'data', 'merge-queue.json')

export function loadRegisteredWorkspaces({
  configPath = DEFAULT_WORKSPACES_CONFIG,
  envRoots = process.env.DSH_TICKET_ROOTS || process.env.DSH_TICKET_ROOT || '',
} = {}) {
  const roots = []
  const seen = new Set()
  const add = (p) => {
    const clean = String(p || '').trim()
    if (!clean) return
    const resolved = path.resolve(clean).replace(/\\/g, '/')
    if (seen.has(resolved.toLowerCase())) return
    seen.add(resolved.toLowerCase())
    roots.push(resolved)
  }

  if (envRoots) {
    for (const part of String(envRoots).split(/[;,]/)) add(part)
  }
  if (fs.existsSync(configPath)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'))
      for (const w of Array.isArray(cfg?.workspaces) ? cfg.workspaces : []) add(w)
    } catch { /* ignore invalid config */ }
  }
  if (!roots.length) add('C:/Users/operator/ezEngine')
  return roots
}

export function registerWorkspace(dirPath, { configPath = DEFAULT_WORKSPACES_CONFIG } = {}) {
  const abs = path.resolve(String(dirPath || '').trim()).replace(/\\/g, '/')
  if (!abs || !fs.existsSync(abs)) {
    return { ok: false, error: `Workspace does not exist: ${abs}` }
  }
  const existing = loadRegisteredWorkspaces({ configPath, envRoots: '' })
  const merged = [...new Set([...existing, abs])]
  fs.mkdirSync(path.dirname(configPath), { recursive: true })
  fs.writeFileSync(configPath, `${JSON.stringify({ workspaces: merged }, null, 2)}\n`, 'utf8')
  return { ok: true, workspaces: merged }
}

export function readMergeQueue({ queuePath = DEFAULT_MERGE_QUEUE_PATH } = {}) {
  if (!fs.existsSync(queuePath)) return []
  try {
    const j = JSON.parse(fs.readFileSync(queuePath, 'utf8'))
    return Array.isArray(j) ? j : []
  } catch {
    return []
  }
}

export function writeMergeQueue(items, { queuePath = DEFAULT_MERGE_QUEUE_PATH } = {}) {
  fs.mkdirSync(path.dirname(queuePath), { recursive: true })
  const clean = Array.isArray(items) ? items : []
  fs.writeFileSync(queuePath, `${JSON.stringify(clean, null, 2)}\n`, 'utf8')
  return clean
}

export function inspectFrontier({
  roots = null,
  configPath = DEFAULT_WORKSPACES_CONFIG,
  queuePath = DEFAULT_MERGE_QUEUE_PATH,
} = {}) {
  const list = Array.isArray(roots) && roots.length ? roots : loadRegisteredWorkspaces({ configPath })
  const features = []
  let totalReady = 0
  let totalDone = 0
  let totalParked = 0

  for (const root of list) {
    const scratch = path.join(root, '.scratch')
    if (!fs.existsSync(scratch)) continue
    let dirs = []
    try {
      dirs = fs.readdirSync(scratch, { withFileTypes: true }).filter((d) => d.isDirectory())
    } catch { continue }

    for (const d of dirs) {
      const fDir = path.join(scratch, d.name)
      if (!fs.existsSync(path.join(fDir, 'issues'))) continue
      const tickets = loadTickets(fDir)
      const doneSet = new Set(tickets.filter(isDone).map((t) => t.id))
      let attempts = {}
      try {
        const af = path.join(fDir, '.runner-attempts.json')
        if (fs.existsSync(af)) attempts = JSON.parse(fs.readFileSync(af, 'utf8'))
      } catch { /* ignore */ }
      const ready = tickets.filter((t) => !isDone(t) && t.blockedBy.every((b) => doneSet.has(b)))
      const parked = ready.filter((t) => Number(attempts[t.id] || 0) >= 3)
      totalReady += ready.length
      totalDone += doneSet.size
      totalParked += parked.length
      features.push({
        workspace: root,
        feature: d.name,
        feature_dir: fDir,
        total_tickets: tickets.length,
        done_count: doneSet.size,
        ready_count: ready.length,
        parked_count: parked.length,
        ready_ids: ready.map((t) => `${t.id}(${t.role})`),
      })
    }
  }

  const queue = readMergeQueue({ queuePath })
  return {
    workspaces: list,
    features,
    total_ready: totalReady,
    total_done: totalDone,
    total_parked: totalParked,
    merge_ready_count: queue.filter((q) => q.status === 'ready_to_merge').length,
    merge_queue: queue,
  }
}

function gitRun(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    timeout: 20_000,
    windowsHide: true,
  }).trim()
}

function isGitRepo(dir) {
  try {
    return gitRun(['rev-parse', '--is-inside-work-tree'], dir) === 'true'
  } catch {
    return false
  }
}

function cleanupWorktree(repoRoot, wtPath, branch) {
  try {
    if (fs.existsSync(wtPath)) {
      gitRun(['worktree', 'remove', '--force', wtPath], repoRoot)
    }
  } catch {
    try { fs.rmSync(wtPath, { recursive: true, force: true }) } catch { /* ignore */ }
    try { gitRun(['worktree', 'prune'], repoRoot) } catch { /* ignore */ }
  }
  if (branch) {
    try { gitRun(['branch', '-D', branch], repoRoot) } catch { /* ignore */ }
  }
}

function gateModifiedWorktreeFiles(wtPath) {
  const statusLines = gitRun(['status', '--porcelain'], wtPath)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  if (!statusLines.length) return { ok: true, files: [], errors: [] }

  let diffText = ''
  try { diffText = gitRun(['diff', 'HEAD'], wtPath) } catch { /* ignore */ }

  const files = []
  const docParts = []
  for (const line of statusLines) {
    const rel = line.replace(/^[MADRCU?!]{1,2}\s+/, '').replace(/^"|"$/g, '').trim()
    if (!rel) continue
    files.push(rel)
    const abs = path.join(wtPath, rel)
    if (!fs.existsSync(abs) || fs.statSync(abs).isDirectory()) continue
    const ext = path.extname(rel).toLowerCase()
    const lang = ext === '.mjs' || ext === '.js' ? 'js'
      : ext === '.json' ? 'json'
      : ext === '.py' ? 'py'
      : ['.cpp', '.c', '.h', '.hpp'].includes(ext) ? 'cpp' : ''
    if (!lang) continue
    const body = fs.readFileSync(abs, 'utf8')
    docParts.push(`=== FILE: ${rel} ===\n${body}\n=== END ===`)
    docParts.push(`\`\`\`${lang}\n${body}\n\`\`\``)
  }

  const tc = runToolchainGate([diffText, ...docParts].filter(Boolean).join('\n\n'), {
    cwd: wtPath,
    checkAdr0002: true,
  })
  return { ok: tc.ok, files, errors: tc.errors || [] }
}

export async function runWorktreeTicket({
  repoRoot,
  featureDir,
  ticket,
  dryRun = false,
  execTicketFn = null,
  queuePath = DEFAULT_MERGE_QUEUE_PATH,
} = {}) {
  const absRoot = path.resolve(repoRoot)
  const featureName = path.basename(featureDir || 'feature').replace(/[^a-zA-Z0-9._-]/g, '_')
  const runFn = execTicketFn || (await resolveExecuteTicket())
  if (typeof runFn !== 'function') {
    throw new Error('executeTicket runner not available without execTicketFn')
  }

  if (dryRun || !isGitRepo(absRoot)) {
    const res = await runFn(ticket, featureDir, { dryRun, repoRoot: absRoot })
    return { ...res, worktree_isolated: false }
  }

  const wtRoot = path.join(absRoot, '.worktrees')
  const wtPath = path.join(wtRoot, `dsh-${featureName}-${ticket.id}`)
  const branch = `dsh/${featureName}/ticket-${ticket.id}`

  cleanupWorktree(absRoot, wtPath, branch)
  fs.mkdirSync(wtRoot, { recursive: true })
  gitRun(['worktree', 'add', '-B', branch, wtPath, 'HEAD'], absRoot)

  try {
    const execRes = await runFn(ticket, featureDir, { dryRun: false, repoRoot: wtPath })
    if (!execRes?.ok) {
      cleanupWorktree(absRoot, wtPath, branch)
      return { ...execRes, ok: false, worktree_isolated: true, rolled_back: true }
    }

    const tc = gateModifiedWorktreeFiles(wtPath)
    if (!tc.ok) {
      cleanupWorktree(absRoot, wtPath, branch)
      return {
        ...execRes,
        ok: false,
        worktree_isolated: true,
        rolled_back: true,
        stages: [...(execRes.stages || []), { stage: 'toolchain_adr', ok: false, text: tc.errors.join('; ') }],
      }
    }

    const dirtyCheck = gitRun(['status', '--porcelain'], wtPath)
    let commitSha = gitRun(['rev-parse', '--short', 'HEAD'], wtPath)
    if (dirtyCheck) {
      gitRun(['add', '-A'], wtPath)
      gitRun(
        ['-c', 'user.name=DSH Studio', '-c', 'user.email=dsh@local', 'commit', '-m', `dsh(${featureName}#${ticket.id}): ${ticket.title}`],
        wtPath,
      )
      commitSha = gitRun(['rev-parse', '--short', 'HEAD'], wtPath)
    }

    const qId = `${featureName}-${ticket.id}`
    const queue = readMergeQueue({ queuePath }).filter((q) => q.id !== qId || q.repo_root !== absRoot)
    const entry = {
      id: qId,
      repo_root: absRoot.replace(/\\/g, '/'),
      feature: featureName,
      ticket_id: ticket.id,
      title: ticket.title,
      role: ticket.role || 'programmer',
      branch,
      worktree_path: wtPath.replace(/\\/g, '/'),
      commit_sha: commitSha,
      files: tc.files,
      status: 'ready_to_merge',
      created_at: new Date().toISOString(),
    }
    queue.unshift(entry)
    writeMergeQueue(queue.slice(0, 50), { queuePath })

    const issuesDir = path.join(featureDir, 'issues')
    if (fs.existsSync(issuesDir)) {
      const mdFile = fs.readdirSync(issuesDir).find((n) => n.startsWith(ticket.id) && n.endsWith('.md'))
      if (mdFile) markDone(path.join(issuesDir, mdFile), `worktree ${commitSha}`)
    }

    return {
      ...execRes,
      ok: true,
      worktree_isolated: true,
      branch,
      commit_sha: commitSha,
      worktree_path: entry.worktree_path,
      queue_id: qId,
    }
  } catch (err) {
    cleanupWorktree(absRoot, wtPath, branch)
    return {
      id: ticket.id,
      title: ticket.title,
      ok: false,
      worktree_isolated: true,
      rolled_back: true,
      error: String(err?.message || err),
      stages: [{ stage: 'worktree', ok: false, text: String(err?.message || err) }],
    }
  }
}

export function mergeQueuedBranch(queueId, { queuePath = DEFAULT_MERGE_QUEUE_PATH } = {}) {
  const queue = readMergeQueue({ queuePath })
  const item = queue.find((q) => q.id === queueId && q.status === 'ready_to_merge')
  if (!item) {
    return { ok: false, error: `No ready_to_merge queue item found for id=${queueId}` }
  }
  const repoRoot = path.resolve(item.repo_root)
  if (!isGitRepo(repoRoot)) {
    return { ok: false, error: `Repo root is not a git repo: ${repoRoot}` }
  }
  try {
    gitRun(['-c', 'user.name=DSH Studio', '-c', 'user.email=dsh@local', 'merge', '--no-ff', item.branch, '-m', `Merge DSH verified ticket ${item.id}: ${item.title}`], repoRoot)
  } catch (err) {
    return { ok: false, error: `Git merge conflict or error: ${String(err?.stderr || err?.message || err).slice(0, 240)}` }
  }

  cleanupWorktree(repoRoot, item.worktree_path, item.branch)
  item.status = 'merged'
  item.merged_at = new Date().toISOString()
  writeMergeQueue(queue, { queuePath })
  return { ok: true, merged: item }
}
