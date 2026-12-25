/**
 * Evidence-backed operational lessons learned from DSH tool events.
 *
 * This module deliberately observes only call metadata and bounded, redacted
 * result excerpts. It never stores complete tool arguments, command output or
 * conversation text. A later successful call to the same tool is a candidate
 * alternative, not proof of causality; that distinction is persisted so the
 * owner can confirm or reject it in the panel.
 */
import { createHash } from 'node:crypto'
import { containsSecret } from './util.js'

export const EXPERIENCE_STALE_AFTER_DAYS = 30
const MAX_TRACKED_SESSIONS = 64
const MAX_CALLS_PER_SESSION = 40
const MAX_EVIDENCE = 8
const MAX_PENDING_MS = 5 * 60_000
const MAX_PENDING_INTERVENING = 6

function hashKey(value) {
  return createHash('sha256').update(String(value)).digest('hex').slice(0, 20)
}

/** Tokens used only in memory to decide whether two shell attempts share a goal. */
function shellIntentTokens(path) {
  let raw = String(path || '').normalize('NFKC').toLowerCase()
  raw = raw.replace(/\b(?:pnpm|pnpx|npm|npx|yarnpkg|yarn|bunx|bun)\b/g, ' pkg ')
  const tokens = new Set()
  for (const token of raw.match(/[a-z0-9_]+(?:[.-][a-z0-9_]+)*/g) || []) {
    if (token.length >= 2 && !/^\d+$/.test(token)) tokens.add(token)
  }
  for (const run of raw.match(/[\u3400-\u9fff]+/g) || []) {
    if (run.length === 1) tokens.add(run)
    for (let index = 0; index < run.length - 1; index += 1) tokens.add(run.slice(index, index + 2))
  }
  return tokens
}

function editDistance(a, b) {
  if (a === b) return 0
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = previous[0]
    previous[0] = i
    for (let j = 1; j <= b.length; j += 1) {
      const above = previous[j]
      previous[j] = Math.min(previous[j] + 1, previous[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1))
      diagonal = above
    }
  }
  return previous[b.length]
}

export function intentOverlap(first, second) {
  // Generic launchers/connectors occur in almost every shell command. They
  // support the grammar of a call but say nothing about its goal, so remove
  // them before measuring overlap (e.g. "npm run lint" vs "npm run format").
  const generic = new Set([
    'pkg', 'run', 'exec', 'node', 'python', 'python3', 'powershell', 'pwsh', 'bash', 'sh', 'zsh', 'cmd',
    'echo', 'write-output', 'write-host', 'exit', 'set', 'export',
  ])
  const a = new Set([...shellIntentTokens(first)].filter((token) => !generic.has(token)))
  const b = new Set([...shellIntentTokens(second)].filter((token) => !generic.has(token)))
  const used = new Set()
  let shared = 0
  let fuzzy = 0
  for (const left of a) {
    let found = ''
    let approximate = false
    for (const right of b) {
      if (used.has(right)) continue
      if (right === left) { found = right; approximate = false; break }
      if (left.length >= 4 && right.length >= 4 && Math.abs(left.length - right.length) <= 2
        && editDistance(left, right) <= 2) { found = right; approximate = true }
    }
    if (found) { used.add(found); shared += 1; if (approximate) fuzzy += 1 }
  }
  const union = a.size + b.size - shared
  return {
    shared, fuzzy, jaccard: union ? shared / union : 0,
    containment: shared / Math.max(1, Math.min(a.size, b.size)), small: Math.min(a.size, b.size),
  }
}

function compact(text, max) {
  const value = String(text ?? '').replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '').replace(/\s+/g, ' ').trim()
  return value.length > max ? value.slice(0, max - 1) + '…' : value
}

/**
 * Redact common credential shapes before an automatic observation can reach
 * SQLite. The final containsSecret check is intentionally conservative.
 */
export function sanitizeExcerpt(value, max = 220) {
  let text = String(value ?? '')
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/-----BEGIN[\s\S]*?-----END[^-]+-----/gi, '[已隐藏私钥]')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[已隐藏令牌]')
    .replace(/\b(?:sk|rk)-(?:proj-|ant-)?[A-Za-z0-9_-]{12,}\b/g, '[已隐藏密钥]')
    .replace(/\b(?:ghp|gho|ghu|ghs|github_pat)_[A-Za-z0-9_]{12,}\b/g, '[已隐藏令牌]')
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, '[已隐藏密钥]')
    .replace(/\bxox[baprs]-[A-Za-z0-9-]{12,}\b/g, '[已隐藏令牌]')
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [已隐藏令牌]')
    .replace(/\b(https?:\/\/)[^/\s:@]+:[^/\s@]+@/gi, '$1[已隐藏凭据]@')
    .replace(/([?&](?:token|key|api[_-]?key|access[_-]?token|password|passwd|pwd|secret|sig|signature)=)[^&\s]+/gi, '[已隐藏凭据]')
    .replace(/\b(access[_-]?token|refresh[_-]?token|api[_-]?key|apikey|auth[_-]?token|authorization|password|passwd|pwd|secret|secret[_-]?key|client[_-]?secret|token|cookie|private[_-]?key)\b\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi, '[已隐藏凭据]')
    .replace(/(^|\s)(?:--?password|--?token|--?api-key|--?secret)\s+\S+/gi, '$1[已隐藏参数]')
    .replace(/(密码|口令|私钥|密钥|访问令牌|凭据|银行卡号|信用卡号|卡号)\s*(?:是|为|:|：|=)\s*[^\s，。,;；]+/g, '[已隐藏凭据]')
    .replace(/((?:密码|口令|私钥|密钥|令牌|凭据)\s*=\s*)["']?[^\s;"']+["']?/g, '[已隐藏凭据]')
    .replace(/\b(?:\d[ -]?){13,19}\b/g, '[已隐藏号码]')
    .replace(/\b[A-Za-z0-9+/]{40,}={0,2}\b/g, '[已隐藏长令牌]')
  text = compact(text, max)
  return containsSecret(text) ? '[已隐藏敏感内容]' : text
}

function parseArguments(raw) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw
  if (typeof raw !== 'string') return {}
  try {
    const value = JSON.parse(raw)
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  } catch { return {} }
}

function setLine(value, max = 170) {
  return sanitizeExcerpt(value, max)
}

/** Build a short, privacy-bounded label for one attempted path. */
export function describeCall(rawName, rawArgs, cwd = '') {
  let tool = compact(rawName || 'unknown', 60).replace(/[^\w.:/\-]/g, '_') || 'unknown'
  const args = typeof rawArgs === 'string' ? parseArguments(rawArgs) : (rawArgs && typeof rawArgs === 'object' ? rawArgs : {})
  const pick = (...keys) => {
    for (const key of keys) if (typeof args[key] === 'string' && args[key].trim()) return args[key]
    return ''
  }
  let path = ''
  const lower = tool.toLowerCase()
  const command = pick('command', 'cmd', 'script', 'code')
  if (command) path = `$ ${compact(command, 170)}`
  else if (lower.includes('apply_patch') || typeof args.input === 'string' && args.input.includes('*** Begin Patch')) {
    const patch = typeof args.input === 'string' ? args.input : ''
    const files = [...patch.matchAll(/^\*\*\* (?:Add|Update|Delete|Move to) File: (.+)$/gm)].map((m) => compact(m[1], 60))
    path = files.length ? `apply_patch（${files.length} 个文件：${[...new Set(files)].slice(0, 3).join('、')}）` : 'apply_patch（修改工作区文件）'
  } else {
    const file = pick('file_path', 'path', 'cwd', 'workspace')
    const pattern = pick('pattern', 'query', 'text', 'url', 'task', 'description', 'tool_name', 'name', 'action')
    if (file && pattern) path = `${compact(pattern, 80)} → ${compact(file, 90)}`
    else if (file) path = `${tool} ${compact(file, 100)}`
    else if (pattern) path = `${tool} ${compact(pattern, 120)}`
    else if (Object.keys(args).length > 0) path = `${tool}（${Object.keys(args).slice(0, 4).join('、')}）`
    else path = tool
  }
  path = setLine(path, 190) || tool
  // Raw arguments are hashed only. They are never persisted or used in content.
  let raw = ''
  try { raw = JSON.stringify(args) } catch { raw = String(rawArgs || '') }
  let intentKind = 'target'
  let intentKey = ''
  if (command) {
    intentKind = 'shell'
    intentKey = hashKey(tool + '\n' + compact(command, 4000).toLowerCase())
  } else if (path.startsWith('apply_patch（')) {
    intentKind = 'patch'
    intentKey = hashKey(tool + '\n' + path)
  }
  return { tool, path, pathKey: hashKey(tool + '\n' + raw), intentKind, intentKey }
}

/**
 * Decide if a later successful call is plausibly about the same task as the
 * failure. A shared tool alone is far too broad (e.g. every shell command).
 * Shell attempts must share command tokens or a near-spelling; corrected
 * patches must target the same file set. Unclear cases stay intervening.
 */
export function isRelatedAttempt(previous, next) {
  if (!previous || !next || previous.tool !== next.tool) return false
  if (previous.pathKey === next.pathKey) return true
  if (previous.intentKind === 'shell' && next.intentKind === 'shell') {
    if (previous.intentKey && previous.intentKey === next.intentKey) return true
    const { shared, fuzzy, jaccard, containment, small } = intentOverlap(previous.path, next.path)
    // A misspelled single script (npm run biuld → pnpm run build) is a strong
    // near-match. Otherwise require either several shared goal tokens or a
    // single shared script name contained in a slightly more specific command.
    if (small === 1 && shared === 1 && (fuzzy === 1 || containment >= 0.75)) return true
    if (shared === 1 && fuzzy === 1 && small <= 3) return true
    return shared >= 2 && (jaccard >= 0.15 || (containment >= 0.75 && small <= 2))
  }
  if (previous.intentKind === 'patch' && next.intentKind === 'patch') {
    return Boolean(previous.intentKey) && previous.intentKey === next.intentKey
  }
  return false
}

/** Extract only text blocks from a tool message; images/attachments are ignored. */
export function resultText(message) {
  const content = message?.content
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.filter((block) => block && (block.type === 'text' || typeof block.text === 'string'))
    .map((block) => String(block.text || '')).filter(Boolean).join('\n')
}

export function isFailureResult(message) {
  if (message?.isError === true) return true
  const text = resultText(message)
  // DSH may mark a completed tool envelope as isError:false even when its
  // command exited non-zero. The process status is the authoritative failure
  // evidence here, regardless of the envelope flag.
  if (/\[exit code: [1-9]\d*\]\s*$/.test(text)) return true
  if (message?.isError === false) return false
  return /^\s*(?:Error:|(?:TypeError|ReferenceError|SyntaxError|RangeError):|Error executing)/m.test(text)
}

function firstLine(text) {
  return String(text || '').split(/\r?\n/).map((line) => line.trim()).find(Boolean) || ''
}

function failureSymptom(text) {
  const line = firstLine(text) || '工具返回失败（没有可读的错误文本）'
  return setLine(line, 180) || '工具返回失败'
}

function signatureFor(tool, symptom) {
  const normalized = symptom.normalize('NFKC').toLowerCase()
    .replace(/[0-9a-f]{8}-[0-9a-f-]{20,}/g, '<id>')
    .replace(/\b0x[0-9a-f]+\b/g, '<hex>')
    .replace(/\b[0-9a-f]{12,}\b/g, '<hex>')
    .replace(/\d+/g, '<n>')
    .replace(/\s+/g, ' ').trim().slice(0, 180)
  return hashKey(tool + '\n' + normalized)
}

function evidenceEntry(event, kind, now) {
  return {
    kind, session_id: String(event.sessionId || '').slice(0, 100), turn: Number(event.turn) || 0,
    step: Number(event.step) || 0, call_id: String(event.callId || '').slice(0, 100), at: now,
    excerpt: event.excerpt || '',
  }
}

export function appendEvidence(experience, entry) {
  const evidence = Array.isArray(experience.evidence) ? experience.evidence : []
  if (evidence.some((item) => item.call_id && item.call_id === entry.call_id && item.kind === entry.kind && item.session_id === entry.session_id)) return false
  experience.evidence = [...evidence, entry].slice(-MAX_EVIDENCE)
  return true
}

/** Ranking contribution; zero for ordinary memories. Never override manual user instructions. */
export function experienceAdjustment(memory) {
  const exp = memory?.experience
  if (!exp || !exp.outcome) return 0
  const confidence = Math.min(1, Math.max(0, Number(memory.confidence) || 0))
  const review = exp.review?.status || 'unreviewed'
  if (review === 'invalid') return 0
  if (exp.outcome === 'failed') return exp.avoid === false ? -0.12 * confidence : -1.35 * confidence
  if (exp.outcome === 'flaky') return -0.15 * confidence
  if (exp.outcome === 'succeeded') {
    const count = Math.max(1, Number(exp.success_count) || 1)
    let value = (0.9 + Math.min(1.6, Math.log2(1 + count) * 0.35)) * (0.55 + 0.45 * confidence)
    if (exp.relation === 'alternative') value += 0.25
    if (exp.relation === 'retry_same_path') value *= 0.55
    if (review === 'confirmed') value += 0.5
    return value
  }
  return 0
}

export function isStaleExperience(memory, now = Date.now(), staleDays = EXPERIENCE_STALE_AFTER_DAYS) {
  const exp = memory?.experience
  if (!exp?.outcome || !memory?.status || !['active', 'pending'].includes(memory.status)) return false
  const verified = Math.max(Number(exp.last_verified_at) || 0, Number(exp.last_observed_at) || 0, Number(exp.first_seen_at) || 0)
  return now - verified >= staleDays * 86_400_000
}

export class ExperienceTracker {
  constructor(store, options = {}) {
    this.store = store
    this.activate = options.activate !== false
    this.now = options.now || Date.now
    this.staleAfterDays = options.staleAfterDays || EXPERIENCE_STALE_AFTER_DAYS
    this.maxEvidence = Math.min(20, Math.max(2, Number(options.maxEvidence) || MAX_EVIDENCE))
    this.sessions = new Map()
  }

  sessionState(sessionId) {
    if (this.sessions.has(sessionId)) return this.sessions.get(sessionId)
    if (this.sessions.size >= MAX_TRACKED_SESSIONS) this.sessions.delete(this.sessions.keys().next().value)
    const state = { calls: new Map(), pending: null }
    this.sessions.set(sessionId, state)
    return state
  }

  /** Observe a committed session event. Returns the storage outcome for tests/diagnostics. */
  handle(session, event) {
    const sessionId = session?.id ? String(session.id) : ''
    if (!sessionId || session?.header?.origin === 'subagent') return null
    if (!event || (event.type !== 'tool/call' && event.type !== 'tool/result')) return null
    const data = event.data && typeof event.data === 'object' ? event.data : {}
    const state = this.sessionState(sessionId)
    if (event.type === 'tool/call') {
      const callId = String(data.callId || '')
      if (!callId) return null
      const call = describeCall(data.name, data.arguments, session.header?.cwd || '')
      state.calls.set(callId, { ...call, turn: Number(data.turn) || 0, step: Number(data.step) || 0 })
      while (state.calls.size > MAX_CALLS_PER_SESSION) state.calls.delete(state.calls.keys().next().value)
      return null
    }
    const message = data.message && typeof data.message === 'object' ? data.message : {}
    const callId = String(message.toolCallId || message.source?.callId || data.callId || '')
    const call = state.calls.get(callId)
    if (!call) return null
    state.calls.delete(callId)
    const now = Number(this.now()) || Date.now()
    const common = {
      tool: call.tool, path: call.path, pathKey: call.pathKey, callId,
      turn: Number(data.turn ?? message.turn) || call.turn, step: Number(data.step ?? message.step) || call.step,
      sessionId, cwd: session.header?.cwd || '', seq: Number(event.seq) || 0, activate: this.activate,
      maxEvidence: this.maxEvidence,
    }
    const text = resultText(message)
    if (isFailureResult(message)) {
      const symptom = failureSymptom(text)
      const result = this.store.recordExperience({
        ...common, phase: 'failure', symptom, problemKey: signatureFor(call.tool, symptom),
        excerpt: symptom, evidenceKind: 'failure',
      }, now)
      if (result?.memory?.experience?.type === 'failure') {
        state.pending = {
          tool: call.tool, path: call.path, pathKey: call.pathKey, intentKind: call.intentKind, intentKey: call.intentKey,
          problemKey: result.memory.experience.problemKey,
          failureId: result.memory.id, at: now, intervening: 0,
        }
      } else {
        state.pending = null
      }
      return result
    }
    const successExcerpt = sanitizeExcerpt(firstLine(text) || '工具返回成功', 160)
    const pending = state.pending
    if (pending && isRelatedAttempt(pending, call)) {
      state.pending = null
      if (now - pending.at <= MAX_PENDING_MS && pending.intervening <= MAX_PENDING_INTERVENING) {
        const samePath = pending.pathKey === call.pathKey
          || (pending.intentKind === 'shell' && call.intentKind === 'shell' && pending.intentKey === call.intentKey)
        return this.store.recordExperience({
          ...common, phase: 'recovery', problemKey: pending.problemKey, failureId: pending.failureId,
          relation: samePath ? 'retry_same_path' : 'alternative',
          excerpt: successExcerpt, evidenceKind: 'success',
        }, now)
      }
    } else if (pending) {
      pending.intervening += 1
      if (now - pending.at > MAX_PENDING_MS || pending.intervening > MAX_PENDING_INTERVENING) state.pending = null
    }
    // A known alternative can accrue further successful evidence without
    // requiring a fresh failure in this session.
    return this.store.observeSuccessfulPath({
      ...common, excerpt: successExcerpt, evidenceKind: 'success',
    }, now)
  }
}

export { MAX_EVIDENCE, evidenceEntry }
