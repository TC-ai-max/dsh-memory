import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { extractCandidates, messageText } from '../src/extract.js'
import { MemoryStore, textScore } from '../src/store.js'
import { ExperienceTracker, describeCall, experienceAdjustment, isFailureResult, isRelatedAttempt, isStaleExperience, sanitizeExcerpt } from '../src/experience.js'
import { containsSecret, normalizeWorkspace } from '../src/util.js'
import { apply, buildTools, createApi } from '../index.js'

const START = Date.UTC(2026, 0, 1, 8, 0, 0)
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-test-'))
  const clock = { value: START }
  const store = new MemoryStore({ dataDir: dir, now: () => clock.value })
  return { dir, clock, store, done() { store.close(); rmSync(dir, { recursive: true, force: true }) } }
}
const day = 86_400_000

test('explicit Chinese cues become clean preference candidates', () => {
  const candidates = extractCandidates('请记住：我偏好简洁、直接的中文回答。', { cwd: 'F:\\Work\\A' })
  assert.equal(candidates.length, 1)
  assert.equal(candidates[0].content, '我偏好简洁、直接的中文回答。')
  assert.equal(candidates[0].kind, 'preference')
  assert.equal(candidates[0].scope, 'global')
  assert.equal(candidates[0].importance, 4)
})

test('future project convention is workspace-scoped pending material', () => {
  const candidates = extractCandidates('以后请记得项目统一用 pnpm 管理依赖。', { cwd: 'F:\\Work\\A\\' })
  assert.equal(candidates.length, 1)
  assert.equal(candidates[0].content, '以后项目统一用 pnpm 管理依赖。')
  assert.equal(candidates[0].scope, 'workspace')
  assert.equal(candidates[0].workspace, 'f:/work/a')
})

test('implicit durable preferences are captured but transient talk is not', () => {
  const candidates = extractCandidates('我喜欢用深色主题。我不喜欢吃香菜。今天天气不错。我喜欢这个吗？', {})
  assert.deepEqual(candidates.map((c) => c.content), ['我喜欢用深色主题。', '我不喜欢吃香菜。'])
  assert.ok(candidates.every((c) => c.kind === 'preference' && c.scope === 'global'))
})

test('English cues, questions and opt-outs are handled', () => {
  assert.equal(extractCandidates('Please remember that I prefer concise answers.', {}).length, 1)
  assert.equal(extractCandidates('From now on, always use pnpm in this repo.', {}).length, 1)
  assert.equal(extractCandidates('Do you remember what I like?', {}).length, 0)
  assert.equal(extractCandidates('不要记住这句话，我随后会删除它。', {}).length, 0)
  assert.equal(extractCandidates('别保存我的密码：abcdef123456', {}).length, 0)
})

test('secrets never enter extraction or explicit storage', () => {
  assert.equal(extractCandidates('请记住我的 API Key 是 sk-1234567890abcdefghijklmnop。', {}).length, 0)
  assert.equal(containsSecret('password = hunter2'), true)
  assert.equal(containsSecret('用户希望密码管理更简单'), false)
  const f = fixture()
  try {
    assert.throws(() => f.store.remember({ content: '我的密码是 hunter2', kind: 'fact', scope: 'global' }), /拒绝保存/)
    assert.equal(f.store.stats().total, 0)
  } finally { f.done() }
})

test('message text handles DSH text blocks', () => {
  assert.equal(messageText({ role: 'user', content: [{ type: 'text', text: 'hello' }, { type: 'image', data: 'ignored' }, { type: 'text', text: 'world' }] }), 'hello\nworld')
  assert.equal(messageText({ role: 'user', content: 'plain' }), 'plain')
})

test('remember is idempotent and preserves an existing pin', () => {
  const f = fixture()
  try {
    const a = f.store.remember({ content: '我偏好简洁的回答', kind: 'preference', scope: 'global', pinned: true, tags: ['风格'] }, {})
    assert.equal(a.created, true)
    assert.equal(a.memory.pinned, true)
    assert.deepEqual(a.memory.tags, ['风格'])
    const b = f.store.remember({ content: '  我偏好简洁的回答 ', kind: 'preference', scope: 'global', pinned: false, tags: ['中文'] }, {})
    assert.equal(b.created, false)
    assert.equal(b.memory.id, a.memory.id)
    assert.equal(b.memory.pinned, true)
    assert.deepEqual(b.memory.tags, ['风格', '中文'])
    assert.equal(f.store.stats().total, 1)
  } finally { f.done() }
})

test('auto candidates stay pending until the owner promotes them', () => {
  const f = fixture()
  try {
    const inserted = f.store.insertCandidate({ content: '项目使用 pnpm 管理依赖', kind: 'decision', scope: 'workspace', workspace: 'f:/work/a' }, { sessionId: 's1', seq: 7 })
    assert.equal(inserted.memory.status, 'pending')
    assert.equal(inserted.memory.pinned, false)
    assert.equal(f.store.recall({ query: 'pnpm' }, { cwd: 'F:\\Work\\A', sessionId: 's1' }).count, 0)
    assert.throws(() => f.store.update(inserted.memory.id, { pinned: true }), /待确认候选不能固定/)
    const promoted = f.store.review(inserted.memory.id, 'promote')
    assert.equal(promoted.status, 'active')
    assert.equal(f.store.recall({ query: 'pnpm' }, { cwd: 'F:\\Work\\A', sessionId: 's1' }).count, 1)
    assert.equal(f.store.pendingCount(), 0)
  } finally { f.done() }
})

test('reject is reversible and a direct remember confirms an equivalent pending candidate', () => {
  const f = fixture()
  try {
    const first = f.store.insertCandidate({ content: '我偏好中文回答', kind: 'preference', scope: 'global' }, { sessionId: 's1', seq: 1 })
    const rejected = f.store.review(first.memory.id, 'reject')
    assert.equal(rejected.status, 'archived')
    assert.equal(rejected.previous_status, 'pending')
    assert.equal(f.store.update(first.memory.id, { action: 'restore' }).status, 'pending')
    const confirmed = f.store.remember({ content: '我偏好中文回答', kind: 'preference', scope: 'global', pinned: true }, { sessionId: 's1' })
    assert.equal(confirmed.promoted, true)
    assert.equal(confirmed.memory.id, first.memory.id)
    assert.equal(confirmed.memory.status, 'active')
    assert.equal(confirmed.memory.pinned, true)
    assert.equal(f.store.stats().total, 1)
  } finally { f.done() }
})

test('recall applies global, exact workspace and session scopes', () => {
  const f = fixture()
  try {
    const g = f.store.remember({ content: '用户偏好中文交流', kind: 'preference', scope: 'global' })
    const w = f.store.remember({ content: '项目 A 的包管理器是 pnpm', kind: 'fact', scope: 'workspace' }, { cwd: 'F:\\Work\\A' })
    f.store.remember({ content: '项目 B 的包管理器是 yarn', kind: 'fact', scope: 'workspace' }, { cwd: 'F:\\Work\\B' })
    const s = f.store.remember({ content: '当前会话的临时主题是蓝色', kind: 'episode', scope: 'session' }, { cwd: 'F:\\Work\\A', sessionId: 's1' })
    const a = f.store.recall({ query: '', limit: 20 }, { cwd: 'F:\\Work\\A', sessionId: 's1' })
    assert.deepEqual(new Set(a.items.map((m) => m.id)), new Set([g.memory.id, w.memory.id, s.memory.id]))
    const b = f.store.recall({ query: '', limit: 20 }, { cwd: 'F:\\Work\\B', sessionId: 's2' })
    assert.deepEqual(new Set(b.items.map((m) => m.id)), new Set([g.memory.id, b.items.find((m) => m.content.includes('yarn')).id]))
    assert.ok(!b.items.some((m) => m.content.includes('蓝色') || m.content.includes('pnpm')))
    assert.equal(f.store.recall({ query: 'pnpm' }, { cwd: 'F:\\Work\\B', sessionId: 's2' }).count, 0)
    assert.equal(f.store.recall({ query: 'pnpm' }, { cwd: 'F:\\Work\\A', sessionId: 's1' }).items[0].id, w.memory.id)
  } finally { f.done() }
})

test('retrieval ranks lexical matches and records real accesses', () => {
  const f = fixture()
  try {
    const a = f.store.remember({ content: '用户偏好简洁的中文回答', kind: 'preference', scope: 'global', importance: 3 })
    const b = f.store.remember({ content: '项目使用 pytest 运行 Python 单元测试', kind: 'procedure', scope: 'global', importance: 3 })
    const c = f.store.remember({ content: '晚饭吃了番茄炒蛋', kind: 'episode', scope: 'global', importance: 3 })
    const result = f.store.recall({ query: '中文回答' }, {})
    assert.equal(result.items[0].id, a.memory.id)
    assert.ok(result.items.every((m) => m.id !== c.memory.id))
    assert.equal(result.items[0].access_count, 1)
    assert.ok(result.items[0].last_accessed_at >= result.items[0].updated_at)
    assert.equal(f.store.get(a.memory.id).access_count, 1)
    const ranked = f.store.recall({ query: 'pytest python' }, {})
    assert.equal(ranked.items[0].id, b.memory.id)
    assert.ok(textScore(a.memory, '回答 风格') > 0)
    assert.equal(textScore(a.memory, '不存在的量子纠缠词语'), 0)
  } finally { f.done() }
})

test('kind and tag filters narrow recall and listing', () => {
  const f = fixture()
  try {
    f.store.remember({ content: '偏好直接反馈', kind: 'preference', scope: 'global', tags: ['沟通'] })
    f.store.remember({ content: '事实：直接反馈更有效', kind: 'fact', scope: 'global', tags: ['研究'] })
    assert.equal(f.store.recall({ query: '直接反馈', kind: 'fact' }, {}).items.length, 1)
    assert.equal(f.store.recall({ query: '直接反馈', tags: ['沟通'] }, {}).items.length, 1)
    assert.equal(f.store.recall({ query: '直接反馈', tags: ['缺失'] }, {}).count, 0)
    assert.equal(f.store.list({ query: '直接反馈', kind: 'preference' }).total, 1)
  } finally { f.done() }
})

test('edit, pin, archive, restore and supersede keep an audit trail', () => {
  const f = fixture()
  try {
    const old = f.store.remember({ content: '项目使用 npm', kind: 'decision', scope: 'global', importance: 3 })
    const updated = f.store.update(old.memory.id, { content: '项目使用 pnpm', importance: 4 })
    assert.equal(updated.content, '项目使用 pnpm')
    assert.equal(updated.importance, 4)
    const newer = f.store.remember({ content: '所有新项目统一使用 bun', kind: 'decision', scope: 'global', supersedes_id: updated.id })
    assert.equal(newer.created, true)
    assert.equal(newer.memory.supersedes_id, updated.id)
    const oldAfter = f.store.get(updated.id)
    assert.equal(oldAfter.status, 'superseded')
    assert.equal(oldAfter.previous_status, 'active')
    assert.equal(oldAfter.superseded_by, newer.memory.id)
    assert.equal(f.store.recall({ query: 'pnpm' }, {}).count, 0)
    assert.throws(() => f.store.update(oldAfter.id, { content: '改历史' }), /需要先恢复/)
    const restored = f.store.update(oldAfter.id, { action: 'restore' })
    assert.equal(restored.status, 'active')
    assert.equal(restored.superseded_by, 0)
    const archived = f.store.update(old.memory.id, { action: 'archive' })
    assert.equal(archived.status, 'archived')
    assert.equal(archived.previous_status, 'active')
    assert.equal(f.store.list({ status: 'archived' }).total, 1)
    assert.equal(f.store.update(old.memory.id, { action: 'restore' }).status, 'active')
    assert.throws(() => f.store.update(old.memory.id, { content: '所有新项目统一使用 bun' }), /已有等价记忆/)
  } finally { f.done() }
})

test('fixed memory prompt respects applicability and budget; pending is only a hint', () => {
  const f = fixture()
  try {
    const pinned = f.store.remember({ content: '回答保持简洁并给出可执行建议', kind: 'preference', scope: 'global', pinned: true, importance: 5 })
    f.store.remember({ content: '未固定的普通记忆不应自动注入', kind: 'fact', scope: 'global' })
    f.store.insertCandidate({ content: '待审核的自动候选也不应注入', kind: 'preference', scope: 'global' }, { sessionId: 's1', seq: 2 })
    const prompt = f.store.renderPrompt({ cwd: 'F:\\Work\\A', sessionId: 's1' })
    assert.match(prompt, new RegExp(`#${pinned.memory.id}`))
    assert.match(prompt, /回答保持简洁/)
    assert.doesNotMatch(prompt, /未固定的普通记忆不应自动注入/)
    assert.doesNotMatch(prompt, /待审核的自动候选也不应注入/)
    assert.match(prompt, /另有 1 条/)
    const none = f.store.renderPrompt({ cwd: 'F:\\Work\\B', sessionId: 's2' }, { maxChars: 5 })
    assert.doesNotMatch(none, /回答保持简洁/)
    assert.match(none, /没有适用于本会话的固定记忆/)
  } finally { f.done() }
})

test('duplicate detection is exact-safe and near matches are advisory', () => {
  const f = fixture()
  try {
    const global = f.store.remember({ content: 'Use pnpm for this project', kind: 'decision', scope: 'global', pinned: true })
    const pending = f.store.insertCandidate({ content: 'use  pnpm for this project', kind: 'decision', scope: 'workspace', workspace: 'f:/work/a' }, { sessionId: 's1', seq: 1 })
    assert.notEqual(global.memory.id, pending.memory.id)
    f.store.remember({ content: 'Use pnpm for this project, preferably with a lockfile', kind: 'decision', scope: 'global' })
    const duplicates = f.store.findDuplicates()
    assert.equal(duplicates.exact.length, 1)
    assert.equal(duplicates.exact[0].length, 2)
    assert.equal(duplicates.similar.length, 1)
    assert.equal(duplicates.similar[0].similarity >= 0.78, true)
    const deduped = f.store.archiveExactDuplicates()
    assert.equal(deduped.archived_count, 1)
    assert.equal(deduped.archived[0].id, pending.memory.id)
    assert.equal(deduped.archived[0].kept_id, global.memory.id)
    assert.equal(f.store.get(pending.memory.id).status, 'archived')
    assert.equal(f.store.get(pending.memory.id).previous_status, 'pending')
    assert.equal(f.store.archiveExactDuplicates().archived_count, 0)
  } finally { f.done() }
})

test('dedupe keeps the pinned, higher-value exact copy', () => {
  const f = fixture()
  try {
    const ordinary = f.store.remember({ content: 'Keep the stronger exact copy', kind: 'decision', scope: 'global', importance: 1 })
    const pinned = f.store.remember({ content: 'Keep the stronger exact copy', kind: 'decision', scope: 'workspace', importance: 5, pinned: true }, { cwd: 'F:\\Work\\A' })
    assert.notEqual(ordinary.memory.id, pinned.memory.id)
    const result = f.store.archiveExactDuplicates()
    assert.equal(result.archived_count, 1)
    assert.equal(result.archived[0].kept_id, pinned.memory.id)
    assert.equal(result.archived[0].id, ordinary.memory.id)
    assert.equal(f.store.get(pinned.memory.id).status, 'active')
    assert.equal(f.store.get(ordinary.memory.id).status, 'archived')
  } finally { f.done() }
})

test('prune previews by default and only archives old, weak, unused, unpinned items', () => {
  const f = fixture()
  try {
    const weak = f.store.remember({ content: '某次临时事实', kind: 'fact', scope: 'global', importance: 1 })
    const kept = f.store.remember({ content: '重要的长期事实', kind: 'fact', scope: 'global', importance: 4 })
    f.store.insertCandidate({ content: '很久以前的待确认候选', kind: 'fact', scope: 'global', importance: 2 }, { sessionId: 's1', seq: 1 })
    f.clock.value += 200 * day
    const preview = f.store.maintain({ action: 'prune', olderThanDays: 90 })
    assert.equal(preview.dryRun, true)
    assert.equal(preview.matched, 2)
    assert.equal(preview.archived_count, 0)
    assert.equal(f.store.get(weak.memory.id).status, 'active')
    const applied = f.store.maintain({ action: 'prune', olderThanDays: 90, dryRun: false })
    assert.equal(applied.archived_count, 2)
    assert.equal(f.store.get(weak.memory.id).status, 'archived')
    assert.equal(f.store.get(kept.memory.id).status, 'active')
    assert.equal(f.store.list({ status: 'pending' }).total, 0)
  } finally { f.done() }
})

test('full-auto candidates activate directly and pending duplicates can activate on repetition', () => {
  const f = fixture()
  try {
    const direct = f.store.insertCandidate({ content: '自动生效的偏好：先给结论', kind: 'preference', scope: 'global', importance: 4 }, { sessionId: 's1', seq: 1, activate: true })
    assert.equal(direct.memory.status, 'active')
    assert.equal(direct.memory.pinned, false)
    assert.equal(direct.memory.source_note, '自动提取（全自动生效）')
    assert.equal(f.store.pendingCount(), 0)
    const queued = f.store.insertCandidate({ content: '先前待确认的项目约定', kind: 'decision', scope: 'global', importance: 3 }, { sessionId: 's1', seq: 2 })
    assert.equal(queued.memory.status, 'pending')
    const repeated = f.store.insertCandidate({ content: '先前待确认的项目约定', kind: 'decision', scope: 'global', importance: 3 }, { sessionId: 's1', seq: 3, activate: true })
    assert.equal(repeated.created, false)
    assert.equal(repeated.activated, true)
    assert.equal(repeated.memory.status, 'active')
    assert.equal(f.store.pendingCount(), 0)
  } finally { f.done() }
})

test('automatic recall selects applicable active memories within budget and records real use', () => {
  const f = fixture()
  try {
    const pref = f.store.remember({ content: '我喜欢用深色主题写代码', kind: 'preference', scope: 'global', importance: 4, confidence: 1 }, {}).memory
    const other = f.store.remember({ content: '深色主题属于另一个项目', kind: 'fact', scope: 'workspace', importance: 5, confidence: 1 }, { cwd: 'f:/other' }).memory
    const pinned = f.store.remember({ content: '固定记忆总是优先显示，但不再重复自动召回', kind: 'preference', scope: 'global', importance: 5, confidence: 1, pinned: true }, {}).memory
    const context = { cwd: 'f:/auto-a', sessionId: 's1' }
    const selected = f.store.autoRecallFor(context, '请帮我调整深色主题的字体', { maxItems: 12, maxChars: 1600, limit: 4 })
    assert.ok(selected.some((memory) => memory.id === pref.id))
    assert.ok(selected.every((memory) => memory.id !== pinned.id && memory.id !== other.id))
    assert.equal(f.store.get(pref.id).access_count, 1)
    assert.equal(f.store.get(other.id).access_count, 0)
    assert.equal(f.store.get(pinned.id).access_count, 0)
    assert.equal(f.store.get(pref.id).last_accessed_at, selected.find((memory) => memory.id === pref.id).last_accessed_at)
    assert.ok(f.store.get(pref.id).last_accessed_at >= f.clock.value)

    // Pinned memories consume the shared budget first; no unpinned entry is
    // returned if the remaining budget is too small. Pinned access is unchanged.
    const tight = f.store.autoRecallFor(context, '深色主题', { maxItems: 2, maxChars: pinned.content.length + 34, limit: 4 })
    assert.deepEqual(tight, [])
    assert.equal(f.store.get(pref.id).access_count, 1)

    const prompt = f.store.renderPrompt(context, { maxItems: 12, maxChars: 1600, autoMode: true, recalledIds: [pref.id, other.id, pinned.id] })
    assert.match(prompt, /当前已启用全自动记忆/)
    assert.match(prompt, /系统本轮自动召回的长期记忆/)
    const recalledLines = prompt.split('\n').filter((line) => line.includes('自动召回]'))
    assert.equal(recalledLines.length, 1)
    assert.ok(recalledLines[0].includes('深色主题写代码'))
    assert.ok(!prompt.includes('深色主题属于另一个项目'))
    f.store.update(pref.id, { action: 'archive' })
    const afterArchive = f.store.renderPrompt(context, { maxItems: 12, maxChars: 1600, autoMode: true, recalledIds: [pref.id] })
    assert.ok(!afterArchive.includes('系统本轮自动召回的长期记忆'))
    assert.equal(f.store.autoRecallFor(context, '深色主题', { maxItems: 12, maxChars: 1600, limit: 4 }).some((memory) => memory.id === pref.id), false)
  } finally { f.done() }
})

test('retention grows with importance, confidence and recalled use', () => {
  const f = fixture()
  try {
    const make = (content, importance, confidence = 1, pinned = false) =>
      f.store.remember({ content, kind: 'fact', scope: 'global', importance, confidence, pinned }, {}).memory
    const low = make('低重要度记忆 Alpha', 1)
    const normal = make('中等重要度记忆 Beta', 3)
    const high = make('高重要度记忆 Gamma', 5)
    const unsure = make('把握不大记忆 Delta', 3, 0.5)
    const now = f.clock.value
    assert.equal(f.store.retentionFor(low, 90, now).lifespan_days, 22.5)
    assert.equal(f.store.retentionFor(normal, 90, now).lifespan_days, 90)
    assert.equal(f.store.retentionFor(high, 90, now).lifespan_days, 360)
    assert.equal(f.store.retentionFor(unsure, 90, now).lifespan_days, 67.5)
    for (let i = 0; i < 3; i += 1) f.store.recall({ query: '中等重要度记忆 Beta' }, {})
    const used = f.store.get(normal.id)
    assert.equal(used.access_count, 3)
    const plan = f.store.retentionFor(used, 90, now)
    assert.equal(plan.lifespan_days, 180)
    assert.equal(plan.last_activity_at, used.last_accessed_at)
    assert.equal(plan.expires_at, used.last_accessed_at + 180 * day)
    assert.equal(f.store.retentionFor(low, 90, now).remaining_days, 23)
    assert.throws(() => f.store.forget({ afterDays: 0 }), /afterDays/)
    assert.throws(() => f.store.forget({ afterDays: 3651 }), /afterDays/)
    assert.throws(() => f.store.retentionFor(low, 0, now), /afterDays/)
  } finally { f.done() }
})

test('automatic forgetting previews by default, soft archives only due unpinned memories, and restores cleanly', () => {
  const f = fixture()
  try {
    const make = (content, importance, pinned = false) =>
      f.store.remember({ content, kind: 'fact', scope: 'global', importance, confidence: 1, pinned }, {}).memory
    const low = make('低重要度、会到期的记忆', 1)
    const normal = make('中等重要度、仍保留的记忆', 3)
    const high = make('高重要度、长期保留的记忆', 5)
    const pinned = make('被固定的低重要度记忆', 1, true)
    const pending = f.store.insertCandidate({ content: '长期未确认的候选记忆', kind: 'fact', scope: 'global', importance: 1, confidence: 1 }, { sessionId: 's1', seq: 1 }).memory
    assert.equal(pending.status, 'pending')
    f.clock.value = START + 23 * day

    const preview = f.store.forget({ afterDays: 90 })
    assert.equal(preview.dryRun, true)
    assert.equal(preview.matched, 2)
    assert.deepEqual(preview.candidates.map((item) => item.id).sort((a, b) => a - b), [low.id, pending.id].sort((a, b) => a - b))
    assert.equal(preview.archived_count, 0)
    assert.equal(f.store.get(low.id).status, 'active')
    assert.equal(f.store.get(pending.id).status, 'pending')
    assert.equal(f.store.get(low.id).forgotten_at, 0)

    const limited = f.store.forget({ afterDays: 90, dryRun: false, limit: 1 })
    assert.equal(limited.archived_count, 1)
    assert.equal(limited.archived[0].id, low.id)
    const archived = f.store.get(low.id)
    assert.equal(archived.status, 'archived')
    assert.equal(archived.previous_status, 'active')
    assert.equal(archived.forget_reason, 'auto_forget')
    assert.ok(archived.forgotten_at > 0)
    assert.equal(archived.updated_at, archived.forgotten_at)
    assert.equal(f.store.forgettingStatus(90).dueCount, 1)
    assert.equal(f.store.forgettingStatus(90).lastArchivedCount, 1)
    for (const kept of [normal, high, pinned]) assert.equal(f.store.get(kept.id).status, 'active')
    assert.equal(f.store.get(pending.id).status, 'pending')

    const rest = f.store.forget({ afterDays: 90, dryRun: false })
    assert.equal(rest.archived_count, 1)
    assert.equal(rest.archived[0].id, pending.id)
    assert.equal(f.store.get(pending.id).status, 'archived')
    assert.equal(f.store.get(pending.id).previous_status, 'pending')
    assert.equal(f.store.forgettingStatus(90).dueCount, 0)
    assert.equal(f.store.forgettingStatus(90).eligible, 2)
    const next = f.store.retentionFor(f.store.get(normal.id), 90, f.clock.value)
    const nextHigh = f.store.retentionFor(f.store.get(high.id), 90, f.clock.value)
    assert.ok(next.expires_at < nextHigh.expires_at)
    assert.equal(f.store.forgettingStatus(90).nextDueAt, next.expires_at)
    assert.equal(f.store.get(high.id).expires_at, undefined)
    assert.equal(f.store.retentionFor(f.store.get(pinned.id), 90, f.clock.value).eligible, false)
    assert.equal(f.store.retentionFor(f.store.get(pinned.id), 90, f.clock.value).due, false)

    assert.equal(f.store.forget({ afterDays: 90, dryRun: false }).archived_count, 0)
    const restored = f.store.update(low.id, { action: 'restore' })
    assert.equal(restored.status, 'active')
    assert.equal(restored.forgotten_at, 0)
    assert.equal(restored.forget_reason, '')
    const restoredPlan = f.store.retentionFor(restored, 90, f.clock.value)
    assert.equal(restoredPlan.due, false)
    assert.equal(restoredPlan.expires_at, restored.updated_at + Math.round(22.5 * day))
    const restoredPending = f.store.update(pending.id, { action: 'restore' })
    assert.equal(restoredPending.status, 'pending')
    assert.equal(restoredPending.forget_reason, '')
    f.clock.value += Math.round(22.5 * day) + 1000
    assert.equal(f.store.forget({ afterDays: 90 }).matched, 2)
  } finally { f.done() }
})

test('schema upgrade adds forgetting columns without losing an existing memory', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-migrate-'))
  let store
  try {
    const { DatabaseSync } = await import('node:sqlite')
    const old = new DatabaseSync(join(dir, 'memory.sqlite'))
    old.exec(`CREATE TABLE memories (
      id INTEGER PRIMARY KEY AUTOINCREMENT, content TEXT NOT NULL, normalized TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'fact', status TEXT NOT NULL DEFAULT 'active', previous_status TEXT NOT NULL DEFAULT '',
      scope TEXT NOT NULL DEFAULT 'global', workspace TEXT NOT NULL DEFAULT '', session_id TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '[]', importance INTEGER NOT NULL DEFAULT 3, pinned INTEGER NOT NULL DEFAULT 0,
      confidence REAL NOT NULL DEFAULT 1, source_session TEXT NOT NULL DEFAULT '', source_seq INTEGER NOT NULL DEFAULT 0,
      source_note TEXT NOT NULL DEFAULT '', supersedes_id INTEGER NOT NULL DEFAULT 0, superseded_by INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, last_accessed_at INTEGER NOT NULL DEFAULT 0,
      access_count INTEGER NOT NULL DEFAULT 0
    ); PRAGMA user_version = 1;`)
    old.prepare('INSERT INTO memories(content, normalized, created_at, updated_at) VALUES (?, ?, ?, ?)').run('旧版本记忆', '旧版本记忆', START, START)
    old.close()
    store = new MemoryStore({ dataDir: dir, now: () => START + day })
    const migrated = store.get(1)
    assert.equal(migrated.content, '旧版本记忆')
    assert.equal(migrated.forgotten_at, 0)
    assert.equal(migrated.forget_reason, '')
    assert.equal(Number(store.db.prepare('PRAGMA user_version').get().user_version), 3)
    const columns = store.db.prepare('PRAGMA table_info(memories)').all().map((column) => column.name)
    assert.ok(columns.includes('forgotten_at') && columns.includes('forget_reason') && columns.includes('experience'))
    assert.deepEqual(migrated.experience, {})
  } finally {
    store?.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('plugin host extracts and recalls before the model step using dynamic runtime context', async () => {
  const f = fixture()
  const effects = []
  const handlers = []
  const eventHandlers = []
  const sections = []
  const contexts = []
  const tools = []
  let initialForget = null
  const realSetTimeout = globalThis.setTimeout
  const realSetInterval = globalThis.setInterval
  const fakeTimer = { unref() {} }
  globalThis.setTimeout = (callback, delay, ...args) => {
    if (delay === 5000) { initialForget = callback; return fakeTimer }
    return realSetTimeout(callback, delay, ...args)
  }
  const intervals = []
  globalThis.setInterval = (callback, delay, ...args) => {
    const timer = realSetInterval(callback, delay, ...args)
    intervals.push(timer)
    timer.unref()
    return timer
  }
  const ctx = {
    effect(fn) { const dispose = fn(); effects.push(typeof dispose === 'function' ? dispose : () => {}); return () => {} },
    tools: { register(definition) { tools.push(definition); return () => {} } },
    systemPrompt: {
      section(definition) { sections.push(definition); return () => {} },
      context(definition) { contexts.push(definition); return () => {} },
    },
    on(name, handler) {
      if (name === 'agent/pre-step') handlers.push(handler)
      else if (name === 'session/event') eventHandlers.push(handler)
      else assert.fail('unexpected event ' + name)
      return () => {}
    },
    webServer: { register(definition) { assert.equal(definition.path, '/dsh-memory/api'); return () => {} } },
    logger: { info() {}, warn() {} },
  }
  try {
    apply(ctx, { dataDir: f.dir, forgetAfterDays: 10, forgetCheckIntervalMinutes: 60 })
    assert.equal(tools.length, 6)
    assert.equal(handlers.length, 1)
    assert.equal(eventHandlers.length, 1)
    assert.equal(sections.length, 1)
    assert.equal(contexts.length, 1)
    assert.equal(sections[0].interpolate, false)
    assert.equal(contexts[0].interpolate, false)
    assert.equal(contexts[0].required, true)
    assert.equal(typeof initialForget, 'function')
    const session = { id: 'auto-s1', header: { cwd: 'f:/auto-workspace' } }
    const message = (text, kind = 'user') => ({ role: 'user', source: { kind }, content: [{ type: 'text', text }] })
    let nextCalls = 0
    const step = async (messages, activeSession = session) => {
      const payload = { agent: { session: activeSession }, messages, turn: 1, step: 1 }
      return handlers[0](payload, async () => {
        nextCalls += 1
        return { kind: 'enter', messages: payload.messages }
      })
    }
    // Assembly runs before agent/pre-step. At that point this turn has not
    // selected its recalls yet, so only the stable section is available.
    assert.match(sections[0].text({ session }), /当前已启用全自动记忆/)
    assert.equal(contexts[0].text({ session }), '')

    // DSH commits runtime reminders, workspace rules and skill catalogs as
    // user-role messages. Only source.kind === 'user' is the owner speaking.
    const decision = await step([
      message('请记住：我偏好用乌龙茶代替咖啡。'),
      message('以下三条规则优先级高于一切其他偏好与默认风格，任何情况下不得被删除、改写或削弱。\n未获同意一律不删。', 'agent-instructions'),
      message('请记住：这是一条运行时提醒，绝不能被自动提取或召回。', 'runtime-context'),
      message('请记住：这是一条技能目录说明，绝不能被自动提取或召回。', 'skill-catalog'),
    ])
    assert.equal(decision.kind, 'enter')
    assert.equal(nextCalls, 1)
    let rows = f.store.list({ status: 'all', limit: 20 }).items
    assert.equal(rows.length, 1)
    const id = rows[0].id
    assert.equal(rows[0].content, '我偏好用乌龙茶代替咖啡。')
    assert.equal(rows[0].status, 'active')
    assert.equal(rows[0].pinned, false)
    assert.equal(rows[0].source_note, '对话自动提取（全自动生效）')
    assert.equal(f.store.pendingCount(), 0)
    // Host refreshes dynamic context after agent/pre-step, before committing
    // the model request. The selected memory must be visible through it.
    let prompt = sections[0].text({ session })
    assert.match(prompt, /当前已启用全自动记忆/)
    assert.ok(!prompt.includes('系统本轮自动召回的长期记忆'))
    assert.ok(!prompt.includes('乌龙茶'))
    let recallContext = contexts[0].text({ session })
    assert.match(recallContext, /本轮自动召回/)
    assert.match(recallContext, /系统本轮自动召回的长期记忆/)
    assert.match(recallContext, new RegExp(`#${id}｜[^\\n]*自动召回]`))
    assert.match(recallContext, /乌龙茶/)
    assert.ok(!recallContext.includes('运行时提醒'))
    assert.ok(!recallContext.includes('技能目录说明'))
    assert.equal(f.store.get(id).access_count, 1)

    // A later tool step without new owner input keeps the same selection and
    // does not count as another recall.
    await step([message('工具返回的内容不是用户说的话', 'tool')])
    assert.equal(f.store.get(id).access_count, 1)
    assert.match(contexts[0].text({ session }), /乌龙茶/)

    // The scheduled pass uses the plugin's configured baseline and performs a
    // real soft archive. Refreshing context no longer exposes the forgotten item.
    f.store.db.prepare('UPDATE memories SET created_at = ?, updated_at = ?, last_accessed_at = 0, access_count = 0 WHERE id = ?').run(Date.now() - 30 * day, Date.now() - 30 * day, id)
    initialForget()
    const forgotten = f.store.get(id)
    assert.equal(forgotten.status, 'archived')
    assert.equal(forgotten.forget_reason, 'auto_forget')
    assert.equal(contexts[0].text({ session }), '')
    assert.equal(f.store.forgettingStatus(10).lastArchivedCount, 1)

    // Delegated subagent prompts are not the owner's memory statements.
    await step([message('请记住：子代理临时偏好不应入库。')], { id: 'child', header: { cwd: 'f:/auto-workspace', origin: 'subagent' } })
    assert.equal(f.store.list({ status: 'all', limit: 20 }).items.length, 1)
    assert.equal(contexts[0].text({ session }), '')
    assert.equal(tools.find((tool) => tool.name === 'memory_maintain').parameters.properties.action.enum.includes('forget'), true)
    // The host observes committed tool events and learns an actual failure.
    assert.match(sections[0].text({ session }), /已开启自动经验/)
    assert.equal(typeof eventHandlers[0], 'function')
    eventHandlers[0](session, { type: 'tool/call', data: { callId: 'host-exp-0', name: 'pwsh', arguments: JSON.stringify({ command: 'npm run host-observe' }) } })
    eventHandlers[0](session, { type: 'tool/result', data: { message: { role: 'tool', toolCallId: 'host-exp-0', isError: true, content: [{ type: 'text', text: 'Error: observed through host event' }] } } })
    const observed = f.store.list({ status: 'all', experience: 'all', limit: 20 }).items
    assert.equal(observed.length, 1)
    assert.equal(observed[0].experience.outcome, 'failed')
    assert.equal(observed[0].workspace, 'f:/auto-workspace')
    assert.equal(tools.find((tool) => tool.name === 'memory_list').parameters.properties.experience.enum.includes('due'), true)
  } finally {
    globalThis.setTimeout = realSetTimeout
    globalThis.setInterval = realSetInterval
    for (const timer of intervals) clearInterval(timer)
    for (const dispose of effects.reverse()) dispose()
    f.done()
  }
})

test('panel overview and maintain route expose automation and default to the configured forgetting baseline', async () => {
  const f = fixture()
  const handler = createApi(f.store, null, { autoForget: true, forgetAfterDays: 30 })
  try {
    const memory = f.store.remember({ content: '面板自动遗忘 API 测试记忆', kind: 'fact', scope: 'global', importance: 1, confidence: 1 }, {}).memory
    f.clock.value = START + 8 * day
    let response = await apiCall(handler, { action: 'overview' })
    assert.equal(response.status, 200)
    assert.equal(response.body.data.automations.autoForget, true)
    assert.equal(response.body.data.automations.forgetAfterDays, 30)
    assert.equal(response.body.data.forgetting.afterDays, 30)
    assert.equal(response.body.data.forgetting.dueCount, 1)
    response = await apiCall(handler, { action: 'maintain', operation: 'forget' })
    assert.equal(response.status, 200)
    assert.equal(response.body.data.action, 'forget')
    assert.equal(response.body.data.dryRun, true)
    assert.equal(response.body.data.afterDays, 30)
    assert.equal(response.body.data.matched, 1)
    assert.equal(f.store.get(memory.id).status, 'active')
    response = await apiCall(handler, { action: 'maintain', operation: 'forget', dryRun: false })
    assert.equal(response.status, 200)
    assert.equal(response.body.data.afterDays, 30)
    assert.equal(response.body.data.archived_count, 1)
    assert.equal(f.store.get(memory.id).status, 'archived')
    response = await apiCall(handler, { action: 'maintain', operation: 'forget', afterDays: 365, dryRun: true })
    assert.equal(response.status, 200)
    assert.equal(response.body.data.afterDays, 365)
    assert.equal(response.body.data.matched, 0)
  } finally { f.done() }
})

test('backup, export, integrity and stats write only into the owned data directory', () => {
  const f = fixture()
  try {
    f.store.remember({ content: '备份中的记忆', kind: 'fact', scope: 'global' })
    const backup = f.store.maintain({ action: 'backup' })
    assert.equal(existsSync(backup.path), true)
    assert.ok(backup.bytes > 0)
    const exported = f.store.maintain({ action: 'export' })
    const payload = JSON.parse(readFileSync(exported.path, 'utf8'))
    assert.equal(payload.format, 'dsh-memory-export')
    assert.equal(payload.count, 1)
    assert.equal(payload.memories[0].content, '备份中的记忆')
    const integrity = f.store.maintain({ action: 'integrity' })
    assert.equal(integrity.ok, true)
    const stats = f.store.maintain({ action: 'stats' })
    assert.equal(stats.active, 1)
    assert.ok(stats.dbSizeBytes > 0)
    assert.equal(f.store.touchWorkspace, f.store.touchWorkspace)
    f.store.touchWorkspace('F:\\Work\\A')
    assert.equal(f.store.stats().dataDir, f.dir)
    assert.equal(normalizeWorkspace('F:\\Work\\A\\'), 'f:/work/a')
  } finally { f.done() }
})

test('validation rejects malformed bounds and protects archived pins', () => {
  const f = fixture()
  try {
    assert.throws(() => f.store.remember({ content: 'x', scope: 'global' }), /至少需要 2/)
    assert.throws(() => f.store.remember({ content: '有效内容', kind: 'nonsense', scope: 'global' }), /未知的记忆类型/)
    assert.throws(() => f.store.remember({ content: '有效内容', scope: 'workspace' }), /需要工作区路径/)
    assert.throws(() => f.store.remember({ content: '有效内容', scope: 'session' }), /需要当前会话/)
    assert.throws(() => f.store.remember({ content: '有效内容', importance: 9, scope: 'global' }), /importance/)
    assert.throws(() => f.store.remember({ content: 'x'.repeat(801), scope: 'global' }), /最多 800/)
    const m = f.store.remember({ content: '固定项', kind: 'fact', scope: 'global', pinned: true })
    f.store.update(m.memory.id, { action: 'archive' })
    assert.equal(f.store.recall({ query: '', limit: 20 }, {}).count, 0)
    assert.equal(f.store.update(m.memory.id, { action: 'restore' }).pinned, true)
  } finally { f.done() }
})

class CaptureResponse {
  constructor() { this.statusCode = 0; this.headers = {}; this.chunks = [] }
  setHeader(name, value) { this.headers[name.toLowerCase()] = value }
  writeHead(status, headers) { this.statusCode = status; for (const [name, value] of Object.entries(headers)) this.setHeader(name, value); return this }
  end(chunk) { if (chunk !== undefined) this.chunks.push(Buffer.from(chunk)) }
  json() { return JSON.parse(Buffer.concat(this.chunks).toString('utf8')) }
}

async function apiCall(handler, body, options = {}) {
  const text = typeof body === 'string' ? body : JSON.stringify(body)
  const payload = Buffer.from(text, 'utf8')
  const req = Readable.from(payload.length > 0 ? [payload] : [])
  req.method = options.method || 'POST'
  req.headers = { 'x-dsh-memory': '1', 'content-length': String(payload.length), ...(options.headers || {}) }
  const res = new CaptureResponse()
  await handler(req, res)
  return { status: res.statusCode, headers: res.headers, body: res.json() }
}

test('panel API keeps the route action separate from update, review and maintain operations', async () => {
  const f = fixture()
  const handler = createApi(f.store)
  try {
    let response = await apiCall(handler, { action: 'remember', content: 'API edit target', kind: 'preference', scope: 'global', tags: ['api'], importance: 3, pinned: true })
    assert.equal(response.status, 200)
    assert.equal(response.body.ok, true)
    assert.equal(response.body.data.created, true)
    const id = response.body.data.memory.id

    // Before the protocol fix, payload.action overwrote action:"update" and
    // the server answered "未知操作：edit".
    response = await apiCall(handler, { action: 'update', id, operation: 'edit', content: 'API edited content', importance: 5, pinned: false, tags: ['api', 'edited'] })
    assert.equal(response.status, 200, JSON.stringify(response.body))
    assert.equal(response.body.data.memory.content, 'API edited content')
    assert.equal(response.body.data.memory.importance, 5)
    assert.equal(response.body.data.memory.pinned, false)
    assert.deepEqual(response.body.data.memory.tags, ['api', 'edited'])

    response = await apiCall(handler, { action: 'update', id, operation: 'edit', pinned: true })
    assert.equal(response.status, 200)
    assert.equal(response.body.data.memory.pinned, true)
    assert.equal(response.body.data.memory.content, 'API edited content')

    response = await apiCall(handler, { action: 'update', id, operation: 'archive' })
    assert.equal(response.status, 200)
    assert.equal(response.body.data.memory.status, 'archived')
    response = await apiCall(handler, { action: 'update', id, operation: 'restore' })
    assert.equal(response.status, 200)
    assert.equal(response.body.data.memory.status, 'active')

    const candidate = f.store.insertCandidate({ content: 'API pending candidate', kind: 'fact', scope: 'global', importance: 3 }, { sessionId: 'api-test', seq: 1 })
    response = await apiCall(handler, { action: 'review', id: candidate.memory.id, operation: 'promote' })
    assert.equal(response.status, 200, JSON.stringify(response.body))
    assert.equal(response.body.data.memory.status, 'active')

    const rejected = f.store.insertCandidate({ content: 'API reject candidate', kind: 'fact', scope: 'global', importance: 3 }, { sessionId: 'api-test', seq: 2 })
    response = await apiCall(handler, { action: 'review', id: rejected.memory.id, operation: 'reject' })
    assert.equal(response.status, 200)
    assert.equal(response.body.data.memory.status, 'archived')
    assert.equal(response.body.data.memory.previous_status, 'pending')

    // These route names previously collided with the maintenance operation.
    response = await apiCall(handler, { action: 'maintain', operation: 'integrity' })
    assert.equal(response.status, 200, JSON.stringify(response.body))
    assert.equal(response.body.data.ok, true)
    response = await apiCall(handler, { action: 'maintain', operation: 'duplicates' })
    assert.equal(response.status, 200)
    assert.equal(response.body.data.action, 'duplicates')
    assert.equal(typeof response.body.data.exact_groups, 'number')
    response = await apiCall(handler, { action: 'maintain', operation: 'prune', dryRun: true, olderThanDays: 180 })
    assert.equal(response.status, 200)
    assert.equal(response.body.data.dryRun, true)
    response = await apiCall(handler, { action: 'maintain', operation: 'backup' })
    assert.equal(response.status, 200)
    assert.equal(existsSync(response.body.data.path), true)
    response = await apiCall(handler, { action: 'overview' })
    assert.equal(response.status, 200)
    assert.equal(response.body.data.stats.active, 2)
    assert.equal(response.body.data.stats.pinned, 1)
  } finally { f.done() }
})

test('panel API enforces its guard and returns structured validation errors', async () => {
  const f = fixture()
  const handler = createApi(f.store)
  try {
    let response = await apiCall(handler, { action: 'overview' }, { headers: { 'x-dsh-memory': '0' } })
    assert.equal(response.status, 403)
    assert.equal(response.body.ok, false)
    assert.equal(response.body.error.code, 'forbidden')
    response = await apiCall(handler, { action: 'overview' }, { method: 'GET' })
    assert.equal(response.status, 405)
    response = await apiCall(handler, '{bad json')
    assert.equal(response.status, 400)
    assert.equal(response.body.error.code, 'invalid_json')
    response = await apiCall(handler, { action: 'update', id: 999, operation: 'archive' })
    assert.equal(response.status, 404)
    assert.equal(response.body.error.code, 'not_found')
    response = await apiCall(handler, { action: 'remember', content: '我的密码是 hunter2', kind: 'fact', scope: 'global' })
    assert.equal(response.status, 422)
    assert.equal(response.body.error.code, 'secret_blocked')
  } finally { f.done() }
})

// ---- Evidence-backed operational experience --------------------------------

function experienceSession(id = 'experience-session-0001', cwd = 'F:\\Work\\Alpha') {
  return { id, header: { cwd } }
}

function toolCall(tracker, session, callId, name, args) {
  return tracker.handle(session, {
    type: 'tool/call',
    data: { turn: 2, step: 3, callId, name, arguments: JSON.stringify(args) },
  })
}

function toolResult(tracker, session, callId, text, isError = false) {
  return tracker.handle(session, {
    type: 'tool/result',
    data: {
      turn: 2, step: 4,
      message: { role: 'tool', toolCallId: callId, isError, content: [{ type: 'text', text }] },
    },
  })
}

async function simulatedTool(tracker, session, callId, name, args, text, isError = false) {
  toolCall(tracker, session, callId, name, args)
  return toolResult(tracker, session, callId, text, isError)
}

test('experience observation records real failures as redacted workspace evidence, not as fixed instructions', async () => {
  const f = fixture()
  const tracker = new ExperienceTracker(f.store, { now: () => f.clock.value })
  const session = experienceSession()
  try {
    // Ordinary successes have no lesson to record.
    const ordinary = await simulatedTool(tracker, session, 'ordinary', 'read', { file_path: 'F:\\Work\\Alpha\\notes.txt' }, 'file content')
    assert.equal(ordinary, null)
    assert.equal(f.store.list({ status: 'all', limit: 30 }).items.length, 0)

    toolCall(tracker, session, 'fail-1', 'pwsh', { command: 'npm run build --password=hunter2' })
    const failed = toolResult(tracker, session, 'fail-1', 'Error: missing script build password=hunter2 token=tokensecret12345\n    at internal/bootstrap.js:1', true)
    assert.equal(failed.created, true)
    const memory = failed.memory
    const exp = memory.experience
    assert.equal(memory.status, 'active')
    assert.equal(memory.kind, 'procedure')
    assert.equal(memory.scope, 'workspace')
    assert.equal(memory.workspace, 'f:/work/alpha')
    assert.equal(memory.pinned, false)
    assert.equal(memory.importance, 3)
    assert.equal(memory.confidence, 0.82)
    assert.equal(exp.type, 'failure')
    assert.equal(exp.outcome, 'failed')
    assert.equal(exp.avoid, true)
    assert.equal(exp.tool, 'pwsh')
    assert.equal(exp.failure_count, 1)
    assert.equal(exp.review.status, 'unreviewed')
    assert.match(exp.symptom, /missing script build/)
    assert.match(exp.path, /npm run build/)
    assert.match(memory.content, /实际工具失败/)
    assert.match(memory.content, /待复核的局部经验/)
    assert.equal(exp.evidence.length, 1)
    assert.equal(exp.evidence[0].kind, 'failure')
    assert.equal(exp.evidence[0].call_id, 'fail-1')
    assert.equal(exp.evidence[0].session_id, session.id)
    const serialized = JSON.stringify(memory)
    assert.ok(!serialized.includes('hunter2'))
    assert.ok(!serialized.includes('tokensecret12345'))
    assert.ok(!serialized.includes('bootstrap.js'))
    const raw = f.store.db.prepare('SELECT content, experience FROM memories WHERE id = ?').get(memory.id)
    assert.ok(!raw.content.includes('hunter2') && !raw.experience.includes('tokensecret12345'))

    // Only same-workspace, lexically related turns auto-inject this lesson.
    let recalled = f.store.autoRecallFor({ cwd: 'F:\\Work\\Alpha' }, 'missing script build pwsh', { limit: 4 })
    assert.equal(recalled[0].id, memory.id)
    assert.equal(recalled[0].access_count, 1)
    assert.equal(f.store.autoRecallFor({ cwd: 'F:\\Work\\Beta' }, 'missing script build pwsh', { limit: 4 }).length, 0)
    assert.equal(f.store.autoRecallFor({ cwd: 'F:\\Work\\Alpha' }, '今天午餐吃什么', { limit: 4 }).length, 0)

    // Lessons cannot be pinned into every turn or widened to global scope.
    assert.throws(() => f.store.update(memory.id, { action: 'edit', pinned: true }), /经验记忆不固定注入/)
    assert.equal(f.store.get(memory.id).pinned, false)
    assert.throws(() => f.store.update(memory.id, { action: 'edit', scope: 'global' }), /nothing_to_update|没有提供/)

    // Tool messages without a matching owner-session call are not evidence.
    assert.equal(toolResult(tracker, session, 'unknown-call', 'Error: orphan'), null)
    const child = { id: 'subagent-123', header: { cwd: session.header.cwd, origin: 'subagent' } }
    assert.equal(toolCall(tracker, child, 'child-call', 'pwsh', { command: 'npm run broken' }), null)
    assert.equal(toolResult(tracker, child, 'child-call', 'Error: child failure', true), null)
    assert.equal(f.store.list({ status: 'all', limit: 30 }).items.length, 1)

    assert.equal(isFailureResult({ isError: false, content: 'Error: quoted log is not a tool failure' }), false)
    assert.equal(isFailureResult({ isError: true, content: 'something went wrong' }), true)
    assert.equal(isFailureResult({ content: 'command output\n[exit code: 2]' }), true)
    // Real DSH shell results can have isError:false while carrying the process's non-zero status.
    assert.equal(isFailureResult({ role: 'tool', isError: false, content: [{ type: 'text', text: '[stderr]\r\nboom\r\n[exit code: 7]' }] }), true)
    assert.equal(isFailureResult({ role: 'tool', isError: false, content: [{ type: 'text', text: 'ok\r\n[exit code: 0]' }] }), false)
    assert.ok(experienceAdjustment(memory) < 0)
    assert.equal(experienceAdjustment({ experience: null }), 0)
  } finally { f.done() }
})

test('a later successful alternative is unconfirmed, ranked above the failed path, and grows only from observed successes', async () => {
  const f = fixture()
  const tracker = new ExperienceTracker(f.store, { now: () => f.clock.value })
  const session = experienceSession('experience-session-alt')
  const context = { cwd: session.header.cwd }
  try {
    const failedResult = await simulatedTool(tracker, session, 'alt-0', 'pwsh', { command: 'npm run biuld' }, 'Error: missing script biuld', true)
    const failure = failedResult.memory
    f.clock.value += 60_000
    const success = await simulatedTool(tracker, session, 'alt-1', 'pwsh', { command: 'pnpm run build' }, 'build completed successfully')
    assert.equal(success.created, true)
    const recovery = success.memory
    assert.equal(recovery.kind, 'procedure')
    assert.equal(recovery.status, 'active')
    assert.equal(recovery.pinned, false)
    assert.equal(recovery.importance, 3)
    assert.equal(recovery.confidence, 0.62)
    assert.equal(recovery.experience.type, 'recovery')
    assert.equal(recovery.experience.outcome, 'succeeded')
    assert.equal(recovery.experience.relation, 'alternative')
    assert.equal(recovery.experience.failureId, failure.id)
    assert.equal(recovery.experience.success_count, 1)
    assert.match(recovery.experience.path, /pnpm run build/)
    assert.match(recovery.content, /非因果/)
    assert.match(recovery.content, /不要无条件固定采用/)
    assert.ok(recovery.experience.evidence.some((e) => e.kind === 'success' && e.call_id === 'alt-1'))
    const linked = f.store.get(failure.id)
    assert.equal(linked.experience.outcome, 'failed')
    assert.equal(linked.experience.avoid, true)
    assert.equal(linked.experience.alternative_id, recovery.id)
    assert.ok(experienceAdjustment(recovery) > 0)
    assert.ok(experienceAdjustment(linked) < -0.5)

    const query = 'missing script biuld pwsh 成功路径 pnpm run build 真实返回成功'
    const ranked = f.store.recall({ query, limit: 5 }, context).items
    assert.deepEqual(ranked.slice(0, 2).map((m) => m.id), [recovery.id, failure.id])
    const auto = f.store.autoRecallFor(context, 'missing script biuld pwsh', { limit: 4 })
    assert.deepEqual(auto.slice(0, 2).map((m) => m.id), [recovery.id, failure.id])
    assert.equal(f.store.autoRecallFor(context, '午饭吃什么', { limit: 4 }).length, 0)

    // Two more real successes raise confidence and importance. Merely calling a
    // differently numbered success without its call event would not count.
    f.clock.value += 60_000
    const second = await simulatedTool(tracker, session, 'alt-2', 'pwsh', { command: 'pnpm run build' }, 'build completed successfully')
    assert.equal(second.created, false)
    let observed = f.store.get(recovery.id)
    assert.equal(observed.experience.success_count, 2)
    assert.ok(Math.abs(observed.confidence - 0.66) < 1e-9)
    assert.equal(observed.importance, 3)
    f.clock.value += 60_000
    await simulatedTool(tracker, session, 'alt-3', 'pwsh', { command: 'pnpm run build' }, 'build completed successfully')
    observed = f.store.get(recovery.id)
    assert.equal(observed.experience.success_count, 3)
    assert.ok(Math.abs(observed.confidence - 0.70) < 1e-9)
    assert.equal(observed.importance, 4)
    assert.equal(observed.experience.evidence.length, 3)
    assert.equal(observed.experience.first_seen_at < observed.experience.last_observed_at, true)
    assert.throws(() => f.store.update(recovery.id, { action: 'edit', pinned: true }), /经验记忆不固定注入/)
  } finally { f.done() }
})

test('unrelated shell successes stay intervening and never become an accidental alternative', async () => {
  const f = fixture()
  const tracker = new ExperienceTracker(f.store, { now: () => f.clock.value })
  const session = experienceSession('experience-session-intent')
  try {
    const failedCall = describeCall('pwsh', { command: 'npm run biuld -- --watch' })
    assert.equal(isRelatedAttempt(failedCall, describeCall('pwsh', { command: 'pnpm run build -- --watch' })), true)
    assert.notEqual(failedCall.pathKey, describeCall('pwsh', { command: 'pnpm run build -- --watch' }).pathKey)
    assert.equal(isRelatedAttempt(failedCall, describeCall('pwsh', { command: 'node scripts/inspect-db.mjs --readonly' })), false)
    assert.equal(isRelatedAttempt(failedCall, describeCall('pwsh', { command: 'Get-Date -Format o' })), false)
    assert.equal(isRelatedAttempt(failedCall, describeCall('read', { file_path: 'package.json' })), false)
    // Shared package-manager scaffolding alone is not a shared goal.
    assert.equal(isRelatedAttempt(describeCall('pwsh', { command: 'npm run lint' }), describeCall('pwsh', { command: 'pnpm run format' })), false)
    assert.equal(isRelatedAttempt(describeCall('pwsh', { command: 'npm run lint' }), describeCall('pwsh', { command: 'pnpm run lint:fixed' })), true)
    // A same-task rerun with a different output marker is still related.
    assert.equal(isRelatedAttempt(
      describeCall('pwsh', { command: "Write-Output '经验验收 1.2.2：打包脚本依赖尚未就绪'; exit 13" }),
      describeCall('pwsh', { command: "Write-Output '经验验收 1.2.2：改用内置校验并实际成功'; exit 0" }),
    ), true)
    assert.equal(isRelatedAttempt(
      describeCall('pwsh', { command: "Write-Output '经验验收 1.2.2：打包脚本依赖尚未就绪'; exit 13" }),
      describeCall('pwsh', { command: "Write-Output '完全无关的输出'" }),
    ), false)

    const failed = (await simulatedTool(tracker, session, 'intent-0', 'pwsh', { command: 'npm run biuld -- --watch' }, 'npm ERR! Missing script: biuld\n[exit code: 1]')).memory
    assert.equal(failed.experience.outcome, 'failed')
    // The next shell call in a real agent session is often an unrelated probe.
    // Tool identity alone must not turn that probe into a learned replacement.
    const unrelated = await simulatedTool(tracker, session, 'intent-probe', 'pwsh', { command: 'node scripts/inspect-db.mjs --readonly' }, 'database inspected')
    assert.equal(unrelated, null)
    const clockwork = await simulatedTool(tracker, session, 'intent-clock', 'pwsh', { command: 'Get-Date -Format o' }, '2026-12-25T00:00:00Z')
    assert.equal(clockwork, null)
    assert.equal(f.store.list({ status: 'all', limit: 30 }).items.length, 1)
    assert.equal(f.store.get(failed.id).experience.alternative_id, undefined)

    const corrected = await simulatedTool(tracker, session, 'intent-alt', 'pwsh', { command: 'pnpm run build -- --watch' }, 'build completed successfully')
    assert.equal(corrected.created, true)
    assert.equal(corrected.memory.experience.relation, 'alternative')
    assert.equal(corrected.memory.experience.failureId, failed.id)
    assert.equal(corrected.memory.experience.evidence[0].call_id, 'intent-alt')
    assert.equal(f.store.get(failed.id).experience.alternative_id, corrected.memory.id)
  } finally { f.done() }
})

test('same-path recovery marks a possibly transient failure flaky, and intervening other-tool successes are bounded', async () => {
  const f = fixture()
  const tracker = new ExperienceTracker(f.store, { now: () => f.clock.value })
  const session = experienceSession('experience-session-flaky')
  try {
    const failed = (await simulatedTool(tracker, session, 'same-0', 'pwsh', { command: 'pnpm test' }, 'Error: socket timeout', true)).memory
    f.clock.value += 30_000
    const retry = (await simulatedTool(tracker, session, 'same-1', 'pwsh', { command: 'pnpm test' }, 'all tests passed')).memory
    assert.equal(retry.experience.type, 'recovery')
    assert.equal(retry.experience.relation, 'retry_same_path')
    assert.equal(retry.confidence, 0.5)
    assert.match(retry.content, /瞬态重试经验/)
    assert.match(retry.content, /不能据此永久避开/)
    const flaky = f.store.get(failed.id)
    assert.equal(flaky.experience.outcome, 'flaky')
    assert.equal(flaky.experience.avoid, false)
    assert.equal(flaky.experience.retry_success_count, 1)
    assert.ok(experienceAdjustment(flaky) < 0 && experienceAdjustment(flaky) > -0.2)
    assert.ok(experienceAdjustment(retry) > 0)
    await simulatedTool(tracker, session, 'same-2', 'pwsh', { command: 'pnpm test' }, 'all tests passed')
    assert.equal(f.store.get(failed.id).experience.outcome, 'flaky')
    assert.equal(f.store.get(retry.id).experience.success_count, 2)

    const before = f.store.list({ status: 'all', limit: 30 }).items.length
    const broken = (await simulatedTool(tracker, session, 'cross-0', 'pwsh', { command: 'npm run lint' }, 'Error: lint gate exploded', true)).memory
    assert.equal(broken.experience.outcome, 'failed')
    // A success from a different tool does not become a substitute path.
    const other = await simulatedTool(tracker, session, 'cross-read', 'read', { file_path: 'F:\\Work\\Alpha\\a.txt' }, 'some file text')
    assert.equal(other, null)
    assert.equal(f.store.get(broken.id).experience.outcome, 'failed')
    assert.equal(f.store.get(broken.id).experience.avoid, true)
    assert.equal(f.store.list({ status: 'all', limit: 30 }).items.length, before + 1)
    // A later success after one intervening other-tool call is still a candidate alternative for the same tool.
    f.clock.value += 10_000
    const alt = await simulatedTool(tracker, session, 'cross-1', 'pwsh', { command: 'npm run lint:fixed' }, 'lint clean')
    assert.equal(alt.created, true)
    assert.equal(alt.memory.experience.relation, 'alternative')
    assert.equal(f.store.get(broken.id).experience.outcome, 'failed')

    // More than six intervening other-tool results makes the association stale.
    const abandoned = (await simulatedTool(tracker, session, 'limit-0', 'pwsh', { command: 'npm run limit' }, 'Error: limited failure', true)).memory
    for (let index = 1; index <= 7; index += 1) {
      const intervening = await simulatedTool(tracker, session, `limit-read-${index}`, 'read', { file_path: `F:\\Work\\Alpha\\${index}.txt` }, 'plain output')
      assert.equal(intervening, null)
    }
    const tooLate = await simulatedTool(tracker, session, 'limit-1', 'pwsh', { command: 'npm run limit:retry' }, 'seems fine')
    assert.equal(tooLate, null)
    assert.equal(f.store.get(abandoned.id).experience.outcome, 'failed')
    assert.equal(f.store.list({ status: 'all', limit: 30 }).items.some((m) => m.experience?.failureId === abandoned.id), false)
  } finally { f.done() }
})

test('experience revalidation supports confirm, edit, deny, restore and expiry without deleting evidence', async () => {
  const f = fixture()
  const tracker = new ExperienceTracker(f.store, { now: () => f.clock.value })
  const session = experienceSession('experience-session-review')
  const update = buildTools(f.store).find((tool) => tool.name === 'memory_update')
  const handler = createApi(f.store)
  try {
    const failure = (await simulatedTool(tracker, session, 'review-0', 'pwsh', { command: 'npm run publish-local' }, 'Error: local mode disabled', true)).memory
    const firstConfidence = failure.confidence
    f.clock.value += day
    let result = await update.execute({ id: failure.id, action: 'revalidate', verdict: 'confirm' })
    let confirmed = result.memory
    assert.equal(confirmed.experience.review.status, 'confirmed')
    assert.equal(confirmed.experience.last_verified_at, f.clock.value)
    assert.ok(confirmed.confidence > firstConfidence)
    assert.equal(isStaleExperience(confirmed, f.clock.value, 30), false)
    let status = f.store.experienceStatus(f.clock.value, 30)
    assert.equal(status.total, 1)
    assert.equal(status.confirmedCount, 1)
    assert.equal(status.dueCount, 0)
    assert.equal(status.byOutcome.failed, 1)

    // Editing the text is allowed and keeps the structured evidence, but does
    // not silently count as a fresh verification.
    const corrected = '人工补充：本机发布命令需要显式开启本地模式，错误码 E_DISABLED。'
    result = await update.execute({ id: failure.id, action: 'edit', content: corrected })
    assert.equal(result.memory.content, corrected)
    assert.equal(result.memory.experience.review.status, 'confirmed')
    assert.equal(result.memory.experience.last_verified_at, confirmed.experience.last_verified_at)
    assert.equal(isStaleExperience(result.memory, f.clock.value + 31 * day, 30), true)
    assert.deepEqual(f.store.experienceStatus(f.clock.value + 31 * day, 30).dueIds, [failure.id])

    // The same lifecycle is reachable through the panel protocol.
    let response = await apiCall(handler, { action: 'update', id: failure.id, operation: 'revalidate', verdict: 'confirm' })
    assert.equal(response.status, 200, JSON.stringify(response.body))
    assert.equal(response.body.data.memory.experience.review.status, 'confirmed')
    const panelVerifiedAt = response.body.data.memory.experience.last_verified_at
    assert.ok(panelVerifiedAt > confirmed.experience.last_verified_at)
    response = await apiCall(handler, { action: 'overview' })
    assert.equal(response.status, 200)
    assert.equal(response.body.data.experiences.total, 1)
    assert.equal(response.body.data.experiences.staleAfterDays, 30)
    assert.equal(response.body.data.automations.autoExperience, true)

    // One-click denial is a reversible soft archive, preserving the audit trail.
    response = await apiCall(handler, { action: 'update', id: failure.id, operation: 'revalidate', verdict: 'invalidate' })
    assert.equal(response.status, 200, JSON.stringify(response.body))
    const denied = response.body.data.memory
    assert.equal(denied.status, 'archived')
    assert.equal(denied.forget_reason, 'experience_invalid')
    assert.equal(denied.experience.review.status, 'invalid')
    assert.equal(denied.experience.evidence.length, 1)
    assert.deepEqual(denied.experience.evidence, failure.experience.evidence)
    assert.equal(f.store.experienceStatus(f.clock.value, 30).dueCount, 0)
    assert.equal(f.store.autoRecallFor({ cwd: session.header.cwd }, 'local mode disabled npm publish', { limit: 4 }).length, 0)
    // Re-observing a denied lesson does not resurrect or duplicate it.
    f.clock.value += 10_000
    const deniedAgain = await simulatedTool(tracker, session, 'review-denied', 'pwsh', { command: 'npm run publish-local' }, 'Error: local mode disabled', true)
    assert.equal(deniedAgain.created, false)
    assert.equal(deniedAgain.memory.status, 'archived')
    assert.equal(f.store.list({ status: 'all', limit: 30 }).items.length, 1)

    // Restore puts it back up for review; it is not implicitly confirmed.
    response = await apiCall(handler, { action: 'update', id: failure.id, operation: 'restore' })
    assert.equal(response.status, 200, JSON.stringify(response.body))
    const restored = response.body.data.memory
    assert.equal(restored.status, 'active')
    assert.equal(restored.forget_reason, '')
    assert.equal(restored.experience.review.status, 'unreviewed')
    assert.equal(restored.experience.last_verified_at, panelVerifiedAt)
    assert.equal(isStaleExperience(restored, f.clock.value + 31 * day, 30), true)
    assert.equal(isStaleExperience(restored, f.clock.value, 30), false)
    assert.equal(f.store.autoRecallFor({ cwd: session.header.cwd }, 'local mode disabled npm publish', { limit: 4 }).length, 1)
    f.clock.value += 31 * day
    response = await apiCall(handler, { action: 'list', status: 'active', experience: 'due' })
    assert.equal(response.status, 200, JSON.stringify(response.body))
    assert.deepEqual(response.body.data.items.map((memory) => memory.id), [failure.id])
    response = await apiCall(handler, { action: 'list', status: 'active', experience: 'all' })
    assert.equal(response.body.data.total, 1)
    response = await apiCall(handler, { action: 'list', status: 'active', experience: 'normal' })
    assert.equal(response.body.data.total, 0)
    response = await apiCall(handler, { action: 'list', status: 'active', experience: 'bogus' })
    assert.equal(response.status, 400)

    // Non-experience memories and malformed verdicts are rejected explicitly.
    response = await apiCall(handler, { action: 'update', id: failure.id, operation: 'revalidate', verdict: 'maybe' })
    assert.equal(response.status, 400)
    response = await apiCall(handler, { action: 'update', id: 999, operation: 'revalidate', verdict: 'confirm' })
    assert.equal(response.status, 404)
    assert.equal(f.store.get(failure.id).experience.evidence[0].excerpt, 'Error: local mode disabled')
  } finally { f.done() }
})

test('experience excerpts redact credential shapes before storage and in path labels', () => {
  const text = sanitizeExcerpt('Error: request failed password=hunter2 Authorization: Bearer abcdefghijklmnop token=anothersecret')
  assert.match(text, /request failed/)
  assert.ok(!text.includes('hunter2') && !text.includes('abcdefghijklmnop') && !text.includes('anothersecret'))
  assert.ok(text.includes('[已隐藏凭据]'))
  const call = describeCall('pwsh', { command: 'curl https://example.invalid/?token=supersecret&x=1' })
  assert.ok(!call.path.includes('supersecret'))
  assert.ok(call.path.includes('[已隐藏凭据]'))
  assert.equal(typeof call.pathKey, 'string')
  assert.equal(call.pathKey.length, 20)
  assert.equal(describeCall('pwsh', { command: 'echo same' }).pathKey, describeCall('pwsh', { command: 'echo same' }).pathKey)
  assert.notEqual(describeCall('pwsh', { command: 'echo same' }).pathKey, describeCall('pwsh', { command: 'echo different' }).pathKey)
  assert.equal(containsSecret('[已隐藏凭据]'), false)
})

test('displayed client version matches the packed package version', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const match = client.match(/const CLIENT_VERSION = '([^']+)'/)
  assert.ok(match, 'client version constant must exist')
  assert.equal(match[1], pkg.version)
})

test('the plugin, navigation, heading and footer use the requested display name', () => {
  const zh = JSON.parse(readFileSync(new URL('../locale/zh.json', import.meta.url), 'utf8'))
  const en = JSON.parse(readFileSync(new URL('../locale/en.json', import.meta.url), 'utf8'))
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.equal(zh.meta.title, '记忆')
  assert.equal(en.meta.title, 'Memory')
  assert.ok(pkg.description.startsWith('记忆：'))
  assert.ok(client.includes("nav: '记忆'") && client.includes("title: '记忆'"))
  assert.ok(client.includes("footerVersion: '记忆 v{version} · 本地 SQLite'"))
  assert.ok(client.includes("nav: 'Memory'") && client.includes("title: 'Memory'"))
  assert.ok(!client.includes('私人记忆'))
})
