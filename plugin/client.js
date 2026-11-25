/**
 * Browser half of the 学习板块 bundle.
 *
 * The page is one master–detail surface opened from the left sidebar:
 *
 * - the teacher list: course, name, one micro mastery bar and the last study
 *   time;
 * - the teacher detail: the 进行中 list (one row per parallel unit session), the
 *   four-level mastery summary, and a 2×2 block grid (当前单元 / 薄弱点与错题 /
 *   资料库 / 笔记) over the chapter/unit tree;
 * - the openings that prefill a composer draft and never send it: 开始/复习 for
 *   one unit in the teacher's own workspace, and 继续 for that unit's session.
 *
 * Every record lives on this machine through the bundle's Host half: the
 * teacher roster, `<workspace>/学习档案/progress.json`, note Markdown files and
 * exported handoff cards. The page only reads the library index the Host
 * builds; it never writes inside a library root.
 */
window.__ModuleLoader__.load({
  id: '@dsh-local/view-d4c0ab48-41f3-4ff8-be30-0ab771d60a7a',
  factory(require) {
    'use strict'

    const React = require('react')
    const h = React.createElement
    const { useEffect, useMemo, useRef, useState } = React

    /** Locale namespace owned by this plugin. */
    const NS = 'learning.board'
    /** Sidebar entry id; also the key of the main-area page it opens. */
    const PANEL_ID = 'learning'
    /** Prefix of the bundle's authenticated Host routes. */
    const API = '/dsh-learning-board'
    /** Directory, inside a teacher workspace, that owns the learning records. */
    const ARCHIVE_DIR = '学习档案'
    /** Fixed teacher identity; the roster rows are courses taught by D老师. */
    const TEACHER_NAME = 'D老师'
    /** Upper bound for one course addendum, mirrored by the Host. */
    const ADDENDUM_MAX = 4000
    /** Upper bound for a chapter scope note, mirrored by the Host. */
    const CHAPTER_RANGE_MAX = 1000
    /** Avatar crop: square stage, final bitmap and JPEG size cap. */
    const CROP_STAGE = 320
    const AVATAR_SIZE = 160
    const AVATAR_MAX_LENGTH = 120 * 1024
    const AVATAR_MAX_ZOOM = 3
    /** KaTeX stylesheet served by this bundle's Host asset route. */
    const KATEX_CSS_URL = '/dsh-learning-board/assets/katex/katex.min.css'
    /** Self-contained KaTeX ESM module served by the same route. */
    const KATEX_MODULE_URL = '/dsh-learning-board/assets/katex/katex.mjs'

    /** Injected KaTeX stylesheet, shared by every classroom mount. */
    let katexCssElement = null
    /** Resolved KaTeX namespace once loaded. */
    let katexModule = null
    /** One shared module load attempt. */
    let katexLoading = null
    /** Set once the module cannot load; formulas then stay plain text for good. */
    let katexUnavailable = false

    /** Inject the KaTeX stylesheet once per page. */
    function ensureKatexStylesheet() {
      if (katexCssElement !== null) return
      if (typeof document === 'undefined' || document === null || typeof document.createElement !== 'function') return
      const element = document.createElement('link')
      element.rel = 'stylesheet'
      element.href = KATEX_CSS_URL
      element.setAttribute('data-dsh-plugin', '@dsh-local/view-d4c0ab48-41f3-4ff8-be30-0ab771d60a7a')
      document.head.appendChild(element)
      katexCssElement = element
    }

    /** Load the KaTeX module once; a failure is permanent and never retried. */
    function loadKatex() {
      if (katexModule !== null) return Promise.resolve(katexModule)
      if (katexUnavailable) return Promise.resolve(null)
      if (katexLoading === null) {
        katexLoading = import(KATEX_MODULE_URL)
          .then((namespace) => {
            const candidate = namespace !== null && namespace !== undefined && typeof namespace.renderToString === 'function'
              ? namespace
              : (namespace && namespace.default ? namespace.default : null)
            if (candidate === null || typeof candidate.renderToString !== 'function') {
              throw new Error('KaTeX module has no renderToString')
            }
            katexModule = candidate
            return candidate
          })
          .catch((error) => {
            katexUnavailable = true
            console.error('learning: KaTeX unavailable, formulas stay plain text', error)
            return null
          })
      }
      return katexLoading
    }

    /**
     * One formula. While KaTeX loads (or after it failed) the original source
     * text is shown; a rendered formula is one span wrapping KaTeX's own HTML.
     */
    function MathSpan(props) {
      const { tex, displayMode, raw } = props
      const [html, setHtml] = useState(null)
      const [unavailable, setUnavailable] = useState(false)
      useEffect(() => {
        let cancelled = false
        if (katexUnavailable) {
          setUnavailable(true)
          return undefined
        }
        loadKatex().then((katex) => {
          if (cancelled) return
          if (katex === null) {
            setUnavailable(true)
            return
          }
          try {
            setHtml(katex.renderToString(tex, {
              displayMode: displayMode === true,
              throwOnError: false,
              strict: 'ignore',
            }))
          } catch (error) {
            console.error('learning: formula render failed', error)
            setUnavailable(true)
          }
        }).catch(() => {
          if (!cancelled) setUnavailable(true)
        })
        return () => {
          cancelled = true
        }
      }, [tex, displayMode])
      const plain = typeof raw === 'string' && raw !== '' ? raw : tex
      if (unavailable || html === null) {
        return h('span', { className: 'dsh-cr-math dsh-cr-math--plain' }, plain)
      }
      return h('span', {
        className: displayMode === true ? 'dsh-cr-math dsh-cr-math--display' : 'dsh-cr-math',
        dangerouslySetInnerHTML: { __html: html },
      })
    }

    /** Mastery scale, strongest first. */
    const LEVELS = ['mastered', 'basic', 'needs-work', 'not-understood']
    const LEVEL_KEY = {
      mastered: 'levelMastered',
      basic: 'levelBasic',
      'needs-work': 'levelNeedsWork',
      'not-understood': 'levelNotUnderstood',
    }
    /** Unit status scale. */
    const STATUSES = ['not-started', 'learning', 'review', 'mastered']
    const STATUS_KEY = {
      'not-started': 'statusNotStarted',
      learning: 'statusLearning',
      review: 'statusReview',
      mastered: 'statusMastered',
    }
    const STATUS_TONE = {
      'not-started': 'idle',
      learning: 'active',
      review: 'warn',
      mastered: 'success',
    }
    /** Question types a weak point or mistake can carry. */
    const QUESTION_TYPES = ['concept', 'code-output', 'code-function', 'execution', 'complexity', 'design', 'proof', 'other']
    const QUESTION_KEY = {
      concept: 'qtypeConcept',
      'code-output': 'qtypeCodeOutput',
      'code-function': 'qtypeCodeFunction',
      execution: 'qtypeExecution',
      complexity: 'qtypeComplexity',
      design: 'qtypeDesign',
      proof: 'qtypeProof',
      other: 'qtypeOther',
    }
    /** Teacher update files may use the enum value or either display label. */
    const QUESTION_TYPE_ALIASES = {
      '概念理解': 'concept',
      '概念': 'concept',
      Concept: 'concept',
      '代码输出': 'code-output',
      'Code output': 'code-output',
      '代码功能': 'code-function',
      'Code function': 'code-function',
      '执行过程': 'execution',
      Execution: 'execution',
      '复杂度': 'complexity',
      Complexity: 'complexity',
      '算法设计': 'design',
      'Algorithm design': 'design',
      '正确性证明': 'proof',
      '证明': 'proof',
      Proof: 'proof',
      '其他': 'other',
      Other: 'other',
    }
    const LEVEL_ALIASES = {
      mastered: 'mastered',
      '已掌握': 'mastered',
      Mastered: 'mastered',
      basic: 'basic',
      '基本掌握': 'basic',
      'Basically mastered': 'basic',
      'needs-work': 'needs-work',
      '需要巩固': 'needs-work',
      'Needs consolidation': 'needs-work',
      'not-understood': 'not-understood',
      '尚未理解': 'not-understood',
      'Not understood': 'not-understood',
    }
    function syncTypeOf(value) {
      const text = asText(value).trim()
      if (text === '') return 'other'
      if (QUESTION_TYPES.indexOf(text) !== -1) return text
      return QUESTION_TYPE_ALIASES[text] === undefined ? 'other' : QUESTION_TYPE_ALIASES[text]
    }
    function syncLevelOf(value) {
      const text = asText(value).trim()
      if (text === '') return null
      if (LEVELS.indexOf(text) !== -1) return text
      return LEVEL_ALIASES[text] === undefined ? null : LEVEL_ALIASES[text]
    }
    /** Fixed low-saturation course accents: avatar badges and progress bars only. */
    const ACCENTS = ['#c9699f', '#6f8f74', '#9a7f68', '#8a7ba8', '#8f8a68', '#6f8f8f']
    const SEGMENT_OPACITY = [1, 0.72, 0.46, 0.26]
    /** Library roots a teacher may carry. */
    const MAX_ROOTS = 4

    const SEED_PERSONA = ''
    const SEED_WORKSPACE = ''

    // ------------------------------------------------------------------
    // Copy
    // ------------------------------------------------------------------

    const zh = {
      panel: '学习',
      title: '学习',
      loading: '正在读取学习档案…',
      newTeacher: '新建课程',
      listLabel: '课程列表',
      listEmptyTitle: '还没有课程',
      listEmptyHint: '新建一门课程，选择工作区、填写课程补充设定，并添加 1–4 个资料库根目录。',
      neverStudied: '尚未开始',
      detailEmptyTitle: '选择一门课程',
      detailEmptyHint: '在左侧列表里选一门课程，查看章节、掌握度、薄弱点与笔记。',
      metaLine: '{points} 个知识点 · {units} 个单元',
      workspaceLabel: '工作区',
      archiveLabel: '档案目录',
      actionExport: '导出交接卡',
      actionLibrary: '打开资料库',
      actionEdit: '编辑课程',
      progressTitle: '进行中',
      progressCount: '{count} 章',
      actionContinue: '继续',
      progressEmptyTitle: '还没有进行中的单元',
      progressEmptyHint: '从下方章节树里选一章开始，或先添加章节。',
      progressNotStarted: '进度：尚未开始',
      actionStart: '开始学习',
      updatedBefore: '{time}更新',
      masteryTitle: '掌握度',
      masteryTotal: '共 {count} 个知识点',
      masteryEmpty: '还没有知识点，添加后才会计入掌握度。',
      blockCurrent: '当前章节',
      blockWeak: '薄弱点与错题',
      blockLibrary: '资料库',
      blockNotes: '笔记',
      currentEmpty: '还没有章节，先添加第 1 章。',
      breakpointLabel: '断点',
      breakpointEmpty: '尚未记录断点',
      pointAdd: '添加知识点',
      pointPlaceholder: '知识点名称，回车添加',
      weakAdd: '添加薄弱点',
      updatesSync: '同步老师更新 ({count})',
      updatesSyncing: '正在同步…',
      noticeUpdatesSynced: '已同步 {count} 条薄弱点',
      noticeUpdatesSyncedSkipped: '已同步 {count} 条薄弱点，已跳过 {skipped} 条未知知识点',
      noticeUpdatesSyncedDetail: '已同步 {count} 条薄弱点（{details}）',
      updatesDetailSpecified: '{count} 条按指定章归档',
      updatesDetailSkippedChapter: '{count} 条指定了不存在的章，已按当前章归档',
      updatesDetailSkippedMastery: '{count} 条未知知识点跳过',
      updatesDetailFuzzy: '按标题匹配到 {chapters}',
      noticeUpdatesFailed: '同步老师更新失败：{message}',
      weakEmpty: '还没有记录薄弱点或错题。',
      noteAdd: '添加笔记',
      notesRefresh: '刷新笔记',
      noteModeEdit: '编辑',
      noteModePreview: '预览',
      notePreviewEmpty: '还没有内容',
      noticeNotesFailed: '刷新笔记失败：{message}',
      noteEmpty: '还没有笔记，交接卡与单元笔记都会显示在这里。',
      noteLoading: '正在读取笔记…',
      noteExternal: '未关联单元',
      libraryNoRoots: '还没有资料库根目录',
      libraryNeedRoots: '编辑课程，添加 1–4 个资料库根目录。',
      libraryRootEmpty: '把教材、课件或题目放进这个根目录（只建索引，不复制）。',
      libraryLoading: '正在索引资料库…',
      libraryError: '索引失败：{message}',
      libraryRefresh: '刷新资料库',
      libraryCollapse: '收起',
      libraryExpand: '展开',
      libraryMore: '另有 {count} 份',
      libraryRootCount: '{count} 份文档',
      chaptersTitle: '章节',
      chapterEdit: '编辑章节',
      chapterStart: '开始这一章',
      chapterReview: '复习这一章',
      newSession: '新会话',
      newSessionBusy: '正在开新会话…',
      newSessionConfirmAction: '开新会话',
      confirmNewSessionTitle: '开新会话',
      confirmNewSessionBody: '在「{name}」上开一个新会话继续？本章的断点、掌握度和薄弱点会带过去，旧会话保留在工作区里。',
      noticeNewSessionFailed: '开新会话失败：{message}',
      chapterMoreUnits: '另有 {count} 个小节',
      chapterHideUnits: '收起小节',
      chapterPointCount: '{count} 个知识点',
      chapterAdd: '添加章节',
      chapterEmpty: '还没有章节，先添加第 1 章。',
      chapterUnitCount: '{count} 个单元',
      chapterDelete: '删除章节',
      unitAdd: '添加单元',
      unitStart: '开始这一段',
      unitReview: '复习这一段',
      unitEdit: '编辑单元',
      unitDelete: '删除单元',
      unitBreakpointShort: '断点：{text}',
      itemEdit: '编辑',
      itemDelete: '删除',
      formCourse: '课程名称',
      formAvatar: '头像',
      formAvatarPick: '选择图片',
      formAvatarClear: '清除',
      avatarTooLarge: '图片超过 5MB，换一张小一点的。',
      avatarBadType: '只支持 PNG / JPEG / WebP 图片。',
      avatarReadFailed: '图片读取失败，换一张试试。',
      avatarTooHeavy: '压缩后仍超过 120KB，换一张更简单的图片。',
      avatarCropTitle: '裁剪头像',
      avatarCropHint: '拖动图片调整位置；圆形遮罩内就是最终头像范围。',
      avatarZoom: '缩放',
      avatarReset: '重置',
      avatarUse: '使用这张',
      formWorkspace: '工作区文件夹',
      formAddendum: '课程补充设定',
      formPick: '选择文件夹',
      formRoots: '资料库根目录',
      formRootName: '根名称',
      formRootPath: '目录',
      formAddRoot: '添加根目录',
      formRemoveRoot: '移除根目录',
      formChapterTitle: '章节名称',
      formChapterRange: '范围说明（可选）',
      formUnitTitle: '单元名称',
      formUnitMode: '类型',
      formUnitStatus: '状态',
      formUnitBreakpoint: '断点（上次讲到哪里）',
      formNoteTitle: '笔记标题',
      formNoteBody: '笔记内容',
      formNoteUnit: '关联单元',
      formWeakTitle: '薄弱点或错题',
      formWeakType: '题型',
      formWeakNote: '备注',
      formSave: '保存',
      formCancel: '取消',
      formDelete: '删除',
      formClose: '关闭',
      modeMain: '主线',
      modeReview: '复习',
      levelMastered: '已掌握',
      levelBasic: '基本掌握',
      levelNeedsWork: '需要巩固',
      levelNotUnderstood: '尚未理解',
      statusNotStarted: '未开始',
      statusLearning: '学习中',
      statusReview: '待巩固',
      statusMastered: '已掌握',
      qtypeConcept: '概念理解',
      qtypeCodeOutput: '代码输出',
      qtypeCodeFunction: '代码功能',
      qtypeExecution: '执行过程',
      qtypeComplexity: '复杂度',
      qtypeDesign: '算法设计',
      qtypeProof: '正确性证明',
      qtypeOther: '其他',
      noticeDismiss: '关闭提示',
      noticeHostOff: '无法连接本机学习档案服务，页面暂时不能保存。',
      noticeArchiveFailed: '读取学习档案失败：{message}',
      noticeRepaired: '进度 json 已损坏，已备份为 {file} 并重置。',
      noticeSaveFailed: '保存失败：{message}',
      noticeNoteFailed: '笔记保存失败：{message}',
      noticeNoteReadFailed: '笔记读取失败：{message}',
      noticeCardWritten: '交接卡已写入 {path}',
      noticeCardFailed: '导出失败：{message}',
      noticeWorkspaceUnset: '请先在「编辑课程」里指定工作区文件夹。',
      noticeSessionFailed: '无法打开会话：{message}',
      noticeWorkspaceFailed: '无法打开工作区：{message}',
      noticeRootsInvalid: '资料库根目录需要 1–4 个，并且每个都要填写目录。',
      formRequiredPath: '请填写这一项',
      addendumTitle: '课程补充设定',
      addendumEmpty: '未填写，点这里添加',
      personaButton: '学习人设',
      personaTitle: '学习人设',
      personaChars: '{count} 字',
      personaSaved: '已保存，下一轮对话生效',
      personaLoading: '正在读取人设…',
      personaLoadFailed: '读取学习人设失败：{message}',
      personaSaveFailed: '保存学习人设失败：{message}',
      confirmDeleteTeacherTitle: '删除课程？',
      confirmDeleteTeacherBody: '将删除「{name}」的课程与学习档案索引，工作区里的文件不会受影响。',
      confirmDeleteChapterTitle: '删除章节？',
      confirmDeleteChapterBody: '将删除「{name}」及其下的单元与知识点。',
      confirmDeleteUnitTitle: '删除单元？',
      confirmDeleteUnitBody: '将删除「{name}」及其知识点。',
      confirmDeleteNoteTitle: '删除笔记？',
      confirmDeleteNoteBody: '将删除「{name}」这个 Markdown 文件。',
      confirmDelete: '确认删除',
      timeJustNow: '刚刚',
      timeMinutes: '{count} 分钟前',
      timeHours: '{count} 小时前',
      timeDays: '{count} 天前',
      rowMasteryAria: '掌握度：{summary}',
      crTitle: '课堂',
      crBack: '返回学习档案',
      crOpening: '正在打开课堂…',
      crStarting: '正在开始上课…',
      crEmptyTitle: '{teacher}：我们从「{unit}」开始',
      crEmptyHint: '说「继续」让老师接着上次的断点，或直接提问。',
      crStart: '开始上课',
      crPlaceholder: '给老师发消息…',
      crSend: '发送',
      crStop: '停止',
      crSendHint: 'Enter 发送 · Shift+Enter 换行',
      crError: '课堂打不开：{message}',
      crOutline: '课堂大纲',
      crOutlineMore: '…后面还有 {count} 条',
      crQuizSubmit: '提交这组答案',
      crQuizClear: '清空',
      crQuizSubmitting: '正在提交…',
      crQuizSubmitted: '已提交，等老师批改',
      crQuizFailed: '提交失败，可修改后重试',
      crQuizBlank: '空{index}',
      crQuizShort: '写你的答案…',
      noticeSendFailed: '发送失败：{message}',
      noticeStopFailed: '停止失败：{message}',
    }

    const en = {
      panel: 'Learning',
      title: 'Learning',
      loading: 'Reading the learning archive…',
      newTeacher: 'New course',
      listLabel: 'Courses',
      listEmptyTitle: 'No courses yet',
      listEmptyHint: 'Add a course with a workspace, course notes and 1–4 library roots.',
      neverStudied: 'Not started',
      detailEmptyTitle: 'Select a course',
      detailEmptyHint: 'Pick a course on the left to see chapters, mastery, weak points and notes.',
      metaLine: '{points} knowledge points · {units} units',
      workspaceLabel: 'Workspace',
      archiveLabel: 'Archive folder',
      actionExport: 'Export handoff card',
      actionLibrary: 'Open workspace',
      actionEdit: 'Edit course',
      progressTitle: 'In progress',
      progressCount: '{count} chapters',
      actionContinue: 'Continue',
      progressEmptyTitle: 'No unit in progress',
      progressEmptyHint: 'Start one chapter from the tree below, or add a chapter first.',
      progressNotStarted: 'Progress: not started',
      actionStart: 'Start learning',
      updatedBefore: 'updated {time}',
      masteryTitle: 'Mastery',
      masteryTotal: '{count} knowledge points',
      masteryEmpty: 'No knowledge points yet; add some to count them here.',
      blockCurrent: 'Current chapter',
      blockWeak: 'Weak points and mistakes',
      blockLibrary: 'Library',
      blockNotes: 'Notes',
      currentEmpty: 'No chapters yet — add chapter 1.',
      breakpointLabel: 'Breakpoint',
      breakpointEmpty: 'No breakpoint recorded',
      pointAdd: 'Add knowledge point',
      pointPlaceholder: 'Knowledge point name, press Enter',
      weakAdd: 'Add weak point',
      updatesSync: 'Sync teacher updates ({count})',
      updatesSyncing: 'Syncing…',
      noticeUpdatesSynced: 'Synced {count} weak points',
      noticeUpdatesSyncedSkipped: 'Synced {count} weak points; skipped {skipped} unknown points',
      noticeUpdatesSyncedDetail: 'Synced {count} weak points ({details})',
      updatesDetailSpecified: '{count} archived under the specified chapter',
      updatesDetailSkippedChapter: '{count} named a missing chapter and went to the current chapter',
      updatesDetailSkippedMastery: '{count} unknown knowledge points skipped',
      updatesDetailFuzzy: 'Matched by title: {chapters}',
      noticeUpdatesFailed: 'Could not sync teacher updates: {message}',
      weakEmpty: 'No weak points or mistakes recorded.',
      noteAdd: 'Add note',
      notesRefresh: 'Refresh notes',
      noteModeEdit: 'Edit',
      noteModePreview: 'Preview',
      notePreviewEmpty: 'Nothing here yet',
      noticeNotesFailed: 'Could not refresh notes: {message}',
      noteEmpty: 'No notes yet; handoff cards and unit notes appear here.',
      noteLoading: 'Reading the note…',
      noteExternal: 'No unit',
      libraryNoRoots: 'No library roots yet',
      libraryNeedRoots: 'Edit the course and add 1–4 library roots.',
      libraryRootEmpty: 'Put textbooks, slides or exercises in this root (indexed only, never copied).',
      libraryLoading: 'Indexing the library…',
      libraryError: 'Index failed: {message}',
      libraryRefresh: 'Refresh library',
      libraryCollapse: 'Collapse',
      libraryExpand: 'Expand',
      libraryMore: '{count} more',
      libraryRootCount: '{count} documents',
      chaptersTitle: 'Chapters',
      chapterEdit: 'Edit chapter',
      chapterStart: 'Start this chapter',
      chapterReview: 'Review this chapter',
      newSession: 'New session',
      newSessionBusy: 'Opening new session…',
      newSessionConfirmAction: 'Open new session',
      confirmNewSessionTitle: 'New session',
      confirmNewSessionBody: 'Open a new session to continue “{name}”? This chapter’s breakpoint, mastery points and weak spots will carry over; the old session stays in the workspace.',
      noticeNewSessionFailed: 'Could not open a new session: {message}',
      chapterMoreUnits: '{count} more sections',
      chapterHideUnits: 'Hide sections',
      chapterPointCount: '{count} knowledge points',
      chapterAdd: 'Add chapter',
      chapterEmpty: 'No chapters yet — add chapter 1.',
      chapterUnitCount: '{count} units',
      chapterDelete: 'Delete chapter',
      unitAdd: 'Add unit',
      unitStart: 'Start this part',
      unitReview: 'Review this part',
      unitEdit: 'Edit unit',
      unitDelete: 'Delete unit',
      unitBreakpointShort: 'Breakpoint: {text}',
      itemEdit: 'Edit',
      itemDelete: 'Delete',
      formCourse: 'Course name',
      formAvatar: 'Avatar',
      formAvatarPick: 'Choose image',
      formAvatarClear: 'Clear',
      avatarTooLarge: 'The image is larger than 5MB; pick a smaller one.',
      avatarBadType: 'Only PNG, JPEG or WebP images are supported.',
      avatarReadFailed: 'Could not read the image; try another one.',
      avatarTooHeavy: 'Still larger than 120KB after compression; use a simpler image.',
      avatarCropTitle: 'Crop avatar',
      avatarCropHint: 'Drag to reposition; the circle marks the final avatar area.',
      avatarZoom: 'Zoom',
      avatarReset: 'Reset',
      avatarUse: 'Use this image',
      formWorkspace: 'Workspace folder',
      formAddendum: 'Course notes',
      formPick: 'Choose folder',
      formRoots: 'Library roots',
      formRootName: 'Root name',
      formRootPath: 'Directory',
      formAddRoot: 'Add root',
      formRemoveRoot: 'Remove root',
      formChapterTitle: 'Chapter title',
      formChapterRange: 'Scope (optional)',
      formUnitTitle: 'Unit title',
      formUnitMode: 'Mode',
      formUnitStatus: 'Status',
      formUnitBreakpoint: 'Breakpoint (where you stopped)',
      formNoteTitle: 'Note title',
      formNoteBody: 'Note',
      formNoteUnit: 'Unit',
      formWeakTitle: 'Weak point or mistake',
      formWeakType: 'Question type',
      formWeakNote: 'Note',
      formSave: 'Save',
      formCancel: 'Cancel',
      formDelete: 'Delete',
      formClose: 'Close',
      modeMain: 'Main line',
      modeReview: 'Review',
      levelMastered: 'Mastered',
      levelBasic: 'Basically mastered',
      levelNeedsWork: 'Needs consolidation',
      levelNotUnderstood: 'Not understood',
      statusNotStarted: 'Not started',
      statusLearning: 'Learning',
      statusReview: 'Needs review',
      statusMastered: 'Mastered',
      qtypeConcept: 'Concept',
      qtypeCodeOutput: 'Code output',
      qtypeCodeFunction: 'Code function',
      qtypeExecution: 'Execution',
      qtypeComplexity: 'Complexity',
      qtypeDesign: 'Algorithm design',
      qtypeProof: 'Correctness proof',
      qtypeOther: 'Other',
      noticeDismiss: 'Dismiss notice',
      noticeHostOff: 'The local learning-archive service is unreachable; this page cannot save right now.',
      noticeArchiveFailed: 'Could not read the learning archive: {message}',
      noticeRepaired: 'progress.json was corrupt; it was backed up as {file} and reset.',
      noticeSaveFailed: 'Saving failed: {message}',
      noticeNoteFailed: 'Could not save the note: {message}',
      noticeNoteReadFailed: 'Could not read the note: {message}',
      noticeCardWritten: 'Handoff card written to {path}',
      noticeCardFailed: 'Export failed: {message}',
      noticeWorkspaceUnset: 'Set a workspace folder in “Edit course” first.',
      noticeSessionFailed: 'Could not open the session: {message}',
      noticeWorkspaceFailed: 'Could not open the workspace: {message}',
      noticeRootsInvalid: 'Keep 1–4 library roots and fill in a directory for each.',
      formRequiredPath: 'This field is required',
      addendumTitle: 'Course notes',
      addendumEmpty: 'Not set — click to add',
      personaButton: 'Learning persona',
      personaTitle: 'Learning persona',
      personaChars: '{count} characters',
      personaSaved: 'Saved; applies to the next turn',
      personaLoading: 'Reading the persona…',
      personaLoadFailed: 'Could not read the learning persona: {message}',
      personaSaveFailed: 'Could not save the learning persona: {message}',
      confirmDeleteTeacherTitle: 'Delete this course?',
      confirmDeleteTeacherBody: 'Deletes “{name}” and its learning archive index. Files in the workspace are untouched.',
      confirmDeleteChapterTitle: 'Delete this chapter?',
      confirmDeleteChapterBody: 'Deletes “{name}”, its units and their knowledge points.',
      confirmDeleteUnitTitle: 'Delete this unit?',
      confirmDeleteUnitBody: 'Deletes “{name}” and its knowledge points.',
      confirmDeleteNoteTitle: 'Delete this note?',
      confirmDeleteNoteBody: 'Deletes the Markdown file “{name}”.',
      confirmDelete: 'Delete',
      timeJustNow: 'just now',
      timeMinutes: '{count} min ago',
      timeHours: '{count} h ago',
      timeDays: '{count} d ago',
      rowMasteryAria: 'Mastery: {summary}',
      crTitle: 'Classroom',
      crBack: 'Back to learning',
      crOpening: 'Opening the classroom…',
      crStarting: 'Starting the lesson…',
      crEmptyTitle: '{teacher}: let us start with “{unit}”',
      crEmptyHint: 'Say “continue” to pick up the last breakpoint, or just ask a question.',
      crStart: 'Start the lesson',
      crPlaceholder: 'Message the teacher…',
      crSend: 'Send',
      crStop: 'Stop',
      crSendHint: 'Enter to send · Shift+Enter for a new line',
      crError: 'Could not open the classroom: {message}',
      crOutline: 'Class outline',
      crOutlineMore: '…{count} more',
      crQuizSubmit: 'Submit answers',
      crQuizClear: 'Clear',
      crQuizSubmitting: 'Submitting…',
      crQuizSubmitted: 'Submitted; waiting for review',
      crQuizFailed: 'Submit failed; edit and retry',
      crQuizBlank: 'Blank {index}',
      crQuizShort: 'Write your answer…',
      noticeSendFailed: 'Could not send: {message}',
      noticeStopFailed: 'Could not stop: {message}',
    }

    // ------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------

    function nowIso() {
      return new Date().toISOString()
    }

    function uid(prefix) {
      return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8)
    }

    function clone(value) {
      return JSON.parse(JSON.stringify(value))
    }

    function messageOf(error) {
      if (error instanceof Error && error.message) return error.message
      const text = String(error === undefined || error === null ? '' : error)
      return text === '' ? 'unknown' : text
    }

    function asArray(value) {
      return Array.isArray(value) ? value : []
    }

    function asText(value) {
      return typeof value === 'string' ? value : ''
    }

    function isPathLike(value) {
      if (typeof value !== 'string') return false
      const text = value.trim()
      if (text === '') return false
      return /^[A-Za-z]:[\\/]/.test(text) || text.indexOf('\\\\') === 0 || text.charAt(0) === '/'
    }

    function basenameOf(value) {
      const parts = String(value).split(/[\\/]/).filter(Boolean)
      return parts.length === 0 ? String(value) : parts[parts.length - 1]
    }

    function formatAbsolute(value) {
      const date = value instanceof Date ? value : new Date(value)
      if (Number.isNaN(date.getTime())) return '—'
      const pad = (number) => String(number).padStart(2, '0')
      return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
        + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
    }

    function formatRelative(value, t) {
      if (value === null || value === undefined || value === '') return null
      const time = typeof value === 'number' ? value : Date.parse(value)
      if (!Number.isFinite(time)) return null
      const diff = Date.now() - time
      if (diff < 60 * 1000) return t('timeJustNow')
      const minutes = Math.floor(diff / 60000)
      if (minutes < 60) return t('timeMinutes', { count: minutes })
      const hours = Math.floor(minutes / 60)
      if (hours < 24) return t('timeHours', { count: hours })
      const days = Math.floor(hours / 24)
      if (days < 30) return t('timeDays', { count: days })
      return formatAbsolute(value)
    }

    function levelOf(value) {
      return LEVELS.indexOf(value) === -1 ? 'not-understood' : value
    }

    function statusOf(value) {
      return STATUSES.indexOf(value) === -1 ? 'not-started' : value
    }

    function typeOf(value) {
      return QUESTION_TYPES.indexOf(value) === -1 ? 'other' : value
    }

    function accentOf(teacher) {
      const index = Number.isInteger(teacher.accent) ? teacher.accent : 0
      return ACCENTS[((index % ACCENTS.length) + ACCENTS.length) % ACCENTS.length]
    }

    function initialOf(teacher) {
      return (teacher.course.trim() || teacher.name.trim() || '?').slice(0, 1)
    }

    /**
     * Teacher avatar value: an image data URL only. Old glyph/emoji values
     * (or anything else) load as empty and render as the course initial badge.
     */
    function normalizeAvatar(value) {
      const text = asText(value).trim()
      if (!text.startsWith('data:image/')) return ''
      return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(text) && text.length <= 120 * 1024 ? text : ''
    }

    function avatarOf(teacher) {
      const avatar = teacher === null || teacher === undefined ? '' : normalizeAvatar(teacher.avatar)
      return avatar === '' ? null : { kind: 'image', value: avatar }
    }

    /** One avatar for the teacher list, the detail header and the classroom. */
    function TeacherAvatar(props) {
      const { teacher } = props
      const variant = props.variant === 'detail' ? 'detail' : (props.variant === 'classroom' ? 'classroom' : 'row')
      const classes = variant === 'detail'
        ? 'dsh-lb-avatar dsh-lb-avatar--lg'
        : (variant === 'classroom' ? 'dsh-cr-avatar' : 'dsh-lb-avatar')
      const avatar = avatarOf(teacher)
      if (avatar !== null) {
        return h('span', { className: classes + ' dsh-lb-avatar--image', 'aria-hidden': 'true' },
          h('img', { className: 'dsh-lb-avatar-img', src: avatar.value, alt: '' }))
      }
      const label = teacher === null || teacher === undefined ? '?' : initialOf(teacher)
      const accent = teacher === null || teacher === undefined ? ACCENTS[0] : accentOf(teacher)
      return h('span', { className: classes, style: { background: accent }, 'aria-hidden': 'true' }, label)
    }

    // ------------------------------------------------------------------
    // Roster and archive model (client-side mirrors of the Host records)
    // ------------------------------------------------------------------

    function seedRoster() {
      return {
        version: 1,
        teachers: [{
          id: 'teacher-d',
          name: 'D老师',
          course: '算法设计与分析',
          persona: SEED_PERSONA,
          addendum: '',
          workspace: SEED_WORKSPACE,
          roots: [
            { id: 'root-textbook', name: '教材 md', path: SEED_WORKSPACE + '\\refs\\教材\\md' },
            { id: 'root-slides', name: '课件 pdf', path: SEED_WORKSPACE + '\\refs\\课件_pdf' },
            { id: 'root-midterm', name: '期中复习', path: SEED_WORKSPACE + '\\期中复习' },
          ],
          accent: 0,
          createdAt: nowIso(),
          updatedAt: nowIso(),
        }],
        selectedTeacherId: 'teacher-d',
      }
    }

    function normalizeRoot(value, index) {
      if (!value || typeof value !== 'object') return null
      const target = asText(value.path).trim()
      if (target === '') return null
      const name = asText(value.name).trim()
      return {
        id: asText(value.id) || uid('root'),
        name: name === '' ? basenameOf(target) : name,
        path: target,
      }
    }

    function normalizeAddendum(value) {
      return asText(value).trim().slice(0, ADDENDUM_MAX)
    }

    function makeTeacher(values, index) {
      const workspace = asText(values.workspace).trim()
      const roots = asArray(values.roots).map(normalizeRoot).filter(Boolean).slice(0, MAX_ROOTS)
      return {
        id: asText(values.id) || uid('teacher'),
        name: asText(values.name).trim(),
        course: asText(values.course).trim(),
        persona: asText(values.persona),
        addendum: normalizeAddendum(values.addendum),
        workspace,
        roots,
        accent: Number.isInteger(values.accent) ? values.accent : index % ACCENTS.length,
        avatar: normalizeAvatar(values.avatar),
        createdAt: asText(values.createdAt) || nowIso(),
        updatedAt: nowIso(),
      }
    }

    function emptyArchive(teacher) {
      return {
        version: 1,
        teacher: { name: teacher === undefined ? '' : teacher.name, course: teacher === undefined ? '' : teacher.course },
        chapters: [],
        points: [],
        weak: [],
        notes: [],
        lastStudiedAt: null,
        updatedAt: nowIso(),
      }
    }

    function allUnits(archive) {
      const rows = []
      if (archive === undefined || archive === null) return rows
      for (const chapter of asArray(archive.chapters)) {
        for (const unit of asArray(chapter.units)) rows.push({ chapter, unit })
      }
      return rows
    }

    function findUnitIn(archive, unitId) {
      return allUnits(archive).find((row) => row.unit.id === unitId) || null
    }

    function findChapterIn(archive, chapterId) {
      return asArray(archive && archive.chapters).find((chapter) => chapter.id === chapterId) || null
    }

    /** The chapter's effective unit: its only unit, or the most recently updated one. */
    function primaryUnitOf(chapter) {
      const units = asArray(chapter && chapter.units)
      if (units.length === 0) return null
      if (units.length === 1) return units[0]
      return units.slice().sort((left, right) => String(right.updatedAt).localeCompare(String(left.updatedAt)))[0]
    }

    /** A hidden all-chapter unit; it carries sessionId, breakpoint, points and notes. */
    function hiddenChapterUnit() {
      return {
        id: uid('unit'),
        title: '全章',
        mode: 'main',
        status: 'not-started',
        sessionId: null,
        breakpoint: '',
        updatedAt: nowIso(),
      }
    }

    function chapterPointsOf(archive, chapter) {
      const unitIds = new Set(asArray(chapter && chapter.units).map((unit) => unit.id))
      return asArray(archive && archive.points).filter((point) => point.chapterId === chapter.id || unitIds.has(point.unitId))
    }

    /** Teacher updates attach weak points to the current chapter's primary unit. */
    function syncTargetOf(archive) {
      const current = currentUnitOf(archive)
      const chapter = current !== null
        ? current.chapter
        : (asArray(archive && archive.chapters).find((item) => primaryUnitOf(item) !== null) || null)
      if (chapter === null) return { chapterId: null, unitId: null }
      const unit = primaryUnitOf(chapter)
      return { chapterId: chapter.id, unitId: unit === null ? null : unit.id }
    }

    /**
     * Resolve an optional weak[].chapter: exact trimmed title first, then a
     * whitespace-insensitive contains match. The first chapter in archive
     * order wins.
     */
    function matchChapterByTitle(archive, value) {
      const target = asText(value).trim()
      if (target === '') return null
      const chapters = asArray(archive && archive.chapters)
      const exact = chapters.find((chapter) => asText(chapter.title).trim() === target)
      if (exact !== undefined) return { chapter: exact, fuzzy: false }
      const needle = target.replace(/\s+/g, '')
      if (needle === '') return null
      const fuzzy = chapters.find((chapter) => asText(chapter.title).replace(/\s+/g, '').includes(needle))
      return fuzzy === undefined ? null : { chapter: fuzzy, fuzzy: true }
    }

    /** Primary unit of a matched chapter; create the hidden unit when it has none. */
    function ensureChapterTarget(chapter) {
      if (chapter === null || chapter === undefined) return { chapterId: null, unitId: null }
      if (asArray(chapter.units).length === 0) chapter.units = [hiddenChapterUnit()]
      const unit = primaryUnitOf(chapter)
      return { chapterId: chapter.id, unitId: unit === null ? null : unit.id }
    }

    function parseUpdateFile(file) {
      let payload
      try {
        payload = JSON.parse(asText(file.content).replace(/^\uFEFF/, ''))
      } catch (error) {
        throw new Error('更新文件 ' + file.name + ' 不是有效 JSON')
      }
      if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
        throw new Error('更新文件 ' + file.name + ' 格式无效')
      }
      const rawWeak = payload.weak === undefined ? [] : payload.weak
      const rawMastery = payload.mastery === undefined ? [] : payload.mastery
      if (!Array.isArray(rawWeak) || !Array.isArray(rawMastery)) {
        throw new Error('更新文件 ' + file.name + ' 的 weak/mastery 必须是数组')
      }
      const weak = []
      for (const item of rawWeak) {
        if (item === null || typeof item !== 'object' || typeof item.title !== 'string' || item.title.trim() === '') {
          throw new Error('更新文件 ' + file.name + ' 的 weak 条目无效')
        }
        const note = typeof item.note === 'string' ? item.note : ''
        weak.push({
          title: item.title.trim(),
          type: syncTypeOf(item.type),
          chapter: typeof item.chapter === 'string' ? item.chapter.trim() : '',
          note: note.trim() === '' ? '来源：' + file.name : note + '\n来源：' + file.name,
        })
      }
      const mastery = []
      for (const item of rawMastery) {
        if (item === null || typeof item !== 'object' || typeof item.point !== 'string' || item.point.trim() === '') {
          throw new Error('更新文件 ' + file.name + ' 的 mastery 条目无效')
        }
        mastery.push({ point: item.point.trim(), level: syncLevelOf(item.level) })
      }
      return { weak, mastery }
    }

    /** Active chapters (one row per chapter), newest activity first. */
    function activeChapterRows(archive) {
      const rows = []
      for (const chapter of asArray(archive && archive.chapters)) {
        const units = asArray(chapter.units).filter((unit) => isActiveUnit(unit))
        if (units.length === 0) continue
        const unit = units.slice().sort((left, right) => String(right.updatedAt).localeCompare(String(left.updatedAt)))[0]
        rows.push({ chapter, unit })
      }
      return rows.sort((left, right) => String(right.unit.updatedAt).localeCompare(String(left.unit.updatedAt)))
    }

    function candidateChapterOf(archive) {
      const chapters = asArray(archive && archive.chapters)
      return chapters.find((chapter) => {
        const unit = primaryUnitOf(chapter)
        return unit === null || unit.status === 'not-started'
      }) || chapters.find((chapter) => {
        const unit = primaryUnitOf(chapter)
        return unit !== null && unit.status !== 'mastered'
      }) || null
    }

    function isActiveUnit(unit) {
      return unit.status === 'learning' || unit.status === 'review' || (unit.sessionId !== null && unit.status !== 'mastered')
    }

    function activeUnits(archive) {
      return allUnits(archive)
        .filter((row) => isActiveUnit(row.unit))
        .sort((left, right) => String(right.unit.updatedAt).localeCompare(String(left.unit.updatedAt)))
    }

    function currentUnitOf(archive) {
      const active = activeUnits(archive)
      if (active.length > 0) return active[0]
      const rows = allUnits(archive)
      return rows.length > 0 ? rows[0] : null
    }

    function candidateUnitOf(archive) {
      const rows = allUnits(archive)
      return rows.find((row) => row.unit.status === 'not-started')
        || rows.find((row) => row.unit.status !== 'mastered')
        || null
    }

    function masteryStats(archive) {
      const counts = {}
      const titles = {}
      for (const level of LEVELS) {
        counts[level] = 0
        titles[level] = []
      }
      const points = asArray(archive && archive.points)
      for (const point of points) {
        const level = levelOf(point.level)
        counts[level] += 1
        titles[level].push(point.title)
      }
      return { total: points.length, counts, titles }
    }

    function lastActivityOf(archive) {
      if (archive === undefined || archive === null) return null
      let latest = Number.isFinite(archive.lastStudiedAt) ? archive.lastStudiedAt : null
      for (const row of allUnits(archive)) {
        const time = Date.parse(row.unit.updatedAt)
        if (!Number.isFinite(time)) continue
        if (latest === null || time > latest) latest = time
      }
      return latest
    }

    function findTeacher(roster, teacherId) {
      return asArray(roster && roster.teachers).find((teacher) => teacher.id === teacherId) || null
    }

    // ------------------------------------------------------------------
    // Generated content (always Chinese: it is course material, not UI copy)
    // ------------------------------------------------------------------

    const MODE_ZH = { main: '主线', review: '复习' }
    const STATUS_ZH = { 'not-started': '未开始', learning: '学习中', review: '待巩固', mastered: '已掌握' }
    const LEVEL_ZH = { mastered: '已掌握', basic: '基本掌握', 'needs-work': '需要巩固', 'not-understood': '尚未理解' }
    const TYPE_ZH = {
      concept: '概念理解',
      'code-output': '代码输出',
      'code-function': '代码功能',
      execution: '执行过程',
      complexity: '复杂度',
      design: '算法设计',
      proof: '正确性证明',
      other: '其他',
    }

    function unitKnowledgeLine(archive, unit) {
      const points = asArray(archive.points).filter((point) => point.unitId === unit.id)
      if (points.length === 0) return null
      return points.map((point) => point.title + '（' + LEVEL_ZH[levelOf(point.level)] + '）').join('；')
    }

    /** The opening instruction prefilled into a new session's composer. */
    function buildPrompt(teacher, archive, chapter, unit, mode) {
      const lines = []
      lines.push('【学习板块 · 开场指令】')
      lines.push('老师：' + (teacher.name || '（未命名）') + '｜课程：' + (teacher.course || '（未填写）'))
      lines.push('工作区：' + teacher.workspace)
      lines.push('')
      const units = asArray(chapter.units)
      const multipleUnits = units.length > 1
      const scope = multipleUnits ? chapter.title + ' · ' + unit.title : chapter.title
      lines.push('本次范围：' + scope + '（' + MODE_ZH[mode === 'review' ? 'review' : 'main'] + '）')
      if (unit.breakpoint.trim() !== '') lines.push('上次断点：' + unit.breakpoint.trim())
      const points = asArray(archive.points).filter((point) => point.unitId === unit.id)
      if (points.length > 0) {
        lines.push('该范围知识点掌握度：')
        for (const point of points) lines.push('- ' + point.title + '：' + LEVEL_ZH[levelOf(point.level)])
      }
      const weak = asArray(archive.weak).filter((item) => item.unitId === unit.id)
      if (weak.length > 0) {
        lines.push('薄弱点/错题：')
        for (const item of weak) {
          lines.push('- ' + item.title + '（' + TYPE_ZH[typeOf(item.type)] + '）'
            + (item.note.trim() === '' ? '' : '：' + item.note.trim()))
        }
      }
      lines.push('')
      if (mode === 'review') {
        lines.push((multipleUnits ? '这一小节' : '这一章') + '我已经学过，当前状态：' + STATUS_ZH[statusOf(unit.status)] + '。')
        lines.push('要求：以抽查、补漏、变式题为主，不要从头重讲；先快速确认我卡在哪一步，再针对薄弱点出题。')
      } else if (unit.breakpoint.trim() !== '') {
        lines.push('请从上次断点接着教，不要从头重讲：先复述当前断点，再按教学流程继续。')
      } else {
        lines.push('请从' + (multipleUnits ? '这一小节' : '本章') + '的开头开始，按教学流程推进；章内由你自行分成若干段讲，一次只讲一段，等我作答批改后再继续。')
      }
      lines.push('严格按系统提示中的教学规范、输出格式与 quiz / walkthrough 契约执行。')
      lines.push('每个阶段结束输出《学习进度交接卡》，我会把它贴回「学习」页的笔记。')
      return lines.join('\n')
    }

    /** The teacher-level handoff card written into the archive folder. */
    function buildCard(teacher, archive) {
      const stats = masteryStats(archive)
      const units = allUnits(archive)
      const active = activeUnits(archive)
      const lines = []
      lines.push('# 学习进度交接卡')
      lines.push('')
      lines.push('- 老师：' + (teacher.name || '（未命名）'))
      lines.push('- 课程：' + (teacher.course || '（未填写）'))
      lines.push('- 工作区：' + teacher.workspace)
      lines.push('- 导出时间：' + formatAbsolute(new Date()))
      lines.push('')
      lines.push('## 掌握度总表（共 ' + stats.total + ' 个知识点）')
      lines.push('')
      lines.push('| 掌握度 | 数量 | 知识点 |')
      lines.push('| --- | --- | --- |')
      for (const level of LEVELS) {
        lines.push('| ' + LEVEL_ZH[level] + ' | ' + stats.counts[level] + ' | ' + (stats.titles[level].join('、') || '—') + ' |')
      }
      lines.push('')
      lines.push('## 进行中单元')
      lines.push('')
      if (active.length === 0) {
        lines.push('暂无进行中的单元。')
        lines.push('')
      } else {
        for (const row of active) {
          const unit = row.unit
          lines.push('### ' + row.chapter.title + ' · ' + unit.title + '（' + MODE_ZH[unit.mode] + '）')
          lines.push('- 状态：' + STATUS_ZH[statusOf(unit.status)])
          lines.push('- 最近更新：' + formatAbsolute(unit.updatedAt))
          lines.push('- 断点：' + (unit.breakpoint.trim() === '' ? '未记录' : unit.breakpoint.trim()))
          lines.push('- 知识点掌握度：' + (unitKnowledgeLine(archive, unit) || '未记录'))
          const weak = asArray(archive.weak).filter((item) => item.unitId === unit.id)
          lines.push('- 薄弱点/错题：' + (weak.length === 0
            ? '未记录'
            : weak.map((item) => item.title + '（' + TYPE_ZH[typeOf(item.type)] + '）').join('；')))
          if (unit.sessionId) lines.push('- 会话：' + unit.sessionId)
          lines.push('')
        }
      }
      lines.push('## 单元总览')
      lines.push('')
      if (units.length === 0) {
        lines.push('暂无章节与单元。')
      } else {
        lines.push('| 章节 | 单元 | 类型 | 状态 | 最近更新 |')
        lines.push('| --- | --- | --- | --- | --- |')
        for (const row of units) {
          lines.push('| ' + row.chapter.title + ' | ' + row.unit.title + ' | ' + MODE_ZH[row.unit.mode]
            + ' | ' + STATUS_ZH[statusOf(row.unit.status)] + ' | ' + formatAbsolute(row.unit.updatedAt) + ' |')
        }
      }
      lines.push('')
      return lines.join('\n')
    }

    // ------------------------------------------------------------------
    // Host HTTP client
    // ------------------------------------------------------------------

    async function requestJson(path, options) {
      const response = await fetch(API + path, options)
      let payload = null
      try {
        payload = await response.json()
      } catch (error) {
        payload = null
      }
      if (!response.ok) {
        const message = payload && payload.error && payload.error.message
          ? payload.error.message
          : 'HTTP ' + response.status
        throw new Error(message)
      }
      if (payload === null || payload.ok !== true) throw new Error('空响应')
      return payload
    }

    function apiGet(path, params) {
      const query = new URLSearchParams()
      const source = params === undefined ? {} : params
      for (const key of Object.keys(source)) {
        const value = source[key]
        if (value === undefined || value === null || value === '') continue
        query.set(key, String(value))
      }
      const text = query.toString()
      return requestJson(path + (text === '' ? '' : '?' + text), { method: 'GET', headers: { accept: 'application/json' } })
    }

    function apiSend(method, path, body) {
      return requestJson(path, {
        method,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    }

    // ------------------------------------------------------------------
    // Controller: Host-backed state for the page
    // ------------------------------------------------------------------

    function createController(ctx) {
      const t = ctx.locale.bind(NS)
      let state = {
        phase: 'loading',
        roster: { teachers: [], selectedTeacherId: null },
        archives: {},
        archiveInfo: {},
        notes: {},
        updates: {},
        library: {},
        notice: null,
        classroom: null,
      }
      const listeners = new Set()
      let started = false
      let writeChain = Promise.resolve()
      /** Retained session binding shown by the classroom view, or null outside it. */
      let classroomRuntime = null

      function emit() {
        for (const listener of Array.from(listeners)) {
          try {
            listener()
          } catch (error) {
            console.error('learning: subscriber failed', error)
          }
        }
      }

      function patch(next) {
        state = Object.assign({}, state, next)
        emit()
      }

      function report(key, params) {
        patch({ notice: { key, params } })
      }

      function teacherOf(teacherId) {
        return findTeacher(state.roster, teacherId)
      }

      function queue(task) {
        writeChain = writeChain.then(task, task)
        return writeChain
      }

      function setArchive(teacherId, archive) {
        const archives = Object.assign({}, state.archives)
        archives[teacherId] = archive
        patch({ archives })
      }

      /** Load generation per teacher: a slower earlier read must not replace newer local edits. */
      const archiveLoadSeq = {}
      /** Local-edit epoch per teacher, bumped by every archive mutation. */
      const archiveEpoch = {}

      async function loadArchive(teacherId) {
        const teacher = teacherOf(teacherId)
        if (teacher === null) return
        if (!isPathLike(teacher.workspace)) {
          setArchive(teacherId, emptyArchive(teacher))
          return
        }
        const seq = (archiveLoadSeq[teacherId] || 0) + 1
        archiveLoadSeq[teacherId] = seq
        const epoch = archiveEpoch[teacherId] || 0
        try {
          const payload = await apiGet('/archive', { workspace: teacher.workspace })
          if (archiveLoadSeq[teacherId] !== seq) return
          if ((archiveEpoch[teacherId] || 0) === epoch) {
            setArchive(teacherId, payload.archive === null || payload.archive === undefined
              ? emptyArchive(teacher)
              : payload.archive)
          }
          const info = Object.assign({}, state.archiveInfo)
          info[teacherId] = {
            directory: payload.archiveDirectory,
            file: payload.archiveFile,
          }
          patch({ archiveInfo: info })
          if (typeof payload.repaired === 'string' && payload.repaired !== '') {
            report('noticeRepaired', { file: payload.repaired })
          }
        } catch (error) {
          if (archiveLoadSeq[teacherId] !== seq) return
          if ((archiveEpoch[teacherId] || 0) === epoch) setArchive(teacherId, emptyArchive(teacher))
          report('noticeArchiveFailed', { message: messageOf(error) })
        }
      }

      async function loadNotes(teacherId) {
        const teacher = teacherOf(teacherId)
        if (teacher === null) return
        const notes = Object.assign({}, state.notes)
        notes[teacherId] = { status: 'loading', files: [] }
        patch({ notes })
        try {
          const payload = await apiGet('/notes', { workspace: teacher.workspace })
          const next = Object.assign({}, state.notes)
          next[teacherId] = { status: 'ready', files: asArray(payload.files) }
          patch({ notes: next })
        } catch (error) {
          const next = Object.assign({}, state.notes)
          next[teacherId] = { status: 'error', files: [], error: messageOf(error) }
          patch({ notes: next })
        }
      }

      /** Force a fresh GET /notes for this teacher; the directory list is not cached. */
      async function refreshNotes(teacherId) {
        const teacher = teacherOf(teacherId)
        if (teacher === null) return
        await loadNotes(teacherId)
        const entry = state.notes[teacherId]
        if (entry !== undefined && entry.status === 'error') {
          report('noticeNotesFailed', { message: entry.error === undefined ? '' : entry.error })
        }
      }

      async function loadLibrary(teacherId, onlyRootId) {
        const teacher = teacherOf(teacherId)
        if (teacher === null) return
        const roots = asArray(teacher.roots).filter((root) => onlyRootId === undefined || root.id === onlyRootId)
        const cache = Object.assign({}, state.library)
        const own = Object.assign({}, cache[teacherId])
        for (const root of roots) own[root.id] = { status: 'loading', entries: [], truncated: false }
        cache[teacherId] = own
        patch({ library: cache })
        await Promise.all(roots.map(async (root) => {
          let result
          try {
            const payload = await apiGet('/library', { root: root.path })
            result = { status: 'ready', entries: asArray(payload.entries), truncated: payload.truncated === true }
          } catch (error) {
            result = { status: 'error', entries: [], truncated: false, error: messageOf(error) }
          }
          const nextCache = Object.assign({}, state.library)
          const nextOwn = Object.assign({}, nextCache[teacherId])
          nextOwn[root.id] = result
          nextCache[teacherId] = nextOwn
          patch({ library: nextCache })
        }))
      }

      function setUpdates(teacherId, next) {
        const updates = Object.assign({}, state.updates)
        updates[teacherId] = Object.assign({}, updates[teacherId] || {}, next)
        patch({ updates })
      }

      async function loadUpdates(teacherId, autoSync) {
        const teacher = teacherOf(teacherId)
        if (teacher === null || !isPathLike(teacher.workspace)) return
        const previous = state.updates[teacherId]
        if (previous !== undefined && previous.status === 'loading') return
        setUpdates(teacherId, { status: 'loading', syncing: false })
        try {
          const payload = await apiGet('/updates', { workspace: teacher.workspace })
          const files = asArray(payload.files).filter((file) => (
            file !== null && typeof file === 'object'
            && typeof file.name === 'string' && typeof file.content === 'string'
          ))
          setUpdates(teacherId, { status: 'ready', files, syncing: false })
          if (autoSync === true && files.length > 0) {
            if (state.archives[teacherId] === undefined) await loadArchive(teacherId)
            await syncUpdates(teacherId)
          }
        } catch (error) {
          setUpdates(teacherId, {
            status: 'error',
            files: previous === undefined ? [] : previous.files,
            syncing: false,
            error: messageOf(error),
          })
          report('noticeUpdatesFailed', { message: messageOf(error) })
        }
      }

      async function syncUpdates(teacherId) {
        const teacher = teacherOf(teacherId)
        if (teacher === null || !isPathLike(teacher.workspace)) return
        let entry = state.updates[teacherId]
        if (entry !== undefined && entry.syncing === true) return
        if (entry === undefined || entry.status !== 'ready' || asArray(entry.files).length === 0) {
          await loadUpdates(teacherId, false)
          entry = state.updates[teacherId]
        }
        if (entry === undefined || entry.syncing === true) return
        const files = asArray(entry.files)
        if (files.length === 0) return
        setUpdates(teacherId, { syncing: true })
        let parsed
        try {
          parsed = files.map(parseUpdateFile)
        } catch (error) {
          setUpdates(teacherId, { syncing: false })
          report('noticeUpdatesFailed', { message: messageOf(error) })
          return
        }
        const mergedWeak = []
        const mergedMastery = []
        for (const item of parsed) {
          mergedWeak.push(...item.weak)
          mergedMastery.push(...item.mastery)
        }
        let addedWeak = 0
        let specifiedWeak = 0
        let skippedChapter = 0
        let skippedMastery = 0
        const fuzzyChapters = new Set()
        try {
          await updateArchive(teacherId, (draft) => {
            const fallback = syncTargetOf(draft)
            const titles = new Set(asArray(draft.weak).map((item) => asText(item.title).trim()))
            const additions = []
            for (const item of mergedWeak) {
              if (titles.has(item.title)) continue
              titles.add(item.title)
              let target = fallback
              let specified = false
              if (item.chapter !== '') {
                const match = matchChapterByTitle(draft, item.chapter)
                if (match !== null) {
                  target = ensureChapterTarget(match.chapter)
                  specified = true
                  if (match.fuzzy) fuzzyChapters.add(match.chapter.title)
                }
              }
              additions.push({
                id: uid('weak'),
                chapterId: target.chapterId,
                unitId: target.unitId,
                title: item.title,
                type: item.type,
                note: item.note,
                createdAt: nowIso(),
                updatedAt: nowIso(),
              })
              if (item.chapter !== '') {
                if (specified) specifiedWeak += 1
                else skippedChapter += 1
              }
            }
            if (additions.length > 0) draft.weak = asArray(draft.weak).concat(additions)
            addedWeak = additions.length
            const points = new Map(asArray(draft.points).map((point) => [asText(point.title).trim(), point]))
            for (const item of mergedMastery) {
              const point = points.get(item.point)
              if (point === undefined || item.level === null) {
                skippedMastery += 1
                continue
              }
              point.level = item.level
              point.updatedAt = nowIso()
            }
          }, { strict: true })
        } catch (error) {
          setUpdates(teacherId, { syncing: false })
          report('noticeUpdatesFailed', { message: messageOf(error) })
          return
        }
        try {
          await apiSend('POST', '/updates/ack', {
            workspace: teacher.workspace,
            files: files.map((file) => file.name),
          })
        } catch (error) {
          setUpdates(teacherId, { syncing: false })
          report('noticeUpdatesFailed', { message: messageOf(error) })
          await loadUpdates(teacherId, false)
          return
        }
        setUpdates(teacherId, { status: 'ready', files: [], syncing: false })
        const details = []
        if (specifiedWeak > 0) details.push(t('updatesDetailSpecified', { count: specifiedWeak }))
        if (skippedChapter > 0) details.push(t('updatesDetailSkippedChapter', { count: skippedChapter }))
        if (skippedMastery > 0) details.push(t('updatesDetailSkippedMastery', { count: skippedMastery }))
        if (fuzzyChapters.size > 0) details.push(t('updatesDetailFuzzy', { chapters: Array.from(fuzzyChapters).join('、') }))
        if (details.length === 0) report('noticeUpdatesSynced', { count: addedWeak })
        else if (specifiedWeak === 0 && skippedChapter === 0 && skippedMastery > 0 && fuzzyChapters.size === 0) {
          report('noticeUpdatesSyncedSkipped', { count: addedWeak, skipped: skippedMastery })
        } else report('noticeUpdatesSyncedDetail', { count: addedWeak, details: details.join('，') })
      }

      async function loadExtras(teacherId, autoSync) {
        await Promise.all([
          loadNotes(teacherId),
          loadLibrary(teacherId),
          loadUpdates(teacherId, autoSync === true),
        ])
      }

      function persistRoster(roster) {
        return queue(async () => {
          try {
            const payload = await apiSend('PUT', '/roster', { roster })
            const selected = findTeacher(payload.roster, state.roster.selectedTeacherId) === null
              ? (payload.roster.teachers[0] ? payload.roster.teachers[0].id : null)
              : state.roster.selectedTeacherId
            patch({ roster: Object.assign({}, payload.roster, { selectedTeacherId: selected }) })
          } catch (error) {
            report('noticeSaveFailed', { message: messageOf(error) })
          }
        })
      }

      function persistArchive(teacherId, archive, strict) {
        const teacher = teacherOf(teacherId)
        if (teacher === null) return Promise.resolve()
        return queue(async () => {
          try {
            const payload = await apiSend('PUT', '/archive', { workspace: teacher.workspace, archive })
            setArchive(teacherId, payload.archive)
            const previous = state.archiveInfo[teacherId]
            const written = typeof payload.archiveFile === 'string' ? payload.archiveFile : ''
            const directory = written === ''
              ? (previous ? previous.directory : null)
              : written.replace(/[\\/][^\\/]+$/, '')
            const info = Object.assign({}, state.archiveInfo)
            info[teacherId] = { directory, file: written === '' ? (previous ? previous.file : null) : written }
            patch({ archiveInfo: info })
          } catch (error) {
            if (strict === true) throw error
            report('noticeSaveFailed', { message: messageOf(error) })
          }
        })
      }

      function updateArchive(teacherId, mutator, options) {
        const teacher = teacherOf(teacherId)
        if (teacher === null) return Promise.resolve()
        archiveEpoch[teacherId] = (archiveEpoch[teacherId] || 0) + 1
        const current = state.archives[teacherId] === undefined ? emptyArchive(teacher) : state.archives[teacherId]
        const next = clone(current)
        next.teacher = { name: teacher.name, course: teacher.course }
        mutator(next)
        next.updatedAt = nowIso()
        setArchive(teacherId, next)
        return persistArchive(teacherId, next, options !== null && options !== undefined && options.strict === true)
      }

      async function init() {
        if (started) return
        started = true
        try {
          const payload = await apiGet('/roster')
          const roster = payload.roster === null || payload.roster === undefined ? seedRoster() : payload.roster
          const selected = findTeacher(roster, roster.selectedTeacherId) === null
            ? (roster.teachers[0] ? roster.teachers[0].id : null)
            : roster.selectedTeacherId
          patch({ roster: Object.assign({}, roster, { selectedTeacherId: selected }), phase: 'ready' })
          if (typeof payload.repaired === 'string' && payload.repaired !== '') {
            report('noticeRepaired', { file: payload.repaired })
          }
          await Promise.all(asArray(roster.teachers).map((teacher) => loadArchive(teacher.id)))
          if (selected !== null) void loadExtras(selected, true)
        } catch (error) {
          console.error('learning: roster read failed', error)
          patch({ phase: 'ready', notice: { key: 'noticeHostOff' } })
        }
      }

      function selectTeacher(teacherId) {
        const roster = Object.assign({}, state.roster, { selectedTeacherId: teacherId })
        patch({ roster })
        if (teacherId !== null) {
          if (state.notes[teacherId] === undefined) void loadNotes(teacherId)
          if (state.library[teacherId] === undefined) void loadLibrary(teacherId)
          void loadUpdates(teacherId, true)
        }
      }

      function createTeacher(values) {
        const teacher = makeTeacher(values, state.roster.teachers.length)
        const roster = {
          version: state.roster.version,
          teachers: [teacher].concat(state.roster.teachers),
          selectedTeacherId: teacher.id,
        }
        patch({ roster })
        void persistRoster(roster)
        void loadArchive(teacher.id)
        void loadExtras(teacher.id, true)
      }

      function updateTeacher(teacherId, values) {
        const previous = teacherOf(teacherId)
        if (previous === null) return
        const teacher = makeTeacher(Object.assign({}, previous, values, { id: teacherId }), previous.accent)
        const teachers = state.roster.teachers.map((row) => (row.id === teacherId ? teacher : row))
        const roster = Object.assign({}, state.roster, { teachers })
        patch({ roster })
        void persistRoster(roster)
        if (previous.workspace !== teacher.workspace) void loadArchive(teacherId)
        void loadExtras(teacherId, false)
      }

      function deleteTeacher(teacherId) {
        const teachers = state.roster.teachers.filter((teacher) => teacher.id !== teacherId)
        const selected = state.roster.selectedTeacherId === teacherId
          ? (teachers[0] ? teachers[0].id : null)
          : state.roster.selectedTeacherId
        const roster = Object.assign({}, state.roster, { teachers, selectedTeacherId: selected })
        patch({ roster })
        void persistRoster(roster)
      }

      function addChapter(teacherId, values) {
        const fromObject = values !== null && typeof values === 'object'
        const title = fromObject ? asText(values.title).trim() : asText(values).trim()
        const range = fromObject ? asText(values.range).trim().slice(0, CHAPTER_RANGE_MAX) : ''
        if (title === '') return Promise.resolve()
        return updateArchive(teacherId, (archive) => {
          archive.chapters = asArray(archive.chapters).concat([{
            id: uid('chapter'),
            title,
            range,
            units: [hiddenChapterUnit()],
          }])
        })
      }

      function updateChapter(teacherId, chapterId, values) {
        return updateArchive(teacherId, (archive) => {
          const chapter = findChapterIn(archive, chapterId)
          if (chapter === null) return
          chapter.title = asText(values.title).trim()
          chapter.range = asText(values.range).trim().slice(0, CHAPTER_RANGE_MAX)
        })
      }

      function deleteChapter(teacherId, chapterId) {
        return updateArchive(teacherId, (archive) => {
          archive.chapters = asArray(archive.chapters).filter((chapter) => chapter.id !== chapterId)
          archive.points = asArray(archive.points).filter((point) => point.chapterId !== chapterId)
          archive.weak = asArray(archive.weak).map((item) => (item.chapterId === chapterId ? Object.assign({}, item, { chapterId: null }) : item))
        })
      }

      function addUnit(teacherId, chapterId, values) {
        return updateArchive(teacherId, (archive) => {
          const chapter = findChapterIn(archive, chapterId)
          if (chapter === null) return
          chapter.units = asArray(chapter.units).concat([{
            id: uid('unit'),
            title: values.title,
            mode: values.mode === 'review' ? 'review' : 'main',
            status: statusOf(values.status),
            sessionId: null,
            breakpoint: values.breakpoint,
            updatedAt: nowIso(),
          }])
        })
      }

      function updateUnit(teacherId, unitId, values) {
        return updateArchive(teacherId, (archive) => {
          const row = findUnitIn(archive, unitId)
          if (row === null) return
          row.unit.title = values.title
          row.unit.mode = values.mode === 'review' ? 'review' : 'main'
          row.unit.status = statusOf(values.status)
          row.unit.breakpoint = values.breakpoint
          row.unit.updatedAt = nowIso()
        })
      }

      function deleteUnit(teacherId, unitId) {
        return updateArchive(teacherId, (archive) => {
          archive.chapters = asArray(archive.chapters).map((chapter) => Object.assign({}, chapter, {
            units: asArray(chapter.units).filter((unit) => unit.id !== unitId),
          }))
          archive.points = asArray(archive.points).filter((point) => point.unitId !== unitId)
          archive.weak = asArray(archive.weak).map((item) => (item.unitId === unitId ? Object.assign({}, item, { unitId: null }) : item))
        })
      }

      function addPoint(teacherId, chapterId, unitId, title) {
        return updateArchive(teacherId, (archive) => {
          const points = asArray(archive.points)
          if (points.some((point) => point.unitId === unitId && point.title === title)) return
          archive.points = points.concat([{
            id: uid('point'),
            chapterId,
            unitId,
            title,
            level: 'not-understood',
            updatedAt: nowIso(),
          }])
        })
      }

      function setPointLevel(teacherId, pointId, level) {
        return updateArchive(teacherId, (archive) => {
          const point = asArray(archive.points).find((row) => row.id === pointId)
          if (point === undefined) return
          point.level = levelOf(level)
          point.updatedAt = nowIso()
        })
      }

      function deletePoint(teacherId, pointId) {
        return updateArchive(teacherId, (archive) => {
          archive.points = asArray(archive.points).filter((point) => point.id !== pointId)
        })
      }

      function contextOfUnit(archive, unitId) {
        if (!unitId) return { chapterId: null, unitId: null }
        const row = findUnitIn(archive, unitId)
        return row === null ? { chapterId: null, unitId: null } : { chapterId: row.chapter.id, unitId: row.unit.id }
      }

      function addWeak(teacherId, values) {
        return updateArchive(teacherId, (archive) => {
          const context = contextOfUnit(archive, values.unitId)
          archive.weak = asArray(archive.weak).concat([{
            id: uid('weak'),
            chapterId: context.chapterId,
            unitId: context.unitId,
            title: values.title,
            type: typeOf(values.type),
            note: values.note,
            createdAt: nowIso(),
            updatedAt: nowIso(),
          }])
        })
      }

      function updateWeak(teacherId, weakId, values) {
        return updateArchive(teacherId, (archive) => {
          const item = asArray(archive.weak).find((row) => row.id === weakId)
          if (item === undefined) return
          const context = contextOfUnit(archive, values.unitId)
          item.chapterId = context.chapterId
          item.unitId = context.unitId
          item.title = values.title
          item.type = typeOf(values.type)
          item.note = values.note
          item.updatedAt = nowIso()
        })
      }

      function deleteWeak(teacherId, weakId) {
        return updateArchive(teacherId, (archive) => {
          archive.weak = asArray(archive.weak).filter((item) => item.id !== weakId)
        })
      }

      async function saveNote(teacherId, values) {
        const teacher = teacherOf(teacherId)
        if (teacher === null) return
        try {
          const payload = await apiSend('POST', '/notes', {
            workspace: teacher.workspace,
            action: 'save',
            file: values.file === undefined || values.file === null ? '' : values.file,
            title: values.title,
            body: values.body,
            unitId: values.unitId === undefined ? null : values.unitId,
          })
          const notes = Object.assign({}, state.notes)
          notes[teacherId] = { status: 'ready', files: asArray(payload.files) }
          const archives = Object.assign({}, state.archives)
          if (payload.archive !== undefined && payload.archive !== null) archives[teacherId] = payload.archive
          patch({ notes, archives })
        } catch (error) {
          report('noticeNoteFailed', { message: messageOf(error) })
        }
      }

      async function deleteNote(teacherId, file) {
        const teacher = teacherOf(teacherId)
        if (teacher === null) return
        try {
          const payload = await apiSend('POST', '/notes', {
            workspace: teacher.workspace,
            action: 'delete',
            file,
          })
          const notes = Object.assign({}, state.notes)
          notes[teacherId] = { status: 'ready', files: asArray(payload.files) }
          patch({ notes })
          void loadArchive(teacherId)
        } catch (error) {
          report('noticeNoteFailed', { message: messageOf(error) })
        }
      }

      async function readNote(teacherId, file) {
        const teacher = teacherOf(teacherId)
        if (teacher === null) throw new Error('teacher missing')
        const payload = await apiGet('/notes', { workspace: teacher.workspace, file })
        return asText(payload.content)
      }

      async function exportCard(teacherId) {
        const teacher = teacherOf(teacherId)
        if (teacher === null) return
        const archive = state.archives[teacherId] === undefined ? emptyArchive(teacher) : state.archives[teacherId]
        try {
          const payload = await apiSend('POST', '/card', {
            workspace: teacher.workspace,
            content: buildCard(teacher, archive),
          })
          report('noticeCardWritten', { path: payload.absolutePath })
          void loadNotes(teacherId)
        } catch (error) {
          report('noticeCardFailed', { message: messageOf(error) })
        }
      }

      async function openWorkspace(teacherId) {
        const teacher = teacherOf(teacherId)
        if (teacher === null) return
        if (!isPathLike(teacher.workspace)) {
          report('noticeWorkspaceUnset')
          return
        }
        try {
          const view = await ctx.workspaces.create({ path: teacher.workspace })
          if (!view || !view.workspaceId) throw new Error('workspace unavailable')
          await ctx.uiWorkspace.openWorkspace(view.workspaceId)
        } catch (error) {
          report('noticeWorkspaceFailed', { message: messageOf(error) })
        }
      }

      // ------------------------------------------------------------------
      // Classroom: an in-page conversation view over the unit's own Session
      // ------------------------------------------------------------------

      /** Retain-source label used for the classroom's Session reference. */
      const CLASSROOM_SOURCE = 'learningClassroom'

      function classroomPatch(next) {
        patch({ classroom: Object.assign({}, state.classroom, next) })
      }

      /** Release the classroom's retained Session and leave its view. */
      function closeClassroom(refresh) {
        const previous = state.classroom
        const runtime = classroomRuntime
        classroomRuntime = null
        if (runtime !== null) {
          for (const stop of runtime.stops) {
            try {
              stop()
            } catch (error) {
              console.error('learning: classroom subscription cleanup failed', error)
            }
          }
          try {
            runtime.reference.release()
          } catch (error) {
            console.error('learning: classroom session release failed', error)
          }
        }
        if (state.classroom !== null) patch({ classroom: null })
        if (refresh !== false && previous !== null) {
          const teacherId = previous.teacherId
          void refreshNotes(teacherId)
          void loadUpdates(teacherId, true)
        }
      }

      function dispose() {
        closeClassroom(false)
      }

      /** Join the text blocks of one model-visible message; tools, reasoning and accounting are dropped. */
      function textOfBlocks(blocks) {
        let text = ''
        for (const block of asArray(blocks)) {
          if (block === null || block === undefined || block.type !== 'text') continue
          const value = asText(block.text)
          if (value === '') continue
          text += (text === '' ? '' : '\n\n') + value
        }
        return text.trim()
      }

      /**
       * Derive the reading transcript from the contiguous event window: direct
       * user prompts and assistant text (plus the in-flight text deltas), and
       * nothing else — tool calls, reasoning, attempts and usage are skipped.
       */
      function deriveMessages(window, running) {
        const messages = []
        let liveAttempt = null
        let liveText = ''
        let liveSeq = -1
        const entries = window === null || window === undefined ? [] : asArray(window.entries)
        for (const entry of entries) {
          if (entry === null || entry === undefined) continue
          if (entry.type === 'event') {
            const event = entry.event
            if (!event || !event.data) continue
            if (event.type === 'user/message') {
              const source = event.data.source && typeof event.data.source === 'object' ? event.data.source.kind : undefined
              if (source !== 'user') continue
              const text = textOfBlocks(event.data.content)
              if (text === '') continue
              messages.push({ id: 'u' + event.seq, role: 'user', text })
              continue
            }
            if (event.type === 'assistant/message') {
              const message = event.data.message && typeof event.data.message === 'object' ? event.data.message : null
              const text = message === null ? '' : textOfBlocks(message.content)
              liveAttempt = null
              liveText = ''
              if (text === '') continue
              messages.push({ id: 'a' + event.seq, role: 'assistant', text })
            }
            continue
          }
          if (entry.type !== 'transient') continue
          const data = entry.event && entry.event.data ? entry.event.data : null
          if (data === null || data.chunk === null || data.chunk === undefined) continue
          const chunk = data.chunk
          if (chunk.type !== 'text-delta') continue
          if (liveAttempt !== data.attemptId) {
            liveAttempt = data.attemptId
            liveText = ''
          }
          liveText += asText(chunk.text)
          liveSeq = entry.event.seq
        }
        if (liveText !== '' && running === true) {
          messages.push({ id: 'live' + liveSeq, role: 'assistant', text: liveText, streaming: true })
        }
        return messages
      }

      /** Send one composer message into the classroom's Session; resolves to whether it was accepted. */
      async function promptClassroom(text) {
        const runtime = classroomRuntime
        if (runtime === null) return false
        const session = runtime.reference.binding.session
        classroomPatch({ busy: true })
        try {
          const result = await session.prompt([{ type: 'text', text }], 'queue')
          if (result !== undefined && result !== null && result.ok === false) {
            const failure = result.error
            report('noticeSendFailed', { message: failure && failure.message ? failure.message : '' })
            return false
          }
          return true
        } catch (error) {
          report('noticeSendFailed', { message: messageOf(error) })
          return false
        } finally {
          if (classroomRuntime === runtime) classroomPatch({ busy: false })
        }
      }

      async function sendClassroom(text) {
        const value = asText(text).trim()
        if (value === '') return false
        return await promptClassroom(value)
      }

      async function stopClassroom() {
        const runtime = classroomRuntime
        if (runtime === null) return
        try {
          await runtime.reference.binding.session.cancel()
        } catch (error) {
          report('noticeStopFailed', { message: messageOf(error) })
        }
      }

      /** Start the lesson from the classroom's empty state: send the unit's opening instruction. */
      async function startClassroomLesson() {
        const runtime = classroomRuntime
        if (runtime === null) return
        const teacher = teacherOf(runtime.teacherId)
        const archive = state.archives[runtime.teacherId]
        const found = findUnitIn(archive, runtime.unitId)
        if (teacher === null || found === null) return
        await promptClassroom(buildPrompt(teacher, archive, found.chapter, found.unit, runtime.mode))
        await updateArchive(runtime.teacherId, (draft) => {
          const row = findUnitIn(draft, runtime.unitId)
          if (row !== null) {
            row.unit.status = runtime.mode === 'review' ? 'review' : 'learning'
            row.unit.updatedAt = nowIso()
          }
          draft.lastStudiedAt = Date.now()
        })
      }

      /**
       * Open the classroom for one unit. The unit's recorded Session is reused
       * through `sessions.retain`; without one, a Session is created in the
       * teacher's workspace, recorded on the unit, and opened by sending the
       * unit's opening instruction as its first user message.
       */
      async function enterClassroom(teacherId, unitId, mode, options) {
        const teacher = teacherOf(teacherId)
        if (teacher === null) return
        const preCreatedSessionId = options !== null && options !== undefined && typeof options.sessionId === 'string' && options.sessionId !== ''
          ? options.sessionId
          : null
        const preCreated = preCreatedSessionId !== null
        const archive = state.archives[teacherId]
        const found = findUnitIn(archive, unitId)
        if (found === null) return
        if (!isPathLike(teacher.workspace)) {
          report('noticeWorkspaceUnset')
          return
        }
        closeClassroom(false)
        const classroomMode = mode === 'review' ? 'review' : 'main'
        const openingPrompt = buildPrompt(teacher, archive, found.chapter, found.unit, classroomMode)
        patch({
          classroom: {
            status: 'opening',
            teacherId,
            unitId,
            chapterTitle: found.chapter.title,
            unitTitle: found.unit.title,
            mode: classroomMode,
            sessionId: found.unit.sessionId === undefined ? null : found.unit.sessionId,
            messages: [],
            running: false,
            busy: false,
            error: null,
          },
        })
        let workspaceId
        try {
          const view = await ctx.workspaces.create({ path: teacher.workspace })
          workspaceId = view && view.workspaceId ? view.workspaceId : null
          if (!workspaceId) throw new Error('workspace unavailable')
        } catch (error) {
          classroomPatch({ status: 'error', error: messageOf(error) })
          report('noticeWorkspaceFailed', { message: messageOf(error) })
          return
        }
        let reference = null
        let created = false
        let retainError = null
        const wanted = preCreated ? preCreatedSessionId : found.unit.sessionId
        if (typeof wanted === 'string' && wanted !== '') {
          try {
            reference = ctx.sessions.retain(wanted, { source: CLASSROOM_SOURCE, connection: true })
            await reference.ready
          } catch (error) {
            retainError = error
            console.error('learning: classroom session unavailable', error)
            try {
              if (reference !== null) reference.release()
            } catch (releaseError) {
              console.error('learning: classroom session release failed', releaseError)
            }
            reference = null
          }
        }
        if (reference === null) {
          if (preCreated) {
            const failure = messageOf(retainError === null ? new Error('session unavailable') : retainError)
            classroomPatch({ status: 'error', error: failure })
            report('noticeSessionFailed', { message: failure })
            return
          }
          try {
            const sessionId = await ctx.sessions.create({ workspaceId, agentPreset: 'learning' })
            reference = ctx.sessions.retain(sessionId, { source: CLASSROOM_SOURCE, connection: true })
            await reference.ready
            created = true
          } catch (error) {
            try {
              if (reference !== null) reference.release()
            } catch (releaseError) {
              console.error('learning: classroom session release failed', releaseError)
            }
            classroomPatch({ status: 'error', error: messageOf(error) })
            report('noticeSessionFailed', { message: messageOf(error) })
            return
          }
        }
        if (reference === null) {
          classroomPatch({ status: 'error', error: 'session unavailable' })
          return
        }
        const runtime = { teacherId, unitId, mode: classroomMode, reference, stops: [] }
        classroomRuntime = runtime
        if (created || preCreated) classroomPatch({ busy: true })
        const binding = reference.binding
        const session = binding.session
        const derive = () => {
          if (classroomRuntime !== runtime) return
          const current = session.getSnapshot()
          classroomPatch({
            status: 'ready',
            sessionId: session.sessionId,
            messages: deriveMessages(binding.eventSource.getSnapshot(), current.running === true),
            running: current.running === true,
          })
        }
        try {
          let guard = 0
          while (binding.eventSource.getSnapshot().hasMore === true && guard < 40) {
            await session.loadOlder()
            guard += 1
          }
        } catch (error) {
          console.error('learning: classroom history load failed', error)
        }
        runtime.stops.push(binding.eventSource.subscribe(derive))
        runtime.stops.push(session.subscribe(derive))
        derive()
        if (created) {
          await updateArchive(teacherId, (draft) => {
            const row = findUnitIn(draft, unitId)
            if (row !== null) {
              row.unit.sessionId = session.sessionId
              row.unit.mode = classroomMode
              row.unit.status = classroomMode === 'review' ? 'review' : 'learning'
              row.unit.updatedAt = nowIso()
            }
            draft.lastStudiedAt = Date.now()
          })
          await promptClassroom(openingPrompt)
        } else if (preCreated) {
          await promptClassroom(openingPrompt)
        } else {
          await updateArchive(teacherId, (draft) => {
            const row = findUnitIn(draft, unitId)
            if (row !== null) row.unit.updatedAt = nowIso()
            draft.lastStudiedAt = Date.now()
          })
        }
      }

      async function startUnit(teacherId, unitId, mode) {
        await enterClassroom(teacherId, unitId, mode)
      }

      async function ensureChapterUnit(teacherId, chapterId) {
        const archive = state.archives[teacherId]
        const chapter = findChapterIn(archive, chapterId)
        if (chapter === null) return null
        const existing = primaryUnitOf(chapter)
        if (existing !== null) return existing
        const hidden = hiddenChapterUnit()
        await updateArchive(teacherId, (next) => {
          const target = findChapterIn(next, chapterId)
          if (target === null || asArray(target.units).length > 0) return
          target.units = [hidden]
        })
        return hidden
      }

      async function startChapter(teacherId, chapterId, mode) {
        const unit = await ensureChapterUnit(teacherId, chapterId)
        if (unit === null) return
        await enterClassroom(teacherId, unit.id, mode === 'review' ? 'review' : 'main')
      }

      async function continueChapter(teacherId, chapterId) {
        const unit = await ensureChapterUnit(teacherId, chapterId)
        if (unit === null) return
        await enterClassroom(teacherId, unit.id, unit.mode === 'review' ? 'review' : 'main')
      }

      async function continueUnit(teacherId, unitId) {
        const archive = state.archives[teacherId]
        const row = findUnitIn(archive, unitId)
        if (row === null) return
        await enterClassroom(teacherId, unitId, row.unit.mode === 'review' ? 'review' : 'main')
      }

      /**
       * Open a fresh Session on the chapter's primary unit. The new Session is
       * created first; only after that succeeds do we write its id back (strict
       * archive PUT). On a write-back failure the optimistic local copy is
       * restored, so the old sessionId survives on both sides.
       */
      async function newSessionForChapter(teacherId, chapterId) {
        const teacher = teacherOf(teacherId)
        if (teacher === null) return
        if (!isPathLike(teacher.workspace)) {
          report('noticeWorkspaceUnset')
          return
        }
        const unit = await ensureChapterUnit(teacherId, chapterId)
        if (unit === null) return
        const archive = state.archives[teacherId]
        const found = findUnitIn(archive, unit.id)
        if (found === null) return
        const previous = {
          sessionId: found.unit.sessionId === undefined ? null : found.unit.sessionId,
          mode: found.unit.mode,
          status: found.unit.status,
          updatedAt: found.unit.updatedAt,
        }
        const previousLastStudied = archive.lastStudiedAt
        let sessionId
        try {
          const view = await ctx.workspaces.create({ path: teacher.workspace })
          const workspaceId = view && view.workspaceId ? view.workspaceId : null
          if (!workspaceId) throw new Error('workspace unavailable')
          sessionId = await ctx.sessions.create({ workspaceId, agentPreset: 'learning' })
          if (typeof sessionId !== 'string' || sessionId === '') throw new Error('session unavailable')
        } catch (error) {
          console.error('learning: new chapter session creation failed', error)
          report('noticeNewSessionFailed', { message: messageOf(error) })
          return
        }
        try {
          await updateArchive(teacherId, (draft) => {
            const row = findUnitIn(draft, unit.id)
            if (row === null) return
            row.unit.sessionId = sessionId
            row.unit.mode = 'main'
            row.unit.status = 'learning'
            row.unit.updatedAt = nowIso()
            draft.lastStudiedAt = Date.now()
          }, { strict: true })
        } catch (error) {
          const current = state.archives[teacherId]
          if (current !== undefined) {
            const draft = clone(current)
            const row = findUnitIn(draft, unit.id)
            if (row !== null && row.unit.sessionId === sessionId) {
              row.unit.sessionId = previous.sessionId
              row.unit.mode = previous.mode
              row.unit.status = previous.status
              row.unit.updatedAt = previous.updatedAt
              draft.lastStudiedAt = previousLastStudied
              setArchive(teacherId, draft)
            }
          }
          console.error('learning: new chapter session write-back failed', error)
          report('noticeNewSessionFailed', { message: messageOf(error) })
          return
        }
        try {
          await enterClassroom(teacherId, unit.id, 'main', { sessionId })
        } catch (error) {
          console.error('learning: new chapter session open failed', error)
          report('noticeNewSessionFailed', { message: messageOf(error) })
        }
      }

      async function pickDirectory() {
        try {
          const path = await ctx.uiWorkspace.pickDirectory()
          return typeof path === 'string' ? path : null
        } catch (error) {
          console.error('learning: directory picker failed', error)
          return null
        }
      }

      async function readPersona() {
        const payload = await apiGet('/persona')
        return asText(payload.text)
      }

      async function writePersona(text) {
        return apiSend('PUT', '/persona', { text: asText(text) })
      }

      return {
        getSnapshot: () => state,
        subscribe(listener) {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        },
        init,
        dispose,
        actions: {
          selectTeacher,
          createTeacher,
          updateTeacher,
          deleteTeacher,
          addChapter,
          updateChapter,
          deleteChapter,
          addUnit,
          updateUnit,
          deleteUnit,
          addPoint,
          setPointLevel,
          deletePoint,
          addWeak,
          updateWeak,
          deleteWeak,
          syncUpdates,
          saveNote,
          deleteNote,
          refreshNotes,
          readNote,
          readPersona,
          writePersona,
          exportCard,
          openWorkspace,
          startUnit,
          continueUnit,
          startChapter,
          continueChapter,
          newSessionForChapter,
          enterClassroom,
          closeClassroom,
          sendClassroom,
          stopClassroom,
          startClassroomLesson,
          pickDirectory,
          refreshLibrary: (teacherId, rootId) => loadLibrary(teacherId, rootId),
          dismissNotice: () => patch({ notice: null }),
        },
      }
    }

    // ------------------------------------------------------------------
    // Presentational pieces
    // ------------------------------------------------------------------

    const GLYPHS = {
      close: ['M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6'],
      plus: ['M8 3v10M3 8h10'],
      folder: ['M2.2 5.3c0-.6.5-1.1 1.1-1.1h2.6l1.2 1.5h5.6c.6 0 1.1.5 1.1 1.1v4.9c0 .6-.5 1.1-1.1 1.1H3.3c-.6 0-1.1-.5-1.1-1.1V5.3Z'],
      file: ['M4.4 2.6h4l3 3v7.8h-7z', 'M8.4 2.6v3h3'],
      edit: ['M11.1 2.7l2.2 2.2-7.1 7.1-2.8.6.6-2.8 7.1-7.1Z'],
      trash: ['M3.4 5h9.2M6.2 5V3.4h3.6V5M4.9 5l.6 8.2h5L11.1 5'],
      refresh: ['M13 8a5 5 0 1 1-1.5-3.5', 'M13.2 2.4v2.8h-2.8'],
      play: ['M6 4.1l5.2 3.9L6 11.9z'],
      chevron: ['M6 4.2l4 3.8-4 3.8'],
    }

    function Glyph(props) {
      const paths = GLYPHS[props.name] || []
      return h('svg', {
        width: props.size || 14,
        height: props.size || 14,
        viewBox: '0 0 16 16',
        fill: 'none',
        'aria-hidden': 'true',
        className: props.className,
        style: { display: 'block' },
      }, paths.map((path, index) => h('path', {
        key: index,
        d: path,
        stroke: 'currentColor',
        strokeWidth: 1.4,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      })))
    }

    function IconButton(props) {
      return h('button', {
        type: 'button',
        className: 'dsh-lb-iconbtn',
        title: props.title,
        'aria-label': props.title,
        disabled: props.disabled === true,
        onClick: props.onClick,
      }, h(Glyph, { name: props.glyph }))
    }

    function Button(props) {
      const classes = ['dsh-lb-btn']
      if (props.variant === 'primary') classes.push('dsh-lb-btn--primary')
      else if (props.variant === 'ghost') classes.push('dsh-lb-btn--ghost')
      else if (props.variant === 'danger') classes.push('dsh-lb-btn--danger')
      if (props.size === 'sm') classes.push('dsh-lb-btn--sm')
      return h('button', {
        type: 'button',
        className: classes.join(' '),
        title: props.title,
        disabled: props.disabled === true,
        onClick: props.onClick,
      }, props.glyph ? h(Glyph, { name: props.glyph, size: 12 }) : null, props.children)
    }

    function Segments(props) {
      const counts = props.counts || {}
      const total = props.total || 0
      const accent = props.accent || ACCENTS[0]
      const segments = []
      if (total === 0) {
        segments.push(h('span', {
          key: 'empty',
          className: 'dsh-lb-segment',
          style: { flex: '1 1 auto', background: accent, opacity: 0.16 },
        }))
      } else {
        LEVELS.forEach((level, index) => {
          const count = counts[level] || 0
          if (count === 0) return
          segments.push(h('span', {
            key: level,
            className: 'dsh-lb-segment',
            style: { flex: count + ' 0 0px', background: accent, opacity: SEGMENT_OPACITY[index] },
          }))
        })
      }
      return h('div', {
        className: props.mini ? 'dsh-lb-bar dsh-lb-bar--mini' : 'dsh-lb-bar',
        role: 'img',
        'aria-label': props.label,
        title: props.label,
      }, segments)
    }

    function StatusChip(props) {
      return h('span', { className: 'dsh-lb-status dsh-lb-status--' + STATUS_TONE[statusOf(props.status)] },
        h('span', { className: 'dsh-lb-dot' }),
        props.t(STATUS_KEY[statusOf(props.status)]))
    }

    function ModeTag(props) {
      return h('span', { className: 'dsh-lb-tag' }, props.t(props.mode === 'review' ? 'modeReview' : 'modeMain'))
    }

    function Card(props) {
      return h('section', { className: 'dsh-lb-card ' + (props.className === undefined ? '' : props.className) },
        h('div', { className: 'dsh-lb-card-head' },
          h('h3', null, props.title),
          props.extra === undefined ? null : props.extra),
        props.children)
    }

    function Empty(props) {
      return h('div', { className: 'dsh-lb-empty' },
        h('p', { className: 'dsh-lb-empty-title' }, props.title),
        props.hint === undefined ? null : h('p', { className: 'dsh-lb-empty-hint' }, props.hint),
        props.action === undefined ? null : props.action)
    }

    function masterySummary(archive, t) {
      const stats = masteryStats(archive)
      return LEVELS.map((level) => t(LEVEL_KEY[level]) + ' ' + stats.counts[level]).join('、')
    }

    function TeacherRow(props) {
      const { teacher, archive, selected, t, onSelect } = props
      const stats = masteryStats(archive)
      const last = lastActivityOf(archive)
      const when = last === null ? t('neverStudied') : formatRelative(last, t)
      return h('li', null, h('button', {
        type: 'button',
        className: 'dsh-lb-row',
        'aria-current': selected ? 'true' : undefined,
        onClick: () => onSelect(teacher.id),
      },
      h(TeacherAvatar, { teacher }),
      h('span', { className: 'dsh-lb-row-main' },
        h('span', { className: 'dsh-lb-row-course' }, teacher.course.trim() === '' ? TEACHER_NAME : teacher.course)),
      h('span', { className: 'dsh-lb-row-time' }, when),
      h('span', { className: 'dsh-lb-row-bar' },
        h(Segments, {
          counts: stats.counts,
          total: stats.total,
          accent: accentOf(teacher),
          mini: true,
          label: t('rowMasteryAria', { summary: masterySummary(archive, t) }),
        }))))
    }

    // ------------------------------------------------------------------
    // Dialogs
    // ------------------------------------------------------------------

    function Dialog(props) {
      const boxRef = React.useRef(null)
      const onClose = props.onClose
      useEffect(() => {
        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            onClose()
          }
        }
        document.addEventListener('keydown', onKeyDown, true)
        const box = boxRef.current
        if (box !== null) {
          const field = box.querySelector('input, textarea, select')
          const first = field !== null ? field : box.querySelector('button')
          if (first !== null && typeof first.focus === 'function') first.focus()
        }
        return () => document.removeEventListener('keydown', onKeyDown, true)
      }, [onClose])
      return h('div', {
        className: 'dsh-lb-overlay',
        onMouseDown: (event) => {
          if (event.target === event.currentTarget) onClose()
        },
      }, h('div', {
        className: 'dsh-lb-dialog' + (props.className === undefined ? '' : ' ' + props.className),
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': props.title,
        ref: boxRef,
      },
      h('div', { className: 'dsh-lb-dialog-head' },
        h('h2', null, props.title),
        h(IconButton, { glyph: 'close', title: props.t('formClose'), onClick: onClose })),
      h('div', { className: 'dsh-lb-dialog-body' }, props.children),
      h('div', { className: 'dsh-lb-dialog-foot' },
        h('div', { className: 'dsh-lb-dialog-foot-start' }, props.danger === undefined ? null : props.danger),
        h('div', { className: 'dsh-lb-dialog-foot-end' },
          h(Button, { onClick: onClose }, props.t('formCancel')),
          h(Button, {
            variant: 'primary',
            disabled: props.saveDisabled === true,
            onClick: props.onSave,
          }, props.saveLabel === undefined ? props.t('formSave') : props.saveLabel)))))
    }

    function Field(props) {
      return h('label', { className: 'dsh-lb-field' },
        h('span', { className: 'dsh-lb-field-label' }, props.label),
        props.children,
        props.hint === undefined ? null : h('span', { className: 'dsh-lb-field-hint' }, props.hint))
    }

    function AvatarCropDialog(props) {
      const { t, src, imageWidth, imageHeight, onCancel, onConfirm } = props
      const coverScale = Math.max(CROP_STAGE / imageWidth, CROP_STAGE / imageHeight)
      const initialX = (CROP_STAGE - imageWidth * coverScale) / 2
      const initialY = (CROP_STAGE - imageHeight * coverScale) / 2
      const [zoom, setZoom] = useState(1)
      const [pos, setPos] = useState({ x: initialX, y: initialY })
      const [error, setError] = useState('')
      const [dragging, setDragging] = useState(false)
      const dragRef = useRef(null)
      const imageRef = useRef(null)
      const factor = coverScale * zoom
      const dispW = imageWidth * factor
      const dispH = imageHeight * factor

      const clampCoord = (value, display) => Math.min(0, Math.max(CROP_STAGE - display, value))
      const centerFor = (zoomValue) => ({
        x: (CROP_STAGE - imageWidth * coverScale * zoomValue) / 2,
        y: (CROP_STAGE - imageHeight * coverScale * zoomValue) / 2,
      })
      const reset = () => {
        setZoom(1)
        setPos(centerFor(1))
        setError('')
      }
      const handleZoom = (event) => {
        const next = Number(event.target.value)
        if (!Number.isFinite(next)) return
        const bounded = Math.min(AVATAR_MAX_ZOOM, Math.max(1, next))
        const centerX = dispW === 0 ? 0.5 : (CROP_STAGE / 2 - pos.x) / dispW
        const centerY = dispH === 0 ? 0.5 : (CROP_STAGE / 2 - pos.y) / dispH
        const nextW = imageWidth * coverScale * bounded
        const nextH = imageHeight * coverScale * bounded
        setZoom(bounded)
        setPos({
          x: clampCoord(CROP_STAGE / 2 - centerX * nextW, nextW),
          y: clampCoord(CROP_STAGE / 2 - centerY * nextH, nextH),
        })
        setError('')
      }
      const endDrag = (event) => {
        const drag = dragRef.current
        if (drag === null) return
        if (event !== undefined && event !== null && event.pointerId !== undefined && event.pointerId !== drag.pointerId) return
        const stage = event === undefined || event === null ? null : event.currentTarget
        if (stage !== null && typeof stage.releasePointerCapture === 'function') {
          try {
            stage.releasePointerCapture(drag.pointerId)
          } catch (error) {
            void error
          }
        }
        dragRef.current = null
        setDragging(false)
      }
      const onPointerDown = (event) => {
        if (event.button !== undefined && event.button !== 0) return
        const stage = event.currentTarget
        if (stage !== null && typeof stage.setPointerCapture === 'function') {
          try {
            stage.setPointerCapture(event.pointerId)
          } catch (error) {
            void error
          }
        }
        dragRef.current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          originX: pos.x,
          originY: pos.y,
        }
        setDragging(true)
        if (typeof event.preventDefault === 'function') event.preventDefault()
      }
      const onPointerMove = (event) => {
        const drag = dragRef.current
        if (drag === null || event.pointerId !== drag.pointerId) return
        setPos({
          x: clampCoord(drag.originX + event.clientX - drag.startX, dispW),
          y: clampCoord(drag.originY + event.clientY - drag.startY, dispH),
        })
        if (typeof event.preventDefault === 'function') event.preventDefault()
      }
      const handleUse = () => {
        const image = imageRef.current
        if (image === null || image === undefined) {
          setError(t('avatarReadFailed'))
          return
        }
        try {
          const canvas = document.createElement('canvas')
          canvas.width = AVATAR_SIZE
          canvas.height = AVATAR_SIZE
          const context = canvas.getContext('2d')
          if (context === null || context === undefined) {
            setError(t('avatarReadFailed'))
            return
          }
          const sourceSize = CROP_STAGE / factor
          if (!Number.isFinite(sourceSize) || sourceSize <= 0) {
            setError(t('avatarReadFailed'))
            return
          }
          const sx = Math.max(0, Math.min(imageWidth - sourceSize, -pos.x / factor))
          const sy = Math.max(0, Math.min(imageHeight - sourceSize, -pos.y / factor))
          context.drawImage(image, sx, sy, sourceSize, sourceSize, 0, 0, AVATAR_SIZE, AVATAR_SIZE)
          let dataUrl = canvas.toDataURL('image/jpeg', 0.85)
          if (dataUrl.length > AVATAR_MAX_LENGTH) dataUrl = canvas.toDataURL('image/jpeg', 0.6)
          if (dataUrl.length > AVATAR_MAX_LENGTH) {
            setError(t('avatarTooHeavy'))
            return
          }
          setError('')
          onConfirm(dataUrl)
        } catch (error) {
          console.error('learning: avatar crop failed', error)
          setError(t('avatarReadFailed'))
        }
      }

      return h('div', { className: 'dsh-lb-overlay dsh-lb-crop-overlay' },
        h('div', { className: 'dsh-lb-dialog dsh-lb-crop-dialog', role: 'dialog', 'aria-label': t('avatarCropTitle') },
          h('div', { className: 'dsh-lb-dialog-head' },
            h('h2', null, t('avatarCropTitle')),
            h(IconButton, { glyph: 'close', title: t('formClose'), onClick: onCancel })),
          h('div', { className: 'dsh-lb-crop-body' },
            h('div', {
              className: 'dsh-lb-crop-stage' + (dragging ? ' is-dragging' : ''),
              style: { width: CROP_STAGE + 'px', height: CROP_STAGE + 'px' },
              onPointerDown,
              onPointerMove,
              onPointerUp: endDrag,
              onPointerCancel: endDrag,
              onLostPointerCapture: endDrag,
            },
            h('img', {
              ref: imageRef,
              className: 'dsh-lb-crop-img',
              src,
              alt: '',
              draggable: false,
              style: {
                width: dispW + 'px',
                height: dispH + 'px',
                transform: 'translate3d(' + pos.x + 'px,' + pos.y + 'px,0)',
              },
            }),
            h('div', { className: 'dsh-lb-crop-mask', 'aria-hidden': 'true' })),
            h('div', { className: 'dsh-lb-crop-controls' },
              h('span', { className: 'dsh-lb-crop-zoom-label' }, t('avatarZoom')),
              h('input', {
                className: 'dsh-lb-crop-range',
                type: 'range',
                min: '1',
                max: String(AVATAR_MAX_ZOOM),
                step: '0.01',
                value: String(zoom),
                'aria-label': t('avatarZoom'),
                onChange: handleZoom,
              }),
              h(Button, { size: 'sm', variant: 'ghost', onClick: reset }, t('avatarReset'))),
            h('p', { className: 'dsh-lb-crop-hint' }, t('avatarCropHint')),
            error === '' ? null : h('p', { className: 'dsh-lb-crop-error' }, error)),
          h('div', { className: 'dsh-lb-dialog-foot' },
            h('div', { className: 'dsh-lb-dialog-foot-start' }),
            h('div', { className: 'dsh-lb-dialog-foot-end' },
              h(Button, { onClick: onCancel }, t('formCancel')),
              h(Button, { variant: 'primary', onClick: handleUse }, t('avatarUse'))))))
    }

    function TeacherDialog(props) {
      const { t, initial, onSave, onDelete, onClose, onPickFolder } = props
      const [course, setCourse] = useState(initial === null ? '' : initial.course)
      const [addendum, setAddendum] = useState(initial === null ? '' : normalizeAddendum(initial.addendum))
      const [workspace, setWorkspace] = useState(initial === null ? '' : initial.workspace)
      const [roots, setRoots] = useState(initial === null ? [{ id: '', name: '', path: '' }] : asArray(initial.roots).map((root) => ({
        id: root.id,
        name: root.name,
        path: root.path,
      })))
      const [picker, setPicker] = useState(null)
      const initialAvatar = initial === null ? '' : normalizeAvatar(initial.avatar)
      const [avatar, setAvatar] = useState(initialAvatar)
      const [avatarError, setAvatarError] = useState('')
      const [crop, setCrop] = useState(null)
      const fileRef = useRef(null)
      const valid = course.trim() !== '' && isPathLike(workspace)
        && roots.length >= 1 && roots.length <= MAX_ROOTS
        && roots.every((root) => isPathLike(root.path))

      const previewTeacher = {
        name: TEACHER_NAME,
        course,
        avatar,
        accent: initial === null ? 0 : initial.accent,
      }

      const applyCroppedAvatar = (dataUrl) => {
        setAvatar(dataUrl)
        setAvatarError('')
        setCrop(null)
      }

      const handleAvatarFile = (event) => {
        const file = event.target.files && event.target.files[0] ? event.target.files[0] : null
        if (event.target && typeof event.target.value === 'string') event.target.value = ''
        if (file === null) return
        if (typeof file.size === 'number' && file.size > 5 * 1024 * 1024) {
          setAvatarError(t('avatarTooLarge'))
          return
        }
        if (!/^image\/(png|jpeg|webp)$/.test(typeof file.type === 'string' ? file.type : '')) {
          setAvatarError(t('avatarBadType'))
          return
        }
        const reader = new FileReader()
        reader.onerror = () => setAvatarError(t('avatarReadFailed'))
        reader.onload = () => {
          const result = typeof reader.result === 'string' ? reader.result : ''
          if (result === '') {
            setAvatarError(t('avatarReadFailed'))
            return
          }
          const image = new Image()
          image.onerror = () => setAvatarError(t('avatarReadFailed'))
          image.onload = () => {
            const width = image.naturalWidth || image.width
            const height = image.naturalHeight || image.height
            if (width <= 0 || height <= 0) {
              setAvatarError(t('avatarReadFailed'))
              return
            }
            setAvatarError('')
            setCrop({ src: result, width, height })
          }
          image.src = result
        }
        try {
          reader.readAsDataURL(file)
        } catch (error) {
          setAvatarError(t('avatarReadFailed'))
        }
      }

      const pick = (target) => {
        if (picker !== null) return
        setPicker(target)
        Promise.resolve(onPickFolder())
          .then((path) => {
            if (typeof path !== 'string' || path === '') return
            if (target === 'workspace') {
              setWorkspace(path)
              return
            }
            setRoots((current) => current.map((root, index) => (
              target === 'root-' + index ? Object.assign({}, root, { path }) : root
            )))
          })
          .finally(() => setPicker(null))
      }

      const dialog = h(Dialog, {
        t,
        title: initial === null ? t('newTeacher') : t('actionEdit'),
        onClose,
        saveDisabled: !valid,
        onSave: () => {
          if (!valid) return
          onSave({
            name: TEACHER_NAME,
            course: course.trim(),
            avatar,
            addendum,
            workspace: workspace.trim(),
            roots: roots.map((root) => ({
              id: root.id,
              name: root.name.trim(),
              path: root.path.trim(),
            })),
          })
        },
        danger: initial === null ? undefined : h(Button, { variant: 'danger', onClick: onDelete }, t('formDelete')),
      },
      h(Field, { label: t('formCourse') },
        h('input', {
          className: 'dsh-lb-input',
          value: course,
          placeholder: t('formCourse'),
          onChange: (event) => setCourse(event.target.value),
        })),
      h('div', { className: 'dsh-lb-field' },
        h('span', { className: 'dsh-lb-field-label' }, t('formAvatar')),
        h('div', { className: 'dsh-lb-avatar-row' },
          h(TeacherAvatar, { teacher: previewTeacher, variant: 'detail' }),
          h(Button, {
            size: 'sm',
            onClick: () => {
              if (fileRef.current !== null && fileRef.current !== undefined) fileRef.current.click()
            },
          }, t('formAvatarPick')),
          h('input', {
            ref: fileRef,
            type: 'file',
            accept: 'image/png,image/jpeg,image/webp',
            style: { display: 'none' },
            onChange: handleAvatarFile,
          }),
          h(Button, {
            size: 'sm',
            variant: 'ghost',
            onClick: () => {
              setAvatar('')
              setAvatarError('')
            },
          }, t('formAvatarClear'))),
        avatarError === '' ? null : h('span', { className: 'dsh-lb-field-error' }, avatarError)),
      h(Field, { label: t('formAddendum') },
        h('textarea', {
          className: 'dsh-lb-textarea',
          value: addendum,
          rows: 4,
          maxLength: ADDENDUM_MAX,
          onChange: (event) => setAddendum(event.target.value),
        })),
      h(Field, {
        label: t('formWorkspace'),
      },
        h('div', { className: 'dsh-lb-field-row' },
          h('input', {
            className: 'dsh-lb-input',
            value: workspace,
            placeholder: t('formWorkspace'),
            onChange: (event) => setWorkspace(event.target.value),
          }),
          h(Button, {
            onClick: () => pick('workspace'),
            disabled: picker !== null,
            glyph: 'folder',
          }, t('formPick')))),
      h('div', { className: 'dsh-lb-field' },
        h('span', { className: 'dsh-lb-field-label' }, t('formRoots')),
        h('div', { className: 'dsh-lb-roots' }, roots.map((root, index) => h('div', {
          key: root.id === '' ? 'new-' + index : root.id,
          className: 'dsh-lb-root-row',
        },
        h('input', {
          className: 'dsh-lb-input dsh-lb-root-name',
          value: root.name,
          placeholder: t('formRootName'),
          'aria-label': t('formRootName'),
          onChange: (event) => {
            const value = event.target.value
            setRoots((current) => current.map((item, itemIndex) => (itemIndex === index ? Object.assign({}, item, { name: value }) : item)))
          },
        }),
        h('input', {
          className: 'dsh-lb-input',
          value: root.path,
          placeholder: t('formRootPath'),
          'aria-label': t('formRootPath'),
          onChange: (event) => {
            const value = event.target.value
            setRoots((current) => current.map((item, itemIndex) => (itemIndex === index ? Object.assign({}, item, { path: value }) : item)))
          },
        }),
        h(Button, {
          onClick: () => pick('root-' + index),
          disabled: picker !== null,
          glyph: 'folder',
          title: t('formPick'),
        }, ''),
        h(IconButton, {
          glyph: 'trash',
          title: t('formRemoveRoot'),
          onClick: () => setRoots((current) => current.filter((item, itemIndex) => itemIndex !== index)),
        }))) ),
        h('div', null, roots.length >= MAX_ROOTS
          ? null
          : h(Button, {
            size: 'sm',
            glyph: 'plus',
            onClick: () => setRoots((current) => current.concat([{ id: '', name: '', path: '' }])),
          }, t('formAddRoot')))))

      return h('div', null, dialog, crop === null ? null : h(AvatarCropDialog, {
        t,
        src: crop.src,
        imageWidth: crop.width,
        imageHeight: crop.height,
        onCancel: () => setCrop(null),
        onConfirm: applyCroppedAvatar,
      }))
    }

    function PersonaDialog(props) {
      const { t, onLoad, onSave, onClose } = props
      const [text, setText] = useState('')
      const [loading, setLoading] = useState(true)
      const [saving, setSaving] = useState(false)
      const [saved, setSaved] = useState(false)
      const [error, setError] = useState(null)

      useEffect(() => {
        let cancelled = false
        Promise.resolve().then(() => onLoad()).then((value) => {
          if (cancelled) return
          setText(asText(value))
          setLoading(false)
        }).catch((loadError) => {
          if (cancelled) return
          setLoading(false)
          setError(t('personaLoadFailed', { message: messageOf(loadError) }))
        })
        return () => {
          cancelled = true
        }
      }, [onLoad, t])

      const save = () => {
        if (loading || saving) return
        setSaving(true)
        setError(null)
        setSaved(false)
        Promise.resolve().then(() => onSave(text)).then(() => {
          setSaved(true)
        }).catch((saveError) => {
          setError(t('personaSaveFailed', { message: messageOf(saveError) }))
        }).finally(() => {
          setSaving(false)
        })
      }

      return h(Dialog, {
        t,
        title: t('personaTitle'),
        onClose,
        saveDisabled: loading || saving,
        onSave: save,
      },
      error === null
        ? null
        : h('div', { className: 'dsh-lb-notice', role: 'status' },
          h('span', null, error),
          h(IconButton, { glyph: 'close', title: t('noticeDismiss'), onClick: () => setError(null) })),
      loading ? h('p', { className: 'dsh-lb-empty-hint' }, t('personaLoading')) : null,
      h(Field, { label: t('personaTitle') },
        h('textarea', {
          className: 'dsh-lb-textarea dsh-lb-textarea--tall',
          value: text,
          rows: 12,
          disabled: loading,
          onChange: (event) => {
            setText(event.target.value)
            setSaved(false)
          },
        })),
      h('p', { className: 'dsh-lb-persona-count' }, t('personaChars', { count: Array.from(text).length })),
      saved ? h('p', { className: 'dsh-lb-persona-saved', role: 'status' }, t('personaSaved')) : null)
    }

    function ChapterDialog(props) {
      const { t, initial, onSave, onClose } = props
      const [title, setTitle] = useState(initial === null || initial === undefined ? '' : initial.title)
      const [range, setRange] = useState(initial === null || initial === undefined ? '' : asText(initial.range))
      const valid = title.trim() !== ''
      return h(Dialog, {
        t,
        title: initial === null || initial === undefined ? t('chapterAdd') : t('chapterEdit'),
        onClose,
        saveDisabled: !valid,
        onSave: () => {
          if (!valid) return
          onSave({
            title: title.trim(),
            range: range.trim().slice(0, CHAPTER_RANGE_MAX),
          })
        },
      },
      h(Field, { label: t('formChapterTitle') },
        h('input', {
          className: 'dsh-lb-input',
          value: title,
          placeholder: t('formChapterTitle'),
          onChange: (event) => setTitle(event.target.value),
        })),
      h(Field, { label: t('formChapterRange') },
        h('textarea', {
          className: 'dsh-lb-textarea',
          value: range,
          rows: 3,
          maxLength: CHAPTER_RANGE_MAX,
          onChange: (event) => setRange(event.target.value),
        })))
    }

    function PromptDialog(props) {
      const { t, title, label, onSave, onClose } = props
      const [value, setValue] = useState('')
      const valid = value.trim() !== ''
      const submit = () => {
        if (!valid) return
        onSave(value.trim())
      }
      return h(Dialog, { t, title, onClose, saveDisabled: !valid, onSave: submit },
        h(Field, { label },
          h('input', {
            className: 'dsh-lb-input',
            value,
            onChange: (event) => setValue(event.target.value),
            onKeyDown: (event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                submit()
              }
            },
          })))
    }

    function UnitDialog(props) {
      const { t, initial, onSave, onDelete, onClose } = props
      const [title, setTitle] = useState(initial === null ? '' : initial.title)
      const [mode, setMode] = useState(initial === null ? 'main' : initial.mode)
      const [status, setStatus] = useState(initial === null ? 'not-started' : initial.status)
      const [breakpoint, setBreakpoint] = useState(initial === null ? '' : initial.breakpoint)
      const valid = title.trim() !== ''
      return h(Dialog, {
        t,
        title: initial === null ? t('unitAdd') : t('unitEdit'),
        onClose,
        saveDisabled: !valid,
        onSave: () => {
          if (!valid) return
          onSave({ title: title.trim(), mode, status, breakpoint: breakpoint.trim() })
        },
        danger: initial === null ? undefined : h(Button, { variant: 'danger', onClick: onDelete }, t('formDelete')),
      },
      h(Field, { label: t('formUnitTitle') },
        h('input', {
          className: 'dsh-lb-input',
          value: title,
          onChange: (event) => setTitle(event.target.value),
        })),
      h(Field, { label: t('formUnitMode') },
        h('div', { className: 'dsh-lb-choices' }, ['main', 'review'].map((value) => h('button', {
          key: value,
          type: 'button',
          className: 'dsh-lb-choice',
          'aria-pressed': mode === value ? 'true' : 'false',
          onClick: () => setMode(value),
        }, t(value === 'review' ? 'modeReview' : 'modeMain'))))),
      h(Field, { label: t('formUnitStatus') },
        h('select', {
          className: 'dsh-lb-select',
          value: status,
          onChange: (event) => setStatus(event.target.value),
        }, STATUSES.map((value) => h('option', { key: value, value }, t(STATUS_KEY[value]))))),
      h(Field, { label: t('formUnitBreakpoint') },
        h('textarea', {
          className: 'dsh-lb-textarea',
          value: breakpoint,
          rows: 3,
          onChange: (event) => setBreakpoint(event.target.value),
        })))
    }

    function NoteDialog(props) {
      const { t, initial, unitOptions, onSave, onDelete, onClose, load } = props
      const [title, setTitle] = useState(initial === null ? '' : initial.title)
      const [body, setBody] = useState('')
      const [mode, setMode] = useState('edit')
      const [unitId, setUnitId] = useState(initial === null || initial.unitId === null ? '' : initial.unitId)
      const [loading, setLoading] = useState(initial !== null)
      const [failed, setFailed] = useState(null)
      const initialFile = initial === null ? null : initial.file
      useEffect(() => {
        if (initialFile === null) return undefined
        let cancelled = false
        setLoading(true)
        Promise.resolve(load(initialFile))
          .then((content) => {
            if (cancelled) return
            setBody(asText(content))
            setLoading(false)
          })
          .catch((error) => {
            if (cancelled) return
            setFailed(messageOf(error))
            setLoading(false)
          })
        return () => {
          cancelled = true
        }
      }, [initialFile])
      const valid = !loading && (title.trim() !== '' || body.trim() !== '')
      return h(Dialog, {
        t,
        className: 'dsh-lb-dialog--note',
        title: initial === null ? t('noteAdd') : t('blockNotes'),
        onClose,
        saveDisabled: !valid,
        onSave: () => {
          if (!valid) return
          onSave({
            file: initial === null ? '' : initial.file,
            title: title.trim(),
            body,
            unitId: unitId === '' ? null : unitId,
          })
        },
        danger: initial === null ? undefined : h(Button, { variant: 'danger', onClick: onDelete }, t('formDelete')),
      },
      loading ? h('p', { className: 'dsh-lb-empty-hint' }, t('noteLoading')) : null,
      failed === null ? null : h('p', { className: 'dsh-lb-empty-hint' }, t('noticeNoteReadFailed', { message: failed })),
      h(Field, { label: t('formNoteTitle') },
        h('input', {
          className: 'dsh-lb-input',
          value: title,
          disabled: loading,
          onChange: (event) => setTitle(event.target.value),
        })),
      h(Field, { label: t('formNoteUnit') },
        h('select', {
          className: 'dsh-lb-select',
          value: unitId,
          disabled: loading,
          onChange: (event) => setUnitId(event.target.value),
        },
        h('option', { value: '' }, t('noteExternal')),
        unitOptions.map((option) => h('option', { key: option.id, value: option.id }, option.label)))),
      h('div', { className: 'dsh-lb-field' },
        h('span', { className: 'dsh-lb-field-label' }, t('formNoteBody')),
        h('div', { className: 'dsh-lb-note-mode', role: 'group', 'aria-label': t('formNoteBody') },
          h('button', {
            type: 'button',
            className: 'dsh-lb-note-mode-btn' + (mode === 'edit' ? ' is-active' : ''),
            'aria-pressed': mode === 'edit' ? 'true' : 'false',
            onClick: () => setMode('edit'),
          }, t('noteModeEdit')),
          h('button', {
            type: 'button',
            className: 'dsh-lb-note-mode-btn' + (mode === 'preview' ? ' is-active' : ''),
            'aria-pressed': mode === 'preview' ? 'true' : 'false',
            onClick: () => setMode('preview'),
          }, t('noteModePreview'))),
        mode === 'edit'
          ? h('textarea', {
            className: 'dsh-lb-textarea dsh-lb-textarea--tall',
            value: body,
            rows: 10,
            disabled: loading,
            onChange: (event) => setBody(event.target.value),
          })
          : h('div', { className: 'dsh-lb-note-preview' },
            body.trim() === ''
              ? h('p', { className: 'dsh-lb-empty-hint' }, t('notePreviewEmpty'))
              : h(MarkdownView, { text: body, headingPrefix: 'note-preview', t }))))
    }

    function WeakDialog(props) {
      const { t, initial, unitOptions, onSave, onDelete, onClose } = props
      const [title, setTitle] = useState(initial === null ? '' : initial.title)
      const [type, setType] = useState(initial === null ? 'concept' : initial.type)
      const [note, setNote] = useState(initial === null ? '' : initial.note)
      const [unitId, setUnitId] = useState(initial === null || initial.unitId === null ? '' : initial.unitId)
      const valid = title.trim() !== ''
      return h(Dialog, {
        t,
        title: initial === null ? t('weakAdd') : t('blockWeak'),
        onClose,
        saveDisabled: !valid,
        onSave: () => {
          if (!valid) return
          onSave({ title: title.trim(), type, note, unitId: unitId === '' ? null : unitId })
        },
        danger: initial === null ? undefined : h(Button, { variant: 'danger', onClick: onDelete }, t('formDelete')),
      },
      h(Field, { label: t('formWeakTitle') },
        h('input', {
          className: 'dsh-lb-input',
          value: title,
          onChange: (event) => setTitle(event.target.value),
        })),
      h(Field, { label: t('formWeakType') },
        h('select', {
          className: 'dsh-lb-select',
          value: type,
          onChange: (event) => setType(event.target.value),
        }, QUESTION_TYPES.map((value) => h('option', { key: value, value }, t(QUESTION_KEY[value]))))),
      h(Field, { label: t('formNoteUnit') },
        h('select', {
          className: 'dsh-lb-select',
          value: unitId,
          onChange: (event) => setUnitId(event.target.value),
        },
        h('option', { value: '' }, t('noteExternal')),
        unitOptions.map((option) => h('option', { key: option.id, value: option.id }, option.label)))),
      h(Field, { label: t('formWeakNote') },
        h('textarea', {
          className: 'dsh-lb-textarea',
          value: note,
          rows: 3,
          onChange: (event) => setNote(event.target.value),
        })))
    }

    function ConfirmDialog(props) {
      const { t, title, body, onConfirm, onClose, confirmLabel } = props
      return h(Dialog, {
        t,
        title,
        onClose,
        onSave: onConfirm,
        saveLabel: confirmLabel === undefined ? t('confirmDelete') : confirmLabel,
      }, h('p', { className: 'dsh-lb-confirm-text' }, body))
    }

    // ------------------------------------------------------------------
    // Detail blocks
    // ------------------------------------------------------------------

    function InProgressBlock(props) {
      const { teacher, archive, t, onStart, onContinue } = props
      const active = activeChapterRows(archive)
      const candidate = candidateChapterOf(archive)
      return h(Card, {
        title: t('progressTitle'),
        className: 'dsh-lb-progress',
        extra: active.length > 0
          ? h('span', { className: 'dsh-lb-card-note' }, t('progressCount', { count: active.length }))
          : undefined,
      },
      active.length > 0
        ? h('ul', { className: 'dsh-lb-active-list' }, active.map((row) => {
          const when = formatRelative(row.unit.updatedAt, t)
          return h('li', { key: row.chapter.id, className: 'dsh-lb-active' },
            h('div', { className: 'dsh-lb-active-main' },
              h('span', { className: 'dsh-lb-active-title' }, row.chapter.title),
              h('span', { className: 'dsh-lb-tags' },
                h(ModeTag, { mode: row.unit.mode, t }),
                h(StatusChip, { status: row.unit.status, t }),
                when === null ? null : h('span', { className: 'dsh-lb-muted' }, t('updatedBefore', { time: when })),
                row.unit.breakpoint.trim() === ''
                  ? null
                  : h('span', { className: 'dsh-lb-muted dsh-lb-clip' }, t('unitBreakpointShort', { text: row.unit.breakpoint.trim() })))),
            h(Button, {
              variant: 'primary',
              glyph: 'play',
              onClick: () => onContinue(teacher.id, row.chapter.id),
            }, t('actionContinue')))
        }))
        : h('div', { className: 'dsh-lb-progress-empty' },
          h('div', { className: 'dsh-lb-progress-text' },
            h('p', { className: 'dsh-lb-progress-title' },
              allUnits(archive).length === 0 ? t('progressEmptyTitle') : t('progressNotStarted')),
            h('p', { className: 'dsh-lb-empty-hint' }, t('progressEmptyHint'))),
          candidate === null
            ? null
            : h(Button, {
              variant: 'primary',
              glyph: 'play',
              onClick: () => onStart(teacher.id, candidate.id, 'main'),
            }, t('actionStart') + ' · ' + candidate.title)))
    }

    function MasteryBlock(props) {
      const { teacher, archive, t } = props
      const stats = masteryStats(archive)
      return h(Card, {
        title: t('masteryTitle'),
        extra: h('span', { className: 'dsh-lb-card-note' }, t('masteryTotal', { count: stats.total })),
      },
      h(Segments, {
        counts: stats.counts,
        total: stats.total,
        accent: accentOf(teacher),
        label: masterySummary(archive, t),
      }),
      stats.total === 0
        ? h('p', { className: 'dsh-lb-empty-hint' }, t('masteryEmpty'))
        : h('ul', { className: 'dsh-lb-legend' }, LEVELS.map((level, index) => h('li', { key: level },
          h('span', {
            className: 'dsh-lb-legend-dot',
            style: { background: accentOf(teacher), opacity: SEGMENT_OPACITY[index] },
          }),
          h('span', null, t(LEVEL_KEY[level])),
          h('span', { className: 'dsh-lb-legend-count' }, String(stats.counts[level]))))))
    }

    function CurrentUnitBlock(props) {
      const { teacher, archive, t, actions } = props
      const current = currentUnitOf(archive)
      const [draft, setDraft] = useState('')
      if (current === null) {
        return h(Card, { title: t('blockCurrent') },
          h(Empty, { title: t('currentEmpty') }))
      }
      const points = chapterPointsOf(archive, current.chapter)
      const addPoint = () => {
        const title = draft.trim()
        if (title === '') return
        actions.addPoint(teacher.id, current.chapter.id, current.unit.id, title)
        setDraft('')
      }
      return h(Card, { title: t('blockCurrent') },
        h('div', { className: 'dsh-lb-current' },
          h('span', { className: 'dsh-lb-current-title' }, current.chapter.title),
          h('span', { className: 'dsh-lb-tags' },
            h(ModeTag, { mode: current.unit.mode, t }),
            h(StatusChip, { status: current.unit.status, t }))),
        h('div', { className: 'dsh-lb-kv' },
          h('span', { className: 'dsh-lb-kv-key' }, t('breakpointLabel')),
          h('span', { className: 'dsh-lb-kv-value' },
            current.unit.breakpoint.trim() === '' ? t('breakpointEmpty') : current.unit.breakpoint.trim())),
        points.length > 0
          ? h('ul', { className: 'dsh-lb-items' }, points.map((point) => h('li', { key: point.id, className: 'dsh-lb-item' },
            h('span', { className: 'dsh-lb-item-main' }, point.title),
            h('span', { className: 'dsh-lb-levels' }, LEVELS.map((level) => h('button', {
              key: level,
              type: 'button',
              className: 'dsh-lb-level',
              'aria-pressed': levelOf(point.level) === level ? 'true' : 'false',
              onClick: () => actions.setPointLevel(teacher.id, point.id, level),
            }, t(LEVEL_KEY[level])))),
            h(IconButton, {
              glyph: 'trash',
              title: t('itemDelete'),
              onClick: () => actions.deletePoint(teacher.id, point.id),
            }))))
          : null,
        h('div', { className: 'dsh-lb-inline-add' },
          h('input', {
            className: 'dsh-lb-input',
            value: draft,
            placeholder: t('pointPlaceholder'),
            'aria-label': t('pointAdd'),
            onChange: (event) => setDraft(event.target.value),
            onKeyDown: (event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                addPoint()
              }
            },
          }),
          h(Button, { glyph: 'plus', disabled: draft.trim() === '', onClick: addPoint }, t('pointAdd'))))
    }

    function WeakBlock(props) {
      const { teacher, archive, t, actions, updates, onSync } = props
      const pending = updates === undefined ? 0 : asArray(updates.files).length
      const syncing = updates !== undefined && updates.syncing === true
      const unitLabel = (unitId) => {
        if (!unitId) return null
        const row = findUnitIn(archive, unitId)
        return row === null ? null : row.chapter.title + ' · ' + row.unit.title
      }
      const sorted = asArray(archive.weak).slice().sort((left, right) => String(right.updatedAt).localeCompare(String(left.updatedAt)))
      return h(Card, {
        title: t('blockWeak'),
        extra: h('div', { className: 'dsh-lb-card-actions' },
          h(Button, {
            size: 'sm',
            disabled: syncing,
            onClick: () => {
              if (onSync !== undefined) onSync()
            },
          }, syncing ? t('updatesSyncing') : t('updatesSync', { count: pending })),
          h(Button, { size: 'sm', glyph: 'plus', onClick: () => actions.openWeakDialog(null) }, t('weakAdd'))),
      },
      sorted.length === 0
        ? h('p', { className: 'dsh-lb-empty-hint' }, t('weakEmpty'))
        : h('ul', { className: 'dsh-lb-items' }, sorted.map((item) => h('li', { key: item.id, className: 'dsh-lb-item' },
          h('span', { className: 'dsh-lb-item-col' },
            h('span', { className: 'dsh-lb-item-main' }, item.title),
            h('span', { className: 'dsh-lb-tags' },
              h('span', { className: 'dsh-lb-tag dsh-lb-tag--qtype' }, t(QUESTION_KEY[typeOf(item.type)])),
              unitLabel(item.unitId) === null ? null : h('span', { className: 'dsh-lb-muted' }, unitLabel(item.unitId)),
              item.note.trim() === '' ? null : h('span', { className: 'dsh-lb-muted dsh-lb-clip' }, item.note.trim()))),
          h(IconButton, {
            glyph: 'edit',
            title: t('itemEdit'),
            onClick: () => actions.openWeakDialog(item.id),
          })))))
    }

    function LibraryBlock(props) {
      const { teacher, t, library, onRefresh, extra } = props
      const [collapsed, setCollapsed] = useState({})
      const roots = asArray(teacher.roots)
      if (roots.length === 0) {
        return h(Card, { title: t('blockLibrary'), extra },
          h(Empty, { title: t('libraryNoRoots'), hint: t('libraryNeedRoots') }))
      }
      const rootsState = library === undefined ? {} : library
      const toggle = (rootId, currentlyCollapsed) => {
        setCollapsed((current) => Object.assign({}, current, { [rootId]: !currentlyCollapsed }))
      }
      return h(Card, { title: t('blockLibrary'), extra },
        h('div', { className: 'dsh-lb-root-groups' }, roots.map((root) => {
          const state = rootsState[root.id] || { status: 'loading', entries: [] }
          const entries = asArray(state.entries)
          const isCollapsed = collapsed[root.id] === undefined ? true : collapsed[root.id]
          const shown = isCollapsed ? [] : entries.slice(0, 60)
          const headerExtra = state.status === 'ready'
            ? t('libraryRootCount', { count: entries.length })
            : null
          return h('section', { key: root.id, className: 'dsh-lb-root-group' },
            h('div', { className: 'dsh-lb-root-head' },
              h('button', {
                type: 'button',
                className: 'dsh-lb-root-toggle',
                'aria-expanded': isCollapsed ? 'false' : 'true',
                title: isCollapsed ? t('libraryExpand') : t('libraryCollapse'),
                onClick: () => toggle(root.id, isCollapsed),
              },
              h(Glyph, {
                name: 'chevron',
                size: 12,
                className: isCollapsed ? 'dsh-lb-chevron' : 'dsh-lb-chevron dsh-lb-chevron--open',
              }),
              h('span', { className: 'dsh-lb-root-name' }, root.name)),
              headerExtra === null ? null : h('span', { className: 'dsh-lb-muted' }, headerExtra),
              h(IconButton, {
                glyph: 'refresh',
                title: t('libraryRefresh'),
                onClick: () => onRefresh(teacher.id, root.id),
              })),
            h('p', { className: 'dsh-lb-path' }, root.path),
            state.status === 'loading'
              ? h('p', { className: 'dsh-lb-empty-hint' }, t('libraryLoading'))
              : state.status === 'error'
                ? h('p', { className: 'dsh-lb-empty-hint' }, t('libraryError', { message: state.error === undefined ? '' : state.error }))
                : entries.length === 0
                  ? h('p', { className: 'dsh-lb-empty-hint' }, t('libraryRootEmpty'))
                  : isCollapsed
                    ? h('button', {
                      type: 'button',
                      className: 'dsh-lb-root-more',
                      onClick: () => toggle(root.id, true),
                    }, t('libraryExpand') + ' · ' + t('libraryRootCount', { count: entries.length }))
                    : h(React.Fragment, null,
                      h('ul', { className: 'dsh-lb-items dsh-lb-items--tight' }, shown.map((entry) => h('li', {
                        key: String(entry.path),
                        className: 'dsh-lb-file',
                        title: String(entry.path),
                      },
                      h(Glyph, { name: 'file', size: 12 }),
                      h('span', { className: 'dsh-lb-file-name' }, String(entry.relative))))),
                      entries.length > shown.length
                        ? h('p', { className: 'dsh-lb-empty-hint' }, t('libraryMore', { count: entries.length - shown.length }))
                        : null))
        })))
    }

    function NotesBlock(props) {
      const { teacher, archive, notes, t, actions } = props
      const unitLabel = (unitId) => {
        if (!unitId) return t('noteExternal')
        const row = findUnitIn(archive, unitId)
        return row === null ? t('noteExternal') : row.chapter.title + ' · ' + row.unit.title
      }
      const state = notes === undefined ? { status: 'loading', files: [] } : notes
      const index = asArray(archive.notes)
      const rows = asArray(state.files).map((file) => {
        const entry = index.find((item) => item.file === file.file)
        return {
          file: file.file,
          title: entry === undefined ? file.file.replace(/\.md$/i, '') : entry.title,
          unitId: entry === undefined ? null : entry.unitId,
          modifiedAt: file.modifiedAt,
          when: formatRelative(file.modifiedAt, t),
        }
      })
      return h(Card, {
        title: t('blockNotes'),
        extra: h('div', { className: 'dsh-lb-card-actions' },
          h(IconButton, {
            glyph: 'refresh',
            title: t('notesRefresh'),
            disabled: state.status === 'loading',
            onClick: () => actions.refreshNotes(teacher.id),
          }),
          h(Button, { size: 'sm', glyph: 'plus', onClick: () => actions.openNoteDialog(null) }, t('noteAdd'))),
      },
      state.status === 'loading'
        ? h('p', { className: 'dsh-lb-empty-hint' }, t('noteLoading'))
        : rows.length === 0
          ? h('p', { className: 'dsh-lb-empty-hint' }, t('noteEmpty'))
          : h('ul', { className: 'dsh-lb-items' }, rows.map((row) => h('li', { key: row.file, className: 'dsh-lb-item' },
            h('button', {
              type: 'button',
              className: 'dsh-lb-note',
              onClick: () => actions.openNoteDialog(row.file),
            },
            h('span', { className: 'dsh-lb-item-main' }, row.title),
            h('span', { className: 'dsh-lb-tags' },
              h('span', { className: 'dsh-lb-muted' }, unitLabel(row.unitId)),
              row.when === null ? null : h('span', { className: 'dsh-lb-muted' }, row.when))),
            h(IconButton, {
              glyph: 'trash',
              title: t('itemDelete'),
              onClick: () => actions.confirmDeleteNote(row.file, row.title),
            })))))
    }

    function ChaptersBlock(props) {
      const { teacher, archive, t, actions, newSessionChapterId } = props
      const [expanded, setExpanded] = useState({})
      const chapters = asArray(archive.chapters)
      return h(Card, {
        title: t('chaptersTitle'),
        extra: h(Button, { size: 'sm', glyph: 'plus', onClick: () => actions.openChapterDialog(null) }, t('chapterAdd')),
      },
      chapters.length === 0
        ? h(Empty, { title: t('chapterEmpty') })
        : h('div', { className: 'dsh-lb-chapters' }, chapters.map((chapter) => {
          const units = asArray(chapter.units)
          const primary = primaryUnitOf(chapter)
          const others = primary === null
            ? []
            : units
              .filter((unit) => unit.id !== primary.id)
              .sort((left, right) => String(right.updatedAt).localeCompare(String(left.updatedAt)))
          const points = chapterPointsOf(archive, chapter)
          const when = primary === null ? null : formatRelative(primary.updatedAt, t)
          const isExpanded = expanded[chapter.id] === true
          const legacy = units.length > 1
          return h('div', { key: chapter.id, className: 'dsh-lb-chapter' },
            h('div', { className: 'dsh-lb-chapter-head' },
              h('div', { className: 'dsh-lb-chapter-main' },
                h('h4', { className: 'dsh-lb-chapter-title' }, chapter.title),
                h('div', { className: 'dsh-lb-tags' },
                  h(StatusChip, { status: primary === null ? 'not-started' : primary.status, t }),
                  primary === null ? null : h(ModeTag, { mode: primary.mode, t }),
                  h('span', { className: 'dsh-lb-muted' }, t('chapterPointCount', { count: points.length })),
                  when === null ? null : h('span', { className: 'dsh-lb-muted' }, t('updatedBefore', { time: when })),
                  primary === null || primary.breakpoint.trim() === ''
                    ? null
                    : h('span', { className: 'dsh-lb-muted dsh-lb-clip' },
                      t('unitBreakpointShort', { text: primary.breakpoint.trim() }))),
                asText(chapter.range).trim() === ''
                  ? null
                  : h('p', { className: 'dsh-lb-chapter-range' }, asText(chapter.range).trim()),
                legacy
                  ? h('button', {
                    type: 'button',
                    className: 'dsh-lb-chapter-more',
                    onClick: () => setExpanded((current) => Object.assign({}, current, { [chapter.id]: !isExpanded })),
                  }, isExpanded ? t('chapterHideUnits') : t('chapterMoreUnits', { count: others.length }))
                  : null),
              h('div', { className: 'dsh-lb-chapter-actions' },
                primary !== null && primary.sessionId !== null
                  ? h(Button, {
                    size: 'sm',
                    variant: 'primary',
                    glyph: 'play',
                    onClick: () => actions.continueChapter(chapter.id),
                  }, t('actionContinue'))
                  : h(Button, {
                    size: 'sm',
                    variant: 'primary',
                    glyph: 'play',
                    onClick: () => actions.startChapter(chapter.id, 'main'),
                  }, t('chapterStart')),
                h(Button, { size: 'sm', onClick: () => actions.startChapter(chapter.id, 'review') }, t('chapterReview')),
                h(Button, {
                  size: 'sm',
                  disabled: newSessionChapterId === chapter.id,
                  onClick: () => actions.newSession(chapter.id),
                }, newSessionChapterId === chapter.id ? t('newSessionBusy') : t('newSession')),
                h(IconButton, {
                  glyph: 'edit',
                  title: t('chapterEdit'),
                  onClick: () => actions.openChapterDialog(chapter.id),
                }),
                h(IconButton, {
                  glyph: 'trash',
                  title: t('chapterDelete'),
                  onClick: () => actions.confirmDeleteChapter(chapter.id),
                }))),
            legacy && isExpanded
              ? h('ul', { className: 'dsh-lb-units dsh-lb-units--legacy' }, others.map((unit) => {
                const unitWhen = formatRelative(unit.updatedAt, t)
                return h('li', { key: unit.id, className: 'dsh-lb-unit' },
                  h('div', { className: 'dsh-lb-unit-main' },
                    h('span', { className: 'dsh-lb-unit-title' }, unit.title),
                    h('span', { className: 'dsh-lb-tags' },
                      h(StatusChip, { status: unit.status, t }),
                      h(ModeTag, { mode: unit.mode, t }),
                      unitWhen === null ? null : h('span', { className: 'dsh-lb-muted' }, t('updatedBefore', { time: unitWhen })),
                      unit.breakpoint.trim() === ''
                        ? null
                        : h('span', { className: 'dsh-lb-muted dsh-lb-clip' },
                          t('unitBreakpointShort', { text: unit.breakpoint.trim() })))),
                  h('div', { className: 'dsh-lb-unit-actions' },
                    unit.sessionId === null
                      ? null
                      : h(Button, { size: 'sm', onClick: () => actions.continueUnit(teacher.id, unit.id) }, t('actionContinue'))))
              }))
              : null)
        })))
    }

    // ------------------------------------------------------------------
    // Dialog routing
    // ------------------------------------------------------------------

    function renderDialog(state) {
      const { dialog, teacher, archive, t, actions, setDialog, closeDialog, unitOptions, readNote } = state
      if (dialog === null) return null

      if (dialog.kind === 'teacherCreate') {
        return h(TeacherDialog, {
          t,
          initial: null,
          onClose: closeDialog,
          onPickFolder: actions.pickDirectory,
          onSave: (values) => {
            actions.createTeacher(values)
            closeDialog()
          },
        })
      }

      if (dialog.kind === 'persona') {
        return h(PersonaDialog, {
          t,
          onClose: closeDialog,
          onLoad: actions.readPersona,
          onSave: actions.writePersona,
        })
      }

      if (teacher === null) return null

      if (dialog.kind === 'teacherEdit') {
        return h(TeacherDialog, {
          t,
          initial: teacher,
          onClose: closeDialog,
          onPickFolder: actions.pickDirectory,
          onSave: (values) => {
            actions.updateTeacher(teacher.id, values)
            closeDialog()
          },
          onDelete: () => {
            setDialog({
              kind: 'confirm',
              title: t('confirmDeleteTeacherTitle'),
              body: t('confirmDeleteTeacherBody', { name: teacher.course.trim() === '' ? TEACHER_NAME : teacher.course }),
              run: () => actions.deleteTeacher(teacher.id),
            })
          },
        })
      }

      if (dialog.kind === 'chapter') {
        const chapter = dialog.chapterId === null || dialog.chapterId === undefined
          ? null
          : findChapterIn(archive, dialog.chapterId)
        if (dialog.chapterId !== null && dialog.chapterId !== undefined && chapter === null) return null
        return h(ChapterDialog, {
          t,
          initial: chapter,
          onClose: closeDialog,
          onSave: (values) => {
            if (chapter === null) actions.addChapter(teacher.id, values)
            else actions.updateChapter(teacher.id, chapter.id, values)
            closeDialog()
          },
        })
      }

      if (dialog.kind === 'unit') {
        const chapter = findChapterIn(archive, dialog.chapterId)
        if (chapter === null) return null
        const unit = dialog.unitId === null ? null : asArray(chapter.units).find((row) => row.id === dialog.unitId) || null
        return h(UnitDialog, {
          t,
          initial: unit,
          onClose: closeDialog,
          onSave: (values) => {
            if (unit === null) actions.addUnit(teacher.id, chapter.id, values)
            else actions.updateUnit(teacher.id, unit.id, values)
            closeDialog()
          },
          onDelete: unit === null ? undefined : () => {
            setDialog({
              kind: 'confirm',
              title: t('confirmDeleteUnitTitle'),
              body: t('confirmDeleteUnitBody', { name: unit.title }),
              run: () => actions.deleteUnit(teacher.id, unit.id),
            })
          },
        })
      }

      if (dialog.kind === 'note') {
        const file = dialog.file === null ? null : dialog.file
        const entry = file === null ? null : asArray(archive.notes).find((item) => item.file === file) || null
        return h(NoteDialog, {
          t,
          initial: file === null ? null : {
            file,
            title: entry === null ? file.replace(/\.md$/i, '') : entry.title,
            unitId: entry === null ? null : entry.unitId,
          },
          unitOptions,
          onClose: closeDialog,
          load: (name) => readNote(teacher.id, name),
          onSave: (values) => {
            actions.saveNote(teacher.id, values)
            closeDialog()
          },
          onDelete: file === null ? undefined : () => {
            actions.deleteNote(teacher.id, file)
            closeDialog()
          },
        })
      }

      if (dialog.kind === 'weak') {
        const item = dialog.weakId === null ? null : asArray(archive.weak).find((row) => row.id === dialog.weakId) || null
        return h(WeakDialog, {
          t,
          initial: item,
          unitOptions,
          onClose: closeDialog,
          onSave: (values) => {
            if (item === null) actions.addWeak(teacher.id, values)
            else actions.updateWeak(teacher.id, item.id, values)
            closeDialog()
          },
          onDelete: item === null ? undefined : () => {
            actions.deleteWeak(teacher.id, item.id)
            closeDialog()
          },
        })
      }

      if (dialog.kind === 'confirm') {
        return h(ConfirmDialog, {
          t,
          title: dialog.title,
          body: dialog.body,
          confirmLabel: dialog.confirmLabel,
          onClose: closeDialog,
          onConfirm: () => {
            dialog.run()
            closeDialog()
          },
        })
      }

      return null
    }

    // ------------------------------------------------------------------
    // Classroom markdown: a self-contained subset renderer
    // ------------------------------------------------------------------

    function splitTableRow(line) {
      let text = String(line).trim()
      if (text.charAt(0) === '|') text = text.slice(1)
      if (text.charAt(text.length - 1) === '|') text = text.slice(0, -1)
      return text.split('|').map((cell) => cell.trim())
    }

    function isTableSeparator(line) {
      if (typeof line !== 'string' || line.indexOf('|') === -1) return false
      const cells = splitTableRow(line)
      return cells.length > 0 && cells.every((cell) => /^:?-{1,}:?$/.test(cell))
    }

    /**
     * Parse the markdown subset the classroom renders: headings, paragraphs,
     * bold/italic, inline code, fenced code, ordered/unordered lists, tables,
     * quotes, horizontal rules and links. Anything else stays literal text.
     */
    function parseMarkdown(text) {
      const lines = asText(text).replace(/\r\n?/g, '\n').split('\n')
      const blocks = []
      let index = 0

      const startsTable = (position) => position + 1 < lines.length
        && lines[position].indexOf('|') !== -1
        && isTableSeparator(lines[position + 1])

      const startsBlock = (position) => {
        const line = lines[position]
        return /^```/.test(line)
          || line.trim().startsWith('$$')
          || line.trim().startsWith('\\[')
          || /^#{1,6}\s+/.test(line)
          || /^\s{0,3}>/.test(line)
          || /^\s{0,3}([-*+])\s+/.test(line)
          || /^\s{0,3}\d+[.)]\s+/.test(line)
          || /^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)
          || startsTable(position)
      }

      while (index < lines.length) {
        const line = lines[index]
        if (line.trim() === '') {
          index += 1
          continue
        }
        if (line.trim().startsWith('$$')) {
          const rest = line.trim().slice(2)
          if (rest.indexOf('$$') !== -1) {
            blocks.push({ kind: 'math', displayMode: true, tex: rest.slice(0, rest.indexOf('$$')).trim() })
            index += 1
            continue
          }
          const collected = [rest]
          index += 1
          while (index < lines.length) {
            const current = lines[index]
            const at = current.indexOf('$$')
            if (at !== -1) {
              collected.push(current.slice(0, at))
              index += 1
              break
            }
            collected.push(current)
            index += 1
          }
          blocks.push({ kind: 'math', displayMode: true, tex: collected.join('\n').trim() })
          continue
        }
        if (line.trim().startsWith('\\[')) {
          const rest = line.trim().slice(2)
          if (rest.indexOf('\\]') !== -1) {
            blocks.push({ kind: 'math', displayMode: true, tex: rest.slice(0, rest.indexOf('\\]')).trim() })
            index += 1
            continue
          }
          const collected = [rest]
          index += 1
          while (index < lines.length) {
            const current = lines[index]
            const at = current.indexOf('\\]')
            if (at !== -1) {
              collected.push(current.slice(0, at))
              index += 1
              break
            }
            collected.push(current)
            index += 1
          }
          blocks.push({ kind: 'math', displayMode: true, tex: collected.join('\n').trim() })
          continue
        }
        if (/^```/.test(line)) {
          const language = line.slice(3).trim()
          const code = []
          index += 1
          while (index < lines.length && !/^```/.test(lines[index])) {
            code.push(lines[index])
            index += 1
          }
          if (index < lines.length) index += 1
          blocks.push({ kind: 'code', language, text: code.join('\n') })
          continue
        }
        const heading = /^(#{1,6})\s+(.*)$/.exec(line)
        if (heading !== null) {
          blocks.push({ kind: 'heading', level: heading[1].length, text: heading[2].trim() })
          index += 1
          continue
        }
        if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) {
          blocks.push({ kind: 'hr' })
          index += 1
          continue
        }
        if (startsTable(index)) {
          const header = splitTableRow(line)
          index += 2
          const rows = []
          while (index < lines.length && lines[index].trim() !== '' && lines[index].indexOf('|') !== -1) {
            rows.push(splitTableRow(lines[index]))
            index += 1
          }
          blocks.push({ kind: 'table', header, rows })
          continue
        }
        if (/^\s{0,3}>/.test(line)) {
          const quote = []
          while (index < lines.length && /^\s{0,3}>/.test(lines[index])) {
            quote.push(lines[index].replace(/^\s{0,3}>\s?/, ''))
            index += 1
          }
          blocks.push({ kind: 'quote', text: quote.join('\n') })
          continue
        }
        const listMatch = /^\s{0,3}([-*+]|\d+[.)])\s+(.*)$/.exec(line)
        if (listMatch !== null) {
          const ordered = /^\d/.test(listMatch[1])
          const items = []
          while (index < lines.length) {
            const item = /^\s{0,3}([-*+]|\d+[.)])\s+(.*)$/.exec(lines[index])
            if (item !== null) {
              items.push(item[2])
              index += 1
              continue
            }
            if (lines[index].trim() === '') {
              index += 1
              continue
            }
            if (items.length > 0 && /^\s{2,}\S/.test(lines[index])) {
              items[items.length - 1] += '\n' + lines[index].trim()
              index += 1
              continue
            }
            break
          }
          blocks.push({ kind: 'list', ordered, items })
          continue
        }
        const paragraph = []
        while (index < lines.length && lines[index].trim() !== ''
          && (paragraph.length === 0 || !startsBlock(index))) {
          paragraph.push(lines[index])
          index += 1
        }
        if (paragraph.length === 0) {
          index += 1
          continue
        }
        blocks.push({ kind: 'paragraph', text: paragraph.join('\n') })
      }
      return blocks
    }

    function renderInlineMarkdown(text, prefix) {
      const source = asText(text)
      const nodes = []
      let buffer = ''
      let index = 0
      let counter = 0
      const flush = () => {
        if (buffer === '') return
        nodes.push(buffer)
        buffer = ''
      }
      while (index < source.length) {
        const character = source[index]
        if (character === '$' && source[index + 1] !== '$' && source[index + 1] !== undefined
          && !/\s/.test(source[index + 1])) {
          let end = source.indexOf('$', index + 1)
          while (end !== -1) {
            const previous = source[end - 1]
            const following = source[end + 1]
            if (previous !== '\\' && previous !== '$' && following !== '$' && !/\s/.test(previous)) break
            end = source.indexOf('$', end + 1)
          }
          if (end > index + 1) {
            flush()
            counter += 1
            nodes.push(h(MathSpan, {
              key: prefix + '-m' + counter,
              tex: source.slice(index + 1, end),
              displayMode: false,
              raw: source.slice(index, end + 1),
            }))
            index = end + 1
            continue
          }
        }
        if (character === '\\' && source[index + 1] === '(') {
          const end = source.indexOf('\\)', index + 2)
          if (end > index + 2) {
            flush()
            counter += 1
            nodes.push(h(MathSpan, {
              key: prefix + '-m' + counter,
              tex: source.slice(index + 2, end),
              displayMode: false,
              raw: source.slice(index, end + 2),
            }))
            index = end + 2
            continue
          }
        }
        if (character === '`') {
          const end = source.indexOf('`', index + 1)
          if (end > index + 1) {
            flush()
            counter += 1
            nodes.push(h('code', { key: prefix + '-c' + counter, className: 'dsh-cr-code' }, source.slice(index + 1, end)))
            index = end + 1
            continue
          }
        }
        if (character === '*' && source[index + 1] === '*') {
          const end = source.indexOf('**', index + 2)
          if (end > index + 2) {
            flush()
            counter += 1
            nodes.push(h('strong', { key: prefix + '-b' + counter },
              renderInlineMarkdown(source.slice(index + 2, end), prefix + '-b' + counter)))
            index = end + 2
            continue
          }
        }
        if (character === '*' || character === '_') {
          const end = source.indexOf(character, index + 1)
          if (end > index + 1 && !/\s/.test(source[index + 1]) && !/\s/.test(source[end - 1])) {
            flush()
            counter += 1
            nodes.push(h('em', { key: prefix + '-i' + counter },
              renderInlineMarkdown(source.slice(index + 1, end), prefix + '-i' + counter)))
            index = end + 1
            continue
          }
        }
        if (character === '[') {
          const link = /^\[([^\]\n]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/.exec(source.slice(index))
          if (link !== null) {
            flush()
            counter += 1
            nodes.push(h('a', {
              key: prefix + '-a' + counter,
              className: 'dsh-cr-link',
              href: link[2],
              target: '_blank',
              rel: 'noreferrer noopener',
            }, renderInlineMarkdown(link[1], prefix + '-a' + counter)))
            index += link[0].length
            continue
          }
        }
        buffer += character
        index += 1
      }
      flush()
      return nodes
    }

    function renderMarkdownLines(text, prefix) {
      const lines = asText(text).split('\n')
      const nodes = []
      lines.forEach((line, index) => {
        if (index > 0) nodes.push(h('br', { key: prefix + '-br' + index }))
        for (const node of renderInlineMarkdown(line, prefix + '-l' + index)) nodes.push(node)
      })
      return nodes
    }

    /**
     * Parse one `quiz` fence body. Any invalid JSON, unknown item type, empty
     * option list or empty item list makes the whole block fall back to a plain
     * code block; nothing here may throw into the render path.
     */
    /** Normalize one quiz option: a string or {label, text}; labels default to A/B/C… */
    function quizOptions(rawOptions) {
      const options = []
      for (const raw of asArray(rawOptions)) {
        if (typeof raw === 'string') {
          const text = raw.trim()
          if (text === '') continue
          const letter = String.fromCharCode(65 + options.length)
          options.push(/^[A-Za-z][\s.、:：)．]/.test(text) ? text : letter + ' ' + text)
          continue
        }
        if (raw === null || typeof raw !== 'object') continue
        const text = asText(raw.text).trim()
        if (text === '') continue
        const rawLabel = asText(raw.label).trim()
        const letter = rawLabel === '' ? String.fromCharCode(65 + options.length) : rawLabel
        options.push(letter + ' ' + text)
      }
      return options
    }

    function parseQuizBlock(source) {
      let value
      try {
        value = JSON.parse(asText(source))
      } catch (error) {
        return null
      }
      if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
      const rawItems = Array.isArray(value.questions) ? value.questions : (Array.isArray(value.items) ? value.items : null)
      if (rawItems === null || rawItems.length === 0) return null
      const items = []
      for (const raw of rawItems) {
        if (raw === null || typeof raw !== 'object') continue
        const kind = asText(raw.type).trim().toLowerCase()
        let type = null
        let multi = false
        if (kind === 'single_choice' || kind === 'choice' || kind === 'single') {
          type = 'choice'
          multi = raw.multi === true
        } else if (kind === 'multiple_choice' || kind === 'multi_choice') {
          type = 'choice'
          multi = true
        } else if (kind === 'fill_blank' || kind === 'blank') {
          type = 'blank'
        } else if (kind === 'short_answer' || kind === 'short') {
          type = 'short'
        }
        if (type === null) continue
        const stem = asText(raw.stem).trim() === '' ? asText(raw.prompt).trim() : asText(raw.stem).trim()
        if (stem === '') continue
        const id = asText(raw.id).trim() === '' ? 'q' + (items.length + 1) : asText(raw.id).trim()
        const item = { type, id, prompt: stem, options: [], blanks: 1, rows: 3, multi }
        if (type === 'choice') {
          item.options = quizOptions(raw.options)
          if (item.options.length === 0) continue
        }
        if (type === 'blank') {
          const underscoreRuns = stem.match(/_{2,}/g)
          const autoBlanks = underscoreRuns === null ? 1 : underscoreRuns.length
          const declared = Number.isInteger(raw.blanks) && raw.blanks > 0 ? raw.blanks : autoBlanks
          item.blanks = Math.min(6, Math.max(1, declared))
        }
        if (type === 'short') {
          const rows = Number.isInteger(raw.rows) && raw.rows > 0 ? raw.rows : 3
          item.rows = Math.min(10, rows)
        }
        items.push(item)
      }
      if (items.length === 0) return null
      return {
        title: asText(value.title).trim(),
        items,
      }
    }

    /** Assemble the message one submitted quiz sends to the teacher. */
    function buildQuizAnswer(quiz, answers) {
      const title = quiz.title === '' ? '课堂练习' : quiz.title
      const lines = ['【答题】' + title]
      quiz.items.forEach((item, index) => {
        const badge = 'Q' + (index + 1)
        if (item.type === 'choice') {
          const selected = Array.isArray(answers[index]) ? answers[index].slice().sort((left, right) => left - right) : []
          const letters = selected.map((optionIndex) => String.fromCharCode(65 + optionIndex))
          lines.push(badge + ': ' + (letters.length === 0 ? '（未选）' : letters.join('、')))
          return
        }
        if (item.type === 'blank') {
          const values = Array.isArray(answers[index]) ? answers[index] : []
          const parts = []
          for (let blankIndex = 0; blankIndex < item.blanks; blankIndex += 1) {
            const value = typeof values[blankIndex] === 'string' ? values[blankIndex].trim() : ''
            parts.push(value === '' ? '（空）' : value)
          }
          lines.push(badge + ': ' + parts.join(' / '))
          return
        }
        const text = typeof answers[index] === 'string' ? answers[index].trim() : ''
        lines.push(badge + ': ' + (text === '' ? '（未作答）' : text))
      })
      return lines.join('\n')
    }

    /** One answerable exercise card; its state is local to the mounted view. */
    function QuizCard(props) {
      const { quiz, onSubmit } = props
      const t = typeof props.t === 'function' ? props.t : (key) => key
      const [answers, setAnswers] = useState({})
      const [submitted, setSubmitted] = useState(false)
      const [sending, setSending] = useState(false)
      const [failed, setFailed] = useState(false)
      const setSlot = (index, value) => {
        setAnswers((current) => {
          const next = Object.assign({}, current)
          next[index] = value
          return next
        })
      }
      const submit = () => {
        if (submitted || sending) return
        setSending(true)
        setFailed(false)
        const message = buildQuizAnswer(quiz, answers)
        let outcome
        try {
          outcome = typeof onSubmit === 'function' ? Promise.resolve(onSubmit(message)) : Promise.resolve(false)
        } catch (error) {
          outcome = Promise.reject(error)
        }
        outcome.then((ok) => {
          if (ok === false) setFailed(true)
          else setSubmitted(true)
        }).catch(() => {
          setFailed(true)
        }).finally(() => {
          setSending(false)
        })
      }
      const clear = () => {
        if (submitted || sending) return
        setAnswers({})
        setFailed(false)
      }
      const footer = submitted
        ? h('p', { className: 'dsh-cr-quiz-state' }, t('crQuizSubmitted'))
        : h('div', { className: 'dsh-cr-quiz-foot' },
          h('button', {
            type: 'button',
            className: 'dsh-cr-quiz-submit',
            disabled: sending,
            onClick: submit,
          }, t(sending ? 'crQuizSubmitting' : 'crQuizSubmit')),
          h('button', {
            type: 'button',
            className: 'dsh-cr-quiz-clear',
            disabled: sending,
            onClick: clear,
          }, t('crQuizClear')))
      return h('section', { className: 'dsh-cr-quiz' },
        quiz.title === '' ? null : h('h4', { className: 'dsh-cr-quiz-title' }, quiz.title),
        h('ol', { className: 'dsh-cr-quiz-items' }, quiz.items.map((item, index) => h('li', {
          key: item.id + '-' + index,
          className: 'dsh-cr-quiz-item',
        },
        h('div', { className: 'dsh-cr-quiz-head' },
          h('span', { className: 'dsh-cr-quiz-badge' }, 'Q' + (index + 1)),
          h('p', { className: 'dsh-cr-quiz-prompt' }, renderInlineMarkdown(item.prompt, 'quiz' + index))),
        item.type === 'choice'
          ? h('div', { className: 'dsh-cr-quiz-options' }, item.options.map((option, optionIndex) => {
            const selected = Array.isArray(answers[index]) && answers[index].indexOf(optionIndex) !== -1
            return h('button', {
              key: optionIndex,
              type: 'button',
              className: 'dsh-cr-quiz-chip' + (selected ? ' dsh-cr-quiz-chip--on' : ''),
              'aria-pressed': selected ? 'true' : 'false',
              disabled: submitted,
              onClick: () => {
                if (submitted) return
                const current = Array.isArray(answers[index]) ? answers[index].slice() : []
                if (item.multi) {
                  const position = current.indexOf(optionIndex)
                  if (position === -1) current.push(optionIndex)
                  else current.splice(position, 1)
                } else {
                  current.length = 0
                  current.push(optionIndex)
                }
                setSlot(index, current)
              },
            }, renderInlineMarkdown(option, 'quiz' + index + 'o' + optionIndex))
          }))
          : item.type === 'blank'
            ? h('div', { className: 'dsh-cr-quiz-blanks' }, Array.from({ length: item.blanks }, (unused, blankIndex) => {
              const values = Array.isArray(answers[index]) ? answers[index] : []
              const value = typeof values[blankIndex] === 'string' ? values[blankIndex] : ''
              return h('input', {
                key: blankIndex,
                className: 'dsh-cr-quiz-blank',
                type: 'text',
                value,
                placeholder: t('crQuizBlank', { index: blankIndex + 1 }),
                'aria-label': t('crQuizBlank', { index: blankIndex + 1 }),
                disabled: submitted,
                onChange: (event) => {
                  const current = Array.isArray(answers[index]) ? answers[index].slice() : []
                  current[blankIndex] = event.target.value
                  setSlot(index, current)
                },
              })
            }))
            : h('textarea', {
              className: 'dsh-cr-quiz-short',
              rows: item.rows,
              value: typeof answers[index] === 'string' ? answers[index] : '',
              placeholder: t('crQuizShort'),
              'aria-label': t('crQuizShort'),
              disabled: submitted,
              onChange: (event) => setSlot(index, event.target.value),
            })))),
        failed ? h('p', { className: 'dsh-cr-quiz-error' }, t('crQuizFailed')) : null,
        footer)
    }

    /** Headings (levels 1–4) of the last assistant message, with their render ids. */
    /** Hard cap for outline entries; the remainder is reported, not rendered. */
    const OUTLINE_LIMIT = 200

    /**
     * Collect headings (levels 1–4) from every assistant message, in message
     * order, into one classroom outline. Ids stay `<message index>-<ordinal>`
     * so a click still finds the heading rendered inside that message.
     */
    function deriveOutline(messages) {
      const items = []
      let total = 0
      for (let index = 0; index < messages.length; index += 1) {
        const message = messages[index]
        if (message === null || message === undefined || message.role !== 'assistant') continue
        let headingOrdinal = 0
        for (const block of parseMarkdown(message.text)) {
          if (block.kind !== 'heading') continue
          headingOrdinal += 1
          if (block.level > 4) continue
          total += 1
          if (items.length >= OUTLINE_LIMIT) continue
          items.push({
            id: 'cr-h-' + index + '-' + headingOrdinal,
            level: block.level,
            text: block.text,
            messageIndex: index,
          })
        }
      }
      return {
        items,
        total,
        hidden: Math.max(0, total - items.length),
      }
    }

    function scrollToHeading(id) {
      if (typeof document === 'undefined' || document === null) return
      if (typeof document.getElementById !== 'function') return
      const element = document.getElementById(id)
      if (element === null || element === undefined) return
      if (typeof element.scrollIntoView === 'function') element.scrollIntoView({ block: 'start', behavior: 'smooth' })
    }

    /**
     * Parse one `walkthrough` fence. Invalid JSON, a missing/empty code string
     * or a non-array notes field falls back to a plain code block, which keeps
     * the original source visible instead of failing the render.
     */
    function parseWalkthrough(source) {
      let value
      try {
        value = JSON.parse(asText(source))
      } catch (error) {
        return null
      }
      if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
      const code = asText(value.code)
      if (code.trim() === '') return null
      if (!Array.isArray(value.notes)) return null
      const notes = []
      for (const raw of value.notes) {
        if (raw === null || typeof raw !== 'object') continue
        if (!Number.isInteger(raw.line) || raw.line <= 0) continue
        const rawText = asText(raw.text).trim()
        const text = rawText === '' ? asText(raw.explanation).trim() : rawText
        if (text === '') continue
        notes.push({ line: raw.line, text })
      }
      notes.sort((left, right) => left.line - right.line)
      return {
        lang: asText(value.lang).trim(),
        code: code.replace(/\r\n?/g, '\n'),
        notes,
      }
    }

    /** Three-column code walkthrough: line number, code line and its note. */
    function WalkthroughBlock(props) {
      const { walk } = props
      const lines = walk.code.split('\n')
      if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop()
      const noteMap = new Map()
      for (const note of walk.notes) {
        if (note.line > lines.length) continue
        const bucket = noteMap.get(note.line)
        if (bucket === undefined) noteMap.set(note.line, [note.text])
        else bucket.push(note.text)
      }
      const renderNoteTexts = (texts, keyPrefix) => texts.map((text, index) => h(React.Fragment, {
        key: keyPrefix + '-' + index,
      }, index > 0 ? h('br') : null, renderInlineMarkdown(text, keyPrefix + '-t' + index)))
      const wide = h('div', { className: 'dsh-cr-walk-wide' },
        h('div', { className: 'dsh-cr-walk-grid' }, lines.map((line, index) => {
          const lineNumber = index + 1
          const texts = noteMap.get(lineNumber)
          return h('div', { key: 'row' + index, className: 'dsh-cr-walk-row' },
            h('span', { className: 'dsh-cr-walk-no' }, String(lineNumber)),
            h('span', { className: 'dsh-cr-walk-code', title: line }, line === '' ? '\u00a0' : line),
            h('span', { className: 'dsh-cr-walk-note' },
              texts === undefined ? null : renderNoteTexts(texts, 'w' + index)))
        })))
      const narrow = h('div', { className: 'dsh-cr-walk-narrow' },
        h('pre', { className: 'dsh-cr-pre' }, h('code', null, walk.code)),
        walk.notes.length === 0
          ? null
          : h('ol', { className: 'dsh-cr-walk-list' }, walk.notes.map((note, index) => h('li', {
            key: 'note' + index,
            className: 'dsh-cr-walk-list-item',
          },
          h('span', { className: 'dsh-cr-walk-ref' }, String(note.line) + ' · '),
          renderInlineMarkdown(note.text, 'wn' + index)))))
      return h('section', { className: 'dsh-cr-walk' }, wide, narrow)
    }

    function renderMarkdownBlocks(blocks, options) {
      const settings = options === undefined ? {} : options
      const headingPrefix = settings.headingPrefix
      let headingOrdinal = 0
      return blocks.map((block, index) => {
        const key = 'blk' + index
        if (block.kind === 'math') {
          return h('div', { key, className: 'dsh-cr-math-block' },
            h(MathSpan, { tex: block.tex, displayMode: true, raw: '$$' + block.tex + '$$' }))
        }
        if (block.kind === 'heading') {
          const tag = 'h' + Math.min(6, Math.max(1, block.level))
          headingOrdinal += 1
          const id = headingPrefix === undefined || headingPrefix === null
            ? undefined
            : headingPrefix + '-' + headingOrdinal
          return h(tag, { key, id, className: 'dsh-cr-heading' }, renderInlineMarkdown(block.text, key))
        }
        if (block.kind === 'code') {
          if (block.language === 'walkthrough') {
            const walk = parseWalkthrough(block.text)
            if (walk !== null) {
              return h(WalkthroughBlock, { key, walk })
            }
          }
          if (block.language === 'quiz') {
            const quiz = parseQuizBlock(block.text)
            if (quiz !== null) {
              return h(QuizCard, {
                key,
                quiz,
                t: settings.t,
                onSubmit: settings.onQuizSubmit,
              })
            }
          }
          return h('pre', { key, className: 'dsh-cr-pre' }, h('code', null, block.text))
        }
        if (block.kind === 'hr') return h('hr', { key, className: 'dsh-cr-hr' })
        if (block.kind === 'quote') {
          return h('blockquote', { key, className: 'dsh-cr-quote' },
            h('p', null, renderMarkdownLines(block.text, key)))
        }
        if (block.kind === 'table') {
          return h('div', { key, className: 'dsh-cr-table-wrap' },
            h('table', { className: 'dsh-cr-table' },
              h('thead', null, h('tr', null, block.header.map((cell, cellIndex) => h('th', {
                key: 'h' + cellIndex,
              }, renderInlineMarkdown(cell, key + 'h' + cellIndex))))),
              h('tbody', null, block.rows.map((row, rowIndex) => h('tr', { key: 'r' + rowIndex },
                row.map((cell, cellIndex) => h('td', { key: 'c' + cellIndex },
                  renderInlineMarkdown(cell, key + 'r' + rowIndex + 'c' + cellIndex))))))))
        }
        if (block.kind === 'list') {
          const tag = block.ordered ? 'ol' : 'ul'
          return h(tag, { key, className: 'dsh-cr-list' }, block.items.map((item, itemIndex) => h('li', {
            key: 'i' + itemIndex,
          }, renderMarkdownLines(item, key + 'i' + itemIndex))))
        }
        return h('p', { key, className: 'dsh-cr-p' }, renderMarkdownLines(block.text, key))
      })
    }

    function MarkdownView(props) {
      const blocks = useMemo(() => parseMarkdown(props.text), [props.text])
      return h('div', { className: 'dsh-cr-md' }, renderMarkdownBlocks(blocks, {
        headingPrefix: props.headingPrefix,
        t: props.t,
        onQuizSubmit: props.onQuizSubmit,
      }))
    }

    function ClassroomMessage(props) {
      const { message, teacher, messageIndex, t, onQuizSubmit } = props
      const headingPrefix = 'cr-h-' + (messageIndex === undefined ? 0 : messageIndex)
      if (message.role === 'user') {
        return h('div', { className: 'dsh-cr-row dsh-cr-row--user' },
          h('div', { className: 'dsh-cr-bubble' },
            h(MarkdownView, { text: message.text, headingPrefix, t, onQuizSubmit })))
      }
      return h('div', { className: 'dsh-cr-row dsh-cr-row--teacher' },
        h(TeacherAvatar, { teacher, variant: 'classroom' }),
        h('div', { className: 'dsh-cr-prose' },
          h(MarkdownView, { text: message.text, headingPrefix, t, onQuizSubmit }),
          message.streaming === true ? h('span', { className: 'dsh-cr-caret', 'aria-hidden': 'true' }) : null))
    }

    function ClassroomPage(props) {
      const { classroom, teacher, notice, t, actions } = props
      const [draft, setDraft] = useState('')
      const [activeHeading, setActiveHeading] = useState(null)
      const [wideViewport, setWideViewport] = useState(() => {
        if (typeof window === 'undefined' || window === null || typeof window.innerWidth !== 'number') return true
        return window.innerWidth > 1180
      })
      const streamRef = useRef(null)
      useEffect(() => {
        ensureKatexStylesheet()
      }, [])
      useEffect(() => {
        if (typeof window === 'undefined' || window === null || typeof window.addEventListener !== 'function') return undefined
        const onResize = () => {
          setWideViewport(typeof window.innerWidth === 'number' ? window.innerWidth > 1180 : true)
        }
        window.addEventListener('resize', onResize)
        return () => window.removeEventListener('resize', onResize)
      }, [])
      const messages = asArray(classroom.messages)
      const outline = useMemo(() => deriveOutline(messages), [messages])
      const outlineGroups = useMemo(() => {
        const groups = []
        for (const item of outline.items) {
          const current = groups.length === 0 ? null : groups[groups.length - 1]
          if (current === null || current.messageIndex !== item.messageIndex) {
            groups.push({ messageIndex: item.messageIndex, items: [item] })
          } else {
            current.items.push(item)
          }
        }
        return groups
      }, [outline])
      const last = messages.length === 0 ? null : messages[messages.length - 1]
      const signature = messages.length + ':' + (last === null ? 0 : last.text.length) + ':' + (classroom.running === true ? '1' : '0')
      useEffect(() => {
        const element = streamRef.current
        if (element === null || element === undefined) return
        element.scrollTop = element.scrollHeight
      }, [signature])
      useEffect(() => {
        if (typeof IntersectionObserver !== 'function') return undefined
        const root = streamRef.current
        if (root === null || root === undefined || typeof root.querySelectorAll !== 'function') return undefined
        const headings = Array.from(root.querySelectorAll('[id^="cr-h-"]'))
        if (headings.length === 0) return undefined
        const visible = new Map()
        const observer = new IntersectionObserver((entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) visible.set(entry.target.id, entry.boundingClientRect === undefined ? 0 : entry.boundingClientRect.top)
            else visible.delete(entry.target.id)
          }
          let next = null
          let top = Infinity
          for (const [id, position] of visible) {
            if (position < top) {
              top = position
              next = id
            }
          }
          if (next !== null) setActiveHeading(next)
        }, { root, rootMargin: '0px 0px -70% 0px', threshold: 0 })
        for (const heading of headings) observer.observe(heading)
        return () => observer.disconnect()
      }, [signature, outline.items.length])
      const send = () => {
        const text = draft.trim()
        if (text === '' || classroom.running === true || classroom.busy === true) return
        setDraft('')
        void actions.sendClassroom(text)
      }
      const teacherName = teacher === null || teacher === undefined ? '' : teacher.name
      const course = teacher === null || teacher === undefined ? '' : (teacher.course.trim() || teacher.name)
      const onKeyDown = (event) => {
        if (event.key !== 'Enter' || event.shiftKey === true) return
        const native = event.nativeEvent
        if (native !== undefined && native !== null && native.isComposing === true) return
        event.preventDefault()
        send()
      }
      const noticeNode = notice === null || notice === undefined
        ? null
        : h('div', { className: 'dsh-lb-notice', role: 'status' },
          h('span', null, t(notice.key, notice.params === undefined ? {} : notice.params)),
          h(IconButton, { glyph: 'close', title: t('noticeDismiss'), onClick: actions.dismissNotice }))
      let body
      if (classroom.status === 'error') {
        body = h('div', { className: 'dsh-cr-empty' },
          h('p', { className: 'dsh-cr-empty-title' }, t('crError', {
            message: classroom.error === null || classroom.error === undefined ? '' : classroom.error,
          })),
          h('button', {
            type: 'button',
            className: 'dsh-cr-start',
            onClick: () => actions.closeClassroom(),
          }, '← ' + t('crBack')))
      } else if (classroom.status === 'opening') {
        body = h('p', { className: 'dsh-cr-open' }, t('crOpening'))
      } else if (messages.length === 0) {
        body = classroom.busy === true
          ? h('p', { className: 'dsh-cr-open' }, t('crStarting'))
          : h('div', { className: 'dsh-cr-empty' },
            h('p', { className: 'dsh-cr-empty-title' }, t('crEmptyTitle', { teacher: teacherName, unit: classroom.unitTitle })),
            h('p', { className: 'dsh-cr-empty-hint' }, t('crEmptyHint')),
            h('button', {
              type: 'button',
              className: 'dsh-cr-start',
              onClick: () => { void actions.startClassroomLesson() },
            }, t('crStart')))
      } else {
        body = messages.map((message, index) => h(ClassroomMessage, {
          key: message.id,
          message,
          messageIndex: index,
          teacher,
          t,
          onQuizSubmit: (text) => actions.sendClassroom(text),
        }))
      }
      const running = classroom.running === true
      const composerColumn = h('div', { className: 'dsh-cr-column' },
        h('div', { className: 'dsh-cr-composer' },
          h('textarea', {
            className: 'dsh-cr-textarea',
            value: draft,
            rows: 2,
            placeholder: t('crPlaceholder'),
            'aria-label': t('crPlaceholder'),
            onChange: (event) => setDraft(event.target.value),
            onKeyDown,
          }),
          h('div', { className: 'dsh-cr-composer-foot' },
            h('span', { className: 'dsh-cr-hint' }, t('crSendHint')),
            running
              ? h('button', {
                type: 'button',
                className: 'dsh-cr-send dsh-cr-send--stop',
                onClick: () => { void actions.stopClassroom() },
              }, t('crStop'))
              : h('button', {
                type: 'button',
                className: 'dsh-cr-send',
                disabled: draft.trim() === '' || classroom.busy === true,
                onClick: send,
              }, t('crSend')))))
      const composer = classroom.status !== 'ready'
        ? null
        : h('div', { className: 'dsh-cr-composer-wrap' },
          h('div', { className: 'dsh-cr-composer-body' },
            composerColumn,
            outline.items.length > 0 && wideViewport
              ? h('div', { className: 'dsh-cr-outline-spacer', 'aria-hidden': 'true' })
              : null))
      return h('section', { className: 'dsh-lb-classroom', 'aria-label': t('crTitle') },
        h('header', { className: 'dsh-cr-head' },
          h('button', {
            type: 'button',
            className: 'dsh-cr-back',
            onClick: () => actions.closeClassroom(),
          }, '← ' + t('crBack')),
          h('div', { className: 'dsh-cr-teacher' },
            h(TeacherAvatar, { teacher, variant: 'classroom' }),
            h('div', { className: 'dsh-cr-teacher-text' },
              h('span', { className: 'dsh-cr-course' }, course),
              h('span', { className: 'dsh-cr-unit' }, classroom.unitTitle === '全章' ? classroom.chapterTitle : classroom.chapterTitle + ' · ' + classroom.unitTitle)))),
        h('div', { className: 'dsh-cr-body' },
          h('div', { className: 'dsh-cr-stream', ref: streamRef },
            h('div', { className: 'dsh-cr-column' },
              noticeNode,
              body)),
          outline.items.length === 0
            ? null
            : h('aside', { className: 'dsh-cr-outline', 'aria-label': t('crOutline') },
              h('p', { className: 'dsh-cr-outline-title' }, t('crOutline')),
              h('nav', { className: 'dsh-cr-outline-list' }, outlineGroups.map((group) => h('div', {
                key: 'group-' + group.messageIndex,
                className: 'dsh-cr-outline-group' + (group === outlineGroups[0] ? '' : ' dsh-cr-outline-group--next'),
              }, group.items.map((item) => h('button', {
                key: item.id,
                type: 'button',
                className: 'dsh-cr-outline-item' + (item.id === activeHeading ? ' dsh-cr-outline-item--active' : ''),
                style: { paddingLeft: ((item.level - 1) * 12) + 'px' },
                onClick: () => {
                  setActiveHeading(item.id)
                  scrollToHeading(item.id)
                },
              }, item.text))))),
              outline.hidden > 0
                ? h('p', { className: 'dsh-cr-outline-more' }, t('crOutlineMore', { count: outline.hidden }))
                : null)),
        composer)
    }

    // ------------------------------------------------------------------
    // Main page
    // ------------------------------------------------------------------

    function LearningPage(props) {
      const { t, actions } = props
      const snapshot = props.useSnapshot()
      const [dialog, setDialog] = useState(null)
      const [addendumOpen, setAddendumOpen] = useState(false)
      const [newSessionChapterId, setNewSessionChapterId] = useState(null)

      const roster = snapshot.roster
      const teachers = asArray(roster.teachers)
      const teacher = findTeacher(roster, roster.selectedTeacherId)
      const teacherId = teacher === null ? null : teacher.id
      const archive = teacherId === null ? null : (snapshot.archives[teacherId] === undefined ? emptyArchive(teacher) : snapshot.archives[teacherId])
      const info = teacherId === null ? undefined : snapshot.archiveInfo[teacherId]
      const notes = teacherId === null ? undefined : snapshot.notes[teacherId]
      const library = teacherId === null ? undefined : snapshot.library[teacherId]
      const notice = snapshot.notice

      const closeDialog = () => setDialog(null)
      const openConfirm = (title, body, run, confirmLabel) => setDialog({ kind: 'confirm', title, body, run, confirmLabel })

      const unitOptions = useMemo(() => {
        if (teacher === null) return []
        return allUnits(archive).map((row) => ({
          id: row.unit.id,
          label: row.chapter.title + ' · ' + row.unit.title,
        }))
      }, [teacher, archive])

      const readNote = (id, file) => actions.readNote(id, file)

      const dialogNode = renderDialog({
        dialog,
        teacher,
        archive,
        t,
        actions,
        setDialog,
        closeDialog,
        unitOptions,
        readNote,
      })

      const listHead = h('div', { className: 'dsh-lb-list-head' },
        h('h1', null, t('title')),
        h('div', { className: 'dsh-lb-list-actions' },
          h(Button, {
            size: 'sm',
            onClick: () => setDialog({ kind: 'persona' }),
          }, t('personaButton')),
          h(Button, {
            variant: 'primary',
            size: 'sm',
            glyph: 'plus',
            onClick: () => setDialog({ kind: 'teacherCreate' }),
          }, t('newTeacher'))))

      const listBody = teachers.length === 0
        ? h(Empty, { title: t('listEmptyTitle'), hint: t('listEmptyHint') })
        : h('ul', { className: 'dsh-lb-rows', 'aria-label': t('listLabel') }, teachers.map((row) => h(TeacherRow, {
          key: row.id,
          teacher: row,
          archive: snapshot.archives[row.id],
          selected: row.id === teacherId,
          t,
          onSelect: actions.selectTeacher,
        })))

      const noticeNode = notice === null
        ? null
        : h('div', { className: 'dsh-lb-notice', role: 'status' },
          h('span', null, t(notice.key, notice.params === undefined ? {} : notice.params)),
          h(IconButton, { glyph: 'close', title: t('noticeDismiss'), onClick: actions.dismissNotice }))

      let detailBody
      if (snapshot.phase === 'loading') {
        detailBody = h('div', { className: 'dsh-lb-detail-empty' },
          h('p', { className: 'dsh-lb-empty-hint' }, t('loading')))
      } else if (teacher === null) {
        detailBody = h('div', { className: 'dsh-lb-detail-empty' },
          h(Empty, { title: t('detailEmptyTitle'), hint: t('detailEmptyHint') }))
      } else {
        detailBody = h(React.Fragment, null,
          h('header', { className: 'dsh-lb-head' },
            h(TeacherAvatar, { teacher, variant: 'detail' }),
            h('div', { className: 'dsh-lb-head-text' },
              h('h2', null, teacher.course.trim() === '' ? TEACHER_NAME : teacher.course),
              h('p', { className: 'dsh-lb-head-meta' },
                t('metaLine', {
                  points: asArray(archive.points).length,
                  units: allUnits(archive).length,
                })),
              h('p', { className: 'dsh-lb-head-path' },
                t('workspaceLabel') + '：' + (teacher.workspace.trim() === '' ? '—' : teacher.workspace)),
              info === undefined || info.directory === null ? null : h('p', { className: 'dsh-lb-head-path' },
                t('archiveLabel') + '：' + info.directory)),
            h('div', { className: 'dsh-lb-head-actions' },
              h(Button, { glyph: 'play', onClick: () => actions.exportCard(teacher.id) }, t('actionExport')),
              h(Button, { glyph: 'folder', onClick: () => actions.openWorkspace(teacher.id) }, t('actionLibrary')),
              h(Button, { glyph: 'edit', onClick: () => setDialog({ kind: 'teacherEdit' }) }, t('actionEdit')),
              h(IconButton, {
                glyph: 'trash',
                title: t('formDelete'),
                onClick: () => openConfirm(
                  t('confirmDeleteTeacherTitle'),
                  t('confirmDeleteTeacherBody', { name: teacher.course.trim() === '' ? TEACHER_NAME : teacher.course }),
                  () => actions.deleteTeacher(teacher.id),
                ),
              }))),
          h(InProgressBlock, {
            teacher,
            archive,
            t,
            onStart: actions.startChapter,
            onContinue: actions.continueChapter,
          }),
          h(MasteryBlock, { teacher, archive, t }),
          h('div', { className: 'dsh-lb-grid' },
            h(CurrentUnitBlock, {
              teacher,
              archive,
              t,
              actions: {
                addPoint: actions.addPoint,
                setPointLevel: actions.setPointLevel,
                deletePoint: actions.deletePoint,
              },
            }),
            h(WeakBlock, {
              teacher,
              archive,
              t,
              updates: snapshot.updates[teacherId],
              onSync: () => actions.syncUpdates(teacher.id),
              actions: {
                openWeakDialog: (weakId) => setDialog({ kind: 'weak', weakId }),
              },
            }),
            h(NotesBlock, {
              teacher,
              archive,
              notes,
              t,
              actions: {
                openNoteDialog: (file) => setDialog({ kind: 'note', file }),
                deleteNote: actions.deleteNote,
                refreshNotes: actions.refreshNotes,
                confirmDeleteNote: (file, title) => openConfirm(
                  t('confirmDeleteNoteTitle'),
                  t('confirmDeleteNoteBody', { name: title }),
                  () => actions.deleteNote(teacher.id, file),
                ),
              },
            })),
          h('div', { className: 'dsh-lb-addendum' },
            h(Card, {
              title: t('addendumTitle'),
              extra: asText(teacher.addendum).trim() === ''
                ? undefined
                : h('button', {
                  type: 'button',
                  className: 'dsh-lb-addendum-toggle',
                  onClick: () => setAddendumOpen((open) => !open),
                }, addendumOpen ? '收起' : '展开'),
            },
            asText(teacher.addendum).trim() === ''
              ? h('button', {
                type: 'button',
                className: 'dsh-lb-addendum-empty',
                onClick: () => setDialog({ kind: 'teacherEdit' }),
              }, t('addendumEmpty'))
              : h('p', {
                className: 'dsh-lb-addendum-text' + (addendumOpen ? '' : ' dsh-lb-addendum-text--clamped'),
              }, teacher.addendum))),
          h(ChaptersBlock, {
            teacher,
            archive,
            t,
            newSessionChapterId,
            actions: {
              openChapterDialog: (chapterId) => setDialog({ kind: 'chapter', chapterId: chapterId === undefined ? null : chapterId }),
              startChapter: (chapterId, mode) => actions.startChapter(teacher.id, chapterId, mode),
              continueChapter: (chapterId) => actions.continueChapter(teacher.id, chapterId),
              continueUnit: actions.continueUnit,
              newSession: (chapterId) => {
                const chapter = findChapterIn(archive, chapterId)
                if (chapter === null) return
                openConfirm(
                  t('confirmNewSessionTitle'),
                  t('confirmNewSessionBody', { name: chapter.title }),
                  () => {
                    setNewSessionChapterId(chapterId)
                    void actions.newSessionForChapter(teacher.id, chapterId)
                      .catch((error) => console.error('learning: new session action failed', error))
                      .finally(() => setNewSessionChapterId(null))
                  },
                  t('newSessionConfirmAction'),
                )
              },
              confirmDeleteChapter: (chapterId) => {
                const chapter = findChapterIn(archive, chapterId)
                if (chapter === null) return
                openConfirm(
                  t('confirmDeleteChapterTitle'),
                  t('confirmDeleteChapterBody', { name: chapter.title }),
                  () => actions.deleteChapter(teacher.id, chapterId),
                )
              },
            },
          }),
          h('div', { className: 'dsh-lb-library' },
            h(LibraryBlock, { teacher, t, library, onRefresh: actions.refreshLibrary })))
      }

      const classroom = snapshot.classroom
      if (classroom !== null && classroom !== undefined) {
        return h(ClassroomPage, {
          classroom,
          teacher: findTeacher(roster, classroom.teacherId),
          notice,
          t,
          actions,
        })
      }

      return h('section', { className: 'dsh-lb-page', 'aria-label': t('title') },
        h('aside', { className: 'dsh-lb-list' },
          listHead,
          h('div', { className: 'dsh-lb-list-scroll' }, listBody)),
        h('div', { className: 'dsh-lb-detail' },
          h('div', { className: 'dsh-lb-detail-scroll' },
            h('div', { className: 'dsh-lb-detail-inner' },
              noticeNode,
              detailBody))),
        dialogNode)
    }

    // ------------------------------------------------------------------
    // Sidebar icon
    // ------------------------------------------------------------------

    function LearningIcon(props) {
      const size = typeof props.size === 'number' && props.size > 0 ? props.size : 18
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 20 20',
        fill: 'none',
        'aria-hidden': 'true',
        style: { display: 'block' },
      },
      h('path', {
        d: 'M10 4.1C7.7 2.9 5.3 2.5 2.7 3.1v11c2.6-.6 5-.2 7.3 1 2.3-1.2 4.7-1.6 7.3-1v-11C14.7 2.5 12.3 2.9 10 4.1Z',
        stroke: 'currentColor',
        strokeWidth: 1.5,
        strokeLinejoin: 'round',
      }),
      h('path', { d: 'M10 4.1v11', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }),
      h('path', {
        d: 'M4.6 6.2c1.4 0 2.6.2 3.7.6M4.6 9c1.4 0 2.6.2 3.7.6',
        stroke: 'currentColor',
        strokeWidth: 1.3,
        strokeLinecap: 'round',
      }))
    }

    // ------------------------------------------------------------------
    // Styles (theme tokens only; the course accent is set inline)
    // ------------------------------------------------------------------

    const STYLES = [
      '.dsh-lb-page{display:flex;width:100%;height:100%;min-width:0;min-height:0;overflow:hidden;color:var(--dsw-alias-label-primary);background:transparent;font-size:14px;line-height:1.6;}',
      '.dsh-lb-list{display:flex;flex:none;flex-direction:column;width:300px;min-height:0;border-right:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-lb-list-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:28px 14px 12px 16px;}',
      '.dsh-lb-list-actions{display:flex;align-items:center;gap:8px;}',
      '.dsh-lb-list-head h1{margin:0;font-size:20px;line-height:28px;font-weight:500;}',
      '.dsh-lb-list-scroll{flex:1;min-height:0;overflow:auto;padding:0 8px 16px;}',
      '.dsh-lb-rows{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px;}',
      '.dsh-lb-row{display:grid;grid-template-columns:28px minmax(0,1fr) auto;grid-template-rows:auto auto;column-gap:10px;width:100%;box-sizing:border-box;padding:9px 10px 11px;border:1px solid transparent;border-radius:12px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;}',
      '.dsh-lb-row:hover{background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);}',
      '.dsh-lb-row[aria-current="true"]{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l2);}',
      '.dsh-lb-avatar{display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;color:#fff;font-size:12px;font-weight:600;line-height:1;flex:none;overflow:hidden;}',
      '.dsh-lb-avatar--lg{width:44px;height:44px;font-size:17px;}',
      '.dsh-lb-avatar--image{background:transparent;}',
      '.dsh-lb-avatar-img{width:100%;height:100%;object-fit:cover;border-radius:50%;display:block;}',
      '.dsh-lb-avatar-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}',
      '.dsh-lb-field-error{font-size:12px;line-height:18px;color:var(--dsw-alias-state-error-primary);}',
      '.dsh-lb-row-main{display:flex;flex-direction:column;min-width:0;grid-row:1;}',
      '.dsh-lb-row-course{font-size:13px;line-height:20px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-row-teacher{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-row-time{font-size:11px;line-height:18px;color:var(--dsw-alias-label-secondary);white-space:nowrap;}',
      '.dsh-lb-row-bar{grid-column:2 / span 2;margin-top:6px;}',
      '.dsh-lb-bar{display:flex;gap:2px;width:100%;height:8px;border-radius:4px;background:var(--dsw-alias-bg-layer-2);overflow:hidden;}',
      '.dsh-lb-bar--mini{height:4px;border-radius:2px;}',
      '.dsh-lb-segment{display:block;min-width:3px;height:100%;}',
      '.dsh-lb-detail{display:flex;flex:1;flex-direction:column;min-width:0;min-height:0;}',
      '.dsh-lb-detail-scroll{flex:1;min-height:0;overflow:auto;scrollbar-gutter:stable;}',
      '.dsh-lb-detail-inner{display:flex;flex-direction:column;gap:14px;box-sizing:border-box;max-width:1040px;margin:0 auto;padding:28px clamp(20px,3vw,36px) 48px;}',
      '.dsh-lb-detail-empty{padding-top:56px;}',
      '.dsh-lb-head{display:flex;align-items:flex-start;gap:14px;flex-wrap:wrap;}',
      '.dsh-lb-head-text{flex:1 1 240px;min-width:0;}',
      '.dsh-lb-head-text h2{margin:0;font-size:18px;line-height:26px;font-weight:600;}',
      '.dsh-lb-head-meta{margin:2px 0 0;font-size:12px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-head-path{margin:2px 0 0;font-size:11px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-head-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}',
      '.dsh-lb-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:28px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:1;white-space:nowrap;cursor:pointer;}',
      '.dsh-lb-btn:hover{background:var(--dsw-alias-bg-layer-2);}',
      '.dsh-lb-btn:disabled{opacity:.45;cursor:default;}',
      '.dsh-lb-btn--sm{height:24px;padding:0 8px;font-size:11px;gap:4px;}',
      '.dsh-lb-btn--primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,#fff);}',
      '.dsh-lb-btn--primary:hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 86%,#000);}',
      '.dsh-lb-btn--ghost{background:transparent;border-color:transparent;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-btn--danger{color:var(--dsw-alias-state-error-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,transparent);background:transparent;}',
      '.dsh-lb-iconbtn{display:inline-flex;align-items:center;justify-content:center;flex:none;width:24px;height:24px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;}',
      '.dsh-lb-iconbtn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-iconbtn:disabled{opacity:.45;cursor:default;}',
      '.dsh-lb-iconbtn:disabled:hover{background:transparent;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-row:focus-visible,.dsh-lb-btn:focus-visible,.dsh-lb-iconbtn:focus-visible,.dsh-lb-choice:focus-visible,.dsh-lb-level:focus-visible,.dsh-lb-note:focus-visible,.dsh-lb-root-toggle:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px;}',
      '.dsh-lb-card{display:flex;flex-direction:column;gap:10px;min-width:0;box-sizing:border-box;padding:14px 16px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);}',
      '.dsh-lb-card-head{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:24px;}',
      '.dsh-lb-card-head h3{margin:0;font-size:12px;line-height:20px;font-weight:600;letter-spacing:.02em;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-card-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end;}',
      '.dsh-lb-card-note{font-size:12px;color:var(--dsw-alias-label-secondary);white-space:nowrap;}',
      '.dsh-lb-progress{gap:12px;}',
      '.dsh-lb-active-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px;}',
      '.dsh-lb-active{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-base);}',
      '.dsh-lb-active-main{display:flex;flex-direction:column;gap:4px;min-width:0;}',
      '.dsh-lb-active-title{font-size:14px;line-height:22px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-progress-empty{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:10px 14px;border:1px dashed var(--dsw-alias-border-l2);border-radius:12px;}',
      '.dsh-lb-progress-text{min-width:0;}',
      '.dsh-lb-progress-title{margin:0;font-size:14px;line-height:22px;font-weight:500;}',
      '.dsh-lb-tags{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-tag{display:inline-flex;align-items:center;height:18px;padding:0 7px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-tag--qtype{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 40%,transparent);color:var(--dsw-alias-state-warn-primary);}',
      '.dsh-lb-status{display:inline-flex;align-items:center;font-size:12px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-dot{width:6px;height:6px;margin-right:5px;border-radius:50%;background:var(--dsw-alias-state-idle-primary);}',
      '.dsh-lb-status--active .dsh-lb-dot{background:var(--dsw-alias-brand-primary);}',
      '.dsh-lb-status--warn .dsh-lb-dot{background:var(--dsw-alias-state-warn-primary);}',
      '.dsh-lb-status--success .dsh-lb-dot{background:var(--dsw-alias-state-success-primary);}',
      '.dsh-lb-muted{font-size:12px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-clip{max-width:34ch;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-legend{list-style:none;display:flex;flex-wrap:wrap;gap:6px 18px;margin:0;padding:0;font-size:12px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-legend li{display:inline-flex;align-items:center;gap:6px;}',
      '.dsh-lb-legend-dot{width:8px;height:8px;border-radius:2px;}',
      '.dsh-lb-legend-count{color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;}',
      '.dsh-lb-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:12px;align-items:start;}',
      '.dsh-lb-addendum{margin-top:12px;}',
      '.dsh-lb-addendum-empty{display:block;width:100%;padding:8px 0;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;line-height:1.6;text-align:left;cursor:pointer;}',
      '.dsh-lb-addendum-empty:hover{color:var(--dsw-alias-brand-primary);}',
      '.dsh-lb-addendum-text{margin:0;white-space:pre-wrap;font-size:14px;line-height:1.7;color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-items{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;}',
      '.dsh-lb-items--tight{gap:3px;}',
      '.dsh-lb-item{display:flex;align-items:flex-start;gap:8px;justify-content:space-between;padding:6px 0;border-top:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-lb-item:first-child{border-top:0;}',
      '.dsh-lb-item-main{font-size:13px;line-height:20px;min-width:0;overflow:hidden;text-overflow:ellipsis;}',
      '.dsh-lb-item-col{display:flex;flex:1;flex-direction:column;gap:2px;min-width:0;}',
      '.dsh-lb-levels{display:flex;flex-wrap:wrap;gap:4px;flex:none;}',
      '.dsh-lb-level{height:20px;padding:0 7px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:18px;white-space:nowrap;cursor:pointer;}',
      '.dsh-lb-level:hover{border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-level[aria-pressed="true"]{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-inline-add{display:flex;align-items:center;gap:8px;}',
      '.dsh-lb-current{display:flex;flex-direction:column;gap:4px;}',
      '.dsh-lb-current-title{font-size:14px;line-height:22px;font-weight:500;}',
      '.dsh-lb-kv{display:flex;gap:8px;font-size:12px;line-height:18px;}',
      '.dsh-lb-kv-key{flex:none;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-kv-value{min-width:0;overflow:hidden;text-overflow:ellipsis;}',
      '.dsh-lb-file{display:flex;align-items:center;gap:8px;font-size:12px;line-height:20px;color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-file > svg{flex:none;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-file-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-path{margin:0;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-root-groups{display:flex;flex-direction:column;gap:12px;}',
      '.dsh-lb-root-group{display:flex;flex-direction:column;gap:4px;min-width:0;}',
      '.dsh-lb-root-group + .dsh-lb-root-group{padding-top:12px;border-top:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-lb-root-head{display:flex;align-items:center;gap:8px;min-width:0;}',
      '.dsh-lb-root-toggle{display:inline-flex;align-items:center;gap:4px;min-width:0;padding:0;border:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:20px;font-weight:600;cursor:pointer;}',
      '.dsh-lb-root-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-chevron{transition:transform .12s ease;}',
      '.dsh-lb-chevron--open{transform:rotate(90deg);}',
      '.dsh-lb-note{display:flex;flex:1;flex-direction:column;gap:2px;min-width:0;padding:0;border:0;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;}',
      '.dsh-lb-note:hover .dsh-lb-item-main{color:var(--dsw-alias-brand-primary);}',
      '.dsh-lb-note-mode{display:inline-flex;align-items:center;align-self:flex-start;gap:2px;padding:2px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-2);}',
      '.dsh-lb-note-mode-btn{min-width:48px;padding:3px 10px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:18px;cursor:pointer;}',
      '.dsh-lb-note-mode-btn.is-active{background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-note-mode-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px;}',
      '.dsh-lb-note-preview{width:100%;max-height:60vh;overflow:auto;box-sizing:border-box;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);}',
      '.dsh-lb-note-preview .dsh-lb-empty-hint{margin:0;}',
      '.dsh-lb-chapters{display:flex;flex-direction:column;gap:14px;}',
      '.dsh-lb-chapter{display:flex;flex-direction:column;gap:8px;}',
      '.dsh-lb-chapter + .dsh-lb-chapter{padding-top:14px;border-top:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-lb-chapter-head{display:flex;align-items:flex-start;gap:8px;flex-wrap:wrap;}',
      '.dsh-lb-chapter-head h4{flex:1 1 auto;min-width:0;margin:0;font-size:13px;line-height:20px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-chapter-main{display:flex;flex-direction:column;gap:4px;min-width:0;flex:1 1 auto;}',
      '.dsh-lb-chapter-actions{display:flex;align-items:center;gap:6px;flex:none;flex-wrap:wrap;justify-content:flex-end;}',
      '.dsh-lb-chapter-more{align-self:flex-start;border:0;background:transparent;padding:0;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;line-height:1.5;text-align:left;cursor:pointer;}',
      '.dsh-lb-chapter-more:hover{color:var(--dsw-alias-brand-primary);}',
      '.dsh-lb-chapter-range{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary);white-space:pre-wrap;}',
      '.dsh-lb-units{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;}',
      '.dsh-lb-units--legacy{padding-left:10px;border-left:2px solid var(--dsw-alias-border-l1);}',
      '.dsh-lb-unit{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-base);}',
      '.dsh-lb-unit-main{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1 1 auto;}',
      '.dsh-lb-unit-title{font-size:13px;line-height:20px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-unit-actions{display:flex;align-items:center;gap:6px;flex:none;flex-wrap:wrap;justify-content:flex-end;}',
      '.dsh-lb-empty{display:flex;flex-direction:column;align-items:flex-start;gap:6px;padding:10px 0;}',
      '.dsh-lb-empty-title{margin:0;font-size:13px;line-height:20px;font-weight:500;}',
      '.dsh-lb-empty-hint{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-notice{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-2);font-size:13px;line-height:20px;}',
      '.dsh-lb-overlay{position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(0,0,0,.36);}',
      '.dsh-lb-crop-overlay{z-index:90;}',
      '.dsh-lb-crop-dialog{width:min(430px,100%);}',
      '.dsh-lb-crop-body{display:flex;flex-direction:column;align-items:center;gap:12px;padding:16px;overflow:auto;}',
      '.dsh-lb-crop-stage{position:relative;flex:none;overflow:hidden;border-radius:12px;background:var(--dsw-alias-bg-layer-2);touch-action:none;cursor:grab;user-select:none;}',
      '.dsh-lb-crop-stage.is-dragging{cursor:grabbing;}',
      '.dsh-lb-crop-img{position:absolute;left:0;top:0;max-width:none;max-height:none;pointer-events:none;user-select:none;}',
      '.dsh-lb-crop-mask{position:absolute;inset:0;border-radius:50%;border:1px solid rgba(255,255,255,.35);box-shadow:0 0 0 999px rgba(0,0,0,.55);pointer-events:none;}',
      '.dsh-lb-crop-controls{display:flex;align-items:center;gap:10px;width:100%;}',
      '.dsh-lb-crop-zoom-label{flex:none;font-size:12px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-crop-range{flex:1 1 auto;min-width:0;accent-color:var(--dsw-alias-brand-primary);}',
      '.dsh-lb-crop-hint{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary);text-align:center;}',
      '.dsh-lb-crop-error{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-state-error-primary);text-align:center;}',
      '.dsh-lb-dialog{display:flex;flex-direction:column;width:min(640px,100%);max-height:min(88vh,800px);border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);overflow:hidden;}',
      '.dsh-lb-dialog-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px;border-bottom:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-lb-dialog-head h2{margin:0;font-size:15px;line-height:22px;font-weight:600;}',
      '.dsh-lb-dialog-body{display:flex;flex-direction:column;gap:14px;padding:16px;overflow:auto;}',
      '.dsh-lb-dialog-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;border-top:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-lb-dialog-foot-start,.dsh-lb-dialog-foot-end{display:flex;align-items:center;gap:8px;}',
      '.dsh-lb-field{display:flex;flex-direction:column;gap:6px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-field-label{font-weight:500;}',
      '.dsh-lb-field-hint{color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-field-row{display:flex;align-items:center;gap:8px;}',
      '.dsh-lb-roots{display:flex;flex-direction:column;gap:6px;}',
      '.dsh-lb-root-row{display:grid;grid-template-columns:110px minmax(0,1fr) auto auto;gap:6px;align-items:center;}',
      '.dsh-lb-root-name{min-width:0;}',
      '.dsh-lb-input,.dsh-lb-select,.dsh-lb-textarea{width:100%;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;}',
      '.dsh-lb-input,.dsh-lb-select{height:32px;padding:0 10px;}',
      '.dsh-lb-textarea{padding:8px 10px;min-height:64px;resize:vertical;line-height:1.5;}',
      '.dsh-lb-textarea--tall{min-height:150px;}',
      '.dsh-lb-persona-count{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary);text-align:right;}',
      '.dsh-lb-persona-saved{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-state-success-primary);}',
      '.dsh-lb-input:focus,.dsh-lb-select:focus,.dsh-lb-textarea:focus{outline:none;border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary) 20%,transparent);}',
      '.dsh-lb-choices{display:flex;gap:6px;}',
      '.dsh-lb-choice{height:26px;padding:0 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer;}',
      '.dsh-lb-choice[aria-pressed="true"]{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-confirm-text{margin:0;font-size:13px;line-height:20px;}',
      '@media (max-width:900px){.dsh-lb-page{flex-direction:column;}.dsh-lb-list{width:100%;max-height:40%;border-right:0;border-bottom:1px solid var(--dsw-alias-border-l1);}.dsh-lb-list-head{padding-top:16px;}}',
      '@media (max-width:640px){.dsh-lb-unit{flex-wrap:wrap;}.dsh-lb-unit-actions{width:100%;justify-content:flex-start;}.dsh-lb-root-row{grid-template-columns:minmax(0,1fr) auto auto;}.dsh-lb-root-name{grid-column:1 / span 4;}}',
      '/* v2 */ .dsh-lb-page{flex-direction:column;background:transparent;} .dsh-lb-list{width:auto;flex:none;border-right:0;border-bottom:1px solid var(--dsw-alias-border-l1);} .dsh-lb-list-head{justify-content:flex-start;align-items:center;gap:14px;padding:18px 24px 10px;} .dsh-lb-list-head h1{font-size:18px;font-weight:600;letter-spacing:.01em;} .dsh-lb-list-scroll{overflow-x:auto;overflow-y:hidden;padding:0 20px 12px;} .dsh-lb-rows{flex-direction:row;gap:8px;align-items:stretch;} .dsh-lb-rows > li{flex:0 0 244px;min-width:0;} .dsh-lb-row{grid-template-columns:32px minmax(0,1fr) auto;align-items:center;padding:10px 12px;border-radius:12px;border:1px solid transparent;} .dsh-lb-row:hover{background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);} .dsh-lb-row[aria-current="true"]{background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);border-color:var(--dsw-alias-border-l2);} .dsh-lb-avatar{grid-column:1;grid-row:1 / span 2;width:32px;height:32px;font-size:13px;} .dsh-lb-avatar--lg{width:44px;height:44px;font-size:17px;} .dsh-lb-row-main{grid-column:2;grid-row:1;} .dsh-lb-row-course{font-size:13.5px;font-weight:600;} .dsh-lb-row-teacher{font-size:11.5px;} .dsh-lb-row-time{grid-column:3;grid-row:1;justify-self:end;font-size:11px;} .dsh-lb-row-bar{grid-column:2 / span 2;grid-row:2;margin-top:8px;} .dsh-lb-bar{height:8px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-border-l1) 70%,transparent);} .dsh-lb-bar--mini{height:3px;border-radius:999px;} .dsh-lb-segment{border-radius:999px;} .dsh-lb-detail-inner{max-width:1080px;gap:18px;padding:26px clamp(20px,3vw,34px) 56px;} .dsh-lb-head{gap:16px;align-items:center;} .dsh-lb-head-text h2{font-size:21px;line-height:28px;font-weight:650;letter-spacing:.01em;} .dsh-lb-head-meta{font-size:12.5px;margin-top:4px;} .dsh-lb-head-path{font-size:11.5px;opacity:.75;margin-top:4px;} .dsh-lb-head-path + .dsh-lb-head-path{display:none;} .dsh-lb-head-actions{gap:8px;} .dsh-lb-card{border-color:color-mix(in srgb,var(--dsw-alias-border-l1) 75%,transparent);background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);border-radius:14px;padding:16px 18px;gap:12px;} .dsh-lb-card-head h3{font-size:11.5px;font-weight:600;letter-spacing:.08em;color:var(--dsw-alias-label-secondary);} .dsh-lb-card-note{font-size:11.5px;} .dsh-lb-active-list{gap:0;} .dsh-lb-active{border:0;border-radius:0;background:transparent;padding:12px 0;} .dsh-lb-active + .dsh-lb-active{border-top:1px solid var(--dsw-alias-border-l1);} .dsh-lb-active-title{font-size:14.5px;font-weight:600;} .dsh-lb-tags{font-size:11.5px;gap:10px;} .dsh-lb-grid{display:block;column-count:2;column-gap:16px;} .dsh-lb-grid > .dsh-lb-card{break-inside:avoid;margin:0 0 16px;} .dsh-lb-grid > .dsh-lb-card:last-child{margin-bottom:0;} .dsh-lb-units{gap:0;} .dsh-lb-unit{border:0;border-radius:0;background:transparent;padding:10px 0;border-top:1px solid var(--dsw-alias-border-l1);} .dsh-lb-units > .dsh-lb-unit:first-child{border-top:0;} .dsh-lb-unit-title{font-size:13.5px;} .dsh-lb-chapter + .dsh-lb-chapter{padding-top:16px;margin-top:2px;} .dsh-lb-btn{height:30px;border-radius:9px;font-size:12.5px;background:transparent;border-color:color-mix(in srgb,var(--dsw-alias-border-l2) 75%,transparent);} .dsh-lb-btn:hover{background:var(--dsw-alias-bg-layer-2);} .dsh-lb-btn--sm{height:26px;font-size:12px;padding:0 9px;} .dsh-lb-btn--primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,#fff);} .dsh-lb-btn--primary:hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 88%,#000);} .dsh-lb-card > .dsh-lb-bar{max-width:560px;} .dsh-lb-levels{gap:4px;} .dsh-lb-level{height:22px;font-size:11px;opacity:.5;transition:opacity .12s ease;} .dsh-lb-level[aria-pressed="true"]{opacity:1;background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l2);} .dsh-lb-item:hover .dsh-lb-level,.dsh-lb-levels:focus-within .dsh-lb-level{opacity:1;} .dsh-lb-file{font-size:12px;padding:2px 0;} .dsh-lb-path{font-size:11px;opacity:.8;} @media (max-width:900px){ .dsh-lb-list{max-height:none;} .dsh-lb-grid{column-count:1;} .dsh-lb-detail-inner{padding-top:20px;} } @media (max-width:640px){ .dsh-lb-rows > li{flex-basis:200px;} }',
      '/* v2b */ .dsh-lb-root-toggle{cursor:pointer;} .dsh-lb-root-more{display:inline-flex;align-items:center;gap:4px;margin:2px 0 0;padding:2px 0;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;cursor:pointer;} .dsh-lb-root-more:hover{color:var(--dsw-alias-brand-primary);}',
      '/* classroom */ .dsh-lb-classroom{display:flex;flex-direction:column;width:100%;height:100%;min-width:0;min-height:0;overflow:hidden;background:transparent;color:var(--dsw-alias-label-primary);font-size:var(--dsw-font-markdown-base-font-size,1rem);line-height:1.9;}',
      '.dsh-cr-head{display:flex;align-items:center;gap:18px;flex:none;height:56px;min-height:56px;box-sizing:border-box;padding:0 clamp(16px,3vw,32px);border-bottom:1px solid var(--dsw-alias-border-l1);background:transparent;}',
      '.dsh-cr-back{display:inline-flex;align-items:center;height:28px;padding:0 10px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12.5px;line-height:1;white-space:nowrap;cursor:pointer;}',
      '.dsh-cr-back:hover{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);}',
      '.dsh-cr-teacher{display:flex;align-items:center;gap:10px;min-width:0;}',
      '.dsh-cr-avatar{display:flex;align-items:center;justify-content:center;flex:none;width:24px;height:24px;border-radius:50%;color:#fff;font-size:11px;font-weight:600;line-height:1;overflow:hidden;}',
      '.dsh-cr-teacher-text{display:flex;flex-direction:column;min-width:0;}',
      '.dsh-cr-course{font-size:13.5px;line-height:20px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-cr-unit{font-size:11.5px;line-height:16px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-cr-body{display:flex;flex:1;justify-content:flex-start;gap:20px;min-width:0;min-height:0;padding:0 32px;box-sizing:border-box;}',
      '.dsh-cr-outline{display:flex;flex:none;flex-direction:column;gap:2px;width:200px;box-sizing:border-box;align-self:flex-start;position:sticky;top:0;max-height:calc(100vh - 56px);overflow-y:auto;overscroll-behavior:contain;padding:28px 12px 24px 24px;}',
      '.dsh-cr-outline-title{margin:0 0 8px;font-size:11.5px;line-height:18px;font-weight:600;letter-spacing:.04em;color:var(--dsw-alias-label-secondary);}',
      '.dsh-cr-outline-list{display:flex;flex-direction:column;gap:1px;min-width:0;}',
      '.dsh-cr-outline-group{display:flex;flex-direction:column;gap:1px;min-width:0;}',
      '.dsh-cr-outline-group--next{margin-top:6px;border-top:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-cr-outline-item{position:relative;display:block;width:100%;box-sizing:border-box;padding:3px 8px 3px 0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;line-height:1.6;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer;}',
      '.dsh-cr-outline-item:hover{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);}',
      '.dsh-cr-outline-item--active{color:var(--dsw-alias-label-primary);}',
      '.dsh-cr-outline-item--active::before{content:"";position:absolute;right:0;top:3px;bottom:3px;width:2px;border-radius:1px;background:var(--dsw-alias-brand-primary);}',
      '.dsh-cr-outline-more{margin:6px 0 0;font-size:11.5px;line-height:1.5;color:var(--dsw-alias-label-secondary);}',
      '.dsh-cr-stream{flex:1 1 auto;max-width:1000px;min-width:0;min-height:0;overflow-y:auto;overflow-x:hidden;}',
      '.dsh-cr-column{width:100%;max-width:1000px;margin:0;padding:0 0 0 36px;box-sizing:border-box;}',
      '.dsh-cr-stream > .dsh-cr-column{display:flex;flex-direction:column;gap:28px;padding-top:28px;padding-bottom:36px;}',
      '.dsh-cr-open{margin:0;padding:40px 0;color:var(--dsw-alias-label-secondary);font-size:13px;}',
      '.dsh-cr-row{display:flex;gap:12px;min-width:0;}',
      '.dsh-cr-row--user{justify-content:flex-end;}',
      '.dsh-cr-row--teacher{position:relative;gap:0;}',
      '.dsh-cr-row--teacher > .dsh-cr-avatar{position:absolute;left:-36px;top:2px;}',
      '.dsh-cr-prose{flex:1;min-width:0;font-size:var(--dsw-font-markdown-base-font-size,1rem);line-height:1.9;overflow-wrap:anywhere;}',
      '.dsh-cr-bubble{max-width:78%;padding:10px 14px;border-radius:16px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,transparent);color:var(--dsw-alias-label-primary);font-size:var(--dsw-font-markdown-base-font-size,1rem);line-height:1.75;overflow-wrap:anywhere;}',
      '.dsh-cr-md > :first-child{margin-top:0;}',
      '.dsh-cr-md > :last-child{margin-bottom:0;}',
      '.dsh-cr-md p{margin:0 0 12px;}',
      '.dsh-cr-md h1,.dsh-cr-md h2,.dsh-cr-md h3,.dsh-cr-md h4,.dsh-cr-md h5,.dsh-cr-md h6{margin:22px 0 10px;font-weight:650;line-height:1.45;}',
      '.dsh-cr-md h1{font-size:var(--dsw-font-markdown-h1-font-size,1.375rem);} .dsh-cr-md h2{font-size:var(--dsw-font-markdown-h2-font-size,1.25rem);} .dsh-cr-md h3{font-size:var(--dsw-font-markdown-h3-font-size,1.125rem);}',
      '.dsh-cr-md h4,.dsh-cr-md h5,.dsh-cr-md h6{font-size:var(--dsw-font-markdown-h4-font-size,.9375rem);}',
      '.dsh-cr-md ul,.dsh-cr-md ol{margin:0 0 12px;padding-left:22px;}',
      '.dsh-cr-md li{margin:3px 0;}',
      '.dsh-cr-md li > p{margin:0;}',
      '.dsh-cr-md pre{margin:0 0 12px;max-width:100%;box-sizing:border-box;overflow-x:auto;padding:12px 14px;border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 5%,transparent);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px;line-height:1.7;color:var(--dsw-alias-label-primary);}',
      '.dsh-cr-md pre code{font:inherit;background:none;padding:0;}',
      '.dsh-cr-md code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px;padding:1px 5px;border-radius:5px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent);}',
      '.dsh-cr-md blockquote{margin:0 0 12px;padding:2px 0 2px 14px;border-left:2px solid var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-secondary);}',
      '.dsh-cr-md blockquote p:last-child{margin-bottom:0;}',
      '.dsh-cr-md hr{margin:22px 0;border:0;border-top:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-cr-md a{color:inherit;text-decoration:underline;text-underline-offset:2px;}',
      '.dsh-cr-md strong{font-weight:650;}',
      '.dsh-cr-table-wrap{margin:0 0 12px;max-width:100%;overflow-x:auto;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;}',
      '.dsh-cr-table{width:100%;max-width:100%;border-collapse:collapse;font-size:12.5px;line-height:1.6;}',
      '.dsh-cr-table th,.dsh-cr-table td{padding:7px 10px;text-align:left;vertical-align:top;border-bottom:1px solid var(--dsw-alias-border-l1);border-right:1px solid var(--dsw-alias-border-l1);min-width:3.4em;}',
      '.dsh-cr-table th:last-child,.dsh-cr-table td:last-child{border-right:0;}',
      '.dsh-cr-table tbody tr:last-child td{border-bottom:0;}',
      '.dsh-cr-table th{background:color-mix(in srgb,var(--dsw-alias-label-primary) 4%,transparent);font-weight:600;}',
      '.dsh-cr-table code{white-space:nowrap;}',
      '.dsh-cr-caret{display:inline-block;width:7px;height:15px;margin-left:2px;vertical-align:-2px;background:var(--dsw-alias-brand-primary);}',
      '.dsh-cr-empty{display:flex;flex-direction:column;align-items:flex-start;gap:12px;padding:40px 0 24px;}',
      '.dsh-cr-empty-title{margin:0;font-size:19px;line-height:1.6;font-weight:600;}',
      '.dsh-cr-empty-hint{margin:0;font-size:13px;line-height:1.7;color:var(--dsw-alias-label-secondary);}',
      '.dsh-cr-start{height:34px;padding:0 16px;border:0;border-radius:999px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,#fff);font:inherit;font-size:13px;cursor:pointer;}',
      '.dsh-cr-hint{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-cr-composer-wrap{flex:none;padding:10px 0 20px;background:transparent;}',
      '.dsh-cr-composer-body{display:flex;justify-content:flex-start;gap:20px;padding:0 32px;box-sizing:border-box;}',
      '.dsh-cr-outline-spacer{flex:none;width:200px;}',
      '.dsh-cr-composer-body > .dsh-cr-column{flex:1 1 auto;max-width:1000px;min-width:0;}',
      '.dsh-cr-composer{display:flex;flex-direction:column;gap:6px;padding:10px 12px 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:18px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);}',
      '.dsh-cr-composer:focus-within{border-color:var(--dsw-alias-brand-primary);}',
      '.dsh-cr-textarea{width:100%;min-height:44px;max-height:220px;box-sizing:border-box;padding:0;border:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:var(--dsw-font-markdown-base-font-size,1rem);line-height:1.7;resize:vertical;outline:none;}',
      '.dsh-cr-textarea::placeholder{color:var(--dsw-alias-label-secondary);}',
      '.dsh-cr-composer-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;}',
      '.dsh-cr-send{height:32px;min-width:64px;padding:0 14px;border:0;border-radius:10px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,#fff);font:inherit;font-size:12.5px;cursor:pointer;}',
      '.dsh-cr-send:disabled{opacity:.4;cursor:default;}',
      '.dsh-cr-send--stop{background:transparent;color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2);}',
      '.dsh-cr-quiz{display:flex;flex-direction:column;gap:14px;margin:4px 0 14px;padding:14px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);}',
      '.dsh-cr-quiz-title{margin:0;font-size:14px;line-height:1.5;font-weight:650;color:var(--dsw-alias-label-primary);}',
      '.dsh-cr-quiz-items{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:14px;}',
      '.dsh-cr-quiz-item{display:flex;flex-direction:column;gap:8px;min-width:0;}',
      '.dsh-cr-quiz-head{display:flex;align-items:flex-start;gap:8px;min-width:0;}',
      '.dsh-cr-quiz-badge{display:inline-flex;align-items:center;justify-content:center;flex:none;height:20px;padding:0 7px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:11px;font-weight:600;line-height:1;}',
      '.dsh-cr-quiz-prompt{margin:0;font-size:14px;line-height:1.7;color:var(--dsw-alias-label-primary);}',
      '.dsh-cr-quiz-options{display:flex;flex-direction:column;gap:6px;}',
      '.dsh-cr-quiz-chip{display:block;width:100%;box-sizing:border-box;padding:8px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13.5px;line-height:1.6;text-align:left;cursor:pointer;}',
      '.dsh-cr-quiz-chip:hover{border-color:var(--dsw-alias-border-l2);}',
      '.dsh-cr-quiz-chip--on{border-color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent);}',
      '.dsh-cr-quiz-chip:disabled{cursor:default;}',
      '.dsh-cr-quiz-blanks{display:flex;flex-wrap:wrap;gap:8px 14px;}',
      '.dsh-cr-quiz-blank{width:120px;max-width:100%;box-sizing:border-box;padding:2px 2px 3px;border:0;border-bottom:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13.5px;line-height:1.6;outline:none;}',
      '.dsh-cr-quiz-blank:focus{border-bottom-color:var(--dsw-alias-brand-primary);}',
      '.dsh-cr-quiz-blank:disabled{opacity:.7;}',
      '.dsh-cr-quiz-short{width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13.5px;line-height:1.6;resize:vertical;outline:none;}',
      '.dsh-cr-quiz-short:focus{border-color:var(--dsw-alias-brand-primary);}',
      '.dsh-cr-quiz-short:disabled{opacity:.7;}',
      '.dsh-cr-quiz-foot{display:flex;align-items:center;gap:12px;}',
      '.dsh-cr-quiz-submit{height:32px;padding:0 14px;border:0;border-radius:10px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,#fff);font:inherit;font-size:12.5px;cursor:pointer;}',
      '.dsh-cr-quiz-submit:disabled{opacity:.5;cursor:default;}',
      '.dsh-cr-quiz-clear{height:32px;padding:0 8px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12.5px;cursor:pointer;}',
      '.dsh-cr-quiz-clear:hover{color:var(--dsw-alias-label-primary);}',
      '.dsh-cr-quiz-state{margin:0;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary);}',
      '.dsh-cr-quiz-error{margin:0;font-size:12px;line-height:1.6;color:var(--dsw-alias-state-error-primary);}',
      '.dsh-cr-math{font-size:1em;line-height:inherit;}',
      '.dsh-cr-math--plain{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.94em;overflow-wrap:anywhere;}',
      '.dsh-cr-math .katex{font-size:1em;}',
      '.dsh-cr-math--display .katex{font-size:1.06em;}',
      '.dsh-cr-math-block{display:flex;justify-content:center;max-width:100%;margin:12px 0;overflow-x:auto;overflow-y:hidden;}',
      '.dsh-cr-math-block > .dsh-cr-math{display:inline-block;flex:none;max-width:none;padding:2px 0;}',
      '.dsh-cr-math-block .katex-display{margin:0;}',
      '.dsh-cr-walk{margin:4px 0 14px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);}',
      '.dsh-cr-walk-wide{display:block;min-width:0;}',
      '.dsh-cr-walk-narrow{display:none;}',
      '.dsh-cr-walk-grid{display:flex;flex-direction:column;min-width:0;}',
      '.dsh-cr-walk-row{display:grid;grid-template-columns:38px minmax(0,1fr) 240px;column-gap:16px;align-items:start;padding:1px 6px;margin:0 -6px;border-radius:6px;}',
      '.dsh-cr-walk-row:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 5%,transparent);}',
      '.dsh-cr-walk-no{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px;line-height:1.7;color:var(--dsw-alias-label-secondary);text-align:right;user-select:none;}',
      '.dsh-cr-walk-code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px;line-height:1.7;white-space:pre;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;color:var(--dsw-alias-label-primary);}',
      '.dsh-cr-walk-code::-webkit-scrollbar{height:0;width:0;}',
      '.dsh-cr-walk-note{font-size:14px;line-height:1.6;min-width:0;overflow-wrap:anywhere;color:var(--dsw-alias-label-primary);}',
      '.dsh-cr-walk-note code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;padding:1px 5px;border-radius:5px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent);}',
      '.dsh-cr-walk-note .katex{font-size:1em;}',
      '.dsh-cr-walk-narrow .dsh-cr-pre{margin:0;}',
      '.dsh-cr-walk-list{margin:0;padding-left:22px;display:flex;flex-direction:column;gap:4px;}',
      '.dsh-cr-walk-list-item{font-size:14px;line-height:1.6;}',
      '.dsh-cr-walk-ref{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;color:var(--dsw-alias-label-secondary);}',
      '@media (max-width:860px){.dsh-cr-walk-wide{display:none;}.dsh-cr-walk-narrow{display:flex;flex-direction:column;gap:12px;}}',
      '@media (max-width:1180px){.dsh-cr-outline{display:none;}}',
      '@media (max-width:640px){.dsh-cr-head{gap:10px;}.dsh-cr-back{font-size:12px;}}',
      '/* addendum-collapse */ .dsh-lb-addendum-text--clamped{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;} .dsh-lb-addendum-toggle{border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:20px;padding:0 4px;cursor:pointer;} .dsh-lb-addendum-toggle:hover{color:var(--dsw-alias-brand-primary);}',
      '/* black-dialog */ .dsh-lb-dialog{background:#121316;color:#e9e7e4;border-color:rgba(255,255,255,.10);} .dsh-lb-dialog-head,.dsh-lb-dialog-foot{border-color:rgba(255,255,255,.08);} .dsh-lb-input,.dsh-lb-select,.dsh-lb-textarea{background:#0b0c0e;color:#e9e7e4;border-color:rgba(255,255,255,.13);} .dsh-lb-note-preview{background:#0b0c0e;border:1px solid rgba(255,255,255,.10);border-radius:10px;padding:12px 14px;} .dsh-lb-dialog .dsh-lb-btn{background:#1a1c20;border-color:rgba(255,255,255,.14);color:#e9e7e4;}',
    ].join('')

    return {
      inject: [
        'slots',
        'locale',
        'sessions',
        'workspaces',
        'uiWorkspace',
      ],
      apply(ctx) {
        const t = ctx.locale.bind(NS)
        const controller = createController(ctx)

        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'learning: dictionaries')

        ctx.effect(() => {
          const element = document.createElement('style')
          element.setAttribute('data-dsh-plugin', '@dsh-local/view-d4c0ab48-41f3-4ff8-be30-0ab771d60a7a')
          element.textContent = STYLES
          document.head.appendChild(element)
          return () => {
            element.remove()
          }
        }, 'learning: styles')

        ctx.effect(() => () => {
          if (katexCssElement !== null) {
            katexCssElement.remove()
            katexCssElement = null
          }
        }, 'learning: katex stylesheet')

        void controller.init()

        ctx.effect(() => () => controller.dispose(), 'learning: classroom lifetime')

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
          inject: () => ({
            actions: controller.actions,
            useSnapshot: function useSnapshot() {
              const [snapshot, setSnapshot] = useState(() => controller.getSnapshot())
              useEffect(() => controller.subscribe(() => setSnapshot(controller.getSnapshot())), [])
              return snapshot
            },
          }),
        }, LearningPage))

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 5,
          locale: NS,
          label: () => t('panel'),
        }, LearningIcon))
      },
    }
  },
})
