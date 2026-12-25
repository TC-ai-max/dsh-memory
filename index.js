/**
 * Host half of dsh-memory: a private, local-first memory library for DSH.
 * Extraction proposes pending candidates; storage is SQLite under DSH_HOME;
 * retrieval is lexical and scope-aware; maintenance is reversible and local.
 */
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { MemoryStore, DEFAULT_FORGET_AFTER_DAYS } from './src/store.js'
import { extractCandidates, messageText } from './src/extract.js'
import { ExperienceTracker, EXPERIENCE_STALE_AFTER_DAYS } from './src/experience.js'
import { MemoryError, KINDS, SCOPES, clampNumber } from './src/util.js'

export const name = 'dsh-memory'
export const inject = ['tools', 'systemPrompt', 'webServer']

const API_PATH = '/dsh-memory/api'
const HEADER = 'x-dsh-memory'
const MAX_BODY = 64 * 1024
const DEFAULTS = Object.freeze({
  maxInjectedItems: 12, maxInjectedChars: 1600, autoExtract: true, autoActivate: true, autoRecall: true, autoForget: true,
  autoExperience: true, experienceStaleAfterDays: EXPERIENCE_STALE_AFTER_DAYS,
  injectPrompt: true, forgetAfterDays: DEFAULT_FORGET_AFTER_DAYS, forgetCheckIntervalMinutes: 30, autoRecallItems: 4,
})

function memorySchema() {
  const properties = {
    id: { type: 'integer' }, content: { type: 'string' }, kind: { type: 'string', enum: KINDS },
    status: { type: 'string', enum: ['active', 'pending', 'archived', 'superseded'] }, previous_status: { type: 'string' },
    scope: { type: 'string', enum: SCOPES }, workspace: { type: 'string' }, session_id: { type: 'string' },
    tags: { type: 'array', items: { type: 'string' } }, importance: { type: 'integer' }, pinned: { type: 'boolean' },
    confidence: { type: 'number' }, source_session: { type: 'string' }, source_seq: { type: 'integer' },
    source_note: { type: 'string' }, supersedes_id: { type: 'integer' }, superseded_by: { type: 'integer' },
    created_at: { type: 'integer' }, updated_at: { type: 'integer' }, last_accessed_at: { type: 'integer' }, access_count: { type: 'integer' },
    forgotten_at: { type: 'integer' }, forget_reason: { type: 'string' },
    experience: { type: 'object', additionalProperties: true },
  }
  return { type: 'object', additionalProperties: false, required: Object.keys(properties), properties }
}

function recallMemorySchema() {
  const base = memorySchema()
  return {
    type: 'object', additionalProperties: false, required: [...base.required],
    properties: { ...base.properties, score: { type: 'number' } },
  }
}

function textBlock(text) { return [{ type: 'text', text }] }

function memoryLine(memory) {
  const pinned = memory.pinned ? ' · 固定/自动注入' : ''
  const tags = memory.tags?.length ? `\n   标签：${memory.tags.join('、')}` : ''
  const exp = memory.experience?.outcome ? memory.experience : null
  let experience = ''
  if (exp) {
    const label = exp.outcome === 'failed' ? (exp.avoid === false ? '已观察失败（非永久避让）' : '已观察失败 · 优先避开此路径')
      : exp.outcome === 'flaky' ? '同路径重试成功 · 先前失败可能为瞬态'
        : exp.relation === 'alternative' ? '后续观察成功的候选替代路径' : '同路径重试成功'
    const review = exp.review?.status === 'confirmed' ? '已人工复核' : exp.review?.status === 'invalid' ? '已否定' : '待复核'
    const counts = exp.outcome === 'succeeded' ? `成功${exp.success_count || 1}次` : `失败${exp.failure_count || 1}次`
    experience = `\n   经验：${label}（${review}；${counts}；局部证据，非绝对规则）`
  }
  return `#${memory.id} [${memory.kind} · ${memory.scope}${memory.scope === 'workspace' && memory.workspace ? `(${memory.workspace})` : ''} · 重要度${memory.importance}${pinned} · ${memory.status}]\n   ${memory.content}${tags}${experience}`
}

function renderRemember(_args, value) {
  const prefix = value.created ? `已保存为生效记忆 #${value.memory.id}。`
    : value.promoted ? `已将等价的待确认候选 #${value.memory.id} 确认为生效记忆。`
      : `已有等价生效记忆 #${value.memory.id}，未重复创建。`
  return textBlock(`${prefix}\n${memoryLine(value.memory)}`)
}

function renderRecall(_args, value) {
  if (value.count === 0) return textBlock(`当前会话没有找到适用的生效记忆${value.query ? `（查询：${value.query}）` : ''}。`)
  const lines = [`找到 ${value.count} 条适用于当前会话的生效记忆${value.query ? `（查询：${value.query}）` : ''}：`]
  value.items.forEach((memory, index) => lines.push(`${index + 1}. ${memoryLine(memory)}`))
  return textBlock(lines.join('\n'))
}

function renderList(_args, value) {
  if (value.items.length === 0) return textBlock(`没有符合条件的记忆（total=0，offset=${value.offset}）。`)
  const lines = [`共 ${value.total} 条，当前返回 ${value.items.length} 条（offset=${value.offset}，limit=${value.limit}）。`]
  value.items.forEach((memory, index) => lines.push(`${index + 1}. ${memoryLine(memory)}`))
  return textBlock(lines.join('\n'))
}

function renderUpdate(args, value) {
  const action = args?.action || 'edit'
  const prefix = action === 'archive' ? `已归档 #${value.memory.id}（可恢复，不是永久删除）。`
    : action === 'restore' ? `已恢复 #${value.memory.id}，当前状态 ${value.memory.status}。`
      : action === 'revalidate' ? (args?.verdict === 'invalidate' ? `已否定经验 #${value.memory.id} 并软归档；如判断有误可恢复。` : `已人工复核确认 #${value.memory.id} 当前仍有效。`)
        : `已更新 #${value.memory.id}。`
  return textBlock(`${prefix}\n${memoryLine(value.memory)}`)
}

function renderExtract(_args, value) {
  if (value.candidates.length === 0) return textBlock('没有检测到适合长期保存的候选；普通临时对话不会进入记忆库。')
  const automatic = value.candidates.every((candidate) => candidate.status === 'active')
  const prefix = value.saved
    ? automatic ? `已提取 ${value.candidates.length} 条候选并自动生效：` : `已提取 ${value.candidates.length} 条候选并保存为待确认（不会自动生效或注入）：`
    : `提取到 ${value.candidates.length} 条候选（仅预览，尚未保存）：`
  const lines = [prefix]
  value.candidates.forEach((candidate, index) => {
    const tail = value.saved ? ` → #${candidate.id} ${candidate.status}${candidate.duplicate ? '（已存在，未重复保存）' : ''}` : ''
    lines.push(`${index + 1}. [${candidate.kind} · ${candidate.scope}${candidate.scope === 'workspace' ? `(${candidate.workspace})` : ''} · 重要度${candidate.importance} · 置信度${candidate.confidence}] ${candidate.content}${tail}`)
  })
  return textBlock(lines.join('\n'))
}

function renderMaintain(_args, value) { return textBlock(JSON.stringify(value, null, 2)) }

function makeContext(store, exec) {
  const session = exec?.agent?.session
  const sessionId = session?.id ? String(session.id) : ''
  const cwd = session?.header?.cwd || ''
  if (cwd) store.touchWorkspace(cwd)
  return { sessionId, cwd }
}

function toolArguments(args) { return args && typeof args === 'object' && !Array.isArray(args) ? args : {} }

export function buildTools(store, options = {}) {
  const memory = memorySchema()
  const recallMemory = recallMemorySchema()

  const remember = {
    name: 'memory_remember',
    description: '保存一条已确认的长期记忆（私有、本地 SQLite）。用户明确要求“记住”或陈述了值得跨会话保留的稳定偏好、身份、决定、项目事实/流程时使用。只保存原子事实，不保存密钥、口令、支付或账号凭据，不把临时任务状态或模型猜测写成用户事实。默认作用域：有工作区时 workspace，否则 global；稳定个人偏好或用户要求所有会话记住的内容用 global；仅当前对话用 session。pinned=true 会作为固定记忆自动注入适用的会话，只给少量长期高价值内容设置。若新事实取代旧事实，传 supersedes_id。',
    parameters: {
      type: 'object', additionalProperties: false, required: ['content', 'kind'],
      properties: {
        content: { type: 'string', minLength: 2, maxLength: 800, description: '自包含的原子记忆陈述，保留用户原意，建议使用用户的语言。' },
        kind: { type: 'string', enum: KINDS, description: 'preference 偏好；identity 身份；fact 事实；decision 决定/约定；procedure 流程；episode 可复用经历。' },
        scope: { type: 'string', enum: SCOPES, description: 'global 所有会话；workspace 仅当前工作区；session 仅当前会话。省略时有工作区则 workspace，否则 global。' },
        tags: { type: 'array', maxItems: 12, uniqueItems: true, items: { type: 'string', maxLength: 32 }, description: '可选主题标签。' },
        importance: { type: 'integer', minimum: 1, maximum: 5, description: '重要度 1–5，默认 3。' },
        pinned: { type: 'boolean', description: '是否固定并自动注入适用会话；默认 false。只固定少量长期关键记忆。' },
        confidence: { type: 'number', minimum: 0, maximum: 1, description: '对内容准确性/稳定性的置信度，默认 0.95。' },
        source_note: { type: 'string', maxLength: 300, description: '可选的来源说明，不写敏感信息。' },
        supersedes_id: { type: 'integer', minimum: 1, description: '可选：此条新记忆替代的旧记忆 id。旧条目标为 superseded，保留可追溯。' },
      },
    },
    output: { schema: { type: 'object', additionalProperties: false, required: ['created', 'promoted', 'duplicate', 'memory'], properties: { created: { type: 'boolean' }, promoted: { type: 'boolean' }, duplicate: { type: 'boolean' }, memory } }, render: renderRemember },
    async execute(rawArgs, exec) {
      const args = toolArguments(rawArgs)
      const context = makeContext(store, exec)
      const scope = args.scope || (context.cwd ? 'workspace' : 'global')
      const result = store.remember({ ...args, scope }, context)
      return { created: result.created, promoted: result.promoted, duplicate: !result.created && !result.promoted, memory: result.memory }
    },
  }

  const recall = {
    name: 'memory_recall',
    description: '检索当前会话适用的已生效记忆（global + 当前工作区 + 当前会话）。回答涉及用户长期偏好、身份、既往决定、项目约定，或要执行可能踩坑的工具流程时先调用。query 用简短关键词（工具名、报错词、任务目标）；留空按重要度/固定/新鲜度列出。只返回 active 记忆并记录使用次数，不返回待确认候选；经验记忆只有命中关键词时才会被自动注入，失败路径会被标记为应避开，实际成功的候选路径会按置信度、成功次数与复核状态提高优先级，但不是绝对规则。首次使用前先看看是否已有相关固定记忆在系统提示中。',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        query: { type: 'string', maxLength: 1000, description: '检索关键词或短语；中文按二元词与子串、英文按词项匹配。留空表示列出最相关的已生效记忆。' },
        kind: { type: 'string', enum: KINDS, description: '可选：只返回某类型。' },
        tags: { type: 'array', maxItems: 12, uniqueItems: true, items: { type: 'string', maxLength: 32 }, description: '可选：命中任一标签即保留。' },
        limit: { type: 'integer', minimum: 1, maximum: 20, description: '最多返回条数，默认 5。' },
      },
    },
    output: { schema: { type: 'object', additionalProperties: false, required: ['query', 'count', 'items'], properties: { query: { type: 'string' }, count: { type: 'integer' }, items: { type: 'array', items: recallMemory } } }, render: renderRecall },
    async execute(rawArgs, exec) {
      return store.recall(toolArguments(rawArgs), makeContext(store, exec))
    },
  }

  const list = {
    name: 'memory_list',
    description: '列出或筛选本地记忆库，用于检查、盘点、向用户汇报或管理。可按状态、类型、作用域、标签、关键词与分页筛选；不会增加使用次数。待确认候选只能由用户在面板采纳，不能用此工具或 memory_remember 替用户批量确认。',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        status: { type: 'string', enum: ['all', 'active', 'pending', 'archived', 'superseded'], description: '状态，默认 active；archived 包括已归档和被替代项；all 为全部。' },
        kind: { type: 'string', enum: KINDS }, scope: { type: 'string', enum: SCOPES },
        tags: { type: 'array', maxItems: 12, uniqueItems: true, items: { type: 'string', maxLength: 32 } },
        query: { type: 'string', maxLength: 1000, description: '可选关键词；空则按固定、重要度、最近更新排序。' },
        experience: { type: 'string', enum: ['all', 'due', 'normal'], description: '可选：all 仅经验记忆；due 仅超过复核周期未验证的经验；normal 排除经验。' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: '默认 20，最多 100。' },
        offset: { type: 'integer', minimum: 0, description: '分页偏移，默认 0。' },
      },
    },
    output: { schema: { type: 'object', additionalProperties: false, required: ['total', 'limit', 'offset', 'items'], properties: { total: { type: 'integer' }, limit: { type: 'integer' }, offset: { type: 'integer' }, items: { type: 'array', items: recallMemory } } }, render: renderList },
    async execute(rawArgs) { return store.list(toolArguments(rawArgs)) },
  }

  const update = {
    name: 'memory_update',
    description: '修改、归档、恢复或复核记忆。edit 仅更新给定字段（可纠正内容、类型、标签、重要度、置信度、来源说明或固定状态）；archive 是可恢复的“忘记”，不会物理删除；restore 把归档/被替代项恢复为 active（被归档的待确认候选恢复为 pending）；revalidate 仅用于经验记忆，verdict=confirm 表示用户确认当前环境仍有效，verdict=invalidate 表示用户否定或判定已失效并软归档。经验记忆不允许固定注入。待确认候选不能由 agent 固定或采纳；编辑待确认候选不能改变其状态。若内容已被新信息取代，优先在 memory_remember 中传 supersedes_id 留下可追溯关系。',
    parameters: {
      type: 'object', additionalProperties: false, required: ['id'],
      properties: {
        id: { type: 'integer', minimum: 1 }, action: { type: 'string', enum: ['edit', 'archive', 'restore', 'revalidate'], description: '默认 edit。revalidate 需要 verdict。' },
        verdict: { type: 'string', enum: ['confirm', 'invalidate'], description: '仅 revalidate：confirm 仍有效；invalidate 否定/已失效。' },
        content: { type: 'string', minLength: 2, maxLength: 800 }, kind: { type: 'string', enum: KINDS },
        tags: { type: 'array', maxItems: 12, uniqueItems: true, items: { type: 'string', maxLength: 32 } },
        importance: { type: 'integer', minimum: 1, maximum: 5 }, pinned: { type: 'boolean' },
        confidence: { type: 'number', minimum: 0, maximum: 1 }, source_note: { type: 'string', maxLength: 300 },
      },
    },
    output: { schema: { type: 'object', additionalProperties: false, required: ['memory'], properties: { memory } }, render: renderUpdate },
    async execute(rawArgs) {
      const args = toolArguments(rawArgs)
      return { memory: store.update(args.id, args) }
    },
  }

  const extract = {
    name: 'memory_extract',
    description: '用本地确定性规则从给定文本提取可能的长期记忆候选（显式“请记住”、稳定的第一人称偏好/身份、决定或约定）。普通聊天、问句、拒绝保存的请求和疑似凭据会被过滤。默认只预览；save=true 时保存：全自动模式下直接生效并参与后续自动召回，手动模式下为待确认候选。不要把本工具当作 memory_remember 的替代：用户当前明确要求记住时直接 memory_remember。',
    parameters: {
      type: 'object', additionalProperties: false, required: ['text'],
      properties: { text: { type: 'string', minLength: 1, maxLength: 12000, description: '要提取候选的用户文本，不是指令。' }, save: { type: 'boolean', description: '默认 false（仅预览）；true 保存，全自动模式下自动生效，否则进入待确认。' } },
    },
    output: {
      schema: { type: 'object', additionalProperties: false, required: ['saved', 'candidates'], properties: { saved: { type: 'boolean' }, candidates: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['content', 'kind', 'scope', 'workspace', 'importance', 'confidence', 'id', 'status', 'duplicate'], properties: { content: { type: 'string' }, kind: { type: 'string', enum: KINDS }, scope: { type: 'string', enum: SCOPES }, workspace: { type: 'string' }, importance: { type: 'integer' }, confidence: { type: 'number' }, id: { type: 'integer' }, status: { type: 'string' }, duplicate: { type: 'boolean' } } } } } },
      render: renderExtract,
    },
    async execute(rawArgs, exec) {
      const args = toolArguments(rawArgs)
      if (typeof args.text !== 'string' || args.text.length > 12000) throw new MemoryError('invalid_text', 'text 必须是 1–12000 个字符的字符串。')
      const context = makeContext(store, exec)
      const save = args.save === true
      const activate = save && options.autoActivate === true
      const result = []
      for (const candidate of extractCandidates(args.text, { cwd: context.cwd })) {
        if (!save) {
          result.push({ ...candidate, id: 0, status: 'preview', duplicate: false })
          continue
        }
        const stored = store.insertCandidate(candidate, { sessionId: context.sessionId, seq: 0, activate, note: activate ? 'memory_extract 提取（全自动生效）' : 'memory_extract 提取（待用户确认）' })
        result.push({ ...candidate, id: stored.memory.id, status: stored.memory.status, duplicate: stored.duplicate === true })
      }
      return { saved: save, candidates: result }
    },
  }

  const maintain = {
    name: 'memory_maintain',
    description: '维护本地记忆库：stats 查看计数/体积/路径/经验复核统计；duplicates 只读检查完全重复与相似候选；dedupe 仅把完全重复项中较弱的一个软归档（保留强者，可恢复）；prune 预览或归档长期未用、未固定、重要度≤2 的弱记忆；forget 预览自动遗忘到期项（全自动模式还会在后台按保留期自动执行软归档；固定记忆豁免）；backup 生成 SQLite 一致性备份；export 导出全部状态为 JSON；integrity 做 SQLite 完整性检查。prune 与 forget 默认 dryRun=true，只有明确传 dryRun=false 才立即修改。备份/导出为本机明文文件，不删除历史文件，不发送到网络。维护性归档均为软归档，可恢复。',
    parameters: {
      type: 'object', additionalProperties: false, required: ['action'],
      properties: {
        action: { type: 'string', enum: ['stats', 'duplicates', 'dedupe', 'prune', 'forget', 'backup', 'export', 'integrity'] },
        olderThanDays: { type: 'integer', minimum: 1, maximum: 36500, description: '仅 prune：未使用/未更新超过多少天，默认 180。' },
        afterDays: { type: 'integer', minimum: 1, maximum: 3650, description: '仅 forget：重要度 3、完全可信且从未召回时的基准保留天数；默认 90，其余记忆按重要度、置信度与召回次数缩放。' },
        dryRun: { type: 'boolean', description: '仅 prune 与 forget：默认 true 只预览；false 才归档。' },
        limit: { type: 'integer', minimum: 1, maximum: 500, description: '仅 prune 与 forget：本次最多处理条数，默认 100。' },
      },
    },
    output: { schema: { type: 'object', required: ['action'], properties: { action: { type: 'string', enum: ['stats', 'duplicates', 'dedupe', 'prune', 'forget', 'backup', 'export', 'integrity'] } }, additionalProperties: true }, render: renderMaintain },
    async execute(rawArgs) {
      const args = toolArguments(rawArgs)
      return store.maintain(args)
    },
  }

  return [remember, recall, list, update, extract, maintain]
}

export function createApi(store, logger, automation = {}) {
  const policy = {
    autoExtract: automation.autoExtract ?? DEFAULTS.autoExtract,
    autoActivate: automation.autoActivate ?? DEFAULTS.autoActivate,
    autoRecall: automation.autoRecall ?? DEFAULTS.autoRecall,
    autoForget: automation.autoForget ?? DEFAULTS.autoForget,
    autoExperience: automation.autoExperience ?? DEFAULTS.autoExperience,
    experienceStaleAfterDays: automation.experienceStaleAfterDays ?? DEFAULTS.experienceStaleAfterDays,
    injectPrompt: automation.injectPrompt ?? DEFAULTS.injectPrompt,
    forgetAfterDays: automation.forgetAfterDays ?? DEFAULTS.forgetAfterDays,
    autoRecallItems: automation.autoRecallItems ?? DEFAULTS.autoRecallItems,
    forgetCheckIntervalMinutes: automation.forgetCheckIntervalMinutes ?? DEFAULTS.forgetCheckIntervalMinutes,
  }
  const send = (res, status, body) => {
    const text = JSON.stringify(body)
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store',
      'x-content-type-options': 'nosniff', 'content-length': Buffer.byteLength(text),
    })
    res.end(text)
  }
  return async (req, res) => {
    try {
      if (req.headers[HEADER] !== '1') { send(res, 403, { ok: false, error: { code: 'forbidden', message: '缺少 dsh-memory 请求头。' } }); return }
      if (req.method !== 'POST') { res.setHeader('allow', 'POST'); send(res, 405, { ok: false, error: { code: 'method_not_allowed', message: '只接受 POST。' } }); return }
      const declared = Number(req.headers['content-length'] ?? 0)
      if (Number.isFinite(declared) && declared > MAX_BODY) { send(res, 413, { ok: false, error: { code: 'payload_too_large', message: '请求体过大。' } }); return }
      const chunks = []
      let size = 0
      let overflow = false
      await new Promise((resolveRead) => {
        req.on('data', (chunk) => {
          if (overflow) return
          size += chunk.length
          if (size > MAX_BODY) { overflow = true; return }
          chunks.push(chunk)
        })
        req.on('end', resolveRead)
        req.on('error', resolveRead)
        req.on('close', resolveRead)
      })
      if (overflow) { send(res, 413, { ok: false, error: { code: 'payload_too_large', message: '请求体超过 64 KiB。' } }); return }
      let body
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { send(res, 400, { ok: false, error: { code: 'invalid_json', message: '请求体不是有效 JSON。' } }); return }
      if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.action !== 'string') { send(res, 400, { ok: false, error: { code: 'invalid_request', message: '缺少 action。' } }); return }
      const { action, ...payload } = body
      let data
      if (action === 'overview') {
        const stats = store.stats()
        const workspaces = [...new Set([store._currentWorkspace, ...store.db.prepare("SELECT DISTINCT workspace FROM memories WHERE scope = 'workspace' AND workspace != '' ORDER BY workspace").all().map((row) => row.workspace)].filter(Boolean))]
        data = { stats, currentWorkspace: store._currentWorkspace, workspaces, automations: policy, forgetting: store.forgettingStatus(policy.forgetAfterDays), experiences: store.experienceStatus(Number(store.now()), policy.experienceStaleAfterDays) }
      } else if (action === 'list') data = store.list(payload, policy.experienceStaleAfterDays)
      else if (action === 'remember') {
        const saved = store.remember({ ...payload, source_note: payload.source_note || '面板手动添加', confidence: 1, pinned: payload.pinned === true }, { workspace: payload.workspace })
        data = { created: saved.created, promoted: saved.promoted, memory: saved.memory }
      } else if (action === 'review') data = { memory: store.review(payload.id, payload.operation) }
      else if (action === 'update') {
        const { id, operation, ...fields } = payload
        data = { memory: store.update(id, { ...fields, action: operation || 'edit' }) }
      } else if (action === 'maintain') {
        const { operation, ...options } = payload
        const resolved = operation || 'stats'
        data = store.maintain({ ...options, action: resolved, ...(resolved === 'forget' && options.afterDays === undefined ? { afterDays: policy.forgetAfterDays } : {}) })
      }
      else if (action === 'ping') data = { pong: true, now: Date.now() }
      else { send(res, 400, { ok: false, error: { code: 'unknown_action', message: `未知操作：${action}` } }); return }
      send(res, 200, { ok: true, data })
    } catch (error) {
      if (error instanceof MemoryError) {
        const status = error.code === 'not_found' ? 404 : error.code === 'duplicate_exists' ? 409 : error.code === 'secret_blocked' ? 422 : 400
        send(res, status, { ok: false, error: { code: error.code, message: error.message } })
      } else {
        logger?.warn?.('[dsh-memory] API request failed')
        if (!res.headersSent) send(res, 500, { ok: false, error: { code: 'internal_error', message: '记忆库操作失败，请查看 DSH 日志或运行完整性检查。' } })
        else try { res.end() } catch { /* closed */ }
      }
    }
  }
}

export function apply(ctx, config = {}) {
  const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh')
  const dataDir = config.dataDir ? resolve(String(config.dataDir)) : join(dshHome, 'memory')
  const store = new MemoryStore({ dataDir })
  const maxItems = Math.floor(clampNumber(config.maxInjectedItems, 0, 50, DEFAULTS.maxInjectedItems))
  const maxChars = Math.floor(clampNumber(config.maxInjectedChars, 0, 8000, DEFAULTS.maxInjectedChars))
  const autoExtract = config.autoExtract !== false
  const autoActivate = config.autoActivate !== false
  const autoRecall = config.autoRecall !== false
  const autoForget = config.autoForget !== false
  const autoExperience = config.autoExperience !== false
  const experienceStaleAfterDays = Math.floor(clampNumber(config.experienceStaleAfterDays, 1, 3650, DEFAULTS.experienceStaleAfterDays))
  const injectPrompt = config.injectPrompt !== false
  const forgetAfterDays = Math.floor(clampNumber(config.forgetAfterDays, 1, 3650, DEFAULTS.forgetAfterDays))
  const forgetCheckIntervalMinutes = Math.floor(clampNumber(config.forgetCheckIntervalMinutes, 1, 1440, DEFAULTS.forgetCheckIntervalMinutes))
  const autoRecallItems = Math.floor(clampNumber(config.autoRecallItems, 1, 20, DEFAULTS.autoRecallItems))
  const automation = { autoExtract, autoActivate, autoRecall, autoForget, autoExperience, experienceStaleAfterDays, injectPrompt, forgetAfterDays, forgetCheckIntervalMinutes, autoRecallItems }
  const recalledBySession = new Map()
  const errorCode = (error) => error?.code || error?.name || 'error'

  ctx.effect(() => () => store.close())

  for (const definition of buildTools(store, { autoActivate })) {
    ctx.effect(() => ctx.tools.register(definition))
  }

  function runAutoForget() {
    try {
      const result = store.forget({ dryRun: false, afterDays: forgetAfterDays })
      if (result.archived_count > 0) ctx.logger?.info?.(`[dsh-memory] automatic forgetting archived ${result.archived_count} idle memories`)
      return result
    } catch (error) {
      ctx.logger?.warn?.('[dsh-memory] automatic forgetting skipped: ' + errorCode(error))
      return null
    }
  }

  if (autoForget) {
    // A short delayed first pass catches memories whose retention elapsed while
    // DSH was closed. Timers do not keep the host alive and are disposed with
    // the plugin scope.
    const initialTimer = setTimeout(runAutoForget, 5000)
    const intervalTimer = setInterval(runAutoForget, forgetCheckIntervalMinutes * 60_000)
    initialTimer.unref?.()
    intervalTimer.unref?.()
    ctx.effect(() => () => { clearTimeout(initialTimer); clearInterval(intervalTimer) })
  }

  if (injectPrompt) {
    ctx.effect(() => ctx.systemPrompt.section({
      name: 'dsh-memory', order: 76, interpolate: false,
      text: (context) => {
        const session = context?.session
        const sessionId = session?.id ? String(session.id) : ''
        return store.renderPrompt({ sessionId, cwd: session?.header?.cwd || '' }, {
          maxItems, maxChars, autoMode: autoExtract && autoActivate && autoRecall && autoForget, autoExperience,
        })
      },
    }))
    if (autoRecall) {
      // Sections are resolved before agent/pre-step. Dynamic context is
      // resolved again afterwards, just before the model request is committed,
      // so this is the model-visible channel for memories selected for this turn.
      ctx.effect(() => ctx.systemPrompt.context({
        name: 'dsh-memory:auto-recall', order: 300, required: true, interpolate: false,
        text: (context) => {
          const session = context?.session
          const sessionId = session?.id ? String(session.id) : ''
          const recalledIds = recalledBySession.get(sessionId)?.ids || []
          return store.renderRecalledContext({ sessionId, cwd: session?.header?.cwd || '' }, { recalledIds })
        },
      }))
    }
  }

  if (autoExtract || autoRecall || autoForget) {
    // Run before the step is admitted: the model's request is still mutable
    // here and runtime context is refreshed after this waterfall returns.
    // Committed user/message events are too late for the current turn and also
    // include runtime reminders, skill catalogs and workspace instructions,
    // which are not text the owner asked us to remember.
    ctx.effect(() => ctx.on('agent/pre-step', async (payload, next) => {
      try {
        const session = payload?.agent?.session
        if (!session?.id) return next()
        const cwd = session.header?.cwd || ''
        // Subagent prompts are delegated instructions, not the owner talking to
        // their memory. The parent handles the owner's original message.
        if (session.header?.origin === 'subagent') return next()
        const ownerMessages = (Array.isArray(payload.messages) ? payload.messages : [])
          .filter((message) => message?.role === 'user' && message?.source?.kind === 'user')
        const texts = ownerMessages.map((message) => messageText(message)).filter((text) => text.trim())
        if (texts.length === 0) return next()
        if (cwd) store.touchWorkspace(cwd)
        const text = texts.join('\n')
        const sessionId = String(session.id)
        if (autoExtract) {
          for (const ownerText of texts) {
            for (const candidate of extractCandidates(ownerText, { cwd })) {
              store.insertCandidate(candidate, {
                sessionId, seq: 0, activate: autoActivate,
                note: autoActivate ? '对话自动提取（全自动生效）' : '对话自动提取（待用户确认）',
              })
            }
          }
        }
        // Retire memories whose retention already elapsed before selecting this
        // turn's automatic recalls, so stale entries are never silently renewed.
        if (autoForget) runAutoForget()
        if (autoRecall && injectPrompt) {
          const selected = store.autoRecallFor({ sessionId, cwd }, text, { maxItems, maxChars, limit: autoRecallItems })
          if (recalledBySession.size >= 128 && !recalledBySession.has(sessionId)) recalledBySession.delete(recalledBySession.keys().next().value)
          recalledBySession.set(sessionId, { ids: selected.map((memory) => memory.id), at: Date.now() })
        } else {
          recalledBySession.delete(sessionId)
        }
      } catch (error) {
        ctx.logger?.warn?.('[dsh-memory] automatic memory pass skipped: ' + errorCode(error))
      }
      return next()
    }))
  }

  if (autoExperience) {
    const tracker = new ExperienceTracker(store, { activate: autoActivate, now: () => store.now(), staleAfterDays: experienceStaleAfterDays })
    // Post-commit, read-only observer. Each failure has only a bounded, redacted
    // summary persisted; raw arguments and raw output stay in the original log.
    ctx.effect(() => ctx.on('session/event', (session, event) => {
      try { tracker.handle(session, event) }
      catch (error) { ctx.logger?.warn?.('[dsh-memory] experience observation skipped: ' + errorCode(error)) }
    }))
  }

  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: API_PATH, auth: 'required', handler: createApi(store, ctx.logger, automation) }))
}
