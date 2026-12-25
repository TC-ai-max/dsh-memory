import { cleanConfidence, cleanContent, cleanKind, cleanScope, containsSecret, normalizeContent, normalizeWorkspace } from './util.js'

/**
 * Heuristic, local candidate extraction. This is deliberately conservative:
 * it proposes candidates for the owner to confirm; it never promotes them.
 */
const EXPLICIT_CUE = /(?:请|麻烦|帮我|你要|以后|今后)?\s*(?:牢牢)?(?:记住|牢记|记下来|记一下|记下|记好|记录一下)|(?:请|以后|以后都|要)?记得|(?:不要|别)忘了|(?:please\s+)?\b(?:remember|note\s+that|keep\s+in\s+mind|don't\s+forget|do\s+not\s+forget|bear\s+in\s+mind)\b/i
const PRIVACY_OPT_OUT = /(?:不要|别|不用|不需要|请勿)\s*(?:再)?\s*(?:记住|记下|记录|保存|存储|提取)|(?:忘记|忘掉|删掉)\s*(?:刚才|这条|上面|我)|(?:forget|do not save|don't save|do not remember|don't remember)\b/i
const QUESTION = /(?:[?？]\s*$|^(?:你|您)?(?:还)?(?:记不记得|记得吗|记住了吗|记住了没|知道吗)|^(?:do you|did you|can you|are you)\b)/i
const IDENTITY = /(?:我叫|我的名字(?:是|叫)|我的职业(?:是|为)|我是(?:一名|一位|一个)?(?:[^，。！？\n]{0,12})(?:工程师|设计师|医生|老师|学生|开发者|程序员|经理|博士|教授|师|员|生))|(?:\bmy name is\b|\bi(?:'m| am) (?:a|an)\b)/i
const PREFERENCE = /(?:我(?:很|更|最|比较|特别|一直|通常|平时)?(?:喜欢|偏好|偏爱|倾向于|讨厌|不喜欢|习惯)|我的(?:偏好|习惯)(?:是|为)|i\s+(?:really\s+)?(?:like|love|prefer|hate|dislike|usually|always)|my\s+(?:preference|favorite|favourite)\b|\bi'd\s+rather\b)/i
const DECISION = /(?:我(?:们)?(?:已经)?(?:决定|确定|选择|约定|商定)|以后|今后|从今以后|默认(?:使用|用|采用)?|一律|from now on|\bwe(?:'ve|\s+have)?\s+decided\b|\bi(?:'ve|\s+have)?\s+decided\b|\bdefault to\b|\balways use\b)/i
const PROCEDURE = /(?:流程(?:是|为)|步骤(?:是|为|如下)|操作规范|workflow\s*:|runbook\s*:|following steps\s*:)/i
const FIRST_PERSON = /(?:我|本人|我们)|\bI(?:\s|'|’)/i

function stripCues(sentence) {
  let text = sentence.trim().replace(/^(?:[-*•]\s+|\d+[.)、]\s*)+/, '')
  const cn = '请|麻烦|帮我|你要|以后|今后|牢牢'
  text = text.replace(new RegExp(`^(?:(?:顺便|另外|还有|对了)[，, ]*)?(?:${cn})*\\s*(?:记住|牢记|记下来|记一下|记下|记好|记录一下|请记得|要记得|记得|别忘了|不要忘了)(?:这个|这件事|一下)?[：:，,、\\s]*`), (match) => /^(?:以后|今后|从今以后|从现在起)/.test(match) ? '以后' : '')
  text = text.replace(/^(?:please\s+)?(?:remember|note|keep\s+in\s+mind|bear\s+in\s+mind)(?:\s+that)?[：:,]?\s*/i, '')
  text = text.replace(/^(?:please\s+)?(?:don't|do\s+not)\s+forget(?:\s+that)?[：:,]?\s*/i, '')
  text = text.replace(/[，,；;\s]*(?:这件事|这个|这些)?[，,；;\s]*(?:请|帮我)?(?:记住|记下来|记一下|记好|别忘了)(?:了|吧)?[。.!！]*$/, '')
  text = text.replace(/^(?:以后|今后|从今以后|从现在起|from now on)\s*[，,:：]?\s*/i, (match) => {
    if (/^from now on/i.test(match)) return match
    return /^(?:以后|今后|从今以后|从现在起)/.test(match) ? '以后' : ''
  })
  return text.trim()
}

function classify(content, explicit) {
  if (PROCEDURE.test(content)) return 'procedure'
  if (IDENTITY.test(content)) return 'identity'
  if (PREFERENCE.test(content)) return 'preference'
  if (DECISION.test(content)) return 'decision'
  if (explicit && /(?:喜欢|讨厌|偏好|习惯|prefer|hate|dislike|favorite|favourite)/i.test(content)) return 'preference'
  return 'fact'
}

/**
 * Extract likely durable-memory statements from user-authored text.
 * @param {string} input
 * @param {{ cwd?: string | null }} [options]
 */
export function extractCandidates(input, options = {}) {
  if (typeof input !== 'string') return []
  const text = input.replace(/\r\n?/g, '\n').slice(0, 12_000)
  if (!text.trim()) return []
  const parts = text.split(/\n+|(?<=[。！？!?；;])/)
  const seen = new Set()
  const candidates = []
  const workspace = normalizeWorkspace(options.cwd)
  for (const rawPart of parts) {
    if (candidates.length >= 6) break
    const raw = rawPart.trim()
    if (!raw || raw.length > 900 || QUESTION.test(raw) || PRIVACY_OPT_OUT.test(raw)) continue
    const explicit = EXPLICIT_CUE.test(raw)
    let content = explicit ? stripCues(raw) : raw
    content = content.replace(/^[\s>*#•\-]+/, '').replace(/\s+/g, ' ').trim()
    // Drop surrounding matching quotes left by formatting such as “记住：‘…’”.
    if ((content.startsWith('“') && content.endsWith('”')) || (content.startsWith('"') && content.endsWith('"'))) content = content.slice(1, -1).trim()
    if (content.length < 4 || content.length > 500) continue
    if (QUESTION.test(content) || PRIVACY_OPT_OUT.test(content) || containsSecret(content)) continue
    if (!explicit && !(IDENTITY.test(content) || DECISION.test(content) || (FIRST_PERSON.test(content) && PREFERENCE.test(content)))) continue
    const kind = classify(content, explicit)
    // Strip leading cue fragments can leave a lower-case or punctuation fragment.
    if (!/[\p{L}\p{N}]/u.test(content)) continue
    const key = normalizeContent(content)
    if (!key || seen.has(key)) continue
    seen.add(key)
    const scope = kind === 'identity' || kind === 'preference'
      ? 'global'
      : (workspace ? 'workspace' : 'global')
    candidates.push({
      content: cleanContent(content),
      kind: cleanKind(kind),
      scope: cleanScope(scope),
      workspace: scope === 'workspace' ? workspace : '',
      importance: kind === 'identity' || kind === 'decision' || explicit ? 4 : 3,
      confidence: cleanConfidence(explicit ? 0.82 : 0.58),
    })
  }
  return candidates
}

/** Extract plain text from a DSH UserMessage-like value. */
export function messageText(message) {
  if (!message || typeof message !== 'object') return ''
  if (typeof message.content === 'string') return message.content
  if (Array.isArray(message.content)) {
    return message.content.filter((block) => block && block.type === 'text' && typeof block.text === 'string').map((block) => block.text).join('\n')
  }
  if (typeof message.text === 'string') return message.text
  return ''
}
