/**
 * Gate 0 Deterministic Toolchain & Architectural Decoupling Linter.
 * Runs real syntax/AST/execution checks (JSON, Node ESM --check, Python 3.12 AST + bpy checks,
 * optional headless Blender 5.2 smoke run, C++/UE5 structural & API trap checks, and ADR-0002
 * composition-root bloat linter) BEFORE cross-Spark vetting burns LLM tokens.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'

export const DEFAULT_PYTHON_BIN = process.env.DSH_PYTHON_BIN
  || (process.platform === 'win32'
    ? (fs.existsSync(path.join(os.homedir(), 'AppData', 'Local', 'Programs', 'Python', 'Python312', 'python.exe'))
      ? path.join(os.homedir(), 'AppData', 'Local', 'Programs', 'Python', 'Python312', 'python.exe')
      : 'python')
    : 'python3')

export const DEFAULT_BLENDER_BIN = fs.existsSync('C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe')
  ? 'C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe'
  : (process.env.DSH_BLENDER_BIN || '')

const DEFAULT_CORE_HEADERS = [
  'ColonyWorldModule.h',
  'ColonyGrid.h',
  'ColonyPluginPCH.h',
  'WorldModule.h',
  'AppContext.h',
]

function isEllipsisSnippet(code) {
  const lines = String(code || '').split(/\r?\n/)
  return lines.some((l) => /^\s*(?:\.\.\.|\/\/\s*\.\.\.|#\s*\.\.\.|\/\*\s*\.\.\.\s*\*\/)\s*$/.test(l))
}

export function extractFencedBlocks(markdown) {
  const lines = String(markdown || '').split(/\r?\n/)
  const blocks = []
  let inBlock = false
  let lang = ''
  let startLine = 0
  let buf = []

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    const openMatch = !inBlock && line.match(/^\s*```([A-Za-z0-9_+#.-]*)\s*$/)
    if (openMatch) {
      inBlock = true
      lang = String(openMatch[1] || '').toLowerCase()
      startLine = i + 2
      buf = []
      continue
    }
    if (inBlock && /^\s*```\s*$/.test(line)) {
      const code = buf.join('\n')
      const nonEmptyCount = buf.filter((l) => l.trim().length > 0).length
      if (nonEmptyCount >= 1 && !isEllipsisSnippet(code)) {
        blocks.push({ lang, code, startLine })
      }
      inBlock = false
      lang = ''
      buf = []
      continue
    }
    if (inBlock) buf.push(line)
  }
  return blocks
}

export function checkAdr0002Decoupling(textOrDiff, {
  coreHeaders = DEFAULT_CORE_HEADERS,
  maxCoreHeaderAddedLines = 25,
} = {}) {
  const txt = String(textOrDiff || '')
  const errors = []
  const coreSet = new Set(coreHeaders.map((h) => h.toLowerCase()))

  // 1. Parse unified git diff sections (`diff --git a/... b/...` or `+++ b/...`)
  const touchedHeaders = []
  const coreViolations = []

  const diffSections = txt.split(/^diff --git /m).slice(1)
  if (diffSections.length > 0) {
    for (const sec of diffSections) {
      const plusMatch = sec.match(/^\+\+\+\s+(?:b\/)?([^\r\n]+)/m)
      const relPath = (plusMatch?.[1] || sec.match(/^\S+\s+(?:b\/)?([^\r\n]+)/)?.[1] || '').trim()
      if (!/\.h(?:pp)?$/i.test(relPath)) continue
      const base = path.posix.basename(relPath.replace(/\\/g, '/')).toLowerCase()
      if (coreSet.has(base)) {
        const added = sec.split(/\r?\n/).filter((l) => l.startsWith('+') && !l.startsWith('+++')).length
        if (added > maxCoreHeaderAddedLines) {
          coreViolations.push(`${base} (+${added} lines > ${maxCoreHeaderAddedLines})`)
        }
      } else {
        touchedHeaders.push(base)
      }
    }
  }

  // 2. Also inspect `=== FILE: <path> === ... === END ===` blocks
  const fileBlocks = [...txt.matchAll(/===\s*FILE:\s*(.+?)\s*===\r?\n([\s\S]*?)===\s*END\s*===/g)]
  if (fileBlocks.length > 0) {
    for (const m of fileBlocks) {
      const relPath = String(m[1] || '').trim()
      if (!/\.h(?:pp)?$/i.test(relPath)) continue
      const base = path.posix.basename(relPath.replace(/\\/g, '/')).toLowerCase()
      if (coreSet.has(base)) {
        const added = String(m[2] || '').split(/\r?\n/).filter((l) => l.trim().length > 0).length
        if (added > maxCoreHeaderAddedLines) {
          coreViolations.push(`${base} (${added} lines > ${maxCoreHeaderAddedLines})`)
        }
      } else {
        touchedHeaders.push(base)
      }
    }
  }

  if (coreViolations.length > 0 && touchedHeaders.length === 0) {
    errors.push(`ADR-0002 architectural bloat: core composition root modified (${coreViolations.join(', ')}) without extracting a dedicated subsystem header`)
  }
  return { ok: errors.length === 0, errors, core_violations: coreViolations, dedicated_headers: touchedHeaders }
}

function stripCppStringsAndComments(code) {
  let out = ''
  let i = 0
  let inLine = false
  let inBlock = false
  let inStr = false
  let inChar = false
  while (i < code.length) {
    const c = code[i]
    const n = code[i + 1]
    if (inLine) {
      if (c === '\n') { inLine = false; out += '\n' }
      i += 1
      continue
    }
    if (inBlock) {
      if (c === '*' && n === '/') { inBlock = false; i += 2; out += ' '; continue }
      if (c === '\n') out += '\n'
      i += 1
      continue
    }
    if (inStr) {
      if (c === '\\') { i += 2; continue }
      if (c === '"') inStr = false
      i += 1
      continue
    }
    if (inChar) {
      if (c === '\\') { i += 2; continue }
      if (c === "'") inChar = false
      i += 1
      continue
    }
    if (c === '/' && n === '/') { inLine = true; i += 2; continue }
    if (c === '/' && n === '*') { inBlock = true; i += 2; continue }
    if (c === '"') { inStr = true; out += '""'; i += 1; continue }
    if (c === "'") { inChar = true; out += "''"; i += 1; continue }
    out += c
    i += 1
  }
  return out
}

function checkBalancedDelimiters(strippedCode) {
  const stack = []
  const pairs = { '{': '}', '(': ')', '[': ']' }
  const closeToOpen = { '}': '{', ')': '(', ']': '[' }
  for (const ch of strippedCode) {
    if (pairs[ch]) {
      stack.push(ch)
    } else if (closeToOpen[ch]) {
      const top = stack.pop()
      if (top !== closeToOpen[ch]) {
        return `Unbalanced '${ch}' (expected closing for '${top || 'none'}')`
      }
    }
  }
  if (stack.length > 0) {
    return `Unclosed '${stack[stack.length - 1]}' (possible truncated C++ code block)`
  }
  return null
}

function validateCppBlock(code, startLine) {
  const errors = []
  const stripped = stripCppStringsAndComments(code)
  const balErr = checkBalancedDelimiters(stripped)
  if (balErr) {
    errors.push(`C++ block (line ${startLine}): ${balErr}`)
  }
  if (/\/\/\s*(?:TODO|FIXME|implement here)\b|\/\*\s*(?:TODO|FIXME)\b/i.test(code)) {
    errors.push(`C++ block (line ${startLine}): hollow TODO/FIXME implementation stub detected`)
  }
  if (/\b(?:FOnMontageEnded|FOnMontageBlendingOutStarted)\b[\s\S]{0,240}\.AddDynamic\s*\(/i.test(code)) {
    errors.push(`UE5 C++ trap (line ${startLine}): FOnMontageEnded / FOnMontageBlendingOutStarted are non-dynamic delegates — use BindUObject + AnimInst->Montage_SetEndDelegate`)
  }
  if (/\bvoid\s+(?:[A-Za-z0-9_]+::)?Notify\s*\(\s*USkeletalMeshComponent\s*\*\s*[A-Za-z0-9_]*\s*,\s*UAnimSequenceBase\s*\*\s*[A-Za-z0-9_]*\s*\)/i.test(code)) {
    errors.push(`UE5 C++ trap (line ${startLine}): UAnimNotify::Notify requires 3rd const FAnimNotifyEventReference& parameter in UE5`)
  }
  const hotPathMatch = code.match(/\b(?:Notify|NotifyBegin|NotifyEnd|ActivateAbility)\s*\([^)]*\)\s*\{[\s\S]{0,900}?\.(?:TryLoad|LoadSynchronous)\s*\(/i)
  if (hotPathMatch) {
    errors.push(`UE5 C++ hitch (line ${startLine}): avoid synchronous TryLoad()/LoadSynchronous() inside Notify/ActivateAbility; use preloaded TObjectPtr or FStreamableManager::RequestAsyncLoad`)
  }
  return errors
}

const PY_AST_SCRIPT = `
import ast, json, sys
src = sys.stdin.read()
errs = []
try:
    tree = ast.parse(src)
except SyntaxError as e:
    print(json.dumps({"ok": False, "errors": [f"Python SyntaxError (line {e.lineno}): {e.msg}"]}))
    sys.exit(0)

uses_edit_bones = any(isinstance(n, ast.Attribute) and n.attr == "edit_bones" for n in ast.walk(tree))
if uses_edit_bones:
    has_edit_lit = any(isinstance(n, ast.Constant) and n.value == "EDIT" for n in ast.walk(tree))
    has_mode_set = any(isinstance(n, ast.Attribute) and n.attr == "mode_set" for n in ast.walk(tree))
    has_enter_edit = any(isinstance(n, ast.keyword) and n.arg == "enter_editmode" and isinstance(n.value, ast.Constant) and n.value.value is True for n in ast.walk(tree))
    if not ((has_edit_lit and has_mode_set) or has_enter_edit):
        errs.append("Blender bpy error: accessed armature.edit_bones without switching to EDIT mode via bpy.ops.object.mode_set(mode='EDIT')")

for node in ast.walk(tree):
    if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
        body = [s for s in node.body if not (isinstance(s, ast.Expr) and isinstance(s.value, ast.Constant) and isinstance(s.value.value, str))]
        if len(body) == 1:
            only = body[0]
            if isinstance(only, ast.Pass) or (isinstance(only, ast.Expr) and isinstance(only.value, ast.Constant) and only.value.value is Ellipsis):
                errs.append(f"Python hollow function '{node.name}' at line {node.lineno} (pass/... stub)")

print(json.dumps({"ok": len(errs) == 0, "errors": errs}))
`

function runPythonCheck(code, startLine, { pythonBin = DEFAULT_PYTHON_BIN, blenderBin = DEFAULT_BLENDER_BIN, smokeBlender = false } = {}) {
  const errors = []
  let blenderSmoked = false
  try {
    const out = execFileSync(pythonBin, ['-c', PY_AST_SCRIPT], {
      input: code,
      encoding: 'utf8',
      timeout: 3000,
      windowsHide: true,
    })
    const parsed = JSON.parse(String(out || '').trim() || '{}')
    if (Array.isArray(parsed.errors)) {
      for (const e of parsed.errors) errors.push(`Py block (line ${startLine}): ${e}`)
    }
  } catch (err) {
    if (err && err.code !== 'ENOENT') {
      errors.push(`Py check failure (line ${startLine}): ${String(err.message || err).slice(0, 180)}`)
    }
  }

  if (smokeBlender && errors.length === 0 && blenderBin && fs.existsSync(blenderBin) && /\bimport\s+bpy\b/.test(code)) {
    const tmpPy = path.join(os.tmpdir(), `dsh-blender-${crypto.randomBytes(6).toString('hex')}.py`)
    try {
      fs.writeFileSync(tmpPy, code, 'utf8')
      blenderSmoked = true
      execFileSync(blenderBin, ['--background', '--factory-startup', '--python-exit-code', '1', '--python', tmpPy], {
        encoding: 'utf8',
        timeout: 25_000,
        windowsHide: true,
      })
    } catch (err) {
      const detail = `${err?.stderr || ''}\n${err?.stdout || ''}\n${err?.message || ''}`.trim()
      errors.push(`Blender headless execution error (line ${startLine}): ${detail.slice(0, 260)}`)
    } finally {
      try { fs.rmSync(tmpPy, { force: true }) } catch { /* ignore */ }
    }
  }

  return { errors, blenderSmoked }
}

function runJsCheck(code, lang, startLine) {
  const ext = lang === 'cjs' ? '.cjs' : '.mjs'
  const tmpFile = path.join(os.tmpdir(), `dsh-jschk-${crypto.randomBytes(6).toString('hex')}${ext}`)
  try {
    fs.writeFileSync(tmpFile, code, 'utf8')
    execFileSync(process.execPath, ['--check', tmpFile], {
      encoding: 'utf8',
      timeout: 2500,
      windowsHide: true,
    })
    return []
  } catch (err) {
    const detail = String(err?.stderr || err?.message || err).split(/\r?\n/).slice(0, 4).join(' ').trim()
    return [`JS syntax error (${lang}, line ${startLine}): ${detail.slice(0, 220)}`]
  } finally {
    try { fs.rmSync(tmpFile, { force: true }) } catch { /* ignore */ }
  }
}

export function runToolchainGate(text, {
  role = '',
  cwd = '',
  smokeBlender = false,
  checkAdr0002 = true,
  pythonBin = DEFAULT_PYTHON_BIN,
  blenderBin = DEFAULT_BLENDER_BIN,
} = {}) {
  const raw = String(text || '')
  const blocks = extractFencedBlocks(raw)
  const errors = []
  const byLang = {}
  let blenderSmoked = false

  for (const blk of blocks) {
    const lang = blk.lang || 'text'
    byLang[lang] = (byLang[lang] || 0) + 1
    if (lang === 'json') {
      try {
        JSON.parse(blk.code)
      } catch (err) {
        errors.push(`JSON syntax error (line ${blk.startLine}): ${err?.message || err}`)
      }
    } else if (lang === 'js' || lang === 'mjs' || lang === 'javascript' || lang === 'cjs') {
      errors.push(...runJsCheck(blk.code, lang, blk.startLine))
    } else if (lang === 'py' || lang === 'python') {
      const pyRes = runPythonCheck(blk.code, blk.startLine, { pythonBin, blenderBin, smokeBlender })
      if (pyRes.blenderSmoked) blenderSmoked = true
      errors.push(...pyRes.errors)
    } else if (['cpp', 'c++', 'cc', 'cxx', 'c', 'h', 'hpp', 'hlsl', 'glsl'].includes(lang)) {
      errors.push(...validateCppBlock(blk.code, blk.startLine))
    }
  }

  let adr = { ok: true, errors: [] }
  if (checkAdr0002) {
    adr = checkAdr0002Decoupling(raw)
    if (!adr.ok) errors.push(...adr.errors)
  }

  return {
    ok: errors.length === 0,
    role: role || null,
    cwd: cwd || null,
    checked_blocks: blocks.length,
    by_lang: byLang,
    blender_smoked: blenderSmoked,
    adr0002_ok: adr.ok,
    errors,
  }
}
