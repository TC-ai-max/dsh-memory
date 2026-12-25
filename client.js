/**
 * Browser half of dsh-memory.
 *
 * A full-width "记忆" panel in the DSH sidebar: create, search, review,
 * pin, edit, archive/restore, inspect duplicates and manage backups. All data
 * access goes through the same-origin, authenticated host route.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-memory',
  factory: (require) => {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback, useRef } = React

    const NS = 'dsh-memory'
    const API = '/dsh-memory/api'
    const PAGE_SIZE = 30
    const KINDS = ['preference', 'identity', 'fact', 'decision', 'procedure', 'episode']
    const IMPACTS = [1, 2, 3, 4, 5]

    const MESSAGES = {
      zh: {
        nav: '记忆',
        title: '记忆',
        subtitle: '提取 · 存储 · 检索 · 维护 — 只保存在这台电脑',
        newMemory: '新建记忆',
        cancel: '取消',
        save: '保存',
        saving: '保存中…',
        editSave: '保存修改',
        dismiss: '关闭提示',
        edit: '编辑',
        archive: '归档',
        restore: '恢复',
        pin: '固定',
        unpin: '取消固定',
        promote: '采纳',
        reject: '忽略',
        retry: '重试',
        statActive: '生效中',
        statPinned: '固定注入',
        statPending: '待确认',
        statArchived: '已归档',
        autoTitle: '全自动记忆',
        autoDesc: '自动提取并生效 · 自动召回注入 · 自动遗忘闲置记忆 · 观察并加权工具经验',
        autoPartial: '部分自动化',
        autoPartialDesc: '部分自动能力已在配置中关闭，当前按已启用的方式运行。',
        autoRunning: '运行中',
        autoExtract: '自动提取',
        autoActivate: '直接生效',
        autoRecall: '自动召回',
        autoForgetMode: '自动遗忘',
        autoExperience: '经验学习',
        autoOn: '已开启',
        autoOff: '已关闭',
        forgetHeading: '自动遗忘 · 基础保留 {days} 天',
        forgetPolicy: '越重要、越可信、越常被召回，保留越久；固定记忆豁免。',
        forgetEligible: '{count} 条未固定的生效或待确认记忆参与遗忘计时。',
        forgetNext: '下一批预计 {time} 到期',
        forgetDueNow: '{count} 条到期，等待下次自动检查',
        forgetLastRun: '上次自动遗忘 {time}，归档 {count} 条',
        forgetNeverRun: '尚未执行自动遗忘；后台定时检查，重启后也会补查。',
        forgetManualMode: '自动遗忘已在配置中关闭；仍可在下方预览或手动执行。',
        tabActive: '生效中',
        tabPending: '待确认',
        tabArchived: '已归档',
        searchPlaceholder: '搜索记忆内容、标签或来源…',
        searchLabel: '搜索记忆',
        filterKind: '按类型筛选',
        filterScope: '按作用域筛选',
        allKinds: '全部类型',
        allScopes: '全部作用域',
        pendingBanner: '有 {count} 条自动提取的候选等待确认。它们尚未生效，也不会注入对话。',
        reviewNow: '去审核',
        clearFilters: '清空筛选',
        emptyActive: '还没有生效的记忆。点击“新建记忆”，或在对话中直接说“请记住……”。',
        emptyPending: '没有待审核的候选。只有当你在对话中提出值得长期保留的偏好、决定或事实时，它们才会出现在这里。',
        emptyArchived: '没有已归档的记忆。归档和忽略都是可恢复的。',
        emptyFiltered: '没有找到符合条件的记忆。试试更换关键词或清空筛选。',
        loadMore: '加载更多',
        remainingCount: '还有 {count} 条',
        loading: '正在读取本地记忆库…',
        loadingList: '正在加载…',
        listErrorTitle: '暂时无法读取记忆列表',
        unavailableTitle: '记忆面板暂时不可用',
        unavailableDesc: '无法连接到本地记忆库。请确认插件已启用，然后重试。',
        footerVersion: '记忆 v{version} · 本地 SQLite',
        addTitle: '记下一条长期信息',
        addHint: '保存后立即生效。只写入你希望跨会话保留的内容，不要保存密码或密钥。',
        contentLabel: '记忆内容',
        contentPlaceholder: '例如：回答技术问题时先给结论，再给必要的解释。',
        kindLabel: '类型',
        scopeLabel: '作用域',
        scopeGlobal: '全局 · 所有会话',
        scopeWorkspace: '工作区 · 仅当前项目',
        workspaceLabel: '工作区路径',
        workspacePlaceholder: '例如：F:\\项目\\demo',
        scopeHintGlobal: '在你能看到的每个会话中都可检索；固定后也会在这些会话中注入。',
        scopeHintWorkspace: '只在同一个工作区的会话中可检索；固定后仅注入这些会话。',
        importanceLabel: '重要度',
        importanceOption: '{value} / 5',
        tagsLabel: '标签',
        tagsPlaceholder: '用逗号分隔，例如：表达风格, 工作习惯',
        tagsHint: '可选，最多 12 个，每个标签最多 32 个字符。',
        pinnedLabel: '固定并在适用的会话中自动注入',
        pinnedHint: '仅建议用于少量长期关键的偏好或事实。',
        contentRequired: '请输入至少 2 个字符的记忆内容。',
        tagsTooMany: '最多添加 12 个标签。',
        tagTooLong: '每个标签不能超过 32 个字符。',
        workspaceRequired: '作用域为工作区时，请填写工作区路径。',
        kind_preference: '偏好',
        kind_identity: '身份',
        kind_fact: '事实',
        kind_decision: '决定',
        kind_procedure: '流程',
        kind_episode: '经历',
        badgeFixed: '固定注入',
        badgePending: '待确认',
        badgeSuperseded: '已被替代',
        scopeGlobalShort: '全局',
        scopeWorkspaceShort: '工作区',
        scopeSessionShort: '当前会话',
        importanceShort: '重要度 {value}',
        confidenceShort: '置信度 {percent}%',
        sourceManual: '手动添加',
        sourceAuto: '自动提取',
        sourceFrom: '来源：{text}',
        accessCount: '已检索 {count} 次',
        updatedAt: '更新于 {time}',
        editTitle: '编辑记忆',
        editPendingNote: '待确认候选：修改后请点击“采纳”，确认后才会生效。',
        pinOnlyActive: '待确认候选不能固定；请先采纳。',
        saved: '已保存为生效记忆 #{id}。',
        duplicateSaved: '已有等价记忆 #{id}，未重复保存。',
        pinnedOn: '已固定 #{id}，将自动注入适用会话。',
        pinnedOff: '已取消固定 #{id}。',
        promoted: '已采纳 #{id}，现在已生效。',
        rejected: '已忽略 #{id}，可在“已归档”中恢复。',
        archived: '已归档 #{id}，可在“已归档”中恢复。',
        restored: '已恢复 #{id}。',
        updated: '已更新 #{id}。',
        err_not_found: '这条记忆已不存在，请刷新后重试。',
        err_duplicate_exists: '已存在内容等价的记忆，请先编辑当前条目或调整作用域。',
        err_secret_blocked: '内容疑似包含密码、密钥、支付或账号凭据，已阻止保存。',
        err_invalid_content: '内容无效：请输入 2–800 个字符。',
        err_content_too_long: '记忆内容不能超过 800 个字符。',
        err_pending_pin: '待确认候选需要先采纳才能固定。',
        err_workspace_required: '请填写工作区路径。',
        err_invalid_kind: '记忆类型无效。',
        err_invalid_scope: '作用域无效。',
        err_invalid_importance: '重要度必须在 1 到 5 之间。',
        err_too_many_tags: '最多添加 12 个标签。',
        err_tag_too_long: '每个标签不能超过 32 个字符。',
        err_invalid_tags: '标签格式无效。',
        err_network: '无法连接本地记忆库，请确认插件仍在运行。',
        err_internal_error: '记忆库操作失败，请稍后重试或运行完整性检查。',
        maintTitle: '维护与备份',
        maintSubtitle: '检查、整理与导出的所有操作都只在本机进行。',
        maintIntegrity: '检查完整性',
        maintDuplicates: '检查重复',
        maintPrune: '预览弱记忆清理',
        maintBackup: '生成备份',
        maintExport: '导出 JSON',
        maintClear: '清除结果',
        maintNote: '归档是可恢复的，插件不会物理删除记忆。备份与导出是当前电脑上的明文文件，不会上传到网络。',
        maintIntegrityOk: 'SQLite 完整性检查通过。',
        maintIntegrityBad: 'SQLite 完整性检查未通过：{detail}',
        maintJournal: '日志模式：{mode}',
        maintDuplicatesNone: '没有发现完全重复项或高度相似的记忆。',
        maintDuplicatesFound: '发现 {exact} 组完全重复、{similar} 对高度相似。',
        maintSimilar: '相似条目只作提示，不会自动合并，请人工判断。',
        maintExactHint: '完全重复项可保留最强的一条，其余软归档。',
        confirmDedupe: '归档 {count} 组重复项中的较弱条目',
        maintDedupeDone: '已归档 {count} 条重复项，保留的条目仍然生效。',
        maintDedupeNone: '没有需要归档的重复项。',
        maintPrunePreview: '预览：{count} 条弱记忆符合归档规则。',
        maintPruneRule: '规则：生效中或待确认、未固定、重要度 ≤ 2、从未被检索、超过 180 天未更新。',
        maintPruneNone: '没有符合条件的弱记忆，无需清理。',
        maintPruneMany: '单次最多处理 100 条；归档后可以再次预览。',
        confirmPrune: '归档 {count} 条弱记忆',
        maintPruneDone: '已归档 {count} 条弱记忆，可在“已归档”中恢复。',
        maintForget: '预览自动遗忘',
        maintForgetPreview: '预览：{count} 条记忆已超过保留期，将被自动遗忘为已归档。',
        maintForgetNone: '没有超过保留期的记忆，无需遗忘。',
        maintForgetRule: '保留期以 {days} 天为基础，按重要度、置信度与召回次数延长；只处理未固定且生效中或待确认的记忆。',
        maintForgetMany: '单次最多归档 100 条；全自动模式还会在后台定时检查，并在重启后补查。',
        confirmForget: '立即遗忘 {count} 条到期记忆',
        maintForgetDone: '已归档 {count} 条被遗忘的记忆，可在“已归档”中恢复。',
        maintBackupDone: '备份已生成（{size}）。',
        maintExportDone: '已导出 {count} 条记忆（{size}）。',
        maintPath: '位置：{path}',
        maintFailed: '维护操作失败。',
        maintCandidatesLabel: '部分待归档候选：',
        maintExactLabel: '部分完全重复组：',
        maintJournalDb: '本地数据库',
        maintSize: '{size}',
        tabExperience: '经验',
        sourceExperience: '自动经验观察',
        expBadAvoid: '避坑 · 失败路径',
        expBadFlaky: '可能瞬态',
        expBadSuccess: '候选成功路径',
        expBadRetry: '重试成功',
        expReviewPending: '待复核',
        expReviewConfirmed: '已确认',
        expReviewInvalid: '已否定',
        expConfirm: '确认仍有效',
        expInvalidate: '否定',
        expConfirmed: '已确认经验 #{id} 当前仍适用。',
        expInvalidated: '已否定经验 #{id} 并软归档；如判断有误，可在“已归档”恢复。',
        expDetails: '经验详情',
        expEvidenceCount: '{count} 条证据',
        expScene: '适用场景',
        expSymptom: '现象 / 报错',
        expPath: '尝试路径',
        expOutcomeLabel: '观察结果',
        expEvidence: '实际证据',
        expReviewLabel: '复核状态',
        expNeverVerified: '尚未人工确认',
        expVerifiedAt: '最近确认 {time}',
        expReviewPendingWithTime: '待人工复核',
        expStaleBadge: '超过 {days} 天待复核',
        expOutcomeFailed: '失败（已记录避坑）',
        expOutcomeFlaky: '失败后同路径重试成功（可能为瞬态）',
        expOutcomeSucceededAlt: '后续同工具成功（候选替代路径）',
        expOutcomeSucceededRetry: '同路径后续成功',
        expSuccessCount: '成功 {count} 次',
        expFailureCount: '失败 {count} 次',
        expOrderedRelation: '这是同一会话内同工具的顺序关联，并非严格因果证明；请结合当前环境验证。',
        expEvidenceSuccess: '成功',
        expEvidenceFailure: '失败',
        expEvidenceLine: '{kind} · {time} · 调用 {call}',
        expEvidenceSession: '会话 {session}',
        expEvidenceEmpty: '暂无可展示的证据记录。',
        expNoPin: '经验记忆不会固定注入，只在同类任务中按相关度和实际结果加权召回。',
        expAutoHeading: '经验学习 · {total} 条在库',
        expAutoPolicy: '只记录脱敏后的真实失败与同工具后续成功；证据不足时只作候选，不当作严格因果或系统指令。',
        expAutoCounts: '避坑 {failed} 条 · 成功路径 {succeeded} 条 · 可能瞬态 {flaky} 条。',
        expAutoReview: '已人工确认 {confirmed} 条；{due} 条超过 {days} 天未复核。',
        expAutoOff: '自动经验学习已在配置中关闭；已有经验仍可查看和复核。',
        expDueBadge: '{count} 条待复核',
        expDueBanner: '有 {count} 条经验超过复核周期，当前环境可能已经变化。请确认仍有效，或否定并软归档；如果误判，可在“已归档”恢复。',
        expReviewNow: '去复核',
        emptyExperience: '还没有自动观察到的经验。真实工具失败及同工具后续成功会出现在这里。',
        emptyExperienceDue: '没有超过复核周期的经验。',
        err_not_experience: '这条记忆不是经验记录，不能按路径复核。',
        err_invalid_verdict: '复核操作无效。',
        err_invalid_status: '当前状态无法执行此操作；归档的经验请先恢复。',
        err_experience_not_pinned: '经验记忆不固定注入，只在同类任务中按相关度和结果加权召回。',
        err_invalid_experience_filter: '经验筛选条件无效。',
      },
      en: {
        nav: 'Memory',
        title: 'Memory',
        subtitle: 'Extract · Store · Recall · Maintain — kept on this computer only',
        newMemory: 'New memory',
        cancel: 'Cancel',
        save: 'Save',
        saving: 'Saving…',
        editSave: 'Save changes',
        dismiss: 'Dismiss',
        edit: 'Edit',
        archive: 'Archive',
        restore: 'Restore',
        pin: 'Pin',
        unpin: 'Unpin',
        promote: 'Approve',
        reject: 'Dismiss',
        retry: 'Retry',
        statActive: 'Active',
        statPinned: 'Auto-injected',
        statPending: 'Awaiting review',
        statArchived: 'Archived',
        autoTitle: 'Fully automatic memory',
        autoDesc: 'Extract and activate · Recall and inject · Forget idle memories · Observe and weight tool lessons',
        autoPartial: 'Partially automatic',
        autoPartialDesc: 'Some automatic capabilities are disabled in configuration; the rest stay active.',
        autoRunning: 'Running',
        autoExtract: 'Auto extract',
        autoActivate: 'Auto activate',
        autoRecall: 'Auto recall',
        autoForgetMode: 'Auto forget',
        autoExperience: 'Experience learning',
        autoOn: 'On',
        autoOff: 'Off',
        forgetHeading: 'Automatic forgetting · {days}-day baseline',
        forgetPolicy: 'More important, more confident and more frequently recalled memories last longer; pinned memories are exempt.',
        forgetEligible: '{count} unpinned active or pending memories are on a forgetting clock.',
        forgetNext: 'Next expiration expected {time}',
        forgetDueNow: '{count} due, waiting for the next automatic check',
        forgetLastRun: 'Last automatic forgetting {time}: archived {count}',
        forgetNeverRun: 'No automatic forgetting run yet; scheduled checks also catch up after restart.',
        forgetManualMode: 'Automatic forgetting is disabled in configuration; you can still preview or run it below.',
        tabActive: 'Active',
        tabPending: 'Pending',
        tabArchived: 'Archived',
        searchPlaceholder: 'Search content, tags or source…',
        searchLabel: 'Search memories',
        filterKind: 'Filter by kind',
        filterScope: 'Filter by scope',
        allKinds: 'All kinds',
        allScopes: 'All scopes',
        pendingBanner: '{count} extracted candidates are waiting for review. They are not active and are never injected into conversations.',
        reviewNow: 'Review now',
        clearFilters: 'Clear filters',
        emptyActive: 'No active memories yet. Choose “New memory”, or simply say “Remember that…” in a conversation.',
        emptyPending: 'No candidates to review. Preferences, decisions and facts worth keeping appear here when you mention them in a conversation.',
        emptyArchived: 'No archived memories. Archiving and dismissing are reversible.',
        emptyFiltered: 'No memories match these filters. Try another keyword or clear the filters.',
        loadMore: 'Load more',
        remainingCount: '{count} more',
        loading: 'Reading your local memory library…',
        loadingList: 'Loading…',
        listErrorTitle: 'The memory list could not be loaded',
        unavailableTitle: 'Memory is temporarily unavailable',
        unavailableDesc: 'Could not reach the local memory library. Confirm that the plugin is enabled, then try again.',
        footerVersion: 'Memory v{version} · local SQLite',
        addTitle: 'Write down something worth keeping',
        addHint: 'Saved memories become active immediately. Keep only what you want to remember across conversations; never store passwords or keys.',
        contentLabel: 'Memory',
        contentPlaceholder: 'For example: When answering technical questions, give the conclusion first, then the necessary explanation.',
        kindLabel: 'Kind',
        scopeLabel: 'Scope',
        scopeGlobal: 'Global · all conversations',
        scopeWorkspace: 'Workspace · this project only',
        workspaceLabel: 'Workspace path',
        workspacePlaceholder: 'For example: F:\\projects\\demo',
        scopeHintGlobal: 'Searchable in every conversation you can see; pinned memories are injected there too.',
        scopeHintWorkspace: 'Searchable only in conversations in the same workspace; pinned memories are injected only there.',
        importanceLabel: 'Importance',
        importanceOption: '{value} / 5',
        tagsLabel: 'Tags',
        tagsPlaceholder: 'Comma separated, for example: communication, habits',
        tagsHint: 'Optional, up to 12 tags with at most 32 characters each.',
        pinnedLabel: 'Pin and auto-inject in applicable conversations',
        pinnedHint: 'Reserve pinned memories for a small number of durable, important preferences or facts.',
        contentRequired: 'Enter at least 2 characters for the memory.',
        tagsTooMany: 'Add no more than 12 tags.',
        tagTooLong: 'Each tag must be at most 32 characters.',
        workspaceRequired: 'Enter a workspace path when the scope is Workspace.',
        kind_preference: 'Preference',
        kind_identity: 'Identity',
        kind_fact: 'Fact',
        kind_decision: 'Decision',
        kind_procedure: 'Procedure',
        kind_episode: 'Experience',
        badgeFixed: 'Auto-injected',
        badgePending: 'Pending',
        badgeSuperseded: 'Superseded',
        scopeGlobalShort: 'Global',
        scopeWorkspaceShort: 'Workspace',
        scopeSessionShort: 'This session',
        importanceShort: 'Importance {value}',
        confidenceShort: 'Confidence {percent}%',
        sourceManual: 'Added manually',
        sourceAuto: 'Extracted automatically',
        sourceFrom: 'Source: {text}',
        accessCount: 'Recalled {count} times',
        updatedAt: 'Updated {time}',
        editTitle: 'Edit memory',
        editPendingNote: 'This is a candidate. After editing, choose “Approve” to make it active.',
        pinOnlyActive: 'Pending candidates cannot be pinned. Approve this memory first.',
        saved: 'Saved as active memory #{id}.',
        duplicateSaved: 'An equivalent memory #{id} already exists; nothing was duplicated.',
        pinnedOn: 'Pinned #{id}; it will be auto-injected in applicable conversations.',
        pinnedOff: 'Unpinned #{id}.',
        promoted: 'Approved #{id}; it is now active.',
        rejected: 'Dismissed #{id}. You can restore it from Archived.',
        archived: 'Archived #{id}. You can restore it from Archived.',
        restored: 'Restored #{id}.',
        updated: 'Updated #{id}.',
        err_not_found: 'This memory no longer exists. Refresh and try again.',
        err_duplicate_exists: 'An equivalent memory already exists. Edit that entry or change the scope.',
        err_secret_blocked: 'The content looks like it contains a password, key, payment or account credential, so it was blocked.',
        err_invalid_content: 'Invalid content: enter between 2 and 800 characters.',
        err_content_too_long: 'A memory can be at most 800 characters.',
        err_pending_pin: 'Approve a pending candidate before pinning it.',
        err_workspace_required: 'Enter a workspace path.',
        err_invalid_kind: 'Invalid memory kind.',
        err_invalid_scope: 'Invalid scope.',
        err_invalid_importance: 'Importance must be between 1 and 5.',
        err_too_many_tags: 'Add no more than 12 tags.',
        err_tag_too_long: 'Each tag must be at most 32 characters.',
        err_invalid_tags: 'The tags are invalid.',
        err_network: 'Could not reach the local memory library. Confirm that the plugin is still running.',
        err_internal_error: 'The memory library operation failed. Try again or run the integrity check.',
        maintTitle: 'Maintenance & backup',
        maintSubtitle: 'Every check, cleanup and export happens on this computer only.',
        maintIntegrity: 'Check integrity',
        maintDuplicates: 'Find duplicates',
        maintPrune: 'Preview weak-memory cleanup',
        maintBackup: 'Create backup',
        maintExport: 'Export JSON',
        maintClear: 'Clear result',
        maintNote: 'Archiving is reversible; the plugin never physically deletes memories. Backups and exports are plain-text files on this computer and are never uploaded.',
        maintIntegrityOk: 'SQLite integrity check passed.',
        maintIntegrityBad: 'SQLite integrity check failed: {detail}',
        maintJournal: 'Journal mode: {mode}',
        maintDuplicatesNone: 'No exact duplicates or highly similar memories were found.',
        maintDuplicatesFound: 'Found {exact} exact duplicate groups and {similar} highly similar pairs.',
        maintSimilar: 'Similar entries are advisory only and are never merged automatically. Review them yourself.',
        maintExactHint: 'For exact duplicates, the strongest entry can be kept and the rest soft-archived.',
        confirmDedupe: 'Archive weaker entries in {count} duplicate groups',
        maintDedupeDone: 'Archived {count} duplicates; the kept entries remain active.',
        maintDedupeNone: 'There are no duplicates to archive.',
        maintPrunePreview: 'Preview: {count} weak memories match the archive rule.',
        maintPruneRule: 'Rule: active or pending, unpinned, importance ≤ 2, never recalled, untouched for more than 180 days.',
        maintPruneNone: 'No weak memories match. Nothing to clean up.',
        maintPruneMany: 'At most 100 entries are processed per run; preview again after archiving.',
        confirmPrune: 'Archive {count} weak memories',
        maintPruneDone: 'Archived {count} weak memories. Restore them from Archived if needed.',
        maintForget: 'Preview automatic forgetting',
        maintForgetPreview: 'Preview: {count} memories have passed their retention period and will be soft-archived by automatic forgetting.',
        maintForgetNone: 'No memories have passed their retention period.',
        maintForgetRule: 'Retention starts at {days} days and extends with importance, confidence and recalled use. Only unpinned active or pending memories are eligible.',
        maintForgetMany: 'At most 100 entries are archived per run; fully automatic mode also checks in the background and after restart.',
        confirmForget: 'Forget {count} expired memories now',
        maintForgetDone: 'Archived {count} forgotten memories. Restore them from Archived if needed.',
        maintBackupDone: 'Backup created ({size}).',
        maintExportDone: 'Exported {count} memories ({size}).',
        maintPath: 'Location: {path}',
        maintFailed: 'The maintenance operation failed.',
        maintCandidatesLabel: 'Sample candidates to archive:',
        maintExactLabel: 'Sample duplicate groups:',
        maintJournalDb: 'Local database',
        maintSize: '{size}',
        tabExperience: 'Experience',
        sourceExperience: 'Observed automatically',
        expBadAvoid: 'Avoid · failed path',
        expBadFlaky: 'Possibly transient',
        expBadSuccess: 'Candidate working path',
        expBadRetry: 'Retry succeeded',
        expReviewPending: 'Needs review',
        expReviewConfirmed: 'Confirmed',
        expReviewInvalid: 'Rejected',
        expConfirm: 'Still valid',
        expInvalidate: 'Reject',
        expConfirmed: 'Confirmed that experience #{id} still applies.',
        expInvalidated: 'Rejected experience #{id} and soft-archived it. Restore it from Archived if this was a mistake.',
        expDetails: 'Experience details',
        expEvidenceCount: '{count} evidence records',
        expScene: 'Applies when',
        expSymptom: 'Observed problem',
        expPath: 'Attempted path',
        expOutcomeLabel: 'Observed outcome',
        expEvidence: 'Actual evidence',
        expReviewLabel: 'Review state',
        expNeverVerified: 'Not yet confirmed by the owner',
        expVerifiedAt: 'Last confirmed {time}',
        expReviewPendingWithTime: 'Waiting for owner review',
        expStaleBadge: 'Needs review after {days} days',
        expOutcomeFailed: 'Failed (remembered as a path to avoid)',
        expOutcomeFlaky: 'Succeeded on retry of the same path (possibly transient)',
        expOutcomeSucceededAlt: 'Later success with the same tool (candidate alternative)',
        expOutcomeSucceededRetry: 'Later success on the same path',
        expSuccessCount: '{count} successes',
        expFailureCount: '{count} failures',
        expOrderedRelation: 'This is an order-based association between calls to the same tool in one session, not proof of cause and effect. Verify it in the current environment.',
        expEvidenceSuccess: 'Success',
        expEvidenceFailure: 'Failure',
        expEvidenceLine: '{kind} · {time} · call {call}',
        expEvidenceSession: 'Session {session}',
        expEvidenceEmpty: 'No evidence records to display.',
        expNoPin: 'Experience memories are never pinned for every turn. They are weighted only for related tasks based on relevance and actual outcomes.',
        expAutoHeading: 'Experience learning · {total} in library',
        expAutoPolicy: 'Records only redacted real failures and later successes with the same tool. An association remains a candidate, never a causal proof or a system instruction.',
        expAutoCounts: '{failed} paths to avoid · {succeeded} working paths · {flaky} possibly transient.',
        expAutoReview: '{confirmed} confirmed by the owner; {due} not reviewed for over {days} days.',
        expAutoOff: 'Automatic experience learning is off in configuration; existing lessons can still be inspected and reviewed.',
        expDueBadge: '{count} need review',
        expDueBanner: '{count} lessons are past their review interval and the environment may have changed. Confirm that each still applies, or reject and soft-archive it; restore from Archived if that was a mistake.',
        expReviewNow: 'Review now',
        emptyExperience: 'No automatically observed lessons yet. Real tool failures and later successful calls to the same tool will appear here.',
        emptyExperienceDue: 'No lessons have passed their review interval.',
        err_not_experience: 'This memory is not an observed lesson and cannot be path-reviewed.',
        err_invalid_verdict: 'Invalid review decision.',
        err_invalid_status: 'This action is unavailable in the current state. Restore an archived lesson first.',
        err_experience_not_pinned: 'Lesson memories are not pinned for every turn; they are weighted only for related tasks using relevance and actual outcomes.',
        err_invalid_experience_filter: 'Invalid lesson filter.',
      },
    }

    function makeT(props) {
      return (key, vars) => {
        let text
        try {
          if (typeof props?.t === 'function') text = props.t(key, vars)
        } catch { /* fall through to bundled copy */ }
        if (typeof text !== 'string' || text.length === 0 || text === key) {
          text = MESSAGES.zh[key] || key
        }
        if (vars) {
          for (const [name, value] of Object.entries(vars)) text = text.split('{' + name + '}').join(String(value))
        }
        return text
      }
    }

    const cx = (...parts) => parts.filter(Boolean).join(' ')

    const ICONS = {
      memory: '<rect x="4" y="3.5" width="16" height="17" rx="4"/><path d="M8.5 3.5v7l3.5-2.2 3.5 2.2v-7"/><path d="M8.5 15.5h7"/><path d="M8.5 18.5h4"/>',
      search: '<circle cx="10.8" cy="10.8" r="6.6"/><path d="m15.7 15.7 4.3 4.3"/>',
      plus: '<path d="M12 5v14M5 12h14"/>',
      pin: '<path d="M12 16v5"/><path d="M8.5 3.5h7l-1 6.2 2.5 3.3v1.5h-10V13l2.5-3.3-1-6.2Z"/>',
      edit: '<path d="M4 20h4l10-10-4-4L4 16v4Z"/><path d="m12.5 6.5 4 4"/>',
      archive: '<rect x="4" y="4" width="16" height="4" rx="1"/><path d="M5 8v11h14V8M9.5 12h5"/>',
      restore: '<path d="M4 11a8 8 0 1 1 2.3 5.7"/><path d="M4 5v6h6"/>',
      check: '<path d="m5 12 4.5 4.5L19 7"/>',
      x: '<path d="M6 6l12 12M18 6 6 18"/>',
      shield: '<path d="M12 3 4.5 6v5.5c0 4.5 3.2 7.8 7.5 9.5 4.3-1.7 7.5-5 7.5-9.5V6L12 3Z"/><path d="m8.5 12 2.3 2.3 4.7-4.8"/>',
      database: '<ellipse cx="12" cy="6" rx="7.5" ry="3"/><path d="M4.5 6v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6"/><path d="M4.5 12v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6"/>',
      copy: '<rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
      download: '<path d="M12 3v12m0 0-4-4m4 4 4-4M5 20h14"/>',
      sparkles: '<path d="m12 3 1.7 4.8L18.5 9.5l-4.8 1.7L12 16l-1.7-4.8L5.5 9.5l4.8-1.7L12 3Z"/><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z"/>',
      layers: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/>',
      clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
      alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5"/><path d="M12 16.5h.01"/>',
    }

    function Icon({ name, size = 16, className }) {
      return h('svg', {
        className: cx('dm-icon', className),
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, focusable: false,
        dangerouslySetInnerHTML: { __html: ICONS[name] || '' },
      })
    }

    const NAV_ICON = h('svg', {
      width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
      strokeWidth: 1.55, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: false,
      dangerouslySetInnerHTML: { __html: ICONS.memory },
    })

    const CSS = `
.dm-root{height:100%;min-height:0;overflow-y:auto;overflow-x:hidden;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-family:inherit;-webkit-font-smoothing:antialiased}
.dm-root *,.dm-root *::before,.dm-root *::after{box-sizing:border-box}
.dm-root button,.dm-root input,.dm-root select,.dm-root textarea{font-family:inherit}
.dm-shell{position:relative;width:100%;max-width:1060px;margin:0 auto;padding:30px 30px 64px}
.dm-glow{position:absolute;z-index:0;top:-90px;right:-70px;width:360px;height:260px;pointer-events:none;border-radius:50%;background:var(--dsw-alias-brand-primary);opacity:.065;filter:blur(64px)}
.dm-shell>*:not(.dm-glow){position:relative;z-index:1}
.dm-hero{display:flex;align-items:center;justify-content:space-between;gap:18px;flex-wrap:wrap;margin-bottom:22px}
.dm-brand{display:flex;align-items:center;gap:13px;min-width:0}
.dm-brand-mark{flex:none;display:grid;place-items:center;width:46px;height:46px;border-radius:13px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary)}
.dm-brand-text{min-width:0}
.dm-title{margin:0;font-size:25px;line-height:1.25;font-weight:650;letter-spacing:-.02em;color:var(--dsw-alias-label-primary)}
.dm-subtitle{margin:4px 0 0;font-size:12.5px;line-height:1.55;color:var(--dsw-alias-label-tertiary)}
.dm-icon{display:block;flex:none}
.dm-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:34px;padding:7px 13px;border:1px solid var(--dsw-alias-border-l2);border-radius:9px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:13px;font-weight:550;line-height:1.25;white-space:nowrap;cursor:pointer;transition:background .14s ease,border-color .14s ease,opacity .14s ease}
.dm-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);border-color:var(--dsw-alias-label-tertiary)}
.dm-btn:focus-visible,.dm-input:focus-visible,.dm-select:focus-visible,.dm-textarea:focus-visible,.dm-tab:focus-visible,.dm-check input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dm-btn:disabled{opacity:.5;cursor:default}
.dm-btn-primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-on-color)}
.dm-btn-primary:hover:not(:disabled){background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);opacity:.9}
.dm-btn-quiet{border-color:transparent;background:transparent;color:var(--dsw-alias-label-secondary)}
.dm-btn-danger{color:var(--dsw-alias-state-error-primary)}
.dm-btn-pin-active{color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-bg-layer-2)}
.dm-btn-sm{min-height:29px;padding:5px 9px;border-radius:7px;font-size:12px;gap:4px}
.dm-btn-lg{min-height:38px;padding:9px 15px;border-radius:10px}
.dm-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:16px}
.dm-stat{position:relative;overflow:hidden;padding:14px 16px 13px;border:1px solid var(--dsw-alias-border-l1);border-radius:13px;background:var(--dsw-alias-bg-layer-1)}
.dm-stat-top{display:flex;align-items:center;gap:6px;color:var(--dsw-alias-label-tertiary);font-size:11.5px;line-height:1.35;font-weight:550;letter-spacing:.02em}
.dm-stat-value{margin-top:5px;font-size:26px;line-height:1.15;font-weight:650;letter-spacing:-.025em;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary)}
.dm-stat-value-brand{color:var(--dsw-alias-brand-primary)}
.dm-stat-value-warn{color:var(--dsw-alias-state-warn-primary)}
.dm-stat-note{margin-top:3px;font-size:10.5px;line-height:1.4;color:var(--dsw-alias-label-tertiary)}
.dm-auto{margin-bottom:16px;padding:14px 16px 13px;border:1px solid var(--dsw-alias-border-l1);border-radius:13px;background:var(--dsw-alias-bg-layer-1);animation:dm-rise .18s ease-out}
.dm-auto-on{box-shadow:inset 3px 0 0 var(--dsw-alias-brand-primary)}
.dm-auto-main{display:flex;align-items:flex-start;gap:11px}
.dm-auto-icon{display:grid;place-items:center;width:34px;height:34px;flex:none;border-radius:10px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
.dm-auto-on .dm-auto-icon{color:var(--dsw-alias-brand-primary)}
.dm-auto-copy{min-width:0;flex:1}
.dm-auto-title-row{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.dm-auto-title{margin:0;font-size:13.5px;line-height:1.45;font-weight:620;color:var(--dsw-alias-label-primary)}
.dm-auto-badge{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary);font-size:10.5px;font-weight:600;line-height:1.55}
.dm-auto-badge::before{content:'';width:5px;height:5px;border-radius:50%;background:currentColor}
.dm-auto-badge-off{color:var(--dsw-alias-state-warn-primary)}
.dm-auto-desc{margin:3px 0 0;font-size:11.5px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.dm-auto-modes{display:flex;flex-wrap:wrap;gap:6px;margin-top:11px;padding-top:11px;border-top:1px solid var(--dsw-alias-border-l1)}
.dm-auto-mode{display:inline-flex;align-items:center;gap:4px;padding:3px 7px;border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-tertiary);font-size:10.5px;font-weight:550;line-height:1.5}
.dm-auto-mode-on{color:var(--dsw-alias-label-primary)}
.dm-auto-mode-on .dm-icon{color:var(--dsw-alias-brand-primary)}
.dm-forget{margin-top:11px;padding:10px 11px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-base)}
.dm-forget-head{display:flex;align-items:center;flex-wrap:wrap;gap:6px 8px;font-size:11.5px;line-height:1.55;font-weight:600;color:var(--dsw-alias-label-secondary)}
.dm-forget-head .dm-icon{color:var(--dsw-alias-label-tertiary)}
.dm-forget-due{margin-left:auto;padding:1px 6px;border-radius:5px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-state-warn-primary);font-size:10.5px;font-weight:550}
.dm-forget-line{margin:4px 0 0;font-size:10.8px;line-height:1.65;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}
.dm-banner{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:16px;padding:11px 13px 11px 15px;border:1px solid var(--dsw-alias-state-warn-primary);border-radius:11px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:12.5px;line-height:1.55}
.dm-banner-text{display:flex;align-items:center;gap:9px;min-width:0;flex:1 1 260px}
.dm-banner-text .dm-icon{color:var(--dsw-alias-state-warn-primary)}
.dm-form{margin-bottom:18px;padding:18px 20px 17px;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:var(--dsw-alias-bg-layer-1);animation:dm-rise .18s ease-out}
.dm-form-head{margin-bottom:14px}
.dm-form-title{margin:0;font-size:15px;line-height:1.4;font-weight:620;color:var(--dsw-alias-label-primary)}
.dm-form-hint{margin:4px 0 0;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-tertiary)}
.dm-field{display:flex;flex-direction:column;gap:5px;min-width:0;margin-bottom:12px}
.dm-field-label{display:flex;align-items:center;gap:5px;font-size:12px;line-height:1.4;font-weight:600;color:var(--dsw-alias-label-secondary)}
.dm-field-hint{margin:0;font-size:11px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}
.dm-input,.dm-select,.dm-textarea{display:block;width:100%;min-width:0;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l2);border-radius:8px;font-size:13px;line-height:1.5;padding:8px 10px;transition:border-color .14s ease}
.dm-input::placeholder,.dm-textarea::placeholder{color:var(--dsw-alias-label-tertiary);opacity:.8}
.dm-input:hover:not(:disabled),.dm-select:hover:not(:disabled),.dm-textarea:hover:not(:disabled){border-color:var(--dsw-alias-label-tertiary)}
.dm-input:focus,.dm-select:focus,.dm-textarea:focus{outline:none;border-color:var(--dsw-alias-brand-primary)}
.dm-input:disabled,.dm-select:disabled,.dm-textarea:disabled{opacity:.55;cursor:default}
.dm-textarea{display:block;resize:vertical;min-height:84px;line-height:1.65}
.dm-grid-3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.dm-grid-3 .dm-field{margin-bottom:11px}
.dm-check{display:flex;align-items:flex-start;gap:8px;margin:2px 0 0;font-size:12.5px;line-height:1.55;color:var(--dsw-alias-label-secondary);cursor:pointer}
.dm-check input{flex:none;width:15px;height:15px;margin:2px 0 0;accent-color:var(--dsw-alias-brand-primary);cursor:pointer}
.dm-check input:disabled{cursor:default}
.dm-form-foot{display:flex;align-items:center;justify-content:flex-end;gap:8px;margin-top:15px;padding-top:13px;border-top:1px solid var(--dsw-alias-border-l1)}
.dm-form-error,.dm-edit-error{margin:9px 0 0;padding:8px 10px;border:1px solid var(--dsw-alias-state-error-primary);border-radius:8px;font-size:12px;line-height:1.55;color:var(--dsw-alias-state-error-primary)}
.dm-toolbar{display:flex;align-items:center;flex-wrap:wrap;gap:9px;margin-bottom:14px}
.dm-tabs{display:inline-flex;align-items:center;gap:2px;padding:3px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}
.dm-tab{display:inline-flex;align-items:center;gap:6px;min-height:29px;padding:5px 11px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);font-size:12.5px;font-weight:550;line-height:1.3;cursor:pointer;white-space:nowrap}
.dm-tab:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dm-tab[aria-selected="true"]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dm-tab-count{display:inline-grid;place-items:center;min-width:18px;height:17px;padding:0 5px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-tertiary);font-size:10px;font-weight:600;font-variant-numeric:tabular-nums}
.dm-tab[aria-selected="true"] .dm-tab-count{color:var(--dsw-alias-brand-primary)}
.dm-search{position:relative;flex:1 1 220px;min-width:170px}
.dm-search .dm-icon{position:absolute;left:10px;top:50%;transform:translateY(-50%);color:var(--dsw-alias-label-tertiary);pointer-events:none}
.dm-search .dm-input{padding-left:33px;height:35px}
.dm-select{padding-right:26px;cursor:pointer}
.dm-toolbar .dm-select{flex:0 1 auto;width:auto;max-width:160px;height:35px;padding-top:6px;padding-bottom:6px;font-size:12.5px}
.dm-list{display:flex;flex-direction:column;gap:10px}
.dm-card{padding:15px 17px 13px;border:1px solid var(--dsw-alias-border-l1);border-radius:13px;background:var(--dsw-alias-bg-layer-1);animation:dm-rise .18s ease-out}
.dm-card:hover{border-color:var(--dsw-alias-border-l2)}
.dm-card-pending{border-left:3px solid var(--dsw-alias-state-warn-primary);padding-left:15px}
.dm-card-editing{border-color:var(--dsw-alias-brand-primary)}
.dm-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px 14px;flex-wrap:wrap;margin-bottom:9px}
.dm-card-meta{display:flex;align-items:center;flex-wrap:wrap;gap:5px 6px;min-height:26px;min-width:0;flex:1 1 200px}
.dm-kind{display:inline-flex;align-items:center;height:22px;padding:0 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:11px;font-weight:600;line-height:1;white-space:nowrap}
.dm-kind-preference{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.dm-kind-decision{color:var(--dsw-alias-state-business-primary);border-color:var(--dsw-alias-state-business-primary)}
.dm-chip{display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 7px;border-radius:6px;color:var(--dsw-alias-label-tertiary);font-size:11px;font-weight:500;line-height:1;white-space:nowrap}
.dm-chip-brand{color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2)}
.dm-chip-warn{color:var(--dsw-alias-state-warn-primary);background:var(--dsw-alias-bg-layer-2)}
.dm-chip-success{color:var(--dsw-alias-state-success-primary);background:var(--dsw-alias-bg-layer-2)}
.dm-chip-danger{color:var(--dsw-alias-state-error-primary);background:var(--dsw-alias-bg-layer-2)}
.dm-banner-exp{border-color:var(--dsw-alias-state-business-primary)}
.dm-banner-exp .dm-banner-text .dm-icon{color:var(--dsw-alias-state-business-primary)}
.dm-scope-path{display:inline-block;max-width:210px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:bottom;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:10.5px;color:var(--dsw-alias-label-tertiary)}
.dm-actions{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:5px;flex:none}
.dm-content{margin:0;font-size:14px;line-height:1.72;font-weight:400;color:var(--dsw-alias-label-primary);white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word}
.dm-tags{display:flex;flex-wrap:wrap;gap:5px;margin-top:10px}
.dm-tag{display:inline-flex;align-items:center;max-width:100%;padding:2px 7px;border-radius:5px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:10.5px;line-height:1.5;overflow-wrap:anywhere}
.dm-tag::before{content:'#';opacity:.55;margin-right:1px}
.dm-exp{margin-top:11px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-base);overflow:hidden}
.dm-exp-summary{display:flex;align-items:center;flex-wrap:wrap;gap:6px;padding:8px 10px;font-size:11.5px;line-height:1.5;font-weight:600;color:var(--dsw-alias-label-secondary);cursor:pointer;list-style:none}
.dm-exp-summary::-webkit-details-marker{display:none}
.dm-exp-summary::before{content:'▸';font-size:11px;color:var(--dsw-alias-label-tertiary);transition:transform .14s ease}
.dm-exp[open]>.dm-exp-summary::before{transform:rotate(90deg)}
.dm-exp-summary .dm-icon{color:var(--dsw-alias-brand-primary)}
.dm-exp-count{margin-left:auto;color:var(--dsw-alias-label-tertiary);font-weight:500}
.dm-exp-body{padding:2px 11px 11px;border-top:1px solid var(--dsw-alias-border-l1)}
.dm-exp-grid{margin:0;padding:8px 0 0;display:grid;gap:5px}
.dm-exp-row{display:grid;grid-template-columns:82px minmax(0,1fr);gap:8px;align-items:start;font-size:11.5px;line-height:1.65}
.dm-exp-label{color:var(--dsw-alias-label-tertiary);font-weight:550}
.dm-exp-value{margin:0;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere;white-space:pre-wrap}
.dm-exp-mono{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:10.8px}
.dm-exp-ev-head{margin-top:9px;padding-top:8px;border-top:1px dashed var(--dsw-alias-border-l1);font-size:11.5px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.dm-exp-evidence{list-style:none;margin:5px 0 0;padding:0;display:flex;flex-direction:column;gap:5px}
.dm-exp-ev-item{padding:6px 8px;border-radius:7px;background:var(--dsw-alias-bg-layer-1);font-size:11px;line-height:1.6}
.dm-exp-ev-meta{color:var(--dsw-alias-label-tertiary);font-size:10.5px;overflow-wrap:anywhere}
.dm-exp-ev-excerpt{margin-top:2px;color:var(--dsw-alias-label-secondary);white-space:pre-wrap;overflow-wrap:anywhere}
.dm-exp-rel{margin:7px 0 0;font-size:10.8px;line-height:1.65;color:var(--dsw-alias-label-tertiary)}
.dm-card-foot{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px 12px;margin-top:11px;padding-top:9px;border-top:1px solid var(--dsw-alias-border-l1);font-size:10.5px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}
.dm-foot-group{display:flex;align-items:center;flex-wrap:wrap;gap:4px 10px;min-width:0}
.dm-source{display:inline-block;max-width:270px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dm-edit-form{padding-top:2px}
.dm-edit-head{display:flex;align-items:center;gap:6px;margin-bottom:8px;font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.dm-edit-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:2px}
.dm-edit-grid .dm-field{margin-bottom:8px}
.dm-edit-pin{margin-top:4px}
.dm-edit-note{margin:6px 0 0;font-size:11px;line-height:1.55;color:var(--dsw-alias-label-tertiary)}
.dm-edit-actions{display:flex;justify-content:flex-end;gap:7px;margin-top:12px}
.dm-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;min-height:220px;padding:30px 24px;border:1px dashed var(--dsw-alias-border-l2);border-radius:13px;background:var(--dsw-alias-bg-layer-1)}
.dm-empty-icon{display:grid;place-items:center;width:46px;height:46px;margin-bottom:11px;border-radius:14px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-tertiary)}
.dm-empty-text{max-width:530px;margin:0;font-size:12.5px;line-height:1.7;color:var(--dsw-alias-label-secondary)}
.dm-empty-action{margin-top:12px}
.dm-list-status{display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;margin:0;padding:8px;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary);text-align:center}
.dm-spinner{display:inline-block;width:13px;height:13px;flex:none;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;vertical-align:middle;animation:dm-spin .8s linear infinite}
.dm-error-box{display:flex;flex-direction:column;align-items:center;text-align:center;gap:8px;padding:32px 24px;border:1px solid var(--dsw-alias-state-error-primary);border-radius:13px;background:var(--dsw-alias-bg-layer-1)}
.dm-error-icon{color:var(--dsw-alias-state-error-primary)}
.dm-error-title{margin:0;font-size:14px;line-height:1.5;font-weight:620;color:var(--dsw-alias-label-primary)}
.dm-error-text{margin:0;max-width:480px;font-size:12px;line-height:1.65;color:var(--dsw-alias-label-secondary);white-space:pre-wrap;overflow-wrap:anywhere}
.dm-fatal{display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:70%;padding:48px 28px;text-align:center}
.dm-fatal .dm-title{font-size:19px}
.dm-fatal .dm-error-text{margin:6px 0 14px}
.dm-loading{display:flex;align-items:center;justify-content:center;gap:8px;min-height:260px;color:var(--dsw-alias-label-tertiary);font-size:12.5px}
.dm-maint{margin-top:24px;padding:17px 19px 16px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1)}
.dm-maint-head{display:flex;align-items:flex-start;gap:10px;margin-bottom:12px}
.dm-maint-icon{display:grid;place-items:center;width:32px;height:32px;flex:none;border-radius:9px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
.dm-maint-title{margin:0;font-size:14px;line-height:1.4;font-weight:620;color:var(--dsw-alias-label-primary)}
.dm-maint-sub{margin:3px 0 0;font-size:11.5px;line-height:1.55;color:var(--dsw-alias-label-tertiary)}
.dm-maint-actions{display:flex;align-items:center;flex-wrap:wrap;gap:7px}
.dm-maint-actions .dm-btn{font-size:12px;min-height:32px;padding:6px 10px}
.dm-maintain-feedback{margin-top:12px;padding:11px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-base);font-size:12px;line-height:1.6;color:var(--dsw-alias-label-primary);animation:dm-rise .18s ease-out}
.dm-maintain-feedback-success{border-color:var(--dsw-alias-state-success-primary)}
.dm-maintain-feedback-error{border-color:var(--dsw-alias-state-error-primary)}
.dm-maintain-feedback-warn{border-color:var(--dsw-alias-state-warn-primary)}
.dm-feedback-title{display:flex;align-items:flex-start;gap:7px;font-weight:550}
.dm-feedback-title .dm-icon{margin-top:2px}
.dm-feedback-success .dm-icon{color:var(--dsw-alias-state-success-primary)}
.dm-feedback-error .dm-icon{color:var(--dsw-alias-state-error-primary)}
.dm-feedback-warn .dm-icon{color:var(--dsw-alias-state-warn-primary)}
.dm-feedback-line{margin:4px 0 0;padding-left:23px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.dm-feedback-path{margin:5px 0 0;padding-left:23px;color:var(--dsw-alias-label-tertiary);font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:10.5px;line-height:1.6;overflow-wrap:anywhere}
.dm-feedback-sample{margin:6px 0 0;padding-left:23px;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:1.65;overflow-wrap:anywhere}
.dm-confirm{display:flex;align-items:center;flex-wrap:wrap;gap:7px;margin-top:10px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1)}
.dm-confirm-text{flex:1 1 220px;font-size:11.5px;line-height:1.55;color:var(--dsw-alias-label-secondary)}
.dm-maint-note{display:flex;align-items:flex-start;gap:6px;margin:12px 0 0;padding-top:11px;border-top:1px solid var(--dsw-alias-border-l1);font-size:11px;line-height:1.65;color:var(--dsw-alias-label-tertiary)}
.dm-maint-note .dm-icon{margin-top:2px}
.dm-db-row{display:flex;align-items:baseline;gap:7px;flex-wrap:wrap;margin-top:9px;font-size:10.5px;line-height:1.55;color:var(--dsw-alias-label-tertiary)}
.dm-db-path{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:10.5px;overflow-wrap:anywhere;color:var(--dsw-alias-label-tertiary)}
.dm-footer{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:5px 14px;margin-top:18px;padding:0 2px;font-size:10.5px;line-height:1.6;color:var(--dsw-alias-label-tertiary)}
.dm-footer-local{display:inline-flex;align-items:center;gap:5px}
.dm-toast{position:fixed;left:50%;bottom:24px;z-index:1000;display:flex;align-items:center;gap:8px;max-width:min(600px,calc(100vw - 32px));padding:10px 12px 10px 14px;border:1px solid var(--dsw-alias-border-l2);border-radius:11px;background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);font-size:12.5px;line-height:1.55;transform:translateX(-50%);box-shadow:0 4px 20px var(--dsw-alias-border-l2);animation:dm-toast-in .18s ease-out}
.dm-toast-icon{color:var(--dsw-alias-state-success-primary)}
.dm-toast-error{border-color:var(--dsw-alias-state-error-primary)}
.dm-toast-error .dm-toast-icon{color:var(--dsw-alias-state-error-primary)}
.dm-toast-text{min-width:0;overflow-wrap:anywhere}
.dm-toast-close{flex:none;display:grid;place-items:center;width:24px;height:24px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}
.dm-toast-close:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
@keyframes dm-spin{to{transform:rotate(360deg)}}
@keyframes dm-rise{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:translateY(0)}}
@keyframes dm-toast-in{from{opacity:0;transform:translate(-50%,5px)}to{opacity:1;transform:translate(-50%,0)}}
@media (max-width:760px){
  .dm-shell{padding:22px 16px 50px}
  .dm-stats{gap:8px}
  .dm-stat{padding:12px 12px 11px}
  .dm-stat-value{font-size:23px}
  .dm-grid-3{grid-template-columns:1fr 1fr}
  .dm-grid-3 .dm-field:last-child{grid-column:1 / -1}
  .dm-form{padding:15px 14px 14px}
  .dm-card{padding:13px 13px 11px}
  .dm-card-pending{padding-left:11px}
  .dm-exp-row{grid-template-columns:72px minmax(0,1fr)}
}
@media (max-width:480px){
  .dm-stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  .dm-hero{gap:12px}
  .dm-title{font-size:22px}
  .dm-edit-grid{grid-template-columns:1fr}
  .dm-card-head{gap:8px}
  .dm-actions{justify-content:flex-start}
  .dm-card-meta{flex-basis:100%}
  .dm-source{max-width:180px}
  .dm-exp-row{grid-template-columns:1fr;gap:0}
  .dm-exp-count{margin-left:0;flex-basis:100%}
}
@media (prefers-reduced-motion:reduce){
  .dm-root *,.dm-root *::before,.dm-root *::after{animation:none !important;transition:none !important}
  .dm-spinner{animation:dm-spin 1.6s linear infinite !important}
}
`

    function installStyles() {
      const id = 'dsh-memory-panel-style'
      let style = document.getElementById(id)
      if (!style) {
        style = document.createElement('style')
        style.id = id
        style.setAttribute('data-dsh-memory-ui', '')
        document.head.appendChild(style)
      }
      if (style.textContent !== CSS) style.textContent = CSS
    }

    const EMPTY_DRAFT = { content: '', kind: 'preference', scope: 'global', importance: '3', tags: '', pinned: false, workspace: '' }
  const CLIENT_VERSION = '1.2.5'

    class ApiError extends Error {
      constructor(code, message) {
        super(message || code)
        this.code = code
      }
    }

    async function request(action, payload = {}) {
      let response
      // The route action and a payload's own action (for example update/edit)
      // must not overwrite each other. Keep the route in `action` and carry
      // the nested operation in `operation`.
      const { action: operation, ...fields } = payload
      const outbound = operation === undefined ? { ...fields, action } : { ...fields, action, operation }
      try {
        response = await fetch(API, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json', 'x-dsh-memory': '1' },
          body: JSON.stringify(outbound),
        })
      } catch {
        throw new ApiError('network', '')
      }
      let body = null
      try { body = await response.json() } catch { /* non-JSON error response */ }
      if (!response.ok || !body || body.ok !== true) {
        throw new ApiError(body?.error?.code || 'internal_error', body?.error?.message || '')
      }
      return body.data
    }

    function errorText(t, error) {
      const code = error && typeof error === 'object' ? error.code : ''
      if (typeof code === 'string' && code.length > 0) {
        const key = 'err_' + code
        const translated = t(key)
        if (translated !== key) return translated
      }
      if (error && typeof error.message === 'string' && error.message.length > 0) return error.message
      return t('err_internal_error')
    }

    function formatDate(ms) {
      const date = new Date(Number(ms))
      if (!Number.isFinite(date.getTime())) return ''
      const options = { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
      if (date.getFullYear() !== new Date().getFullYear()) options.year = 'numeric'
      try { return new Intl.DateTimeFormat(undefined, options).format(date) } catch { return date.toLocaleString() }
    }

    function formatBytes(value) {
      const bytes = Number(value) || 0
      if (bytes < 1024) return bytes + ' B'
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
      return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
    }

    function parseTags(raw) {
      return [...new Set(String(raw || '').split(/[,，]/).map((tag) => tag.trim().replace(/^#+/, '').trim()).filter(Boolean))]
    }

    function validateFields(t, fields) {
      const content = String(fields.content || '').trim()
      if (content.length < 2) return { error: t('contentRequired') }
      if (content.length > 800) return { error: t('err_content_too_long') }
      const tags = parseTags(fields.tags)
      if (tags.length > 12) return { error: t('tagsTooMany') }
      if (tags.some((tag) => tag.length > 32)) return { error: t('tagTooLong') }
      const scope = fields.scope
      const workspace = String(fields.workspace || '').trim()
      if (scope === 'workspace' && workspace.length === 0) return { error: t('workspaceRequired') }
      return { content, tags, workspace }
    }

    function sourceLabel(t, note) {
      if (!note) return ''
      if (note.includes('手动添加')) return t('sourceManual')
      if (note.includes('自动经验')) return t('sourceExperience')
      if (note.includes('自动提取') || note.includes('memory_extract')) return t('sourceAuto')
      return t('sourceFrom', { text: note })
    }

    function MaintenanceSection({ t, stats, onChanged }) {
      const [busy, setBusy] = useState('')
      const [feedback, setFeedback] = useState(null)

      async function runAction(action, payload = {}) {
        if (busy) return
        setBusy(action)
        setFeedback(null)
        try {
          const result = await request('maintain', { action, ...payload })
          if (action === 'integrity') {
            if (result.ok) {
              setFeedback({
                tone: 'success', icon: 'check', title: t('maintIntegrityOk'),
                lines: [t('maintJournal', { mode: result.journal_mode || '—' })],
              })
            } else {
              setFeedback({
                tone: 'error', icon: 'alert',
                title: t('maintIntegrityBad', { detail: result.result || '—' }),
              })
            }
          } else if (action === 'duplicates') {
            const exact = Number(result.exact_groups) || 0
            const similar = Number(result.similar_pairs) || 0
            if (exact === 0 && similar === 0) {
              setFeedback({ tone: 'success', icon: 'check', title: t('maintDuplicatesNone') })
            } else {
              const samples = []
              for (const group of (result.exact || []).slice(0, 3)) {
                samples.push(group.map((item) => '#' + item.id + ' ' + item.content).join('  ↔  '))
              }
              for (const pair of (result.similar || []).slice(0, 3)) {
                samples.push('#' + pair.a + '  ↔  #' + pair.b + ' (' + Math.round(Number(pair.similarity) * 100) + '%)  ' + (pair.contents?.[0] || ''))
              }
              setFeedback({
                tone: exact > 0 ? 'warn' : 'info', icon: 'layers',
                title: t('maintDuplicatesFound', { exact, similar }),
                lines: [exact > 0 ? t('maintExactHint') : '', similar > 0 ? t('maintSimilar') : ''].filter(Boolean),
                samples: samples.length > 0 ? [t('maintExactLabel'), ...samples] : [],
                confirm: exact > 0 ? {
                  action: 'dedupe', payload: {}, label: t('confirmDedupe', { count: exact }),
                  hint: t('maintExactHint'),
                } : null,
              })
            }
          } else if (action === 'dedupe') {
            const count = Number(result.archived_count) || 0
            setFeedback({
              tone: count > 0 ? 'success' : 'info', icon: count > 0 ? 'check' : 'layers',
              title: count > 0 ? t('maintDedupeDone', { count }) : t('maintDedupeNone'),
            })
            if (count > 0) await onChanged()
          } else if (action === 'prune') {
            const matched = Number(result.matched) || 0
            if (result.dryRun !== false) {
              const candidates = (result.candidates || []).slice(0, 5).map((item) => '#' + item.id + '  ' + item.content)
              setFeedback(matched > 0 ? {
                tone: 'warn', icon: 'sparkles', title: t('maintPrunePreview', { count: matched }),
                lines: [t('maintPruneRule'), matched > 100 ? t('maintPruneMany') : ''].filter(Boolean),
                samples: candidates.length > 0 ? [t('maintCandidatesLabel'), ...candidates] : [],
                confirm: {
                  action: 'prune', payload: { dryRun: false, olderThanDays: 180, limit: 100 },
                  label: t('confirmPrune', { count: Math.min(matched, 100) }), hint: t('maintPruneRule'),
                },
              } : { tone: 'info', icon: 'sparkles', title: t('maintPruneNone') })
            } else {
              const count = Number(result.archived_count) || 0
              setFeedback({
                tone: count > 0 ? 'success' : 'info', icon: count > 0 ? 'check' : 'sparkles',
                title: count > 0 ? t('maintPruneDone', { count }) : t('maintPruneNone'),
              })
              if (count > 0) await onChanged()
            }
          } else if (action === 'forget') {
            const matched = Number(result.matched) || 0
            const rule = t('maintForgetRule', { days: Number(result.afterDays) || 90 })
            if (result.dryRun !== false) {
              const candidates = (result.candidates || []).slice(0, 5).map((item) => '#' + item.id + '  ' + item.content)
              setFeedback(matched > 0 ? {
                tone: 'warn', icon: 'clock', title: t('maintForgetPreview', { count: matched }),
                lines: [rule, matched > 100 ? t('maintForgetMany') : ''].filter(Boolean),
                samples: candidates.length > 0 ? [t('maintCandidatesLabel'), ...candidates] : [],
                confirm: {
                  action: 'forget', payload: { dryRun: false, limit: 100 },
                  label: t('confirmForget', { count: Math.min(matched, 100) }), hint: rule,
                },
              } : { tone: 'info', icon: 'clock', title: t('maintForgetNone') })
            } else {
              const count = Number(result.archived_count) || 0
              setFeedback({
                tone: count > 0 ? 'success' : 'info', icon: count > 0 ? 'check' : 'clock',
                title: count > 0 ? t('maintForgetDone', { count }) : t('maintForgetNone'),
                lines: count > 0 ? [rule] : [],
              })
              if (count > 0) await onChanged()
            }
          } else if (action === 'backup') {
            setFeedback({
              tone: 'success', icon: 'check', title: t('maintBackupDone', { size: formatBytes(result.bytes) }),
              path: result.path,
            })
          } else if (action === 'export') {
            setFeedback({
              tone: 'success', icon: 'check',
              title: t('maintExportDone', { count: Number(result.count) || 0, size: formatBytes(result.bytes) }),
              path: result.path,
            })
          }
        } catch (error) {
          setFeedback({ tone: 'error', icon: 'alert', title: errorText(t, error) })
        } finally {
          setBusy('')
        }
      }

      const buttons = [
        { action: 'integrity', icon: 'shield', label: t('maintIntegrity'), run: () => runAction('integrity') },
        { action: 'duplicates', icon: 'layers', label: t('maintDuplicates'), run: () => runAction('duplicates') },
        { action: 'prune', icon: 'sparkles', label: t('maintPrune'), run: () => runAction('prune', { dryRun: true, olderThanDays: 180, limit: 100 }) },
        { action: 'forget', icon: 'clock', label: t('maintForget'), run: () => runAction('forget', { dryRun: true }) },
        { action: 'backup', icon: 'archive', label: t('maintBackup'), run: () => runAction('backup') },
        { action: 'export', icon: 'download', label: t('maintExport'), run: () => runAction('export') },
      ]

      return h('section', { className: 'dm-maint', 'aria-labelledby': 'dm-maint-title' },
        h('div', { className: 'dm-maint-head' },
          h('div', { className: 'dm-maint-icon' }, h(Icon, { name: 'shield', size: 18 })),
          h('div', null,
            h('h2', { className: 'dm-maint-title', id: 'dm-maint-title' }, t('maintTitle')),
            h('p', { className: 'dm-maint-sub' }, t('maintSubtitle')),
          ),
        ),
        h('div', { className: 'dm-maint-actions' },
          buttons.map((button) => h('button', {
            key: button.action, type: 'button', className: 'dm-btn', disabled: busy !== '',
            'aria-busy': busy === button.action || undefined, onClick: button.run,
          },
          busy === button.action ? h('span', { className: 'dm-spinner', 'aria-hidden': true }) : h(Icon, { name: button.icon, size: 14 }),
          h('span', null, button.label))),
        ),
        feedback ? h('div', {
          className: 'dm-maintain-feedback dm-feedback-' + feedback.tone,
          role: feedback.tone === 'error' ? 'alert' : 'status',
        },
        h('div', { className: 'dm-feedback-title' },
          h(Icon, { name: feedback.icon || 'check', size: 15 }),
          h('span', null, feedback.title),
        ),
        (feedback.lines || []).map((line, index) => h('p', { key: 'line-' + index, className: 'dm-feedback-line' }, line)),
        (feedback.samples || []).map((line, index) => h('p', { key: 'sample-' + index, className: 'dm-feedback-sample' }, line)),
        feedback.path ? h('p', { className: 'dm-feedback-path' }, feedback.path) : null,
        feedback.confirm ? h('div', { className: 'dm-confirm' },
          h('span', { className: 'dm-confirm-text' }, feedback.confirm.hint || feedback.confirm.label),
          h('button', {
            type: 'button', className: 'dm-btn dm-btn-sm dm-btn-primary', disabled: busy !== '',
            onClick: () => runAction(feedback.confirm.action, feedback.confirm.payload),
          }, busy ? h('span', { className: 'dm-spinner', 'aria-hidden': true }) : h(Icon, { name: 'check', size: 13 }), h('span', null, feedback.confirm.label)),
          h('button', { type: 'button', className: 'dm-btn dm-btn-sm', disabled: busy !== '', onClick: () => setFeedback(null) }, t('cancel')),
        ) : null,
        ) : null,
        h('div', { className: 'dm-db-row' },
          h(Icon, { name: 'database', size: 12 }),
          h('span', null, t('maintJournalDb') + ' · ' + formatBytes(stats.dbSizeBytes)),
          h('span', { className: 'dm-db-path' }, stats.dbPath),
        ),
        h('p', { className: 'dm-maint-note' },
          h(Icon, { name: 'alert', size: 12 }),
          h('span', null, t('maintNote')),
        ),
      )
    }

    function AutomationSection({ t, overview }) {
      const automation = overview?.automations
      if (!automation || typeof automation !== 'object') return null
      const forgetting = overview.forgetting
      const modes = [
        { key: 'autoExtract', label: t('autoExtract') },
        { key: 'autoActivate', label: t('autoActivate') },
        { key: 'autoRecall', label: t('autoRecall') },
        { key: 'autoForget', label: t('autoForgetMode') },
        { key: 'autoExperience', label: t('autoExperience') },
      ]
      const enabled = modes.filter((mode) => automation[mode.key] === true).length
      const full = enabled === modes.length
      let forgettingLines = null
      let experienceLines = null
      if (forgetting && Number(forgetting.afterDays) > 0) {
        const autoForgetOn = automation.autoForget === true
        const eligible = Number(forgetting.eligible) || 0
        const due = Number(forgetting.dueCount) || 0
        let statusLine = t('forgetEligible', { count: eligible })
        if (!autoForgetOn) statusLine = t('forgetManualMode')
        else if (due === 0 && eligible > 0 && Number(forgetting.nextDueAt) > 0) statusLine += ' · ' + t('forgetNext', { time: formatDate(forgetting.nextDueAt) })
        const runLine = Number(forgetting.lastRunAt) > 0
          ? t('forgetLastRun', { time: formatDate(forgetting.lastRunAt), count: Number(forgetting.lastArchivedCount) || 0 })
          : t('forgetNeverRun')
        forgettingLines = h(React.Fragment, null,
          h('div', { className: 'dm-forget' },
            h('div', { className: 'dm-forget-head' },
              h(Icon, { name: 'clock', size: 13 }),
              h('span', null, t('forgetHeading', { days: Number(forgetting.afterDays) })),
              autoForgetOn && due > 0 ? h('span', { className: 'dm-forget-due' }, t('forgetDueNow', { count: due })) : null,
            ),
            h('p', { className: 'dm-forget-line' }, statusLine),
            h('p', { className: 'dm-forget-line' }, t('forgetPolicy')),
            h('p', { className: 'dm-forget-line' }, runLine),
          ),
        )
      }
      const experiences = overview.experiences
      if (experiences && typeof experiences === 'object') {
        const autoExperienceOn = automation.autoExperience === true
        const due = Number(experiences.dueCount) || 0
        const failed = Number(experiences.byOutcome?.failed) || 0
        const succeeded = Number(experiences.byOutcome?.succeeded) || 0
        const flaky = Number(experiences.byOutcome?.flaky) || 0
        const days = Number(experiences.staleAfterDays) || 30
        experienceLines = h('div', { className: 'dm-forget dm-exp-auto' },
          h('div', { className: 'dm-forget-head' },
            h(Icon, { name: 'sparkles', size: 13 }),
            h('span', null, t('expAutoHeading', { total: Number(experiences.total) || 0 })),
            autoExperienceOn && due > 0 ? h('span', { className: 'dm-forget-due' }, t('expDueBadge', { count: due })) : null,
          ),
          h('p', { className: 'dm-forget-line' }, t('expAutoPolicy')),
          autoExperienceOn
            ? h(React.Fragment, null,
              h('p', { className: 'dm-forget-line' }, t('expAutoCounts', { failed, succeeded, flaky })),
              h('p', { className: 'dm-forget-line' }, t('expAutoReview', { confirmed: Number(experiences.confirmedCount) || 0, due, days })),
            )
            : h('p', { className: 'dm-forget-line' }, t('expAutoOff')),
        )
      }
      return h('section', { className: cx('dm-auto', full && 'dm-auto-on'), 'aria-labelledby': 'dm-auto-title' },
        h('div', { className: 'dm-auto-main' },
          h('div', { className: 'dm-auto-icon' }, h(Icon, { name: 'sparkles', size: 18 })),
          h('div', { className: 'dm-auto-copy' },
            h('div', { className: 'dm-auto-title-row' },
              h('h2', { className: 'dm-auto-title', id: 'dm-auto-title' }, t('autoTitle')),
              h('span', { className: cx('dm-auto-badge', !full && 'dm-auto-badge-off') }, full ? t('autoRunning') : t('autoPartial')),
            ),
            h('p', { className: 'dm-auto-desc' }, full ? t('autoDesc') : t('autoPartialDesc')),
          ),
        ),
        h('div', { className: 'dm-auto-modes', 'aria-label': t('autoTitle') },
          modes.map((mode) => {
            const on = automation[mode.key] === true
            return h('span', { key: mode.key, className: cx('dm-auto-mode', on && 'dm-auto-mode-on'), title: on ? t('autoOn') : t('autoOff') },
              h(Icon, { name: on ? 'check' : 'x', size: 11 }), h('span', null, mode.label + ' · ' + (on ? t('autoOn') : t('autoOff'))))
          }),
        ),
        forgettingLines,
        experienceLines,
      )
    }

    function MemoryPanel(props) {
      const t = React.useMemo(() => makeT(props), [props?.t])
      const [overview, setOverview] = useState(null)
      const [fatal, setFatal] = useState('')
      const [tab, setTab] = useState('active')
      const [query, setQuery] = useState('')
      const [kindFilter, setKindFilter] = useState('')
      const [scopeFilter, setScopeFilter] = useState('')
      const [list, setList] = useState({ items: [], total: 0, limit: PAGE_SIZE, offset: 0 })
      const [listLoading, setListLoading] = useState(true)
      const [listError, setListError] = useState('')
      const [experienceDueOnly, setExperienceDueOnly] = useState(false)
      const listSeq = useRef(0)
      const loadListRef = useRef(null)
      const lastForgetRun = useRef(null)
      const [notice, setNotice] = useState(null)
      const [addOpen, setAddOpen] = useState(false)
      const [draft, setDraft] = useState({ ...EMPTY_DRAFT })
      const [formError, setFormError] = useState('')
      const [saving, setSaving] = useState(false)
      const [busyId, setBusyId] = useState(null)
      const [editId, setEditId] = useState(null)
      const [editDraft, setEditDraft] = useState(null)
      const [editError, setEditError] = useState('')

      useEffect(() => { installStyles() }, [])

      useEffect(() => {
        let alive = true
        request('overview').then((data) => {
          if (!alive) return
          setOverview(data)
          lastForgetRun.current = data.forgetting?.lastRunAt ?? null
          setFatal('')
        }).catch((error) => {
          if (alive) setFatal(errorText(t, error))
        })
        return () => { alive = false }
      }, [t, tab])

      const loadList = useCallback(async (offset = 0, append = false) => {
        const seq = ++listSeq.current
        setListLoading(true)
        setListError('')
        if (!append) setList({ items: [], total: 0, limit: PAGE_SIZE, offset: 0 })
        try {
          const data = await request('list', {
            status: tab === 'pending' ? 'pending' : tab === 'archived' ? 'archived' : 'active',
            query: query.trim(),
            kind: kindFilter || undefined,
            scope: scopeFilter || undefined,
            experience: tab === 'experience' ? (experienceDueOnly ? 'due' : 'all') : undefined,
            limit: PAGE_SIZE,
            offset,
          })
          if (seq !== listSeq.current) return
          setList((previous) => append ? { ...data, items: [...previous.items, ...data.items], offset: previous.offset } : data)
        } catch (error) {
          if (seq === listSeq.current) setListError(errorText(t, error))
        } finally {
          if (seq === listSeq.current) setListLoading(false)
        }
      }, [tab, query, kindFilter, scopeFilter, experienceDueOnly, t])
      loadListRef.current = loadList

      useEffect(() => {
        const timer = setTimeout(() => { void loadList(0, false) }, query.trim().length > 0 ? 240 : 0)
        return () => clearTimeout(timer)
      }, [loadList, query])

      useEffect(() => {
        let alive = true
        async function refreshOverview() {
          try {
            const data = await request('overview')
            if (!alive) return
            const next = data.forgetting?.lastRunAt ?? null
            const previous = lastForgetRun.current
            lastForgetRun.current = next
            setOverview(data)
            setFatal('')
            // A background forgetting pass can archive items while the panel
            // is open. Reload the visible list when a new run is observed.
            if (previous !== null && next !== previous && loadListRef.current) await loadListRef.current(0, false)
          } catch (error) {
            if (alive && lastForgetRun.current === null) setFatal(errorText(t, error))
          }
        }
        const timer = setInterval(() => { if (document.visibilityState !== 'hidden') void refreshOverview() }, 15000)
        const onFocus = () => { if (document.visibilityState !== 'hidden') void refreshOverview() }
        window.addEventListener('focus', onFocus)
        return () => { alive = false; clearInterval(timer); window.removeEventListener('focus', onFocus) }
      }, [t])

      useEffect(() => {
        if (!notice || notice.kind === 'error') return undefined
        const timer = setTimeout(() => setNotice((current) => current === notice ? null : current), 4800)
        return () => clearTimeout(timer)
      }, [notice])

      async function refreshAll() {
        try {
          const data = await request('overview')
          setOverview(data)
          lastForgetRun.current = data.forgetting?.lastRunAt ?? null
        } catch (error) {
          setNotice({ kind: 'error', message: errorText(t, error) })
        }
        await loadList(0, false)
      }

      async function retryInitial() {
        setFatal('')
        try {
          const data = await request('overview')
          setOverview(data)
          lastForgetRun.current = data.forgetting?.lastRunAt ?? null
        } catch (error) {
          setFatal(errorText(t, error))
        }
      }

      function notify(kind, message) { setNotice({ kind, message }) }

      async function withBusy(id, operation) {
        if (busyId !== null) return
        setBusyId(id)
        try { await operation() }
        catch (error) { notify('error', errorText(t, error)) }
        finally { setBusyId(null) }
      }

      function toggleAdd() {
        if (addOpen) {
          setAddOpen(false)
          setFormError('')
          return
        }
        const preferredWorkspace = overview?.currentWorkspace || overview?.workspaces?.[0] || ''
        setDraft({ ...EMPTY_DRAFT, workspace: preferredWorkspace })
        setFormError('')
        setAddOpen(true)
      }

      function clearFilters() {
        setQuery('')
        setKindFilter('')
        setScopeFilter('')
        setExperienceDueOnly(false)
      }

      function reviewNow() {
        clearFilters()
        setTab('pending')
      }

      function reviewExperience() {
        clearFilters()
        setExperienceDueOnly(true)
        setTab('experience')
      }

      async function submitAdd(event) {
        if (event && typeof event.preventDefault === 'function') event.preventDefault()
        if (saving) return
        const checked = validateFields(t, draft)
        if (checked.error) { setFormError(checked.error); return }
        setSaving(true)
        setFormError('')
        try {
          const result = await request('remember', {
            content: checked.content,
            kind: draft.kind,
            scope: draft.scope,
            workspace: draft.scope === 'workspace' ? checked.workspace : undefined,
            importance: Number(draft.importance),
            tags: checked.tags,
            pinned: draft.pinned === true,
          })
          const id = result.memory.id
          const message = result.created || result.promoted ? t('saved', { id }) : t('duplicateSaved', { id })
          setAddOpen(false)
          setDraft({ ...EMPTY_DRAFT })
          notify('success', message)
          if (tab !== 'active') setTab('active')
          await refreshAll()
        } catch (error) {
          setFormError(errorText(t, error))
        } finally {
          setSaving(false)
        }
      }

      function togglePin(memory) {
        withBusy(memory.id, async () => {
          await request('update', { id: memory.id, action: 'edit', pinned: !memory.pinned })
          notify('success', memory.pinned ? t('pinnedOff', { id: memory.id }) : t('pinnedOn', { id: memory.id }))
          await refreshAll()
        })
      }

      function review(memory, action) {
        withBusy(memory.id, async () => {
          await request('review', { id: memory.id, action })
          notify('success', action === 'promote' ? t('promoted', { id: memory.id }) : t('rejected', { id: memory.id }))
          await refreshAll()
        })
      }

      function archive(memory) {
        withBusy(memory.id, async () => {
          await request('update', { id: memory.id, action: 'archive' })
          notify('success', t('archived', { id: memory.id }))
          await refreshAll()
        })
      }

      function restore(memory) {
        withBusy(memory.id, async () => {
          await request('update', { id: memory.id, action: 'restore' })
          notify('success', t('restored', { id: memory.id }))
          await refreshAll()
        })
      }

      function revalidate(memory, verdict) {
        withBusy(memory.id, async () => {
          await request('update', { id: memory.id, action: 'revalidate', verdict })
          notify('success', verdict === 'confirm' ? t('expConfirmed', { id: memory.id }) : t('expInvalidated', { id: memory.id }))
          await refreshAll()
        })
      }

      function startEdit(memory) {
        if (busyId !== null) return
        setEditId(memory.id)
        setEditDraft({
          content: memory.content, kind: memory.kind, importance: String(memory.importance),
          tags: (memory.tags || []).join(', '), pinned: memory.pinned === true,
        })
        setEditError('')
      }

      function cancelEdit() {
        if (busyId !== null) return
        setEditId(null)
        setEditDraft(null)
        setEditError('')
      }

      function updateEdit(patch) { setEditDraft((previous) => ({ ...previous, ...patch })) }

      function saveEdit(memory) {
        if (!editDraft || busyId !== null) return
        const checked = validateFields(t, { ...editDraft, scope: memory.scope, workspace: memory.workspace })
        if (checked.error) { setEditError(checked.error); return }
        withBusy(memory.id, async () => {
          setEditError('')
          try {
            await request('update', {
              id: memory.id, action: 'edit', content: checked.content, kind: editDraft.kind,
              importance: Number(editDraft.importance), tags: checked.tags,
              pinned: memory.status === 'active' ? editDraft.pinned === true : false,
            })
          } catch (error) {
            setEditError(errorText(t, error))
            return
          }
          setEditId(null)
          setEditDraft(null)
          notify('success', t('updated', { id: memory.id }))
          await refreshAll()
        })
      }

      if (!overview && !fatal) {
        return h('div', { className: 'dm-root' },
          h('div', { className: 'dm-shell' },
            h('div', { className: 'dm-glow', 'aria-hidden': true }),
            h('div', { className: 'dm-loading', role: 'status' },
              h('span', { className: 'dm-spinner', 'aria-hidden': true }), h('span', null, t('loading')),
            ),
          ),
        )
      }

      if (!overview) {
        return h('div', { className: 'dm-root' },
          h('div', { className: 'dm-shell' },
            h('div', { className: 'dm-glow', 'aria-hidden': true }),
            h('div', { className: 'dm-fatal', role: 'alert' },
              h('div', { className: 'dm-error-icon' }, h(Icon, { name: 'alert', size: 32 })),
              h('h1', { className: 'dm-title' }, t('unavailableTitle')),
              h('p', { className: 'dm-error-text' }, t('unavailableDesc') + (fatal ? '\n' + fatal : '')),
              h('button', { type: 'button', className: 'dm-btn dm-btn-primary', onClick: retryInitial },
                h(Icon, { name: 'restore', size: 15 }), h('span', null, t('retry'))),
            ),
          ),
        )
      }

      const stats = overview.stats
      const archivedTotal = (Number(stats.byStatus?.archived) || 0) + (Number(stats.byStatus?.superseded) || 0)
      const hasFilters = query.trim().length > 0 || kindFilter !== '' || scopeFilter !== ''

      function renderCard(memory) {
        const isEditing = editId === memory.id && editDraft !== null
        const isBusy = busyId === memory.id
        const canEdit = memory.status === 'active' || memory.status === 'pending'
        const source = sourceLabel(t, memory.source_note)
        const exp = memory.experience && memory.experience.outcome ? memory.experience : null
        const expDueIds = Array.isArray(overview.experiences?.dueIds) ? overview.experiences.dueIds : []
        const expIsDue = Boolean(exp) && memory.status !== 'archived' && memory.status !== 'superseded' && expDueIds.includes(memory.id)
        const expStaleDays = Number(overview.experiences?.staleAfterDays) || 30
        const canPin = memory.status === 'active' && !exp
        const scopeTitle = memory.scope === 'workspace' ? memory.workspace : '',
          scopeLabel = memory.scope === 'global' ? t('scopeGlobalShort')
            : memory.scope === 'workspace' ? t('scopeWorkspaceShort') : t('scopeSessionShort')

        const meta = [
          h('span', { key: 'kind', className: cx('dm-kind', 'dm-kind-' + memory.kind) }, t('kind_' + memory.kind)),
          h('span', { key: 'scope', className: 'dm-chip', title: scopeTitle || undefined },
            scopeLabel,
            memory.scope === 'workspace' && memory.workspace
              ? h('span', { className: 'dm-scope-path' }, memory.workspace) : null,
          ),
          h('span', { key: 'importance', className: 'dm-chip' }, t('importanceShort', { value: memory.importance })),
        ]
        if (exp) {
          const outcomeBadge = exp.outcome === 'failed' ? t('expBadAvoid')
            : exp.outcome === 'flaky' ? t('expBadFlaky')
              : exp.relation === 'retry_same_path' ? t('expBadRetry') : t('expBadSuccess')
          const outcomeTone = exp.outcome === 'failed' ? 'dm-chip-danger' : exp.outcome === 'succeeded' ? 'dm-chip-success' : 'dm-chip-warn'
          meta.push(h('span', { key: 'exp-outcome', className: cx('dm-chip', outcomeTone) }, outcomeBadge))
          const review = exp.review?.status || 'unreviewed'
          meta.push(h('span', {
            key: 'exp-review',
            className: cx('dm-chip', review === 'confirmed' ? 'dm-chip-success' : review === 'invalid' ? 'dm-chip-danger' : expIsDue ? 'dm-chip-warn' : ''),
          }, review === 'confirmed' ? t('expReviewConfirmed') : review === 'invalid' ? t('expReviewInvalid') : t('expReviewPending')))
          if (expIsDue) meta.push(h('span', { key: 'exp-stale', className: 'dm-chip dm-chip-warn' },
            h(Icon, { name: 'clock', size: 12 }), h('span', null, t('expStaleBadge', { days: expStaleDays }))))
        }
        if (memory.status === 'pending' || exp) {
          meta.push(h('span', { key: 'confidence', className: 'dm-chip' },
            t('confidenceShort', { percent: Math.round((Number(memory.confidence) || 0) * 100) })))
        }
        if (memory.pinned) {
          meta.unshift(h('span', { key: 'pinned', className: 'dm-chip dm-chip-brand' },
            h(Icon, { name: 'pin', size: 12 }), h('span', null, t('badgeFixed'))))
        }
        if (memory.status === 'pending') {
          meta.unshift(h('span', { key: 'pending', className: 'dm-chip dm-chip-warn' },
            h(Icon, { name: 'clock', size: 12 }), h('span', null, t('badgePending'))))
        }
        if (memory.status === 'superseded') {
          meta.unshift(h('span', { key: 'superseded', className: 'dm-chip' }, t('badgeSuperseded')))
        }

        const cardClass = cx('dm-card', memory.status === 'pending' && 'dm-card-pending', isEditing && 'dm-card-editing')
        const head = h('div', { className: 'dm-card-head' },
          h('div', { className: 'dm-card-meta' }, meta),
          isEditing ? null : h('div', { className: 'dm-actions' },
            (() => {
              const buttons = []
              const addButton = (key, label, icon, onClick, extraClass = '') => {
                buttons.push(h('button', {
                  key, type: 'button', className: cx('dm-btn', 'dm-btn-sm', extraClass), disabled: isBusy,
                  'aria-label': label + ' #' + memory.id, onClick: () => onClick(memory),
                }, icon ? h(Icon, { name: icon, size: 13 }) : null, h('span', null, label)))
              }
              if (memory.status === 'pending') {
                addButton('promote', t('promote'), 'check', (item) => review(item, 'promote'), 'dm-btn-primary')
                addButton('edit', t('edit'), 'edit', startEdit)
                addButton('reject', t('reject'), 'x', (item) => review(item, 'reject'), 'dm-btn-quiet dm-btn-danger')
              } else if (memory.status === 'active') {
                if (!exp) addButton('pin', memory.pinned ? t('unpin') : t('pin'), 'pin', togglePin, memory.pinned ? 'dm-btn-pin-active' : 'dm-btn-quiet')
                addButton('edit', t('edit'), 'edit', startEdit)
                if (exp) addButton('confirm', t('expConfirm'), 'check', (item) => revalidate(item, 'confirm'))
                if (exp) addButton('invalidate', t('expInvalidate'), 'x', (item) => revalidate(item, 'invalidate'), 'dm-btn-quiet dm-btn-danger')
                addButton('archive', t('archive'), 'archive', archive, 'dm-btn-quiet')
              } else {
                addButton('restore', t('restore'), 'restore', restore)
              }
              return buttons
            })(),
          ),
        )

        if (isEditing) {
          const contentId = 'dm-edit-content-' + memory.id
          const kindId = 'dm-edit-kind-' + memory.id
          const importanceId = 'dm-edit-importance-' + memory.id
          const tagsId = 'dm-edit-tags-' + memory.id
          const pinId = 'dm-edit-pin-' + memory.id
          return h('article', { key: memory.id, className: cardClass, 'aria-busy': isBusy || undefined },
            head,
            h('form', { className: 'dm-edit-form', onSubmit: (event) => { event.preventDefault(); saveEdit(memory) } },
              memory.status === 'pending'
                ? h('p', { className: 'dm-edit-note', style: { marginTop: 0, marginBottom: '9px' } }, t('editPendingNote')) : null,
              h('div', { className: 'dm-field' },
                h('label', { className: 'dm-field-label', htmlFor: contentId }, t('contentLabel')),
                h('textarea', {
                  id: contentId, className: 'dm-textarea', rows: 3, value: editDraft.content, maxLength: 800,
                  autoFocus: true, disabled: isBusy,
                  onChange: (event) => updateEdit({ content: event.target.value }),
                  onKeyDown: (event) => { if (event.key === 'Escape' && !isBusy) { event.preventDefault(); cancelEdit() } },
                }),
              ),
              h('div', { className: 'dm-edit-grid' },
                h('div', { className: 'dm-field' },
                  h('label', { className: 'dm-field-label', htmlFor: kindId }, t('kindLabel')),
                  h('select', {
                    id: kindId, className: 'dm-select', value: editDraft.kind, disabled: isBusy,
                    onChange: (event) => updateEdit({ kind: event.target.value }),
                  }, KINDS.map((kind) => h('option', { key: kind, value: kind }, t('kind_' + kind)))),
                ),
                h('div', { className: 'dm-field' },
                  h('label', { className: 'dm-field-label', htmlFor: importanceId }, t('importanceLabel')),
                  h('select', {
                    id: importanceId, className: 'dm-select', value: editDraft.importance, disabled: isBusy,
                    onChange: (event) => updateEdit({ importance: event.target.value }),
                  }, IMPACTS.map((value) => h('option', { key: value, value: String(value) }, t('importanceOption', { value })))),
                ),
              ),
              h('div', { className: 'dm-field' },
                h('label', { className: 'dm-field-label', htmlFor: tagsId }, t('tagsLabel')),
                h('input', {
                  id: tagsId, className: 'dm-input', type: 'text', value: editDraft.tags, disabled: isBusy,
                  placeholder: t('tagsPlaceholder'), autoComplete: 'off',
                  onChange: (event) => updateEdit({ tags: event.target.value }),
                }),
              ),
              h('label', { className: 'dm-check dm-edit-pin', htmlFor: pinId },
                h('input', {
                  id: pinId, type: 'checkbox', checked: canPin && editDraft.pinned === true,
                  disabled: isBusy || !canPin,
                  onChange: (event) => updateEdit({ pinned: event.target.checked }),
                }),
                h('span', null, t('pinnedLabel')),
              ),
              memory.status === 'pending'
                ? h('p', { className: 'dm-edit-note' }, t('pinOnlyActive'))
                : exp ? h('p', { className: 'dm-edit-note' }, t('expNoPin'))
                  : h('p', { className: 'dm-edit-note' }, t('pinnedHint')),
              editError ? h('p', { className: 'dm-edit-error', role: 'alert' }, editError) : null,
              h('div', { className: 'dm-edit-actions' },
                h('button', { type: 'button', className: 'dm-btn dm-btn-sm', disabled: isBusy, onClick: cancelEdit }, t('cancel')),
                h('button', { type: 'submit', className: 'dm-btn dm-btn-sm dm-btn-primary', disabled: isBusy },
                  isBusy ? h('span', { className: 'dm-spinner', 'aria-hidden': true }) : h(Icon, { name: 'check', size: 13 }),
                  h('span', null, isBusy ? t('saving') : t('editSave')),
                ),
              ),
            ),
          )
        }

        let experienceDetails = null
        if (exp) {
          const evidence = Array.isArray(exp.evidence) ? exp.evidence : []
          const outcomeText = exp.outcome === 'failed' ? t('expOutcomeFailed')
            : exp.outcome === 'flaky' ? t('expOutcomeFlaky')
              : exp.relation === 'retry_same_path' ? t('expOutcomeSucceededRetry') : t('expOutcomeSucceededAlt')
          const counts = exp.outcome === 'succeeded'
            ? t('expSuccessCount', { count: Number(exp.success_count) || 1 })
            : exp.outcome === 'flaky'
              ? t('expFailureCount', { count: Number(exp.failure_count) || 1 }) + ' · ' + t('expSuccessCount', { count: Number(exp.retry_success_count) || 1 })
              : t('expFailureCount', { count: Number(exp.failure_count) || 1 })
          const reviewState = exp.review?.status === 'confirmed' ? t('expReviewConfirmed')
            : exp.review?.status === 'invalid' ? t('expReviewInvalid') : t('expReviewPendingWithTime')
          const verified = Number(exp.last_verified_at) > 0 ? t('expVerifiedAt', { time: formatDate(exp.last_verified_at) }) : t('expNeverVerified')
          const row = (key, label, value, mono = false) => h('div', { key, className: 'dm-exp-row' },
            h('dt', { className: 'dm-exp-label' }, label),
            h('dd', { className: cx('dm-exp-value', mono && 'dm-exp-mono') }, value),
          )
          experienceDetails = h('details', { className: 'dm-exp', open: expIsDue || undefined },
            h('summary', { className: 'dm-exp-summary' },
              h(Icon, { name: 'sparkles', size: 13 }),
              h('span', null, t('expDetails')),
              h('span', { className: 'dm-exp-count' }, t('expEvidenceCount', { count: evidence.length })),
            ),
            h('div', { className: 'dm-exp-body' },
              h('dl', { className: 'dm-exp-grid' },
                row('scene', t('expScene'), exp.applicability || '—'),
                row('symptom', t('expSymptom'), exp.symptom || '—'),
                row('path', t('expPath'), exp.path || '—', true),
                row('outcome', t('expOutcomeLabel'), outcomeText + ' · ' + counts),
                row('review', t('expReviewLabel'), reviewState + ' · ' + verified),
              ),
              h('div', { className: 'dm-exp-ev-head' }, t('expEvidence')),
              evidence.length > 0
                ? h('ul', { className: 'dm-exp-evidence' },
                  evidence.map((item, index) => h('li', { key: (item.call_id || 'evidence') + '-' + index, className: 'dm-exp-ev-item' },
                    h('div', { className: 'dm-exp-ev-meta' },
                      t('expEvidenceLine', {
                        kind: item.kind === 'success' ? t('expEvidenceSuccess') : t('expEvidenceFailure'),
                        time: formatDate(item.at), call: item.call_id || '—',
                      }),
                      ' · ' + t('expEvidenceSession', { session: item.session_id ? item.session_id.slice(0, 14) + '…' : '—' }),
                    ),
                    h('div', { className: 'dm-exp-ev-excerpt' }, item.excerpt || '—'),
                  )),
                )
                : h('p', { className: 'dm-exp-rel' }, t('expEvidenceEmpty')),
              h('p', { className: 'dm-exp-rel' }, t('expOrderedRelation')),
            ),
          )
        }

        return h('article', { key: memory.id, className: cardClass, 'aria-busy': isBusy || undefined },
          head,
          h('p', { className: 'dm-content' }, memory.content),
          experienceDetails,
          memory.tags && memory.tags.length > 0
            ? h('div', { className: 'dm-tags' }, memory.tags.map((tag) => h('span', { key: tag, className: 'dm-tag' }, tag))) : null,
          h('div', { className: 'dm-card-foot' },
            h('div', { className: 'dm-foot-group' },
              source ? h('span', { className: 'dm-source', title: memory.source_note || source }, source) : null,
              source && Number(memory.access_count) > 0 ? h('span', { 'aria-hidden': true }, '·') : null,
              Number(memory.access_count) > 0 ? h('span', null, t('accessCount', { count: Number(memory.access_count) })) : null,
            ),
            h('span', null, t('updatedAt', { time: formatDate(memory.updated_at) })),
          ),
        )
      }

      const addForm = addOpen ? h('form', { className: 'dm-form', onSubmit: submitAdd, 'aria-label': t('newMemory') },
        h('div', { className: 'dm-form-head' },
          h('h2', { className: 'dm-form-title' }, t('addTitle')),
          h('p', { className: 'dm-form-hint' }, t('addHint')),
        ),
        h('div', { className: 'dm-field' },
          h('label', { className: 'dm-field-label', htmlFor: 'dm-add-content' }, t('contentLabel')),
          h('textarea', {
            id: 'dm-add-content', className: 'dm-textarea', rows: 3, value: draft.content, maxLength: 800,
            placeholder: t('contentPlaceholder'), disabled: saving, autoFocus: true,
            onChange: (event) => setDraft((previous) => ({ ...previous, content: event.target.value })),
            onKeyDown: (event) => {
              if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                event.preventDefault()
                if (event.currentTarget.form) event.currentTarget.form.requestSubmit()
              }
            },
          }),
        ),
        h('div', { className: 'dm-grid-3' },
          h('div', { className: 'dm-field' },
            h('label', { className: 'dm-field-label', htmlFor: 'dm-add-kind' }, t('kindLabel')),
            h('select', {
              id: 'dm-add-kind', className: 'dm-select', value: draft.kind, disabled: saving,
              onChange: (event) => setDraft((previous) => ({ ...previous, kind: event.target.value })),
            }, KINDS.map((kind) => h('option', { key: kind, value: kind }, t('kind_' + kind)))),
          ),
          h('div', { className: 'dm-field' },
            h('label', { className: 'dm-field-label', htmlFor: 'dm-add-scope' }, t('scopeLabel')),
            h('select', {
              id: 'dm-add-scope', className: 'dm-select', value: draft.scope, disabled: saving,
              onChange: (event) => setDraft((previous) => ({ ...previous, scope: event.target.value })),
            },
            h('option', { value: 'global' }, t('scopeGlobal')),
            h('option', { value: 'workspace' }, t('scopeWorkspace')),
            ),
          ),
          h('div', { className: 'dm-field' },
            h('label', { className: 'dm-field-label', htmlFor: 'dm-add-importance' }, t('importanceLabel')),
            h('select', {
              id: 'dm-add-importance', className: 'dm-select', value: draft.importance, disabled: saving,
              onChange: (event) => setDraft((previous) => ({ ...previous, importance: event.target.value })),
            }, IMPACTS.map((value) => h('option', { key: value, value: String(value) }, t('importanceOption', { value })))),
          ),
        ),
        h('p', { className: 'dm-field-hint', style: { marginTop: '-6px', marginBottom: '11px' } },
          draft.scope === 'workspace' ? t('scopeHintWorkspace') : t('scopeHintGlobal')),
        draft.scope === 'workspace' ? h('div', { className: 'dm-field' },
          h('label', { className: 'dm-field-label', htmlFor: 'dm-add-workspace' }, t('workspaceLabel')),
          h('input', {
            id: 'dm-add-workspace', className: 'dm-input', type: 'text', value: draft.workspace, disabled: saving,
            placeholder: t('workspacePlaceholder'), autoComplete: 'off', spellCheck: false,
            onChange: (event) => setDraft((previous) => ({ ...previous, workspace: event.target.value })),
          }),
        ) : null,
        h('div', { className: 'dm-field' },
          h('label', { className: 'dm-field-label', htmlFor: 'dm-add-tags' }, t('tagsLabel')),
          h('input', {
            id: 'dm-add-tags', className: 'dm-input', type: 'text', value: draft.tags, disabled: saving,
            placeholder: t('tagsPlaceholder'), autoComplete: 'off',
            onChange: (event) => setDraft((previous) => ({ ...previous, tags: event.target.value })),
          }),
          h('p', { className: 'dm-field-hint' }, t('tagsHint')),
        ),
        h('label', { className: 'dm-check', htmlFor: 'dm-add-pinned' },
          h('input', {
            id: 'dm-add-pinned', type: 'checkbox', checked: draft.pinned, disabled: saving,
            onChange: (event) => setDraft((previous) => ({ ...previous, pinned: event.target.checked })),
          }),
          h('span', null, t('pinnedLabel')),
        ),
        h('p', { className: 'dm-field-hint', style: { marginTop: '5px', paddingLeft: '23px' } }, t('pinnedHint')),
        formError ? h('p', { className: 'dm-form-error', role: 'alert' }, formError) : null,
        h('div', { className: 'dm-form-foot' },
          h('button', {
            type: 'button', className: 'dm-btn', disabled: saving,
            onClick: () => { setAddOpen(false); setFormError('') },
          }, t('cancel')),
          h('button', { type: 'submit', className: 'dm-btn dm-btn-primary', disabled: saving },
            saving ? h('span', { className: 'dm-spinner', 'aria-hidden': true }) : h(Icon, { name: 'check', size: 15 }),
            h('span', null, saving ? t('saving') : t('save')),
          ),
        ),
      ) : null

      const tabItems = [
        { id: 'active', label: t('tabActive'), count: Number(stats.active) || 0 },
        { id: 'pending', label: t('tabPending'), count: Number(stats.pending) || 0 },
        { id: 'archived', label: t('tabArchived'), count: archivedTotal },
        { id: 'experience', label: t('tabExperience'), count: Number(overview.experiences?.activeCount) || 0 },
      ]
      const statItems = [
        { key: 'active', label: t('statActive'), value: Number(stats.active) || 0, icon: 'sparkles', tone: 'brand' },
        { key: 'pinned', label: t('statPinned'), value: Number(stats.pinned) || 0, icon: 'pin', tone: 'brand' },
        { key: 'pending', label: t('statPending'), value: Number(stats.pending) || 0, icon: 'clock', tone: Number(stats.pending) > 0 ? 'warn' : '' },
        { key: 'archived', label: t('statArchived'), value: archivedTotal, icon: 'archive', tone: '' },
      ]

      let listBody
      if (listLoading && list.items.length === 0) {
        listBody = h('div', { className: 'dm-loading', style: { minHeight: '170px' }, role: 'status' },
          h('span', { className: 'dm-spinner', 'aria-hidden': true }), h('span', null, t('loadingList')))
      } else if (listError && list.items.length === 0) {
        listBody = h('div', { className: 'dm-error-box', role: 'alert' },
          h('div', { className: 'dm-error-icon' }, h(Icon, { name: 'alert', size: 26 })),
          h('h3', { className: 'dm-error-title' }, t('listErrorTitle')),
          h('p', { className: 'dm-error-text' }, listError),
          h('button', { type: 'button', className: 'dm-btn', onClick: () => loadList(0, false) },
            h(Icon, { name: 'restore', size: 14 }), h('span', null, t('retry'))),
        )
      } else if (list.items.length === 0) {
        const emptyText = hasFilters ? t('emptyFiltered')
          : tab === 'pending' ? t('emptyPending')
            : tab === 'archived' ? t('emptyArchived')
              : tab === 'experience' ? (experienceDueOnly ? t('emptyExperienceDue') : t('emptyExperience')) : t('emptyActive')
        const emptyIcon = tab === 'pending' ? 'clock' : tab === 'archived' ? 'archive' : tab === 'experience' ? 'sparkles' : 'memory'
        listBody = h('div', { className: 'dm-empty' },
          h('div', { className: 'dm-empty-icon' }, h(Icon, { name: emptyIcon, size: 24 })),
          h('p', { className: 'dm-empty-text' }, emptyText),
          hasFilters
            ? h('button', { type: 'button', className: 'dm-btn dm-btn-sm dm-empty-action', onClick: clearFilters }, t('clearFilters'))
            : tab === 'active' && !addOpen
              ? h('button', { type: 'button', className: 'dm-btn dm-btn-sm dm-btn-primary dm-empty-action', onClick: toggleAdd },
                h(Icon, { name: 'plus', size: 13 }), h('span', null, t('newMemory')))
              : null,
        )
      } else {
        const remaining = Math.max(0, Number(list.total) - list.items.length)
        listBody = h(React.Fragment, null,
          h('div', { className: 'dm-list' }, list.items.map(renderCard)),
          listError ? h('div', { className: 'dm-error-box', role: 'alert', style: { marginTop: '10px', padding: '18px 16px' } },
            h('p', { className: 'dm-error-text' }, listError),
            h('button', { type: 'button', className: 'dm-btn dm-btn-sm', onClick: () => loadList(list.items.length, true) },
              h(Icon, { name: 'restore', size: 13 }), h('span', null, t('retry'))),
          ) : null,
          listLoading
            ? h('div', { className: 'dm-list-status', role: 'status' }, h('span', { className: 'dm-spinner', 'aria-hidden': true }), h('span', null, t('loadingList')))
            : remaining > 0
              ? h('div', { className: 'dm-list-status' },
                h('button', { type: 'button', className: 'dm-btn', onClick: () => loadList(list.items.length, true) },
                  h(Icon, { name: 'layers', size: 14 }), h('span', null, t('loadMore')),
                  h('span', { className: 'dm-tab-count' }, t('remainingCount', { count: remaining })),
                ))
              : null,
        )
      }

      return h('div', { className: 'dm-root' },
        h('div', { className: 'dm-shell' },
          h('div', { className: 'dm-glow', 'aria-hidden': true }),
          h('header', { className: 'dm-hero' },
            h('div', { className: 'dm-brand' },
              h('div', { className: 'dm-brand-mark' }, h(Icon, { name: 'memory', size: 27 })),
              h('div', { className: 'dm-brand-text' },
                h('h1', { className: 'dm-title' }, t('title')),
                h('p', { className: 'dm-subtitle' }, t('subtitle')),
              ),
            ),
            h('button', {
              type: 'button', className: 'dm-btn dm-btn-primary dm-btn-lg', 'aria-expanded': addOpen,
              'aria-controls': 'dm-add-form', onClick: toggleAdd,
            }, h(Icon, { name: addOpen ? 'x' : 'plus', size: 16 }), h('span', null, addOpen ? t('cancel') : t('newMemory'))),
          ),
          h('div', { id: 'dm-add-form' }, addForm),
          h('div', { className: 'dm-stats' },
            statItems.map((item) => h('div', { key: item.key, className: 'dm-stat' },
              h('div', { className: 'dm-stat-top' }, h(Icon, { name: item.icon, size: 13 }), h('span', null, item.label)),
              h('div', { className: cx('dm-stat-value', item.tone === 'brand' && 'dm-stat-value-brand', item.tone === 'warn' && 'dm-stat-value-warn') }, item.value),
            )),
          ),
          h(AutomationSection, { t, overview }),
          Number(stats.pending) > 0 && tab !== 'pending' ? h('div', { className: 'dm-banner', role: 'status' },
            h('div', { className: 'dm-banner-text' },
              h(Icon, { name: 'clock', size: 16 }),
              h('span', null, t('pendingBanner', { count: Number(stats.pending) })),
            ),
            h('button', { type: 'button', className: 'dm-btn dm-btn-sm', onClick: reviewNow },
              h(Icon, { name: 'shield', size: 13 }), h('span', null, t('reviewNow'))),
          ) : null,
          Number(overview.experiences?.dueCount) > 0 && !(tab === 'experience' && experienceDueOnly)
            ? h('div', { className: 'dm-banner dm-banner-exp', role: 'status' },
              h('div', { className: 'dm-banner-text' },
                h(Icon, { name: 'layers', size: 16 }),
                h('span', null, t('expDueBanner', { count: Number(overview.experiences.dueCount) })),
              ),
              h('button', { type: 'button', className: 'dm-btn dm-btn-sm', onClick: reviewExperience },
                h(Icon, { name: 'shield', size: 13 }), h('span', null, t('expReviewNow'))),
            ) : null,
          h('div', { className: 'dm-toolbar' },
            h('div', { className: 'dm-tabs', role: 'tablist', 'aria-label': t('title') },
              tabItems.map((item) => h('button', {
                key: item.id, id: 'dm-tab-' + item.id, type: 'button', role: 'tab', className: 'dm-tab',
                'aria-selected': tab === item.id, 'aria-controls': 'dm-memory-list',
                onClick: () => { setExperienceDueOnly(false); setTab(item.id) },
              }, h('span', null, item.label), h('span', { className: 'dm-tab-count' }, item.count))),
            ),
            h('div', { className: 'dm-search' },
              h(Icon, { name: 'search', size: 15 }),
              h('input', {
                className: 'dm-input', type: 'search', value: query, autoComplete: 'off', spellCheck: false,
                placeholder: t('searchPlaceholder'), 'aria-label': t('searchLabel'),
                onChange: (event) => setQuery(event.target.value),
              }),
            ),
            h('select', {
              className: 'dm-select', value: kindFilter, 'aria-label': t('filterKind'),
              onChange: (event) => setKindFilter(event.target.value),
            },
            h('option', { value: '' }, t('allKinds')),
            KINDS.map((kind) => h('option', { key: kind, value: kind }, t('kind_' + kind))),
            ),
            h('select', {
              className: 'dm-select', value: scopeFilter, 'aria-label': t('filterScope'),
              onChange: (event) => setScopeFilter(event.target.value),
            },
            h('option', { value: '' }, t('allScopes')),
            h('option', { value: 'global' }, t('scopeGlobalShort')),
            h('option', { value: 'workspace' }, t('scopeWorkspaceShort')),
            h('option', { value: 'session' }, t('scopeSessionShort')),
            ),
          ),
          h('div', { id: 'dm-memory-list', role: 'tabpanel', 'aria-labelledby': 'dm-tab-' + tab, 'aria-busy': listLoading || undefined }, listBody),
          h(MaintenanceSection, { t, stats, onChanged: refreshAll }),
          h('div', { className: 'dm-footer' },
            h('span', { className: 'dm-footer-local' }, h(Icon, { name: 'shield', size: 12 }), h('span', null, t('footerVersion', { version: CLIENT_VERSION }))),
            h('span', null, formatBytes(stats.dbSizeBytes)),
          ),
        ),
        notice ? h('div', { className: cx('dm-toast', notice.kind === 'error' && 'dm-toast-error'), role: notice.kind === 'error' ? 'alert' : 'status' },
          h('span', { className: 'dm-toast-icon' }, h(Icon, { name: notice.kind === 'error' ? 'alert' : 'check', size: 17 })),
          h('span', { className: 'dm-toast-text' }, notice.message),
          h('button', { type: 'button', className: 'dm-toast-close', 'aria-label': t('dismiss'), onClick: () => setNotice(null) }, h(Icon, { name: 'x', size: 14 })),
        ) : null,
      )
    }

    function NavIcon() { return NAV_ICON }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        installStyles()
        ctx.locale.register(NS, MESSAGES)
        const label = ctx.locale.bind(NS)
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: 'dsh-memory',
          order: 30,
          label: () => label('nav'),
          locale: NS,
        }, NavIcon))
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: 'dsh-memory',
          order: 30,
          locale: NS,
        }, MemoryPanel))
      },
    }
  },
})
