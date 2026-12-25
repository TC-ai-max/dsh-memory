import { createHash } from 'node:crypto'

export const KINDS = ['preference', 'identity', 'fact', 'decision', 'procedure', 'episode']
export const SCOPES = ['global', 'workspace', 'session']
export const STATUSES = ['active', 'pending', 'archived', 'superseded']
export const MAX_CONTENT = 800
export const MAX_TAGS = 12
export const MAX_TAG_LENGTH = 32
export const MAX_SOURCE_NOTE = 300

export class MemoryError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'MemoryError'
    this.code = code
  }
}

export function fail(code, message) {
  throw new MemoryError(code, message)
}

export function normalizeContent(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()
}

export function contentHash(value) {
  return createHash('sha256').update(normalizeContent(value)).digest('hex')
}

export function normalizeWorkspace(value) {
  if (typeof value !== 'string') return ''
  let text = value.trim()
  if (!text) return ''
  text = text.replace(/\\/g, '/').replace(/\/{2,}/g, '/')
  if (/^[a-zA-Z]:\//.test(text)) text = text[0].toLowerCase() + text.slice(1)
  if (text.length > 3 && text.endsWith('/')) text = text.replace(/\/+$/, '')
  return text.toLowerCase()
}

export function cleanContent(value) {
  if (typeof value !== 'string') fail('invalid_content', 'content 必须是字符串。')
  let text = value.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  if (text.length < 2) fail('invalid_content', '记忆内容至少需要 2 个字符。')
  if (text.length > MAX_CONTENT) fail('content_too_long', `单条记忆最多 ${MAX_CONTENT} 个字符，请提炼为一条原子事实。`)
  if (containsSecret(text)) fail('secret_blocked', '检测到疑似密钥、口令或支付信息，已拒绝保存。请勿将凭据写入记忆库。')
  return text
}

export function cleanNote(value) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') fail('invalid_note', 'source_note 必须是字符串。')
  const text = value.trim()
  if (text.length > MAX_SOURCE_NOTE) fail('note_too_long', `来源说明最多 ${MAX_SOURCE_NOTE} 个字符。`)
  return text
}

export function cleanTags(value) {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) fail('invalid_tags', 'tags 必须是字符串数组。')
  const result = []
  for (const item of value) {
    if (typeof item !== 'string') fail('invalid_tags', 'tags 必须是字符串数组。')
    const tag = item.normalize('NFKC').trim().replace(/^#+/, '').replace(/\s+/g, ' ').toLowerCase()
    if (!tag) continue
    if (tag.length > MAX_TAG_LENGTH) fail('tag_too_long', `单个标签最多 ${MAX_TAG_LENGTH} 个字符。`)
    if (!result.includes(tag)) result.push(tag)
  }
  if (result.length > MAX_TAGS) fail('too_many_tags', `每条记忆最多 ${MAX_TAGS} 个标签。`)
  return result
}

export function cleanKind(value, fallback = 'fact') {
  if (value === undefined || value === null || value === '') return fallback
  if (!KINDS.includes(value)) fail('invalid_kind', `未知的记忆类型：${String(value)}。`)
  return value
}

export function cleanImportance(value, fallback = 3) {
  if (value === undefined || value === null) return fallback
  const number = Number(value)
  if (!Number.isInteger(number) || number < 1 || number > 5) fail('invalid_importance', 'importance 必须是 1–5 的整数。')
  return number
}

export function cleanConfidence(value, fallback = 0.9) {
  if (value === undefined || value === null) return fallback
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0 || number > 1) fail('invalid_confidence', 'confidence 必须在 0 到 1 之间。')
  return number
}

export function cleanScope(value, fallback = 'global') {
  if (value === undefined || value === null || value === '') return fallback
  if (!SCOPES.includes(value)) fail('invalid_scope', `未知的作用域：${String(value)}。`)
  return value
}

export function cleanId(value) {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) fail('invalid_id', 'id 必须是正整数。')
  return id
}

export function cleanLimit(value, fallback = 10, max = 100) {
  if (value === undefined || value === null) return fallback
  const number = Number(value)
  if (!Number.isInteger(number) || number < 1) fail('invalid_limit', 'limit 必须是正整数。')
  return Math.min(number, max)
}

export function containsSecret(text) {
  const patterns = [
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/i,
    /\b(?:sk|rk)-(?:proj-|ant-)?[A-Za-z0-9_-]{16,}\b/,
    /\b(?:ghp|gho|ghu|ghs|github_pat)_[A-Za-z0-9_]{16,}\b/,
    /\bAKIA[0-9A-Z]{16}\b/,
    /\bxox[baprs]-[A-Za-z0-9-]{12,}\b/,
    /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
    /(?:password|passwd|pwd|api[\s_-]?key|apikey|access[\s_-]?token|auth[\s_-]?token|secret[\s_-]?key|密码|口令|私钥|密钥|访问令牌|凭据)\s*(?:是|为|:|：|=)\s*[^\s，。,;；]{4,}/i,
    /(?:银行卡号|信用卡号|卡号|card\s*number|credit\s*card)\s*(?:是|为|:|：|=)?\s*\d[\d -]{11,}\d/i,
    /\b(?:\d[ -]?){13,19}\b/,
  ]
  return patterns.some((pattern) => pattern.test(text))
}

export function clampNumber(value, min, max, fallback) {
  const number = Number(value)
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback
}

export function isoTime(ms) {
  return new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + 'Z'
}
