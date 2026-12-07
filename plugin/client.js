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
  id: 'dsh-learning-board',
  factory(require) {
    'use strict'

    const React = require('react')
    const h = React.createElement
    const { useEffect, useLayoutEffect, useMemo, useRef, useState } = React

    /** Locale namespace owned by this plugin. */
    const NS = 'learning.board'
    /** Sidebar entry id; also the key of the main-area page it opens. */
    const PANEL_ID = 'learning-v9'
    /** Prefix of the bundle's authenticated Host routes. */
    const API = '/dsh-learning-board'
    /** Directory, inside a teacher workspace, that owns the learning records. */
    const ARCHIVE_DIR = '学习档案'
    /** Fallback display name: a course without a persona or course name. */
    const TEACHER_NAME = '老师'
    /** Upper bounds mirrored by the Host. */
    const PERSONA_NAME_MAX = 40
    const PERSONA_TAGLINE_MAX = 160
    const PERSONA_MAX = 24
    /** Sentinel row of the persona manager: the discipline shared by all teachers. */
    const BASE_PERSONA_KEY = '__base__'
    /** Starter skeleton offered when a new teacher persona is created. */
    const NEW_PERSONA_TEMPLATE = [
      '## 1. 定位与目标',
      '',
      '你是……（教什么、教到什么程度、成功标准是什么）。',
      '',
      '## 2. 资料与依据',
      '',
      '以……为主要依据；资料冲突时……。',
      '',
      '## 3. 教学法',
      '',
      '按……的顺序推进；一次只……。',
      '',
      '## 4. 输出纪律',
      '',
      '每轮固定包含……，末尾给一个检查点。',
      '',
      '## 5. 练习与批改',
      '',
      '出什么题、怎么批、答错怎么处理。',
    ].join('\n')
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
    /** FSRS-6 scheduler, a dependency-free port served from the same asset route. */
    const SRS_MODULE_URL = '/dsh-learning-board/assets/srs/fsrs.mjs'

    /** Injected KaTeX stylesheet, shared by every classroom mount. */
    let katexCssElement = null
    /** Resolved KaTeX namespace once loaded. */
    let katexModule = null
    /** One shared module load attempt. */
    let katexLoading = null
    /** Set once the module cannot load; formulas then stay plain text for good. */
    let katexUnavailable = false
    /** Resolved FSRS namespace once loaded. */
    let srsApi = null
    /** One shared FSRS load attempt. */
    let srsLoading = null
    /** Set once FSRS cannot load; cards then fall back to fixed intervals. */
    let srsUnavailable = false

    /** Inject the KaTeX stylesheet once per page. */
    function ensureKatexStylesheet() {
      if (katexCssElement !== null) return
      if (typeof document === 'undefined' || document === null || typeof document.createElement !== 'function') return
      const element = document.createElement('link')
      element.rel = 'stylesheet'
      element.href = KATEX_CSS_URL
      element.setAttribute('data-dsh-plugin', 'dsh-learning-board')
      document.head.appendChild(element)
      katexCssElement = element
    }

    /** Cached viewport-background probe shared by the two full-screen learning overlays. */
    let overlayBackdropProbe = null

    function describeBackgroundElement(element) {
      if (element === null || element === undefined) return 'unknown'
      const tag = typeof element.tagName === 'string' ? element.tagName.toLowerCase() : 'element'
      const id = typeof element.id === 'string' && element.id !== '' ? '#' + element.id : ''
      const classes = typeof element.className === 'string'
        ? element.className.split(/\s+/).filter(Boolean).slice(0, 2).map((name) => '.' + name).join('')
        : ''
      return tag + id + classes
    }

    function overlayBackgroundProbeResult() {
      if (overlayBackdropProbe !== null) return overlayBackdropProbe
      const result = { image: null, source: 'fallback' }
      if (typeof document === 'undefined' || document === null || document.body === null
        || typeof window === 'undefined' || window === null || typeof window.getComputedStyle !== 'function') {
        overlayBackdropProbe = result
        return overlayBackdropProbe
      }
      const read = (target, pseudo, source) => {
        try {
          const style = pseudo === null
            ? window.getComputedStyle(target)
            : window.getComputedStyle(target, pseudo)
          const image = typeof style.backgroundImage === 'string' ? style.backgroundImage.trim() : ''
          if (image === '' || image === 'none') return null
          return { image, source }
        } catch (error) {
          return null
        }
      }
      const candidates = [
        read(document.body, null, 'body'),
        read(document.body, '::before', 'body::before'),
        read(document.body, '::after', 'body::after'),
      ]
      for (const candidate of candidates) {
        if (candidate !== null) {
          overlayBackdropProbe = Object.assign({}, result, candidate)
          return overlayBackdropProbe
        }
      }
      let elements = []
      try {
        elements = Array.from(document.body.querySelectorAll('*'))
      } catch (error) {
        elements = []
      }
      const viewportWidth = typeof window.innerWidth === 'number' ? window.innerWidth : 0
      const viewportHeight = typeof window.innerHeight === 'number' ? window.innerHeight : 0
      for (const element of elements) {
        try {
          const style = window.getComputedStyle(element)
          if (style.position !== 'fixed' && style.position !== 'absolute') continue
          const image = typeof style.backgroundImage === 'string' ? style.backgroundImage.trim() : ''
          if (image === '' || image === 'none') continue
          if (style.display === 'none' || style.visibility === 'hidden') continue
          const rect = element.getBoundingClientRect()
          if (viewportWidth > 0 && rect.width < viewportWidth * 0.9) continue
          if (viewportHeight > 0 && rect.height < viewportHeight * 0.9) continue
          overlayBackdropProbe = Object.assign({}, result, {
            image,
            source: describeBackgroundElement(element),
          })
          return overlayBackdropProbe
        } catch (error) {
          // A detached or cross-origin node is not a usable wallpaper source.
        }
      }
      overlayBackdropProbe = result
      return overlayBackdropProbe
    }

    function overlayBackdropStyle() {
      const probe = overlayBackgroundProbeResult()
      if (probe.image === null) return {}
      return {
        backgroundImage: probe.image,
        backgroundColor: 'rgba(11,12,14,1)',
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
        WebkitBackdropFilter: 'none',
        backdropFilter: 'none',
      }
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
     * Load the FSRS module once. A failed load is permanent and the caller
     * silently keeps the fixed-interval fallback, so rating never breaks.
     */
    function loadSrs() {
      if (srsApi !== null) return Promise.resolve(srsApi)
      if (srsUnavailable) return Promise.resolve(null)
      if (srsLoading === null) {
        srsLoading = import(SRS_MODULE_URL)
          .then((namespace) => {
            if (namespace === null || namespace === undefined
              || typeof namespace.step !== 'function' || typeof namespace.nextInterval !== 'function') {
              throw new Error('FSRS module is missing step/nextInterval')
            }
            srsApi = namespace
            return namespace
          })
          .catch((error) => {
            srsUnavailable = true
            console.error('learning: FSRS unavailable, cards fall back to fixed intervals', error)
            return null
          })
      }
      return srsLoading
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

    /** Review-log rows kept per card; mirrors the host-side cap. */
    const HISTORY_LIMIT = 100
    /** Four-tier rating, Anki's Again / Hard / Good / Easy. */
    const GRADES = [1, 2, 3, 4]
    const GRADE_KEY = { 1: 'flashAgain', 2: 'flashHard', 3: 'flashGood', 4: 'flashEasy' }
    const GRADE_CLASS = { 1: 'again', 2: 'hard', 3: 'good', 4: 'easy' }
    /** Cards rated for the first time per day in the "today" queue. */
    const DAILY_NEW_LIMIT = 10
    /** How many times one card may bounce back into the current round. */
    const AGAIN_REQUEUE_LIMIT = 3
    const HARD_REQUEUE_LIMIT = 1
    const EMPTY_TALLY = { 1: 0, 2: 0, 3: 0, 4: 0, skipped: 0 }

    /** Recall probability FSRS schedules against. */
    const DESIRED_RETENTION = 0.9
    /** Ceiling for one interval, in days. */
    const MAX_INTERVAL_DAYS = 365
    const DAY_MS = 24 * 3600 * 1000
    /** A forgotten card is re-shown inside the same session, then tomorrow. */
    const RELEARN_MS = 10 * 60 * 1000

    /**
     * Card-writing pass, stage 1: a candidate list only. The teaching and the
     * card-making are separate on purpose, and the list is the gate that keeps
     * a whole chapter from being chopped into 155 single-blank cards.
     */
    const CARD_PROMPT = [
      '【造卡·第 1 步：只出清单，先不造卡】',
      '读本章笔记，按下面的标准列一张候选清单，表格四列：知识点 | 建议题型 | 出不出卡 | 一句理由。',
      '题型映射：术语/参数/符号 → 单空填空；列举、分类、特点、步骤 → 一卡多空（一张卡同时挖 3–5 个空，一次考全组），不许拆成多张单空卡；对比（A 与 B）→ 双面问答；公式 → 挖符号含义或整式；推导、为什么、多步计算、依赖图表 → 不出卡。',
      '挖空规范：挖的必须是术语、数字或符号。整句解释、描述性从句、带"必须/应该/可以"的短句一律不许挖——读卡的人猜不到要填什么。',
      '数量：一章合理产出 20–40 张。超过就说明在硬凑，宁可少而准。每个知识点最多 3 张卡。',
      '把清单给我，等我确认要展开哪几条，再做第 2 步。',
    ].join('\n')
    const LEVEL_KEY = {
      mastered: 'levelMastered',
      basic: 'levelBasic',
      'needs-work': 'levelNeedsWork',
      'not-understood': 'levelNotUnderstood',
    }
    const LEVEL_SHORT_KEY = {
      mastered: 'levelShortMastered',
      basic: 'levelShortBasic',
      'needs-work': 'levelShortNeedsWork',
      'not-understood': 'levelShortNotUnderstood',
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
    /** One low-saturation pale pink for every course's chapter progress bar. */
    const PROGRESS_ACCENT = '#d8a7b5'
    const SEGMENT_OPACITY = [1, 0.72, 0.46, 0.26]
    /** Library roots a teacher may carry. */
    const MAX_ROOTS = 4

    const SEED_PERSONA =
      '以教材原文为教学依据；流程＝阅读分段→详细讲解（为什么需要、核心概念、算法思想、公式推导、逐行读代码、举例模拟）→即时出题 3~5 道（概念理解、代码输出、代码功能、执行过程、复杂度、算法设计、正确性证明）→逐题批改（判定、具体评价、正确思路、错误原因、薄弱点巩固）→更新学习档案（updates JSON + 章节笔记）；一次只讲一个知识单元，等我作答批改后再继续，不一次性讲完整章。'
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
      listEmptyHint: '新建一门课程，选择授课老师与工作区、填写课程补充设定，并添加 1–4 个资料库根目录。',
      neverStudied: '尚未开始',
      detailEmptyTitle: '选择一门课程',
      detailEmptyHint: '在左侧列表里选一门课程，查看章节、掌握度、薄弱点与笔记。',
      metaLine: '{points} 个知识点 · {units} 个单元',
      workspaceLabel: '工作区',
      archiveLabel: '档案目录',
      actionExport: '导出交接卡',
      actionExportCsv: '导出 CSV',
      actionGenerate: '后台生成',
      generateTitle: '后台生成',
      generateHint: '不产生聊天；先生成预览，再保存。资料路径可留空，只用学习档案里的笔记。',
      generateKindCards: '闪卡',
      generateKindQuiz: '测验',
      generateQuizTitle: '测验名称',
      generateQuizTitleHint: '留空用模型标题；生成后也能重命名',
      generateSources: '资料路径（每行一个，可留空）',
      generateSourcesHint: '例如 <工作区>\\refs\\课件.pdf',
      generateModel: '生成模型',
      generatePriceInput: '输入单价/1M',
      generatePriceOutput: '输出单价/1M',
      generatePriceHint: '按你填的单价估算，币种不限',
      generateCost: '估算费用 {cost}',
      generatePickFromLibrary: '从资料库选择',
      generateTreeSearch: '搜文件名或路径',
      generateTreeNoMatch: '没有匹配的资料',
      generateNoLibraryFiles: '资料库还没有可读取的 .md / .txt / .pdf / .docx / .pptx 文件；可以直接粘贴绝对路径。',
      generateAddPath: '加入路径',
      generateClearPaths: '清空路径',
      generatePickedCount: '已选 {count} 个资料库文件',
      generateRootDirectory: '根目录',
      generateProgress: '正在生成…{phase} · 已用 {seconds} 秒。关闭后任务会继续，可重新打开恢复。',
      generateSaving: '正在保存…',
      generateCancel: '取消任务',
      generateFailedGeneric: '生成失败',
      generatePhaseQueued: '排队',
      generatePhaseReading: '读取资料',
      generatePhaseCondensing: '分块整理资料',
      generatePhaseGenerating: '模型生成',
      generatePhaseParsing: '解析校验',
      generatePhaseDone: '完成',
      generateCloseRunning: '任务会继续在后台运行，重新打开生成对话框可以恢复。现在关闭？',
      generateCloseUnsaved: '预览还没保存，关闭会丢失。确定关闭？',
      generateRun: '生成',
      generateRunning: '生成中…',
      generateSave: '保存到档案',
      generateSaved: '已保存',
      generateCsv: '导出 CSV',
      generateEmpty: '先生成一版预览。',
      generateFailed: '生成失败：{message}',
      generatePreview: '预览',
      generateUsage: 'tokens：输入 {input} / 输出 {output}',
      generateTypeSingle: '单选',
      generateTypeMulti: '多选',
      generateTypeFill: '填空',
      generateTypeShort: '简答',
      generateTypeBasic: '问答卡',
      generateTypeCloze: '填空卡',
      generateTypeChoice: '选择卡',
      generateAnswerHidden: '答案键已保存；预览不显示答案。',
      generateBlankCount: '{count} 空',
      generateRowsCount: '约 {count} 行',
      generateCardFront: '正面',
      generateCardBack: '背面',
      generateCardCloze: '挖空',
      generateExamTips: '考试提示',
      generateRawJson: '原始 JSON',
      generateCardsUnit: '张卡',
      generateQuizUnit: '道题',
      generateSectionUnit: '节',
      noticeGenerated: '已保存到学习档案',
      noticeCsvEmpty: '没有可导出的闪卡',
      noticeCsvExported: '已导出 {count} 张卡片',
      actionLibrary: '打开资料库',
      actionEdit: '编辑课程',
      progressTitle: '进行中',
      progressCount: '{count} 章',
      actionContinue: '继续',
      progressEmptyTitle: '还没有进行中的单元',
      progressEmptyHint: '从下方章节树里选一章开始，或先添加章节。',
      progressNotStarted: '进度：尚未开始',
      progressNextKicker: '下一步',
      progressNextDoneTitle: '这门课已经全部完成',
      progressNextDoneDetail: '可以复习最薄弱的章节，或从资料里找新内容。',
      progressNextContinueTitle: '继续 {chapter} · {unit}',
      progressNextContinueDetail: '接着上次的课堂继续。',
      progressNextContinueBreakpoint: '上次断点：{text}',
      progressNextReviewTitle: '有 {count} 张卡片到期',
      progressNextReviewDetail: '先把到期卡片过一遍，再继续新章节。',
      progressNextReviewAction: '去复习',
      progressNextStartTitle: '开始 {chapter}',
      progressNextStartDetail: '这一章还没有开始，选择一节进入课堂。',
      progressChapters: '章节进度',
      progressChapterEmpty: '还没有章节。',
      progressSessionCount: '{count} 个会话',
      progressReview: '复习',
      progressKnowledgePanel: '知识点掌握',
      progressChapterSelect: '选择章节',
      progressKnowledge: '知识点',
      progressWeak: '薄弱点',
      progressNotes: '笔记',
      progressViewAll: '查看全部',
      progressAllChapters: '全部章节',
      progressReviewRun: '闪卡复习',
      progressReviewRunStats: '{count} 张 · 正确 {correct}/{rated}（{percent}%）',
      progressView: '查看',
      progressRecent: '最近复习',
      progressEvidence: '最近证据',
      progressEvidenceAudit: '老师记录（调试）',
      progressEvidenceEmpty: '还没有学习证据；老师用 learning_record 记录后会出现在这里。',
      progressCoverage: '资料覆盖',
      progressCoverageEmpty: '还没有资料覆盖记录；老师用 learning_read 并按块记录后会出现。',
      coverageStats: '已讲 {explained}/{total} 块 · 待补 {needs}',
      coverageNeedsShow: '查看待补 {count} 块',
      coverageContinue: '继续学习',
      coverageNext: '下一块：{location}',
      coverageAllExplained: '已讲完，无待补块',
      coverageOpenSource: '打开资料',
      coverageNeedsEmpty: '没有可定位的块（旧数据）',
      progressRefresh: '刷新',
      evidenceKindExplained: '讲解',
      evidenceKindCheck: '检查',
      evidenceKindNeedsReview: '待补讲',
      evidenceKindRecord: '记录',
      evidenceCorrect: '正确',
      evidenceWrong: '错误',
      actionStart: '开始学习',
      updatedBefore: '{time}更新',
      masteryTitle: '掌握度',
      masteryTotal: '共 {count} 个知识点',
      masteryEmpty: '还没有知识点，添加后才会计入掌握度。',
      blockCurrent: '当前章节',
      blockWeak: '薄弱点与错题',
      blockKnowledge: '知识点',
      knowledgeEmpty: '还没有知识点。老师批改后会写回，或在上面的章节里开始一节',
      knowledgeChapterEmpty: '本章还没有知识点',
      knowledgeView: '查看',
      flashButton: '速刷',
      flashMissingCards: '本章还有 {count} 个知识点没有卡片，让老师补写',
      flashMissingCardsAll: '当前范围还有 {count} 个知识点没有卡片，让老师补写',
      flashCardsEmpty: '本章还没有卡片',
      flashCardsEmptyAll: '还没有卡片',
      flashProgress: '{current} / {total}',
      flashScopeLabel: '速刷范围',
      flashChaptersLabel: '选择章节',
      flashScopeChapter: '本章',
      flashScopeAll: '全部',
      flashShuffle: '乱序',
      flashFrontLabel: '正面',
      flashBackLabel: '背面',
      flashBackEmpty: '这张卡还没有背面，让老师补一句',
      flashUntitled: '未命名卡片',
      flashAgain: 'Again',
      flashHard: 'Hard',
      flashGood: 'Good',
      flashEasy: 'Easy',
      flashGradeHint: '1 Again · 2 Hard · 3 Good · 4 Easy',
      flashUndo: '撤销',
      flashUndoEmpty: '没有可撤销的评分',
      flashFlipHint: '空格 / Enter 翻面 · 1–4 评分 · U 撤销 · → 跳过 · Esc 退出',
      flashQuestionLabel: '题目',
      flashFlip: '翻面',
      flashFlipBack: '翻回问题',
      flashModeLabel: '模式',
      flashMissingChip: '{count} 缺卡',
      courseTabLibrary: '资料',
      courseTabStudy: '学习',
      courseTabReview: '复习',
      courseTabQuiz: '测验',
      quizGenerate: '生成测验',
      quizRefresh: '刷新',
      quizSelect: '选择测验',
      quizEmpty: '还没有后台测验；先生成一份，再在这里作答。',
      quizNoSelection: '先选一份测验。',
      quizLoadFailed: '加载测验失败：{message}',
      quizSubmit: '提交答案',
      quizSubmitting: '批改中…',
      quizRetry: '重做',
      quizScore: '得分 {score}/{graded}（共 {total} 题）',
      quizCorrect: '正确',
      quizWrong: '错误',
      quizExpected: '正确答案',
      quizReference: '参考答案',
      quizUngradedOne: '这题没有标准答案，需自评',
      quizUngraded: '有 {count} 题需自评',
      quizSelfMastered: '记为掌握',
      quizSelfReview: '记为需巩固',
      quizSelfRecordedMastered: '已自评：掌握',
      quizSelfRecordedReview: '已自评：需巩固',
      quizBlank: '第 {index} 空',
      quizShortPlaceholder: '写你的答案',
      quizRepairAction: '修复 quiz 卡片',
      quizRepairTitle: '未渲染的 quiz',
      quizExportCsv: '导出 CSV',
      quizRename: '重命名',
      quizDelete: '删除测验',
      quizDeleteTitle: '删除这份测验？',
      quizDeleteBody: '将删除「{title}」的测验文件；历史作答记录保留。',
      quizRenamePlaceholder: '输入测验名称',
      quizRenameSave: '保存名称',
      quizRenameCancel: '取消',
      quizRenameFailed: '重命名失败：{message}',
      quizHistory: '测验历史',
      quizHistoryEmpty: '还没有提交记录',
      quizScoreShort: '{score}/{graded}（{total} 题）',
      noticeQuizArchiveUpdated: '测验已写入档案：新增薄弱点 {weak}，知识点 {points}',
      courseTabProgress: '进度',
      courseSettings: '课程设置',
      studySessions: '会话',
      studyNew: '新会话',
      studyRange: '讲解范围',
      studyRangePlaceholder: '例如 5.12 节；留空表示全章',
      studyRangeHint: '填写范围会为该小节单独保留会话，原有全章会话不受影响。',
      studyCreate: '创建并开始',
      studyStartTitle: '开始学习',
      studyNoSession: '这个章节还没有会话；开始学习会创建第一个会话。',
      studyHasSession: '本章已有 {count} 个会话。',
      studyEmptyHint: '会话会保存在课程里；打开后可以继续问老师。',
      studyModeMain: '主线',
      studyModeReview: '复习',
      studyModeLabel: '模式',
      studyFilesLabel: '资料（可选）',
      studyFilesHint: '开始后会把引用和摘录发给老师',
      studyAttachmentCount: '{count} 份资料',
      studySessionIndex: '第 {index}/{count} 次',
      studyGroupCount: '{count} 个会话',
      studyFilesEmpty: '还没有选择资料；可以去资料页勾选。',
      studyChooseFiles: '去资料页选择',
      librarySelectionLimit: '最多选择 {count} 份资料；先把已选资料用掉，再继续选。',
      libraryPreview: '预览',
      libraryOverview: '概述',
      libraryOverviewHint: '先在左侧选一份资料，再生成或查看它的概述。',
      libraryOverviewGenerate: '生成概述',
      libraryOverviewRegenerate: '重新生成概述',
      libraryOverviewGenerating: '正在生成概述…',
      libraryOverviewDelete: '删除概述',
      libraryOverviewEmpty: '这份资料还没有概述。',
      libraryOverviewFailed: '概述生成失败：{message}',
      libraryOverviewFull: '全文',
      libraryOverviewRange: '范围',
      libraryOverviewRangeHint: '如 1-6 或 1,3,5；留空为全文',
      libraryOverviewRangePdfOnly: '页码范围仅对 PDF 生效',
      libraryOverviewPhase: '阶段：{phase}',
      libraryOverviewUnlocated: '未定位到原文',
      libraryFocusLocation: '定位：{location}',
      libraryOverviewCoverage: '覆盖：已讲 {explained}/{total} · 待补 {needs}',
      libraryOverviewStale: '资料已变化，概述可能过期，建议重新生成',
      libraryPreviewHint: '从左侧选择一份资料查看。',
      libraryPreviewLoading: '读取资料…',
      libraryPreviewFailed: '读取失败：{message}',
      libraryPreviewRetry: '重试',
      libraryTypeFile: '文件',
      libraryBinaryHint: '这类文件暂不支持正文预览；可以打开资料库查看，或直接引用给老师。',
      libraryOpenPdf: '在新窗口打开 PDF',
      libraryExcerptEmpty: '这个文件没有可显示的文本摘录。',
      libraryExcerptTruncated: '摘录只显示前 32KB。',
      libraryUseOne: '在会话中引用',
      librarySelectedCount: '已选 {count} 份',
      librarySelectFile: '选择 {name}',
      librarySearchPlaceholder: '搜索文件名或目录…',
      librarySearchEmpty: '没有匹配的资料',
      libraryUseSelected: '用资料提问',
      libraryClear: '取消',
      libraryShowMore: '显示更多（还有 {count} 个）',
      studyStart: '开始会话',
      studyCancel: '取消',
      studyChapter: '章节',
      chapterManage: '章节管理',
      homeMyCourses: '我的课程',
      homeOverview: '学习概览',
      homeCourses: '课程',
      homeActive: '进行中',
      homePoints: '知识点',
      homeDue: '待复习',
      flashModeToday: '今日复习',
      flashModeCram: '速刷',
      flashModeMistake: '错题重刷',
      flashTodayEmpty: '今天没有到期卡片',
      flashMistakeEmpty: '没有待重刷的错题',
      flashDueCount: '到期 {count}',
      flashNewCount: '新卡 {count}',
      flashDoneTitle: '本轮结束',
      flashStats: 'Again {again} · Hard {hard} · Good {good} · Easy {easy} · 跳过 {skipped}',
      flashDoneRetry: '只重刷忘记的',
      flashDoneAgain: '再来一轮',
      flashExit: '退出',
      flashEmpty: '当前范围还没有卡片或知识点',
      flashRateFailed: '记录评分失败：{message}',
      flashRateNotSaved: '评分没有写入档案，请刷新页面重试',
      flashActionMissing: '这个操作没有接上处理函数，本次未保存（插件版本不一致）',
      flashUndoFailed: '撤销失败：{message}',
      levelAutoTag: '速刷',
      levelAutoHint: '速刷推导为「{level}」。点这里取消手动标注，改回按速刷结果',
      levelEditHint: '点这里改这个知识点的掌握度',
      kpFilterLabel: '筛选知识点',
      kpFilterAll: '全部',
      kpFilterNoCards: '没卡片',
      kpFilterNeedsWork: '待巩固',
      kpFilterNotUnderstood: '未理解',
      kpFilterEmpty: '这个筛选下没有知识点',
      kpGroupOther: '未分组',
      cardsButton: '卡片 {count}',
      cardsTitle: '卡片管理',
      cardsTotal: '共 {count} 张',
      cardsFilterAll: '全部 {count}',
      cardsFilterIssues: '有问题 {count}',
      cardsFilterUnrated: '没复习 {count}',
      cardsSelectAll: '全选',
      cardsSelectNone: '取消全选',
      cardsSelectOne: '选择这张卡',
      cardsSelected: '已选 {count} 张',
      cardsDeleteSelected: '删除所选',
      cardsDeleteOne: '删除这张卡',
      cardsEmpty: '当前范围没有卡片',
      cardsTypeBasic: '基础',
      cardsTypeCloze: '填空',
      cardsUnrated: '未复习',
      choicePickHint: '点一个选项，系统自动判分',
      choiceCorrect: '对了',
      choiceWrong: '错了，正确答案是 {answer}',
      choiceNext: '下一张',
      crMakeCards: '造卡',
      crMakeCardsHint: '让老师只造卡不讲解：按卡片规范把本章知识点拆成速刷卡，产出后报告新增与跳过数量',
      cardCount: '{count} 张卡',
      cardCountHint: '这个知识点已拆成 {count} 张速刷卡',
      flashDelete: '删掉这张卡',
      flashDeleteConfirm: '确认删除',
      qualityEmptyBack: '这张卡没有答案，让老师补一句',
      qualityMultiFact: '这张卡塞了多条事实，建议拆成几张',
      qualityDuplicate: '有一张同题卡，建议删掉一张',
      qualityTooLong: '这张卡太长，建议精简到一眼能读完',
      qualityNoContext: '题干有指代，建议把名词写全',
      qualityRawMath: '公式没包在 $…$ 里，显示出来是原始 LaTeX',
      qualityNoSource: '建议给这张卡补一句原文出处',
      qualityVagueBlank: '挖空是解释性短句，答案不唯一；应该挖术语、数字或符号',
      qualityLongBlank: '挖空太长，读卡的人猜不到要填什么',
      qualityFragmentedEnum: '列举型知识点被切成了多张单空卡，建议合成一张多空卡',
      qualityTooManyCards: '这个知识点卡片太多，可能切碎了',
      flashRated: '共评 {count} 张',
      flashAccuracy: '一次答对 {percent}%',
      flashElapsed: '用时 {minutes} 分钟',
      flashHeatHint: '近 30 天每天评了多少张',
      flashHeatDay: '{count} 张',
      levelShortMastered: '已掌握',
      levelShortBasic: '基本',
      levelShortNeedsWork: '需巩固',
      levelShortNotUnderstood: '未理解',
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
      noticeUpdatesSyncedDetail: '已同步 {count} 条薄弱点（{details}）',
      noticeUpdatesSyncedNew: '已同步 {count} 条薄弱点，新建 {created} 个知识点',
      noticeUpdatesSyncedNewDetail: '已同步 {count} 条薄弱点，新建 {created} 个知识点（{details}）',
      updatesDetailSkippedLevel: '{count} 条知识点层级无效跳过',
      updatesDetailSkippedNoChapter: '{count} 条知识点无章可挂跳过',
      updatesDetailSkippedCards: '{count} 张卡片无章可挂跳过',
      updatesSyncedWeakPart: '已同步 {count} 条薄弱点',
      updatesCreatedPointsPart: '，新建 {count} 个知识点',
      updatesCreatedCardsPart: '，新建 {count} 张卡片',
      noticeUpdatesSyncedParts: '{parts}',
      updatesDetailSpecified: '{count} 条按指定章归档',
      updatesDetailSkippedChapter: '{count} 条指定了不存在的章，已按当前章归档',
      updatesDetailBreakpoints: '{count} 条断点已更新',
      updatesDetailBreakpointsSkipped: '{count} 个断点未写入（章节/单元不匹配）',
      updatesDetailBreakpointsFallback: '{count} 个断点按本章「全章」单元写入（unit 名未匹配）',
      updatesDetailFuzzy: '按标题匹配到 {chapters}',
      noticeUpdatesFailed: '同步老师更新失败：{message}',
      noticeBreakpointUnapplied: '断点未写入：没有匹配到章节/单元，更新文件已保留，修正后可再同步。',
      noticeAttachmentsUnrecorded: '资料已发给老师，但会话附件记录失败；学习页可能不显示这份资料。',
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
      noticeNewSessionFailed: '开新会话失败：{message}',
      chapterMoreUnits: '另有 {count} 个小节',
      chapterHideUnits: '收起小节',
      chapterPointCount: '{count} 个知识点',
      chapterSessionCount: '{count} 个会话',
      historySessions: '历史会话 ({count})',
      historyOpen: '打开',
      historyMore: '还有 {count} 个',
      chapterAdd: '添加章节',
      chapterEmpty: '还没有章节，先添加第 1 章。',
      chapterUnitCount: '{count} 个单元',
      chapterDelete: '删除章节',
      unitAdd: '添加单元',
      unitStart: '开始这一段',
      unitReview: '复习这一段',
      unitEdit: '编辑单元',
      unitBreakpointEdit: '编辑断点',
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
      formPersona: '授课老师',
      formPersonaHint: '这位老师的人设与课程补充设定会一起进入本课程的提示词。',
      formPersonaEmpty: '还没有老师人设，先去「老师人设」里新建一位',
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
      noticeArchiveRefreshFailed: '刷新学习档案失败：{message}',
      noticeRepaired: '进度 json 已损坏，已备份为 {file} 并重置。',
      noticeSaveFailed: '保存失败：{message}',
      noticeNoteFailed: '笔记保存失败：{message}',
      noticeNoteReadFailed: '笔记读取失败：{message}',
      noticeCardWritten: '交接卡已写入 {path}',
      noticeCardFailed: '导出失败：{message}',
      noticeWorkspaceUnset: '请先在「编辑课程」里指定工作区文件夹。',
      noticeSessionFailed: '无法打开会话：{message}',
      noticeSessionOpenFailed: '打开历史会话失败：{message}',
      noticeSessionDeleteFailed: '删除学习会话失败：{message}',
      noticeModelSelectFailed: '设置课程模型失败：{message}',
      noticeClassroomModelApplyFailed: '应用本课模型失败：{message}',
      noticeSessionMissing: '上次的会话已不存在，已新建会话',
      noticeRosterConflict: '配置已在磁盘上被修改，已重新加载，请重试刚才的修改',
      noticeArchiveConflict: '学习档案已在磁盘上被修改，已重新加载',
      noticeWorkspaceFailed: '无法打开工作区：{message}',
      noticeRootsInvalid: '资料库根目录需要 1–4 个，并且每个都要填写目录。',
      formRequiredPath: '请填写这一项',
      addendumTitle: '课程补充设定',
      addendumEmpty: '未填写，点这里添加',
      personaButton: '老师人设',
      personaFilterLabel: '老师筛选',
      personaAll: '全部',
      personaCourseCount: '{count} 门',
      personaNoCourses: '这位老师还没有课程',
      personaNoCoursesHint: '新建一门课程，把它挂在「{name}」名下。',
      personaAddCourse: '为此老师新建课程',
      personaUnassigned: '未指定老师',
      headPersona: '授课老师：{name}',
      personaManageTitle: '老师人设',
      personaListTitle: '老师',
      personaBaseName: '通用教学规范',
      personaBaseHint: '所有老师共享',
      personaBaseDescription: '这份规范对所有老师生效：输出纪律、批改原则、诚实底线与档案接口都来自这里。改一次，所有课程同时生效。',
      personaScopeHint: '只影响这位老师名下的课程；课程自己的补充设定继续生效。',
      personaNew: '新建老师',
      personaAvatar: '头像',
      personaName: '名称',
      personaNamePlaceholder: '例如：技能',
      personaNameRequired: '先给这位老师起个名字。',
      personaTagline: '一句话介绍',
      personaTaglinePlaceholder: '例如：从教材到靶场，目标是独立拿 flag',
      personaBody: '人设正文',
      personaBaseBody: '通用规范正文',
      personaDelete: '删除这位老师',
      personaDeleteConfirm: '再点一次确认删除',
      personaDeleteBlocked: '「{name}」名下还有课程，先把课程改挂到别的老师，或删掉课程。',
      personaSaveUnavailable: '保存没有成功，请检查页面是否已刷新',
      teacherModel: '老师模型',
      effortLabel: '思考强度',
      effortDefault: '默认',
      effortUnsupported: '该模型不支持',
      classroomModelHint: '本课设为 {model} · {effort}',
      classroomModelApply: '应用',
      modelFollowDefault: '跟随默认模型',
      modelFollowDefaultWithRoute: '跟随默认模型（{route}）',
      modelUnavailableOption: '当前不可用（{provider}/{model}）',
      modelListLoading: '加载模型列表…',
      modelListError: '模型列表不可用',
      refreshCourse: '刷新课程数据',
      personaTitle: '老师人设',
      personaChars: '{count} 字',
      personaSaved: '已保存，下一轮对话生效',
      personaLoading: '正在读取人设…',
      personaLoadFailed: '读取老师人设失败：{message}',
      personaSaveFailed: '保存老师人设失败：{message}',
      noticePersonaLimit: '老师人设最多 {count} 位',
      noticePersonaBodyFailed: '人设已保存，但正文写入失败：{message}',
      noticePersonaInUse: '这位老师名下还有 {count} 门课程，不能删除',
      restartTitle: '需要重启 DeepSeek Harness',
      restartHint: '学习板块的新版多老师人设需要宿主端一起加载。请退出并重新打开 DeepSeek Harness，再回到这里；重启前不要编辑课程或人设，否则挂载关系可能被旧版宿主丢掉。',
      restartRetry: '重新检测',
      confirmDeleteTeacherTitle: '删除课程？',
      confirmDeleteTeacherBody: '将删除「{name}」的课程与学习档案索引，工作区里的文件不会受影响。',
      confirmDeleteChapterTitle: '删除章节？',
      confirmDeleteChapterBody: '将删除「{name}」及其下的单元与知识点。',
      confirmDeleteSessionTitle: '删除学习会话？',
      confirmDeleteSessionBody: '会从学习页移除该会话，并归档 DSH 原生对话；课程资料、卡片、笔记不会删除。',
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
      crOpenNative: '原版对话',
      crSendResources: '发送资料',
      crSendFailed: '发送资料失败',
      crLeaveNative: '退出课堂',
      crTrace: '思考与工具',
      crTraceReasoning: '思考过程',
      crTraceTools: '工具调用',
      crTraceCalls: '{count} 次工具调用',
      crTraceArguments: '参数',
      crTraceResult: '结果',
      crTraceError: '执行失败',
      crTraceEmptyResult: '没有返回内容',
      crTracePending: '还没有返回结果',
      crDiving: '深度思考中…',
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
      crAttachTitle: '选择资料',
      crAttachSelected: '已选 {count} 份',
      crAttachSearch: '搜索资料…',
      crAttachNoRoots: '这个课程还没有资料库根目录',
      crAttachEmpty: '没有匹配的资料',
      crAttachButton: '资料',
      crAttachReading: '读取资料…',
      crError: '课堂打不开：{message}',
      crOutline: '课堂大纲',
      crOutlineEmpty: '这条消息还没有生成大纲',
      crOutlineResize: '拖动调整大纲宽度（双击恢复默认）',
      crOutlineCollapse: '收起大纲',
      crOutlineExpand: '展开大纲',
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
      visualKindSvg: '结构示意图',
      visualKindHtml: '交互动画',
      visualOpen: '新窗口打开',
      visualLoad: '点击显示图形',
      walkNoteWidth: '拖动调整讲解栏宽度（方向键微调）',
    }

    const en = {
      panel: 'Learning',
      title: 'Learning',
      loading: 'Reading the learning archive…',
      newTeacher: 'New course',
      listLabel: 'Courses',
      listEmptyTitle: 'No courses yet',
      listEmptyHint: 'Add a course with a teacher, a workspace, course notes and 1–4 library roots.',
      neverStudied: 'Not started',
      detailEmptyTitle: 'Select a course',
      detailEmptyHint: 'Pick a course on the left to see chapters, mastery, weak points and notes.',
      metaLine: '{points} knowledge points · {units} units',
      workspaceLabel: 'Workspace',
      archiveLabel: 'Archive folder',
      actionExport: 'Export handoff card',
      actionExportCsv: 'Export CSV',
      actionGenerate: 'Generate',
      generateTitle: 'Background generation',
      generateHint: 'No chat is created. Preview first, then save. Leave source paths empty to use archive notes only.',
      generateKindCards: 'Cards',
      generateKindQuiz: 'Quiz',
      generateQuizTitle: 'Quiz name',
      generateQuizTitleHint: 'Leave empty to use the model title; you can also rename it later',
      generateSources: 'Source paths (one per line, optional)',
      generateSourcesHint: 'e.g. <workspace>\\refs\\slides.pdf',
      generateModel: 'Generation model',
      generatePriceInput: 'Input price / 1M',
      generatePriceOutput: 'Output price / 1M',
      generatePriceHint: 'Estimated with your own unit prices; currency is free-form',
      generateCost: 'Estimated cost {cost}',
      generatePickFromLibrary: 'Pick from library',
      generateTreeSearch: 'Search name or path',
      generateTreeNoMatch: 'No matching material',
      generateNoLibraryFiles: 'No readable .md / .txt / .pdf / .docx / .pptx files in the library; paste an absolute path instead.',
      generateAddPath: 'Add path',
      generateClearPaths: 'Clear paths',
      generatePickedCount: '{count} library files selected',
      generateRootDirectory: 'Root',
      generateProgress: 'Generating… {phase} · {seconds}s elapsed. Closing keeps the job running; reopen to resume.',
      generateSaving: 'Saving…',
      generateCancel: 'Cancel job',
      generateFailedGeneric: 'Generation failed',
      generatePhaseQueued: 'Queued',
      generatePhaseReading: 'Reading sources',
      generatePhaseCondensing: 'Condensing sources',
      generatePhaseGenerating: 'Model generation',
      generatePhaseParsing: 'Parsing and validating',
      generatePhaseDone: 'Done',
      generateCloseRunning: 'The job will keep running in the background; reopen this dialog to resume. Close now?',
      generateCloseUnsaved: 'The preview is unsaved; closing loses it. Close anyway?',
      generateRun: 'Generate',
      generateRunning: 'Generating…',
      generateSave: 'Save to archive',
      generateSaved: 'Saved',
      generateCsv: 'Export CSV',
      generateEmpty: 'Generate a preview first.',
      generateFailed: 'Generation failed: {message}',
      generatePreview: 'Preview',
      generateUsage: 'tokens: in {input} / out {output}',
      generateTypeSingle: 'Single choice',
      generateTypeMulti: 'Multiple choice',
      generateTypeFill: 'Fill blank',
      generateTypeShort: 'Short answer',
      generateTypeBasic: 'Q&A card',
      generateTypeCloze: 'Cloze card',
      generateTypeChoice: 'Choice card',
      generateAnswerHidden: 'Answer keys are saved but hidden from this preview.',
      generateBlankCount: '{count} blanks',
      generateRowsCount: '~{count} rows',
      generateCardFront: 'Front',
      generateCardBack: 'Back',
      generateCardCloze: 'Cloze',
      generateExamTips: 'Exam tips',
      generateRawJson: 'Raw JSON',
      generateCardsUnit: 'cards',
      generateQuizUnit: 'questions',
      generateSectionUnit: 'sections',
      noticeGenerated: 'Saved to the learning archive',
      noticeCsvEmpty: 'No cards to export',
      noticeCsvExported: 'Exported {count} cards',
      actionLibrary: 'Open workspace',
      actionEdit: 'Edit course',
      progressTitle: 'In progress',
      progressCount: '{count} chapters',
      actionContinue: 'Continue',
      progressEmptyTitle: 'No unit in progress',
      progressEmptyHint: 'Start one chapter from the tree below, or add a chapter first.',
      progressNotStarted: 'Progress: not started',
      progressNextKicker: 'Next step',
      progressNextDoneTitle: 'This course is complete',
      progressNextDoneDetail: 'Review the weakest chapter, or use the library for something new.',
      progressNextContinueTitle: 'Continue {chapter} · {unit}',
      progressNextContinueDetail: 'Pick up the classroom where you left off.',
      progressNextContinueBreakpoint: 'Last breakpoint: {text}',
      progressNextReviewTitle: '{count} cards are due',
      progressNextReviewDetail: 'Clear the due cards before starting a new chapter.',
      progressNextReviewAction: 'Review now',
      progressNextStartTitle: 'Start {chapter}',
      progressNextStartDetail: 'This chapter has not started yet. Pick a unit to enter the classroom.',
      progressChapters: 'Chapter progress',
      progressChapterEmpty: 'No chapters yet.',
      progressSessionCount: '{count} sessions',
      progressReview: 'Review',
      progressKnowledgePanel: 'Knowledge mastery',
      progressChapterSelect: 'Choose chapter',
      progressKnowledge: 'Knowledge',
      progressWeak: 'Weak points',
      progressNotes: 'Notes',
      progressViewAll: 'View all',
      progressAllChapters: 'All chapters',
      progressReviewRun: 'Flashcard review',
      progressReviewRunStats: '{count} cards · {correct}/{rated} correct ({percent}%)',
      progressView: 'View',
      progressRecent: 'Recent reviews',
      progressEvidence: 'Recent evidence',
      progressEvidenceAudit: 'Teacher log (debug)',
      progressEvidenceEmpty: 'No teaching evidence yet; records appear here after learning_record is used.',
      progressCoverage: 'Material coverage',
      progressCoverageEmpty: 'No material coverage yet; read and record blocks with learning_read first.',
      coverageStats: '{explained}/{total} blocks explained · {needs} to review',
      coverageNeedsShow: 'Show {count} blocks to review',
      coverageContinue: 'Continue',
      coverageNext: 'Next block: {location}',
      coverageAllExplained: 'All blocks explained',
      coverageOpenSource: 'Open material',
      coverageNeedsEmpty: 'No locatable blocks (old data)',
      progressRefresh: 'Refresh',
      evidenceKindExplained: 'Explanation',
      evidenceKindCheck: 'Check',
      evidenceKindNeedsReview: 'Needs review',
      evidenceKindRecord: 'Record',
      evidenceCorrect: 'Correct',
      evidenceWrong: 'Wrong',
      actionStart: 'Start learning',
      updatedBefore: 'updated {time}',
      masteryTitle: 'Mastery',
      masteryTotal: '{count} knowledge points',
      masteryEmpty: 'No knowledge points yet; add some to count them here.',
      blockCurrent: 'Current chapter',
      blockWeak: 'Weak points and mistakes',
      blockKnowledge: 'Knowledge points',
      knowledgeEmpty: 'No knowledge points yet. Teacher updates will appear here after grading, or start a section from the chapters above.',
      knowledgeChapterEmpty: 'No knowledge points in this chapter yet.',
      knowledgeView: 'View',
      flashButton: 'Flashcards',
      flashMissingCards: 'This chapter still has {count} knowledge points without cards. Ask the teacher to add them.',
      flashMissingCardsAll: 'This scope still has {count} knowledge points without cards. Ask the teacher to add them.',
      flashCardsEmpty: 'No cards in this chapter yet.',
      flashCardsEmptyAll: 'No cards yet.',
      flashProgress: '{current} / {total}',
      flashScopeLabel: 'Flashcard scope',
      flashChaptersLabel: 'Chapter',
      flashScopeChapter: 'This chapter',
      flashScopeAll: 'All',
      flashShuffle: 'Shuffle',
      flashFrontLabel: 'Front',
      flashBackLabel: 'Back',
      flashBackEmpty: 'This card has no back yet; ask the teacher to add one.',
      flashUntitled: 'Untitled card',
      flashAgain: 'Again',
      flashHard: 'Hard',
      flashGood: 'Good',
      flashEasy: 'Easy',
      flashGradeHint: '1 Again · 2 Hard · 3 Good · 4 Easy',
      flashUndo: 'Undo',
      flashUndoEmpty: 'Nothing to undo',
      flashFlipHint: 'Space / Enter to flip · 1–4 to grade · U to undo · → to skip · Esc to exit',
      flashQuestionLabel: 'Question',
      flashFlip: 'Flip',
      flashFlipBack: 'Show question',
      flashModeLabel: 'Mode',
      flashMissingChip: '{count} missing',
      courseTabLibrary: 'Library',
      courseTabStudy: 'Study',
      courseTabReview: 'Review',
      courseTabQuiz: 'Quiz',
      quizGenerate: 'Generate quiz',
      quizRefresh: 'Refresh',
      quizSelect: 'Select quiz',
      quizEmpty: 'No background quiz yet. Generate one, then practice here.',
      quizNoSelection: 'Select a quiz first.',
      quizLoadFailed: 'Failed to load quiz: {message}',
      quizSubmit: 'Submit answers',
      quizSubmitting: 'Grading…',
      quizRetry: 'Retry',
      quizScore: 'Score {score}/{graded} ({total} questions)',
      quizCorrect: 'Correct',
      quizWrong: 'Wrong',
      quizExpected: 'Expected',
      quizReference: 'Reference answer',
      quizUngradedOne: 'No standard answer; self-grade',
      quizUngraded: '{count} questions need self-grading',
      quizSelfMastered: 'Mark as mastered',
      quizSelfReview: 'Mark for review',
      quizSelfRecordedMastered: 'Self-graded: mastered',
      quizSelfRecordedReview: 'Self-graded: needs review',
      quizBlank: 'Blank {index}',
      quizShortPlaceholder: 'Write your answer',
      quizRepairAction: 'Fix quiz card',
      quizRepairTitle: 'Unrendered quiz',
      quizExportCsv: 'Export CSV',
      quizRename: 'Rename',
      quizDelete: 'Delete quiz',
      quizDeleteTitle: 'Delete this quiz?',
      quizDeleteBody: 'Deletes the quiz file “{title}”; attempt history is kept.',
      quizRenamePlaceholder: 'Quiz name',
      quizRenameSave: 'Save name',
      quizRenameCancel: 'Cancel',
      quizRenameFailed: 'Rename failed: {message}',
      quizHistory: 'Quiz history',
      quizHistoryEmpty: 'No submissions yet',
      quizScoreShort: '{score}/{graded} ({total} questions)',
      noticeQuizArchiveUpdated: 'Quiz saved to the archive: {weak} new weak points, {points} knowledge points',
      courseTabProgress: 'Progress',
      courseSettings: 'Course settings',
      studySessions: 'Sessions',
      studyNew: 'New session',
      studyRange: 'Scope',
      studyRangePlaceholder: 'e.g. 5.12; leave blank for the whole chapter',
      studyRangeHint: 'A scope is stored as its own section, so the whole-chapter session stays intact.',
      studyCreate: 'Create & start',
      studyStartTitle: 'Start studying',
      studyNoSession: 'This chapter has no session yet; starting will create the first one.',
      studyHasSession: 'This chapter has {count} session(s).',
      studyEmptyHint: 'Sessions are saved with the course; open one to keep asking the teacher.',
      studyModeMain: 'Main',
      studyModeReview: 'Review',
      studyModeLabel: 'Mode',
      studyFilesLabel: 'Resources (optional)',
      studyFilesHint: 'References and excerpts are sent to the teacher after the session starts',
      studyAttachmentCount: '{count} resources',
      studySessionIndex: 'Session {index}/{count}',
      studyGroupCount: '{count} session(s)',
      studyFilesEmpty: 'No resources selected yet. Pick some in the Resources tab.',
      studyChooseFiles: 'Choose in Resources',
      librarySelectionLimit: 'Select at most {count} resources. Use the current selection first.',
      libraryPreview: 'Preview',
      libraryOverview: 'Overview',
      libraryOverviewHint: 'Select a material on the left, then generate or inspect its overview.',
      libraryOverviewGenerate: 'Generate overview',
      libraryOverviewRegenerate: 'Regenerate overview',
      libraryOverviewGenerating: 'Generating overview…',
      libraryOverviewDelete: 'Delete overview',
      libraryOverviewEmpty: 'This material has no overview yet.',
      libraryOverviewFailed: 'Overview generation failed: {message}',
      libraryOverviewFull: 'Full text',
      libraryOverviewRange: 'Range',
      libraryOverviewRangeHint: 'e.g. 1-6 or 1,3,5; empty means full text',
      libraryOverviewRangePdfOnly: 'Page range is PDF-only',
      libraryOverviewPhase: 'Phase: {phase}',
      libraryOverviewUnlocated: 'No source location returned',
      libraryFocusLocation: 'Location: {location}',
      libraryOverviewCoverage: 'Coverage: {explained}/{total} explained · {needs} to review',
      libraryOverviewStale: 'Material changed; regenerate this overview',
      libraryPreviewHint: 'Pick a resource on the left to preview it.',
      libraryPreviewLoading: 'Reading…',
      libraryPreviewFailed: 'Could not read: {message}',
      libraryPreviewRetry: 'Retry',
      libraryTypeFile: 'FILE',
      libraryBinaryHint: 'Text preview is unavailable for this type; open the library or reference it directly.',
      libraryOpenPdf: 'Open PDF in a new window',
      libraryExcerptEmpty: 'This file has no displayable text excerpt.',
      libraryExcerptTruncated: 'Only the first 32 KB is shown.',
      libraryUseOne: 'Reference in session',
      librarySelectedCount: '{count} selected',
      librarySelectFile: 'Select {name}',
      librarySearchPlaceholder: 'Search file or folder…',
      librarySearchEmpty: 'No matching resources',
      libraryUseSelected: 'Ask with resources',
      libraryClear: 'Clear',
      libraryShowMore: 'Show more ({count} left)',
      studyStart: 'Start session',
      studyCancel: 'Cancel',
      studyChapter: 'Chapter',
      chapterManage: 'Chapters',
      homeMyCourses: 'My courses',
      homeOverview: 'Overview',
      homeCourses: 'Courses',
      homeActive: 'In progress',
      homePoints: 'Topics',
      homeDue: 'Due',
      flashModeToday: 'Today',
      flashModeCram: 'Cram',
      flashModeMistake: 'Mistakes',
      flashTodayEmpty: 'Nothing due today',
      flashMistakeEmpty: 'No mistakes to retry',
      flashDueCount: '{count} due',
      flashNewCount: '{count} new',
      flashDoneTitle: 'Round complete',
      flashStats: 'Again {again} · Hard {hard} · Good {good} · Easy {easy} · Skipped {skipped}',
      flashDoneRetry: 'Retry only the ones I forgot',
      flashDoneAgain: 'Another round',
      flashExit: 'Exit',
      flashEmpty: 'No cards or knowledge points in this scope.',
      flashRateFailed: 'Could not record the rating: {message}',
      flashRateNotSaved: 'The rating was not written to the archive. Refresh and try again.',
      flashActionMissing: 'This action has no handler wired up, so nothing was saved (plugin versions disagree).',
      flashUndoFailed: 'Could not undo: {message}',
      levelAutoTag: 'Cards',
      levelAutoHint: 'Flashcard reviews say “{level}”. Click to drop the manual mark and follow the reviews again.',
      levelEditHint: 'Click to change this knowledge point’s mastery',
      kpFilterLabel: 'Filter knowledge points',
      kpFilterAll: 'All',
      kpFilterNoCards: 'No cards',
      kpFilterNeedsWork: 'Needs work',
      kpFilterNotUnderstood: 'Not understood',
      kpFilterEmpty: 'No knowledge point matches this filter',
      kpGroupOther: 'Ungrouped',
      cardsButton: 'Cards {count}',
      cardsTitle: 'Cards',
      cardsTotal: '{count} in total',
      cardsFilterAll: 'All {count}',
      cardsFilterIssues: 'With issues {count}',
      cardsFilterUnrated: 'Never reviewed {count}',
      cardsSelectAll: 'Select all',
      cardsSelectNone: 'Clear selection',
      cardsSelectOne: 'Select this card',
      cardsSelected: '{count} selected',
      cardsDeleteSelected: 'Delete selected',
      cardsDeleteOne: 'Delete this card',
      cardsEmpty: 'No cards in this scope',
      cardsTypeBasic: 'Basic',
      cardsTypeCloze: 'Cloze',
      cardsUnrated: 'Not reviewed',
      choicePickHint: 'Pick an option; the app grades it for you',
      choiceCorrect: 'Correct',
      choiceWrong: 'Wrong — the answer is {answer}',
      choiceNext: 'Next',
      crMakeCards: 'Make cards',
      crMakeCardsHint: 'Card-writing pass only: turn this chapter into atomic review cards, then report how many were added and how many were skipped as duplicates',
      cardCount: '{count} cards',
      cardCountHint: 'This knowledge point is split into {count} review cards',
      flashDelete: 'Delete this card',
      flashDeleteConfirm: 'Confirm delete',
      qualityEmptyBack: 'This card has no answer; ask the teacher to add one.',
      qualityMultiFact: 'This card packs several facts; split it into a few.',
      qualityDuplicate: 'Another card asks the same thing; delete one of them.',
      qualityTooLong: 'This card is long; trim it until it reads at a glance.',
      qualityNoContext: 'The prompt uses a pronoun; name the thing instead.',
      qualityRawMath: 'LaTeX is not wrapped in $…$, so it shows as raw text.',
      qualityNoSource: 'Add one quoted line from the source.',
      qualityVagueBlank: 'The blank is an explanatory phrase, so there is no single answer; blank a term, number or symbol instead.',
      qualityLongBlank: 'The blank is too long to guess; the reader cannot tell what to fill in.',
      qualityFragmentedEnum: 'A list-type point was split into several single-blank cards; merge them into one multi-blank card.',
      qualityTooManyCards: 'This point has too many cards; it was probably chopped up.',
      flashRated: '{count} rated',
      flashAccuracy: '{percent}% correct first try',
      flashElapsed: '{minutes} min',
      flashHeatHint: 'Ratings per day over the last 30 days',
      flashHeatDay: '{count} ratings',
      levelShortMastered: 'Mastered',
      levelShortBasic: 'Basic',
      levelShortNeedsWork: 'Needs work',
      levelShortNotUnderstood: 'Not understood',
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
      noticeUpdatesSyncedDetail: 'Synced {count} weak points ({details})',
      noticeUpdatesSyncedNew: 'Synced {count} weak points and created {created} knowledge points',
      noticeUpdatesSyncedNewDetail: 'Synced {count} weak points and created {created} knowledge points ({details})',
      updatesDetailSkippedLevel: '{count} knowledge points skipped for an invalid level',
      updatesDetailSkippedNoChapter: '{count} knowledge points skipped with no chapter to attach',
      updatesDetailSkippedCards: '{count} cards skipped with no chapter to attach',
      updatesSyncedWeakPart: 'Synced {count} weak points',
      updatesCreatedPointsPart: ', created {count} knowledge points',
      updatesCreatedCardsPart: ', created {count} cards',
      noticeUpdatesSyncedParts: '{parts}',
      updatesDetailSpecified: '{count} archived under the specified chapter',
      updatesDetailSkippedChapter: '{count} named a missing chapter and went to the current chapter',
      updatesDetailBreakpoints: '{count} breakpoint record(s) updated',
      updatesDetailBreakpointsSkipped: '{count} breakpoints skipped (no matching chapter or unit)',
      updatesDetailBreakpointsFallback: '{count} breakpoints written to the chapter 全章 unit (unit name not found)',
      updatesDetailFuzzy: 'Matched by title: {chapters}',
      noticeUpdatesFailed: 'Could not sync teacher updates: {message}',
      noticeBreakpointUnapplied: 'Breakpoints not saved: no matching chapter or unit; the update file was kept for retry.',
      noticeAttachmentsUnrecorded: 'The resources were sent, but the session attachment record failed; the learning page may not list them.',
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
      noticeNewSessionFailed: 'Could not open a new session: {message}',
      chapterMoreUnits: '{count} more sections',
      chapterHideUnits: 'Hide sections',
      chapterPointCount: '{count} knowledge points',
      chapterSessionCount: '{count} sessions',
      historySessions: 'Sessions ({count})',
      historyOpen: 'Open',
      historyMore: '{count} more',
      chapterAdd: 'Add chapter',
      chapterEmpty: 'No chapters yet — add chapter 1.',
      chapterUnitCount: '{count} units',
      chapterDelete: 'Delete chapter',
      unitAdd: 'Add unit',
      unitStart: 'Start this part',
      unitReview: 'Review this part',
      unitEdit: 'Edit unit',
      unitBreakpointEdit: 'Edit breakpoint',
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
      formPersona: 'Teacher',
      formPersonaHint: 'This teacher persona and the course notes both go into this course prompt.',
      formPersonaEmpty: 'No teacher persona yet — create one under “Teacher personas”',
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
      noticeArchiveRefreshFailed: 'Could not refresh the learning archive: {message}',
      noticeRepaired: 'progress.json was corrupt; it was backed up as {file} and reset.',
      noticeSaveFailed: 'Saving failed: {message}',
      noticeNoteFailed: 'Could not save the note: {message}',
      noticeNoteReadFailed: 'Could not read the note: {message}',
      noticeCardWritten: 'Handoff card written to {path}',
      noticeCardFailed: 'Export failed: {message}',
      noticeWorkspaceUnset: 'Set a workspace folder in “Edit course” first.',
      noticeSessionFailed: 'Could not open the session: {message}',
      noticeSessionOpenFailed: 'Could not open the historical session: {message}',
      noticeSessionDeleteFailed: 'Could not delete the learning session: {message}',
      noticeModelSelectFailed: 'Could not apply the course model: {message}',
      noticeClassroomModelApplyFailed: 'Could not apply this course model to the session: {message}',
      noticeSessionMissing: 'The previous session no longer exists; a new session was created.',
      noticeRosterConflict: 'The configuration was changed on disk and has been reloaded. Retry the change you just made.',
      noticeArchiveConflict: 'The learning archive was changed on disk and has been reloaded.',
      noticeWorkspaceFailed: 'Could not open the workspace: {message}',
      noticeRootsInvalid: 'Keep 1–4 library roots and fill in a directory for each.',
      formRequiredPath: 'This field is required',
      addendumTitle: 'Course notes',
      addendumEmpty: 'Not set — click to add',
      personaButton: 'Teacher personas',
      personaFilterLabel: 'Teacher filter',
      personaAll: 'All',
      personaCourseCount: '{count} courses',
      personaNoCourses: 'This teacher has no courses yet',
      personaNoCoursesHint: 'Create a course and assign it to “{name}”.',
      personaAddCourse: 'New course for this teacher',
      personaUnassigned: 'No teacher assigned',
      headPersona: 'Teacher: {name}',
      personaManageTitle: 'Teacher personas',
      personaListTitle: 'Teachers',
      personaBaseName: 'Shared teaching discipline',
      personaBaseHint: 'Shared by every teacher',
      personaBaseDescription: 'This discipline applies to every teacher: output rules, grading principles, honesty and the archive interface come from here. Edit once, all courses follow.',
      personaScopeHint: 'Affects only the courses of this teacher; each course keeps its own notes.',
      personaNew: 'New teacher',
      personaAvatar: 'Avatar',
      personaName: 'Name',
      personaNamePlaceholder: 'e.g. Skills',
      personaNameRequired: 'Give this teacher a name first.',
      personaTagline: 'One-line intro',
      personaTaglinePlaceholder: 'e.g. From the book to the range: capture flags on your own',
      personaBody: 'Persona prompt',
      personaBaseBody: 'Shared discipline prompt',
      personaDelete: 'Delete this teacher',
      personaDeleteConfirm: 'Click again to confirm',
      personaDeleteBlocked: '“{name}” still teaches a course. Move those courses to another teacher or delete them first.',
      personaSaveUnavailable: 'The save did not go through; check whether the page has been refreshed',
      teacherModel: 'Teacher model',
      effortLabel: 'Reasoning effort',
      effortDefault: 'Default',
      effortUnsupported: 'Not supported by this model',
      classroomModelHint: 'This course is set to {model} · {effort}',
      classroomModelApply: 'Apply',
      modelFollowDefault: 'Follow default',
      modelFollowDefaultWithRoute: 'Follow default ({route})',
      modelUnavailableOption: 'Unavailable ({provider}/{model})',
      modelListLoading: 'Loading models…',
      modelListError: 'Models unavailable',
      refreshCourse: 'Refresh course data',
      personaTitle: 'Teacher persona',
      personaChars: '{count} characters',
      personaSaved: 'Saved; applies to the next turn',
      personaLoading: 'Reading the persona…',
      personaLoadFailed: 'Could not read the teacher persona: {message}',
      personaSaveFailed: 'Could not save the teacher persona: {message}',
      noticePersonaLimit: 'At most {count} teacher personas',
      noticePersonaBodyFailed: 'The persona was saved, but its prompt body failed to write: {message}',
      noticePersonaInUse: 'This teacher still teaches {count} course(s) and cannot be deleted',
      restartTitle: 'Restart DeepSeek Harness',
      restartHint: 'The multi-teacher persona UI needs the matching Host half. Quit and reopen DeepSeek Harness, then come back. Do not edit courses or personas before the restart, or an older Host may drop the assignments.',
      restartRetry: 'Check again',
      confirmDeleteTeacherTitle: 'Delete this course?',
      confirmDeleteTeacherBody: 'Deletes “{name}” and its learning archive index. Files in the workspace are untouched.',
      confirmDeleteChapterTitle: 'Delete this chapter?',
      confirmDeleteChapterBody: 'Deletes “{name}”, its units and their knowledge points.',
      confirmDeleteSessionTitle: 'Delete this learning session?',
      confirmDeleteSessionBody: 'Removes the session from the learning page and archives the native DSH conversation. Course resources, cards and notes are kept.',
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
      crOpenNative: 'Native chat',
      crSendResources: 'Send resources',
      crSendFailed: 'Sending resources failed',
      crLeaveNative: 'Leave classroom',
      crTrace: 'Reasoning & tools',
      crTraceReasoning: 'Reasoning',
      crTraceTools: 'Tool calls',
      crTraceCalls: '{count} tool calls',
      crTraceArguments: 'Arguments',
      crTraceResult: 'Result',
      crTraceError: 'failed',
      crTraceEmptyResult: 'No output returned',
      crTracePending: 'No result yet',
      crDiving: 'Deep diving…',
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
      crAttachTitle: 'Pick resources',
      crAttachSelected: '{count} selected',
      crAttachSearch: 'Search resources…',
      crAttachNoRoots: 'This course has no library roots yet',
      crAttachEmpty: 'No matching resources',
      crAttachButton: 'Resources',
      crAttachReading: 'Reading…',
      crError: 'Could not open the classroom: {message}',
      crOutline: 'Class outline',
      crOutlineEmpty: 'No outline yet for this conversation',
      crOutlineResize: 'Drag to resize the outline (double-click to reset)',
      crOutlineCollapse: 'Collapse outline',
      crOutlineExpand: 'Expand outline',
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
      visualKindSvg: 'Diagram',
      visualKindHtml: 'Interactive',
      visualOpen: 'Open in window',
      visualLoad: 'Show figure',
      walkNoteWidth: 'Drag to resize the note column (arrow keys to nudge)',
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

    function csvCell(value) {
      const text = value === null || value === undefined ? '' : String(value)
      return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text
    }

    function downloadCsv(filename, rows) {
      const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = filename
      anchor.style.display = 'none'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }

    function cardsCsvRows(cards) {
      return [['type', 'front', 'back', 'cloze', 'options', 'answer', 'point']].concat(asArray(cards).map((card) => [
        asText(card.type),
        asText(card.front),
        asText(card.back),
        asText(card.cloze),
        asArray(card.options).join(' | '),
        asText(card.answer),
        asText(card.pointTitle) || asText(card.point),
      ]))
    }

    function quizCsvRows(quiz) {
      const questions = asArray(quiz && quiz.questions)
      return [['type', 'stem', 'options', 'blanks', 'rows']].concat(questions.map((question) => [
        asText(question.type),
        asText(question.stem),
        asArray(question.options).join(' | '),
        question.blanks === undefined ? '' : String(question.blanks),
        question.rows === undefined ? '' : String(question.rows),
      ]))
    }

    function quizOptionText(option) {
      if (option === null || option === undefined) return ''
      if (typeof option === 'string') return option
      if (typeof option === 'object') return asText(option.text) || asText(option.label)
      return String(option)
    }

    function quizExpectedText(question, expected) {
      const values = asArray(expected)
      if (values.length === 0) return ''
      const kind = asText(question && question.type)
      if (kind === 'single_choice' || kind === 'choice' || kind === 'multiple_choice' || kind === 'multi_choice') {
        return values.map((value) => /^\d+$/.test(String(value)) ? String.fromCharCode(65 + Number(value)) : String(value)).join(', ')
      }
      return values.join(', ')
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

    function seedPersonas() {
      return [
        { id: 'persona-undergrad', name: '专业课', tagline: '操作系统 / 算法 / 密码学 / 网络安全：以课件为准，目标高分', accent: 0, avatar: '', createdAt: nowIso(), updatedAt: nowIso() },
        { id: 'persona-ctf', name: '技能', tagline: 'CTF 与网安实战：从教材到靶场，独立拿 flag', accent: 5, avatar: '', createdAt: nowIso(), updatedAt: nowIso() },
        { id: 'persona-japanese', name: '二外', tagline: '日语：从五十音到能读能听，按目标等级推进', accent: 2, avatar: '', createdAt: nowIso(), updatedAt: nowIso() },
      ]
    }

    function seedRoster() {
      return {
        version: 2,
        personas: seedPersonas(),
        teachers: [{
          id: 'teacher-d',
          name: '专业课',
          course: '算法设计与分析',
          personaId: 'persona-undergrad',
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

    /**
     * A host that has not migrated its roster yet still gets a usable page:
     * the three catalog personas are synthesized and every course is assigned
     * to the undergraduate one. The next roster save persists them.
     */
    function withCatalogPersonas(roster) {
      const personas = asArray(roster.personas)
      if (personas.length > 0) return roster
      const seeded = seedPersonas()
      return Object.assign({}, roster, {
        version: 2,
        personas: seeded,
        teachers: asArray(roster.teachers).map((teacher) => {
          const legacy = asText(teacher.personaId).trim() === ''
          const name = asText(teacher.name).trim()
          return Object.assign({}, teacher, {
            personaId: legacy ? seeded[0].id : teacher.personaId,
            name: legacy && (name === '' || name === 'D老师') ? seeded[0].name : teacher.name,
          })
        }),
      })
    }

    function normalizePersona(value, index) {
      const id = asText(value && value.id).trim()
      const name = asText(value && value.name).trim().slice(0, PERSONA_NAME_MAX)
      return {
        id: id === '' ? uid('persona') : id,
        name,
        tagline: asText(value && value.tagline).trim().slice(0, PERSONA_TAGLINE_MAX),
        accent: value && Number.isInteger(value.accent) ? value.accent : index % ACCENTS.length,
        avatar: normalizeAvatar(value && value.avatar),
        createdAt: asText(value && value.createdAt) || nowIso(),
        updatedAt: asText(value && value.updatedAt) || nowIso(),
      }
    }

    function makePersona(values, index) {
      const persona = normalizePersona(values, index)
      return Object.assign({}, persona, { updatedAt: nowIso() })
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

    function normalizeTeacherModel(value) {
      if (!value || typeof value !== 'object') return null
      const provider = asText(value.provider).trim()
      const model = asText(value.model).trim()
      if (provider === '' || model === '') return null
      const effort = typeof value.reasoningEffort === 'string' ? value.reasoningEffort.trim() : ''
      return { provider, model, reasoningEffort: effort === '' ? null : effort }
    }

    function normalizeModelReasoning(value) {
      if (!value || typeof value !== 'object') return null
      const efforts = asArray(value.efforts).map((effort) => ({
        id: asText(effort.id).trim(),
        name: asText(effort.name).trim(),
      })).filter((effort) => effort.id !== '')
      if (efforts.length === 0) return null
      return {
        efforts,
        defaultEffort: asText(value.defaultEffort).trim() || null,
      }
    }

    function modelInfoFor(models, selection) {
      if (selection === null || selection === undefined) return null
      for (const group of asArray(models && models.groups)) {
        if (group.id !== selection.provider) continue
        const model = asArray(group.models).find((item) => item.id === selection.model)
        if (model !== undefined) return { group, model }
      }
      return null
    }

    function modelSelectionDisplay(models, selection, t) {
      if (selection === null || selection === undefined) return { model: '', effort: t('effortDefault') }
      const found = modelInfoFor(models, selection)
      const modelName = found === null ? selection.provider + '/' + selection.model : found.model.name
      let effort = t('effortDefault')
      if (selection.reasoningEffort !== null && selection.reasoningEffort !== undefined) {
        const record = found === null || found.model.reasoning === null
          ? null
          : found.model.reasoning.efforts.find((item) => item.id === selection.reasoningEffort)
        effort = record === undefined || record === null ? selection.reasoningEffort : record.name
      }
      return { model: modelName, effort }
    }

    function sameModelSelection(left, right) {
      const a = normalizeTeacherModel(left)
      const b = normalizeTeacherModel(right)
      if (a === null || b === null) return a === b
      return a.provider === b.provider
        && a.model === b.model
        && (a.reasoningEffort || null) === (b.reasoningEffort || null)
    }

    function makeTeacher(values, index) {
      const workspace = asText(values.workspace).trim()
      const roots = asArray(values.roots).map(normalizeRoot).filter(Boolean).slice(0, MAX_ROOTS)
      return {
        id: asText(values.id) || uid('teacher'),
        name: asText(values.name).trim(),
        course: asText(values.course).trim(),
        personaId: asText(values.personaId).trim(),
        persona: asText(values.persona),
        addendum: normalizeAddendum(values.addendum),
        workspace,
        roots,
        accent: Number.isInteger(values.accent) ? values.accent : index % ACCENTS.length,
        model: normalizeTeacherModel(values.model),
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
        cards: [],
        notes: [],
        reviewRuns: [],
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

    /** The chapter-wide unit (`全章`), or the effective unit when it has none. */
    function allChapterUnitOf(chapter) {
      const units = asArray(chapter && chapter.units)
      return units.find((unit) => asText(unit.title).trim() === '全章') || primaryUnitOf(chapter)
    }

    /** A hidden all-chapter unit; it carries sessionId, breakpoint, points and notes. */
    function hiddenChapterUnit() {
      return {
        id: uid('unit'),
        title: '全章',
        mode: 'main',
        status: 'not-started',
        sessionId: null,
        sessions: [],
        breakpoint: '',
        updatedAt: nowIso(),
      }
    }

    /** Normalize one library reference list; max 20, same path counted once. */
    function normalizeAttachmentList(files) {
      const result = []
      const seen = new Set()
      for (const file of asArray(files)) {
        if (file === null || file === undefined || typeof file !== 'object') continue
        const path = asText(file.path).trim()
        const rootPath = asText(file.rootPath).trim()
        if (path === '' || rootPath === '') continue
        if (seen.has(path)) continue
        seen.add(path)
        result.push({
          rootId: asText(file.rootId),
          rootPath,
          title: asText(file.title) || basenameOf(path),
          relative: asText(file.relative),
          path,
        })
        if (result.length >= 20) break
      }
      return result
    }

    /** Append or touch a unit's session record; ids are unique and attachments merge by path. */
    function recordUnitSession(unit, sessionId, mode, timestamp, attachments) {
      if (unit === null || unit === undefined || typeof sessionId !== 'string' || sessionId === '') return
      const at = asText(timestamp) || nowIso()
      const sessionMode = mode === 'review' ? 'review' : 'main'
      const incoming = normalizeAttachmentList(attachments)
      const sessions = asArray(unit.sessions).map((session) => Object.assign({}, session))
      const existing = sessions.find((session) => session.id === sessionId)
      if (existing === undefined) {
        sessions.push({
          id: sessionId,
          createdAt: at,
          lastActiveAt: at,
          mode: sessionMode,
          attachments: incoming,
        })
      } else {
        existing.lastActiveAt = at
        existing.mode = sessionMode
        if (incoming.length > 0) {
          const merged = asArray(existing.attachments).slice()
          for (const file of incoming) {
            if (!merged.some((item) => item.path === file.path)) merged.push(file)
          }
          existing.attachments = normalizeAttachmentList(merged)
        } else if (!Array.isArray(existing.attachments)) {
          existing.attachments = []
        }
      }
      unit.sessions = sessions
    }

    /** Find a session record across all units of an archive. */
    function findSessionRecord(archive, sessionId) {
      if (sessionId === null || sessionId === undefined || archive === null || archive === undefined) return null
      for (const row of allUnits(archive)) {
        const session = asArray(row.unit.sessions).find((item) => item.id === sessionId)
        if (session !== undefined) return session
      }
      return null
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
     * Apply `updates/*.json` breakpoint records to a draft archive. A record
     * may name a chapter and unit. A missing chapter is skipped. When the unit
     * is omitted, the chapter's active/primary unit is used. A named unit that
     * does not exist falls back to the chapter's `全章` unit (or its effective
     * unit when there is none) and is counted as `fallback`, so the page can
     * say why the text went where it did. Returns
     * { applied, skipped, fallback }.
     */
    function applyBreakpoints(draft, breakpoints, fallback) {
      let applied = 0
      let skipped = 0
      let fallbackCount = 0
      for (const item of asArray(breakpoints)) {
        if (item === null || item === undefined || typeof item !== 'object') continue
        const chapterTitle = typeof item.chapter === 'string' ? item.chapter : ''
        const unitTitle = typeof item.unit === 'string' ? item.unit : ''
        const text = typeof item.text === 'string' ? item.text : ''
        if (text === '') continue
        let chapter = null
        if (chapterTitle !== '') {
          const match = matchChapterByTitle(draft, chapterTitle)
          if (match === null) {
            skipped += 1
            continue
          }
          chapter = match.chapter
        }
        let unit = null
        if (chapter !== null) {
          if (asArray(chapter.units).length === 0) ensureChapterTarget(chapter)
          const units = asArray(chapter.units)
          const active = units
            .filter((row) => row.status === 'learning' || row.status === 'review')
            .sort((left, right) => String(right.updatedAt || '').localeCompare(String(left.updatedAt || '')))[0] || null
          if (unitTitle === '') {
            unit = active || primaryUnitOf(chapter)
          } else {
            const needle = unitTitle.replace(/\s+/g, '')
            const exact = units.find((row) => asText(row.title).trim() === unitTitle)
            const fuzzy = exact === undefined
              ? units.find((row) => asText(row.title).replace(/\s+/g, '').includes(needle))
              : undefined
            if (exact !== undefined || fuzzy !== undefined) {
              unit = exact === undefined ? fuzzy : exact
            } else {
              unit = allChapterUnitOf(chapter)
              if (unit !== null) fallbackCount += 1
            }
          }
        } else if (fallback.unitId !== null) {
          const row = findUnitIn(draft, fallback.unitId)
          unit = row === null ? null : row.unit
        }
        if (unit === null) {
          skipped += 1
          continue
        }
        unit.breakpoint = text
        unit.updatedAt = nowIso()
        if (unit.status === 'not-started' || unit.status === undefined || unit.status === null || unit.status === '') {
          unit.status = 'learning'
        }
        applied += 1
      }
      return { applied, skipped, fallback: fallbackCount }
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
      const rawCards = payload.cards === undefined ? [] : payload.cards
      const rawBreakpoints = []
      if (payload.breakpoint !== undefined) {
        if (Array.isArray(payload.breakpoint)) rawBreakpoints.push(...payload.breakpoint)
        else rawBreakpoints.push(payload.breakpoint)
      }
      if (Array.isArray(payload.breakpoints)) rawBreakpoints.push(...payload.breakpoints)
      if (!Array.isArray(rawWeak) || !Array.isArray(rawMastery) || !Array.isArray(rawCards)) {
        throw new Error('更新文件 ' + file.name + ' 的 weak/mastery/cards 必须是数组')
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
        mastery.push({
          point: item.point.trim(),
          level: syncLevelOf(item.level),
          chapter: typeof item.chapter === 'string' ? item.chapter.trim() : '',
        })
      }
      const cards = []
      for (const item of rawCards) {
        if (item === null || typeof item !== 'object') {
          throw new Error('更新文件 ' + file.name + ' 的 cards 条目无效')
        }
        const requested = item.type === 'cloze' ? 'cloze' : (item.type === 'choice' ? 'choice' : 'basic')
        const front = typeof item.front === 'string' ? item.front.trim() : ''
        const cloze = typeof item.cloze === 'string' ? item.cloze.trim() : ''
        const options = Array.isArray(item.options)
          ? item.options.map((option) => {
              if (option === null || typeof option !== 'object') return null
              const label = typeof option.label === 'string' ? option.label.trim() : ''
              const text = typeof option.text === 'string' ? option.text.trim() : ''
              return label === '' || text === '' ? null : { label, text }
            }).filter(Boolean)
          : []
        const answer = Array.isArray(item.answer)
          ? item.answer.map((label) => (typeof label === 'string' ? label.trim() : '')).filter((label) => label !== '')
          : []
        const choiceOk = options.length >= 2 && answer.length >= 1
          && answer.every((label) => options.some((option) => option.label === label))
        const type = requested === 'choice' && !choiceOk ? 'basic' : requested
        // A cloze card may carry an empty front; a card with nothing to show is invalid.
        if (front === '' && !(type === 'cloze' && cloze !== '')) {
          throw new Error('更新文件 ' + file.name + ' 的 cards 条目缺 front（cloze 卡需给 cloze）')
        }
        const quote = item.source !== null && item.source !== undefined && typeof item.source === 'object'
          && typeof item.source.quote === 'string' ? item.source.quote.trim() : ''
        cards.push({
          type,
          front,
          back: typeof item.back === 'string' ? item.back : '',
          cloze,
          options: type === 'choice' ? options : [],
          answer: type === 'choice' ? answer : [],
          quote,
          point: typeof item.point === 'string' ? item.point.trim() : '',
          chapter: typeof item.chapter === 'string' ? item.chapter.trim() : '',
        })
      }
      const breakpoints = []
      for (const item of rawBreakpoints) {
        if (typeof item === 'string') {
          const text = item.trim()
          if (text !== '') breakpoints.push({ chapter: '', unit: '', text: text.slice(0, 500) })
          continue
        }
        if (item === null || typeof item !== 'object') continue
        const text = typeof item.text === 'string' ? item.text.trim() : ''
        if (text === '') continue
        breakpoints.push({
          chapter: typeof item.chapter === 'string' ? item.chapter.trim() : '',
          unit: typeof item.unit === 'string' ? item.unit.trim() : '',
          text: text.slice(0, 500),
        })
      }
      return { weak, mastery, cards, breakpoints }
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
        const level = effectiveLevelOf(archive, point)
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

    function findPersona(roster, personaId) {
      return asArray(roster && roster.personas).find((persona) => persona.id === personaId) || null
    }

    /** The persona teaching one course; a dangling id falls back to the first. */
    function personaOfTeacher(roster, teacher) {
      if (teacher === null || teacher === undefined) {
        return asArray(roster && roster.personas)[0] || null
      }
      return findPersona(roster, teacher.personaId) || asArray(roster && roster.personas)[0] || null
    }

    /** A persona rendered through the course-avatar component. */
    function personaAsTeacher(persona) {
      const name = persona === null || persona === undefined ? TEACHER_NAME : asText(persona.name)
      return {
        name,
        course: name,
        avatar: persona === null || persona === undefined ? '' : asText(persona.avatar),
        accent: persona === null || persona === undefined ? 0 : persona.accent,
      }
    }

    function personaNameOf(roster, teacher) {
      const persona = personaOfTeacher(roster, teacher)
      return persona === null || asText(persona.name).trim() === '' ? TEACHER_NAME : persona.name.trim()
    }

    /**
     * What a course shows as its avatar: the teacher persona's avatar, never a
     * course-owned image. Courses without a persona avatar fall back to their
     * own course initial, which keeps the four cards distinct.
     */
    function courseAvatarView(teacher, persona) {
      if (teacher === null || teacher === undefined) return teacher
      const avatar = persona === null || persona === undefined ? '' : asText(persona.avatar)
      return Object.assign({}, teacher, { avatar })
    }

    // ------------------------------------------------------------------
    // Generated content (always Chinese: it is course material, not UI copy)
    // ------------------------------------------------------------------

    const MODE_ZH = { main: '主线', review: '复习' }
    const EVIDENCE_KIND_KEY = {
      explained: 'evidenceKindExplained',
      check: 'evidenceKindCheck',
      'needs-review': 'evidenceKindNeedsReview',
    }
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
    function buildPrompt(teacher, persona, archive, chapter, unit, mode) {
      const lines = []
      lines.push('【学习板块 · 开场指令】')
      const teacherName = persona === null || persona === undefined || asText(persona.name).trim() === ''
        ? (teacher.name || TEACHER_NAME)
        : persona.name.trim()
      lines.push('老师：' + teacherName + '｜课程：' + (teacher.course || '（未填写）'))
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
      lines.push('每段结束时按学习档案接口把成果直接落盘：updates JSON（薄弱点、掌握度、闪卡、断点）＋ 本章笔记逐节补写。不要在回复里输出交接卡或让我转贴，页面会自动同步。')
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

    class ConflictError extends Error {
      constructor(rev, data) {
        super('revision-conflict')
        this.name = 'ConflictError'
        this.code = 'revision-conflict'
        this.rev = rev
        this.data = data
      }
    }

    function isConflict(error) {
      return error !== null && error !== undefined && error.code === 'revision-conflict'
    }

    async function requestJson(path, options) {
      const response = await fetch(API + path, options)
      let payload = null
      try {
        payload = await response.json()
      } catch (error) {
        payload = null
      }
      if (!response.ok) {
        if (response.status === 409 && payload !== null && payload.code === 'revision-conflict') {
          throw new ConflictError(payload.rev, payload.data)
        }
        const message = payload && payload.error && payload.error.message
          ? payload.error.message
          : 'HTTP ' + response.status
        const error = new Error(message)
        error.status = response.status
        throw error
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

    async function apiBlob(path, params) {
      const query = new URLSearchParams()
      const source = params === undefined ? {} : params
      for (const key of Object.keys(source)) {
        const value = source[key]
        if (value === undefined || value === null || value === '') continue
        query.set(key, String(value))
      }
      const text = query.toString()
      const response = await fetch(API + path + (text === '' ? '' : '?' + text), {
        method: 'GET',
        headers: { accept: 'application/pdf' },
      })
      if (!response.ok) {
        let payload = null
        try { payload = await response.json() } catch (error) { payload = null }
        const message = payload && payload.error && payload.error.message ? payload.error.message : 'HTTP ' + response.status
        const failure = new Error(message)
        failure.status = response.status
        throw failure
      }
      return await response.blob()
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
        rosterRev: 0,
        archives: {},
        archiveRevs: {},
        archiveInfo: {},
        notes: {},
        updates: {},
        evidence: {},
        coverage: {},
        library: {},
        notice: null,
        classroom: null,
        nativeSessionId: null,
        hostReady: null,
        models: { status: 'loading', groups: [], default: null, error: null },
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

      function setArchiveRevision(teacherId, archive, rev) {
        const archives = Object.assign({}, state.archives)
        archives[teacherId] = archive
        const archiveRevs = Object.assign({}, state.archiveRevs)
        archiveRevs[teacherId] = Number.isInteger(rev) && rev >= 0 ? rev : 0
        patch({ archives, archiveRevs })
      }

      /** Load generation per teacher: a slower earlier read must not replace newer local edits. */
      const archiveLoadSeq = {}
      /** Local-edit epoch per teacher, bumped by every archive mutation. */
      const archiveEpoch = {}
      /** Invalidate already-queued archive PUTs after a revision conflict. */
      const archiveWriteEpoch = {}
      /** Invalidate already-queued roster PUTs after a revision conflict. */
      let rosterWriteEpoch = 0

      async function loadArchive(teacherId) {
        const teacher = teacherOf(teacherId)
        if (teacher === null) return
        if (!isPathLike(teacher.workspace)) {
          setArchiveRevision(teacherId, emptyArchive(teacher), 0)
          return
        }
        const seq = (archiveLoadSeq[teacherId] || 0) + 1
        archiveLoadSeq[teacherId] = seq
        const epoch = archiveEpoch[teacherId] || 0
        try {
          const payload = await apiGet('/archive', { workspace: teacher.workspace })
          if (archiveLoadSeq[teacherId] !== seq) return
          if ((archiveEpoch[teacherId] || 0) === epoch) {
            setArchiveRevision(teacherId, payload.archive === null || payload.archive === undefined
              ? emptyArchive(teacher)
              : payload.archive, payload.rev)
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
          if ((archiveEpoch[teacherId] || 0) === epoch) setArchiveRevision(teacherId, emptyArchive(teacher), 0)
          report('noticeArchiveFailed', { message: messageOf(error) })
        }
      }

      /** Force a disk read and replace the archive; a failed refresh keeps the old one. */
      async function refreshArchive(teacherId, options) {
        const teacher = teacherOf(teacherId)
        if (teacher === null) return false
        const silent = options !== undefined && options.silent === true
        if (!isPathLike(teacher.workspace)) {
          if (!silent) report('noticeWorkspaceUnset')
          return false
        }
        archiveWriteEpoch[teacherId] = (archiveWriteEpoch[teacherId] || 0) + 1
        const seq = (archiveLoadSeq[teacherId] || 0) + 1
        archiveLoadSeq[teacherId] = seq
        try {
          const payload = await apiGet('/archive', { workspace: teacher.workspace })
          if (archiveLoadSeq[teacherId] !== seq) return false
          setArchiveRevision(teacherId, payload.archive === null || payload.archive === undefined
            ? emptyArchive(teacher)
            : payload.archive, payload.rev)
          const info = Object.assign({}, state.archiveInfo)
          info[teacherId] = {
            directory: payload.archiveDirectory,
            file: payload.archiveFile,
          }
          patch({ archiveInfo: info })
          if (!silent && typeof payload.repaired === 'string' && payload.repaired !== '') {
            report('noticeRepaired', { file: payload.repaired })
          }
          return true
        } catch (error) {
          if (!silent) report('noticeArchiveRefreshFailed', { message: messageOf(error) })
          return false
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
      async function refreshNotes(teacherId, options) {
        const teacher = teacherOf(teacherId)
        if (teacher === null) return
        const silent = options !== undefined && options.silent === true
        await loadNotes(teacherId)
        const entry = state.notes[teacherId]
        if (!silent && entry !== undefined && entry.status === 'error') {
          report('noticeNotesFailed', { message: entry.error === undefined ? '' : entry.error })
        }
      }

      async function refreshTeacher(teacherId, options) {
        const teacher = teacherOf(teacherId)
        if (teacher === null) return
        const silent = options !== undefined && options.silent === true
        await refreshArchive(teacherId, { silent })
        await refreshNotes(teacherId, { silent })
        await loadUpdates(teacherId, true, { silent, force: true })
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

      async function loadUpdates(teacherId, autoSync, options) {
        const teacher = teacherOf(teacherId)
        if (teacher === null || !isPathLike(teacher.workspace)) return
        const silent = options !== undefined && options.silent === true
        const force = options !== undefined && options.force === true
        const previous = state.updates[teacherId]
        if (!force && previous !== undefined && previous.status === 'loading') return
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
            await syncUpdates(teacherId, options)
          }
        } catch (error) {
          setUpdates(teacherId, {
            status: 'error',
            files: previous === undefined ? [] : previous.files,
            syncing: false,
            error: messageOf(error),
          })
          if (!silent) report('noticeUpdatesFailed', { message: messageOf(error) })
        }
      }

      async function syncUpdates(teacherId, options) {
        const teacher = teacherOf(teacherId)
        if (teacher === null || !isPathLike(teacher.workspace)) return
        const silent = options !== undefined && options.silent === true
        let entry = state.updates[teacherId]
        if (entry !== undefined && entry.syncing === true) return
        if (entry === undefined || entry.status !== 'ready' || asArray(entry.files).length === 0) {
          await loadUpdates(teacherId, false, options)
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
          if (!silent) report('noticeUpdatesFailed', { message: messageOf(error) })
          return
        }
        const mergedWeak = []
        const mergedMastery = []
        const mergedCards = []
        const mergedBreakpoints = []
        for (const item of parsed) {
          mergedWeak.push(...item.weak)
          mergedMastery.push(...item.mastery)
          mergedCards.push(...item.cards)
          mergedBreakpoints.push(...item.breakpoints)
        }
        let addedWeak = 0
        let specifiedWeak = 0
        let skippedChapter = 0
        let specifiedMastery = 0
        let skippedChapterMastery = 0
        let matchedMastery = 0
        let createdMastery = 0
        let skippedLevel = 0
        let skippedNoChapter = 0
        let createdCards = 0
        let skippedCards = 0
        let appliedBreakpoints = 0
        let skippedBreakpoints = 0
        let fallbackBreakpoints = 0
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
            const nextPoints = asArray(draft.points)
            for (const item of mergedMastery) {
              if (item.level === null) {
                skippedLevel += 1
                continue
              }
              const existing = points.get(item.point)
              if (existing !== undefined) {
                existing.level = item.level
                existing.updatedAt = nowIso()
                matchedMastery += 1
                continue
              }
              let target = fallback
              if (item.chapter !== '') {
                const match = matchChapterByTitle(draft, item.chapter)
                if (match === null) {
                  if (fallback.chapterId === null || fallback.unitId === null) {
                    skippedNoChapter += 1
                    continue
                  }
                  skippedChapterMastery += 1
                } else {
                  target = ensureChapterTarget(match.chapter)
                  if (target.chapterId === null || target.unitId === null) {
                    skippedNoChapter += 1
                    continue
                  }
                  specifiedMastery += 1
                  if (match.fuzzy) fuzzyChapters.add(match.chapter.title)
                }
              }
              if (target.chapterId === null || target.unitId === null) {
                skippedNoChapter += 1
                continue
              }
              const point = {
                id: uid('point'),
                chapterId: target.chapterId,
                unitId: target.unitId,
                title: item.point,
                level: item.level,
                createdAt: nowIso(),
                updatedAt: nowIso(),
              }
              nextPoints.push(point)
              points.set(item.point, point)
              createdMastery += 1
            }
            if (createdMastery > 0) draft.points = nextPoints
            const cardKeyOf = (card) => asText(card.type) + '\u0000' + asText(card.front).trim() + '\u0000' + asText(card.cloze).trim()
            const cardKeys = new Set(asArray(draft.cards).map(cardKeyOf))
            const nextCards = asArray(draft.cards)
            for (const item of mergedCards) {
              const key = cardKeyOf(item)
              if (cardKeys.has(key)) continue
              let target = fallback
              if (item.chapter !== '') {
                const match = matchChapterByTitle(draft, item.chapter)
                if (match !== null) target = ensureChapterTarget(match.chapter)
              }
              if (target.chapterId === null || target.unitId === null) {
                skippedCards += 1
                continue
              }
              const point = item.point === ''
                ? null
                : (asArray(draft.points).find((row) => asText(row.title).trim() === item.point
                  && row.unitId === target.unitId) || null)
              cardKeys.add(key)
              nextCards.push({
                id: uid('card'),
                chapterId: target.chapterId,
                unitId: target.unitId,
                pointId: point === null ? null : point.id,
                pointTitle: item.point,
                type: item.type,
                front: item.front,
                back: item.back,
                cloze: item.cloze,
                options: item.options,
                answer: item.answer,
                source: item.quote === '' ? null : { quote: item.quote, anchor: '' },
                sched: null,
                history: [],
                createdAt: nowIso(),
              })
              createdCards += 1
            }
            if (createdCards > 0) draft.cards = nextCards
            const breakpointResult = applyBreakpoints(draft, mergedBreakpoints, fallback)
            appliedBreakpoints = breakpointResult.applied
            skippedBreakpoints = breakpointResult.skipped
            fallbackBreakpoints = breakpointResult.fallback
            if (appliedBreakpoints > 0) draft.lastStudiedAt = Date.now()
          }, { strict: true, suppressConflictNotice: silent })
        } catch (error) {
          setUpdates(teacherId, { syncing: false })
          if (!silent && !isConflict(error)) report('noticeUpdatesFailed', { message: messageOf(error) })
          return
        }
        if (mergedBreakpoints.length > 0 && appliedBreakpoints === 0) {
          setUpdates(teacherId, { syncing: false })
          report('noticeBreakpointUnapplied')
          await loadUpdates(teacherId, false, { silent })
          return
        }
        try {
          await apiSend('POST', '/updates/ack', {
            workspace: teacher.workspace,
            files: files.map((file) => file.name),
          })
        } catch (error) {
          setUpdates(teacherId, { syncing: false })
          if (!silent) report('noticeUpdatesFailed', { message: messageOf(error) })
          await loadUpdates(teacherId, false, { silent })
          return
        }
        setUpdates(teacherId, { status: 'ready', files: [], syncing: false })
        const details = []
        const specified = specifiedWeak + specifiedMastery
        const fallback = skippedChapter + skippedChapterMastery
        if (specified > 0) details.push(t('updatesDetailSpecified', { count: specified }))
        if (fallback > 0) details.push(t('updatesDetailSkippedChapter', { count: fallback }))
        if (skippedLevel > 0) details.push(t('updatesDetailSkippedLevel', { count: skippedLevel }))
        if (skippedNoChapter > 0) details.push(t('updatesDetailSkippedNoChapter', { count: skippedNoChapter }))
        if (skippedCards > 0) details.push(t('updatesDetailSkippedCards', { count: skippedCards }))
        if (appliedBreakpoints > 0) details.push(t('updatesDetailBreakpoints', { count: appliedBreakpoints }))
        if (skippedBreakpoints > 0) details.push(t('updatesDetailBreakpointsSkipped', { count: skippedBreakpoints }))
        if (fallbackBreakpoints > 0) details.push(t('updatesDetailBreakpointsFallback', { count: fallbackBreakpoints }))
        if (fuzzyChapters.size > 0) details.push(t('updatesDetailFuzzy', { chapters: Array.from(fuzzyChapters).join('、') }))
        if (!silent) {
          if (createdCards > 0) {
            let parts = t('updatesSyncedWeakPart', { count: addedWeak })
            if (createdMastery > 0) parts += t('updatesCreatedPointsPart', { count: createdMastery })
            parts += t('updatesCreatedCardsPart', { count: createdCards })
            if (details.length > 0) parts += '（' + details.join('，') + '）'
            report('noticeUpdatesSyncedParts', {
              parts,
              count: addedWeak,
              created: createdMastery,
              cards: createdCards,
              matched: matchedMastery,
              skippedLevel,
              skippedNoChapter,
              skippedCards,
              details: details.join('，'),
            })
          } else if (createdMastery > 0) {
            report(details.length === 0 ? 'noticeUpdatesSyncedNew' : 'noticeUpdatesSyncedNewDetail', {
              count: addedWeak,
              created: createdMastery,
              matched: matchedMastery,
              skippedLevel,
              skippedNoChapter,
              details: details.join('，'),
            })
          } else if (details.length === 0) {
            report('noticeUpdatesSynced', {
              count: addedWeak,
              created: createdMastery,
              matched: matchedMastery,
              skippedLevel,
              skippedNoChapter,
            })
          } else {
            report('noticeUpdatesSyncedDetail', {
              count: addedWeak,
              created: createdMastery,
              matched: matchedMastery,
              skippedLevel,
              skippedNoChapter,
              details: details.join('，'),
            })
          }
        }
      }

      async function loadModels() {
        patch({ models: Object.assign({}, state.models, { status: 'loading', error: null }) })
        try {
          const payload = await apiGet('/models')
          const catalog = payload.catalog === undefined || payload.catalog === null ? {} : payload.catalog
          const groups = asArray(catalog.groups).map((group) => ({
            id: asText(group.id),
            name: asText(group.name) || asText(group.id),
            models: asArray(group.models).map((model) => ({
              id: asText(model.id),
              name: asText(model.name) || asText(model.id),
              reasoning: normalizeModelReasoning(model.reasoning),
            })).filter((model) => model.id !== ''),
          })).filter((group) => group.id !== '' && group.models.length > 0)
          patch({
            models: {
              status: 'ready',
              groups,
              default: normalizeTeacherModel(catalog.default),
              error: null,
            },
          })
        } catch (error) {
          patch({
            models: {
              status: 'error',
              groups: [],
              default: null,
              error: messageOf(error),
            },
          })
        }
      }

      async function loadEvidence(teacherId) {
        const teacher = teacherOf(teacherId)
        if (teacher === null || !isPathLike(teacher.workspace)) return
        try {
          const payload = await apiGet('/evidence', { workspace: teacher.workspace })
          patch({
            evidence: Object.assign({}, state.evidence, {
              [teacherId]: asArray(payload === null || payload === undefined ? [] : payload.records),
            }),
          })
        } catch (error) {
          console.error('learning: evidence load failed', error)
        }
      }

      async function loadCoverage(teacherId) {
        const teacher = teacherOf(teacherId)
        if (teacher === null || !isPathLike(teacher.workspace)) return
        try {
          const payload = await apiGet('/coverage', { workspace: teacher.workspace })
          patch({
            coverage: Object.assign({}, state.coverage, {
              [teacherId]: payload === null || payload === undefined || payload.sources === undefined
                ? {}
                : payload.sources,
            }),
          })
        } catch (error) {
          console.error('learning: coverage load failed', error)
        }
      }

      async function loadExtras(teacherId, autoSync) {
        await Promise.all([
          loadNotes(teacherId),
          loadLibrary(teacherId),
          loadUpdates(teacherId, autoSync === true),
          loadEvidence(teacherId),
          loadCoverage(teacherId),
        ])
      }

      async function refreshRoster(options) {
        const silent = options !== undefined && options.silent === true
        try {
          const payload = await apiGet('/roster')
          const roster = payload.roster === null || payload.roster === undefined ? seedRoster() : withCatalogPersonas(payload.roster)
          const selected = findTeacher(roster, roster.selectedTeacherId) === null
            ? (roster.teachers[0] ? roster.teachers[0].id : null)
            : roster.selectedTeacherId
          rosterWriteEpoch += 1
          patch({
            roster: Object.assign({}, roster, { selectedTeacherId: selected }),
            rosterRev: Number.isInteger(payload.rev) && payload.rev >= 0 ? payload.rev : 0,
          })
          if (!silent && typeof payload.repaired === 'string' && payload.repaired !== '') {
            report('noticeRepaired', { file: payload.repaired })
          }
        } catch (error) {
          if (!silent) report('noticeSaveFailed', { message: messageOf(error) })
        }
      }

      function persistRoster(roster) {
        const epoch = rosterWriteEpoch
        return queue(async () => {
          if (epoch !== rosterWriteEpoch) return false
          try {
            const payload = await apiSend('PUT', '/roster', {
              roster,
              rev: state.rosterRev,
            })
            const selected = findTeacher(payload.roster, state.roster.selectedTeacherId) === null
              ? (payload.roster.teachers[0] ? payload.roster.teachers[0].id : null)
              : state.roster.selectedTeacherId
            patch({
              roster: Object.assign({}, withCatalogPersonas(payload.roster), { selectedTeacherId: selected }),
              rosterRev: Number.isInteger(payload.rev) && payload.rev >= 0 ? payload.rev : state.rosterRev + 1,
            })
            return true
          } catch (error) {
            if (isConflict(error)) {
              rosterWriteEpoch += 1
              const disk = error.data === null || error.data === undefined
                ? { version: 0, personas: [], teachers: [], selectedTeacherId: null }
                : withCatalogPersonas(error.data)
              const selected = findTeacher(disk, disk.selectedTeacherId) === null
                ? (asArray(disk.teachers)[0] ? asArray(disk.teachers)[0].id : null)
                : disk.selectedTeacherId
              patch({
                roster: Object.assign({}, disk, { selectedTeacherId: selected }),
                rosterRev: Number.isInteger(error.rev) && error.rev >= 0 ? error.rev : 0,
              })
              report('noticeRosterConflict')
              return false
            }
            report('noticeSaveFailed', { message: messageOf(error) })
            return false
          }
        })
      }

      function persistArchive(teacherId, archive, options) {
        const teacher = teacherOf(teacherId)
        if (teacher === null) return Promise.resolve({ ok: false })
        const strict = options !== null && options !== undefined && options.strict === true
        const suppressConflictNotice = options !== null && options !== undefined && options.suppressConflictNotice === true
        const epoch = archiveWriteEpoch[teacherId] || 0
        return queue(async () => {
          if ((archiveWriteEpoch[teacherId] || 0) !== epoch) return { ok: false, skipped: true }
          try {
            const payload = await apiSend('PUT', '/archive', {
              workspace: teacher.workspace,
              archive,
              rev: Number.isInteger(state.archiveRevs[teacherId]) ? state.archiveRevs[teacherId] : 0,
            })
            setArchiveRevision(teacherId, payload.archive, payload.rev)
            const previous = state.archiveInfo[teacherId]
            const written = typeof payload.archiveFile === 'string' ? payload.archiveFile : ''
            const directory = written === ''
              ? (previous ? previous.directory : null)
              : written.replace(/[\\/][^\\/]+$/, '')
            const info = Object.assign({}, state.archiveInfo)
            info[teacherId] = { directory, file: written === '' ? (previous ? previous.file : null) : written }
            patch({ archiveInfo: info })
            return { ok: true }
          } catch (error) {
            if (isConflict(error)) {
              archiveWriteEpoch[teacherId] = (archiveWriteEpoch[teacherId] || 0) + 1
              archiveEpoch[teacherId] = (archiveEpoch[teacherId] || 0) + 1
              setArchiveRevision(teacherId, error.data === null || error.data === undefined
                ? emptyArchive(teacher)
                : error.data, error.rev)
              if (!suppressConflictNotice) report('noticeArchiveConflict')
              throw error
            }
            if (strict) throw error
            report('noticeSaveFailed', { message: messageOf(error) })
            return { ok: false }
          }
        })
      }

      function updateArchive(teacherId, mutator, options) {
        const teacher = teacherOf(teacherId)
        if (teacher === null) return Promise.resolve(false)
        const strict = options !== null && options !== undefined && options.strict === true
        const retryOnConflict = options !== null && options !== undefined && options.retryOnConflict === true
        const suppressConflictNotice = retryOnConflict
          || (options !== null && options !== undefined && options.suppressConflictNotice === true)
        const apply = (base, suppress) => {
          archiveEpoch[teacherId] = (archiveEpoch[teacherId] || 0) + 1
          const next = clone(base)
          next.teacher = { name: teacher.name, course: teacher.course }
          mutator(next)
          next.updatedAt = nowIso()
          setArchive(teacherId, next)
          return persistArchive(teacherId, next, { strict, suppressConflictNotice: suppress })
        }
        const current = state.archives[teacherId] === undefined ? emptyArchive(teacher) : state.archives[teacherId]
        return apply(current, suppressConflictNotice).catch((error) => {
          if (!isConflict(error) || !retryOnConflict) {
            if (strict) throw error
            return false
          }
          const refreshed = state.archives[teacherId] || emptyArchive(teacher)
          return apply(refreshed, false).catch((secondError) => {
            if (strict) throw secondError
            return false
          })
        })
      }

      /**
       * A page with the multi-persona UI against a Host that predates personas
       * would lose every persona assignment on its next roster save, so probe
       * the Host once and show a restart card instead of the editable page.
       */
      async function probeHost() {
        try {
          const payload = await apiGet('/capabilities')
          const ready = payload !== null && payload.personas === true
          patch({ hostReady: ready })
          return ready
        } catch (error) {
          const ready = error !== null && error !== undefined && error.status === 404 ? false : null
          patch({ hostReady: ready })
          return ready
        }
      }

      async function init() {
        if (started) return
        started = true
        try {
          const hostReady = await probeHost()
          const payload = await apiGet('/roster')
          const roster = payload.roster === null || payload.roster === undefined ? seedRoster() : withCatalogPersonas(payload.roster)
          const selected = findTeacher(roster, roster.selectedTeacherId) === null
            ? (roster.teachers[0] ? roster.teachers[0].id : null)
            : roster.selectedTeacherId
          patch({
            roster: Object.assign({}, roster, { selectedTeacherId: selected }),
            rosterRev: Number.isInteger(payload.rev) && payload.rev >= 0 ? payload.rev : 0,
            hostReady,
            phase: 'ready',
          })
          void loadModels()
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

      function openNativeClassroom(sessionId) {
        if (typeof sessionId !== 'string' || sessionId === '') return
        patch({ nativeSessionId: sessionId })
        ctx.uiWorkspace.openSession(sessionId)
      }

      function beginClassroomNavigation() {
        if (state.nativeSessionId !== null) {
          patch({ nativeSessionId: null })
        }
      }

      function leaveNativeClassroom() {
        // Refresh on the way out so the teacher's `updates/*.json` and notes are
        // already merged when the page comes back into view.
        if (state.classroom !== null) closeClassroom(true)
        patch({ nativeSessionId: null })
        try {
          ctx.layout.selectPanel(PANEL_ID)
        } catch (error) {
          console.error('learning: return to learning panel failed', error)
        }
      }

      function createTeacher(values) {
        const persona = findPersona(state.roster, values.personaId) || asArray(state.roster.personas)[0] || null
        const teacher = makeTeacher(Object.assign({}, values, {
          name: asText(values.name).trim() || (persona === null ? TEACHER_NAME : persona.name),
          personaId: persona === null ? '' : persona.id,
        }), state.roster.teachers.length)
        const roster = Object.assign({}, state.roster, {
          teachers: [teacher].concat(state.roster.teachers),
          selectedTeacherId: teacher.id,
        })
        patch({ roster })
        void persistRoster(roster)
        void loadArchive(teacher.id)
        void loadExtras(teacher.id, true)
      }

      function updateTeacher(teacherId, values) {
        const previous = teacherOf(teacherId)
        if (previous === null) return
        const persona = findPersona(state.roster, values.personaId) || personaOfTeacher(state.roster, previous)
        const teacher = makeTeacher(Object.assign({}, previous, values, {
          id: teacherId,
          personaId: persona === null ? '' : persona.id,
          name: asText(values.name).trim() || (persona === null ? previous.name : persona.name),
        }), previous.accent)
        const teachers = state.roster.teachers.map((row) => (row.id === teacherId ? teacher : row))
        const roster = Object.assign({}, state.roster, { teachers })
        patch({ roster })
        void persistRoster(roster)
        if (previous.workspace !== teacher.workspace) void loadArchive(teacherId)
        void loadExtras(teacherId, false)
      }

      function setTeacherModel(teacherId, model) {
        const previous = teacherOf(teacherId)
        if (previous === null) return Promise.resolve()
        const teacher = Object.assign({}, previous, {
          model: normalizeTeacherModel(model),
          updatedAt: nowIso(),
        })
        const teachers = state.roster.teachers.map((row) => (row.id === teacherId ? teacher : row))
        const roster = Object.assign({}, state.roster, { teachers })
        patch({ roster })
        return persistRoster(roster)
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

      // ------------------------------------------------------------------
      // Teacher personas (identity) and the shared discipline (base.md)
      // ------------------------------------------------------------------

      async function readPersonaBody(personaId) {
        const payload = await apiGet('/persona', { id: personaId })
        return { persona: payload.persona === undefined ? findPersona(state.roster, personaId) : payload.persona, text: asText(payload.text) }
      }

      async function writePersonaBody(personaId, text) {
        return apiSend('PUT', '/persona', { id: personaId, text: asText(text) })
      }

      async function readBasePersona() {
        const payload = await apiGet('/persona-base')
        return asText(payload.text)
      }

      async function writeBasePersona(text) {
        return apiSend('PUT', '/persona-base', { text: asText(text) })
      }

      /** Add a persona to the roster, then write its body as a second step. */
      async function createPersona(values) {
        const personas = asArray(state.roster.personas)
        if (personas.length >= PERSONA_MAX) {
          report('noticePersonaLimit', { count: PERSONA_MAX })
          return null
        }
        const persona = makePersona(values, personas.length)
        const roster = Object.assign({}, state.roster, { personas: personas.concat([persona]) })
        patch({ roster })
        const saved = await persistRoster(roster)
        if (!saved) return null
        if (asText(values.text) !== '') {
          try {
            await writePersonaBody(persona.id, values.text)
          } catch (error) {
            report('noticePersonaBodyFailed', { message: messageOf(error) })
          }
        }
        return persona
      }

      /** Update a persona's identity fields and its body from one editor. */
      async function savePersona(personaId, values) {
        const previous = findPersona(state.roster, personaId)
        if (previous === null) return false
        const persona = makePersona(Object.assign({}, previous, {
          name: values.name,
          tagline: values.tagline,
          accent: values.accent === undefined ? previous.accent : values.accent,
          avatar: values.avatar === undefined ? previous.avatar : values.avatar,
        }), previous.accent)
        const personas = asArray(state.roster.personas).map((row) => (row.id === personaId ? persona : row))
        const roster = Object.assign({}, state.roster, { personas })
        patch({ roster })
        const saved = await persistRoster(roster)
        if (!saved) return false
        if (values.text !== undefined) {
          await writePersonaBody(personaId, values.text)
        }
        return true
      }

      /** Delete an unused persona; a referenced persona is refused. */
      async function deletePersona(personaId) {
        const used = asArray(state.roster.teachers).filter((teacher) => teacher.personaId === personaId).length
        if (used > 0) {
          report('noticePersonaInUse', { count: used })
          return false
        }
        const personas = asArray(state.roster.personas).filter((persona) => persona.id !== personaId)
        if (personas.length === 0) return false
        const roster = Object.assign({}, state.roster, { personas })
        patch({ roster })
        return persistRoster(roster)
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
          archive.cards = asArray(archive.cards).filter((card) => card.chapterId !== chapterId)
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
            sessions: [],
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
          archive.cards = asArray(archive.cards).filter((card) => card.unitId !== unitId)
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

      /** A manual click always wins and pins the level, so the button visibly responds. */
      function setPointLevel(teacherId, pointId, level) {
        return updateArchive(teacherId, (archive) => {
          const point = asArray(archive.points).find((row) => row.id === pointId)
          if (point === undefined) return
          point.level = levelOf(level)
          point.pinned = true
          point.updatedAt = nowIso()
        }, { retryOnConflict: true })
      }

      /** Hand the level back to the flashcard reviews. */
      function unpinPointLevel(teacherId, pointId) {
        return updateArchive(teacherId, (archive) => {
          const point = asArray(archive.points).find((row) => row.id === pointId)
          if (point === undefined) return
          point.pinned = false
          point.updatedAt = nowIso()
        }, { retryOnConflict: true })
      }

      /** Flashcard rating: strict single-point mutation with one conflict replay. */
      async function adjustPointLevel(teacherId, pointId, direction) {
        const archive = state.archives[teacherId]
        const point = asArray(archive && archive.points).find((row) => row.id === pointId)
        if (point === undefined) return false
        const index = LEVELS.indexOf(levelOf(point.level))
        const next = direction === 'up'
          ? Math.max(0, index - 1)
          : Math.min(LEVELS.length - 1, index + 1)
        if (next === index) return true
        await updateArchive(teacherId, (draft) => {
          const target = asArray(draft.points).find((row) => row.id === pointId)
          if (target === undefined) return
          const currentIndex = LEVELS.indexOf(levelOf(target.level))
          const nextIndex = direction === 'up'
            ? Math.max(0, currentIndex - 1)
            : Math.min(LEVELS.length - 1, currentIndex + 1)
          if (nextIndex === currentIndex) return
          target.level = LEVELS[nextIndex]
          target.updatedAt = nowIso()
        }, { strict: true, retryOnConflict: true })
        return true
      }

      /**
       * FSRS-6 when the module is present, fixed intervals when it is not.
       * Both paths produce the same shape, so a card can move between them.
       */
      function nextSchedOf(previous, grade, now) {
        const prev = previous !== null && typeof previous === 'object' ? previous : null
        const reps = (prev === null ? 0 : Math.max(0, Math.trunc(Number(prev.reps) || 0))) + 1
        const lapses = (prev === null ? 0 : Math.max(0, Math.trunc(Number(prev.lapses) || 0))) + (grade === 1 ? 1 : 0)
        return srsApi === null
          ? fixedSchedOf(prev, grade, now, reps, lapses)
          : fsrsSchedOf(prev, grade, now, reps, lapses)
      }

      /** FSRS-6: a forgotten card gets a 10-minute relearning step, everything else follows stability. */
      function fsrsSchedOf(prev, grade, now, reps, lapses) {
        const memory = prev !== null && Number.isFinite(prev.stability) && prev.stability > 0
          ? {
              stability: prev.stability,
              difficulty: Number.isFinite(prev.difficulty) ? prev.difficulty : 5,
            }
          : null
        const lastReview = prev !== null && Number.isFinite(prev.lastReview) ? prev.lastReview : null
        const elapsedDays = lastReview === null ? 0 : Math.max(0, (now - lastReview) / DAY_MS)
        const next = srsApi.step(memory, elapsedDays, grade)
        const interval = grade === 1
          ? RELEARN_MS
          : Math.min(Math.max(srsApi.nextInterval(next.stability, DESIRED_RETENTION), 1), MAX_INTERVAL_DAYS) * DAY_MS
        return {
          due: now + interval,
          interval,
          stability: next.stability,
          difficulty: next.difficulty,
          reps,
          lapses,
          state: grade === 1 ? 3 : 2,
          lastReview: now,
          lastGrade: grade,
        }
      }

      /** Fallback used only when the FSRS asset cannot load. */
      function fixedSchedOf(prev, grade, now, reps, lapses) {
        const lastInterval = prev === null ? 0 : Math.max(0, Number(prev.interval) || 0)
        let interval
        if (grade === 1) interval = RELEARN_MS
        else if (lastInterval <= 0) interval = grade === 2 ? 6 * 3600 * 1000 : (grade === 4 ? 4 * DAY_MS : DAY_MS)
        else if (grade === 2) interval = lastInterval * 1.2
        else if (grade === 3) interval = lastInterval * 2.5
        else interval = lastInterval * 3.5
        interval = Math.min(Math.max(interval, RELEARN_MS), MAX_INTERVAL_DAYS * DAY_MS)
        return {
          due: now + interval,
          interval,
          stability: interval / DAY_MS,
          difficulty: prev !== null && Number.isFinite(prev.difficulty) ? prev.difficulty : 5,
          reps,
          lapses,
          state: grade === 1 ? 3 : 2,
          lastReview: now,
          lastGrade: grade,
        }
      }

      /**
       * Four-tier rating on one card. The pre-rating snapshot rides along in the
       * history row so an undo never depends on client-side state that a conflict
       * replay has already invalidated.
       */
      function rateCard(teacherId, cardId, grade) {
        const value = Math.min(4, Math.max(1, Math.trunc(Number(grade) || 3)))
        return updateArchive(teacherId, (draft) => {
          const card = asArray(draft.cards).find((row) => row.id === cardId)
          if (card === undefined) return
          const now = Date.now()
          const prev = card.sched !== null && typeof card.sched === 'object' ? card.sched : null
          const history = asArray(card.history).slice()
          history.push({
            at: now,
            grade: value,
            ms: 0,
            prev: prev === null ? null : Object.assign({}, prev),
          })
          card.history = history.slice(-HISTORY_LIMIT)
          card.sched = nextSchedOf(prev, value, now)
          if (typeof card.pointId !== 'string' || card.pointId === '') {
            const title = asText(card.pointTitle).trim()
            const point = asArray(draft.points).find((row) => asText(row.title).trim() === title)
            if (title !== '' && point !== undefined) card.pointId = point.id
          }
        }, { strict: true, retryOnConflict: true })
      }

      /** Undo one rating: drop the newest history row and restore the snapshot it carries. */
      function revertCard(teacherId, cardId) {
        return updateArchive(teacherId, (draft) => {
          const card = asArray(draft.cards).find((row) => row.id === cardId)
          if (card === undefined) return
          const history = asArray(card.history)
          if (history.length === 0) return
          const last = history[history.length - 1]
          card.history = history.slice(0, -1)
          card.sched = last !== null && typeof last === 'object'
            && last.prev !== null && typeof last.prev === 'object'
            ? Object.assign({}, last.prev)
            : null
        }, { strict: true, retryOnConflict: true })
      }

      /** Removing a knowledge point also removes the cards that only existed for it. */
      function deletePoint(teacherId, pointId) {
        return updateArchive(teacherId, (archive) => {
          const point = asArray(archive.points).find((row) => row.id === pointId)
          archive.points = asArray(archive.points).filter((row) => row.id !== pointId)
          const title = point === undefined ? '' : asText(point.title).trim()
          archive.cards = asArray(archive.cards).filter((card) => {
            if (asText(card.pointId) !== '') return card.pointId !== pointId
            return title === '' || asText(card.pointTitle).trim() !== title
          })
        })
      }

      /** Delete one card and its review state. */
      function deleteCard(teacherId, cardId) {
        return updateArchive(teacherId, (archive) => {
          archive.cards = asArray(archive.cards).filter((card) => card.id !== cardId)
        }, { strict: true, retryOnConflict: true })
      }

      /** Batch delete, used by the card management panel. */
      function deleteCards(teacherId, cardIds) {
        const ids = new Set(asArray(cardIds))
        if (ids.size === 0) return Promise.resolve(false)
        return updateArchive(teacherId, (archive) => {
          archive.cards = asArray(archive.cards).filter((card) => !ids.has(card.id))
        }, { strict: true, retryOnConflict: true })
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
          patch({ notes })
          if (payload.archive !== undefined && payload.archive !== null) {
            setArchiveRevision(teacherId, payload.archive, payload.rev)
          }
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
          if (payload.archive !== undefined && payload.archive !== null) {
            setArchiveRevision(teacherId, payload.archive, payload.rev)
          } else {
            void loadArchive(teacherId)
          }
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

      function exportCardsCsv(teacherId) {
        const teacher = teacherOf(teacherId)
        if (teacher === null) return
        const archive = state.archives[teacherId]
        const cards = asArray(archive && archive.cards)
        if (cards.length === 0) {
          report('noticeCsvEmpty')
          return
        }
        const date = formatAbsolute(new Date()).slice(0, 10).replace(/-/g, '')
        downloadCsv((teacher.course.trim() === '' ? 'cards' : teacher.course.replace(/[\\/:*?"<>|]/g, '_')) + '-cards-' + date + '.csv', cardsCsvRows(cards))
        report('noticeCsvExported', { count: cards.length })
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
      const HIDDEN_SESSION_STYLE_ID = 'dsh-learning-hidden-sessions'
      const hiddenClassroomSessions = new Set()

      function paintHiddenClassroomSessions() {
        if (typeof document === 'undefined' || document === null) return
        let style = document.getElementById(HIDDEN_SESSION_STYLE_ID)
        if (style === null) {
          style = document.createElement('style')
          style.id = HIDDEN_SESSION_STYLE_ID
          document.head.appendChild(style)
        }
        style.textContent = Array.from(hiddenClassroomSessions)
          .map((id) => '[data-row-key="session:' + id.replace(/["\\]/g, '\\$&') + '"]{display:none !important;}')
          .join('\n')
      }

      function hideClassroomSession(id) {
        if (id === null || id === undefined || id === '') return
        hiddenClassroomSessions.add(String(id))
        paintHiddenClassroomSessions()
      }

      function clearHiddenClassroomSessions() {
        hiddenClassroomSessions.clear()
        if (typeof document === 'undefined' || document === null) return
        const style = document.getElementById(HIDDEN_SESSION_STYLE_ID)
        if (style !== null) style.remove()
      }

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
          void refreshTeacher(previous.teacherId)
        }
      }

      function dispose() {
        closeClassroom(false)
        clearHiddenClassroomSessions()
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
       * Derive the reading transcript from the contiguous event window: user
       * prompts, assistant text, reasoning and tool calls, plus the in-flight
       * text deltas. Internal attempts and accounting stay hidden.
       */
      function deriveMessages(window, running, previous) {
        const messages = []
        const previousById = new Map()
        for (const message of asArray(previous)) {
          if (message !== null && message !== undefined && typeof message.id === 'string') previousById.set(message.id, message)
        }
        const pushMessage = (message) => {
          const prior = previousById.get(message.id)
          messages.push(prior !== undefined
            && prior.role === message.role
            && prior.text === message.text
            && prior.streaming === message.streaming
            && prior.reasoning === message.reasoning
            && prior.toolSig === message.toolSig
            ? prior
            : message)
        }
        const entries = window === null || window === undefined ? [] : asArray(window.entries)
        const toolResults = new Map()
        for (const entry of entries) {
          if (entry === null || entry === undefined || entry.type !== 'event') continue
          const event = entry.event
          if (!event || !event.data || event.type !== 'tool/result') continue
          const resultMessage = event.data.message && typeof event.data.message === 'object' ? event.data.message : null
          const callId = asText(event.data.toolCallId) || asText(resultMessage === null ? '' : resultMessage.toolCallId)
          if (callId === '') continue
          toolResults.set(callId, {
            text: resultMessage === null ? '' : textOfBlocks(resultMessage.content),
            error: resultMessage !== null && resultMessage.isError === true,
          })
        }
        let liveAttempt = null
        let liveText = ''
        let liveSeq = -1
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
              pushMessage({ id: 'u' + event.seq, role: 'user', text })
              continue
            }
            if (event.type === 'assistant/message') {
              const message = event.data.message && typeof event.data.message === 'object' ? event.data.message : null
              const content = message === null ? [] : asArray(message.content)
              const text = message === null ? '' : textOfBlocks(message.content)
              const reasoning = content
                .filter((block) => block !== null && block !== undefined && block.type === 'reasoning')
                .map((block) => asText(block.text))
                .join('\n\n')
                .trim()
              const tools = content
                .filter((block) => block !== null && block !== undefined && block.type === 'tool-call')
                .map((block) => {
                  const id = asText(block.id)
                  const result = toolResults.get(id) || null
                  return {
                    id,
                    name: asText(block.name) || 'tool',
                    arguments: typeof block.arguments === 'string' ? block.arguments : JSON.stringify(block.arguments === undefined ? {} : block.arguments),
                    result,
                  }
                })
              const toolSig = tools
                .map((tool) => tool.id + ':' + tool.name + ':' + tool.arguments.length + ':' + (tool.result === null ? '0' : tool.result.text.length + ':' + (tool.result.error ? '1' : '0')))
                .join('|')
              liveAttempt = null
              liveText = ''
              if (text === '' && reasoning === '' && tools.length === 0) continue
              pushMessage({ id: 'a' + event.seq, role: 'assistant', text, reasoning, tools, toolSig })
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
          pushMessage({ id: 'live' + liveSeq, role: 'assistant', text: liveText, streaming: true })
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

      async function sendClassroom(text, attachments) {
        const value = asText(text).trim()
        if (value === '') return false
        const runtime = classroomRuntime
        if (runtime === null) return false
        const accepted = await promptClassroom(value)
        if (!accepted) return false
        const sessionId = runtime.reference.binding.session.sessionId
        const at = nowIso()
        try {
          await updateArchive(runtime.teacherId, (draft) => {
            const row = findUnitIn(draft, runtime.unitId)
            if (row === null) return
            row.unit.sessionId = sessionId
            row.unit.mode = runtime.mode
            row.unit.updatedAt = at
            recordUnitSession(row.unit, sessionId, runtime.mode, at, attachments)
            draft.lastStudiedAt = Date.now()
          })
        } catch (error) {
          if (!isConflict(error)) console.error('learning: session attachment write failed', error)
        }
        return true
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
        await promptClassroom(buildPrompt(teacher, personaOfTeacher(state.roster, teacher), archive, found.chapter, found.unit, runtime.mode))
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
      /** Select the course's model on the freshly created session's live Agent. */
      function readSessionModelSelection(binding) {
        try {
          const projections = binding.session.projections
          if (projections === undefined || projections === null || typeof projections.faceOf !== 'function') return null
          const face = projections.faceOf('modelSelection')
          const value = face !== undefined && face !== null && typeof face.getSnapshot === 'function'
            ? face.getSnapshot()
            : null
          const next = value !== null && value !== undefined && typeof value === 'object'
            ? value.next
            : null
          return normalizeTeacherModel(next)
        } catch (error) {
          return null
        }
      }

      async function applyCourseModel(teacher, sessionId) {
        const model = teacher === null || teacher === undefined ? null : normalizeTeacherModel(teacher.model)
        if (model === null) return false
        try {
          const request = {
            sessionId,
            provider: model.provider,
            model: model.model,
          }
          if (model.reasoningEffort !== null) request.reasoningEffort = model.reasoningEffort
          await apiSend('POST', '/select-model', request)
          return true
        } catch (error) {
          report('noticeModelSelectFailed', { message: messageOf(error) })
          return false
        }
      }

      /** Apply the course's saved model + effort to the already-open classroom session. */
      async function applyClassroomModel() {
        const classroom = state.classroom
        if (classroom === null || classroom.sessionId === null || classroom.sessionId === undefined) return
        const teacher = teacherOf(classroom.teacherId)
        if (teacher === null) return
        const model = normalizeTeacherModel(teacher.model)
        if (model === null) return
        try {
          const request = {
            sessionId: classroom.sessionId,
            provider: model.provider,
            model: model.model,
          }
          if (model.reasoningEffort !== null) request.reasoningEffort = model.reasoningEffort
          await apiSend('POST', '/select-model', request)
          classroomPatch({ modelSelection: model })
        } catch (error) {
          report('noticeClassroomModelApplyFailed', { message: messageOf(error) })
        }
      }

      async function enterClassroom(teacherId, unitId, mode, options) {
        beginClassroomNavigation()
        const teacher = teacherOf(teacherId)
        if (teacher === null) return
        const preCreatedSessionId = options !== null && options !== undefined && typeof options.sessionId === 'string' && options.sessionId !== ''
          ? options.sessionId
          : null
        const preCreated = preCreatedSessionId !== null
        const promptOnOpen = options === undefined || options === null || options.prompt !== false
        const openingFiles = options !== undefined && options !== null && Array.isArray(options.files) ? options.files : []
        const archive = state.archives[teacherId]
        const found = findUnitIn(archive, unitId)
        if (found === null) return
        if (!isPathLike(teacher.workspace)) {
          report('noticeWorkspaceUnset')
          return
        }
        closeClassroom(false)
        const classroomMode = mode === 'review' ? 'review' : 'main'
        const openingPrompt = buildPrompt(teacher, personaOfTeacher(state.roster, teacher), archive, found.chapter, found.unit, classroomMode)
        patch({
          classroom: {
            status: 'opening',
            teacherId,
            unitId,
            chapterTitle: found.chapter.title,
            unitTitle: found.unit.title,
            mode: classroomMode,
            sessionId: found.unit.sessionId === undefined ? null : found.unit.sessionId,
            modelSelection: null,
            messages: [],
            running: false,
            busy: false,
            error: null,
          },
        })
        let openingReference = ''
        if (openingFiles.length > 0) {
          try {
            openingReference = buildLibraryPaths(openingFiles)
          } catch (error) {
            console.error('learning: opening resources failed', error)
          }
        }
        const openingWithFiles = openingReference === '' ? openingPrompt : openingPrompt + '\n\n' + openingReference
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
        const createFreshSession = async () => {
          const sessionId = await ctx.sessions.create({ workspaceId, agentPreset: 'learning' })
          reference = ctx.sessions.retain(sessionId, { source: CLASSROOM_SOURCE, connection: true })
          await reference.ready
          created = true
        }
        const failFreshSession = (error) => {
          try {
            if (reference !== null) reference.release()
          } catch (releaseError) {
            console.error('learning: classroom session release failed', releaseError)
          }
          classroomPatch({ status: 'error', error: messageOf(error) })
          report('noticeSessionFailed', { message: messageOf(error) })
        }
        if (reference === null) {
          const staleId = wanted
          const unknownSession = retainError !== null
            && /unknown session/i.test(messageOf(retainError))
          if (unknownSession) {
            try {
              await updateArchive(teacherId, (draft) => {
                const row = findUnitIn(draft, unitId)
                if (row === null) return
                if (row.unit.sessionId === staleId) row.unit.sessionId = null
                row.unit.sessions = asArray(row.unit.sessions).filter((session) => session.id !== staleId)
              })
            } catch (error) {
              if (!isConflict(error)) console.error('learning: stale session cleanup failed', error)
            }
            report('noticeSessionMissing')
            try {
              await createFreshSession()
            } catch (error) {
              failFreshSession(error)
              return
            }
          } else if (preCreated) {
            const failure = messageOf(retainError === null ? new Error('session unavailable') : retainError)
            classroomPatch({ status: 'error', error: failure })
            report('noticeSessionFailed', { message: failure })
            return
          } else {
            try {
              await createFreshSession()
            } catch (error) {
              failFreshSession(error)
              return
            }
          }
        }
        if (reference === null) {
          classroomPatch({ status: 'error', error: 'session unavailable' })
          return
        }
        try {
          await ctx.workspaces.unarchiveSession(reference.sessionId)
        } catch (error) {
          console.warn('learning: classroom session unarchive skipped', error)
        }
        hideClassroomSession(reference.sessionId)
        const runtime = { teacherId, unitId, mode: classroomMode, reference, stops: [] }
        classroomRuntime = runtime
        if (created || (preCreated && promptOnOpen)) classroomPatch({ busy: true })
        const binding = reference.binding
        const session = binding.session
        classroomPatch({
          modelSelection: readSessionModelSelection(binding) || normalizeTeacherModel(state.models.default),
        })
        try {
          const projections = binding.session.projections
          const selectionFace = projections !== undefined && projections !== null && typeof projections.faceOf === 'function'
            ? projections.faceOf('modelSelection')
            : null
          if (selectionFace !== undefined && selectionFace !== null && typeof selectionFace.subscribe === 'function') {
            runtime.stops.push(selectionFace.subscribe(() => {
              if (classroomRuntime !== runtime) return
              classroomPatch({
                modelSelection: readSessionModelSelection(binding) || normalizeTeacherModel(state.models.default),
              })
            }))
          }
        } catch (error) {
          console.error('learning: model selection projection unavailable', error)
        }
        let derivedMessages = []
        const derive = () => {
          if (classroomRuntime !== runtime) return
          const current = session.getSnapshot()
          derivedMessages = deriveMessages(binding.eventSource.getSnapshot(), current.running === true, derivedMessages)
          classroomPatch({
            status: 'ready',
            sessionId: session.sessionId,
            messages: derivedMessages,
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
          try {
            await updateArchive(teacherId, (draft) => {
              const row = findUnitIn(draft, unitId)
              if (row !== null) {
                row.unit.sessionId = session.sessionId
                row.unit.mode = classroomMode
                row.unit.status = classroomMode === 'review' ? 'review' : 'learning'
                row.unit.updatedAt = nowIso()
                recordUnitSession(row.unit, session.sessionId, classroomMode, nowIso(), openingFiles)
              }
              draft.lastStudiedAt = Date.now()
            })
          } catch (error) {
            if (!isConflict(error)) throw error
          }
          const applied = await applyCourseModel(teacher, session.sessionId)
          if (applied) classroomPatch({ modelSelection: normalizeTeacherModel(teacher.model) })
          await promptClassroom(openingWithFiles)
        } else if (preCreated) {
          if (promptOnOpen) await promptClassroom(openingWithFiles)
        } else {
          try {
            await updateArchive(teacherId, (draft) => {
              const row = findUnitIn(draft, unitId)
              if (row !== null) row.unit.updatedAt = nowIso()
              draft.lastStudiedAt = Date.now()
            })
          } catch (error) {
            if (!isConflict(error)) throw error
          }
          if (openingReference !== '') await promptClassroom(openingReference)
        }
        openNativeClassroom(session.sessionId)
        if (typeof window !== 'undefined') {
          window.setTimeout(() => {
            if (classroomRuntime === runtime) closeClassroom(false)
          }, 500)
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

      async function ensureChapterRangeUnit(teacherId, chapterId, range, mode) {
        const scope = asText(range).trim()
        const localChapter = findChapterIn(state.archives[teacherId], chapterId)
        if (localChapter === null) return null
        if (scope === '') {
          const fullChapter = asArray(localChapter.units).find((unit) => asText(unit.title).trim() === '全章')
          if (fullChapter !== undefined) return fullChapter
          return ensureChapterUnit(teacherId, chapterId)
        }
        const existing = asArray(localChapter.units).find((unit) => asText(unit.title).trim() === scope)
        if (existing !== undefined) return existing
        let created = null
        await updateArchive(teacherId, (draft) => {
          const chapter = findChapterIn(draft, chapterId)
          if (chapter === null) return
          const current = asArray(chapter.units).find((unit) => asText(unit.title).trim() === scope)
          if (current !== undefined) {
            created = current
            return
          }
          created = {
            id: uid('unit'),
            title: scope,
            mode: mode === 'review' ? 'review' : 'main',
            status: 'not-started',
            sessionId: null,
            sessions: [],
            breakpoint: '',
            updatedAt: nowIso(),
          }
          chapter.units = asArray(chapter.units).concat([created])
        }, { strict: true, retryOnConflict: true })
        return created
      }

      async function startChapter(teacherId, chapterId, mode, files) {
        beginClassroomNavigation()
        const unit = await ensureChapterUnit(teacherId, chapterId)
        if (unit === null) return
        await enterClassroom(teacherId, unit.id, mode === 'review' ? 'review' : 'main', Array.isArray(files) && files.length > 0 ? { files } : undefined)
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

      /** Open a historical session without creating a new one or prompting. */
      async function openUnitSession(teacherId, unitId, sessionId) {
        const archive = state.archives[teacherId]
        const row = findUnitIn(archive, unitId)
        if (row === null) return
        const session = asArray(row.unit.sessions).find((item) => item.id === sessionId)
        if (session === undefined) {
          report('noticeSessionOpenFailed', { message: 'session unavailable' })
          return
        }
        const mode = session.mode === 'review' ? 'review' : 'main'
        const at = nowIso()
        try {
          await updateArchive(teacherId, (draft) => {
            const target = findUnitIn(draft, unitId)
            if (target === null) return
            target.unit.sessionId = sessionId
            target.unit.mode = mode
            target.unit.updatedAt = at
            recordUnitSession(target.unit, sessionId, mode, at)
            draft.lastStudiedAt = Date.now()
          }, { strict: true, retryOnConflict: true })
        } catch (error) {
          report('noticeSessionOpenFailed', { message: messageOf(error) })
          return
        }
        await enterClassroom(teacherId, unitId, mode, { sessionId, prompt: false })
      }

      /**
       * Remove one session from the learning archive and archive its native
       * conversation. The archive write is the only record change; the native
       * conversation remains recoverable from DSH's archive.
       */
      async function deleteSession(teacherId, unitId, sessionId) {
        const teacher = teacherOf(teacherId)
        if (teacher === null) return false
        if (ctx.workspaces === undefined || typeof ctx.workspaces.archiveSession !== 'function') {
          report('noticeSessionDeleteFailed', { message: 'archiveSession unavailable' })
          return false
        }
        if (state.nativeSessionId === sessionId) closeClassroom(false)
        try {
          await ctx.workspaces.archiveSession(sessionId, { stopActivity: true })
        } catch (error) {
          report('noticeSessionDeleteFailed', { message: messageOf(error) })
          return false
        }
        try {
          await updateArchive(teacherId, (draft) => {
            const row = findUnitIn(draft, unitId)
            if (row === null) return
            const sessions = asArray(row.unit.sessions).filter((session) => session.id !== sessionId)
            row.unit.sessions = sessions
            if (row.unit.sessionId === sessionId) {
              const next = sessions
                .slice()
                .sort((left, right) => String(right.lastActiveAt).localeCompare(String(left.lastActiveAt)))[0] || null
              row.unit.sessionId = next === null ? null : next.id
              if (next !== null) row.unit.mode = next.mode
            }
            row.unit.updatedAt = nowIso()
            draft.lastStudiedAt = Date.now()
          }, { strict: true, retryOnConflict: true })
          return true
        } catch (error) {
          report('noticeSessionDeleteFailed', { message: messageOf(error) })
          return false
        }
      }

      /**
       * Open a fresh Session on the chapter's primary unit. The new Session is
       * created first; only after that succeeds do we write its id back (strict
       * archive PUT). On a write-back failure the optimistic local copy is
       * restored, so the old sessionId survives on both sides.
       */
      async function newSessionForChapter(teacherId, chapterId, files, mode, range) {
        beginClassroomNavigation()
        const sessionMode = mode === 'review' ? 'review' : 'main'
        const teacher = teacherOf(teacherId)
        if (teacher === null) return
        if (!isPathLike(teacher.workspace)) {
          report('noticeWorkspaceUnset')
          return
        }
        let unit
        try {
          unit = await ensureChapterRangeUnit(teacherId, chapterId, range, sessionMode)
        } catch (error) {
          report('noticeNewSessionFailed', { message: messageOf(error) })
          return
        }
        if (unit === null) return
        const archive = state.archives[teacherId]
        const found = findUnitIn(archive, unit.id)
        if (found === null) return
        const previous = {
          sessionId: found.unit.sessionId === undefined ? null : found.unit.sessionId,
          mode: found.unit.mode,
          status: found.unit.status,
          updatedAt: found.unit.updatedAt,
          sessions: asArray(found.unit.sessions).map((session) => Object.assign({}, session)),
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
            row.unit.mode = sessionMode
            row.unit.status = sessionMode === 'review' ? 'review' : 'learning'
            row.unit.updatedAt = nowIso()
            recordUnitSession(row.unit, sessionId, sessionMode, nowIso(), files)
            draft.lastStudiedAt = Date.now()
          }, { strict: true, retryOnConflict: true })
        } catch (error) {
          if (isConflict(error)) {
            report('noticeNewSessionFailed', { message: messageOf(error) })
            return
          }
          const current = state.archives[teacherId]
          if (current !== undefined) {
            const draft = clone(current)
            const row = findUnitIn(draft, unit.id)
            if (row !== null && row.unit.sessionId === sessionId) {
              row.unit.sessionId = previous.sessionId
              row.unit.mode = previous.mode
              row.unit.status = previous.status
              row.unit.updatedAt = previous.updatedAt
              row.unit.sessions = previous.sessions
              draft.lastStudiedAt = previousLastStudied
              setArchive(teacherId, draft)
            }
          }
          console.error('learning: new chapter session write-back failed', error)
          report('noticeNewSessionFailed', { message: messageOf(error) })
          return
        }
        await applyCourseModel(teacher, sessionId)
        try {
          await enterClassroom(teacherId, unit.id, sessionMode, {
            sessionId,
            files: Array.isArray(files) ? files : [],
          })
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

      /**
       * Append one finished flashcard batch. The archive stays bounded and the
       * progress dashboard can show real card/accuracy counts without guessing
       * from individual card history rows.
       */
      async function recordReviewRun(teacherId, run) {
        if (state.archives[teacherId] === undefined) return
        const value = run !== null && run !== undefined && typeof run === 'object' ? run : {}
        const grades = { 1: 0, 2: 0, 3: 0, 4: 0 }
        for (const grade of [1, 2, 3, 4]) {
          const count = Number(value.grades !== null && value.grades !== undefined ? value.grades[grade] : 0)
          grades[grade] = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0
        }
        const cardCount = Math.max(0, Math.floor(Number(value.cardCount) || 0))
        if (cardCount === 0) return
        const finishedAt = nowIso()
        const entry = {
          id: uid('review'),
          chapterId: asText(value.chapterId) || null,
          unitId: asText(value.unitId) || null,
          startedAt: asText(value.startedAt) || finishedAt,
          finishedAt,
          cardCount,
          grades,
        }
        try {
          await updateArchive(teacherId, (draft) => {
            if (entry.chapterId !== null && findChapterIn(draft, entry.chapterId) === null) entry.chapterId = null
            if (entry.unitId !== null && findUnitIn(draft, entry.unitId) === null) entry.unitId = null
            draft.reviewRuns = asArray(draft.reviewRuns).concat([entry]).slice(-50)
          })
        } catch (error) {
          if (!isConflict(error)) console.error('learning: review run write failed', error)
        }
      }

      /**
       * Persist the files sent from the native classroom header. The native
       * composer owns the text; this only records which library files were
       * already handed to the teacher, so the session list can show them and a
       * reopened session does not look attachment-free.
       */
      async function recordSessionAttachments(sessionId, files) {
        const context = findClassroomSessionContext(state, sessionId)
        if (context === null) return false
        const attachments = normalizeAttachmentList(files)
        if (attachments.length === 0) return false
        const at = nowIso()
        try {
          await updateArchive(context.teacher.id, (draft) => {
            const row = findUnitIn(draft, context.unit.id)
            if (row === null) return
            recordUnitSession(row.unit, sessionId, row.unit.mode, at, attachments)
            row.unit.updatedAt = at
          }, { strict: true, retryOnConflict: true })
          return true
        } catch (error) {
          if (!isConflict(error)) console.error('learning: session attachments write failed', error)
          return false
        }
      }

      const processedClassroomSessions = new Set()
      async function hideClassroomSessions() {
        const ids = new Set()
        for (const teacher of asArray(state.roster === null ? [] : state.roster.teachers)) {
          const archive = state.archives[teacher.id]
          if (archive === undefined) continue
          for (const row of allUnits(archive)) {
            for (const session of asArray(row.unit.sessions)) {
              if (session.id !== null && session.id !== undefined && session.id !== '') ids.add(session.id)
            }
            if (row.unit.sessionId !== null && row.unit.sessionId !== undefined && row.unit.sessionId !== '') ids.add(row.unit.sessionId)
          }
        }
        for (const id of ids) {
          if (processedClassroomSessions.has(id)) continue
          try {
            await ctx.workspaces.unarchiveSession(id)
          } catch (error) {
            // Unarchive is idempotent for live sessions; a race may still report an error.
          }
          hideClassroomSession(id)
          processedClassroomSessions.add(id)
        }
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
          createPersona,
          savePersona,
          deletePersona,
          probeHost,
          readPersonaBody,
          writePersonaBody,
          readBasePersona,
          writeBasePersona,
          setTeacherModel,
          loadModels,
          refreshRoster,
          applyClassroomModel,
          deleteTeacher,
          addChapter,
          updateChapter,
          deleteChapter,
          addUnit,
          updateUnit,
          deleteUnit,
          addPoint,
          setPointLevel,
          unpinPointLevel,
          adjustPointLevel,
          rateCard,
          revertCard,
          deleteCard,
          deleteCards,
          deletePoint,
          recordReviewRun,
          recordSessionAttachments,
          addWeak,
          updateWeak,
          deleteWeak,
          syncUpdates,
          refreshEvidence: (teacherId) => loadEvidence(teacherId),
          refreshCoverage: (teacherId) => loadCoverage(teacherId),
          saveNote,
          deleteNote,
          refreshNotes,
          refreshTeacher,
          readNote,
          exportCard,
          exportCardsCsv,
          openWorkspace,
          openNativeClassroom,
          leaveNativeClassroom,
          startUnit,
          continueUnit,
          openUnitSession,
          deleteSession,
          hideClassroomSessions,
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
          notify: (key, params) => report(key, params),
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

    function TeacherModelPicker(props) {
      const { teacher, models, t, onSelect } = props
      const current = teacher === null ? null : normalizeTeacherModel(teacher.model)
      const route = current === null ? '' : current.provider + '/' + current.model
      const groups = asArray(models.groups)
      let available = false
      let currentModel = null
      const options = []
      for (const group of groups) {
        const rows = []
        for (const model of asArray(group.models)) {
          const value = group.id + '/' + model.id
          if (value === route) {
            available = true
            currentModel = model
          }
          rows.push(h('option', { key: value, value }, model.name))
        }
        if (rows.length > 0) {
          options.push(h('optgroup', { key: group.id, label: group.name }, rows))
        }
      }
      const defaultRoute = models.default === null || models.default === undefined
        ? ''
        : models.default.provider + '/' + models.default.model
      const defaultLabel = defaultRoute === ''
        ? t('modelFollowDefault')
        : t('modelFollowDefaultWithRoute', { route: defaultRoute })
      const optionsAll = [h('option', { key: '', value: '' }, defaultLabel)]
      if (current !== null && !available) {
        optionsAll.push(h('option', {
          key: 'current-unavailable',
          value: route,
        }, t('modelUnavailableOption', { provider: current.provider, model: current.model })))
      }
      optionsAll.push(...options)
      const disabled = teacher === null || models.status === 'loading' || models.status === 'error'
      const selectValue = models.status === 'loading' || models.status === 'error' ? '' : route
      const efforts = currentModel === null || currentModel.reasoning === null
        ? []
        : currentModel.reasoning.efforts
      const supportsEffort = efforts.length > 0
      const effortValue = current !== null && current.reasoningEffort !== null
        && efforts.some((effort) => effort.id === current.reasoningEffort)
        ? current.reasoningEffort
        : ''
      const effortDisabled = disabled || current === null || !supportsEffort
      const effortOptions = current === null
        ? [h('option', { key: 'default', value: '' }, t('effortDefault'))]
        : !supportsEffort
          ? [h('option', { key: 'unsupported', value: '' }, t('effortUnsupported'))]
          : [
            h('option', { key: 'default', value: '' }, t('effortDefault')),
            ...efforts.map((effort) => h('option', {
              key: effort.id,
              value: effort.id,
            }, effort.name === '' ? effort.id : effort.name)),
          ]
      const onChangeModel = (event) => {
        const value = event.target.value
        if (value === '') {
          onSelect(null)
          return
        }
        for (const group of groups) {
          const model = asArray(group.models).find((item) => group.id + '/' + item.id === value)
          if (model !== undefined) {
            const oldEffort = current === null ? null : current.reasoningEffort
            const keepEffort = oldEffort !== null
              && model.reasoning !== null
              && model.reasoning.efforts.some((effort) => effort.id === oldEffort)
              ? oldEffort
              : null
            onSelect({ provider: group.id, model: model.id, reasoningEffort: keepEffort })
            return
          }
        }
      }
      const onChangeEffort = (event) => {
        if (current === null) return
        const value = event.target.value
        onSelect({
          provider: current.provider,
          model: current.model,
          reasoningEffort: value === '' ? null : value,
        })
      }
      return h('div', { className: 'dsh-lb-model-pickers' },
        h('label', { className: 'dsh-lb-model-picker' },
          h('span', { className: 'dsh-lb-model-label' }, t('teacherModel')),
          h('select', {
            className: 'dsh-lb-model-select',
            value: selectValue,
            disabled,
            title: models.status === 'error' ? models.error : undefined,
            onChange: onChangeModel,
          },
          models.status === 'loading'
            ? h('option', { value: '' }, t('modelListLoading'))
            : models.status === 'error'
              ? h('option', { value: '' }, t('modelListError'))
              : optionsAll)),
        h('label', { className: 'dsh-lb-model-picker' },
          h('span', { className: 'dsh-lb-model-label' }, t('effortLabel')),
          h('select', {
            className: 'dsh-lb-model-select dsh-lb-effort-select',
            value: effortValue,
            disabled: effortDisabled,
            title: current !== null && !supportsEffort ? t('effortUnsupported') : undefined,
            onChange: onChangeEffort,
          },
          models.status === 'loading'
            ? h('option', { value: '' }, t('modelListLoading'))
            : models.status === 'error'
              ? h('option', { value: '' }, t('modelListError'))
              : effortOptions)))
    }

    function TeacherRow(props) {
      const { teacher, selected, onSelect } = props
      return h('li', { className: 'dsh-lb-row-item' }, h('button', {
        type: 'button',
        className: 'dsh-lb-row dsh-lb-row--name-only',
        'aria-current': selected ? 'true' : undefined,
        onClick: () => onSelect(teacher.id),
      },
      h('span', { className: 'dsh-lb-row-course' }, teacher.course.trim() === '' ? TEACHER_NAME : teacher.course)))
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
      props.plain === true ? null : h('div', { className: 'dsh-lb-dialog-foot' },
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
      const personas = asArray(props.personas)
      const [personaId, setPersonaId] = useState(() => {
        const wanted = initial === null ? asText(props.defaultPersonaId).trim() : asText(initial.personaId).trim()
        if (wanted !== '' && personas.some((persona) => persona.id === wanted)) return wanted
        return personas.length > 0 ? personas[0].id : ''
      })
      const persona = personas.find((item) => item.id === personaId) || null
      const [course, setCourse] = useState(initial === null ? '' : initial.course)
      const [addendum, setAddendum] = useState(initial === null ? '' : normalizeAddendum(initial.addendum))
      const [workspace, setWorkspace] = useState(initial === null ? '' : initial.workspace)
      const [roots, setRoots] = useState(initial === null ? [{ id: '', name: '', path: '' }] : asArray(initial.roots).map((root) => ({
        id: root.id,
        name: root.name,
        path: root.path,
      })))
      const [picker, setPicker] = useState(null)
      const valid = persona !== null && course.trim() !== '' && isPathLike(workspace)
        && roots.length >= 1 && roots.length <= MAX_ROOTS
        && roots.every((root) => isPathLike(root.path))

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
            name: persona === null ? TEACHER_NAME : persona.name,
            personaId,
            course: course.trim(),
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
      h(Field, { label: t('formPersona') },
        h('select', {
          className: 'dsh-lb-select',
          value: personaId,
          disabled: personas.length === 0,
          onChange: (event) => setPersonaId(event.target.value),
        }, personas.length === 0
          ? h('option', { value: '' }, t('formPersonaEmpty'))
          : personas.map((item) => h('option', { key: item.id, value: item.id }, item.name + (asText(item.tagline).trim() === '' ? '' : ' · ' + item.tagline)))),
        persona === null ? null : h('span', { className: 'dsh-lb-field-hint' }, t('formPersonaHint'))),
      h(Field, { label: t('formCourse') },
        h('input', {
          className: 'dsh-lb-input',
          value: course,
          placeholder: t('formCourse'),
          onChange: (event) => setCourse(event.target.value),
        })),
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

      return dialog
    }

    /**
     * Avatar field for one teacher persona: pick a local image, crop it to the
     * square stage and hand the JPEG data URL back to the manager's draft.
     */
    function PersonaAvatarField(props) {
      const { t, avatar, onChange } = props
      const [error, setError] = useState('')
      const [crop, setCrop] = useState(null)
      const fileRef = useRef(null)

      const handleFile = (event) => {
        const file = event.target.files && event.target.files[0] ? event.target.files[0] : null
        if (event.target && typeof event.target.value === 'string') event.target.value = ''
        if (file === null) return
        if (typeof file.size === 'number' && file.size > 5 * 1024 * 1024) {
          setError(t('avatarTooLarge'))
          return
        }
        if (!/^image\/(png|jpeg|webp)$/.test(typeof file.type === 'string' ? file.type : '')) {
          setError(t('avatarBadType'))
          return
        }
        const reader = new FileReader()
        reader.onerror = () => setError(t('avatarReadFailed'))
        reader.onload = () => {
          const result = typeof reader.result === 'string' ? reader.result : ''
          if (result === '') {
            setError(t('avatarReadFailed'))
            return
          }
          const image = new Image()
          image.onerror = () => setError(t('avatarReadFailed'))
          image.onload = () => {
            const width = image.naturalWidth || image.width
            const height = image.naturalHeight || image.height
            if (width <= 0 || height <= 0) {
              setError(t('avatarReadFailed'))
              return
            }
            setError('')
            setCrop({ src: result, width, height })
          }
          image.src = result
        }
        try {
          reader.readAsDataURL(file)
        } catch (launchError) {
          setError(t('avatarReadFailed'))
        }
      }

      return h('div', { className: 'dsh-lb-field' },
        h('span', { className: 'dsh-lb-field-label' }, t('personaAvatar')),
        h('div', { className: 'dsh-lb-avatar-row' },
          h(TeacherAvatar, {
            teacher: { name: '', course: '', avatar, accent: 0 },
            variant: 'detail',
          }),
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
            onChange: handleFile,
          }),
          avatar === ''
            ? null
            : h(Button, {
              size: 'sm',
              variant: 'ghost',
              onClick: () => {
                onChange('')
                setError('')
              },
            }, t('formAvatarClear'))),
        error === '' ? null : h('span', { className: 'dsh-lb-field-error' }, error),
        crop === null ? null : h(AvatarCropDialog, {
          t,
          src: crop.src,
          imageWidth: crop.width,
          imageHeight: crop.height,
          onCancel: () => setCrop(null),
          onConfirm: (dataUrl) => {
            onChange(dataUrl)
            setError('')
            setCrop(null)
          },
        }))
    }

    /**
     * One manager for every teacher persona plus the shared discipline.
     * The left column selects a persona (or the shared row); the right column
     * edits its identity and prompt body. A persona that still teaches a course
     * cannot be deleted until that course points elsewhere.
     */
    function PersonaManagerDialog(props) {
      const { t, personas, initialPersonaId, onClose } = props
      const list = asArray(personas)
      const counts = props.counts === undefined || props.counts === null ? {} : props.counts
      const initialKey = asText(initialPersonaId).trim() !== '' && list.some((persona) => persona.id === initialPersonaId)
        ? initialPersonaId
        : BASE_PERSONA_KEY
      const [selected, setSelected] = useState(initialKey)
      const [draft, setDraft] = useState({ name: '', tagline: '', body: '', avatar: '' })
      const [loading, setLoading] = useState(true)
      const [saving, setSaving] = useState(false)
      const [saved, setSaved] = useState(false)
      const [error, setError] = useState(null)
      const [deleteArmed, setDeleteArmed] = useState(false)
      const isBase = selected === BASE_PERSONA_KEY
      const isNew = selected === '__new__'
      const persona = isBase || isNew ? null : (list.find((item) => item.id === selected) || null)

      const fail = (key, loadError) => {
        setLoading(false)
        setError(t(key, { message: messageOf(loadError) }))
      }

      useEffect(() => {
        let cancelled = false
        setLoading(true)
        setSaved(false)
        setDeleteArmed(false)
        setError(null)
        if (selected === BASE_PERSONA_KEY) {
          Promise.resolve().then(() => props.onLoadBase()).then((text) => {
            if (cancelled) return
            setDraft({ name: '', tagline: '', body: asText(text), avatar: '' })
            setLoading(false)
          }).catch((loadError) => {
            if (!cancelled) fail('personaLoadFailed', loadError)
          })
        } else if (selected === '__new__') {
          setDraft({ name: '', tagline: '', body: NEW_PERSONA_TEMPLATE, avatar: '' })
          setLoading(false)
        } else {
          Promise.resolve().then(() => props.onLoadPersona(selected)).then((result) => {
            if (cancelled) return
            const record = list.find((item) => item.id === selected) || null
            setDraft({
              name: record === null ? '' : record.name,
              tagline: record === null ? '' : asText(record.tagline),
              body: asText(result && result.text),
              avatar: record === null ? '' : normalizeAvatar(record.avatar),
            })
            setLoading(false)
          }).catch((loadError) => {
            if (!cancelled) fail('personaLoadFailed', loadError)
          })
        }
        return () => {
          cancelled = true
        }
      }, [selected])

      const save = () => {
        if (loading || saving) return
        const name = draft.name.trim()
        if (!isBase && name === '') {
          setError(t('personaNameRequired'))
          return
        }
        setSaving(true)
        setError(null)
        setSaved(false)
        const values = { name, tagline: draft.tagline.trim(), text: draft.body, avatar: draft.avatar }
        let work
        if (isBase) work = props.onSaveBase(draft.body)
        else if (isNew) work = props.onCreatePersona(values)
        else work = props.onSavePersona(selected, values)
        Promise.resolve().then(() => work).then((result) => {
          if (result === false || result === null || result === undefined) {
            setError(t('personaSaveFailed', { message: t('personaSaveUnavailable') }))
            return
          }
          if (isNew && result !== null && typeof result === 'object' && asText(result.id) !== '') {
            setSelected(result.id)
          }
          setSaved(true)
        }).catch((saveError) => {
          setError(t('personaSaveFailed', { message: messageOf(saveError) }))
        }).finally(() => {
          setSaving(false)
        })
      }

      const remove = () => {
        if (persona === null || saving) return
        if (!deleteArmed) {
          setDeleteArmed(true)
          return
        }
        setSaving(true)
        setError(null)
        Promise.resolve().then(() => props.onDeletePersona(persona.id)).then((ok) => {
          if (ok === false) {
            setError(t('personaDeleteBlocked', { name: persona.name }))
            return
          }
          setSelected(BASE_PERSONA_KEY)
        }).catch((deleteError) => {
          setError(t('personaSaveFailed', { message: messageOf(deleteError) }))
        }).finally(() => {
          setSaving(false)
        })
      }

      const item = (key, name, tagline, accent, badge, avatar) => h('button', {
        key,
        type: 'button',
        className: 'dsh-lb-persona-item' + (selected === key ? ' dsh-lb-persona-item--on' : ''),
        onClick: () => setSelected(key),
      },
      key === BASE_PERSONA_KEY
        ? null
        : h(TeacherAvatar, { teacher: { name, course: name, avatar: avatar === undefined ? '' : avatar, accent } }),
      h('span', { className: 'dsh-lb-persona-item-text' },
        h('span', { className: 'dsh-lb-persona-item-name' }, name),
        h('span', { className: 'dsh-lb-persona-item-tagline' }, tagline),
        badge === undefined ? null : h('span', { className: 'dsh-lb-persona-item-badge' }, badge)))

      const listNode = h('div', { className: 'dsh-lb-persona-list' },
        h('p', { className: 'dsh-lb-persona-list-title' }, t('personaListTitle')),
        item(BASE_PERSONA_KEY, t('personaBaseName'), t('personaBaseHint'), 1),
        list.map((row) => item(row.id, row.name, asText(row.tagline), row.accent,
          counts[row.id] === undefined || counts[row.id] === 0 ? undefined : t('personaCourseCount', { count: counts[row.id] }),
          normalizeAvatar(row.avatar))),
        h(Button, {
          size: 'sm',
          glyph: 'plus',
          onClick: () => setSelected('__new__'),
        }, t('personaNew')))

      const head = h('div', { className: 'dsh-lb-persona-form-head' },
        h('h3', null, isBase ? t('personaBaseName') : (isNew ? t('personaNew') : (persona === null ? t('personaTitle') : persona.name))),
        isBase
          ? h('p', { className: 'dsh-lb-persona-hint' }, t('personaBaseDescription'))
          : h('p', { className: 'dsh-lb-persona-hint' }, t('personaScopeHint')))

      const fields = []
      if (!isBase) {
        fields.push(h(PersonaAvatarField, {
          key: 'avatar',
          t,
          avatar: draft.avatar,
          onChange: (value) => {
            setDraft(Object.assign({}, draft, { avatar: value }))
            setSaved(false)
          },
        }))
        fields.push(h(Field, { key: 'name', label: t('personaName') },
          h('input', {
            className: 'dsh-lb-input',
            value: draft.name,
            maxLength: PERSONA_NAME_MAX,
            placeholder: t('personaNamePlaceholder'),
            onChange: (event) => {
              setDraft(Object.assign({}, draft, { name: event.target.value }))
              setSaved(false)
            },
          })))
        fields.push(h(Field, { key: 'tagline', label: t('personaTagline') },
          h('input', {
            className: 'dsh-lb-input',
            value: draft.tagline,
            maxLength: PERSONA_TAGLINE_MAX,
            placeholder: t('personaTaglinePlaceholder'),
            onChange: (event) => {
              setDraft(Object.assign({}, draft, { tagline: event.target.value }))
              setSaved(false)
            },
          })))
      }
      fields.push(h(Field, { key: 'body', label: isBase ? t('personaBaseBody') : t('personaBody') },
        h('textarea', {
          className: 'dsh-lb-textarea dsh-lb-textarea--persona',
          value: draft.body,
          rows: 16,
          disabled: loading,
          onChange: (event) => {
            setDraft(Object.assign({}, draft, { body: event.target.value }))
            setSaved(false)
          },
        })))
      fields.push(h('p', { key: 'count', className: 'dsh-lb-persona-count' },
        t('personaChars', { count: Array.from(draft.body).length })))

      return h(Dialog, {
        t,
        title: t('personaManageTitle'),
        className: 'dsh-lb-dialog--personas',
        onClose,
        saveDisabled: loading || saving,
        onSave: save,
      },
      error === null
        ? null
        : h('div', { className: 'dsh-lb-notice', role: 'status' },
          h('span', null, error),
          h(IconButton, { glyph: 'close', title: t('noticeDismiss'), onClick: () => setError(null) })),
      h('div', { className: 'dsh-lb-persona-manager' },
        listNode,
        h('div', { className: 'dsh-lb-persona-form' },
          head,
          loading ? h('p', { className: 'dsh-lb-empty-hint' }, t('personaLoading')) : null,
          loading ? null : fields,
          loading || isBase || isNew || persona === null
            ? null
            : h(Button, {
              size: 'sm',
              variant: 'danger',
              onClick: remove,
            }, deleteArmed ? t('personaDeleteConfirm') : t('personaDelete')),
          saved ? h('p', { className: 'dsh-lb-persona-saved', role: 'status' }, t('personaSaved')) : null)))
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
          maxLength: 500,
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

    function CardsPanel(props) {
      const { teacher, archive, t, actions, onClose } = props
      const cards = asArray(archive.cards)
      const [filter, setFilter] = useState('all')
      const [selected, setSelected] = useState(() => new Set())
      const rows = cards.map((card) => ({
        card,
        issues: cardQualityOf(card, cards),
        level: cardLevelOf(card),
        reviewed: card.sched !== null && card.sched !== undefined,
      }))
      const counts = {
        all: rows.length,
        issues: rows.filter((row) => row.issues.length > 0).length,
        unrated: rows.filter((row) => !row.reviewed).length,
      }
      const visible = rows.filter((row) => {
        if (filter === 'issues') return row.issues.length > 0
        if (filter === 'unrated') return !row.reviewed
        return true
      })
      const toggle = (id) => {
        setSelected((previous) => {
          const next = new Set(previous)
          if (next.has(id)) next.delete(id)
          else next.add(id)
          return next
        })
      }
      const remove = (ids) => {
        if (asArray(ids).length === 0) return
        void actions.deleteCards(teacher.id, ids)
        setSelected((previous) => {
          const next = new Set(previous)
          for (const id of ids) next.delete(id)
          return next
        })
      }
      const allVisibleSelected = visible.length > 0 && visible.every((row) => selected.has(row.card.id))
      const textOf = (card) => {
        const front = asText(card.front).trim()
        const cloze = asText(card.cloze).trim()
        if (front !== '') return front
        if (cloze !== '') return cloze.replace(/\{\{c\d+::([\s\S]*?)\}\}/g, '［$1］')
        return asText(card.back).trim()
      }
      return h('div', {
        className: 'dsh-lb-flash-overlay dsh-lb-cards-overlay',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t('cardsTitle'),
        style: overlayBackdropStyle(),
      },
      h('div', { className: 'dsh-lb-knowledge-head' },
        h('div', { className: 'dsh-lb-knowledge-heading' },
          h('h2', { className: 'dsh-lb-knowledge-title' }, t('cardsTitle')),
          h('span', { className: 'dsh-lb-knowledge-count' }, t('cardsTotal', { count: cards.length }))),
        h(IconButton, { glyph: 'close', title: t('formClose'), onClick: onClose })),
      h('div', { className: 'dsh-lb-kp-filters', role: 'group', 'aria-label': t('cardsTitle') },
        [['all', 'cardsFilterAll'], ['issues', 'cardsFilterIssues'], ['unrated', 'cardsFilterUnrated']]
          .map((entry) => h('button', {
            key: 'card-filter-' + entry[0],
            type: 'button',
            className: 'dsh-lb-kp-filter' + (filter === entry[0] ? ' is-active' : ''),
            'aria-pressed': filter === entry[0] ? 'true' : 'false',
            onClick: () => setFilter(entry[0]),
          }, t(entry[1], { count: counts[entry[0]] })))),
      h('div', { className: 'dsh-lb-cards-toolbar' },
        h('button', {
          type: 'button',
          className: 'dsh-lb-kp-filter',
          onClick: () => {
            setSelected((previous) => {
              const next = new Set(previous)
              if (allVisibleSelected) for (const row of visible) next.delete(row.card.id)
              else for (const row of visible) next.add(row.card.id)
              return next
            })
          },
        }, t(allVisibleSelected ? 'cardsSelectNone' : 'cardsSelectAll')),
        h('span', { className: 'dsh-lb-cards-count' }, t('cardsSelected', { count: selected.size })),
        h('button', {
          type: 'button',
          className: 'dsh-lb-kp-filter dsh-lb-cards-danger',
          disabled: selected.size === 0,
          onClick: () => remove([...selected]),
        }, t('cardsDeleteSelected'))),
      h('div', { className: 'dsh-lb-cards-scroll' },
        visible.length === 0
          ? h('p', { className: 'dsh-lb-empty-hint dsh-lb-knowledge-empty' }, t('cardsEmpty'))
          : h('ul', { className: 'dsh-lb-cards-list' }, visible.map((row) => h('li', {
              key: row.card.id,
              className: 'dsh-lb-cards-row' + (selected.has(row.card.id) ? ' is-selected' : ''),
            },
            h('input', {
              type: 'checkbox',
              className: 'dsh-lb-cards-check',
              checked: selected.has(row.card.id),
              'aria-label': t('cardsSelectOne'),
              onChange: () => toggle(row.card.id),
            }),
            h('span', { className: 'dsh-lb-cards-type' + (row.card.type === 'cloze' ? ' is-cloze' : '') },
              t(row.card.type === 'cloze' ? 'cardsTypeCloze' : 'cardsTypeBasic')),
            h('span', { className: 'dsh-lb-cards-text', title: textOf(row.card) }, textOf(row.card)),
            row.issues.length > 0
              ? h('span', { className: 'dsh-lb-cards-issue', title: row.issues.map((issue) => t(QUALITY_KEY[issue])).join('；') },
                  '⚠ ' + String(row.issues.length))
              : null,
            row.level === null
              ? h('span', { className: 'dsh-lb-cards-state' }, t('cardsUnrated'))
              : h('span', { className: 'dsh-lb-cards-state' }, t(LEVEL_KEY[row.level])),
            h('button', {
              type: 'button',
              className: 'dsh-lb-cards-delete',
              title: t('cardsDeleteOne'),
              onClick: () => remove([row.card.id]),
            }, '🗑'))))),
      h('div', { className: 'dsh-lb-cards-foot' },
        h(Button, { onClick: onClose }, t('formClose'))))
    }

    function CurrentUnitBlock(props) {
      const { teacher, archive, t, actions } = props
      const chapters = asArray(archive.chapters)
      const points = asArray(archive.points)
      const [panelChapterId, setPanelChapterId] = useState(null)
      const [cardsOpen, setCardsOpen] = useState(false)
      const cards = asArray(archive.cards)
      const canFlash = points.length > 0 || cards.length > 0
      const card = h(Card, {
        title: t('blockKnowledge'),
        extra: h('div', { className: 'dsh-lb-card-actions' },
          h(Button, { size: 'sm', onClick: () => setCardsOpen(true) }, t('cardsButton', { count: cards.length })),
          h(Button, {
            size: 'sm',
            disabled: !canFlash,
            onClick: () => {
              if (typeof props.onOpenFlash === 'function') props.onOpenFlash()
            },
          }, t('flashButton'))),
      },
      chapters.length === 0
        ? h(Empty, { title: t('knowledgeEmpty') })
        : h('div', { className: 'dsh-lb-kp-summary-list' }, chapters.map((chapter) => {
          const chapterPoints = chapterPointsOf(archive, chapter)
          const counts = {}
          for (const level of LEVELS) counts[level] = 0
          for (const point of chapterPoints) counts[effectiveLevelOf(archive, point)] += 1
          return h('div', { key: chapter.id, className: 'dsh-lb-kp-summary' },
            h('div', { className: 'dsh-lb-kp-summary-main' },
              h('span', { className: 'dsh-lb-kp-title' }, chapter.title),
              h('span', { className: 'dsh-lb-kp-count' }, t('chapterPointCount', { count: chapterPoints.length })),
              h('span', { className: 'dsh-lb-kp-levels' },
                LEVELS.map((level) => t(LEVEL_SHORT_KEY[level]) + ' ' + counts[level]).join(' · '))),
            h(Button, {
              size: 'sm',
              onClick: () => setPanelChapterId(chapter.id),
            }, t('knowledgeView')))
        })))
      return h('div', null,
        card,
        panelChapterId === null ? null : h(KnowledgePanel, {
          teacher,
          archive,
          t,
          actions,
          initialChapterId: panelChapterId,
          onClose: () => setPanelChapterId(null),
        }),
        cardsOpen ? h(CardsPanel, {
          teacher,
          archive,
          t,
          actions,
          onClose: () => setCardsOpen(false),
        }) : null)
    }

    function KnowledgePanel(props) {
      const { teacher, archive, t, actions, initialChapterId, onClose } = props
      const chapters = asArray(archive.chapters)
      const currentChapter = currentUnitOf(archive)
      const initial = chapters.some((chapter) => chapter.id === initialChapterId)
        ? initialChapterId
        : (currentChapter === null ? (chapters[0] ? chapters[0].id : null) : currentChapter.chapter.id)
      const [selectedChapterId, setSelectedChapterId] = useState(initial)
      const [draft, setDraft] = useState('')
      const [openPointId, setOpenPointId] = useState(null)
      const [levelFilter, setLevelFilter] = useState('all')
      const [collapsedUnits, setCollapsedUnits] = useState(() => new Set())
      const selected = chapters.find((chapter) => chapter.id === selectedChapterId) || chapters[0] || null
      const points = selected === null ? [] : chapterPointsOf(archive, selected)
      const primary = selected === null ? null : primaryUnitOf(selected)
      const addPoint = () => {
        if (selected === null || primary === null) return
        const title = draft.trim()
        if (title === '') return
        actions.addPoint(teacher.id, selected.id, primary.id, title)
        setDraft('')
      }
      useEffect(() => {
        if (typeof document === 'undefined' || document === null || typeof document.addEventListener !== 'function') return undefined
        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            onClose()
          }
        }
        document.addEventListener('keydown', onKeyDown)
        return () => document.removeEventListener('keydown', onKeyDown)
      }, [onClose])
      const rows = points.map((point) => ({
        point,
        shown: effectiveLevelOf(archive, point),
        auto: autoLevelOf(archive, point),
        cardCount: cardsOfPoint(archive, point).length,
      }))
      const filterCounts = {
        all: rows.length,
        none: rows.filter((row) => row.cardCount === 0).length,
        'needs-work': rows.filter((row) => row.shown === 'needs-work').length,
        'not-understood': rows.filter((row) => row.shown === 'not-understood').length,
      }
      const visibleRows = filterPointRows(rows, levelFilter)
      const chapterUnits = selected === null ? [] : asArray(selected.units)
      const groups = groupRowsByUnit(visibleRows, chapterUnits, t('kpGroupOther'))

      const toggleUnit = (key) => {
        setCollapsedUnits((previous) => {
          const next = new Set(previous)
          if (next.has(key)) next.delete(key)
          else next.add(key)
          return next
        })
      }

      const renderRow = (row) => {
        const { point, shown, auto, cardCount } = row
        const shownIndex = LEVELS.indexOf(shown)
        const open = openPointId === point.id
        return h('li', {
          key: point.id,
          className: 'dsh-lb-knowledge-item' + (open ? ' is-open' : ''),
        },
        h('span', { className: 'dsh-lb-kp-bar', title: t(LEVEL_KEY[shown]) },
          LEVELS.map((level, index) => h('span', {
            key: 'kp-seg-' + level,
            className: 'dsh-lb-kp-bar-seg' + (index === shownIndex ? ' is-on level-' + level : ''),
          }))),
        h('span', { className: 'dsh-lb-knowledge-item-title', title: point.title }, point.title),
        cardCount > 1
          ? h('span', {
              className: 'dsh-lb-card-count',
              title: t('cardCountHint', { count: cardCount }),
            }, t('cardCount', { count: cardCount }))
          : null,
        auto !== null && auto !== shown
          ? h('button', {
              type: 'button',
              className: 'dsh-lb-level-auto',
              title: t('levelAutoHint', { level: t(LEVEL_KEY[auto]) }),
              onClick: () => actions.unpinPointLevel(teacher.id, point.id),
            }, t('levelAutoTag') + ' ' + t(LEVEL_KEY[auto]))
          : null,
        open
          ? h('span', { className: 'dsh-lb-levels' }, LEVELS.map((level) => h('button', {
              key: level,
              type: 'button',
              className: 'dsh-lb-level',
              'aria-pressed': shown === level ? 'true' : 'false',
              onClick: () => {
                actions.setPointLevel(teacher.id, point.id, level)
                setOpenPointId(null)
              },
            }, t(LEVEL_KEY[level]))))
          : h('button', {
              type: 'button',
              className: 'dsh-lb-level-pill level-' + shown,
              'aria-expanded': 'false',
              title: t('levelEditHint'),
              onClick: () => setOpenPointId(point.id),
            }, t(LEVEL_KEY[shown]),
            h('span', { className: 'dsh-lb-level-caret', 'aria-hidden': 'true' }, '▾')),
        h(IconButton, {
          glyph: 'trash',
          title: t('itemDelete'),
          onClick: () => actions.deletePoint(teacher.id, point.id),
        }))
      }

      return h('div', {
        className: 'dsh-lb-flash-overlay dsh-lb-knowledge-overlay',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t('blockKnowledge'),
        'data-overlay-background-source': overlayBackgroundProbeResult().source,
        style: overlayBackdropStyle(),
        onMouseDown: (event) => {
          if (event.target === event.currentTarget) onClose()
        },
      },
      h('div', { className: 'dsh-lb-knowledge-head' },
        h('div', { className: 'dsh-lb-knowledge-heading' },
          h('h2', { className: 'dsh-lb-knowledge-title' }, selected === null ? t('blockKnowledge') : selected.title),
          h('span', { className: 'dsh-lb-knowledge-count' }, t('chapterPointCount', { count: points.length }))),
        h(IconButton, { glyph: 'close', title: t('formClose'), onClick: onClose })),
      h('div', { className: 'dsh-lb-flash-chapters', role: 'group', 'aria-label': t('flashChaptersLabel') },
        chapters.map((chapter) => h('button', {
          key: chapter.id,
          type: 'button',
          className: 'dsh-lb-flash-chip' + (selected !== null && selected.id === chapter.id ? ' is-active' : ''),
          'aria-pressed': selected !== null && selected.id === chapter.id ? 'true' : 'false',
          title: chapter.title,
          onClick: () => setSelectedChapterId(chapter.id),
        }, chapter.title))),
      h('div', { className: 'dsh-lb-kp-filters', role: 'group', 'aria-label': t('kpFilterLabel') },
        [['all', 'kpFilterAll'], ['none', 'kpFilterNoCards'], ['needs-work', 'kpFilterNeedsWork'], ['not-understood', 'kpFilterNotUnderstood']]
          .map((entry) => h('button', {
            key: 'kp-filter-' + entry[0],
            type: 'button',
            className: 'dsh-lb-kp-filter' + (levelFilter === entry[0] ? ' is-active' : ''),
            'aria-pressed': levelFilter === entry[0] ? 'true' : 'false',
            onClick: () => setLevelFilter(entry[0]),
          }, t(entry[1]) + ' · ' + String(filterCounts[entry[0]])))),
      h('div', { className: 'dsh-lb-knowledge-scroll' },
        points.length === 0
          ? h('p', { className: 'dsh-lb-empty-hint dsh-lb-knowledge-empty' }, t('knowledgeChapterEmpty'))
          : visibleRows.length === 0
            ? h('p', { className: 'dsh-lb-empty-hint dsh-lb-knowledge-empty' }, t('kpFilterEmpty'))
            : groups.map((group) => h('div', { key: group.key, className: 'dsh-lb-kp-group' },
                h('button', {
                  type: 'button',
                  className: 'dsh-lb-kp-group-head',
                  'aria-expanded': collapsedUnits.has(group.key) ? 'false' : 'true',
                  onClick: () => toggleUnit(group.key),
                },
                h('span', { className: 'dsh-lb-kp-group-caret', 'aria-hidden': 'true' }, collapsedUnits.has(group.key) ? '▸' : '▾'),
                h('span', { className: 'dsh-lb-kp-group-title' }, group.title),
                h('span', { className: 'dsh-lb-kp-group-count' }, String(group.rows.length))),
                collapsedUnits.has(group.key)
                  ? null
                  : h('ul', { className: 'dsh-lb-knowledge-list' }, group.rows.map(renderRow))))),
      h('div', { className: 'dsh-lb-knowledge-foot' },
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
        h(Button, {
          glyph: 'plus',
          disabled: draft.trim() === '' || primary === null,
          onClick: addPoint,
        }, t('pointAdd'))))
    }

    /** Split a `{{c1::…}}` sentence into plain and answer segments. */
    function clozeSegments(text) {
      const segments = []
      const source = asText(text)
      const pattern = /\{\{c\d+::([\s\S]*?)\}\}/g
      let last = 0
      let match
      while ((match = pattern.exec(source)) !== null) {
        if (match.index > last) segments.push({ answer: false, text: source.slice(last, match.index) })
        segments.push({ answer: true, text: match[1] })
        last = match.index + match[0].length
      }
      if (last < source.length) segments.push({ answer: false, text: source.slice(last) })
      return segments
    }

    /** Ratings per day over the last `days` days, oldest first. */
    function reviewHeatmap(cards, days, now) {
      const buckets = new Array(days).fill(0)
      const today = new Date(now)
      today.setHours(0, 0, 0, 0)
      const start = today.getTime() - (days - 1) * DAY_MS
      for (const card of asArray(cards)) {
        for (const entry of asArray(card.history)) {
          if (!Number.isFinite(entry.at)) continue
          const offset = Math.floor((entry.at - start) / DAY_MS)
          if (offset >= 0 && offset < days) buckets[offset] += 1
        }
      }
      return buckets
    }

    /** Issue codes that make a card bad for review, most severe first. */
    const QUALITY_KEY = {
      emptyBack: 'qualityEmptyBack',
      multiFact: 'qualityMultiFact',
      duplicate: 'qualityDuplicate',
      vagueBlank: 'qualityVagueBlank',
      longBlank: 'qualityLongBlank',
      fragmentedEnum: 'qualityFragmentedEnum',
      tooManyCards: 'qualityTooManyCards',
      tooLong: 'qualityTooLong',
      noContext: 'qualityNoContext',
      rawMath: 'qualityRawMath',
      noSource: 'qualityNoSource',
    }

    /** Titles that describe a list: these must not be split into one single-blank card per item. */
    const ENUMERATED_TITLE = /(三|四|五|六|两|几)(个|种|类|条|步|点|方面)|分类|特点|要素|步骤|组成|构成|类型/

    /**
     * Cheap, deterministic checks for the card shapes that review badly.
     * Returns issue codes in priority order; the UI shows the first one only,
     * so the hint never becomes a wall of warnings.
     */
    function cardQualityOf(card, allCards) {
      if (card === null || card === undefined) return []
      const issues = []
      const front = asText(card.front).trim()
      const back = asText(card.back).trim()
      const cloze = asText(card.cloze).trim()
      if (back === '' && cloze === '') issues.push('emptyBack')
      const lines = back === '' ? [] : back.split(/\r?\n/).filter((line) => line.trim() !== '')
      const enumerated = /(^|\n)\s*(\d+[.、)]|[①②③④⑤]|[-·])/.test(back)
      const labelled = (back.match(/：/g) || []).length >= 2
      if (lines.length >= 3 && (enumerated || labelled)) issues.push('multiFact')
      if (asText(card.type) === 'cloze' && cloze !== '') {
        const answers = []
        const blankPattern = /\{\{c\d+::([\s\S]*?)\}\}/g
        let blank = blankPattern.exec(cloze)
        while (blank !== null) {
          answers.push(blank[1].trim())
          blank = blankPattern.exec(cloze)
        }
        // A blank must be a term, number or symbol the reader can actually produce.
        if (answers.some((answer) => /必须|应该|可以|不能|需要|不必|属于|包括|依次|用于|由.{1,6}决定/.test(answer))) {
          issues.push('vagueBlank')
        }
        if (answers.some((answer) => answer.length > 12)) issues.push('longBlank')
        const pointTitle = asText(card.pointTitle).trim()
        const siblings = asArray(allCards).filter((other) => {
          if (other === card || other.id === card.id) return false
          const sameId = asText(card.pointId) !== '' && asText(other.pointId) === asText(card.pointId)
          const sameTitle = pointTitle !== '' && asText(other.pointTitle).trim() === pointTitle
          return sameId || sameTitle
        })
        if (pointTitle !== '' && ENUMERATED_TITLE.test(pointTitle) && answers.length <= 1 && siblings.length >= 2) {
          issues.push('fragmentedEnum')
        }
        if (siblings.length + 1 > 4) issues.push('tooManyCards')
      }
      // LaTeX written without $…$ renders as literal backslashes.
      if (/\\bmod|\\frac|\\equiv|\\cdot|\^\{/.test(back) && !/\$[^$]+\$/.test(back)) issues.push('rawMath')
      const normalize = (text) => asText(text).replace(/\s+/g, '').toLowerCase()
      const body = front === '' ? cloze : front
      const signature = asText(card.type) + '\u0000' + normalize(body)
      const duplicated = asArray(allCards).some((other) => other !== card && other.id !== card.id
        && asText(other.type) + '\u0000'
          + normalize(asText(other.front).trim() === '' ? asText(other.cloze) : asText(other.front)) === signature)
      if (duplicated) issues.push('duplicate')
      // Measure what the reader sees: one formula counts as one character, not its source.
      const visibleLength = (text) => asText(text).replace(/\$[^$]+\$/g, 'x').length
      if (visibleLength(front) > 60 || visibleLength(back) > 200) issues.push('tooLong')
      if (/它|这个|上述/.test(front)) issues.push('noContext')
      // A missing source is advisory (the persona asks for one) and would flag
      // nearly every legacy card, so it is deliberately not reported here.
      return issues
    }

    /** Map one card's review state onto the four-level mastery scale. */
    function cardLevelOf(card) {
      if (card === null || card === undefined) return null
      const sched = card.sched
      if (sched === null || sched === undefined || !Number.isFinite(sched.stability)) return null
      if (lastGradeOf(card) === 1) return 'not-understood'
      if (sched.stability >= 21) return 'mastered'
      if (sched.stability >= 3) return 'basic'
      return 'needs-work'
    }

    /** Cards belonging to one knowledge point; pointId wins, the title is the legacy fallback. */
    function cardsOfPoint(archive, point) {
      const id = asText(point.id)
      const title = asText(point.title).trim()
      return asArray(archive && archive.cards).filter((card) => {
        const cardPointId = asText(card.pointId)
        if (cardPointId !== '') return cardPointId === id
        return title !== '' && asText(card.pointTitle).trim() === title
      })
    }

    /**
     * Wooden-barrel level: the weakest reviewed card decides, so one shaky card
     * is not averaged away by three solid ones. Null when nothing was reviewed.
     */
    function autoLevelOf(archive, point) {
      const reviewed = cardsOfPoint(archive, point).filter((card) => cardLevelOf(card) !== null)
      if (reviewed.length === 0) return null
      let worst = 0
      for (const card of reviewed) {
        const index = LEVELS.indexOf(cardLevelOf(card))
        if (index > worst) worst = index
      }
      return LEVELS[worst]
    }

    /**
     * What the UI shows: a manual click pins the level, otherwise the reviewed
     * cards decide, otherwise the stored manual level stands.
     */
    function effectiveLevelOf(archive, point) {
      const auto = autoLevelOf(archive, point)
      if (point.pinned === true || auto === null) return levelOf(point.level)
      return auto
    }

    /** Filter knowledge-point rows for the panel's chip row. */
    function filterPointRows(rows, filter) {
      return asArray(rows).filter((row) => {
        if (filter === 'all') return true
        if (filter === 'none') return row.cardCount === 0
        return row.shown === filter
      })
    }

    /** Group rows by unit, ordered by the chapter's own unit order; unknown units go last. */
    function groupRowsByUnit(rows, units, otherLabel) {
      const order = asArray(units).map((unit) => unit.id)
      const titles = new Map(asArray(units).map((unit) => [unit.id, unit.title]))
      const groups = []
      const index = new Map()
      for (const row of asArray(rows)) {
        const key = asText(row.point.unitId) === '' ? '__other' : row.point.unitId
        if (!index.has(key)) {
          index.set(key, groups.length)
          groups.push({ key, title: titles.get(key) || otherLabel, rows: [] })
        }
        groups[index.get(key)].rows.push(row)
      }
      groups.sort((left, right) => {
        const a = order.indexOf(left.key)
        const b = order.indexOf(right.key)
        return (a < 0 ? Number.MAX_SAFE_INTEGER : a) - (b < 0 ? Number.MAX_SAFE_INTEGER : b)
      })
      return groups
    }

    /** Newest rating of one card, or null when it has never been rated. */
    function lastGradeOf(card) {
      if (card === null || card === undefined) return null
      const sched = card.sched
      if (sched !== null && sched !== undefined && Number.isFinite(sched.lastGrade)) return sched.lastGrade
      const history = asArray(card.history)
      const last = history[history.length - 1]
      return last !== undefined && last !== null && Number.isFinite(last.grade) ? last.grade : null
    }

    function FlashcardsOverlay(props) {
      const { teacher, archive, t, actions, onClose, embedded, onManageCards, onExport, onExportCsv, initialChapterId } = props
      const current = currentUnitOf(archive)
      const chapters = asArray(archive.chapters)
      const currentChapterId = current === null ? null : current.chapter.id
      const initialSelected = initialChapterId !== null && initialChapterId !== undefined && chapters.some((chapter) => chapter.id === initialChapterId)
        ? initialChapterId
        : (currentChapterId === null ? 'all' : currentChapterId)
      const [selectedChapterId, setSelectedChapterId] = useState(initialSelected)
      const [mode, setMode] = useState('today')
      const [shuffle, setShuffle] = useState(false)
      const [shuffleSeed, setShuffleSeed] = useState(0)
      const [flipped, setFlipped] = useState(false)
      const [error, setError] = useState('')
      const activeChapterId = selectedChapterId === 'all' || chapters.some((chapter) => chapter.id === selectedChapterId)
        ? selectedChapterId
        : 'all'
      const cards = asArray(archive.cards)
      const points = asArray(archive.points)
      const cardsById = useMemo(() => new Map(cards.map((card) => [card.id, card])), [cards])
      const pointsByTitle = useMemo(() => {
        const map = new Map()
        for (const point of points) {
          const title = asText(point.title).trim()
          if (title !== '') map.set(title, point)
        }
        return map
      }, [points])
      const scoped = useMemo(
        () => cards.filter((card) => activeChapterId === 'all' || card.chapterId === activeChapterId),
        [cards, activeChapterId],
      )
      const cardedTitles = new Set(scoped.map((card) => asText(card.pointTitle).trim()).filter((title) => title !== ''))
      const missingCount = points
        .filter((point) => activeChapterId === 'all' || point.chapterId === activeChapterId)
        .filter((point) => !cardedTitles.has(asText(point.title).trim())).length
      const now = Date.now()
      const isDue = (card) => card.sched !== null && card.sched !== undefined
        && Number.isFinite(card.sched.due) && card.sched.due <= now
      const isNew = (card) => card.sched === null || card.sched === undefined
      const dueCount = scoped.filter(isDue).length
      const newCount = scoped.filter(isNew).length
      const mistakeCount = scoped.filter((card) => lastGradeOf(card) === 1).length

      /** Queue order depends on scope, mode and shuffle only — a rating must never rebuild it. */
      const queueKey = [
        activeChapterId,
        mode,
        shuffle ? 'shuffle:' + String(shuffleSeed) : 'plain',
        scoped.map((card) => card.id).join(','),
      ].join('::')
      const built = useMemo(() => {
        let pool
        if (mode === 'today') {
          pool = scoped.filter(isDue)
            .sort((left, right) => left.sched.due - right.sched.due)
            .map((card) => card.id)
            .concat(scoped.filter(isNew).slice(0, DAILY_NEW_LIMIT).map((card) => card.id))
        } else if (mode === 'mistake') {
          pool = scoped.filter((card) => lastGradeOf(card) === 1).map((card) => card.id)
        } else {
          pool = scoped.map((card) => card.id)
        }
        if (!shuffle) return pool
        const order = pool.slice()
        let seed = shuffleSeed + 1
        const random = () => {
          seed = (seed * 1103515245 + 12345) % 2147483648
          return seed / 2147483648
        }
        for (let position = order.length - 1; position > 0; position -= 1) {
          const target = Math.floor(random() * (position + 1))
          const swap = order[position]
          order[position] = order[target]
          order[target] = swap
        }
        return order
      }, [queueKey])

      const [queue, setQueue] = useState(() => built.slice())
      const [cursor, setCursor] = useState(0)
      const [tally, setTally] = useState(EMPTY_TALLY)
      const [undoStack, setUndoStack] = useState([])
      const [confirmDelete, setConfirmDelete] = useState(false)
      const [choicePick, setChoicePick] = useState(null)
      const [startedAt, setStartedAt] = useState(() => Date.now())
      const requeueCount = useRef({})
      const reviewRunRecorded = useRef(false)

      useEffect(() => {
        ensureKatexStylesheet()
        void loadSrs()
      }, [])

      useEffect(() => {
        setQueue(built)
        setCursor(0)
        setFlipped(false)
        setTally(EMPTY_TALLY)
        setUndoStack([])
        setError('')
        setConfirmDelete(false)
        setStartedAt(Date.now())
        requeueCount.current = {}
        reviewRunRecorded.current = false
      }, [built])

      const total = queue.length
      const done = total > 0 && cursor >= total

      useEffect(() => {
        if (!done || total === 0 || reviewRunRecorded.current) return
        reviewRunRecorded.current = true
        if (typeof actions.recordReviewRun !== 'function') return
        void actions.recordReviewRun(teacher.id, {
          chapterId: activeChapterId === 'all' ? null : activeChapterId,
          unitId: current !== null && activeChapterId !== 'all' && current.chapter.id === activeChapterId ? current.unit.id : null,
          startedAt: new Date(startedAt).toISOString(),
          cardCount: total,
          grades: { 1: tally[1], 2: tally[2], 3: tally[3], 4: tally[4] },
        })
      }, [done, total, tally, startedAt, activeChapterId, actions, teacher.id])
      const currentId = done || cursor >= total ? null : queue[cursor]
      const card = currentId === null || currentId === undefined ? null : (cardsById.get(currentId) || null)
      const isCloze = card !== null && card.type === 'cloze' && asText(card.cloze).trim() !== ''
      const isChoice = card !== null && card.type === 'choice' && asArray(card.options).length >= 2
      const clozeText = isCloze ? asText(card.cloze).trim() : ''
      const clozeParts = isCloze ? clozeSegments(clozeText) : []
      const frontText = card === null
        ? ''
        : (isCloze
            ? clozeParts.map((part) => (part.answer ? '____' : part.text)).join('')
            : (asText(card.front).trim() === '' ? asText(card.cloze).trim() : asText(card.front).trim()))
      const backText = card === null ? '' : asText(card.back)
      const quality = card === null ? [] : cardQualityOf(card, cards)

      const restart = (nextQueue, nextKey) => {
        setQueue(nextQueue)
        setCursor(0)
        setFlipped(false)
        setTally(EMPTY_TALLY)
        setUndoStack([])
        setError('')
        setConfirmDelete(false)
        setStartedAt(Date.now())
        requeueCount.current = {}
        reviewRunRecorded.current = false
        if (nextKey !== undefined) setSelectedChapterId(nextKey)
      }

      const advance = () => {
        setCursor((value) => value + 1)
        setFlipped(false)
        setConfirmDelete(false)
        setChoicePick(null)
      }

      const skip = () => {
        if (card === null) return
        setTally((value) => Object.assign({}, value, { skipped: value.skipped + 1 }))
        advance()
      }

      /**
       * Choice cards grade themselves: recording is immediate, advancing is
       * manual so the answer stays on screen long enough to read.
       */
      const pickChoice = (label) => {
        if (choicePick !== null || card === null || typeof actions.rateCard !== 'function') return
        const correct = asArray(card.answer).includes(label)
        const grade = correct ? 3 : 1
        setChoicePick({ label, correct })
        setTally((value) => Object.assign({}, value, { [grade]: (value[grade] || 0) + 1 }))
        setUndoStack((stack) => stack.concat([{ cardId: card.id, grade, cursor, queue: queue.slice() }]))
        void actions.rateCard(teacher.id, card.id, grade).catch((failure) => {
          setError(t('flashRateFailed', { message: messageOf(failure) }))
        })
      }

      const nextAfterChoice = () => {
        setChoicePick(null)
        advance()
      }

      const rate = (grade) => {
        if (card === null) return
        if (typeof actions.rateCard !== 'function') {
          setError(t('flashActionMissing'))
          return
        }
        const snapshot = queue.slice()
        let nextQueue = queue
        const againUsed = requeueCount.current['a:' + card.id] || 0
        const hardUsed = requeueCount.current['h:' + card.id] || 0
        if (grade === 1 && againUsed < AGAIN_REQUEUE_LIMIT) {
          requeueCount.current['a:' + card.id] = againUsed + 1
          const at = Math.min(cursor + 3, nextQueue.length)
          nextQueue = nextQueue.slice(0, at).concat([card.id], nextQueue.slice(at))
        } else if (grade === 2 && hardUsed < HARD_REQUEUE_LIMIT) {
          requeueCount.current['h:' + card.id] = hardUsed + 1
          nextQueue = nextQueue.concat([card.id])
        }
        setQueue(nextQueue)
        setTally((value) => Object.assign({}, value, { [grade]: (value[grade] || 0) + 1 }))
        setUndoStack((stack) => stack.concat([{ cardId: card.id, grade, cursor, queue: snapshot }]))
        advance()
        void actions.rateCard(teacher.id, card.id, grade)
          .then((result) => {
            if (result !== null && typeof result === 'object' && result.ok === false) {
              setError(t('flashRateNotSaved'))
            }
          })
          .catch((failure) => {
            setError(t('flashRateFailed', { message: messageOf(failure) }))
          })
      }

      const undo = () => {
        const last = undoStack[undoStack.length - 1]
        if (last === undefined) {
          setError(t('flashUndoEmpty'))
          return
        }
        if (typeof actions.revertCard !== 'function') {
          setError(t('flashActionMissing'))
          return
        }
        setUndoStack((stack) => stack.slice(0, -1))
        setQueue(last.queue)
        setCursor(last.cursor)
        setFlipped(false)
        setConfirmDelete(false)
        setError('')
        setTally((value) => Object.assign({}, value, { [last.grade]: Math.max(0, (value[last.grade] || 0) - 1) }))
        requeueCount.current['a:' + last.cardId] = Math.max(0, (requeueCount.current['a:' + last.cardId] || 0) - 1)
        requeueCount.current['h:' + last.cardId] = Math.max(0, (requeueCount.current['h:' + last.cardId] || 0) - 1)
        void actions.revertCard(teacher.id, last.cardId).catch((failure) => {
          setError(t('flashUndoFailed', { message: messageOf(failure) }))
        })
      }

      /** Two-step delete: the same control has to be pressed twice. */
      const removeCard = () => {
        if (card === null) return
        if (typeof actions.deleteCard !== 'function') {
          setError(t('flashActionMissing'))
          return
        }
        const id = card.id
        const nextQueue = queue.filter((queuedId) => queuedId !== id)
        setQueue(nextQueue)
        setFlipped(false)
        setConfirmDelete(false)
        if (cursor >= nextQueue.length) setCursor(nextQueue.length)
        void actions.deleteCard(teacher.id, id).catch((failure) => {
          setError(t('flashRateFailed', { message: messageOf(failure) }))
        })
      }

      const retryForgotten = () => {
        const ids = []
        for (const entry of undoStack) {
          if (entry.grade === 1 && ids.indexOf(entry.cardId) === -1) ids.push(entry.cardId)
        }
        if (ids.length === 0) return
        restart(ids)
      }

      useEffect(() => {
        if (typeof window === 'undefined' || window === null || typeof window.addEventListener !== 'function') return undefined
        const onKey = (event) => {
          const target = event.target
          const tag = target === null || target === undefined || typeof target.tagName !== 'string'
            ? ''
            : target.tagName
          if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA'
            || (target !== null && target !== undefined && target.isContentEditable === true)) return
          if ((tag === 'BUTTON' || tag === 'A') && (event.key === ' ' || event.key === 'Enter')) return
          if (event.key === 'Escape') {
            if (embedded !== true) {
              event.preventDefault()
              onClose()
            }
            return
          }
          if (event.key === 'u' || event.key === 'U' || event.key === 'ArrowLeft') {
            event.preventDefault()
            undo()
            return
          }
          if (done) return
          if (isChoice) {
            if (choicePick !== null && (event.key === ' ' || event.key === 'Enter')) {
              event.preventDefault()
              nextAfterChoice()
            }
            return
          }
          if (event.key === ' ' || event.key === 'Enter') {
            event.preventDefault()
            setFlipped((value) => !value)
            return
          }
          if (event.key === 'ArrowRight') {
            event.preventDefault()
            skip()
            return
          }
          if (flipped && card !== null && /^[1-4]$/.test(event.key)) {
            event.preventDefault()
            rate(Number(event.key))
          }
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [done, cursor, queue, flipped, card, undoStack, onClose, choicePick])

      const emptyMessage = mode === 'today' ? 'flashTodayEmpty' : (mode === 'mistake' ? 'flashMistakeEmpty' : 'flashCardsEmpty')
      const progressCurrent = done ? total : Math.min(cursor + 1, total)
      const ratedCount = tally[1] + tally[2] + tally[3] + tally[4]
      const accuracy = ratedCount === 0 ? 0 : Math.round(((tally[3] + tally[4]) / ratedCount) * 100)
      const elapsedMinutes = Math.max(1, Math.round((Date.now() - startedAt) / 60000))
      const heat = done ? reviewHeatmap(cards, 30, Date.now()) : []
      const stage = total === 0
        ? h('div', { className: 'dsh-lb-flash-done' },
            h('p', { className: 'dsh-lb-flash-done-title' }, t(emptyMessage)),
            mode === 'cram' && missingCount > 0
              ? h('p', { className: 'dsh-lb-flash-done-stats' }, t('flashMissingCards', { count: missingCount }))
              : null,
            h(Button, { variant: 'primary', onClick: onClose }, t('flashExit')))
        : done
          ? h('div', { className: 'dsh-lb-flash-done' },
              h('p', { className: 'dsh-lb-flash-done-title' }, t('flashDoneTitle')),
              h('p', { className: 'dsh-lb-flash-done-stats' }, t('flashStats', tally)),
              h('div', { className: 'dsh-lb-flash-summary' },
                h('span', null, t('flashRated', { count: ratedCount })),
                h('span', null, t('flashAccuracy', { percent: accuracy })),
                h('span', null, t('flashElapsed', { minutes: elapsedMinutes }))),
              h('div', { className: 'dsh-lb-flash-heat', title: t('flashHeatHint') },
                heat.map((count, index) => h('span', {
                  key: 'heat-' + index,
                  className: 'dsh-lb-heat-cell' + (count === 0 ? ' is-empty' : ''),
                  title: t('flashHeatDay', { count }),
                  style: { opacity: count === 0 ? 0.14 : Math.min(1, 0.3 + count * 0.18) },
                }))),
              h('div', { className: 'dsh-lb-flash-done-actions' },
                h(Button, {
                  variant: 'primary',
                  disabled: tally[1] === 0,
                  onClick: retryForgotten,
                }, t('flashDoneRetry')),
                h(Button, { onClick: () => restart(built.slice()) }, t('flashDoneAgain')),
                h(Button, { variant: 'ghost', onClick: onClose }, t('flashExit'))))
          : h('div', { className: 'dsh-lb-flash-stage' },
              h('div', { className: 'dsh-lb-flash-main' },
                h('div', { className: 'dsh-lb-flash-column' },
                  isChoice
                    ? null
                    : h('div', { className: 'dsh-lb-flash-question-slot' + (flipped ? '' : ' is-hint') },
                        flipped
                          ? h('span', { className: 'dsh-lb-flash-question-label' }, t('flashQuestionLabel'))
                          : null,
                        flipped
                          ? h('p', { className: 'dsh-lb-flash-question-above', title: frontText },
                              renderInlineMarkdown(frontText, 'flash-question-' + card.id))
                          : null),
              isChoice
                ? h('div', { className: 'dsh-lb-choice-card' },
                    h('p', { className: 'dsh-lb-choice-stem' }, renderInlineMarkdown(frontText, 'choice-stem-' + card.id)),
                    h('div', { className: 'dsh-lb-choice-options' }, asArray(card.options).map((option) => {
                      const picked = choicePick !== null && choicePick.label === option.label
                      const isAnswer = asArray(card.answer).includes(option.label)
                      const mark = choicePick === null ? '' : (isAnswer ? ' is-correct' : (picked ? ' is-wrong' : ' is-dim'))
                      return h('button', {
                        key: 'choice-' + option.label,
                        type: 'button',
                        className: 'dsh-lb-choice-option' + mark,
                        disabled: choicePick !== null,
                        onClick: () => pickChoice(option.label),
                      },
                      h('span', { className: 'dsh-lb-choice-label' }, option.label),
                      h('span', { className: 'dsh-lb-choice-text' }, option.text))
                    })),
                    choicePick === null
                      ? null
                      : h('p', { className: 'dsh-lb-choice-verdict ' + (choicePick.correct ? 'is-good' : 'is-bad') },
                          t(choicePick.correct ? 'choiceCorrect' : 'choiceWrong', { answer: asArray(card.answer).join('、') })),
                    choicePick === null || backText === ''
                      ? null
                      : h(MarkdownView, { text: backText, headingPrefix: 'flash-' + card.id, t }))
                : h('div', {
                className: 'dsh-lb-flash-card' + (flipped ? ' is-flipped' : ''),
                role: 'button',
                tabIndex: 0,
                onClick: () => setFlipped((value) => !value),
              },
              h('div', { className: 'dsh-lb-flash-inner' },
                h('div', { className: 'dsh-lb-flash-face dsh-lb-flash-front' },
                  h('div', { className: 'dsh-lb-flash-front-text' },
                    isCloze
                      ? clozeParts.map((part, partIndex) => (part.answer
                          ? h('span', { key: 'cloze-blank-' + partIndex, className: 'dsh-lb-cloze-blank' }, '____')
                          : renderInlineMarkdown(part.text, 'cloze-front-' + card.id + '-' + partIndex)))
                      : renderInlineMarkdown(frontText, 'front-' + card.id))),
                h('div', { className: 'dsh-lb-flash-face dsh-lb-flash-back' },
                  isCloze
                    ? h('div', { className: 'dsh-lb-flash-back-text' },
                        h('p', { className: 'dsh-lb-cloze-line' }, clozeParts.map((part, partIndex) => (part.answer
                          ? h('mark', { key: 'cloze-answer-' + partIndex, className: 'dsh-lb-cloze-answer' },
                              renderInlineMarkdown(part.text, 'cloze-answer-' + card.id + '-' + partIndex))
                          : renderInlineMarkdown(part.text, 'cloze-back-' + card.id + '-' + partIndex)))),
                        backText === ''
                          ? null
                          : h(MarkdownView, { text: backText, headingPrefix: 'flash-' + card.id, t }))
                    : (backText === ''
                        ? h('p', { className: 'dsh-lb-flash-back-empty' }, t('flashBackEmpty'))
                        : h('div', { className: 'dsh-lb-flash-back-text' },
                            h(MarkdownView, { text: backText, headingPrefix: 'flash-' + card.id, t })))))),
                  isChoice ? null : h('div', { className: 'dsh-lb-flash-flipbar' },
                    h(Button, { size: 'sm', onClick: () => setFlipped((value) => !value) },
                      h('span', null, flipped ? t('flashFlipBack') : t('flashFlip')),
                      h('kbd', { className: 'dsh-lb-flash-key dsh-lb-flash-flip-key' }, 'Enter / Space'))),
                  h('div', { className: 'dsh-lb-flash-notes' },
                    flipped && quality.length > 0
                      ? h('p', { className: 'dsh-lb-flash-quality', role: 'status' }, t(QUALITY_KEY[quality[0]]))
                      : null,
                    flipped
                      ? h('button', {
                          type: 'button',
                          className: 'dsh-lb-flash-undo dsh-lb-flash-undo--inline',
                          disabled: undoStack.length === 0,
                          onClick: undo,
                        },
                        h('span', null, t('flashUndo')),
                        h('kbd', { className: 'dsh-lb-flash-key' }, 'U'))
                      : null,
                    flipped
                      ? h('button', {
                          type: 'button',
                          className: 'dsh-lb-flash-delete' + (confirmDelete ? ' is-confirm' : ''),
                          onClick: () => {
                            if (confirmDelete) removeCard()
                            else setConfirmDelete(true)
                          },
                        }, t(confirmDelete ? 'flashDeleteConfirm' : 'flashDelete'))
                      : null)
                ),
                h('aside', { className: 'dsh-lb-flash-side' + (isChoice ? ' is-choice' : '') },
              isChoice
                ? (choicePick === null
                    ? h('p', { className: 'dsh-lb-flash-hint' }, t('choicePickHint'))
                    : h(Button, { variant: 'primary', onClick: nextAfterChoice }, t('choiceNext')))
                : flipped
                ? h('div', { className: 'dsh-lb-flash-grades' },
                  GRADES.map((grade) => h('button', {
                    key: 'grade-' + grade,
                    type: 'button',
                    className: 'dsh-lb-btn dsh-lb-grade dsh-lb-grade--' + GRADE_CLASS[grade],
                    title: t(GRADE_KEY[grade]),
                    onClick: () => rate(grade),
                  },
                  h('span', null, t(GRADE_KEY[grade])),
                  h('kbd', { className: 'dsh-lb-flash-key' }, String(grade)))))
                : null
                )
              )
            )

      const progressPercent = total === 0
        ? 0
        : Math.max(0, Math.min(100, (progressCurrent / total) * 100))

      return h('section', {
        className: 'dsh-lb-flash-workspace',
        role: 'region',
        'aria-label': t('flashButton'),
      },
        h('div', { className: 'dsh-lb-flash-wshead' },
          embedded === true ? null : h('button', {
            type: 'button',
            className: 'dsh-lb-flash-wsback',
            onClick: onClose,
          }, '← ' + t('crBack')),
          h('span', { className: 'dsh-lb-flash-title' }, t('flashButton')),
          embedded === true && typeof onManageCards === 'function'
            ? h('button', { type: 'button', className: 'dsh-lb-flash-shuffle', onClick: onManageCards }, t('cardsTitle'))
            : null,
          embedded === true && typeof onExport === 'function'
            ? h('button', { type: 'button', className: 'dsh-lb-flash-shuffle', onClick: onExport }, t('actionExport'))
            : null,
          embedded === true && typeof onExportCsv === 'function'
            ? h('button', { type: 'button', className: 'dsh-lb-flash-shuffle', onClick: onExportCsv }, t('actionExportCsv'))
            : null,
          h('label', { className: 'dsh-lb-flash-select-wrap' },
            h('span', { className: 'dsh-lb-flash-select-label' }, t('flashChaptersLabel')),
            h('select', {
              className: 'dsh-lb-flash-select',
              value: activeChapterId,
              onChange: (event) => setSelectedChapterId(event.target.value),
            },
              h('option', { value: 'all' }, t('flashScopeAll')),
              chapters.map((chapter) => h('option', { key: chapter.id, value: chapter.id }, chapter.title)))),
          h('label', { className: 'dsh-lb-flash-select-wrap' },
            h('span', { className: 'dsh-lb-flash-select-label' }, t('flashModeLabel')),
            h('select', {
              className: 'dsh-lb-flash-select',
              value: mode,
              onChange: (event) => setMode(event.target.value),
            },
              h('option', { value: 'today' }, t('flashModeToday') + ' · ' + dueCount + ' / ' + newCount),
              h('option', { value: 'cram' }, t('flashModeCram') + ' · ' + scoped.length),
              h('option', { value: 'mistake' }, t('flashModeMistake') + ' · ' + mistakeCount))),
          missingCount === 0
            ? null
            : h('span', { className: 'dsh-lb-flash-missing-chip' },
              t('flashMissingChip', { count: missingCount })),
          h('div', { className: 'dsh-lb-flash-ws-spacer' }),
          h('span', { className: 'dsh-lb-flash-progress' },
            t('flashProgress', { current: progressCurrent, total })),
          h('span', { className: 'dsh-lb-flash-progressbar' },
            h('i', { style: { width: progressPercent + '%' } })),
          h('button', {
            type: 'button',
            className: 'dsh-lb-flash-shuffle' + (shuffle ? ' is-active' : ''),
            'aria-pressed': shuffle ? 'true' : 'false',
            onClick: () => {
              setShuffle((value) => !value)
              setShuffleSeed((value) => value + 1)
            },
          }, t('flashShuffle'))),
        error === '' ? null : h('div', { className: 'dsh-lb-flash-error', role: 'status' },
          h('span', null, error),
          h(IconButton, { glyph: 'close', title: t('noticeDismiss'), onClick: () => setError('') })),
        stage)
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
      const { teacher, archive, t, actions } = props
      const [expanded, setExpanded] = useState({})
      const [historyOpen, setHistoryOpen] = useState({})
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
          const chapterSessions = []
          for (const unit of units) {
            let list = asArray(unit.sessions).slice()
            if (list.length === 0 && unit.sessionId !== null && unit.sessionId !== undefined) {
              list = [{ id: unit.sessionId, lastActiveAt: unit.updatedAt, mode: unit.mode }]
            }
            for (const session of list) chapterSessions.push({ unit, session })
          }
          chapterSessions.sort((left, right) => String(right.session.lastActiveAt).localeCompare(String(left.session.lastActiveAt)))
          const isHistoryOpen = historyOpen[chapter.id] === true
          return h('div', { key: chapter.id, className: 'dsh-lb-chapter' },
            h('div', { className: 'dsh-lb-chapter-head' },
              h('div', { className: 'dsh-lb-chapter-main' },
                h('h4', { className: 'dsh-lb-chapter-title' }, chapter.title),
                h('div', { className: 'dsh-lb-tags' },
                  h(StatusChip, { status: primary === null ? 'not-started' : primary.status, t }),
                  primary === null ? null : h(ModeTag, { mode: primary.mode, t }),
                  h('span', { className: 'dsh-lb-muted' }, t('chapterPointCount', { count: points.length })),
                  chapterSessionCount(chapter) === 0 ? null : h('span', { className: 'dsh-lb-muted' }, t('chapterSessionCount', { count: chapterSessionCount(chapter) })),
                  when === null ? null : h('span', { className: 'dsh-lb-muted' }, t('updatedBefore', { time: when })),
                  primary === null || primary.breakpoint.trim() === ''
                    ? null
                    : h('span', { className: 'dsh-lb-muted dsh-lb-clip' },
                      t('unitBreakpointShort', { text: primary.breakpoint.trim() }))),
                asText(chapter.range).trim() === ''
                  ? null
                  : h('p', { className: 'dsh-lb-chapter-range' }, asText(chapter.range).trim()),
                legacy || chapterSessions.length > 0
                  ? h('div', { className: 'dsh-lb-chapter-links' },
                    legacy
                      ? h('button', {
                        type: 'button',
                        className: 'dsh-lb-chapter-more',
                        onClick: () => setExpanded((current) => Object.assign({}, current, { [chapter.id]: !isExpanded })),
                      }, isExpanded ? t('chapterHideUnits') : t('chapterMoreUnits', { count: others.length }))
                      : null,
                    chapterSessions.length === 0
                      ? null
                      : h('button', {
                        type: 'button',
                        className: 'dsh-lb-chapter-more',
                        onClick: () => setHistoryOpen((current) => Object.assign({}, current, { [chapter.id]: !isHistoryOpen })),
                      }, t('historySessions', { count: chapterSessions.length })))
                  : null),
              h('div', { className: 'dsh-lb-chapter-actions' },
                primary === null
                  ? null
                  : h('button', {
                    type: 'button',
                    className: 'dsh-lb-chapter-more',
                    onClick: () => actions.openUnitDialog(chapter.id, primary.id),
                  }, t('unitBreakpointEdit')),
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
                    h('button', {
                      type: 'button',
                      className: 'dsh-lb-chapter-more',
                      onClick: () => actions.openUnitDialog(chapter.id, unit.id),
                    }, t('unitBreakpointEdit')),
                    unit.sessionId === null
                      ? null
                      : h(Button, { size: 'sm', onClick: () => actions.continueUnit(teacher.id, unit.id) }, t('actionContinue'))))
              }))
              : null,
            chapterSessions.length > 0 && isHistoryOpen
              ? h('div', { className: 'dsh-lb-sessions' },
                h('ul', { className: 'dsh-lb-items' }, chapterSessions.slice(0, 6).map((row) => h('li', {
                  key: row.unit.id + ':' + row.session.id,
                  className: 'dsh-lb-item dsh-lb-session',
                },
                h('span', { className: 'dsh-lb-item-col' },
                  h('span', { className: 'dsh-lb-item-main' },
                    (row.unit.title === '全章' ? t('studyModeMain') : row.unit.title)
                    + ' · ' + (formatRelative(row.session.lastActiveAt, t) || '')),
                  h('span', { className: 'dsh-lb-tags' }, h(ModeTag, { mode: row.session.mode, t }))),
                h(Button, {
                  size: 'sm',
                  onClick: () => actions.openUnitSession(teacher.id, row.unit.id, row.session.id),
                }, t('historyOpen')),
                h(Button, {
                  size: 'sm',
                  onClick: () => actions.confirmDeleteSession(teacher.id, row.unit.id, row.session.id),
                }, t('formDelete'))))),
                chapterSessions.length > 6
                  ? h('p', { className: 'dsh-lb-empty-hint' }, t('historyMore', { count: chapterSessions.length - 6 }))
                  : null)
              : null)
        })))
    }

    // ------------------------------------------------------------------
    // Dialog routing
    // ------------------------------------------------------------------

    function renderDialog(state) {
      const { dialog, teacher, roster, archive, t, actions, setDialog, closeDialog, unitOptions, readNote } = state
      if (dialog === null) return null

      if (dialog.kind === 'teacherCreate') {
        return h(TeacherDialog, {
          t,
          initial: null,
          personas: asArray(roster.personas),
          defaultPersonaId: dialog.personaId,
          onClose: closeDialog,
          onPickFolder: actions.pickDirectory,
          onSave: (values) => {
            actions.createTeacher(values)
            closeDialog()
          },
        })
      }

      if (dialog.kind === 'personaManage') {
        const counts = {}
        for (const course of asArray(roster.teachers)) {
          counts[course.personaId] = (counts[course.personaId] || 0) + 1
        }
        return h(PersonaManagerDialog, {
          t,
          personas: asArray(roster.personas),
          initialPersonaId: dialog.personaId,
          counts,
          onClose: closeDialog,
          onLoadPersona: actions.readPersonaBody,
          onSavePersona: (id, values) => actions.savePersona(id, values),
          onCreatePersona: (values) => actions.createPersona(values),
          onDeletePersona: (id) => actions.deletePersona(id),
          onLoadBase: actions.readBasePersona,
          onSaveBase: (text) => actions.writeBasePersona(text),
        })
      }

      if (teacher === null) return null

      if (dialog.kind === 'teacherEdit') {
        return h(TeacherDialog, {
          t,
          initial: teacher,
          personas: asArray(roster.personas),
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

    /**
     * A quiz fence is JSON, but its stems carry LaTeX. JSON only knows
     * `\" \\ \/ \b \f \n \r \t \uXXXX`, so `\alpha` is a syntax error while
     * `\bmod`, `\frac`, `\neq`, `\not` or `\times` silently turn into control
     * characters. Restore the intended TeX before parsing: a lowercase
     * command run is a TeX command, not a control escape, and every other
     * unknown escape is doubled too. `\n` before a number or non-ASCII text
     * still means a newline, so ordinary quiz prose is untouched.
     */
    function repairQuizJson(source) {
      return asText(source)
        .replace(/(?<!\\)\\+(?=[a-z]{2,}(?![a-z0-9]))/g, (run) => (run.length % 2 === 0 ? run : run + '\\'))
        .replace(/(?<!\\)\\(?!["\\/bfnrtu])/g, (match) => match + '\\')
    }

    function parseQuizBlock(source) {
      let value
      try {
        value = JSON.parse(repairQuizJson(source))
      } catch (error) {
        try {
          value = JSON.parse(asText(source))
        } catch (fallbackError) {
          return null
        }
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
    function parseBareQuizText(text) {
      if (typeof text !== 'string' || /```quiz/i.test(text)) return null
      const marker = /(^|\n)\s*quiz\s*\r?\n/i.exec(text)
      if (marker === null) return null
      const start = text.indexOf('{', marker.index + marker[0].length)
      const end = text.lastIndexOf('}')
      if (start === -1 || end <= start) return null
      return parseQuizBlock(text.slice(start, end + 1))
    }

    /**
     * messageId → text of that message, rebuilt once per node map.
     *
     * The repair action renders once per assistant message, and the chat store
     * hands out a new value on every streamed token. Scanning every node from
     * every row made that O(messages × nodes) per token — seconds of blocked
     * main thread on a long classroom. One shared index keeps it O(nodes).
     */
    const messageTextIndex = { nodes: null, texts: new Map() }

    function messageTextById(chat, messageId) {
      const nodes = chat !== null && chat !== undefined ? chat.nodes : null
      if (nodes === null || nodes === undefined || typeof nodes.values !== 'function') return ''
      if (messageTextIndex.nodes !== nodes) {
        const texts = new Map()
        for (const node of nodes.values()) {
          const data = node === null || node === undefined ? null : node.data
          if (data === null || data === undefined) continue
          const id = data.messageId
          if (typeof id !== 'string' || id === '' || texts.has(id)) continue
          texts.set(id, asArray(data.blocks)
            .filter((block) => block !== null && block !== undefined && block.kind === 'text' && typeof block.text === 'string')
            .map((block) => block.text)
            .join('\n'))
        }
        messageTextIndex.nodes = nodes
        messageTextIndex.texts = texts
      }
      return messageTextIndex.texts.get(messageId) || ''
    }

    function BareQuizAction(props) {
      const messageId = typeof props.messageId === 'string' ? props.messageId : ''
      const useChat = typeof props.useChat === 'function' ? props.useChat : () => null
      // Select the text, not the store: a string that does not change keeps this
      // row from re-rendering on every streamed token.
      const text = useChat((value) => messageTextById(value, messageId))
      const [open, setOpen] = useState(false)
      const quiz = parseBareQuizText(typeof text === 'string' ? text : '')
      if (quiz === null) return null
      const t = typeof props.t === 'function' ? props.t : (key) => key
      return h(React.Fragment, null,
        h('button', {
          type: 'button',
          className: 'dsh-lb-quiz-repair',
          onClick: () => setOpen(true),
        }, t('quizRepairAction')),
        open
          ? h(Dialog, { t, title: t('quizRepairTitle'), onClose: () => setOpen(false), plain: true },
              h(QuizCard, {
                quiz,
                t,
                onSubmit: () => {
                  setOpen(false)
                  return true
                },
              }))
          : null)
    }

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
        quiz.title === '' ? null : h('h4', { className: 'dsh-cr-quiz-title' },
          renderInlineMarkdown(quiz.title, 'quiztitle')),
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
    const OUTLINE_WIDTH_KEY = 'dsh-learning-outline-width'
    const OUTLINE_COLLAPSED_KEY = 'dsh-learning-outline-collapsed'
    const OUTLINE_WIDTH_MIN = 160
    const OUTLINE_WIDTH_MAX = 360
    const OUTLINE_WIDTH_DEFAULT = 200

    function clampOutlineWidth(value) {
      const number = Number(value)
      if (!Number.isFinite(number)) return OUTLINE_WIDTH_DEFAULT
      return Math.max(OUTLINE_WIDTH_MIN, Math.min(OUTLINE_WIDTH_MAX, Math.round(number)))
    }

    function readOutlineWidth() {
      if (typeof window === 'undefined' || window === null) return OUTLINE_WIDTH_DEFAULT
      try {
        const raw = window.localStorage.getItem(OUTLINE_WIDTH_KEY)
        return raw === null ? OUTLINE_WIDTH_DEFAULT : clampOutlineWidth(raw)
      } catch (error) {
        return OUTLINE_WIDTH_DEFAULT
      }
    }

    function saveOutlineWidth(value) {
      if (typeof window === 'undefined' || window === null) return
      try {
        window.localStorage.setItem(OUTLINE_WIDTH_KEY, String(clampOutlineWidth(value)))
      } catch (error) {
        // Storage may be unavailable; resizing still works for this view.
      }
    }

    function readOutlineCollapsed() {
      if (typeof window === 'undefined' || window === null) return false
      try {
        return window.localStorage.getItem(OUTLINE_COLLAPSED_KEY) === '1'
      } catch (error) {
        return false
      }
    }

    function saveOutlineCollapsed(value) {
      if (typeof window === 'undefined' || window === null) return
      try {
        window.localStorage.setItem(OUTLINE_COLLAPSED_KEY, value ? '1' : '0')
      } catch (error) {
        // Storage may be unavailable; the current view still works.
      }
    }

    /**
     * Collect headings (levels 1–4) from every assistant message, in message
     * order, into one classroom outline. Ids stay `<message index>-<ordinal>`
     * so a click still finds the heading rendered inside that message.
     */
    function deriveOutline(messages, cache) {
      const items = []
      let total = 0
      const seenMessages = new Set()
      for (let index = 0; index < messages.length; index += 1) {
        const message = messages[index]
        if (message === null || message === undefined || message.role !== 'assistant') continue
        if (message.streaming === true) continue
        seenMessages.add(message.id)
        let headings
        const cached = cache === undefined || cache === null ? undefined : cache.get(message.id)
        if (cached !== undefined && cached.text === message.text) {
          headings = cached.headings
        } else {
          headings = []
          for (const block of parseMarkdown(message.text)) {
            if (block.kind === 'heading') headings.push(block)
          }
          if (cache !== undefined && cache !== null) cache.set(message.id, { text: message.text, headings })
        }
        let headingOrdinal = 0
        for (const block of headings) {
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
      if (cache !== undefined && cache !== null) {
        for (const id of cache.keys()) {
          if (!seenMessages.has(id)) cache.delete(id)
        }
      }
      return {
        items,
        total,
        hidden: Math.max(0, total - items.length),
      }
    }

    function findClassroomSessionContext(snapshot, sessionId) {
      if (snapshot === null || snapshot === undefined || typeof sessionId !== 'string' || sessionId === '') return null
      for (const teacher of asArray(snapshot.roster === null || snapshot.roster === undefined ? [] : snapshot.roster.teachers)) {
        const archive = snapshot.archives === null || snapshot.archives === undefined ? undefined : snapshot.archives[teacher.id]
        if (archive === undefined) continue
        for (const row of allUnits(archive)) {
          const sessions = asArray(row.unit.sessions)
          if (row.unit.sessionId !== sessionId && !sessions.some((session) => session.id === sessionId)) continue
          return { teacher, chapter: row.chapter, unit: row.unit }
        }
      }
      return null
    }

    function scrollNativeHeading(text) {
      if (typeof document === 'undefined' || document === null) return
      const headings = Array.from(document.querySelectorAll('h1,h2,h3,h4'))
      const target = headings.find((heading) => asText(heading.textContent).trim() === text)
      if (target === undefined) return
      let root = target.parentElement
      while (root !== null && root !== document.body) {
        const style = window.getComputedStyle(root)
        if (style.overflowY === 'auto' || style.overflowY === 'scroll') break
        root = root.parentElement
      }
      if (root !== null && root !== document.body) {
        const delta = target.getBoundingClientRect().top - root.getBoundingClientRect().top
        root.scrollTop = Math.max(0, root.scrollTop + delta - 8)
      } else {
        target.scrollIntoView({ block: 'start', behavior: 'smooth' })
      }
    }

    function nativeVisibleOutline() {
      if (typeof document === 'undefined' || document === null) return []
      const root = document.querySelector('[data-slot="conversation.session"]')
        || document.querySelector('main')
        || document.body
      const rows = []
      for (const element of Array.from(root.querySelectorAll('h1,h2,h3,h4'))) {
        if (element.getClientRects().length === 0) continue
        if (element.closest('aside,nav,[role="navigation"]') !== null) continue
        const text = asText(element.textContent).trim()
        if (text === '') continue
        rows.push({
          id: 'native-dom-h-' + rows.length,
          level: Number(element.tagName.slice(1)),
          text,
        })
        if (rows.length >= OUTLINE_LIMIT) break
      }
      return rows
    }

    function outlineFromChat(chat) {
      if (chat === null || chat === undefined || chat.nodes === null || chat.nodes === undefined) return []
      const keys = Array.isArray(chat.order) ? chat.order : []
      const nodes = keys.length > 0
        ? keys.map((key) => chat.nodes.get(key))
        : Array.from(chat.nodes.values())
      const rows = []
      let total = 0
      for (const node of nodes) {
        if (node === null || node === undefined || node.data === null || node.data === undefined) continue
        const blocks = Array.isArray(node.data.blocks) ? node.data.blocks : []
        for (const block of blocks) {
          if (block === null || block === undefined || block.kind !== 'text' || typeof block.text !== 'string') continue
          for (const parsed of parseMarkdown(block.text)) {
            if (parsed.kind !== 'heading' || parsed.level > 4) continue
            total += 1
            if (rows.length >= OUTLINE_LIMIT) continue
            rows.push({
              id: 'native-chat-h-' + rows.length,
              level: parsed.level,
              text: parsed.text,
            })
          }
        }
      }
      return rows
    }


    function scrollToHeading(id, container) {
      if (typeof document === 'undefined' || document === null) return
      if (typeof document.getElementById !== 'function') return
      if (container === null || container === undefined) return
      const element = document.getElementById(id)
      if (element === null || element === undefined) return
      const delta = element.getBoundingClientRect().top - container.getBoundingClientRect().top
      const top = Math.max(0, container.scrollTop + delta - 8)
      if (typeof container.scrollTo === 'function') {
        container.scrollTo({ top, behavior: 'smooth' })
      } else {
        container.scrollTop = top
      }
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

    /**
     * Words worth colouring in a teaching walkthrough. Kept deliberately short:
     * the code column has to stay readable at 13px, so only structure words and
     * pseudo-code verbs are highlighted, never every identifier.
     */
    const CODE_KEYWORDS = new Set([
      'if', 'then', 'else', 'elseif', 'elsif', 'end', 'endif', 'for', 'to', 'downto', 'step',
      'while', 'do', 'repeat', 'until', 'loop', 'return', 'break', 'continue', 'goto',
      'begin', 'end', 'var', 'const', 'let', 'function', 'procedure', 'call', 'algorithm',
      'and', 'or', 'not', 'xor', 'mod', 'div', 'in', 'is', 'of',
      'class', 'struct', 'new', 'delete', 'switch', 'case', 'default', 'try', 'catch', 'throw',
      'def', 'elif', 'lambda', 'pass', 'yield', 'with', 'as', 'assert', 'import', 'from', 'global',
      'true', 'false', 'null', 'nullptr', 'nil', 'none', 'none', 'self', 'this', 'void',
      'null', 'foreach', 'print', 'len', 'size',
      '算法', '输入', '输出', '返回', '如果', '那么', '否则', '结束', '循环', '当', '重复',
    ])

    /** Characters that read as operators in C-like and pseudo-code alike. */
    const CODE_OPERATORS = new Set([
      '+', '-', '*', '/', '%', '<', '>', '=', '!', '&', '|', '^', '~', '?', ':', ';', ',', '.',
      '(', ')', '[', ']', '{', '}', '←', '→', '↑', '↓', '≤', '≥', '≠', '≡', '∈', '∉', '∪', '∩',
      '⊕', '⊗', '·', '×', '÷', '√', '∞', '∴', '∵',
    ])

    /** `#` starts a comment only for the languages that spell it that way. */
    function codeCommentMarker(lang) {
      const name = asText(lang).trim().toLowerCase()
      if (['python', 'py', 'bash', 'sh', 'shell', 'zsh', 'ps1', 'powershell', 'ruby', 'r', 'yaml', 'yml', 'make', 'makefile'].indexOf(name) !== -1) return '#'
      return '//'
    }

    function isWordStart(ch) {
      return /[A-Za-z_\u4e00-\u9fa5]/.test(ch)
    }

    function isWordChar(ch) {
      return /[A-Za-z0-9_\u4e00-\u9fa5]/.test(ch)
    }

    /**
     * Split one source line into `{ cls, text }` runs. Classes: cm comment,
     * st string, nm number, kw keyword, fn call, op operator, tx plain text.
     * Adjacent runs with the same class merge so the DOM stays small.
     */
    function codeTokens(line, lang) {
      const text = asText(line)
      const marker = codeCommentMarker(lang)
      const tokens = []
      let buffer = ''
      let bufferClass = ''
      const flush = () => {
        if (buffer === '') return
        tokens.push({ cls: bufferClass, text: buffer })
        buffer = ''
      }
      const push = (cls, value) => {
        if (value === '') return
        if (cls === bufferClass) {
          buffer += value
          return
        }
        flush()
        bufferClass = cls
        buffer = value
      }
      let index = 0
      while (index < text.length) {
        const rest = text.slice(index)
        if (rest.startsWith(marker)) {
          push('cm', rest)
          break
        }
        if (marker === '//' && rest.startsWith('/*')) {
          const end = text.indexOf('*/', index + 2)
          const stop = end === -1 ? text.length : end + 2
          push('cm', text.slice(index, stop))
          index = stop
          continue
        }
        const ch = text[index]
        if (ch === '"' || ch === "'") {
          let cursor = index + 1
          while (cursor < text.length) {
            if (text[cursor] === '\\') { cursor += 2; continue }
            if (text[cursor] === ch) { cursor += 1; break }
            cursor += 1
          }
          push('st', text.slice(index, cursor))
          index = cursor
          continue
        }
        if (/[0-9]/.test(ch)) {
          const match = /^[0-9]+(?:\.[0-9]+)?/.exec(text.slice(index))
          push('nm', match[0])
          index += match[0].length
          continue
        }
        if (isWordStart(ch)) {
          let cursor = index + 1
          while (cursor < text.length && isWordChar(text[cursor])) cursor += 1
          const word = text.slice(index, cursor)
          const lower = word.toLowerCase()
          let cls = 'tx'
          if (CODE_KEYWORDS.has(lower) || CODE_KEYWORDS.has(word)) cls = 'kw'
          else {
            let lookahead = cursor
            while (lookahead < text.length && text[lookahead] === ' ') lookahead += 1
            if (text[lookahead] === '(') cls = 'fn'
          }
          push(cls, word)
          index = cursor
          continue
        }
        if (CODE_OPERATORS.has(ch)) {
          push('op', ch)
          index += 1
          continue
        }
        if (ch === ' ' || ch === '\t') {
          let cursor = index + 1
          while (cursor < text.length && (text[cursor] === ' ' || text[cursor] === '\t')) cursor += 1
          push('tx', text.slice(index, cursor))
          index = cursor
          continue
        }
        push('tx', ch)
        index += 1
      }
      flush()
      return tokens
    }

    /** Render one coloured line; every token is a span so `white-space: pre` keeps spacing. */
    function codeLineNodes(line, lang, keyPrefix) {
      if (asText(line) === '') return '\u00a0'
      return codeTokens(line, lang).map((token, index) => (token.cls === 'tx'
        ? token.text
        : h('span', { key: keyPrefix + '-' + index, className: 'dsh-cr-tok dsh-cr-tok--' + token.cls }, token.text)))
    }

    /** Render a whole block, one coloured line per row. */
    function codeBlockNodes(code, lang) {
      const lines = asText(code).split('\n')
      if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop()
      const nodes = []
      lines.forEach((line, index) => {
        if (index > 0) nodes.push('\n')
        nodes.push(...codeLineNodes(line, lang, 'cl' + index))
      })
      return nodes
    }

    /** The note column's width: one shared value, persisted per browser. */
    const WALK_NOTE_KEY = 'dsh-learning-walk-note'
    const WALK_NOTE_MIN = 240
    const WALK_NOTE_MAX = 640
    const WALK_NOTE_DEFAULT = 380

    function clampWalkNoteWidth(value) {
      const width = Number(value)
      if (!Number.isFinite(width)) return WALK_NOTE_DEFAULT
      return Math.min(WALK_NOTE_MAX, Math.max(WALK_NOTE_MIN, Math.round(width)))
    }

    function storedWalkNoteWidth() {
      try {
        const raw = window.localStorage.getItem(WALK_NOTE_KEY)
        return raw === null || raw === undefined || raw === '' ? WALK_NOTE_DEFAULT : clampWalkNoteWidth(raw)
      } catch (error) {
        return WALK_NOTE_DEFAULT
      }
    }

    function storeWalkNoteWidth(width) {
      try {
        window.localStorage.setItem(WALK_NOTE_KEY, String(clampWalkNoteWidth(width)))
      } catch (error) {
        // A read-only storage keeps the width for this page only.
      }
    }

    /** Read the width actually in force, falling back to the persisted value. */
    function currentWalkNoteWidth(node) {
      if (node === null || node === undefined || typeof window.getComputedStyle !== 'function') {
        return storedWalkNoteWidth()
      }
      const raw = asText(window.getComputedStyle(node).getPropertyValue('--walk-note')).trim()
      const parsed = parseFloat(raw)
      return Number.isFinite(parsed) ? parsed : storedWalkNoteWidth()
    }

    /** Three-column code walkthrough: line number, code line and its note. */
    function WalkthroughBlock(props) {
      const { walk } = props
      const sectionRef = useRef(null)
      const dragRef = useRef(null)
      // The width lives in a CSS variable rather than React state: dragging then
      // repaints without re-rendering (and re-tokenising) every code line.
      useEffect(() => {
        const node = sectionRef.current
        if (node === null || node === undefined) return
        node.style.setProperty('--walk-note', storedWalkNoteWidth() + 'px')
      }, [])
      const applyWidth = (width) => {
        const node = sectionRef.current
        if (node === null || node === undefined) return
        node.style.setProperty('--walk-note', clampWalkNoteWidth(width) + 'px')
      }
      const endDrag = (event) => {
        if (dragRef.current === null) return
        dragRef.current = null
        storeWalkNoteWidth(currentWalkNoteWidth(sectionRef.current))
        const grip = event !== undefined && event.currentTarget !== undefined ? event.currentTarget : null
        if (grip !== null && typeof grip.releasePointerCapture === 'function' && event.pointerId !== undefined) {
          try {
            grip.releasePointerCapture(event.pointerId)
          } catch (error) {
            // The capture is already gone; nothing to release.
          }
        }
      }
      const gripHandlers = {
        onPointerDown: (event) => {
          if (event.button !== undefined && event.button !== 0) return
          if (typeof event.preventDefault === 'function') event.preventDefault()
          dragRef.current = {
            startX: event.clientX,
            startWidth: currentWalkNoteWidth(sectionRef.current),
          }
          if (typeof event.currentTarget.setPointerCapture === 'function' && event.pointerId !== undefined) {
            try {
              event.currentTarget.setPointerCapture(event.pointerId)
            } catch (error) {
              // Capture is a convenience; dragging still works without it.
            }
          }
        },
        onPointerMove: (event) => {
          const drag = dragRef.current
          if (drag === null) return
          // The note column is right-aligned, so dragging left widens it.
          applyWidth(drag.startWidth + (drag.startX - event.clientX))
        },
        onPointerUp: endDrag,
        onPointerCancel: endDrag,
        onKeyDown: (event) => {
          const step = event.shiftKey === true ? 48 : 16
          if (event.key === 'ArrowLeft') applyWidth(currentWalkNoteWidth(sectionRef.current) + step)
          else if (event.key === 'ArrowRight') applyWidth(currentWalkNoteWidth(sectionRef.current) - step)
          else return
          if (typeof event.preventDefault === 'function') event.preventDefault()
          storeWalkNoteWidth(currentWalkNoteWidth(sectionRef.current))
        },
      }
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
            h('span', { className: 'dsh-cr-walk-code', title: line }, line === ''
              ? '\u00a0'
              : codeLineNodes(line, walk.lang, 'c' + index)),
            h('span', Object.assign({
              key: 'grip' + index,
              className: 'dsh-cr-walk-grip',
              role: 'separator',
              'aria-orientation': 'vertical',
              'aria-label': typeof props.t === 'function' ? props.t('walkNoteWidth') : 'note width',
              tabIndex: 0,
            }, gripHandlers)),
            h('span', { className: 'dsh-cr-walk-note' },
              texts === undefined ? null : renderNoteTexts(texts, 'w' + index)))
        })))
      const narrow = h('div', { className: 'dsh-cr-walk-narrow' },
        h('pre', { className: 'dsh-cr-pre' }, h('code', null, codeBlockNodes(walk.code, walk.lang))),
        walk.notes.length === 0
          ? null
          : h('ol', { className: 'dsh-cr-walk-list' }, walk.notes.map((note, index) => h('li', {
            key: 'note' + index,
            className: 'dsh-cr-walk-list-item',
          },
          h('span', { className: 'dsh-cr-walk-ref' }, String(note.line) + ' · '),
          renderInlineMarkdown(note.text, 'wn' + index)))))
      return h('section', { className: 'dsh-cr-walk', ref: sectionRef }, wide, narrow)
    }

    /** Upper bounds for one `visual` fence; larger payloads keep their code block. */
    const VISUAL_SVG_MAX = 8192
    const VISUAL_HTML_MAX = 20480
    /** Rendered height bounds for a visual frame. */
    const VISUAL_HEIGHT_MIN = 200
    const VISUAL_HEIGHT_MAX = 720

    function clampVisualHeight(value) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return 0
      return Math.min(VISUAL_HEIGHT_MAX, Math.max(VISUAL_HEIGHT_MIN, Math.round(value)))
    }

    /**
     * One `visual` fence points at something off this machine. The frame runs
     * model-authored markup with scripts, so anything that can phone home or
     * run a URL scheme is refused and the fence falls back to its code block.
     */
    function visualHasExternalRefs(source) {
      if (/(?:src|href)\s*=\s*["']?\s*(?:https?:)?\/\//i.test(source)) return true
      if (/url\(\s*["']?\s*(?:https?:)?\/\//i.test(source)) return true
      if (/<link[\s>/]/i.test(source)) return true
      if (/@import/i.test(source)) return true
      if (/javascript:/i.test(source)) return true
      return false
    }

    /**
     * Parse one `visual` fence. The info string carries the kind (`svg` or
     * `html`) plus an optional `h=<px>`; the body is raw markup, never JSON.
     * Unknown kinds are inferred from the body, and anything empty, oversized
     * or externally linked returns null so the fence renders its code block.
     */
    function parseVisual(meta, code) {
      const info = asText(meta).toLowerCase().split(/\s+/).filter((token) => token !== '')
      let kind = info[0] === 'svg' || info[0] === 'html' ? info[0] : ''
      let height = 0
      for (const token of info.slice(1)) {
        const match = /^h=(\d{2,4})$/.exec(token)
        if (match !== null) height = clampVisualHeight(Number(match[1]))
      }
      const source = asText(code).replace(/\r\n?/g, '\n').trim()
      if (source === '') return null
      const full = /<!doctype|<html[\s>]/i.test(source)
      if (kind === '') kind = full ? 'html' : (/<svg[\s>]/i.test(source) ? 'svg' : 'html')
      if (kind === 'svg' && !/<svg[\s>]/i.test(source)) return null
      if (source.length > (kind === 'svg' ? VISUAL_SVG_MAX : VISUAL_HTML_MAX)) return null
      if (visualHasExternalRefs(source)) return null
      return { kind, full, height, source }
    }

    /** Perceived brightness of a CSS color, used to pick the iframe color scheme. */
    function visualColorLevel(value) {
      const text = asText(value).trim()
      let hex = ''
      if (/^#[0-9a-f]{3}$/i.test(text)) hex = text.charAt(1) + text.charAt(1) + text.charAt(2) + text.charAt(2) + text.charAt(3) + text.charAt(3)
      if (/^#[0-9a-f]{6}$/i.test(text)) hex = text.slice(1)
      if (hex !== '') {
        const red = parseInt(hex.slice(0, 2), 16)
        const green = parseInt(hex.slice(2, 4), 16)
        const blue = parseInt(hex.slice(4, 6), 16)
        return (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255
      }
      const rgb = /^rgba?\(([^)]+)\)$/i.exec(text)
      if (rgb !== null) {
        const parts = rgb[1].split(',').map((part) => parseFloat(part))
        if (parts.length >= 3 && parts.slice(0, 3).every((part) => Number.isFinite(part))) {
          return (0.2126 * parts[0] + 0.7152 * parts[1] + 0.0722 * parts[2]) / 255
        }
      }
      return 1
    }

    /**
     * Read the host theme tokens for the frame. A srcdoc iframe has an opaque
     * origin and inherits nothing, so the values are copied in on every render;
     * a theme switch repaints the message and picks the new palette up.
     *
     * The palette lives on `body` (ui-theme puts the alias tokens there and
     * marks dark mode with `data-ds-dark-theme`), not on the document root, so
     * the scope and the scheme both come from the body first.
     */
    function visualThemeTokens() {
      const tokens = {
        fg: '#1f2937',
        muted: '#6b7280',
        line: '#cbd5e1',
        surface: '#ffffff',
        canvas: '#ffffff',
        accent: '#2563eb',
        hint: '#94a3b8',
        scheme: 'light',
      }
      if (typeof document === 'undefined' || document === null) return tokens
      const body = document.body === undefined ? null : document.body
      const scope = body !== null ? body : document.documentElement
      if (scope === null || scope === undefined) return tokens
      const dark = typeof scope.hasAttribute === 'function' && scope.hasAttribute('data-ds-dark-theme')
      if (dark) {
        tokens.fg = '#e9e7e4'
        tokens.muted = '#9aa0aa'
        tokens.line = 'rgba(255,255,255,0.14)'
        tokens.surface = '#22242a'
        tokens.canvas = '#1b1c20'
        tokens.hint = '#8b919c'
        tokens.scheme = 'dark'
      }
      if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') return tokens
      let style = null
      try {
        style = window.getComputedStyle(scope)
      } catch (error) {
        return tokens
      }
      if (style === null || style === undefined || typeof style.getPropertyValue !== 'function') return tokens
      const read = (name, fallback) => {
        const value = asText(style.getPropertyValue(name)).trim()
        return value === '' ? fallback : value
      }
      tokens.fg = read('--dsw-alias-label-primary', tokens.fg)
      tokens.muted = read('--dsw-alias-label-secondary', tokens.muted)
      // l1 is a hairline (4–6% alpha) and vanishes around a figure; l3 keeps a
      // box readable without competing with the accent.
      tokens.line = read('--dsw-alias-border-l3', read('--dsw-alias-border-l1', tokens.line))
      tokens.surface = read('--dsw-alias-bg-layer-2', read('--dsw-alias-bg-layer-1', tokens.surface))
      tokens.canvas = read('--dsw-alias-bg-layer-1', tokens.canvas)
      // brand-primary is a neutral ink (#0f1115 light / #f9fafb dark), so a
      // highlight drawn with it reads as white, not as an accent colour. The
      // business colour is the palette's actual blue.
      tokens.accent = read('--dsw-alias-state-business-primary', read('--dsw-alias-brand-primary', tokens.accent))
      tokens.hint = read('--dsw-alias-label-tertiary', tokens.muted)
      tokens.scheme = dark || visualColorLevel(tokens.canvas) < 0.5 ? 'dark' : 'light'
      return tokens
    }

    /**
     * Wrap model markup in the frame document: charset, theme variables, neutral
     * base styles and the height reporter. Fragments only — a payload that is
     * already a full document is left alone and gets a fixed height instead.
     */
    function buildVisualDoc(visual) {
      if (visual.full === true) return visual.source
      const tokens = visualThemeTokens()
      const vars = [
        '--fg:' + tokens.fg,
        '--muted:' + tokens.muted,
        '--line:' + tokens.line,
        '--surface:' + tokens.surface,
        '--panel:color-mix(in srgb,' + tokens.surface + ' 88%,' + tokens.fg + ' 12%)',
        '--canvas:' + tokens.canvas,
        '--accent:' + tokens.accent,
        '--accent-soft:color-mix(in srgb,' + tokens.accent + ' 22%,transparent)',
        '--hint:' + tokens.hint,
        // Aliases for the names markup tends to guess. Without them an unknown
        // variable silently falls back to its hardcoded value and the figure
        // stops following the theme.
        '--text:var(--fg)',
        '--border:var(--line)',
        '--bg:var(--canvas)',
        '--primary:var(--accent)',
        '--danger:#f87171',
        '--warn:#fbbf24',
        '--ok:#4ade80',
      ].join(';')
      const align = visual.kind === 'svg'
        ? 'display:flex;justify-content:center;align-items:flex-start;padding:4px 0;'
        : 'padding:2px 0;'
      const head = '<!doctype html><html><head><meta charset="utf-8">'
        + '<meta name="viewport" content="width=device-width,initial-scale=1">'
        + '<style>:root{color-scheme:' + tokens.scheme + ';' + vars + '}'
        + 'html,body{margin:0;padding:0;background:var(--canvas);}'
        + '*{box-sizing:border-box;}'
        + 'body{color:var(--fg);font-family:"Segoe UI","Microsoft YaHei",system-ui,-apple-system,sans-serif;'
        + 'font-size:14px;line-height:1.5;' + align + '}'
        + 'svg{max-width:100%;height:auto;display:block;}'
        + 'button{font:inherit;}'
        + '</style></head><body>'
      const tail = '<script>(function(){function report(){'
        + 'var box=document.body;var h=Math.ceil(Math.max(box.scrollHeight,box.getBoundingClientRect().height));'
        + 'if(h>0){parent.postMessage({kind:"dsh-visual-height",height:h},"*");}}'
        + 'window.addEventListener("load",report);'
        + 'if(window.ResizeObserver){new ResizeObserver(report).observe(document.body);}'
        + 'setTimeout(report,0);setTimeout(report,180);setTimeout(report,400);})();</script>'
      return head + visual.source + tail + '</body></html>'
    }

    /** Open one visual in its own window; blob URLs keep it self-contained. */
    function openVisualWindow(visual) {
      if (typeof window === 'undefined' || typeof window.open !== 'function') return
      if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return
      let url = ''
      try {
        url = URL.createObjectURL(new Blob([buildVisualDoc(visual)], { type: 'text/html;charset=utf-8' }))
        window.open(url, '_blank', 'noopener')
      } catch (error) {
        return
      }
      setTimeout(() => {
        try {
          URL.revokeObjectURL(url)
        } catch (error) {
          // The tab already owns the document; nothing to clean up.
        }
      }, 60000)
    }

    /**
     * One teaching visual: a sandboxed frame plus a small bar. The frame keeps
     * the opaque origin, so model markup cannot touch the app or its storage;
     * the bar only reports the kind and offers the standalone view.
     */
    function VisualFrame(props) {
      const visual = props.visual
      const t = typeof props.t === 'function' ? props.t : (key) => key
      const [reported, setReported] = useState(0)
      // Mount the frame only when the card is near the viewport. A classroom
      // history can hold dozens of figures, and each iframe costs a document
      // parse plus its own scripts — mounting them all at once froze the window
      // for seconds on entry and again on the way out.
      const [shown, setShown] = useState(false)
      const frameRef = useRef(null)
      const holderRef = useRef(null)
      useEffect(() => {
        if (shown) return undefined
        const holder = holderRef.current
        if (holder === null || holder === undefined) return undefined
        if (typeof IntersectionObserver !== 'function') {
          setShown(true)
          return undefined
        }
        const observer = new IntersectionObserver((entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue
            setShown(true)
            observer.disconnect()
            return
          }
        }, { rootMargin: '320px 0px' })
        observer.observe(holder)
        return () => observer.disconnect()
      }, [shown])
      useEffect(() => {
        function onMessage(event) {
          const frame = frameRef.current
          if (frame === null || frame === undefined) return
          if (event.source !== frame.contentWindow) return
          const data = event.data
          if (data === null || typeof data !== 'object') return
          if (data.kind !== 'dsh-visual-height') return
          const raw = Number(data.height)
          // A frame that reports while it is still laying out can measure well
          // under the real height; keep the current one until it settles.
          if (!Number.isFinite(raw) || raw < 120) return
          const height = clampVisualHeight(raw)
          if (height > 0) setReported(height)
        }
        window.addEventListener('message', onMessage)
        return () => window.removeEventListener('message', onMessage)
      }, [])
      // Build the frame document only once the card is about to be shown: the
      // build reads the host palette (a forced style resolution) and assembles
      // the whole document, which is wasted work for figures still off screen.
      const body = useMemo(() => (shown ? buildVisualDoc(visual) : ''), [visual, shown])
      const fixed = visual.height > 0 ? visual.height : (visual.full === true ? 480 : 0)
      const height = fixed > 0 ? fixed : (reported > 0 ? reported : 360)
      const label = visual.kind === 'svg' ? t('visualKindSvg') : t('visualKindHtml')
      return h('figure', { className: 'dsh-cr-visual', ref: holderRef },
        shown
          ? visualIframeNode(visual, body, height, label, frameRef)
          : h('button', {
              type: 'button',
              className: 'dsh-cr-visual-hold',
              title: label,
              style: { height: height + 'px' },
              onClick: () => setShown(true),
            }, h('span', { className: 'dsh-cr-visual-hold-label' }, t('visualLoad'))),
        h('div', { className: 'dsh-cr-visual-bar' },
          h('span', { className: 'dsh-cr-visual-chip' }, label),
          h('button', {
            type: 'button',
            className: 'dsh-cr-visual-open',
            onClick: () => { openVisualWindow(visual) },
          }, t('visualOpen'))))
    }

    /** One mounted figure: the sandboxed frame itself, built only when shown. */
    function visualIframeNode(visual, body, height, label, frameRef) {
      return h('iframe', {
        ref: frameRef,
        className: 'dsh-cr-visual-frame',
        title: label,
        sandbox: 'allow-scripts',
        srcDoc: body,
        style: { height: height + 'px' },
      })
    }

    /** Fence entry point; a streaming, invalid or oversized payload keeps its code block. */
    function VisualFence(props) {
      if (props.streaming === true) return props.children
      const visual = parseVisual(props.meta, props.code)
      if (visual === null) return props.children
      return h(VisualFrame, { visual, t: props.t })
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
          const fenceInfo = asText(block.language).trim().split(/\s+/).filter((token) => token !== '')
          if (fenceInfo.length > 0 && fenceInfo[0].toLowerCase() === 'visual') {
            const visual = parseVisual(fenceInfo.slice(1).join(' '), block.text)
            if (visual !== null) {
              return h(VisualFrame, { key, visual, t: settings.t })
            }
          }
          if (block.language === 'walkthrough') {
            const walk = parseWalkthrough(block.text)
            if (walk !== null) {
              return h(WalkthroughBlock, { key, walk })
            }
          }
          const language = asText(block.language).trim().toLowerCase()
          const source = asText(block.text).trim()
          const looksLikeQuiz = language === 'quiz' || language === 'json' || language === ''
          if (looksLikeQuiz || source.startsWith('{') || source.startsWith('[')) {
            const quiz = parseQuizBlock(source)
            if (quiz !== null) {
              return h(QuizCard, {
                key,
                quiz,
                t: settings.t,
                onSubmit: settings.onQuizSubmit,
              })
            }
          }
          const fenceLanguage = asText(block.language).trim().toLowerCase()
          if (fenceLanguage === 'pseudo' || fenceLanguage === 'algorithm') {
            return h('pre', { key, className: 'dsh-cr-pre' },
              h('code', null, codeBlockNodes(block.text, fenceLanguage)))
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

    const MarkdownView = React.memo(function MarkdownView(props) {
      const blocks = useMemo(() => parseMarkdown(props.text), [props.text])
      return h('div', { className: 'dsh-cr-md' }, renderMarkdownBlocks(blocks, {
        headingPrefix: props.headingPrefix,
        t: props.t,
        onQuizSubmit: props.onQuizSubmit,
      }))
    }, (previous, next) => previous.text === next.text
      && previous.headingPrefix === next.headingPrefix
      && previous.t === next.t)

    function truncateTrace(value, limit) {
      const text = asText(value)
      if (text.length <= limit) return text
      return text.slice(0, limit) + '\n…'
    }

    function formatTraceArguments(value) {
      try {
        return JSON.stringify(JSON.parse(asText(value)), null, 2)
      } catch (error) {
        return asText(value)
      }
    }

    function ClassroomTrace(props) {
      const { message, t } = props
      const tools = asArray(message.tools)
      const reasoning = asText(message.reasoning)
      if (reasoning === '' && tools.length === 0) return null
      const summary = t('crTrace') + (tools.length === 0 ? '' : ' · ' + t('crTraceCalls', { count: tools.length }))
      return h('details', { className: 'dsh-cr-trace' },
        h('summary', null, summary),
        reasoning === ''
          ? null
          : h('div', { className: 'dsh-cr-trace-section' },
              h('p', { className: 'dsh-cr-trace-label' }, t('crTraceReasoning')),
              h('pre', { className: 'dsh-cr-trace-pre' }, truncateTrace(reasoning, 8000))),
        tools.length === 0
          ? null
          : h('div', { className: 'dsh-cr-trace-section' },
              h('p', { className: 'dsh-cr-trace-label' }, t('crTraceTools')),
              tools.map((tool) => h('details', { key: tool.id, className: 'dsh-cr-tool' },
                h('summary', null,
                  h('span', null, tool.name),
                  tool.result !== null && tool.result.error === true ? h('span', { className: 'dsh-cr-tool-error' }, ' · ' + t('crTraceError')) : null),
                h('p', { className: 'dsh-cr-trace-label' }, t('crTraceArguments')),
                h('pre', { className: 'dsh-cr-trace-pre' }, truncateTrace(formatTraceArguments(tool.arguments), 3000)),
                h('p', { className: 'dsh-cr-trace-label' }, t('crTraceResult')),
                h('pre', { className: 'dsh-cr-trace-pre' },
                  tool.result === null
                    ? t('crTracePending')
                    : (truncateTrace(tool.result.text, 5000) || t('crTraceEmptyResult')))))))
    }

    const ClassroomMessage = React.memo(function ClassroomMessage(props) {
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
          h(ClassroomTrace, { message, t }),
          h(MarkdownView, { text: message.text, headingPrefix, t, onQuizSubmit }),
          message.streaming === true ? h('span', { className: 'dsh-cr-caret', 'aria-hidden': 'true' }) : null))
    }, (previous, next) => {
      const left = previous.message
      const right = next.message
      return left.id === right.id
        && left.role === right.role
        && left.text === right.text
        && left.streaming === right.streaming
        && left.reasoning === right.reasoning
        && left.toolSig === right.toolSig
        && previous.messageIndex === next.messageIndex
        && previous.t === next.t
        && (previous.teacher === next.teacher
          || (previous.teacher !== null && previous.teacher !== undefined
            && next.teacher !== null && next.teacher !== undefined
            && previous.teacher.id === next.teacher.id))
    })

    function buildLibraryPaths(files) {
      const lines = ['【参考资料】']
      for (const file of normalizeAttachmentList(files)) {
        const path = asText(file.path).replace(/[\r\n]+/g, ' ')
        if (path === '') continue
        const title = (asText(file.title) || basenameOf(path)).replace(/[\r\n]+/g, ' ').slice(0, 120)
        const relative = asText(file.relative).replace(/[\r\n]+/g, ' ')
        const label = relative !== '' && relative !== title
          ? '《' + title + '》 · ' + relative
          : '《' + title + '》'
        lines.push('- ' + label + ' · ' + path)
      }
      return lines.join('\n')
    }

    const ClassroomMessageList = React.memo(function ClassroomMessageList(props) {
      const { messages, teacher, t, actions, streamRef, running } = props
      const last = messages.length === 0 ? null : messages[messages.length - 1]
      const signature = messages.length + ':' + (last === null ? '' : last.id + ':' + last.text.length) + ':' + (running === true ? '1' : '0')
      useLayoutEffect(() => {
        const element = streamRef.current
        if (element === null || element === undefined) return
        element.scrollTop = element.scrollHeight
      }, [signature, streamRef])
      useEffect(() => {
        const element = streamRef.current
        if (element === null || element === undefined) return undefined
        let cancelled = false
        const stickToBottom = () => {
          if (!cancelled) element.scrollTop = element.scrollHeight
        }
        const frame = window.requestAnimationFrame(stickToBottom)
        const timer = setTimeout(stickToBottom, 180)
        const lateTimer = setTimeout(stickToBottom, 500)
        return () => {
          cancelled = true
          window.cancelAnimationFrame(frame)
          clearTimeout(timer)
          clearTimeout(lateTimer)
        }
      }, [streamRef, messages.length === 0 ? '' : messages[0].id, messages.length, running])
      return h(React.Fragment, null,
        messages.map((message, index) => h(ClassroomMessage, {
          key: message.id,
          message,
          messageIndex: index,
          teacher,
          t,
          onQuizSubmit: (text) => actions.sendClassroom(text),
        })),
        running === true
          ? h('div', { className: 'dsh-cr-running' },
              h('span', { className: 'dsh-cr-whale', 'aria-hidden': 'true' }),
              h('span', null, t('crDiving')))
          : null)
    }, (previous, next) => previous.messages === next.messages
      && previous.running === next.running
      && previous.t === next.t
      && previous.actions === next.actions
      && (previous.teacher === next.teacher
        || (previous.teacher !== null && previous.teacher !== undefined
          && next.teacher !== null && next.teacher !== undefined
          && previous.teacher.id === next.teacher.id)))

    const ClassroomComposer = React.memo(function ClassroomComposer(props) {
      const { classroom, t, actions, library, roots, initialAttachments, composerClass } = props
      const [draft, setDraft] = useState('')
      const [attachOpen, setAttachOpen] = useState(false)
      const [attachFiles, setAttachFiles] = useState([])
      const [attachBusy, setAttachBusy] = useState(false)
      const [attachError, setAttachError] = useState('')
      const [attachQuery, setAttachQuery] = useState('')
      useEffect(() => {
        setDraft('')
        setAttachOpen(false)
        setAttachFiles(normalizeAttachmentList(initialAttachments))
        setAttachError('')
        setAttachQuery('')
      }, [classroom.sessionId])
      const running = classroom.running === true
      const rootsList = asArray(roots)
      const query = attachQuery.trim().toLowerCase()
      const toggleAttachment = (root, entry) => {
        setAttachFiles((files) => {
          if (files.some((file) => file.path === entry.path)) {
            return files.filter((file) => file.path !== entry.path)
          }
          return files.concat([{
            rootId: root.id,
            rootPath: root.path,
            title: entry.name,
            relative: entry.relative,
            path: entry.path,
          }])
        })
      }
      const send = () => {
        const text = draft.trim()
        const files = attachFiles.slice()
        if ((text === '' && files.length === 0) || classroom.running === true || classroom.busy === true || attachBusy) return
        if (files.length === 0) {
          setDraft('')
          void actions.sendClassroom(text)
          return
        }
        setAttachBusy(true)
        setAttachError('')
        const referenceText = buildLibraryPaths(files)
        void actions.sendClassroom(text === '' ? referenceText : text + '\n\n' + referenceText)
          .then((accepted) => {
            if (!accepted) return
            setDraft('')
            setAttachFiles([])
            setAttachOpen(false)
          })
          .catch((failure) => setAttachError(messageOf(failure)))
          .finally(() => setAttachBusy(false))
      }
      const onKeyDown = (event) => {
        if (event.key !== 'Enter' || event.shiftKey === true) return
        const native = event.nativeEvent
        if (native !== undefined && native !== null && native.isComposing === true) return
        event.preventDefault()
        send()
      }
      const attachPanel = attachOpen
        ? h('div', { className: 'dsh-cr-attach' },
            h('div', { className: 'dsh-cr-attach-head' },
              h('b', null, t('crAttachTitle')),
              h('span', { className: 'dsh-cr-attach-count' }, t('crAttachSelected', { count: attachFiles.length })),
              h('button', {
                type: 'button',
                className: 'dsh-cr-attach-close',
                onClick: () => setAttachOpen(false),
              }, '×')),
            h('input', {
              className: 'dsh-cr-attach-search',
              value: attachQuery,
              placeholder: t('crAttachSearch'),
              onChange: (event) => setAttachQuery(event.target.value),
            }),
            h('div', { className: 'dsh-cr-attach-list' },
              rootsList.length === 0
                ? h('p', { className: 'dsh-lb-empty-hint' }, t('crAttachNoRoots'))
                : rootsList.map((root) => {
                    const state = library === undefined ? undefined : library[root.id]
                    const entries = state === undefined ? [] : asArray(state.entries)
                    const filtered = entries.filter((entry) => {
                      if (query === '') return true
                      const haystack = (entry.name + ' ' + entry.relative).toLowerCase()
                      return haystack.indexOf(query) !== -1
                    }).slice(0, 60)
                    const grouped = new Map()
                    for (const entry of filtered) {
                      const parts = asText(entry.relative).split(/[\\/]/)
                      const dir = parts.length > 1 ? parts.slice(0, -1).join('/') : ''
                      if (!grouped.has(dir)) grouped.set(dir, [])
                      grouped.get(dir).push(entry)
                    }
                    const dirs = Array.from(grouped.keys()).filter((dir) => dir !== '').sort((left, right) => left.localeCompare(right))
                    const renderRow = (entry) => {
                      const checked = attachFiles.some((file) => file.path === entry.path)
                      return h('label', { key: entry.path, className: 'dsh-cr-attach-row' + (checked ? ' is-checked' : '') },
                        h('input', {
                          type: 'checkbox',
                          checked,
                          onChange: () => toggleAttachment(root, entry),
                        }),
                        h('span', { className: 'dsh-cr-attach-name', title: entry.relative }, entry.name))
                    }
                    return h('details', {
                      key: root.id,
                      className: 'dsh-cr-attach-group',
                      open: query !== '' ? true : undefined,
                    },
                    h('summary', { className: 'dsh-cr-attach-root' }, root.name + ' · ' + entries.length),
                    filtered.length === 0
                      ? h('p', { className: 'dsh-lb-empty-hint' }, state === undefined ? t('libraryLoading') : t('crAttachEmpty'))
                      : h('div', { className: 'dsh-cr-attach-body' },
                          (grouped.get('') || []).map(renderRow),
                          dirs.map((dir) => h('details', {
                            key: dir,
                            className: 'dsh-cr-attach-dir',
                            open: query !== '' ? true : undefined,
                          },
                          h('summary', null, dir + ' · ' + grouped.get(dir).length),
                          grouped.get(dir).map(renderRow)))))
                  })))
        : null
      const composerColumn = h('div', { className: 'dsh-cr-column' },
        h('div', { className: 'dsh-cr-composer' },
          attachPanel,
          attachError === ''
            ? null
            : h('p', { className: 'dsh-cr-attach-error' }, attachError),
          attachFiles.length === 0
            ? null
            : h('div', { className: 'dsh-cr-attach-chips' }, attachFiles.map((file) => h('span', {
                key: file.path,
                className: 'dsh-cr-attach-chip',
                title: file.relative,
              },
              file.title,
              h('button', {
                type: 'button',
                className: 'dsh-cr-attach-remove',
                onClick: () => setAttachFiles((files) => files.filter((item) => item.path !== file.path)),
              }, '×')))),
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
            h('button', {
              type: 'button',
              className: 'dsh-cr-attachbtn',
              onClick: () => setAttachOpen((value) => !value),
            }, '＋ ' + t('crAttachButton') + (attachFiles.length === 0 ? '' : ' · ' + attachFiles.length)),
            h('button', {
              type: 'button',
              className: 'dsh-cr-attachbtn dsh-cr-cards',
              disabled: classroom.busy === true,
              title: t('crMakeCardsHint'),
              onClick: () => { void actions.sendClassroom(CARD_PROMPT) },
            }, t('crMakeCards')),
            running
              ? h('button', {
                type: 'button',
                className: 'dsh-cr-send dsh-cr-send--stop',
                onClick: () => { void actions.stopClassroom() },
              }, t('crStop'))
              : h('button', {
                type: 'button',
                className: 'dsh-cr-send',
                disabled: (draft.trim() === '' && attachFiles.length === 0) || classroom.busy === true || attachBusy,
                onClick: send,
              }, attachBusy ? t('crAttachReading') : t('crSend')))))
      if (classroom.status !== 'ready') return null
      return h('div', { className: 'dsh-cr-composer-wrap' },
        h('div', { className: 'dsh-cr-composer-body' + composerClass }, composerColumn))
    }, (previous, next) => previous.classroom.sessionId === next.classroom.sessionId
      && previous.classroom.status === next.classroom.status
      && previous.classroom.running === next.classroom.running
      && previous.classroom.busy === next.classroom.busy
      && previous.t === next.t
      && previous.actions === next.actions
      && previous.library === next.library
      && previous.roots === next.roots
      && previous.initialAttachments === next.initialAttachments
      && previous.composerClass === next.composerClass)

    const ClassroomOutline = React.memo(function ClassroomOutline(props) {
      const { outline, outlineGroups, outlineWidth, outlineCollapsed, t, streamRef, classroomRef, onToggleCollapsed, onWidthChange } = props
      const [activeHeading, setActiveHeading] = useState(null)
      const [resizing, setResizing] = useState(false)
      const widthRef = useRef(outlineWidth)
      const pendingWidthRef = useRef(outlineWidth)
      const frameRef = useRef(0)
      const resizeRef = useRef(null)
      useEffect(() => {
        widthRef.current = outlineWidth
      }, [outlineWidth])
      useEffect(() => {
        if (!resizing) return undefined
        const body = document.body
        const previousUserSelect = body === null || body === undefined ? '' : body.style.userSelect
        if (body !== null && body !== undefined) body.style.userSelect = 'none'
        const onMove = (event) => {
          const start = resizeRef.current
          if (start === null) return
          const next = clampOutlineWidth(start.width + start.x - event.clientX)
          widthRef.current = next
          pendingWidthRef.current = next
          if (frameRef.current !== 0) return
          frameRef.current = window.requestAnimationFrame(() => {
            frameRef.current = 0
            if (classroomRef.current !== null) {
              classroomRef.current.style.setProperty('--dsh-cr-outline-width', pendingWidthRef.current + 'px')
            }
          })
        }
        const onFinish = () => {
          if (frameRef.current !== 0) {
            window.cancelAnimationFrame(frameRef.current)
            frameRef.current = 0
          }
          if (classroomRef.current !== null) {
            classroomRef.current.style.setProperty('--dsh-cr-outline-width', widthRef.current + 'px')
          }
          setResizing(false)
          resizeRef.current = null
          saveOutlineWidth(widthRef.current)
          onWidthChange(widthRef.current)
        }
        window.addEventListener('pointermove', onMove)
        window.addEventListener('pointerup', onFinish)
        window.addEventListener('pointercancel', onFinish)
        return () => {
          if (frameRef.current !== 0) {
            window.cancelAnimationFrame(frameRef.current)
            frameRef.current = 0
          }
          if (body !== null && body !== undefined) body.style.userSelect = previousUserSelect
          window.removeEventListener('pointermove', onMove)
          window.removeEventListener('pointerup', onFinish)
          window.removeEventListener('pointercancel', onFinish)
        }
      }, [resizing, classroomRef, onWidthChange])
      const startResize = (event) => {
        if (event.button !== undefined && event.button !== 0) return
        event.preventDefault()
        pendingWidthRef.current = widthRef.current
        resizeRef.current = { x: event.clientX, width: widthRef.current }
        setResizing(true)
      }
      const nudge = (event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home' && event.key !== 'End') return
        event.preventDefault()
        const next = event.key === 'Home'
          ? OUTLINE_WIDTH_DEFAULT
          : event.key === 'End'
            ? OUTLINE_WIDTH_MAX
            : clampOutlineWidth(widthRef.current + (event.key === 'ArrowLeft' ? 16 : -16))
        widthRef.current = next
        saveOutlineWidth(next)
        onWidthChange(next)
      }
      const headingsKey = outline.items.map((item) => item.id).join('|')
      useEffect(() => {
        if (resizing || outlineCollapsed) return undefined
        if (typeof IntersectionObserver !== 'function') return undefined
        const root = streamRef.current
        if (root === null || root === undefined || typeof root.querySelectorAll !== 'function') return undefined
        const headings = Array.from(root.querySelectorAll('[id^="cr-h-"]'))
        if (headings.length === 0) return undefined
        const visible = new Map()
        let pending = null
        let timer = 0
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
          if (next === null) return
          pending = next
          if (timer !== 0) clearTimeout(timer)
          timer = setTimeout(() => {
            timer = 0
            const value = pending
            pending = null
            if (value !== null) setActiveHeading((previous) => previous === value ? previous : value)
          }, 100)
        }, { root, rootMargin: '0px 0px -70% 0px', threshold: 0 })
        for (const heading of headings) observer.observe(heading)
        return () => {
          observer.disconnect()
          if (timer !== 0) clearTimeout(timer)
        }
      }, [headingsKey, resizing, streamRef, outlineCollapsed])
      if (outline.items.length === 0) return null
      if (outlineCollapsed) {
        return h('button', {
          type: 'button',
          className: 'dsh-cr-outline-reopen',
          title: t('crOutlineExpand'),
          'aria-label': t('crOutlineExpand'),
          onClick: () => onToggleCollapsed(false),
        }, '‹ ' + t('crOutline'))
      }
      return h('div', { className: 'dsh-cr-outline-shell' + (resizing ? ' is-resizing' : '') },
        h('button', {
          type: 'button',
          className: 'dsh-cr-outline-resizer' + (resizing ? ' is-active' : ''),
          role: 'separator',
          tabIndex: 0,
          'aria-orientation': 'vertical',
          'aria-label': t('crOutlineResize'),
          'aria-valuemin': OUTLINE_WIDTH_MIN,
          'aria-valuemax': OUTLINE_WIDTH_MAX,
          'aria-valuenow': outlineWidth,
          onPointerDown: (event) => {
            const target = event.currentTarget
            if (target !== null && target !== undefined && typeof target.setPointerCapture === 'function') {
              try {
                target.setPointerCapture(event.pointerId)
              } catch (error) {
                // Pointer capture is best-effort; window listeners still finish the drag.
              }
            }
            startResize(event)
          },
          onDoubleClick: () => {
            widthRef.current = OUTLINE_WIDTH_DEFAULT
            onWidthChange(OUTLINE_WIDTH_DEFAULT)
            saveOutlineWidth(OUTLINE_WIDTH_DEFAULT)
          },
          onKeyDown: nudge,
        }),
        h('aside', { className: 'dsh-cr-outline', 'aria-label': t('crOutline') },
          h('div', { className: 'dsh-cr-outline-head' },
            h('p', { className: 'dsh-cr-outline-title' }, t('crOutline')),
            h('button', {
              type: 'button',
              className: 'dsh-cr-outline-collapse',
              title: t('crOutlineCollapse'),
              'aria-label': t('crOutlineCollapse'),
              onClick: () => onToggleCollapsed(true),
            }, '»')),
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
              scrollToHeading(item.id, streamRef.current)
            },
          }, item.text))))),
          outline.hidden > 0
            ? h('p', { className: 'dsh-cr-outline-more' }, t('crOutlineMore', { count: outline.hidden }))
            : null))
    }, (previous, next) => previous.outline === next.outline
      && previous.outlineGroups === next.outlineGroups
      && previous.outlineWidth === next.outlineWidth
      && previous.outlineCollapsed === next.outlineCollapsed
      && previous.t === next.t
      && previous.streamRef === next.streamRef
      && previous.classroomRef === next.classroomRef)

    function ClassroomPage(props) {
      const { classroom, teacher, notice, models, t, actions, embedded, library, roots, initialAttachments } = props
      const streamRef = useRef(null)
      const outlineCacheRef = useRef(new Map())
      const classroomRef = useRef(null)
      const [outlineWidth, setOutlineWidth] = useState(readOutlineWidth)
      const [outlineCollapsed, setOutlineCollapsed] = useState(readOutlineCollapsed)
      useLayoutEffect(() => {
        if (classroomRef.current !== null) {
          classroomRef.current.style.setProperty('--dsh-cr-outline-width', outlineWidth + 'px')
        }
      }, [outlineWidth])
      const toggleOutlineCollapsed = (next) => {
        setOutlineCollapsed(next)
        saveOutlineCollapsed(next)
      }
      useEffect(() => {
        ensureKatexStylesheet()
      }, [])
      const messages = asArray(classroom.messages)
      useLayoutEffect(() => {
        const element = streamRef.current
        if (element === null || element === undefined) return
        element.scrollTop = element.scrollHeight
      }, [classroom.sessionId, messages.length, streamRef])
      const courseModel = normalizeTeacherModel(teacher && teacher.model)
      const defaultModel = normalizeTeacherModel(models && models.default)
      const sessionModel = normalizeTeacherModel(classroom.modelSelection) || defaultModel
      const showModelHint = courseModel !== null && !sameModelSelection(courseModel, sessionModel)
      const courseModelDisplay = modelSelectionDisplay(models, courseModel, t)
      const modelHint = showModelHint
        ? h('div', { className: 'dsh-cr-model-hint' },
          h('span', { className: 'dsh-cr-model-hint-text' }, t('classroomModelHint', {
            model: courseModelDisplay.model,
            effort: courseModelDisplay.effort,
          })),
          h('button', {
            type: 'button',
            className: 'dsh-cr-model-apply',
            onClick: () => { void actions.applyClassroomModel() },
          }, t('classroomModelApply')))
        : null
      const outlineSignature = messages
        .filter((message) => message !== null && message !== undefined && message.role === 'assistant' && message.streaming !== true)
        .map((message) => message.id + ':' + message.text.length)
        .join('|')
      const outline = useMemo(() => deriveOutline(messages, outlineCacheRef.current), [outlineSignature])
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
      const teacherName = teacher === null || teacher === undefined ? '' : teacher.name
      const course = teacher === null || teacher === undefined ? '' : (teacher.course.trim() || teacher.name)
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
        body = h(ClassroomMessageList, { key: 'messages:' + classroom.sessionId, messages, teacher, t, actions, streamRef, running: classroom.running === true })
      }
      const outlineBodyClass = outline.items.length > 0
        ? (outlineCollapsed ? ' dsh-cr-body--outline-collapsed' : ' dsh-cr-body--outline')
        : ''
      const outlineComposerClass = outline.items.length > 0
        ? (outlineCollapsed ? ' dsh-cr-composer-body--outline-collapsed' : ' dsh-cr-composer-body--outline')
        : ''
      const outlineNode = outline.items.length === 0
        ? null
        : h(ClassroomOutline, {
            key: 'outline:' + classroom.sessionId,
            outline,
            outlineGroups,
            outlineWidth,
            outlineCollapsed,
            t,
            streamRef,
            classroomRef,
            onToggleCollapsed: toggleOutlineCollapsed,
            onWidthChange: setOutlineWidth,
          })
      const composer = h(ClassroomComposer, {
        key: 'composer:' + classroom.sessionId,
        classroom,
        t,
        actions,
        library,
        roots,
        initialAttachments,
        composerClass: outlineComposerClass,
      })
      return h('section', {
        className: 'dsh-lb-classroom' + (embedded ? ' dsh-lb-classroom--embedded' : ''),
        ref: classroomRef,
        'aria-label': t('crTitle'),
      },
        h('header', { className: 'dsh-cr-head' },
          embedded ? null : h('button', {
            type: 'button',
            className: 'dsh-cr-back',
            onClick: () => actions.closeClassroom(),
          }, '← ' + t('crBack')),
          h('div', { className: 'dsh-cr-teacher' },
            h(TeacherAvatar, { teacher, variant: 'classroom' }),
            h('div', { className: 'dsh-cr-teacher-text' },
              h('span', { className: 'dsh-cr-course' }, course),
              h('span', { className: 'dsh-cr-unit' }, classroom.unitTitle === '全章' ? classroom.chapterTitle : classroom.chapterTitle + ' · ' + classroom.unitTitle))),
          modelHint,
          h('button', {
            type: 'button',
            className: 'dsh-cr-native',
            title: t('crOpenNative'),
            disabled: classroom.sessionId === null || classroom.sessionId === undefined,
            onClick: () => actions.openNativeClassroom(classroom.sessionId),
          }, t('crOpenNative')),
          embedded ? h(IconButton, {
            glyph: 'close',
            title: t('formClose'),
            onClick: () => actions.closeClassroom(),
          }) : null),
        h('div', { className: 'dsh-cr-body' + outlineBodyClass },
          h('div', { className: 'dsh-cr-stream', ref: streamRef },
            h('div', { className: 'dsh-cr-column' },
              noticeNode,
              body))),
        outlineNode,
        composer)
    }

    // ------------------------------------------------------------------
    // Main page
    // ------------------------------------------------------------------

    // ------------------------------------------------------------------
    // Course workspace (fixed page + four tabs)
    // ------------------------------------------------------------------

    function StudySessionList(props) {
      const { teacher, archive, t, actions, currentSessionId, onManage } = props
      const chapters = asArray(archive.chapters)
      const groups = []
      for (const chapter of chapters) {
        const rows = []
        for (const unit of asArray(chapter.units)) {
          let sessions = asArray(unit.sessions).slice()
          if (sessions.length === 0 && unit.sessionId !== null && unit.sessionId !== undefined) {
            sessions = [{ id: unit.sessionId, createdAt: unit.updatedAt, lastActiveAt: unit.updatedAt, mode: unit.mode }]
          }
          if (sessions.length === 0) continue
          sessions.sort((left, right) => String(right.lastActiveAt).localeCompare(String(left.lastActiveAt)))
          for (let index = 0; index < sessions.length; index += 1) {
            rows.push({ chapter, unit, session: sessions[index], index: index + 1, total: sessions.length })
          }
        }
        if (rows.length > 0) groups.push({ chapter, rows })
      }
      return h('section', { className: 'dsh-lb-study-sessions' },
        h('div', { className: 'dsh-lb-study-sessions-head' },
          h('h3', null, t('studySessions')),
          h('button', { type: 'button', className: 'dsh-lb-course-mini', onClick: onManage }, t('chapterManage'))),
        h('div', { className: 'dsh-lb-study-sessions-scroll' },
          groups.length === 0
            ? h('p', { className: 'dsh-lb-empty-hint' }, t('studyEmptyHint'))
            : groups.map((group) => h('div', { key: group.chapter.id, className: 'dsh-lb-study-group' },
              h('p', { className: 'dsh-lb-study-group-title' },
                group.chapter.title + ' · ' + t('studyGroupCount', { count: group.rows.length })),
              group.rows.map((row) => {
                const rowClass = 'dsh-lb-study-row' + (row.session.id === currentSessionId ? ' is-active' : '')
                return h('div', { key: row.session.id, className: 'dsh-lb-study-session-item' },
                  h('button', {
                    type: 'button',
                    className: rowClass,
                    onClick: () => actions.openUnitSession(teacher.id, row.unit.id, row.session.id),
                  },
                  h('span', { className: 'dsh-lb-study-row-main' },
                    (row.unit.title === '全章' ? t('studyModeMain') : row.unit.title)
                    + (row.session.mode === 'review' ? ' · ' + t('studyModeReview') : '')),
                  h('span', {
                    className: 'dsh-lb-study-row-meta',
                    title: asArray(row.session.attachments)
                      .map((file) => asText(file.title) || asText(file.path))
                      .join('\n'),
                  },
                    t('studySessionIndex', { index: row.index, count: row.total })
                    + ' · ' + (formatRelative(row.session.lastActiveAt, t) || '')
                    + (asArray(row.session.attachments).length === 0
                        ? ''
                        : ' · ' + t('studyAttachmentCount', { count: asArray(row.session.attachments).length })))),
                  h(IconButton, {
                    glyph: 'trash',
                    title: t('formDelete'),
                    onClick: () => actions.confirmDeleteSession(teacher.id, row.unit.id, row.session.id),
                  }))
              })))))
    }

    /* @generated:format:start */
    /**
     * Pure formatting/library helpers.
     *
     * This file is the source of truth for the generated block in client.js.
     * Run `npm run build:client` after editing it; the build keeps the runtime as
     * one ModuleLoader bundle while the source stays split.
     */
    
    function libraryRefOf(root, entry) {
      return {
        rootId: root.id,
        rootPath: root.path,
        title: entry.name,
        relative: entry.relative,
        path: entry.path,
      }
    }
    
    function libraryDirectoryOf(relative) {
      const index = String(relative).lastIndexOf('/')
      return index < 0 ? '' : String(relative).slice(0, index)
    }
    
    function formatBytes(value) {
      const size = Number(value)
      if (!Number.isFinite(size) || size < 0) return ''
      if (size < 1024) return size + ' B'
      if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB'
      return (size / (1024 * 1024)).toFixed(1) + ' MB'
    }
    
    function formatLibraryTime(value) {
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return ''
      return date.toLocaleString()
    }
    /* @generated:format:end */

    /**
     * The 资料 tab: searchable/selectable index on the left, one file preview on
     * the right, and a footer that hands the selection to the study tab. Files
     * are never copied; previews go through the Host's read-only route.
     */
    function generationModelOptions(models) {
      return asArray(models && models.groups).flatMap((group) => asArray(group.models).map((model) => ({
        key: group.id + '/' + model.id,
        label: group.name + ' / ' + model.name,
        provider: group.id,
        model: model.id,
      })))
    }

    function defaultGenerationModelKey(models, options) {
      const preferred = models && models.default !== null && models.default !== undefined
        ? models.default.provider + '/' + models.default.model
        : ''
      return preferred !== '' ? preferred : (options[0] === undefined ? '' : options[0].key)
    }

    function readGenerationModelKey(fallback) {
      try {
        const stored = typeof window !== 'undefined' && window.localStorage !== undefined
          ? window.localStorage.getItem('dsh-learning-generate-model')
          : ''
        return typeof stored === 'string' && stored !== '' ? stored : fallback
      } catch (error) {
        return fallback
      }
    }

    function rememberGenerationModelKey(key) {
      try {
        if (typeof window !== 'undefined' && window.localStorage !== undefined) {
          window.localStorage.setItem('dsh-learning-generate-model', key)
        }
      } catch (error) {
        // localStorage may be unavailable in sandboxed renderers.
      }
    }

    function LibraryFileRow(props) {
      const { t, entry, checked, active, onToggle, onPreview } = props
      return h('div', { className: 'dsh-lb-library-file' + (active ? ' is-preview' : '') + (checked ? ' is-checked' : '') },
        h('input', {
          type: 'checkbox',
          checked,
          'aria-label': t('librarySelectFile', { name: entry.name }),
          onChange: onToggle,
        }),
        h('button', {
          type: 'button',
          className: 'dsh-lb-library-file-name',
          title: entry.path,
          'aria-current': active ? 'true' : undefined,
          onClick: onPreview,
        },
        h('span', { className: 'dsh-lb-library-file-ext' }, asText(entry.extension).replace(/^\./, '').toUpperCase()),
        h('span', null, entry.name)))
    }

    function LibraryCollapse(props) {
      return h('div', { className: 'dsh-lb-library-collapse' + (props.open === true ? ' is-open' : '') },
        h('div', { className: 'dsh-lb-library-collapse-inner' }, props.children))
    }

    function LibraryChevron(props) {
      return h('span', {
        className: 'dsh-lb-library-chevron' + (props.open === true ? ' is-open' : ''),
        'aria-hidden': 'true',
      }, h(Glyph, { name: 'chevron', size: 12 }))
    }

    function LibraryDirectory(props) {
      const { t, directory, entries, selectedPaths, preview, open, limit, onMore, onToggle, onPreview, onToggleFile } = props
      const visible = entries.slice(0, limit)
      return h('div', { className: 'dsh-lb-library-directory' },
        h('button', {
          type: 'button',
          className: 'dsh-lb-library-directory-head',
          'aria-expanded': open ? 'true' : 'false',
          onClick: onToggle,
        },
        h(LibraryChevron, { open }),
        h('span', null, directory + ' · ' + entries.length)),
        h(LibraryCollapse, { open },
          visible.map((entry) => h(LibraryFileRow, {
            key: entry.path,
            t,
            entry,
            checked: selectedPaths.has(entry.path),
            active: preview !== null && preview.entry.path === entry.path,
            onToggle: () => onToggleFile(entry),
            onPreview: () => onPreview(entry),
          })),
          entries.length > limit
            ? h('button', {
                type: 'button',
                className: 'dsh-lb-course-mini dsh-lb-library-more',
                onClick: onMore,
              }, t('libraryShowMore', { count: entries.length - limit }))
            : null))
    }

    function CourseLibraryTab(props) {
      const { teacher, t, library, coverage, focusRequest, selectedFiles, onSelectionChange, onUseFiles, onRefresh, onOpenWorkspace, onFocusHandled, models } = props
      const roots = asArray(teacher.roots)
      const [query, setQuery] = useState('')
      const [preview, setPreview] = useState(null)
      const [previewState, setPreviewState] = useState({ status: 'idle', payload: null, error: '', objectUrl: null })
      const [materialPane, setMaterialPane] = useState('preview')
      const [previewPage, setPreviewPage] = useState(null)
      const [focusLocation, setFocusLocation] = useState('')
      const [sourceSummaries, setSourceSummaries] = useState({})
      const [overviewBusy, setOverviewBusy] = useState(false)
      const [overviewPhase, setOverviewPhase] = useState('')
      const [overviewJobId, setOverviewJobId] = useState('')
      const [overviewRev, setOverviewRev] = useState(0)
      const [overviewRevKnown, setOverviewRevKnown] = useState(false)
      const [overviewError, setOverviewError] = useState('')
      const [overviewRange, setOverviewRange] = useState('')
      const overviewModelOptions = generationModelOptions(models)
      const [overviewModel, setOverviewModel] = useState(() => readGenerationModelKey(defaultGenerationModelKey(models, overviewModelOptions)))
      const [expandedRoots, setExpandedRoots] = useState({})
      const [visibleCounts, setVisibleCounts] = useState({})
      const [expandedDirs, setExpandedDirs] = useState({})
      const [selectionError, setSelectionError] = useState('')
      const selectedPaths = useMemo(() => new Set(selectedFiles.map((file) => file.path)), [selectedFiles])

      useEffect(() => {
        if (preview === null) {
          setPreviewState({ status: 'idle', payload: null, error: '', objectUrl: null })
          return undefined
        }
        let cancelled = false
        let objectUrl = null
        setPreviewState({ status: 'loading', payload: null, error: '', objectUrl: null })
        const isPdf = asText(preview.entry.extension).toLowerCase() === '.pdf'
        const metadata = apiGet('/library/read', { root: preview.root.path, file: preview.entry.path })
        const bytes = isPdf ? apiBlob('/library/file', { root: preview.root.path, file: preview.entry.path }) : Promise.resolve(null)
        void Promise.all([metadata, bytes])
          .then(([payload, blob]) => {
            if (cancelled) return
            if (blob !== null) objectUrl = URL.createObjectURL(blob)
            setPreviewState({ status: 'ready', payload, error: '', objectUrl })
          })
          .catch((failure) => {
            if (!cancelled) setPreviewState({ status: 'error', payload: null, error: messageOf(failure), objectUrl: null })
          })
        return () => {
          cancelled = true
          if (objectUrl !== null) URL.revokeObjectURL(objectUrl)
        }
      }, [preview])

      useEffect(() => {
        let cancelled = false
        void apiGet('/source-overviews', { workspace: teacher.workspace })
          .then((payload) => {
            if (cancelled) return
            setSourceSummaries(payload === null || payload === undefined || payload.summaries === undefined ? {} : payload.summaries)
            setOverviewRev(payload !== null && payload !== undefined && Number.isInteger(payload.rev) ? payload.rev : 0)
            setOverviewRevKnown(true)
          })
          .catch(() => {
            if (!cancelled) setSourceSummaries({})
          })
        return () => {
          cancelled = true
        }
      }, [teacher.id])

      const toggleFile = (root, entry) => {
        setSelectionError('')
        const path = entry.path
        if (selectedPaths.has(path)) {
          onSelectionChange(selectedFiles.filter((file) => file.path !== path))
          return
        }
        if (selectedFiles.length >= 20) {
          setSelectionError(t('librarySelectionLimit', { count: 20 }))
          return
        }
        onSelectionChange(selectedFiles.concat([libraryRefOf(root, entry)]))
      }

      const referenceFile = (root, entry) => {
        const path = entry.path
        const next = selectedPaths.has(path)
          ? selectedFiles
          : (selectedFiles.length >= 20 ? null : selectedFiles.concat([libraryRefOf(root, entry)]))
        if (next === null) {
          setSelectionError(t('librarySelectionLimit', { count: 20 }))
          return
        }
        onSelectionChange(next)
        onUseFiles(next)
      }

      const queryText = query.trim().toLowerCase()
      const groups = roots.map((root) => {
        const state = library === null || library === undefined ? undefined : library[root.id]
        const entries = asArray(state === undefined ? [] : state.entries)
          .filter((entry) => queryText === '' || String(entry.name).toLowerCase().includes(queryText) || String(entry.relative).toLowerCase().includes(queryText))
        const directories = []
        for (const entry of entries) {
          const directory = libraryDirectoryOf(entry.relative)
          let group = directories.find((item) => item.directory === directory)
          if (group === undefined) {
            group = { directory, entries: [] }
            directories.push(group)
          }
          group.entries.push(entry)
        }
        directories.sort((left, right) => left.directory.localeCompare(right.directory))
        return { root, state, entries, directories }
      })

      useEffect(() => {
        setOverviewRange('')
      }, [preview === null ? '' : preview.entry.path])

      useEffect(() => {
        if (focusRequest === null || focusRequest === undefined || asText(focusRequest.path) === '') return
        for (const group of groups) {
          const entry = group.entries.find((item) => item.path === focusRequest.path)
          if (entry === undefined) continue
          setPreview({ root: group.root, entry })
          setMaterialPane('overview')
          setFocusLocation(asText(focusRequest.location))
          const pageMatch = /(?:第\s*|p\s*)(\d+)\s*页?/i.exec(asText(focusRequest.location))
          setPreviewPage(pageMatch === null ? null : Number(pageMatch[1]))
          setQuery('')
          setExpandedRoots((current) => Object.assign({}, current, { [group.root.id]: true }))
          const parts = asText(entry.relative).split('/').filter((part) => part !== '')
          parts.pop()
          if (parts.length > 0) {
            const key = group.root.id + ':' + parts.join('/')
            setExpandedDirs((current) => Object.assign({}, current, { [key]: true }))
          }
          if (typeof onFocusHandled === 'function') onFocusHandled()
          return
        }
      }, [focusRequest, library])

      const currentSourceSummary = preview === null
        ? null
        : Object.values(sourceSummaries).find((summary) => summary !== null && typeof summary === 'object'
          && (summary.path === preview.entry.path || summary.canonicalPath === preview.entry.path)) || null
      const waitFor = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
      const overviewJobKey = (path) => 'dsh-learning-source-overview-job:' + teacher.workspace + ':' + path
      const rememberOverviewJob = (path, id, range) => {
        try {
          window.localStorage.setItem(overviewJobKey(path), JSON.stringify({ id, range }))
        } catch (error) {
          // localStorage may be unavailable in sandboxed renderers.
        }
      }
      const forgetOverviewJob = (path) => {
        try {
          window.localStorage.removeItem(overviewJobKey(path))
        } catch (error) {
          // localStorage may be unavailable in sandboxed renderers.
        }
      }
      const saveSourceOverview = async (payload, path, range) => {
        const data = payload.data === undefined || payload.data === null ? {} : payload.data
        const saved = await apiSend('POST', '/source-overview/save', {
          workspace: teacher.workspace,
          path,
          title: data.title,
          summary: data.summary,
          sections: data.sections,
          examTips: data.examTips,
          model: payload.model,
          range,
          rev: overviewRevKnown ? overviewRev : undefined,
        })
        setSourceSummaries((current) => Object.assign({}, current, { [saved.summary.sourceId]: saved.summary }))
        setOverviewRev(Number.isInteger(saved.rev) ? saved.rev : overviewRev + 1)
        setOverviewRevKnown(true)
        setMaterialPane('overview')
      }
      const generateSourceOverview = async () => {
        if (preview === null || overviewBusy) return
        const path = preview.entry.path
        const range = /\.pdf$/i.test(path) && overviewRange.trim() !== '' ? overviewRange.trim() : '全文'
        setOverviewBusy(true)
        setOverviewError('')
        setOverviewPhase('queued')
        setOverviewJobId('')
        try {
          const selectedModel = overviewModelOptions.find((option) => option.key === overviewModel)
          const started = await apiSend('POST', '/generate/start', {
            workspace: teacher.workspace,
            kind: 'overview',
            sourcePaths: [path],
            title: preview.entry.name.replace(/\.[^.]+$/, ''),
            range,
            includeNotes: false,
            model: selectedModel === undefined
              ? null
              : { provider: selectedModel.provider, model: selectedModel.model },
          })
          let job = started.job
          setOverviewJobId(job.id)
          setOverviewPhase(job.phase)
          rememberOverviewJob(path, job.id, range)
          for (;;) {
            if (job.status === 'done') {
              await saveSourceOverview(job.result, path, range)
              forgetOverviewJob(path)
              setOverviewPhase('done')
              break
            }
            if (job.status === 'error') {
              forgetOverviewJob(path)
              throw new Error(job.error || t('generateFailedGeneric'))
            }
            if (job.status === 'cancelled') {
              forgetOverviewJob(path)
              setOverviewPhase('cancelled')
              break
            }
            await waitFor(1000)
            const payload = await apiGet('/generate/status', { workspace: teacher.workspace, id: job.id })
            job = payload.job
            setOverviewPhase(job.phase)
          }
        } catch (failure) {
          forgetOverviewJob(path)
          setOverviewError(messageOf(failure))
        } finally {
          setOverviewBusy(false)
          setOverviewJobId('')
        }
      }
      const cancelSourceOverview = async () => {
        if (overviewJobId === '') return
        try {
          await apiSend('POST', '/generate/cancel', { id: overviewJobId })
        } catch (error) {
          // The job may have finished between the click and the request.
        }
      }
      useEffect(() => {
        if (preview === null) return
        const path = preview.entry.path
        let saved = null
        try {
          const raw = window.localStorage.getItem(overviewJobKey(path))
          saved = raw === null ? null : JSON.parse(raw)
        } catch (error) {
          saved = null
        }
        if (saved === null || saved.id === undefined || saved.id === '') return
        let active = true
        setOverviewBusy(true)
        setOverviewJobId(saved.id)
        setOverviewPhase('queued')
        const resume = async () => {
          try {
            for (;;) {
              const payload = await apiGet('/generate/status', { workspace: teacher.workspace, id: saved.id })
              if (!active) return
              const job = payload.job
              setOverviewPhase(job.phase)
              if (job.status === 'done') {
                await saveSourceOverview(job.result, path, asText(saved.range) || '全文')
                forgetOverviewJob(path)
                break
              }
              if (job.status === 'error') {
                forgetOverviewJob(path)
                throw new Error(job.error || t('generateFailedGeneric'))
              }
              if (job.status === 'cancelled') {
                forgetOverviewJob(path)
                break
              }
              await waitFor(1000)
            }
          } catch (failure) {
            if (active) setOverviewError(messageOf(failure))
          } finally {
            if (active) {
              setOverviewBusy(false)
              setOverviewJobId('')
            }
          }
        }
        void resume()
        return () => {
          active = false
        }
      }, [preview === null ? '' : preview.entry.path])
      const deleteSourceOverview = async () => {
        if (preview === null || currentSourceSummary === null) return
        try {
          await apiSend('POST', '/source-overview/delete', {
            workspace: teacher.workspace,
            path: preview.entry.path,
            sourceId: currentSourceSummary.sourceId,
            rev: overviewRev,
          })
          setOverviewRev((value) => value + 1)
          setSourceSummaries((current) => {
            const next = Object.assign({}, current)
            delete next[currentSourceSummary.sourceId]
            return next
          })
        } catch (failure) {
          setOverviewError(messageOf(failure))
        }
      }
      const renderSourceOverview = () => {
        if (preview === null) return h('div', { className: 'dsh-lb-library-preview-empty' }, t('libraryOverviewHint'))
        const summary = currentSourceSummary
        const rangeDisabled = !/\.pdf$/i.test(preview.entry.path)
        const sourceCoverage = Object.values(coverage === null || coverage === undefined ? {} : coverage)
          .find((item) => item !== null && typeof item === 'object' && item.path === preview.entry.path) || null
        const stale = summary !== null && sourceCoverage !== null
          && asText(summary.version) !== '' && asText(sourceCoverage.version) !== ''
          && summary.version !== sourceCoverage.version
        return h('div', { className: 'dsh-lb-library-overview' },
          h('div', { className: 'dsh-lb-library-overview-head' },
            h('div', null,
              h('h4', null, preview.entry.name),
              h('p', { className: 'dsh-lb-library-preview-path' }, preview.root.name + ' / ' + preview.entry.relative)),
            h('div', { className: 'dsh-lb-library-overview-actions' },
              h(Button, { size: 'sm', disabled: overviewBusy, onClick: () => { void generateSourceOverview() } },
                t(overviewBusy ? 'libraryOverviewGenerating' : (summary === null ? 'libraryOverviewGenerate' : 'libraryOverviewRegenerate'))),
              overviewBusy && overviewJobId !== '' ? h(Button, { size: 'sm', onClick: () => { void cancelSourceOverview() } }, t('generateCancel')) : null,
              summary === null ? null : h(Button, { size: 'sm', onClick: () => { void deleteSourceOverview() } }, t('libraryOverviewDelete')))),
          focusLocation === '' ? null : h('p', { className: 'dsh-lb-library-focus-location' }, t('libraryFocusLocation', { location: focusLocation })),
          overviewModelOptions.length === 0
            ? null
            : h('label', { className: 'dsh-lb-library-overview-model' },
                h('span', null, t('generateModel')),
                h('select', {
                  value: overviewModel,
                  onChange: (event) => {
                    setOverviewModel(event.target.value)
                    rememberGenerationModelKey(event.target.value)
                  },
                }, overviewModelOptions.map((option) => h('option', { key: option.key, value: option.key }, option.label)))),
          h('label', { className: 'dsh-lb-library-overview-range' },
            h('span', null, t('libraryOverviewRange')),
            h('input', {
              value: rangeDisabled ? '' : overviewRange,
              disabled: rangeDisabled,
              placeholder: t(rangeDisabled ? 'libraryOverviewRangePdfOnly' : 'libraryOverviewRangeHint'),
              onChange: (event) => setOverviewRange(event.target.value),
            })),
          overviewBusy
            ? h('p', { className: 'dsh-lb-library-overview-meta' }, t('libraryOverviewPhase', {
                phase: t(({
                  queued: 'generatePhaseQueued',
                  reading: 'generatePhaseReading',
                  condensing: 'generatePhaseCondensing',
                  generating: 'generatePhaseGenerating',
                  parsing: 'generatePhaseParsing',
                })[overviewPhase] || 'generatePhaseGenerating'),
              }))
            : null,
          overviewError === '' ? null : h('p', { className: 'dsh-lb-generate-error' }, t('libraryOverviewFailed', { message: overviewError })),
          summary === null
            ? h('p', { className: 'dsh-lb-empty-hint' }, t('libraryOverviewEmpty'))
            : h(React.Fragment, null,
                h('div', { className: 'dsh-lb-library-overview-meta' },
                  asText(summary.model && summary.model.model) === '' ? '' : asText(summary.model.model) + ' · ',
                  asText(summary.range) === '' ? t('libraryOverviewFull') : summary.range,
                  asText(summary.at) === '' ? '' : ' · ' + (formatRelative(summary.at, t) || '')),
                sourceCoverage === null
                  ? null
                  : h('div', { className: 'dsh-lb-library-overview-coverage' },
                      t('libraryOverviewCoverage', {
                        explained: asArray(sourceCoverage.explained).length,
                        total: Number.isFinite(sourceCoverage.total) ? sourceCoverage.total : 0,
                        needs: asArray(sourceCoverage.needsReview).length,
                      })),
                stale ? h('div', { className: 'dsh-lb-library-overview-stale' }, t('libraryOverviewStale')) : null,
                asText(summary.summary) === '' ? null : h('p', { className: 'dsh-lb-overview-summary' }, summary.summary),
                asArray(summary.sections).map((section, index) => h('div', { key: index, className: 'dsh-lb-library-overview-section' },
                  h('h5', null, asText(section.heading)),
                  h('ul', null, asArray(section.points).map((point, pointIndex) => h('li', { key: pointIndex }, point))),
                  asArray(section.locations).length === 0
                    ? h('div', { className: 'dsh-lb-library-overview-locations is-missing' }, t('libraryOverviewUnlocated'))
                    : h('div', { className: 'dsh-lb-library-overview-locations' },
                      asArray(section.locations).map((location, locationIndex) => h('div', { key: locationIndex }, location))))),
                asArray(summary.examTips).length === 0 ? null : h('div', { className: 'dsh-lb-library-overview-tips' },
                  h('b', null, t('generateExamTips')),
                  h('ul', null, asArray(summary.examTips).map((tip, index) => h('li', { key: index }, tip))))))
      }
      const renderPreview = () => {
        if (preview === null) {
          return h('div', { className: 'dsh-lb-library-preview-empty' }, t('libraryPreviewHint'))
        }
        if (previewState.status === 'loading') {
          return h('p', { className: 'dsh-lb-empty-hint' }, t('libraryPreviewLoading'))
        }
        if (previewState.status === 'error') {
          return h('div', { className: 'dsh-lb-library-preview-error' },
            h('p', null, t('libraryPreviewFailed', { message: previewState.error })),
            h(Button, { size: 'sm', onClick: () => setPreview(Object.assign({}, preview)) }, t('libraryPreviewRetry')))
        }
        const payload = previewState.payload || {}
        const extension = asText(payload.extension).replace(/^\./, '').toUpperCase()
        const displayName = asText(payload.name) || preview.entry.name
        return h(React.Fragment, null,
          h('div', { className: 'dsh-lb-library-preview-head' },
            h('span', { className: 'dsh-lb-library-type' }, extension === '' ? t('libraryTypeFile') : extension),
            h('div', null, h('h4', null, displayName))),
          h('div', { className: 'dsh-lb-library-preview-meta' },
            h('span', null, formatBytes(payload.size)),
            h('span', null, formatLibraryTime(payload.mtime)),
            h('span', null, preview.root.name)),
          focusLocation === '' ? null : h('p', { className: 'dsh-lb-library-focus-location' }, t('libraryFocusLocation', { location: focusLocation })),
          payload.binary === true
            ? (previewState.objectUrl !== null
                ? h('div', { className: 'dsh-lb-library-pdf-wrap' },
                    h('iframe', {
                      className: 'dsh-lb-library-pdf',
                      src: previewState.objectUrl + (previewPage === null ? '' : '#page=' + previewPage),
                      title: asText(payload.name) || preview.entry.name,
                    }),
                    h('a', {
                      className: 'dsh-lb-library-pdf-open',
                      href: previewState.objectUrl,
                      target: '_blank',
                      rel: 'noreferrer',
                    }, t('libraryOpenPdf')))
                : h('p', { className: 'dsh-lb-library-binary' }, t('libraryBinaryHint')))
            : (extension === 'MD' || extension === 'MARKDOWN'
                ? h('div', { className: 'dsh-lb-library-excerpt dsh-lb-library-excerpt-md' },
                    h(MarkdownView, { text: asText(payload.excerpt) || t('libraryExcerptEmpty'), t }))
                : h('pre', { className: 'dsh-lb-library-excerpt' }, asText(payload.excerpt) || t('libraryExcerptEmpty'))),
          payload.truncated === true
            ? h('p', { className: 'dsh-lb-empty-hint' }, t('libraryExcerptTruncated'))
            : null,
          h('div', { className: 'dsh-lb-library-preview-actions' },
            h(Button, { size: 'sm', variant: 'primary', onClick: () => referenceFile(preview.root, preview.entry) }, t('libraryUseOne')),
            h(Button, { size: 'sm', glyph: 'folder', onClick: onOpenWorkspace }, t('actionLibrary'))))
      }

      return h('div', { className: 'dsh-lb-library-tab' },
        h('div', { className: 'dsh-lb-library-columns' },
          h('section', { className: 'dsh-lb-library-browser' },
            h('div', { className: 'dsh-lb-library-browser-head' },
              h('h3', null, t('blockLibrary')),
              h('span', null, t('librarySelectedCount', { count: selectedFiles.length }))),
            h('input', {
              className: 'dsh-lb-library-search',
              value: query,
              placeholder: t('librarySearchPlaceholder'),
              'aria-label': t('librarySearchPlaceholder'),
              onChange: (event) => setQuery(event.target.value),
            }),
            h('div', { className: 'dsh-lb-library-scroll', role: 'region', 'aria-label': t('blockLibrary') },
              roots.length === 0
                ? h('p', { className: 'dsh-lb-empty-hint' }, t('libraryNoRoots'))
                : groups.map((group) => {
                    const open = queryText !== '' || expandedRoots[group.root.id] === true
                    return h('section', { key: group.root.id, className: 'dsh-lb-library-root' },
                      h('div', { className: 'dsh-lb-library-root-head' },
                        h('button', {
                          type: 'button',
                          className: 'dsh-lb-library-root-toggle',
                          'aria-expanded': open ? 'true' : 'false',
                          onClick: () => setExpandedRoots((value) => Object.assign({}, value, { [group.root.id]: !open })),
                        },
                        h(LibraryChevron, { open }),
                        h('span', null, group.root.name)),
                        h('span', { className: 'dsh-lb-library-root-count' }, t('libraryRootCount', { count: group.entries.length })),
                        h(IconButton, { glyph: 'refresh', title: t('libraryRefresh'), onClick: () => onRefresh(teacher.id, group.root.id) })),
                      h(LibraryCollapse, { open },
                        group.state !== undefined && group.state.status === 'loading'
                          ? h('p', { className: 'dsh-lb-empty-hint' }, t('libraryLoading'))
                          : group.state !== undefined && group.state.status === 'error'
                            ? h('p', { className: 'dsh-lb-empty-hint' }, t('libraryError', { message: group.state.error === undefined ? '' : group.state.error }))
                            : group.entries.length === 0
                              ? h('p', { className: 'dsh-lb-empty-hint' }, queryText === '' ? t('libraryRootEmpty') : t('librarySearchEmpty'))
                              : group.directories.map((directory) => {
                                  if (directory.directory === '') {
                                    const rootKey = group.root.id + ':'
                                    const rootLimit = queryText !== '' ? directory.entries.length : (visibleCounts[rootKey] || 80)
                                    return h('div', { key: group.root.id + ':root', className: 'dsh-lb-library-root-files' },
                                      directory.entries.slice(0, rootLimit).map((entry) => h(LibraryFileRow, {
                                        key: entry.path,
                                        t,
                                        entry,
                                        checked: selectedPaths.has(entry.path),
                                        active: preview !== null && preview.entry.path === entry.path,
                                        onToggle: () => toggleFile(group.root, entry),
                                        onPreview: () => {
                                          setPreview({ root: group.root, entry })
                                          setFocusLocation('')
                                          setPreviewPage(null)
                                          setMaterialPane('overview')
                                        },
                                      })),
                                      directory.entries.length > rootLimit
                                        ? h('button', {
                                            type: 'button',
                                            className: 'dsh-lb-course-mini dsh-lb-library-more',
                                            onClick: () => setVisibleCounts((value) => Object.assign({}, value, { [rootKey]: rootLimit + 80 })),
                                          }, t('libraryShowMore', { count: directory.entries.length - rootLimit }))
                                        : null)
                                  }
                                  const directoryKey = group.root.id + ':' + directory.directory
                                  return h(LibraryDirectory, {
                                    key: directoryKey,
                                    t,
                                    directory: directory.directory,
                                    entries: directory.entries,
                                    selectedPaths,
                                    preview,
                                    open: queryText !== '' || expandedDirs[directoryKey] === true,
                                    limit: queryText !== '' ? directory.entries.length : (visibleCounts[directoryKey] || 80),
                                    onMore: () => setVisibleCounts((value) => Object.assign({}, value, { [directoryKey]: (visibleCounts[directoryKey] || 80) + 80 })),
                                    onToggle: () => setExpandedDirs((value) => Object.assign({}, value, { [directoryKey]: expandedDirs[directoryKey] !== true })),
                                    onPreview: (entry) => {
                                      setPreview({ root: group.root, entry })
                                      setFocusLocation('')
                                      setPreviewPage(null)
                                      setMaterialPane('overview')
                                    },
                                    onToggleFile: (entry) => toggleFile(group.root, entry),
                                  })
                                })))
                  })),
            h('div', { className: 'dsh-lb-library-footer' },
              h('span', { className: 'dsh-lb-library-footer-count' },
                selectionError === '' ? t('librarySelectedCount', { count: selectedFiles.length }) : selectionError),
              h('button', {
                type: 'button',
                className: 'dsh-lb-course-mini',
                disabled: selectedFiles.length === 0,
                onClick: () => onSelectionChange([]),
              }, t('libraryClear')),
              h(Button, {
                size: 'sm',
                variant: 'primary',
                disabled: selectedFiles.length === 0,
                onClick: () => onUseFiles(selectedFiles),
              }, t('libraryUseSelected')))),
          h('aside', { className: 'dsh-lb-library-preview' },
            h('div', { className: 'dsh-lb-library-preview-title', role: 'tablist', 'aria-label': t('libraryPreview') },
              h('button', {
                type: 'button',
                role: 'tab',
                'aria-selected': materialPane === 'preview' ? 'true' : 'false',
                className: 'dsh-lb-library-preview-tab' + (materialPane === 'preview' ? ' is-active' : ''),
                onClick: () => setMaterialPane('preview'),
              }, t('libraryPreview')),
              h('button', {
                type: 'button',
                role: 'tab',
                'aria-selected': materialPane === 'overview' ? 'true' : 'false',
                className: 'dsh-lb-library-preview-tab' + (materialPane === 'overview' ? ' is-active' : ''),
                onClick: () => setMaterialPane('overview'),
              }, t('libraryOverview'))),
            materialPane === 'overview' ? renderSourceOverview() : renderPreview())))
    }

    function chapterSessionCount(chapter) {
      const ids = new Set()
      for (const unit of asArray(chapter === null || chapter === undefined ? [] : chapter.units)) {
        for (const session of asArray(unit.sessions)) ids.add(session.id)
        if (unit.sessionId !== null && unit.sessionId !== undefined) ids.add(unit.sessionId)
      }
      return ids.size
    }

    function progressChapterRows(archive) {
      return asArray(archive.chapters).map((chapter) => {
        const points = chapterPointsOf(archive, chapter)
        const counts = {}
        for (const level of LEVELS) counts[level] = 0
        for (const point of points) counts[effectiveLevelOf(archive, point)] += 1
        const units = asArray(chapter.units)
        const active = units.some((unit) => isActiveUnit(unit))
        const mastered = points.length > 0 && points.every((point) => effectiveLevelOf(archive, point) === 'mastered')
        const status = active ? (units.some((unit) => unit.mode === 'review') ? 'review' : 'learning') : (mastered ? 'mastered' : 'not-started')
        let updatedAt = null
        for (const unit of units) {
          if (updatedAt === null || String(unit.updatedAt) > String(updatedAt)) updatedAt = unit.updatedAt
        }
        return { chapter, points, counts, sessions: chapterSessionCount(chapter), active, status, updatedAt }
      })
    }

    function ProgressNextStep(props) {
      const { teacher, archive, t, actions, setTab, onReview } = props
      const current = currentUnitOf(archive)
      const due = asArray(archive.cards).filter((card) => card.sched !== null && card.sched !== undefined && Number.isFinite(card.sched.due) && card.sched.due <= Date.now()).length
      const candidate = candidateChapterOf(archive)
      let kind = 'done'
      let title = t('progressNextDoneTitle')
      let detail = t('progressNextDoneDetail')
      let action = null
      if (current !== null) {
        kind = 'continue'
        title = t('progressNextContinueTitle', { chapter: current.chapter.title, unit: current.unit.title })
        detail = current.unit.breakpoint.trim() === ''
          ? ''
          : t('progressNextContinueBreakpoint', { text: current.unit.breakpoint.trim() })
        action = () => actions.continueChapter(teacher.id, current.chapter.id)
      } else if (due > 0) {
        kind = 'review'
        title = t('progressNextReviewTitle', { count: due })
        detail = t('progressNextReviewDetail')
        action = () => (typeof onReview === 'function' ? onReview(null) : setTab('review'))
      } else if (candidate !== null) {
        kind = 'start'
        title = t('progressNextStartTitle', { chapter: candidate.title })
        detail = t('progressNextStartDetail')
        action = () => actions.startChapter(teacher.id, candidate.id, 'main')
      }
      return h('section', { className: 'dsh-lb-progress-next dsh-lb-progress-next--' + kind },
        h('div', { className: 'dsh-lb-progress-next-icon', 'aria-hidden': 'true' }, kind === 'done' ? '✓' : '▶'),
        h('div', { className: 'dsh-lb-progress-next-text' },
          h('h3', null, title),
          detail === '' ? null : h('p', null, detail)),
        action === null
          ? null
          : h(Button, { variant: 'primary', size: 'sm', onClick: action },
              kind === 'review' ? t('progressNextReviewAction') : (kind === 'start' ? t('actionStart') : t('actionContinue'))))
    }

    function ProgressChapterList(props) {
      const { teacher, archive, t, actions, onReview } = props
      const rows = progressChapterRows(archive)
      return h('section', { className: 'dsh-lb-progress-panel dsh-lb-progress-chapters' },
        h('div', { className: 'dsh-lb-progress-panel-head' },
          h('h3', null, t('progressChapters')),
          h('span', null, String(rows.length))),
        rows.length === 0
          ? h('p', { className: 'dsh-lb-empty-hint' }, t('progressChapterEmpty'))
          : h('div', { className: 'dsh-lb-progress-chapter-list' }, rows.map((row) => {
              const total = row.points.length
              const label = masterySummary(archive, t)
              return h('div', { key: row.chapter.id, className: 'dsh-lb-progress-chapter' },
                h('div', { className: 'dsh-lb-progress-chapter-head' },
                  h('span', { className: 'dsh-lb-progress-chapter-title' }, row.chapter.title),
                  h(StatusChip, { status: row.status, t })),
                h('p', { className: 'dsh-lb-progress-chapter-meta' },
                  t('chapterPointCount', { count: total })
                  + ' · ' + t('progressSessionCount', { count: row.sessions })
                  + (row.updatedAt === null ? '' : ' · ' + (formatRelative(row.updatedAt, t) || ''))),
                h(Segments, {
                  counts: row.counts,
                  total,
                  accent: PROGRESS_ACCENT,
                  label,
                }),
                h('div', { className: 'dsh-lb-progress-legend' }, LEVELS.map((level, index) => h('span', {
                  key: 'legend-' + level,
                  className: 'dsh-lb-progress-legend-item',
                },
                h('i', {
                  className: 'dsh-lb-progress-legend-dot',
                  style: { background: PROGRESS_ACCENT, opacity: SEGMENT_OPACITY[index] },
                  'aria-hidden': 'true',
                }),
                h('span', null, t(LEVEL_KEY[level]) + ' ' + row.counts[level])))),
                h('div', { className: 'dsh-lb-progress-chapter-actions' },
                  row.active
                    ? h(Button, { size: 'sm', variant: 'primary', onClick: () => actions.continueChapter(teacher.id, row.chapter.id) }, t('actionContinue'))
                    : row.status === 'mastered'
                      ? h(Button, { size: 'sm', onClick: () => onReview(row.chapter.id) }, t('progressReview'))
                      : h(Button, { size: 'sm', onClick: () => actions.startChapter(teacher.id, row.chapter.id, 'main') }, t('actionStart'))))
            })))
    }

    function ProgressKnowledge(props) {
      const { teacher, archive, t, actions, onReview, updates, notes, onSync, weakActions, noteActions } = props
      const chapters = asArray(archive.chapters)
      const current = currentUnitOf(archive)
      const [chapterId, setChapterId] = useState(current === null ? (chapters[0] === undefined ? null : chapters[0].id) : current.chapter.id)
      const [section, setSection] = useState('knowledge')
      const [overlayChapterId, setOverlayChapterId] = useState(null)
      const selected = chapters.find((chapter) => chapter.id === chapterId) || chapters[0] || null
      const points = selected === null ? [] : chapterPointsOf(archive, selected)
      return h('section', { className: 'dsh-lb-progress-panel dsh-lb-progress-mastery' },
        h('div', { className: 'dsh-lb-progress-panel-head' },
          h('h3', null, t('progressKnowledgePanel')),
          chapters.length === 0
            ? null
            : h('select', {
                className: 'dsh-lb-progress-select',
                value: selected === null ? '' : selected.id,
                onChange: (event) => setChapterId(event.target.value),
                'aria-label': t('progressChapterSelect'),
              }, chapters.map((chapter) => h('option', { key: chapter.id, value: chapter.id }, chapter.title)))),
        h('div', { className: 'dsh-lb-progress-segments', role: 'tablist' },
          [['knowledge', 'progressKnowledge'], ['weak', 'progressWeak'], ['notes', 'progressNotes']].map((entry) => h('button', {
            key: entry[0],
            type: 'button',
            role: 'tab',
            'aria-selected': section === entry[0] ? 'true' : 'false',
            className: 'dsh-lb-progress-segment' + (section === entry[0] ? ' is-active' : ''),
            onClick: () => setSection(entry[0]),
          }, t(entry[1])))),
        section === 'knowledge'
          ? h('div', { className: 'dsh-lb-progress-knowledge-scroll' },
              points.length === 0
                ? h('p', { className: 'dsh-lb-empty-hint' }, t('knowledgeChapterEmpty'))
                : points.slice(0, 10).map((point) => {
                    const level = effectiveLevelOf(archive, point)
                    const cards = cardsOfPoint(archive, point).length
                    return h('div', { key: point.id, className: 'dsh-lb-progress-knowledge-row' },
                      h('span', { className: 'dsh-lb-progress-level level-' + level }, t(LEVEL_KEY[level])),
                      h('span', { className: 'dsh-lb-progress-knowledge-title' }, point.title),
                      h('span', { className: 'dsh-lb-progress-knowledge-meta' }, t('cardCount', { count: cards })),
                      h(Button, {
                        size: 'sm',
                        onClick: () => {
                          if (cards === 0) actions.startChapter(teacher.id, selected.id, 'main')
                          else onReview(selected.id)
                        },
                      }, cards === 0 ? t('actionStart') : t('progressReview')))
                  }),
              selected === null
                ? null
                : h('button', {
                    type: 'button',
                    className: 'dsh-lb-progress-more',
                    onClick: () => setOverlayChapterId(selected.id),
                  }, t('progressViewAll')))
          : section === 'weak'
            ? h('div', { className: 'dsh-lb-progress-embedded' },
                h(WeakBlock, {
                  teacher,
                  archive,
                  t,
                  updates,
                  onSync,
                  actions: weakActions,
                }))
            : h('div', { className: 'dsh-lb-progress-embedded' },
                h(NotesBlock, { teacher, archive, notes, t, actions: noteActions })),
        overlayChapterId === null
          ? null
          : h(KnowledgePanel, {
              teacher,
              archive,
              t,
              actions,
              initialChapterId: overlayChapterId,
              onClose: () => setOverlayChapterId(null),
            }))
    }

    function ProgressRecent(props) {
      const { archive, t, onReview } = props
      const runs = asArray(archive.reviewRuns).slice().sort((left, right) => String(right.finishedAt).localeCompare(String(left.finishedAt)))
      if (runs.length === 0) return null
      const chapterTitle = (id) => {
        const chapter = asArray(archive.chapters).find((item) => item.id === id)
        return chapter === undefined ? t('progressAllChapters') : chapter.title
      }
      const unitTitle = (id) => {
        const row = id === null || id === undefined ? null : findUnitIn(archive, id)
        return row === null ? '' : row.unit.title
      }
      const rows = runs.slice(0, 5).map((run) => {
        const rated = run.grades[1] + run.grades[2] + run.grades[3] + run.grades[4]
        const correct = run.grades[3] + run.grades[4]
        const percent = rated === 0 ? 0 : Math.round((correct / rated) * 100)
        const unit = unitTitle(run.unitId)
        return h('div', { key: run.id, className: 'dsh-lb-progress-recent-row' },
          h('span', { className: 'dsh-lb-progress-recent-main' },
            chapterTitle(run.chapterId) + (unit === '' ? '' : ' · ' + unit) + ' · ' + t('progressReviewRun')),
          h('span', { className: 'dsh-lb-progress-recent-meta' },
            t('progressReviewRunStats', { count: run.cardCount, correct, rated, percent })
            + ' · ' + (formatRelative(run.finishedAt, t) || '')),
          h(Button, { size: 'sm', onClick: () => onReview(run.chapterId) }, t('progressView')))
      })
      return h('section', { className: 'dsh-lb-progress-panel dsh-lb-progress-recent' },
        h('div', { className: 'dsh-lb-progress-panel-head' },
          h('h3', null, t('progressRecent')),
          h('span', null, String(rows.length))),
        rows)
    }

    function ProgressCoverage(props) {
      const { teacher, coverage, t, actions, onContinue, onOpenSource } = props
      const sources = Object.keys(coverage === null || coverage === undefined ? {} : coverage)
        .map((id) => coverage[id])
        .filter((source) => source !== null && typeof source === 'object')
        .slice(0, 6)
      return h('section', { className: 'dsh-lb-progress-panel dsh-lb-progress-coverage' },
        h('div', { className: 'dsh-lb-progress-panel-head' },
          h('h3', null, t('progressCoverage')),
          h('div', { className: 'dsh-lb-progress-panel-actions' },
            typeof onContinue === 'function'
              ? h('button', {
                  type: 'button',
                  className: 'dsh-lb-course-mini',
                  onClick: onContinue,
                }, t('coverageContinue'))
              : null,
            h('button', {
              type: 'button',
              className: 'dsh-lb-course-mini',
              onClick: () => actions.refreshCoverage(teacher.id),
            }, t('progressRefresh')))),
        sources.length === 0
          ? h('p', { className: 'dsh-lb-empty-hint' }, t('progressCoverageEmpty'))
          : h('div', { className: 'dsh-lb-progress-coverage-list' }, sources.map((source) => {
              const total = Number.isFinite(source.total) ? source.total : 0
              const explained = asArray(source.explained).length
              const needs = asArray(source.needsReview).length
              const percent = total === 0 ? 0 : Math.round((explained / total) * 100)
              const needsSet = new Set(asArray(source.needsReview))
              const explainedSet = new Set(asArray(source.explained))
              const nextBlock = asArray(source.blocks).find((block) => block !== null && typeof block === 'object' && needsSet.has(block.id))
                || asArray(source.blocks).find((block) => block !== null && typeof block === 'object' && !explainedSet.has(block.id))
              const nextLocation = nextBlock === undefined ? '' : asText(nextBlock.location)
              const needsLocations = asArray(source.blocks)
                .filter((block) => block !== null && typeof block === 'object' && needsSet.has(block.id))
                .map((block) => asText(block.location))
                .filter((location) => location !== '')
              return h('div', { key: source.sourceId, className: 'dsh-lb-progress-coverage-row' },
                h('span', { className: 'dsh-lb-progress-coverage-main' },
                  asText(source.title) || asText(source.path)),
                h('span', { className: 'dsh-lb-progress-coverage-meta' },
                  t('coverageStats', { explained, total, needs }) + ' · ' + percent + '%'),
                h('span', { className: 'dsh-lb-progress-coverage-bar', 'aria-hidden': 'true' },
                  h('i', { style: { width: percent + '%' } })),
                h('span', { className: 'dsh-lb-progress-coverage-next' },
                  nextLocation === '' ? t('coverageAllExplained') : t('coverageNext', { location: nextLocation }),
                  nextLocation !== '' && typeof onOpenSource === 'function'
                    ? h('button', {
                        type: 'button',
                        className: 'dsh-lb-course-mini',
                        onClick: () => onOpenSource(asText(source.path), nextLocation),
                      }, t('coverageOpenSource'))
                    : null),
                needs > 0
                  ? h('details', { className: 'dsh-lb-progress-coverage-needs' },
                      h('summary', null, t('coverageNeedsShow', { count: needs })),
                      needsLocations.length === 0
                        ? h('p', null, t('coverageNeedsEmpty'))
                        : needsLocations.slice(0, 12).map((location, index) => h('div', { key: index }, location)))
                  : null)
            })))
    }

    function ProgressEvidence(props) {
      const { teacher, evidence, t, actions } = props
      const rows = asArray(evidence)
        .slice()
        .sort((left, right) => String(right.at).localeCompare(String(left.at)))
        .slice(0, 6)
      const kindOf = (kind) => t(EVIDENCE_KIND_KEY[kind] || 'evidenceKindRecord')
      return h('section', { className: 'dsh-lb-progress-panel dsh-lb-progress-evidence' },
        h('div', { className: 'dsh-lb-progress-panel-head' },
          h('h3', null, t('progressEvidence')),
          h('button', {
            type: 'button',
            className: 'dsh-lb-course-mini',
            onClick: () => actions.refreshEvidence(teacher.id),
          }, t('progressRefresh'))),
        rows.length === 0
          ? h('p', { className: 'dsh-lb-empty-hint' }, t('progressEvidenceEmpty'))
          : h('div', { className: 'dsh-lb-progress-evidence-list' }, rows.map((record, index) => {
              const bits = [kindOf(record.kind)]
              if (record.kind === 'check') {
                bits.push(record.correct === true ? t('evidenceCorrect') : (record.correct === false ? t('evidenceWrong') : ''))
              }
              if (typeof record.assistance === 'string' && record.assistance !== 'none') bits.push(record.assistance)
              const points = asArray(record.pointTitles)
                .map((title) => asText(title).trim())
                .filter((title) => title !== '')
              return h('div', { key: record.id || index, className: 'dsh-lb-progress-evidence-row' },
                h('span', { className: 'dsh-lb-progress-evidence-main' },
                  (asText(record.unitTitle) || asText(record.unitId) || '')
                  + (bits.filter((bit) => bit !== '').length === 0 ? '' : ' · ' + bits.filter((bit) => bit !== '').join(' · '))
                  + (points.length === 0 ? '' : ' · ' + points.slice(0, 3).join('、') + (points.length > 3 ? '…' : ''))),
                h('span', { className: 'dsh-lb-progress-evidence-meta' },
                  (formatRelative(record.at, t) || '')
                  + (asText(record.note) === '' ? '' : ' · ' + asText(record.note).slice(0, 90))))
            })))
    }

    function ProgressTab(props) {
      const { teacher, archive, t, actions, setTab, onReview, updates, notes, evidence, coverage, onContinueCoverage, onOpenSource, onSync, weakActions, noteActions } = props
      const review = typeof onReview === 'function' ? onReview : () => setTab('review')
      return h('div', { className: 'dsh-lb-progress-dashboard' },
        h(ProgressNextStep, { teacher, archive, t, actions, setTab, onReview: review }),
        h('div', { className: 'dsh-lb-progress-main' },
          h(ProgressChapterList, {
            teacher,
            archive,
            t,
            actions,
            onReview: review,
          }),
          h(ProgressKnowledge, {
            teacher,
            archive,
            t,
            actions,
            updates,
            notes,
            onSync,
            weakActions,
            noteActions,
            onReview: review,
          })),
        h(ProgressRecent, {
          teacher,
          archive,
          t,
          actions,
          onReview: review,
        }),
        h(ProgressCoverage, {
          teacher,
          coverage,
          t,
          actions,
          onContinue: onContinueCoverage,
          onOpenSource,
        }),
        h('details', { className: 'dsh-lb-progress-audit' },
          h('summary', null, t('progressEvidenceAudit')),
          h(ProgressEvidence, {
            teacher,
            evidence,
            t,
            actions,
          })))
    }

    function QuizTab(props) {
      const { teacher, t, actions, onGenerate, refreshKey, chapterId, unitId, openConfirm } = props
      const [quizzes, setQuizzes] = useState([])
      const [runs, setRuns] = useState([])
      const [selected, setSelected] = useState(null)
      const [answers, setAnswers] = useState([])
      const [result, setResult] = useState(null)
      const [status, setStatus] = useState('loading')
      const [error, setError] = useState('')
      const [renaming, setRenaming] = useState(false)
      const [renameValue, setRenameValue] = useState('')
      const [renameError, setRenameError] = useState('')
      const [selfGrades, setSelfGrades] = useState({})
      const [selfBusy, setSelfBusy] = useState(null)
      const loadRuns = async () => {
        try {
          const payload = await apiGet('/quiz/runs', { workspace: teacher.workspace })
          setRuns(asArray(payload === null || payload === undefined ? [] : payload.runs))
        } catch (error) {
          setRuns([])
        }
      }
      const loadList = async () => {
        setStatus('loading')
        setError('')
        try {
          const payload = await apiGet('/quizzes', { workspace: teacher.workspace })
          const list = asArray(payload === null || payload === undefined ? [] : payload.quizzes)
          setQuizzes(list)
          await loadRuns()
          setStatus('idle')
        } catch (failure) {
          setStatus('error')
          setError(messageOf(failure))
        }
      }
      useEffect(() => {
        void loadList()
      }, [teacher.id, refreshKey])
      const openQuiz = async (file) => {
        if (file === '') return
        setStatus('loading')
        setError('')
        try {
          const payload = await apiGet('/quiz', { workspace: teacher.workspace, file })
          const quiz = payload.quiz === undefined || payload.quiz === null ? { title: '', questions: [] } : payload.quiz
          setSelected({ file, quiz })
          setAnswers(asArray(quiz.questions).map((question) => {
            const kind = asText(question.type)
            return kind === 'single_choice' || kind === 'choice' || kind === 'multiple_choice' || kind === 'multi_choice'
              ? []
              : (kind === 'fill_blank' || kind === 'blank' ? [] : '')
          }))
          setResult(null)
          setStatus('idle')
          setRenaming(false)
          setRenameError('')
          setSelfGrades({})
          setSelfBusy(null)
        } catch (failure) {
          setStatus('error')
          setError(messageOf(failure))
        }
      }
      const renameQuiz = async () => {
        if (selected === null || renameValue.trim() === '') return
        setRenameError('')
        try {
          const payload = await apiSend('POST', '/quiz/rename', {
            workspace: teacher.workspace,
            file: selected.file,
            title: renameValue.trim(),
          })
          setSelected({ file: selected.file, quiz: Object.assign({}, selected.quiz, { title: payload.title }) })
          setRenaming(false)
          await loadList()
        } catch (failure) {
          setRenameError(messageOf(failure))
        }
      }
      const selfGrade = async (index, correct) => {
        if (selected === null || selfBusy !== null) return
        setSelfBusy(index)
        setError('')
        try {
          await apiSend('POST', '/quiz/self-grade', {
            workspace: teacher.workspace,
            file: selected.file,
            index,
            correct,
            chapterId: chapterId === undefined ? '' : chapterId,
            unitId: unitId === undefined ? '' : unitId,
          })
          setSelfGrades((current) => Object.assign({}, current, { [index]: correct }))
          await loadList()
        } catch (failure) {
          setError(messageOf(failure))
        } finally {
          setSelfBusy(null)
        }
      }
      const deleteQuiz = () => {
        if (selected === null) return
        const run = async () => {
          try {
            await apiSend('POST', '/quiz/delete', { workspace: teacher.workspace, file: selected.file })
            setSelected(null)
            setResult(null)
            setStatus('loading')
            await loadList()
          } catch (failure) {
            setError(messageOf(failure))
          }
        }
        const title = selected.quiz.title === '' ? selected.file : selected.quiz.title
        if (typeof openConfirm === 'function') {
          openConfirm(t('quizDeleteTitle'), t('quizDeleteBody', { title }), run, t('confirmDelete'))
        } else {
          void run()
        }
      }
      const submit = async () => {
        if (selected === null || status === 'submitting') return
        setStatus('submitting')
        setError('')
        try {
          const payload = await apiSend('POST', '/quiz/submit', {
            workspace: teacher.workspace,
            file: selected.file,
            answers,
            chapterId: chapterId === undefined ? null : chapterId,
            unitId: unitId === undefined ? null : unitId,
          })
          setResult(payload)
          setStatus('idle')
          await loadRuns()
          void actions.refreshTeacher(teacher.id)
          if (payload.archiveUpdated === true) {
            actions.notify('noticeQuizArchiveUpdated', {
              weak: payload.weakAdded || 0,
              points: payload.pointsAdded || 0,
            })
          }
        } catch (failure) {
          setStatus('error')
          setError(messageOf(failure))
        }
      }
      const setChoice = (index, optionIndex, multi) => {
        setAnswers((current) => {
          const next = current.slice()
          const value = asArray(next[index])
          if (multi) {
            const position = value.indexOf(optionIndex)
            if (position === -1) value.push(optionIndex)
            else value.splice(position, 1)
          } else {
            value.length = 0
            value.push(optionIndex)
          }
          next[index] = value
          return next
        })
      }
      const setBlank = (index, blankIndex, value) => {
        setAnswers((current) => {
          const next = current.slice()
          const values = asArray(next[index]).slice()
          values[blankIndex] = value
          next[index] = values
          return next
        })
      }
      const setShort = (index, value) => {
        setAnswers((current) => {
          const next = current.slice()
          next[index] = value
          return next
        })
      }
      const questionResult = (index) => result === null ? null : asArray(result.results).find((item) => item.index === index) || null
      const questions = selected === null ? [] : asArray(selected.quiz.questions)
      return h('div', { className: 'dsh-lb-quiz-page' },
        h('div', { className: 'dsh-lb-quiz-head' },
          h('h2', null, t('courseTabQuiz')),
          h('div', { className: 'dsh-lb-quiz-actions' },
            h(Button, { size: 'sm', onClick: onGenerate }, t('quizGenerate')),
            h(Button, { size: 'sm', onClick: () => { void loadList() } }, t('quizRefresh')))),
        error === '' ? null : h('p', { className: 'dsh-lb-generate-error' }, t('quizLoadFailed', { message: error })),
        quizzes.length === 0
          ? h('div', { className: 'dsh-lb-quiz-empty' },
              h('p', { className: 'dsh-lb-empty-hint' }, t('quizEmpty')),
              h(Button, { variant: 'primary', onClick: onGenerate }, t('quizGenerate')))
          : h('div', { className: 'dsh-lb-quiz-layout' },
              h('aside', { className: 'dsh-lb-quiz-list' },
                h('label', { className: 'dsh-lb-quiz-select-label' },
                  h('span', null, t('quizSelect')),
                  h('select', {
                    value: selected === null ? '' : selected.file,
                    onChange: (event) => { void openQuiz(event.target.value) },
                  },
                    h('option', { value: '' }, '—'),
                    quizzes.map((quiz) => h('option', { key: quiz.file, value: quiz.file },
                      (quiz.title === '' ? quiz.file : quiz.title) + ' · ' + quiz.count + ' ' + t('generateQuizUnit')
                      + (quiz.createdAt === undefined ? '' : ' · ' + (formatRelative(quiz.createdAt, t) || '')))))),
                h('button', {
                  type: 'button',
                  className: 'dsh-lb-course-mini',
                  onClick: () => {
                    if (selected === null) return
                    downloadCsv('quiz-' + selected.file.replace(/^quiz-|\.json$/g, '') + '.csv', quizCsvRows(selected.quiz))
                  },
                }, t('quizExportCsv')),
                h('div', { className: 'dsh-lb-quiz-history' },
                  h('h3', null, t('quizHistory')),
                  runs.length === 0
                    ? h('p', { className: 'dsh-lb-empty-hint' }, t('quizHistoryEmpty'))
                    : runs.slice(0, 6).map((run) => h('div', { key: run.id, className: 'dsh-lb-quiz-history-row' },
                        h('span', { className: 'dsh-lb-quiz-history-main' }, asText(run.title) || asText(run.file)),
                        h('span', { className: 'dsh-lb-quiz-history-meta' },
                          t('quizScoreShort', { score: run.score, graded: run.graded, total: run.total })
                          + ' · ' + (formatRelative(run.at, t) || '')))))),
              h('section', { className: 'dsh-lb-quiz-main' },
                selected === null
                  ? h('p', { className: 'dsh-lb-empty-hint' }, t('quizNoSelection'))
                  : h(React.Fragment, null,
                      h('div', { className: 'dsh-lb-quiz-title-row' },
                        h('div', { className: 'dsh-lb-quiz-title' }, selected.quiz.title === '' ? selected.file : selected.quiz.title),
                        renaming
                          ? null
                          : h(React.Fragment, null,
                              h('button', {
                                type: 'button',
                                className: 'dsh-lb-course-mini',
                                onClick: () => {
                                  setRenaming(true)
                                  setRenameValue(selected.quiz.title === '' ? selected.file : selected.quiz.title)
                                },
                              }, t('quizRename')),
                              h('button', {
                                type: 'button',
                                className: 'dsh-lb-course-mini',
                                onClick: deleteQuiz,
                              }, t('quizDelete')))),
                      renaming
                        ? h('div', { className: 'dsh-lb-quiz-rename' },
                            h('input', {
                              className: 'dsh-lb-quiz-rename-input',
                              value: renameValue,
                              placeholder: t('quizRenamePlaceholder'),
                              onChange: (event) => setRenameValue(event.target.value),
                            }),
                            h(Button, { size: 'sm', disabled: renameValue.trim() === '', onClick: () => { void renameQuiz() } }, t('quizRenameSave')),
                            h(Button, { size: 'sm', onClick: () => setRenaming(false) }, t('quizRenameCancel')),
                            renameError === '' ? null : h('p', { className: 'dsh-lb-generate-error' }, t('quizRenameFailed', { message: renameError })))
                        : null,
                      h('ol', { className: 'dsh-lb-quiz-items' }, questions.map((question, index) => {
                        const kind = asText(question.type)
                        const choice = kind === 'single_choice' || kind === 'choice' || kind === 'multiple_choice' || kind === 'multi_choice'
                        const multi = kind === 'multiple_choice' || kind === 'multi_choice' || question.multi === true
                        const current = answers[index]
                        const outcome = questionResult(index)
                        return h('li', { key: index, className: 'dsh-lb-quiz-item' },
                          h('div', { className: 'dsh-lb-quiz-question' },
                            h('span', { className: 'dsh-lb-quiz-number' }, 'Q' + (index + 1)),
                            h('span', null, renderInlineMarkdown(asText(question.stem), 'quizpage' + index))),
                          choice
                            ? h('div', { className: 'dsh-lb-quiz-options' }, asArray(question.options).map((option, optionIndex) => {
                                const value = multi ? asArray(current) : asArray(current).slice(0, 1)
                                const on = value.indexOf(optionIndex) !== -1
                                return h('button', {
                                  key: optionIndex,
                                  type: 'button',
                                  disabled: result !== null,
                                  className: 'dsh-lb-quiz-option' + (on ? ' is-on' : ''),
                                  onClick: () => setChoice(index, optionIndex, multi),
                                }, renderInlineMarkdown(quizOptionText(option), 'quizopt' + index + '_' + optionIndex))
                              }))
                            : (kind === 'fill_blank' || kind === 'blank'
                                ? h('div', { className: 'dsh-lb-quiz-blanks' }, Array.from({ length: Math.max(1, Number(question.blanks) || 1) }, (unused, blankIndex) => h('input', {
                                    key: blankIndex,
                                    type: 'text',
                                    className: 'dsh-lb-quiz-blank',
                                    disabled: result !== null,
                                    value: asArray(current)[blankIndex] || '',
                                    placeholder: t('quizBlank', { index: blankIndex + 1 }),
                                    onChange: (event) => setBlank(index, blankIndex, event.target.value),
                                  })))
                                : h('textarea', {
                                    className: 'dsh-lb-quiz-short',
                                    rows: Math.max(2, Number(question.rows) || 3),
                                    disabled: result !== null,
                                    value: typeof current === 'string' ? current : '',
                                    placeholder: t('quizShortPlaceholder'),
                                    onChange: (event) => setShort(index, event.target.value),
                                  })),
                          outcome === null
                            ? null
                            : h('div', { className: 'dsh-lb-quiz-outcome' },
                                outcome.graded === true
                                  ? h('span', { className: outcome.correct === true ? 'is-correct' : 'is-wrong' },
                                      outcome.correct === true ? t('quizCorrect') : t('quizWrong')
                                      + (asArray(outcome.expected).length === 0 ? '' : ' · ' + t('quizExpected') + ' ' + quizExpectedText(question, outcome.expected)))
                                  : h('span', { className: 'is-ungraded' }, t('quizUngradedOne'))),
                          outcome !== null && asText(outcome.reference) !== ''
                            ? h('div', { className: 'dsh-lb-quiz-reference' }, t('quizReference') + '：' + asText(outcome.reference))
                            : null,
                          outcome !== null && outcome.graded === false
                            ? h('div', { className: 'dsh-lb-quiz-self' },
                                Object.prototype.hasOwnProperty.call(selfGrades, index)
                                  ? h('span', { className: selfGrades[index] ? 'is-correct' : 'is-wrong' },
                                      t(selfGrades[index] ? 'quizSelfRecordedMastered' : 'quizSelfRecordedReview'))
                                  : h(React.Fragment, null,
                                      h(Button, { size: 'sm', disabled: selfBusy !== null, onClick: () => { void selfGrade(index, true) } }, t('quizSelfMastered')),
                                      h(Button, { size: 'sm', disabled: selfBusy !== null, onClick: () => { void selfGrade(index, false) } }, t('quizSelfReview'))))
                            : null)
                      })),
                      result === null
                        ? h(Button, { variant: 'primary', disabled: status === 'submitting', onClick: submit }, t(status === 'submitting' ? 'quizSubmitting' : 'quizSubmit'))
                        : h('div', { className: 'dsh-lb-quiz-result' },
                            h('b', null, t('quizScore', { score: result.score, graded: result.graded, total: result.total })),
                            h('button', {
                              type: 'button',
                              className: 'dsh-lb-course-mini',
                              onClick: () => setResult(null),
                            }, t('quizRetry')))))))
    }

    function GenerateDialog(props) {
      const { teacher, t, onClose, onSaved, chapterId, unitId, initialKind, library, models } = props
      const [kind, setKind] = useState(initialKind === undefined ? 'cards' : initialKind)
      const modelOptions = generationModelOptions(models)
      const [modelRoute, setModelRoute] = useState(() => readGenerationModelKey(defaultGenerationModelKey(models, modelOptions)))
      const readPrice = (key) => {
        try {
          return typeof window !== 'undefined' && window.localStorage !== undefined ? (window.localStorage.getItem(key) || '') : ''
        } catch (error) {
          return ''
        }
      }
      const [priceIn, setPriceIn] = useState(() => readPrice('dsh-learning-generate-price-in'))
      const [priceOut, setPriceOut] = useState(() => readPrice('dsh-learning-generate-price-out'))
      const [quizTitle, setQuizTitle] = useState('')
      const setPrice = (setter, key, value) => {
        setter(value)
        try {
          if (typeof window !== 'undefined' && window.localStorage !== undefined) {
            if (value === '') window.localStorage.removeItem(key)
            else window.localStorage.setItem(key, value)
          }
        } catch (error) {
          // Price persistence is optional.
        }
      }
      const [sourceText, setSourceText] = useState('')
      const [pickedPaths, setPickedPaths] = useState([])
      const [status, setStatus] = useState('idle')
      const [elapsed, setElapsed] = useState(0)
      const [jobId, setJobId] = useState('')
      const [jobPhase, setJobPhase] = useState('')
      const [jobStartedAt, setJobStartedAt] = useState(0)
      const [error, setError] = useState('')
      const [result, setResult] = useState(null)
      const [saved, setSaved] = useState('')
      const [treeQuery, setTreeQuery] = useState('')
      const storageKey = 'dsh-learning-generate-job:' + teacher.workspace
      const libraryGroups = asArray(teacher.roots).map((root) => {
        const entries = asArray(library === null || library === undefined || library[root.id] === undefined
          ? []
          : library[root.id].entries)
          .filter((entry) => /\.(md|markdown|txt|pdf|docx|pptx|doc|ppt)$/i.test(asText(entry.extension) || asText(entry.name)))
          .filter((entry) => asText(entry.path) !== '')
        /* @generated:library-tree:start */
    /**
     * Build the doc-symbol-style tree used by the generation picker.
     * Source of truth for the generated block in client.js.
     */
    
    function buildLibraryTree(entries, rootName) {
      const tree = { name: rootName, path: rootName, dirs: new Map(), files: [] }
      for (const entry of entries) {
        const parts = String(entry.relative || '').split('/').filter((part) => part !== '')
        const fileName = parts.pop()
        if (fileName === undefined) continue
        let node = tree
        let nodePath = tree.path
        for (const part of parts) {
          if (!node.dirs.has(part)) {
            node.dirs.set(part, { name: part, path: nodePath + ' / ' + part, dirs: new Map(), files: [] })
          }
          node = node.dirs.get(part)
          nodePath = node.path
        }
        node.files.push(Object.assign({}, entry, { name: entry.name || fileName }))
      }
      return tree
    }
    /* @generated:library-tree:end */
        const tree = buildLibraryTree(entries, asText(root.name))
        return { root, tree, total: entries.length }
      }).filter((group) => group.total > 0)
      const countTreeNode = (node) => node.files.length + Array.from(node.dirs.values()).reduce((sum, child) => sum + countTreeNode(child), 0)
      const treeQueryText = treeQuery.trim().toLowerCase()
      const matchesNode = (node) => treeQueryText === ''
        || node.name.toLowerCase().includes(treeQueryText)
        || node.path.toLowerCase().includes(treeQueryText)
      const matchesFile = (entry) => treeQueryText === ''
        || asText(entry.name).toLowerCase().includes(treeQueryText)
        || asText(entry.path).toLowerCase().includes(treeQueryText)
      const pickedSet = new Set(pickedPaths)
      const togglePicked = (path) => {
        setPickedPaths((current) => current.indexOf(path) === -1 ? current.concat([path]) : current.filter((item) => item !== path))
      }
      const treeFile = (entry) => h('label', {
        key: entry.path,
        className: 'dsh-lb-generate-tree-file' + (pickedSet.has(entry.path) ? ' is-picked' : ''),
      },
      h('input', {
        type: 'checkbox',
        checked: pickedSet.has(entry.path),
        onChange: () => togglePicked(entry.path),
      }),
      h('span', null, entry.name))
      const treeNode = (node, depth, key, inheritedMatch) => {
        const nodeMatch = inheritedMatch === true || matchesNode(node)
        const files = node.files.filter((entry) => nodeMatch || matchesFile(entry))
        const children = Array.from(node.dirs.values())
          .map((child) => treeNode(child, depth + 1, key + '/' + child.name, nodeMatch))
          .filter((child) => child !== null)
        if (treeQueryText !== '' && !nodeMatch && files.length === 0 && children.length === 0) return null
        if (depth === 0 && files.length === 0 && children.length === 0) return null
        if (depth === 0) {
          return h('div', { key, className: 'dsh-lb-generate-tree-root' },
            h('div', { className: 'dsh-lb-generate-tree-root-head', title: node.path }, node.name + ' · ' + countTreeNode(node)),
            children,
            files.map(treeFile))
        }
        return h('details', {
          key,
          className: 'dsh-lb-generate-tree-node',
          style: { marginLeft: (depth * 14) + 'px' },
        },
        h('summary', { title: node.path }, node.name + ' · ' + (node.files.length + Array.from(node.dirs.values()).reduce((sum, child) => sum + countTreeNode(child), 0))),
        children,
        files.map(treeFile))
      }
      const clearStoredJob = () => {
        try {
          if (typeof window !== 'undefined' && window.localStorage !== undefined) window.localStorage.removeItem(storageKey)
        } catch (error) {
          // localStorage may be unavailable in sandboxed renderers.
        }
      }
      const applyJob = (job) => {
        if (job === null || job === undefined) return
        setJobId(job.id)
        setJobPhase(job.phase || '')
        if (job.status === 'done') {
          setResult(job.result)
          setStatus('idle')
          setJobStartedAt(0)
          clearStoredJob()
          return
        }
        if (job.status === 'error') {
          setStatus('error')
          setError(job.error || t('generateFailedGeneric'))
          setJobStartedAt(0)
          clearStoredJob()
          return
        }
        if (job.status === 'cancelled') {
          setStatus('idle')
          setResult(null)
          setJobPhase('')
          setJobStartedAt(0)
          clearStoredJob()
          return
        }
        setStatus('loading')
        setJobStartedAt(Date.parse(job.createdAt) || Date.now())
      }
      useEffect(() => {
        let savedId = ''
        try {
          if (typeof window !== 'undefined' && window.localStorage !== undefined) savedId = window.localStorage.getItem(storageKey) || ''
        } catch (error) {
          savedId = ''
        }
        if (savedId === '') return undefined
        let cancelled = false
        void apiGet('/generate/status', { workspace: teacher.workspace, id: savedId })
          .then((payload) => {
            if (!cancelled) applyJob(payload.job)
          })
          .catch(() => {
            if (!cancelled) clearStoredJob()
          })
        return () => {
          cancelled = true
        }
      }, [storageKey])
      useEffect(() => {
        if (status !== 'loading' || jobId === '') return undefined
        let cancelled = false
        const tick = () => {
          void apiGet('/generate/status', { workspace: teacher.workspace, id: jobId })
            .then((payload) => {
              if (!cancelled) applyJob(payload.job)
            })
            .catch((failure) => {
              if (cancelled) return
              setStatus('error')
              setError(messageOf(failure))
              clearStoredJob()
            })
        }
        void tick()
        const timer = setInterval(tick, 1000)
        return () => {
          cancelled = true
          clearInterval(timer)
        }
      }, [status, jobId, storageKey])
      useEffect(() => {
        if (status !== 'loading') return undefined
        const started = jobStartedAt === 0 ? Date.now() : jobStartedAt
        setElapsed(Math.max(0, Math.floor((Date.now() - started) / 1000)))
        const timer = setInterval(() => setElapsed(Math.max(0, Math.floor((Date.now() - started) / 1000))), 500)
        return () => clearInterval(timer)
      }, [status, jobStartedAt])
      const close = () => {
        if (status === 'loading') {
          if (typeof window !== 'undefined' && typeof window.confirm === 'function'
            && !window.confirm(t('generateCloseRunning'))) return
          onClose()
          return
        }
        if (result !== null && saved === '' && typeof window !== 'undefined' && typeof window.confirm === 'function'
          && !window.confirm(t('generateCloseUnsaved'))) return
        onClose()
      }
      const run = async () => {
        if (status === 'loading') return
        setStatus('loading')
        setError('')
        setResult(null)
        setSaved('')
        setJobId('')
        setJobPhase('queued')
        setJobStartedAt(Date.now())
        const manualPaths = sourceText.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== '')
        const sourcePaths = Array.from(new Set(pickedPaths.concat(manualPaths)))
        try {
          const payload = await apiSend('POST', '/generate/start', {
            workspace: teacher.workspace,
            kind,
            chapterId: chapterId === undefined ? null : chapterId,
            unitId: unitId === undefined ? null : unitId,
            model: (() => {
              const chosen = modelOptions.find((option) => option.key === modelRoute)
              return chosen === undefined ? null : { provider: chosen.provider, model: chosen.model }
            })(),
            title: kind === 'quiz' ? quizTitle.trim() : '',
            sourcePaths,
          })
          const job = payload.job
          setJobId(job.id)
          setJobPhase(job.phase)
          setJobStartedAt(Date.parse(job.createdAt) || Date.now())
          try {
            if (typeof window !== 'undefined' && window.localStorage !== undefined) window.localStorage.setItem(storageKey, job.id)
          } catch (error) {
            // The in-memory job still works without persistence.
          }
        } catch (failure) {
          setStatus('error')
          setError(messageOf(failure))
        }
      }
      const cancelJob = async () => {
        if (jobId === '') return
        try {
          await apiSend('POST', '/generate/cancel', { id: jobId })
        } catch (error) {
          // The job may already have completed; the next status poll settles it.
        }
        setStatus('idle')
        setResult(null)
        setSaved('')
        setJobId('')
        setJobPhase('')
        setJobStartedAt(0)
        clearStoredJob()
      }
      const save = async () => {
        if (result === null || status === 'saving') return
        setStatus('saving')
        setError('')
        try {
          const payload = await apiSend('POST', '/generate/save', {
            workspace: teacher.workspace,
            kind: result.kind,
            data: result.data,
            chapterId: chapterId === undefined ? null : chapterId,
            unitId: unitId === undefined ? null : unitId,
          })
          setSaved(payload.file)
          setStatus('idle')
          setJobId('')
          setJobPhase('')
          setJobStartedAt(0)
          clearStoredJob()
          onSaved(result.kind)
        } catch (failure) {
          setStatus('error')
          setError(messageOf(failure))
        }
      }
      const exportCsv = () => {
        if (result === null) return
        if (kind === 'cards') {
          downloadCsv('generated-cards.csv', cardsCsvRows(result.data.cards))
        } else if (kind === 'quiz') {
          downloadCsv('generated-quiz.csv', quizCsvRows(result.data))
        }
      }
      const shown = result === null ? null : (result.preview === undefined ? result.data : result.preview)
      const count = shown === null
        ? 0
        : (kind === 'cards'
            ? asArray(shown.cards).length
            : (kind === 'quiz' ? asArray(shown.questions).length : asArray(shown.sections).length))
      const phaseKeys = {
        queued: 'generatePhaseQueued',
        reading: 'generatePhaseReading',
        condensing: 'generatePhaseCondensing',
        generating: 'generatePhaseGenerating',
        parsing: 'generatePhaseParsing',
        done: 'generatePhaseDone',
      }
      const phaseLabel = t(phaseKeys[jobPhase] || 'generatePhaseGenerating')
      const usage = result === null || result.usage === null || result.usage === undefined ? null : result.usage
      const numericPrice = (value) => {
        const number = Number(value)
        return Number.isFinite(number) && number >= 0 ? number : 0
      }
      const estimatedCost = usage === null
        ? null
        : ((Number(usage.inputTokens || 0) * numericPrice(priceIn) + Number(usage.outputTokens || 0) * numericPrice(priceOut)) / 1000000)
      const typeLabel = (type) => {
        const map = {
          single_choice: 'generateTypeSingle',
          choice: 'generateTypeChoice',
          multiple_choice: 'generateTypeMulti',
          multi_choice: 'generateTypeMulti',
          fill_blank: 'generateTypeFill',
          blank: 'generateTypeFill',
          short_answer: 'generateTypeShort',
          basic: 'generateTypeBasic',
          cloze: 'generateTypeCloze',
        }
        return t(map[type] || 'generateTypeShort')
      }
      const previewNode = shown === null
        ? null
        : kind === 'quiz'
          ? h('div', { className: 'dsh-lb-generate-structured' },
              h('div', { className: 'dsh-lb-generate-structured-title' }, asText(shown.title) || t('generateKindQuiz')),
              asArray(shown.questions).map((question, index) => h('div', { key: index, className: 'dsh-lb-generate-question' },
                h('div', { className: 'dsh-lb-generate-question-head' },
                  h('b', null, 'Q' + (index + 1)),
                  h('span', null, typeLabel(asText(question.type)))),
                h('div', { className: 'dsh-lb-generate-question-stem' }, renderInlineMarkdown(asText(question.stem), 'genq' + index)),
                asArray(question.options).length === 0
                  ? null
                  : h('div', { className: 'dsh-lb-generate-options' }, asArray(question.options).map((option, optionIndex) => h('div', {
                      key: optionIndex,
                      className: 'dsh-lb-generate-option',
                    }, String.fromCharCode(65 + optionIndex) + '. ' + quizOptionText(option)))),
                asArray(question.options).length === 0
                  ? h('div', { className: 'dsh-lb-generate-question-meta' },
                      question.blanks === undefined ? '' : t('generateBlankCount', { count: question.blanks }),
                      question.rows === undefined ? '' : ' · ' + t('generateRowsCount', { count: question.rows }))
                  : null)),
              h('p', { className: 'dsh-lb-generate-answer-hint' }, t('generateAnswerHidden')))
          : h('div', { className: 'dsh-lb-generate-structured' },
                asArray(shown.cards).map((card, index) => h('div', { key: index, className: 'dsh-lb-generate-card' },
                  h('div', { className: 'dsh-lb-generate-question-head' },
                    h('b', null, '#' + (index + 1)),
                    h('span', null, typeLabel(asText(card.type)))),
                  asText(card.front) === '' ? null : h('div', { className: 'dsh-lb-generate-card-line' },
                    h('b', null, t('generateCardFront') + '：'), renderInlineMarkdown(asText(card.front), 'gencf' + index)),
                  asText(card.back) === '' ? null : h('div', { className: 'dsh-lb-generate-card-line' },
                    h('b', null, t('generateCardBack') + '：'), renderInlineMarkdown(asText(card.back), 'gencb' + index)),
                  asText(card.cloze) === '' ? null : h('div', { className: 'dsh-lb-generate-card-line' },
                    h('b', null, t('generateCardCloze') + '：'), renderInlineMarkdown(asText(card.cloze), 'gencc' + index)),
                  asArray(card.options).length === 0 ? null : h('div', { className: 'dsh-lb-generate-options' },
                    asArray(card.options).map((option, optionIndex) => h('div', {
                      key: optionIndex,
                      className: 'dsh-lb-generate-option',
                    }, String.fromCharCode(65 + optionIndex) + '. ' + quizOptionText(option)))),
                  asText(card.pointTitle) === '' ? null : h('div', { className: 'dsh-lb-generate-question-meta' }, card.pointTitle))))
      return h(Dialog, { t, title: t('generateTitle'), onClose: close, plain: true },
        h('div', { className: 'dsh-lb-generate' },
          h('p', { className: 'dsh-lb-generate-hint' }, t('generateHint')),
          h('div', { className: 'dsh-lb-generate-kinds' },
            [['cards', 'generateKindCards'], ['quiz', 'generateKindQuiz']].map((entry) => h('button', {
              key: entry[0],
              type: 'button',
              className: 'dsh-lb-generate-kind' + (kind === entry[0] ? ' is-active' : ''),
              onClick: () => {
                setKind(entry[0])
                setResult(null)
                setSaved('')
                setError('')
              },
            }, t(entry[1])))),
          modelOptions.length === 0
            ? null
            : h('label', { className: 'dsh-lb-generate-field' },
                h('span', null, t('generateModel')),
                h('select', {
                  className: 'dsh-lb-generate-model',
                  value: modelRoute,
                  onChange: (event) => {
                    setModelRoute(event.target.value)
                    rememberGenerationModelKey(event.target.value)
                  },
                }, modelOptions.map((option) => h('option', { key: option.key, value: option.key }, option.label)))),
          h('div', { className: 'dsh-lb-generate-prices' },
            h('label', { className: 'dsh-lb-generate-price' },
              h('span', null, t('generatePriceInput')),
              h('input', {
                type: 'number',
                min: '0',
                step: '0.01',
                value: priceIn,
                onChange: (event) => setPrice(setPriceIn, 'dsh-learning-generate-price-in', event.target.value),
              })),
            h('label', { className: 'dsh-lb-generate-price' },
              h('span', null, t('generatePriceOutput')),
              h('input', {
                type: 'number',
                min: '0',
                step: '0.01',
                value: priceOut,
                onChange: (event) => setPrice(setPriceOut, 'dsh-learning-generate-price-out', event.target.value),
              })),
            h('span', { className: 'dsh-lb-generate-price-hint' }, t('generatePriceHint'))),
          kind === 'quiz'
            ? h('label', { className: 'dsh-lb-generate-field' },
                h('span', null, t('generateQuizTitle')),
                h('input', {
                  className: 'dsh-lb-generate-title',
                  value: quizTitle,
                  placeholder: t('generateQuizTitleHint'),
                  onChange: (event) => setQuizTitle(event.target.value),
                }))
            : null,
          h('label', { className: 'dsh-lb-generate-field' },
            h('span', null, t('generateSources')),
            h('textarea', {
              rows: 3,
              value: sourceText,
              placeholder: t('generateSourcesHint'),
              onChange: (event) => setSourceText(event.target.value),
            })),
          libraryGroups.length === 0
            ? h('p', { className: 'dsh-lb-empty-hint' }, t('generateNoLibraryFiles'))
            : h('div', { className: 'dsh-lb-generate-picker' },
                h('div', { className: 'dsh-lb-generate-picker-head' },
                  h('span', { className: 'dsh-lb-generate-picker-label' }, t('generatePickFromLibrary')),
                  h('span', { className: 'dsh-lb-generate-picked' }, t('generatePickedCount', { count: pickedPaths.length })),
                  h('input', {
                    className: 'dsh-lb-generate-tree-search',
                    value: treeQuery,
                    placeholder: t('generateTreeSearch'),
                    onChange: (event) => setTreeQuery(event.target.value),
                  }),
                  h(Button, {
                    size: 'sm',
                    onClick: () => {
                      setPickedPaths([])
                      setSourceText('')
                    },
                  }, t('generateClearPaths'))),
                (() => {
                  const nodes = libraryGroups.map((group) => treeNode(group.tree, 0, 'root:' + group.root.id)).filter((node) => node !== null)
                  return nodes.length === 0
                    ? h('p', { className: 'dsh-lb-empty-hint' }, t('generateTreeNoMatch'))
                    : h('div', { className: 'dsh-lb-generate-tree' }, nodes)
                })()),
          error === '' ? null : h('p', { className: 'dsh-lb-generate-error' }, t('generateFailed', { message: error })),
          h('div', { className: 'dsh-lb-generate-actions' },
            h(Button, { variant: 'primary', disabled: status === 'loading', onClick: run }, t(status === 'loading' ? 'generateRunning' : 'generateRun')),
            status === 'loading' ? h(Button, { onClick: cancelJob }, t('generateCancel')) : null,
            result === null ? null : h(Button, { disabled: status === 'saving', onClick: save }, t(saved === '' ? 'generateSave' : 'generateSaved')),
            result === null || kind === 'overview' ? null : h(Button, { onClick: exportCsv }, t('generateCsv')),
            saved === '' ? null : h('span', { className: 'dsh-lb-generate-saved' }, saved)),
          status === 'loading'
            ? h('p', { className: 'dsh-lb-generate-progress' }, t('generateProgress', { seconds: elapsed, phase: phaseLabel }))
            : (status === 'saving' ? h('p', { className: 'dsh-lb-generate-progress' }, t('generateSaving')) : null),
          result === null
            ? h('p', { className: 'dsh-lb-empty-hint' }, t('generateEmpty'))
            : h('div', { className: 'dsh-lb-generate-preview' },
                h('div', { className: 'dsh-lb-generate-preview-head' },
                  h('b', null, t('generatePreview')),
                  h('span', null, count + ' ' + (kind === 'cards' ? t('generateCardsUnit') : (kind === 'quiz' ? t('generateQuizUnit') : t('generateSectionUnit')))),
                  result !== null && result.usage !== null && result.usage !== undefined
                    ? h('span', null, t('generateUsage', {
                        input: result.usage.inputTokens === undefined ? '?' : result.usage.inputTokens,
                        output: result.usage.outputTokens === undefined ? '?' : result.usage.outputTokens,
                      }))
                    : null,
                  estimatedCost !== null && estimatedCost > 0
                    ? h('span', null, t('generateCost', { cost: estimatedCost.toFixed(4) }))
                    : null),
                previewNode,
                h('details', { className: 'dsh-lb-generate-raw' },
                  h('summary', null, t('generateRawJson')),
                  h('pre', null, JSON.stringify(shown, null, 2))))))
    }

    function CourseWorkspace(props) {
      const {
        teacher, persona, archive, info, notes, library, updates, evidence, coverage, models,
        t, actions, tab, setTab, onBack, setDialog, openConfirm,
        noticeNode, classroom,
      } = props
      const currentChapter = currentUnitOf(archive)
      const [studyNew, setStudyNew] = useState(false)
      const [studyChapterId, setStudyChapterId] = useState(currentChapter === null ? null : currentChapter.chapter.id)
      const [studyMode, setStudyMode] = useState('main')
      const [studyFiles, setStudyFiles] = useState([])
      const [studyRange, setStudyRange] = useState('')
      const [chaptersOpen, setChaptersOpen] = useState(false)
      const [reviewCardsOpen, setReviewCardsOpen] = useState(false)
      const [reviewChapterId, setReviewChapterId] = useState(null)
      const [generateOpen, setGenerateOpen] = useState(false)
      const [generateInitialKind, setGenerateInitialKind] = useState('cards')
      const [quizRefresh, setQuizRefresh] = useState(0)
      const [libraryFocus, setLibraryFocus] = useState(null)
      const chapters = asArray(archive.chapters)
      const activeStudyChapterId = chapters.some((chapter) => chapter.id === studyChapterId)
        ? studyChapterId
        : (chapters.length === 0 ? null : chapters[0].id)
      const activeStudyChapter = activeStudyChapterId === null ? null : findChapterIn(archive, activeStudyChapterId)
      const activeStudyUnit = activeStudyChapter === null ? null : primaryUnitOf(activeStudyChapter)
      const activeSessionId = activeStudyUnit === null || activeStudyUnit.sessionId === undefined ? null : activeStudyUnit.sessionId
      const startOrContinueStudy = () => {
        if (activeStudyChapterId === null) return
        if (activeSessionId !== null) {
          void actions.continueUnit(teacher.id, activeStudyUnit.id)
          return
        }
        void actions.startChapter(teacher.id, activeStudyChapterId, 'main')
      }
      const createStudySession = () => {
        if (activeStudyChapterId === null) return
        const files = studyFiles.slice()
        setStudyFiles([])
        setStudyNew(false)
        void actions.newSessionForChapter(teacher.id, activeStudyChapterId, files, studyMode, studyRange)
          .catch((error) => console.error('learning: new session action failed', error))
      }
      const confirmDeleteSession = (teacherId, unitId, sessionId) => {
        openConfirm(
          t('confirmDeleteSessionTitle'),
          t('confirmDeleteSessionBody'),
          () => actions.deleteSession(teacherId, unitId, sessionId),
          t('formDelete'),
        )
      }
      const tabs = [
        ['library', 'courseTabLibrary'],
        ['study', 'courseTabStudy'],
        ['review', 'courseTabReview'],
        ['quiz', 'courseTabQuiz'],
        ['progress', 'courseTabProgress'],
      ]
      const studyActions = {
        openChapterDialog: (chapterId) => {
          setChaptersOpen(false)
          setDialog({ kind: 'chapter', chapterId: chapterId === undefined ? null : chapterId })
        },
        openUnitDialog: (chapterId, unitId) => {
          setChaptersOpen(false)
          setDialog({ kind: 'unit', chapterId, unitId: unitId === undefined ? null : unitId })
        },
        continueUnit: (teacherId, unitId) => {
          setChaptersOpen(false)
          return actions.continueUnit(teacherId, unitId)
        },
        openUnitSession: (teacherId, unitId, sessionId) => {
          setChaptersOpen(false)
          return actions.openUnitSession(teacherId, unitId, sessionId)
        },
        confirmDeleteSession,
        confirmDeleteChapter: (chapterId) => {
          const chapter = findChapterIn(archive, chapterId)
          if (chapter === null) return
          openConfirm(
            t('confirmDeleteChapterTitle'),
            t('confirmDeleteChapterBody', { name: chapter.title }),
            () => actions.deleteChapter(teacher.id, chapterId),
          )
        },
      }
      const weakActions = {
        openWeakDialog: (weakId) => setDialog({ kind: 'weak', weakId }),
      }
      const noteActions = {
        openNoteDialog: (file) => setDialog({ kind: 'note', file }),
        deleteNote: actions.deleteNote,
        refreshNotes: actions.refreshNotes,
        confirmDeleteNote: (file, title) => openConfirm(
          t('confirmDeleteNoteTitle'),
          t('confirmDeleteNoteBody', { name: title }),
          () => actions.deleteNote(teacher.id, file),
        ),
      }
      let body
      if (tab === 'study') {
        const sessionCount = activeStudyChapter === null ? 0 : chapterSessionCount(activeStudyChapter)
        const studyForm = h('div', { className: 'dsh-lb-study-form' },
          h('h3', null, t('studyNew')),
          chapters.length === 0
            ? h('p', { className: 'dsh-lb-empty-hint' }, t('chapterEmpty'))
            : h(React.Fragment, null,
                h('label', { className: 'dsh-lb-study-field' },
                  h('span', null, t('studyChapter')),
                  h('select', {
                    value: activeStudyChapterId === null ? '' : activeStudyChapterId,
                    onChange: (event) => {
                      setStudyChapterId(event.target.value)
                      setStudyRange('')
                    },
                  }, chapters.map((chapter) => h('option', { key: chapter.id, value: chapter.id }, chapter.title)))),
                h('label', { className: 'dsh-lb-study-field' },
                  h('span', null, t('studyRange')),
                  h('input', {
                    className: 'dsh-lb-study-input',
                    value: studyRange,
                    placeholder: t('studyRangePlaceholder'),
                    onChange: (event) => setStudyRange(event.target.value),
                  }),
                  h('span', { className: 'dsh-lb-study-files-hint' }, t('studyRangeHint'))),
                h('div', { className: 'dsh-lb-study-field' },
                  h('span', null, t('studyModeLabel')),
                  h('div', { className: 'dsh-lb-study-modes' },
                    h('button', {
                      type: 'button',
                      className: studyMode === 'main' ? 'is-active' : '',
                      onClick: () => setStudyMode('main'),
                    }, t('studyModeMain')),
                    h('button', {
                      type: 'button',
                      className: studyMode === 'review' ? 'is-active' : '',
                      onClick: () => setStudyMode('review'),
                    }, t('studyModeReview')))),
                h('div', { className: 'dsh-lb-study-field' },
                  h('span', null, t('studyFilesLabel') + (studyFiles.length === 0 ? '' : ' · ' + studyFiles.length)),
                  studyFiles.length === 0
                    ? h('p', { className: 'dsh-lb-empty-hint' }, t('studyFilesEmpty'))
                    : h('div', { className: 'dsh-lb-study-file-chips' }, studyFiles.map((file) => h('span', {
                        key: file.path,
                        className: 'dsh-lb-study-file-chip',
                        title: file.relative,
                      },
                      h('span', null, file.title),
                      h('button', {
                        type: 'button',
                        className: 'dsh-lb-study-file-remove',
                        'aria-label': t('formDelete') + ' ' + file.title,
                        onClick: () => setStudyFiles((files) => files.filter((item) => item.path !== file.path)),
                      }, '×')))),
                  h('div', { className: 'dsh-lb-study-file-actions' },
                    h(Button, { size: 'sm', glyph: 'folder', onClick: () => setTab('library') }, t('studyChooseFiles')),
                    h('span', { className: 'dsh-lb-study-files-hint' }, t('studyFilesHint')))),
                h('div', { className: 'dsh-lb-study-form-actions' },
                  h(Button, { size: 'sm', onClick: () => setStudyNew(false) }, t('studyCancel')),
                  h(Button, {
                    size: 'sm',
                    variant: 'primary',
                    disabled: activeStudyChapterId === null,
                    onClick: createStudySession,
                  }, t('studyCreate')))))
        const studySetup = h('div', { className: 'dsh-lb-study-form' },
          h('h3', null, t('studyStartTitle')),
          chapters.length === 0
            ? h('p', { className: 'dsh-lb-empty-hint' }, t('chapterEmpty'))
            : h(React.Fragment, null,
                h('label', { className: 'dsh-lb-study-field' },
                  h('span', null, t('studyChapter')),
                  h('select', {
                    value: activeStudyChapterId === null ? '' : activeStudyChapterId,
                    onChange: (event) => setStudyChapterId(event.target.value),
                  }, chapters.map((chapter) => h('option', { key: chapter.id, value: chapter.id }, chapter.title)))),
                h('p', { className: 'dsh-lb-study-status' },
                  activeSessionId === null
                    ? t('studyNoSession')
                    : t('studyHasSession', { count: sessionCount })),
                activeStudyUnit === null
                  ? null
                  : h('button', {
                    type: 'button',
                    className: 'dsh-lb-chapter-more',
                    onClick: () => setDialog({ kind: 'unit', chapterId: activeStudyChapterId, unitId: activeStudyUnit.id }),
                  }, t('unitBreakpointEdit')),
                h('div', { className: 'dsh-lb-study-form-actions' },
                  h(Button, {
                    size: 'sm',
                    variant: 'primary',
                    disabled: activeStudyChapterId === null,
                    onClick: startOrContinueStudy,
                  }, activeSessionId === null ? t('studyStart') : t('actionContinue')),
                  h(Button, {
                    size: 'sm',
                    disabled: activeStudyChapterId === null,
                    onClick: () => setStudyNew(true),
                  }, t('studyNew')))))
        body = h('div', { className: 'dsh-lb-study-layout' },
          h(StudySessionList, {
            teacher,
            archive,
            t,
            actions: studyActions,
            currentSessionId: activeSessionId,
            onManage: () => setChaptersOpen(true),
          }),
          h('div', { className: 'dsh-lb-study-main' }, studyNew ? studyForm : studySetup))
      } else if (tab === 'library') {
        body = h(CourseLibraryTab, {
          teacher,
          t,
          library,
          coverage,
          models,
          focusRequest: libraryFocus,
          onFocusHandled: () => setLibraryFocus(null),
          selectedFiles: studyFiles,
          onSelectionChange: setStudyFiles,
          onUseFiles: (files) => {
            setStudyFiles(files)
            if (classroom !== null && classroom !== undefined) void actions.closeClassroom()
            setStudyNew(true)
            setTab('study')
          },
          onRefresh: actions.refreshLibrary,
          onOpenWorkspace: () => actions.openWorkspace(teacher.id),
        })
      } else if (tab === 'review') {
        body = h('div', { className: 'dsh-lb-course-review' },
          h(FlashcardsOverlay, {
            teacher,
            archive,
            t,
            actions,
            embedded: true,
            initialChapterId: reviewChapterId,
            onManageCards: () => setReviewCardsOpen(true),
            onExport: () => actions.exportCard(teacher.id),
            onExportCsv: () => actions.exportCardsCsv(teacher.id),
            onClose: () => setTab('progress'),
          }))
      } else if (tab === 'quiz') {
        body = h(QuizTab, {
          teacher,
          t,
          actions,
          openConfirm,
          onGenerate: () => {
            setGenerateInitialKind('quiz')
            setGenerateOpen(true)
          },
          refreshKey: quizRefresh,
          chapterId: currentChapter === null ? null : currentChapter.chapter.id,
          unitId: currentChapter === null ? null : currentChapter.unit.id,
        })
      } else {
        body = h(ProgressTab, {
          teacher,
          archive,
          t,
          actions,
          setTab,
          updates,
          notes,
          evidence,
          coverage,
          onContinueCoverage: currentChapter === null ? undefined : () => actions.continueUnit(teacher.id, currentChapter.unit.id),
          onOpenSource: (path, location) => {
            setLibraryFocus({ path, location: asText(location), tick: Date.now() })
            setTab('library')
          },
          onSync: () => actions.syncUpdates(teacher.id),
          weakActions,
          noteActions,
          onReview: (chapterId) => {
            setReviewChapterId(chapterId === undefined || chapterId === null ? null : chapterId)
            setTab('review')
          },
        })
      }
      const page = h('section', { className: 'dsh-lb-page dsh-lb-course-page', 'aria-label': teacher.course },
        noticeNode,
        h('header', { className: 'dsh-lb-course-head' },
          h('button', {
            type: 'button',
            className: 'dsh-lb-course-back',
            onClick: onBack,
          }, '← ' + t('title')),
          h(TeacherAvatar, { teacher: courseAvatarView(teacher, persona), variant: 'detail' }),
          h('div', { className: 'dsh-lb-course-headtext' },
            h('h2', null, teacher.course.trim() === '' ? TEACHER_NAME : teacher.course)),
          h('div', { className: 'dsh-lb-course-actions' },
            h(Button, { size: 'sm', onClick: () => setDialog({ kind: 'teacherEdit' }) }, t('courseSettings')),
            h(Button, { size: 'sm', onClick: () => { setGenerateInitialKind('cards'); setGenerateOpen(true) } }, t('actionGenerate')),
            h(Button, { size: 'sm', glyph: 'play', onClick: () => actions.exportCard(teacher.id) }, t('actionExport')),
            h(Button, { size: 'sm', glyph: 'folder', onClick: () => actions.openWorkspace(teacher.id) }, t('actionLibrary')),
            h(IconButton, {
              glyph: 'trash',
              title: t('formDelete'),
              onClick: () => openConfirm(
                t('confirmDeleteTeacherTitle'),
                t('confirmDeleteTeacherBody', { name: teacher.course.trim() === '' ? TEACHER_NAME : teacher.course }),
                () => actions.deleteTeacher(teacher.id),
              ),
            }))),
        h('nav', { className: 'dsh-lb-course-tabs', role: 'tablist', 'aria-label': t('title') },
          tabs.map((entry) => h('button', {
            key: entry[0],
            type: 'button',
            role: 'tab',
            'aria-selected': tab === entry[0] ? 'true' : 'false',
            className: 'dsh-lb-course-tab' + (tab === entry[0] ? ' is-active' : ''),
            onClick: () => {
              if (entry[0] === 'review') setReviewChapterId(null)
              setTab(entry[0])
            },
          }, t(entry[1])))),
        h('div', { className: 'dsh-lb-course-body' }, body))
      return h(React.Fragment, null, page,
        chaptersOpen
          ? h(Dialog, { t, title: t('chaptersTitle'), onClose: () => setChaptersOpen(false), plain: true },
              h(ChaptersBlock, {
                teacher,
                archive,
                t,
                actions: studyActions,
              }))
          : null,
        reviewCardsOpen
          ? h(CardsPanel, {
              teacher,
              archive,
              t,
              actions,
              onClose: () => setReviewCardsOpen(false),
            })
          : null,
        generateOpen
          ? h(GenerateDialog, {
              teacher,
              t,
              initialKind: generateInitialKind,
              library,
              models,
              chapterId: currentChapter === null ? null : currentChapter.chapter.id,
              unitId: currentChapter === null ? null : currentChapter.unit.id,
              onClose: () => setGenerateOpen(false),
              onSaved: (kind) => {
                setGenerateOpen(false)
                if (kind === 'cards') void actions.syncUpdates(teacher.id)
                else {
                  actions.notify('noticeGenerated')
                  if (kind === 'quiz') setQuizRefresh((value) => value + 1)
                }
              },
            })
          : null)
    }

    const LEARNING_VIEW_KEY = 'dsh-learning-view'

    function readLearningView() {
      if (typeof window === 'undefined' || window === null || window.localStorage === undefined) return null
      try {
        const raw = window.localStorage.getItem(LEARNING_VIEW_KEY)
        if (raw === null || raw === '') return null
        const value = JSON.parse(raw)
        return value !== null && typeof value === 'object' ? value : null
      } catch (error) {
        return null
      }
    }

    function LearningPage(props) {
      const { t, actions } = props
      const snapshot = props.useSnapshot()
      const [dialog, setDialog] = useState(null)
      const [addendumOpen, setAddendumOpen] = useState(false)
      const [refreshing, setRefreshing] = useState(false)
      const [personaFilter, setPersonaFilter] = useState('all')
      const [flashOpen, setFlashOpen] = useState(false)
      const initialView = useMemo(() => readLearningView(), [])
      const [courseOpen, setCourseOpen] = useState(initialView !== null && initialView.courseOpen === true)
      const [courseTab, setCourseTab] = useState(initialView !== null && ['library', 'study', 'review', 'quiz', 'progress'].indexOf(initialView.tab) !== -1 ? initialView.tab : 'progress')
      const [viewReady, setViewReady] = useState(initialView === null || initialView.courseOpen !== true)
      const [launchFromHome, setLaunchFromHome] = useState(false)
      const nativeSessionId = typeof snapshot.nativeSessionId === 'string' && snapshot.nativeSessionId !== '' ? snapshot.nativeSessionId : null
      useEffect(() => {
        if (nativeSessionId === null) return
        actions.openNativeClassroom(nativeSessionId)
      }, [nativeSessionId, actions])

      const roster = snapshot.roster
      const teachers = asArray(roster.teachers)
      const personas = asArray(roster.personas)
      const teacher = findTeacher(roster, roster.selectedTeacherId)
      const teacherId = teacher === null ? null : teacher.id
      const currentPersona = personaOfTeacher(roster, teacher)
      const restoredViewRef = useRef(false)
      useEffect(() => {
        if (restoredViewRef.current) return
        if (teachers.length === 0) return
        const savedTeacherId = initialView !== null && typeof initialView.teacherId === 'string'
          ? initialView.teacherId
          : null
        if (savedTeacherId === null || !teachers.some((row) => row.id === savedTeacherId)) {
          restoredViewRef.current = true
          if (initialView !== null && initialView.courseOpen === true) setCourseOpen(false)
          setViewReady(true)
          return
        }
        if (roster.selectedTeacherId !== savedTeacherId) {
          actions.selectTeacher(savedTeacherId)
          return
        }
        restoredViewRef.current = true
        setViewReady(true)
      }, [teachers, roster.selectedTeacherId, initialView, actions])
      const visibleTeachers = personaFilter === 'all'
        ? teachers
        : teachers.filter((row) => row.personaId === personaFilter)
      const archive = teacherId === null ? null : (snapshot.archives[teacherId] === undefined ? emptyArchive(teacher) : snapshot.archives[teacherId])
      const info = teacherId === null ? undefined : snapshot.archiveInfo[teacherId]
      const notes = teacherId === null ? undefined : snapshot.notes[teacherId]
      const library = teacherId === null ? undefined : snapshot.library[teacherId]
      const notice = snapshot.notice
      const classroomStatus = snapshot.classroom === null || snapshot.classroom === undefined
        ? null
        : snapshot.classroom.status
      const classroomOpening = classroomStatus === 'opening'
      const [openingHold, setOpeningHold] = useState(false)
      const openingStartedRef = useRef(0)
      const classroomWaiting = launchFromHome || classroomOpening || (openingHold && classroomStatus === 'ready')

      useEffect(() => {
        if (classroomStatus === 'opening') {
          if (openingStartedRef.current === 0) openingStartedRef.current = Date.now()
          setOpeningHold(true)
          return undefined
        }
        if (classroomStatus === 'ready' || classroomStatus === 'error') {
          if (openingStartedRef.current === 0) openingStartedRef.current = Date.now()
          const elapsed = Date.now() - openingStartedRef.current
          const timer = setTimeout(() => {
            setOpeningHold(false)
            setCourseOpen(true)
            setLaunchFromHome(false)
            openingStartedRef.current = 0
          }, Math.max(0, 220 - elapsed))
          return () => clearTimeout(timer)
        }
        if (classroomStatus === null) {
          openingStartedRef.current = 0
          setOpeningHold(false)
        }
        return undefined
      }, [classroomStatus])

      useEffect(() => {
        if (typeof document === 'undefined' || document === null || typeof document.addEventListener !== 'function') return undefined
        const readHidden = () => document.visibilityState === 'hidden' || document.hidden === true
        let hidden = readHidden()
        const onChange = () => {
          const nextHidden = readHidden()
          if (hidden && !nextHidden) {
            if (teacherId !== null) {
              void actions.refreshTeacher(teacherId, { silent: true })
            }
            void actions.refreshRoster({ silent: true })
          }
          hidden = nextHidden
        }
        document.addEventListener('visibilitychange', onChange)
        return () => {
          if (typeof document.removeEventListener === 'function') document.removeEventListener('visibilitychange', onChange)
        }
      }, [teacherId, actions])

      useEffect(() => {
        if (personaFilter !== 'all' && findPersona(roster, personaFilter) === null) setPersonaFilter('all')
      }, [roster, personaFilter])

      useEffect(() => {
        setFlashOpen(false)
      }, [teacherId])

      useEffect(() => {
        if (visibleTeachers.length === 0) return
        if (teacher !== null && visibleTeachers.some((row) => row.id === teacher.id)) return
        actions.selectTeacher(visibleTeachers[0].id)
      }, [visibleTeachers, teacher, actions])

      const classroomSessionId = snapshot.classroom === null || snapshot.classroom === undefined
        ? null
        : snapshot.classroom.sessionId
      useEffect(() => {
        if (classroomSessionId === null || launchFromHome) return
        setCourseOpen(true)
        setCourseTab('study')
      }, [classroomSessionId, launchFromHome])

      const archiveSignature = Object.keys(snapshot.archives).sort().join(',') + ':' + teachers.map((row) => row.id).sort().join(',')
      useEffect(() => {
        if (archiveSignature === '') return
        void actions.hideClassroomSessions()
      }, [archiveSignature, actions])

      useEffect(() => {
        if (typeof window === 'undefined' || window === null || window.localStorage === undefined) return
        try {
          window.localStorage.setItem(LEARNING_VIEW_KEY, JSON.stringify({
            teacherId,
            courseOpen,
            tab: courseTab,
          }))
        } catch (error) {
          // Storage can be unavailable in private windows; the page still works.
        }
      }, [teacherId, courseOpen, courseTab])

      const refreshCourse = () => {
        if (teacher === null || refreshing) return
        setRefreshing(true)
        void actions.refreshTeacher(teacher.id)
          .catch((error) => console.error('learning: refresh course failed', error))
          .finally(() => setRefreshing(false))
      }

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
        roster,
        archive,
        t,
        actions,
        setDialog,
        closeDialog,
        unitOptions,
        readNote,
      })

      const personaCounts = {}
      for (const row of teachers) {
        personaCounts[row.personaId] = (personaCounts[row.personaId] || 0) + 1
      }
      const filterPersona = personaFilter === 'all' ? null : findPersona(roster, personaFilter)
      const openNewCourse = () => setDialog({
        kind: 'teacherCreate',
        personaId: personaFilter === 'all'
          ? (currentPersona === null ? undefined : currentPersona.id)
          : personaFilter,
      })

      const listHead = h('div', { className: 'dsh-lb-home-top' },
        h('div', { className: 'dsh-lb-home-titlebar' },
          h('h1', null, t('title')),
          h('div', { className: 'dsh-lb-home-title-actions' },
            h(Button, {
              size: 'sm',
              onClick: () => setDialog({
                kind: 'personaManage',
                personaId: currentPersona === null ? undefined : currentPersona.id,
              }),
            }, t('personaButton')),
            h(Button, {
              variant: 'primary',
              size: 'sm',
              glyph: 'plus',
              onClick: openNewCourse,
            }, t('newTeacher')))),
        h('div', { className: 'dsh-lb-home-modelbar' },
          h('div', {
            className: 'dsh-lb-model-slot' + (flashOpen ? ' is-disabled' : ''),
            'aria-disabled': flashOpen ? 'true' : undefined,
          },
          h(TeacherModelPicker, {
            teacher,
            models: snapshot.models,
            t,
            onSelect: (model) => {
              if (teacher === null) return
              void actions.setTeacherModel(teacher.id, model)
            },
          })),
          h(IconButton, {
            glyph: 'refresh',
            title: t('refreshCourse'),
            disabled: refreshing || teacher === null || flashOpen,
            onClick: refreshCourse,
          })))

      const personaBar = h('div', {
        className: 'dsh-lb-personas',
        role: 'tablist',
        'aria-label': t('personaFilterLabel'),
      },
      h('button', {
        type: 'button',
        role: 'tab',
        'aria-selected': personaFilter === 'all' ? 'true' : 'false',
        className: 'dsh-lb-persona-chip' + (personaFilter === 'all' ? ' dsh-lb-persona-chip--on' : ''),
        onClick: () => setPersonaFilter('all'),
      },
      h('span', { className: 'dsh-lb-persona-chip-name' }, t('personaAll')),
      h('span', { className: 'dsh-lb-persona-chip-count' }, String(teachers.length))),
      personas.map((persona) => h('button', {
        key: persona.id,
        type: 'button',
        role: 'tab',
        'aria-selected': personaFilter === persona.id ? 'true' : 'false',
        title: asText(persona.tagline).trim() === '' ? persona.name : persona.tagline,
        className: 'dsh-lb-persona-chip' + (personaFilter === persona.id ? ' dsh-lb-persona-chip--on' : ''),
        onClick: () => setPersonaFilter(persona.id),
      },
      h(TeacherAvatar, { teacher: personaAsTeacher(persona) }),
      h('span', { className: 'dsh-lb-persona-chip-name' }, persona.name),
      h('span', { className: 'dsh-lb-persona-chip-count' }, String(personaCounts[persona.id] || 0)))))

      const listBody = visibleTeachers.length === 0
        ? h('div', { className: 'dsh-lb-list-empty' },
          h(Empty, {
            title: teachers.length === 0 ? t('listEmptyTitle') : t('personaNoCourses'),
          }),
          filterPersona === null
            ? null
            : h(Button, { size: 'sm', glyph: 'plus', onClick: openNewCourse }, t('personaAddCourse')))
        : h('ul', { className: 'dsh-lb-rows', 'aria-label': t('listLabel') }, visibleTeachers.map((row) => h(TeacherRow, {
          key: row.id,
          teacher: row,
          persona: personaOfTeacher(roster, row),
          archive: snapshot.archives[row.id],
          selected: row.id === teacherId,
          t,
          onSelect: (id) => {
            actions.selectTeacher(id)
            const rowArchive = snapshot.archives[id]
            const hasActive = rowArchive !== undefined && activeUnits(rowArchive).length > 0
            setCourseOpen(true)
            setCourseTab(hasActive ? 'study' : 'library')
          },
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
      } else if (flashOpen) {
        detailBody = h(FlashcardsOverlay, {
          teacher,
          archive,
          t,
          actions,
          onClose: () => setFlashOpen(false),
        })
      } else {
        detailBody = h(React.Fragment, null,
          h('header', { className: 'dsh-lb-head' },
            h(TeacherAvatar, { teacher: courseAvatarView(teacher, currentPersona), variant: 'detail' }),
            h('div', { className: 'dsh-lb-head-text' },
              h('h2', null, teacher.course.trim() === '' ? TEACHER_NAME : teacher.course),
              h('p', { className: 'dsh-lb-head-persona' },
                currentPersona === null
                  ? t('personaUnassigned')
                  : t('headPersona', { name: currentPersona.name })),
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
              // Pass the whole action set: a hand-picked subset silently broke
              // every newly added action (rateCard/unpinPointLevel/deleteCard).
              actions,
              onOpenFlash: () => setFlashOpen(true),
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
            actions: {
              openChapterDialog: (chapterId) => setDialog({ kind: 'chapter', chapterId: chapterId === undefined ? null : chapterId }),
              openUnitDialog: (chapterId, unitId) => setDialog({ kind: 'unit', chapterId, unitId: unitId === undefined ? null : unitId }),
              confirmDeleteSession: (teacherId, unitId, sessionId) => openConfirm(
                t('confirmDeleteSessionTitle'),
                t('confirmDeleteSessionBody'),
                () => actions.deleteSession(teacherId, unitId, sessionId),
                t('formDelete'),
              ),
              continueUnit: actions.continueUnit,
              openUnitSession: actions.openUnitSession,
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

      if (snapshot.hostReady === false) {
        return h('section', { className: 'dsh-lb-page dsh-lb-restart', 'aria-label': t('restartTitle') },
          h('div', { className: 'dsh-lb-restart-card' },
            h('h2', null, t('restartTitle')),
            h('p', null, t('restartHint')),
            h(Button, {
              variant: 'primary',
              size: 'sm',
              onClick: () => {
                void actions.probeHost().then((ready) => {
                  if (ready) void actions.refreshRoster()
                })
              },
            }, t('restartRetry'))))
      }

      const classroom = snapshot.classroom
      if (nativeSessionId !== null) {
        return h('section', { className: 'dsh-lb-page dsh-lb-native-return' },
          h('p', { className: 'dsh-cr-open' }, t('crOpening')))
      }
      const classroomForPage = classroom !== null && classroom !== undefined
        && classroom.status === 'ready' && openingHold
        ? Object.assign({}, classroom, { status: 'opening' })
        : classroom

      if (teacher !== null && classroom !== null && classroom !== undefined
        && !launchFromHome
        && (classroom.status === 'error' || (classroom.status === 'ready' && !openingHold))) {
        const classroomTeacher = findTeacher(roster, classroom.teacherId) || teacher
        const classroomPersona = personaOfTeacher(roster, classroomTeacher)
        return h('section', { className: 'dsh-lb-page dsh-lb-classroom-page', 'aria-label': t('crTitle') },
          h(ClassroomPage, {
            classroom,
            teacher: courseAvatarView(classroomTeacher, classroomPersona),
            notice,
            models: snapshot.models,
            t,
            actions,
            roots: classroomTeacher.roots,
            library: snapshot.library[classroomTeacher.id],
            initialAttachments: asArray((findSessionRecord(snapshot.archives[classroom.teacherId], classroom.sessionId) || {}).attachments),
          }),
          dialogNode)
      }

      const homeRecent = []
      for (const course of visibleTeachers) {
        const courseArchive = snapshot.archives[course.id]
        if (courseArchive === undefined) continue
        for (const chapter of asArray(courseArchive.chapters)) {
          for (const unit of asArray(chapter.units)) {
            let sessions = asArray(unit.sessions)
            if (sessions.length === 0 && unit.sessionId !== null && unit.sessionId !== undefined) {
              sessions = [{ id: unit.sessionId, lastActiveAt: unit.updatedAt, mode: unit.mode }]
            }
            for (const session of sessions) {
              homeRecent.push({ course, chapter, unit, session })
            }
          }
        }
      }
      homeRecent.sort((left, right) => String(right.session.lastActiveAt).localeCompare(String(left.session.lastActiveAt)))
      const recentSessions = homeRecent.slice(0, 6)
      const homeStats = { active: 0, points: 0, due: 0 }
      const now = Date.now()
      for (const course of visibleTeachers) {
        const courseArchive = snapshot.archives[course.id]
        if (courseArchive === undefined) continue
        homeStats.active += activeUnits(courseArchive).length
        homeStats.points += asArray(courseArchive.points).length
        for (const card of asArray(courseArchive.cards)) {
          if (card.sched !== null && card.sched !== undefined && Number.isFinite(card.sched.due) && card.sched.due <= now) {
            homeStats.due += 1
          }
        }
      }
      const openCourse = (id) => {
        actions.selectTeacher(id)
        const rowArchive = snapshot.archives[id]
        const hasActive = rowArchive !== undefined && activeUnits(rowArchive).length > 0
        setCourseOpen(true)
        setCourseTab(hasActive ? 'study' : 'library')
      }
      const courseCards = visibleTeachers.length === 0
        ? null
        : h('div', { className: 'dsh-lb-home-grid' }, visibleTeachers.map((course) => h('button', {
            key: course.id,
            type: 'button',
            className: 'dsh-lb-home-card',
            onClick: () => openCourse(course.id),
          },
          h('span', { className: 'dsh-lb-home-card-name' }, course.course.trim() === '' ? TEACHER_NAME : course.course),
          h('span', { className: 'dsh-lb-home-card-mark' }, '→'))))

      if (courseOpen && teacher !== null && !launchFromHome && viewReady) {
        return h(React.Fragment, null,
          h(CourseWorkspace, {
            teacher,
            persona: currentPersona,
            archive,
            info,
            notes,
            library,
            updates: snapshot.updates[teacherId],
            evidence: snapshot.evidence[teacherId],
            coverage: snapshot.coverage[teacherId],
            models: snapshot.models,
            t,
            actions,
            tab: courseTab,
            setTab: setCourseTab,
            onBack: () => {
              if (classroom !== null && classroom !== undefined) void actions.closeClassroom()
              setCourseOpen(false)
            },
            setDialog,
            openConfirm,
            noticeNode,
            classroom: classroomForPage,
          }),
          dialogNode)
      }

      return h('section', { className: 'dsh-lb-page dsh-lb-home', 'aria-label': t('title') },
        noticeNode,
        h('header', { className: 'dsh-lb-home-head' },
          listHead,
          personaBar),
        h('div', { className: 'dsh-lb-home-body' },
          h('main', { className: 'dsh-lb-home-main' },
            h('div', { className: 'dsh-lb-home-section' },
              h('h2', null, t('homeMyCourses')),
              h('span', null, String(visibleTeachers.length))),
            courseCards === null
              ? h('p', { className: 'dsh-lb-empty-hint' }, t('listEmptyTitle'))
              : courseCards),
          h('aside', { className: 'dsh-lb-home-aside' },
            h('section', { className: 'dsh-lb-home-panel dsh-lb-home-overview' },
              h('div', { className: 'dsh-lb-home-panel-head' },
                h('h3', null, t('homeOverview'))),
              h('div', { className: 'dsh-lb-home-stats' },
                h('div', null, h('span', null, t('homeCourses')), h('b', null, String(visibleTeachers.length))),
                h('div', null, h('span', null, t('homeActive')), h('b', null, String(homeStats.active))),
                h('div', null, h('span', null, t('homePoints')), h('b', null, String(homeStats.points))),
                h('div', null, h('span', null, t('homeDue')), h('b', null, String(homeStats.due)))),
              h('p', { className: 'dsh-lb-home-subhead' }, t('studySessions')),
              recentSessions.length === 0
                ? h('p', { className: 'dsh-lb-empty-hint' }, t('studyEmptyHint'))
                : recentSessions.map((row) => h('button', {
                    key: row.session.id,
                    type: 'button',
                    className: 'dsh-lb-home-recent',
                    disabled: classroomWaiting,
                    onClick: () => {
                      actions.selectTeacher(row.course.id)
                      setLaunchFromHome(true)
                      setCourseTab('study')
                      void actions.openUnitSession(row.course.id, row.unit.id, row.session.id)
                    },
                  },
                  h('span', { className: 'dsh-lb-home-recent-main' },
                    (row.course.course.trim() || TEACHER_NAME) + ' · ' + row.chapter.title),
                  h('span', { className: 'dsh-lb-home-recent-sub' },
                    (row.unit.title === '全章' ? t('studyModeMain') : row.unit.title)
                    + ' · ' + (formatRelative(row.session.lastActiveAt, t) || '')))))),
        ),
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
      '/* 注意：这个数组里有大量同名选择器（历史遗留，后写的覆盖先写的）。.dsh-lb-home-* 的尺寸与间距以文件末尾 home-layout 段为准；改首页不要再往数组尾部追加新块。 */',
      '.dsh-lb-page{display:flex;width:100%;height:100%;min-width:0;min-height:0;overflow:hidden;color:var(--dsw-alias-label-primary);background:transparent;font-size:14px;line-height:1.6;}',
      '.dsh-lb-list{display:flex;flex:none;flex-direction:column;width:300px;min-height:0;border-right:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-lb-list-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:28px 14px 12px 16px;}',
      '.dsh-lb-list-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}',
      '.dsh-lb-model-pickers{display:flex;align-items:center;gap:10px;flex-wrap:wrap;}',
      '.dsh-lb-model-picker{display:flex;align-items:center;gap:5px;font-size:11px;line-height:18px;color:var(--dsw-alias-label-secondary);white-space:nowrap;}',
      '.dsh-lb-model-label{font-size:11px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-model-select{height:26px;max-width:210px;padding:0 22px 0 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;line-height:18px;cursor:pointer;}',
      '.dsh-lb-effort-select{max-width:150px;}',
      '.dsh-lb-model-select:disabled{opacity:.55;cursor:default;}',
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
      '.dsh-lb-btn--primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,rgba(255,255,255,1));}',
      '.dsh-lb-btn--primary:hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 86%,#000);}',
      '.dsh-lb-btn--ghost{background:transparent;border-color:transparent;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-btn--danger{color:var(--dsw-alias-state-error-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,transparent);background:transparent;}',
      '.dsh-lb-iconbtn{display:inline-flex;align-items:center;justify-content:center;flex:none;width:24px;height:24px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;}',
      '.dsh-lb-iconbtn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-iconbtn:disabled{opacity:.45;cursor:default;}',
      '.dsh-lb-iconbtn:disabled:hover{background:transparent;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-row:focus-visible,.dsh-lb-btn:focus-visible,.dsh-lb-iconbtn:focus-visible,.dsh-lb-choice:focus-visible,.dsh-lb-level:focus-visible,.dsh-lb-note:focus-visible,.dsh-lb-root-toggle:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px;}',
      '.dsh-lb-card{display:flex;flex-direction:column;gap:10px;min-width:0;box-sizing:border-box;padding:14px 16px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);}',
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
      '.dsh-lb-level-auto{height:20px;padding:0 7px;border:1px dashed color-mix(in srgb,var(--dsw-alias-brand-primary) 55%,transparent);border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,transparent);color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;line-height:18px;white-space:nowrap;cursor:pointer;}',
      '.dsh-lb-level-auto:hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 22%,transparent);}',
      '.dsh-lb-card-count{flex:none;padding:1px 6px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;color:var(--dsw-alias-label-secondary);font-size:10.5px;line-height:16px;white-space:nowrap;}',
      '.dsh-lb-flash-quality{margin:0 max(32px,4vw);padding:6px 12px;border:1px solid rgba(232,168,84,.42);border-radius:10px;background:rgba(232,168,84,.12);color:#f0c07a;font-size:12px;line-height:18px;text-align:center;}',
      '.dsh-lb-flash-danger{display:flex;justify-content:center;}',
      '.dsh-lb-flash-delete{background:transparent;border-color:rgba(255,255,255,.14);color:var(--dsw-alias-label-secondary);font-size:12px;}',
      '.dsh-lb-flash-delete:hover{border-color:rgba(255,255,255,.3);color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-level:hover{border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-level[aria-pressed="true"]{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-inline-add{display:flex;align-items:center;gap:8px;}',
      '.dsh-lb-current{display:flex;flex-direction:column;gap:4px;}',
      '.dsh-lb-current-title{font-size:14px;line-height:22px;font-weight:500;}',
      '.dsh-lb-current--row{flex-direction:row;align-items:center;gap:8px;flex-wrap:wrap;}',
      '.dsh-lb-kp-groups{display:flex;flex-direction:column;gap:0;}',
      '.dsh-lb-kp-group{border-top:1px solid var(--dsw-alias-border-l1);padding:2px 0 4px;}',
      '.dsh-lb-kp-head{display:flex;align-items:center;gap:8px;width:100%;padding:7px 0;border:0;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;flex-wrap:wrap;}',
      '.dsh-lb-kp-head:hover .dsh-lb-kp-title{color:var(--dsw-alias-brand-primary);}',
      '.dsh-lb-kp-head:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;}',
      '.dsh-lb-kp-title{font-size:13px;line-height:20px;font-weight:600;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:0 1 auto;}',
      '.dsh-lb-kp-count{font-size:11px;line-height:18px;color:var(--dsw-alias-label-secondary);flex:none;}',
      '.dsh-lb-kp-levels{font-size:11px;line-height:18px;color:var(--dsw-alias-label-secondary);min-width:0;flex:1 1 auto;}',
      '.dsh-lb-kp-head .dsh-lb-chevron{margin-left:auto;flex:none;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-kp-group .dsh-lb-items{padding:0 0 4px;}',
      '.dsh-lb-kp-group .dsh-lb-empty-hint{padding:0 0 6px;}',
      '.dsh-lb-kp-summary-list{display:flex;flex-direction:column;gap:0;}',
      '.dsh-lb-kp-summary{display:flex;align-items:center;gap:8px;padding:8px 0;border-top:1px solid var(--dsw-alias-border-l1);flex-wrap:wrap;}',
      '.dsh-lb-kp-summary:first-child{border-top:0;}',
      '.dsh-lb-kp-summary-main{display:flex;flex-direction:column;gap:3px;min-width:0;flex:1 1 auto;}',
      '.dsh-lb-kp-summary .dsh-lb-kp-title{flex:none;}',
      '.dsh-lb-kp-summary .dsh-lb-kp-levels{flex:none;font-size:11px;line-height:18px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-knowledge-overlay{gap:12px;}',
      '.dsh-lb-knowledge-head{display:flex;align-items:center;gap:12px;flex:none;padding:56px 72px 0 32px;box-sizing:border-box;text-shadow:0 1px 2px rgba(11,12,14,.72);}',
      '.dsh-lb-knowledge-heading{display:flex;align-items:baseline;gap:10px;min-width:0;flex:1 1 auto;}',
      '.dsh-lb-knowledge-title{margin:0;font-size:16px;line-height:24px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-knowledge-count{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);flex:none;}',
      '.dsh-lb-knowledge-scroll{flex:1;min-height:0;overflow:auto;margin:0 72px 0 32px;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);padding:6px 14px;}',
      '.dsh-lb-knowledge-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;}',
      '.dsh-lb-knowledge-item{display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid rgba(255,255,255,.09);flex-wrap:wrap;}',
      '.dsh-lb-knowledge-item:first-child{border-top:0;}',
      '.dsh-lb-knowledge-item-title{flex:1 1 180px;min-width:0;font-size:13px;line-height:20px;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}',
      '.dsh-lb-kp-bar{display:inline-flex;align-items:center;gap:2px;flex:none;}',
      '.dsh-lb-kp-bar-seg{width:5px;height:14px;border-radius:2px;background:color-mix(in srgb,var(--dsw-alias-label-secondary) 24%,transparent);}',
      '.dsh-lb-kp-bar-seg.is-on{background:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-kp-bar-seg.is-on.level-mastered{background:#6cc698;}',
      '.dsh-lb-kp-bar-seg.is-on.level-basic{background:var(--dsw-alias-brand-primary);}',
      '.dsh-lb-kp-bar-seg.is-on.level-needs-work{background:#e8a854;}',
      '.dsh-lb-kp-bar-seg.is-on.level-not-understood{background:var(--dsw-alias-state-error-primary);}',
      '.dsh-lb-level-pill{flex:none;display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:18px;white-space:nowrap;cursor:pointer;}',
      '.dsh-lb-level-pill:hover{border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-level-pill.level-mastered{color:#8fd9b3;border-color:rgba(108,198,152,.45);}',
      '.dsh-lb-level-pill.level-basic{color:color-mix(in srgb,var(--dsw-alias-brand-primary) 74%,#ffffff);border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,transparent);}',
      '.dsh-lb-level-pill.level-needs-work{color:#f0c07a;border-color:rgba(232,168,84,.45);}',
      '.dsh-lb-level-pill.level-not-understood{color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 82%,#ffffff);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,transparent);}',
      '.dsh-lb-level-caret{font-size:9px;opacity:.65;}',
      '.dsh-lb-knowledge-item.is-open{background:rgba(255,255,255,.045);border-radius:8px;padding-left:8px;padding-right:8px;}',
      '.dsh-lb-knowledge-item .dsh-lb-iconbtn{opacity:0;transition:opacity .12s ease;}',
      '.dsh-lb-knowledge-item:hover .dsh-lb-iconbtn,.dsh-lb-knowledge-item:focus-within .dsh-lb-iconbtn,.dsh-lb-knowledge-item.is-open .dsh-lb-iconbtn{opacity:1;}',
      '.dsh-lb-kp-filters{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:0 72px 0 32px;box-sizing:border-box;}',
      '.dsh-lb-kp-filter{height:24px;padding:0 10px;border:1px solid rgba(255,255,255,.14);border-radius:999px;background:rgba(11,12,14,.34);color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:22px;cursor:pointer;font-variant-numeric:tabular-nums;}',
      '.dsh-lb-kp-filter:hover{border-color:rgba(255,255,255,.28);color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-kp-filter.is-active{border-color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 26%,rgba(11,12,14,.5));color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-kp-group{margin-top:4px;}',
      '.dsh-lb-kp-group-head{display:flex;align-items:center;gap:8px;width:100%;padding:7px 4px;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;line-height:18px;text-align:left;cursor:pointer;}',
      '.dsh-lb-kp-group-head:hover{color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-kp-group-caret{width:10px;flex:none;font-size:9px;opacity:.8;}',
      '.dsh-lb-kp-group-title{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;}',
      '.dsh-lb-kp-group-count{flex:none;opacity:.72;font-variant-numeric:tabular-nums;}',
      '.dsh-lb-cards-overlay{--flash-overlay-alpha:.72;}',
      '.dsh-lb-cards-toolbar{display:flex;align-items:center;gap:10px;padding:0 72px 0 32px;box-sizing:border-box;}',
      '.dsh-lb-cards-count{font-size:11.5px;line-height:18px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;}',
      '.dsh-lb-cards-danger{margin-left:auto;border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,transparent);color:var(--dsw-alias-state-error-primary);}',
      '.dsh-lb-cards-danger:disabled{opacity:.4;cursor:not-allowed;}',
      '.dsh-lb-cards-scroll{flex:1;min-height:0;overflow:auto;padding:8px 72px 8px 32px;box-sizing:border-box;}',
      '.dsh-lb-cards-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px;}',
      '.dsh-lb-cards-row{display:flex;align-items:center;gap:10px;padding:7px 8px;border-radius:8px;border:1px solid transparent;}',
      '.dsh-lb-cards-row:hover{background:rgba(255,255,255,.045);}',
      '.dsh-lb-cards-row.is-selected{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 16%,transparent);border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 32%,transparent);}',
      '.dsh-lb-cards-check{width:14px;height:14px;flex:none;accent-color:var(--dsw-alias-brand-primary);cursor:pointer;}',
      '.dsh-lb-cards-type{flex:none;padding:1px 6px;border-radius:999px;border:1px solid rgba(255,255,255,.16);font-size:10.5px;line-height:16px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-cards-type.is-cloze{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,transparent);color:color-mix(in srgb,var(--dsw-alias-brand-primary) 80%,#ffffff);}',
      '.dsh-lb-cards-text{flex:1 1 auto;min-width:0;font-size:12.5px;line-height:19px;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-cards-issue{flex:none;font-size:11px;line-height:18px;color:#f0c07a;}',
      '.dsh-lb-cards-state{flex:none;font-size:11px;line-height:18px;color:var(--dsw-alias-label-secondary);white-space:nowrap;}',
      '.dsh-lb-cards-delete{flex:none;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:18px;cursor:pointer;opacity:0;transition:opacity .12s ease;}',
      '.dsh-lb-cards-row:hover .dsh-lb-cards-delete,.dsh-lb-cards-row.is-selected .dsh-lb-cards-delete{opacity:.85;}',
      '.dsh-lb-cards-delete:hover{color:var(--dsw-alias-state-error-primary);opacity:1;}',
      '.dsh-lb-cards-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 72px 24px 32px;box-sizing:border-box;}',
      '.dsh-lb-cards-foot .dsh-lb-empty-hint{margin:0;}',
      '.dsh-lb-choice-card{width:min(680px,92vw);max-height:min(440px,58vh);overflow:auto;display:flex;flex-direction:column;gap:14px;padding:22px 24px;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2);border-radius:18px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);}',
      '.dsh-lb-choice-stem{margin:0;font-size:18px;line-height:1.6;font-weight:600;}',
      '.dsh-lb-choice-options{display:flex;flex-direction:column;gap:8px;}',
      '.dsh-lb-choice-option{display:flex;align-items:flex-start;gap:10px;padding:10px 12px;border:1px solid rgba(255,255,255,.16);border-radius:10px;background:rgba(11,12,14,.36);color:inherit;font:inherit;font-size:14px;line-height:1.6;text-align:left;cursor:pointer;}',
      '.dsh-lb-choice-option:hover:not(:disabled){border-color:rgba(255,255,255,.34);}',
      '.dsh-lb-choice-option:disabled{cursor:default;}',
      '.dsh-lb-choice-option.is-correct{border-color:rgba(108,198,152,.7);background:rgba(108,198,152,.16);}',
      '.dsh-lb-choice-option.is-wrong{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 65%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 14%,transparent);}',
      '.dsh-lb-choice-option.is-dim{opacity:.5;}',
      '.dsh-lb-choice-label{flex:none;width:18px;font-weight:600;opacity:.8;}',
      '.dsh-lb-choice-text{flex:1 1 auto;min-width:0;}',
      '.dsh-lb-choice-verdict{margin:0;font-size:13px;line-height:20px;}',
      '.dsh-lb-choice-verdict.is-good{color:#8fd9b3;}',
      '.dsh-lb-choice-verdict.is-bad{color:#f0a3a3;}',
      '.dsh-cr-cards{flex:none;padding:4px 10px;border:1px solid rgba(255,255,255,.16);border-radius:8px;background:rgba(11,12,14,.34);color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;line-height:18px;cursor:pointer;}',
      '.dsh-cr-cards:hover{color:var(--dsw-alias-label-primary);border-color:rgba(255,255,255,.3);}',
      '.dsh-cr-cards:disabled{opacity:.45;cursor:not-allowed;}',
      '.dsh-lb-knowledge-foot{display:flex;align-items:center;gap:8px;flex:none;padding:2px 72px 0 32px;box-sizing:border-box;}',
      '.dsh-lb-knowledge-foot .dsh-lb-input{flex:1 1 auto;}',
      '.dsh-lb-knowledge-foot .dsh-lb-btn{background:rgba(11,12,14,.42);border-color:rgba(255,255,255,.16);}',
      '.dsh-lb-knowledge-empty{margin:20px 4px;}',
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
      '.dsh-lb-flash-overlay{--flash-overlay-alpha:.55;position:fixed;inset:0;z-index:120;display:flex;flex-direction:column;gap:14px;padding:0 0 24px 0;box-sizing:border-box;color:var(--dsw-alias-label-primary);background:transparent;isolation:isolate;}',
      '.dsh-lb-flash-overlay::before{content:"";position:absolute;inset:calc(0px - var(--dsh-wallpaper-inset,48px));z-index:-2;background-color:var(--dsw-alias-bg-base,#0b0c0e);background-image:var(--dsh-wallpaper-image,none);background-position:center center;background-size:cover;background-repeat:no-repeat;filter:blur(var(--dsh-wallpaper-blur,0px));pointer-events:none;}',
      '.dsh-lb-flash-overlay::after{content:"";position:absolute;inset:0;z-index:-1;background:var(--dsh-wallpaper-veil-dark,rgba(0,0,0,.2));pointer-events:none;}',
      '.dsh-lb-flash-head{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:56px 72px 0 32px;box-sizing:border-box;background:transparent;text-shadow:0 1px 2px rgba(11,12,14,.72);}',
      '.dsh-lb-flash-title{font-size:14px;line-height:22px;font-weight:600;}',
      '.dsh-lb-flash-progress{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;background:transparent;}',
      '.dsh-lb-flash-controls{display:flex;align-items:center;gap:8px;margin-left:auto;flex-wrap:wrap;background:transparent;}',
      '.dsh-lb-flash-chapters{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:0 72px 0 32px;box-sizing:border-box;background:transparent;}',
      '.dsh-lb-flash-chip{max-width:220px;padding:5px 12px;border:1px solid rgba(255,255,255,.16);border-radius:999px;background:rgba(11,12,14,.38);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer;}',
      '.dsh-lb-flash-chip:hover{border-color:rgba(255,255,255,.28);background:rgba(11,12,14,.56);}',
      '.dsh-lb-flash-chip.is-active{border-color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 32%,rgba(11,12,14,.52));color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-flash-shuffle{padding:4px 10px;border:1px solid rgba(255,255,255,.16);border-radius:8px;background:rgba(11,12,14,.38);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;cursor:pointer;}',
      '.dsh-lb-flash-shuffle.is-active{border-color:rgba(255,255,255,.28);background:rgba(11,12,14,.58);color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-flash-missing{margin:0 72px 0 32px;padding:6px 10px;border:1px dashed rgba(255,255,255,.18);border-radius:8px;background:rgba(11,12,14,.42);color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;}',
      '.dsh-lb-flash-controls > .dsh-lb-iconbtn,.dsh-lb-knowledge-head > .dsh-lb-iconbtn{width:40px;height:40px;border-radius:50%;background:rgba(11,12,14,.42);}',
      '.dsh-lb-flash-controls > .dsh-lb-iconbtn:hover,.dsh-lb-knowledge-head > .dsh-lb-iconbtn:hover{background:rgba(11,12,14,.64);}',
      '.dsh-lb-flash-controls > .dsh-lb-iconbtn svg,.dsh-lb-knowledge-head > .dsh-lb-iconbtn svg{width:18px;height:18px;}',
      '.dsh-lb-flash-stage{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;padding:0 72px 0 32px;box-sizing:border-box;background:transparent;}',
      '.dsh-lb-flash-main{display:flex;align-items:center;justify-content:center;gap:22px;min-height:0;position:relative;z-index:1;}',
      '.dsh-lb-flash-column{display:flex;flex-direction:column;align-items:center;gap:16px;min-width:0;position:relative;}',
      '.dsh-lb-flash-side{display:flex;flex-direction:column;gap:10px;width:160px;flex:none;align-self:center;position:relative;z-index:2;}',
      '.dsh-lb-flash-side .dsh-lb-flash-grades{flex-direction:column;align-items:stretch;gap:8px;width:100%;}',
      '.dsh-lb-flash-side .dsh-lb-flash-grades .dsh-lb-btn{width:100%;min-width:0;}',
      '.dsh-lb-flash-side .dsh-lb-btn{width:100%;}',
      '.dsh-lb-flash-side .dsh-lb-flash-hint{text-align:left;}',
      '.dsh-lb-flash-side .dsh-lb-flash-quality{margin:0;text-align:left;}',
      '.dsh-lb-flash-side .dsh-lb-flash-danger{justify-content:flex-start;}',
      '.dsh-lb-flash-side .dsh-lb-flash-danger .dsh-lb-btn{width:100%;}',
      '.dsh-lb-flash-question-above{max-width:min(680px,92vw);margin:0;color:var(--dsw-alias-label-secondary);font-size:15px;line-height:22px;font-weight:500;text-align:center;white-space:normal;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;text-shadow:0 1px 2px rgba(11,12,14,.72);position:relative;z-index:3;}',
      '.dsh-lb-flash-card{position:relative;width:min(680px,92vw);height:min(420px,56vh);min-height:240px;perspective:1600px;cursor:pointer;outline:none;z-index:1;}',
      '.dsh-lb-flash-inner{position:relative;width:100%;height:100%;transform-style:preserve-3d;transition:transform .45s ease;}',
      '.dsh-lb-flash-card.is-flipped .dsh-lb-flash-inner{transform:rotateY(180deg);}',
      '.dsh-lb-flash-face{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;gap:12px;padding:32px;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2);border-radius:20px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);overflow:hidden;backface-visibility:hidden;-webkit-backface-visibility:hidden;transform-style:flat;}',
      '.dsh-lb-flash-front{transform:translateZ(.1px);}',
      '.dsh-lb-flash-back{transform:rotateY(180deg) translateZ(.1px);align-items:stretch;justify-content:center;gap:10px;}',
      '.dsh-lb-flash-front-text{font-size:clamp(22px,2.6vw,28px);line-height:1.5;font-weight:600;text-align:center;overflow-wrap:anywhere;text-shadow:0 1px 3px rgba(11,12,14,.45);max-height:100%;overflow:auto;}',
      '.dsh-lb-flash-back-text{width:100%;font-size:18px;line-height:1.8;overflow-wrap:anywhere;text-shadow:0 1px 3px rgba(11,12,14,.42);max-height:100%;overflow:auto;}',
      '.dsh-lb-flash-line{margin:0 0 8px;white-space:pre-wrap;}',
      '.dsh-lb-flash-line:last-child{margin-bottom:0;}',
      '.dsh-lb-flash-back-empty{margin:0;font-size:15px;line-height:1.8;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-flash-actions{display:flex;align-items:center;justify-content:center;gap:24px;flex-wrap:wrap;background:transparent;}',
      '.dsh-lb-flash-actions .dsh-lb-btn{min-width:132px;min-height:52px;padding:0 34px;border-radius:10px;font-size:17px;line-height:24px;background:rgba(11,12,14,.48);border-color:rgba(255,255,255,.16);}',
      '.dsh-lb-flash-actions .dsh-lb-btn--primary{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 80%,transparent);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 70%,transparent);color:var(--dsw-alias-label-primary-foreground,rgba(255,255,255,1));}',
      '.dsh-lb-flash-actions .dsh-lb-btn--primary:hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 80%,transparent);}',
      '.dsh-lb-flash-actions .dsh-lb-btn--danger{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 65%,transparent);background:rgba(11,12,14,.46);}',
      '.dsh-lb-flash-modes{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:0 72px 0 32px;box-sizing:border-box;background:transparent;}',
      '.dsh-lb-flash-mode{padding:5px 12px;border:1px solid rgba(255,255,255,.14);border-radius:999px;background:rgba(11,12,14,.34);color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:18px;cursor:pointer;font-variant-numeric:tabular-nums;}',
      '.dsh-lb-flash-mode:hover{border-color:rgba(255,255,255,.28);color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-flash-mode.is-active{border-color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 28%,rgba(11,12,14,.5));color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-flash-grades{display:flex;align-items:center;justify-content:center;gap:12px;flex-wrap:wrap;background:transparent;}',
      '.dsh-lb-flash-grades .dsh-lb-btn{min-width:104px;min-height:48px;padding:0 20px;border-radius:10px;font-size:15px;line-height:22px;background:rgba(11,12,14,.48);border:1px solid rgba(255,255,255,.16);color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-flash-grades .dsh-lb-btn:hover{filter:brightness(1.12);}',
      '.dsh-lb-flash-grades .dsh-lb-grade--again{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 62%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 16%,rgba(11,12,14,.5));}',
      '.dsh-lb-flash-grades .dsh-lb-grade--hard{border-color:rgba(232,168,84,.6);background:rgba(232,168,84,.16);}',
      '.dsh-lb-flash-grades .dsh-lb-grade--good{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 62%,transparent);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 26%,rgba(11,12,14,.5));}',
      '.dsh-lb-flash-grades .dsh-lb-grade--easy{border-color:rgba(108,198,152,.6);background:rgba(108,198,152,.18);}',
      '.dsh-lb-flash-grades .dsh-lb-flash-undo{min-width:84px;min-height:48px;padding:0 16px;border-radius:10px;font-size:13px;background:transparent;border:1px dashed rgba(255,255,255,.22);color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-flash-grades .dsh-lb-flash-undo:disabled{opacity:.45;cursor:not-allowed;}',
      '.dsh-lb-flash-done-actions{display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;}',
      '.dsh-lb-flash-summary{display:flex;align-items:center;justify-content:center;gap:16px;flex-wrap:wrap;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;}',
      '.dsh-lb-flash-heat{display:flex;align-items:center;justify-content:center;gap:3px;margin-top:2px;}',
      '.dsh-lb-heat-cell{width:10px;height:10px;border-radius:2px;background:var(--dsw-alias-brand-primary);}',
      '.dsh-lb-heat-cell.is-empty{background:color-mix(in srgb,var(--dsw-alias-label-secondary) 55%,transparent);}',
      '.dsh-lb-cloze-blank{display:inline-block;min-width:64px;padding:0 8px;border-bottom:2px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 70%,transparent);color:var(--dsw-alias-label-secondary);letter-spacing:.12em;}',
      '.dsh-lb-cloze-line{margin:0 0 10px;font-size:18px;line-height:1.8;overflow-wrap:anywhere;}',
      '.dsh-lb-cloze-answer{padding:0 3px;border-radius:3px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 26%,transparent);color:inherit;font-weight:600;}',
      '.dsh-lb-flash-hint{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);text-align:center;}',
      '.dsh-lb-flash-error{display:flex;margin:0 72px 0 32px;align-items:center;justify-content:space-between;gap:12px;padding:8px 12px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,transparent);border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 10%,transparent);color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:18px;}',
      '.dsh-lb-flash-done{flex:1;padding:0 72px 0 32px;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;}',
      '.dsh-lb-flash-done-title{margin:0;font-size:20px;line-height:28px;font-weight:600;}',
      '.dsh-lb-flash-done-stats{margin:0;font-size:14px;line-height:22px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-flash-workspace{display:flex;flex-direction:column;gap:12px;min-height:calc(100vh - 260px);}',
      '.dsh-lb-flash-wshead{display:flex;align-items:center;gap:9px;flex-wrap:wrap;min-height:40px;padding-bottom:8px;border-bottom:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-lb-flash-wsback{display:inline-flex;align-items:center;height:28px;padding:0 8px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;cursor:pointer;}',
      '.dsh-lb-flash-wsback:hover{background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-title{font-size:14px;font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-flash-select-wrap{display:inline-flex;align-items:center;gap:5px;}',
      '.dsh-lb-flash-select-label{font-size:10px;line-height:16px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-flash-select{height:28px;max-width:220px;padding:0 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:7px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;line-height:18px;}',
      '.dsh-lb-flash-select:focus{outline:1px solid var(--dsw-alias-brand-primary);outline-offset:1px;}',
      '.dsh-lb-flash-missing-chip{padding:3px 9px;border:1px solid rgba(232,168,84,.34);border-radius:999px;background:rgba(232,168,84,.08);color:#e4b775;font-size:10px;line-height:15px;white-space:nowrap;}',
      '.dsh-lb-flash-ws-spacer{flex:1;min-width:10px;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-progress{font-size:11px;line-height:18px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;white-space:nowrap;}',
      '.dsh-lb-flash-progressbar{width:64px;height:4px;flex:none;border-radius:999px;background:rgba(255,255,255,.12);overflow:hidden;}',
      '.dsh-lb-flash-progressbar i{display:block;height:100%;border-radius:999px;background:var(--dsw-alias-brand-primary);transition:width .2s ease;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-shuffle{height:28px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:7px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:18px;cursor:pointer;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-shuffle.is-active{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-brand-primary);}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-error{margin:0;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-stage{display:flex;flex:1;min-height:0;flex-direction:row;align-items:center;justify-content:center;gap:0;padding:14px 0 0;box-sizing:border-box;background:transparent;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-main{position:relative;align-items:center;justify-content:center;gap:24px;width:100%;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-column{gap:10px;max-width:560px;margin-right:184px;}',
      '.dsh-lb-flash-question-slot{display:flex;flex-direction:column;align-items:stretch;justify-content:flex-end;width:min(560px,88vw);height:54px;overflow:hidden;}',
      '.dsh-lb-flash-question-slot.is-hint{align-items:center;justify-content:center;}',
      '.dsh-lb-flash-question-label{margin-bottom:3px;color:var(--dsw-alias-label-secondary);font-size:9.5px;line-height:13px;letter-spacing:.16em;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-question-above{display:-webkit-box;width:100%;min-height:0;max-height:none;overflow:hidden;color:var(--dsw-alias-label-secondary);font-size:12.5px;line-height:1.5;font-weight:500;text-align:center;text-shadow:0 1px 2px rgba(11,12,14,.72);-webkit-line-clamp:2;-webkit-box-orient:vertical;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-face.dsh-lb-flash-back{justify-content:flex-start;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-card{width:min(560px,88vw);height:min(340px,46vh);min-height:240px;perspective:1600px;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-face{padding:28px 30px;border-radius:16px;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-front-text{font-size:clamp(20px,2.2vw,24px);line-height:1.55;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-back-text{font-size:16px;line-height:1.8;}',
      '.dsh-lb-flash-flipbar{display:flex;justify-content:center;width:100%;}',
      '.dsh-lb-flash-flipbar .dsh-lb-btn{min-width:140px;height:36px;min-height:36px;padding:0 24px;border-radius:9px;}',
      '.dsh-lb-flash-notes{display:flex;align-items:center;justify-content:flex-start;gap:12px;flex-wrap:nowrap;width:min(560px,88vw);height:18px;min-height:18px;overflow:hidden;font-size:11px;line-height:16px;}',
      '.dsh-lb-flash-notes .dsh-lb-flash-quality{margin:0;padding:0;border:0;background:transparent;color:#e9bd7c;font-size:11px;line-height:16px;}',
      '.dsh-lb-flash-delete{padding:0;margin-left:auto;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:16px;cursor:pointer;}',
      '.dsh-lb-flash-delete:hover{color:var(--dsw-alias-state-error-primary);}',
      '.dsh-lb-flash-delete.is-confirm{color:var(--dsw-alias-state-error-primary);font-weight:600;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-side{position:absolute;top:64px;left:calc(50% + 212px);width:160px;height:auto;min-height:0;align-self:auto;gap:8px;padding-top:0;margin-top:0;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-side.is-choice{top:0;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-side:empty{display:none;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-side .dsh-lb-flash-grades{gap:7px;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-grades .dsh-lb-btn{width:100%;min-width:0;height:42px;min-height:42px;padding:0 12px;border-radius:9px;font-size:13px;line-height:18px;display:flex;align-items:center;justify-content:space-between;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-grades .dsh-lb-flash-undo{height:30px;min-height:30px;padding:0 10px;font-size:11px;display:flex;align-items:center;justify-content:center;gap:6px;}',
      '.dsh-lb-flash-key{min-width:16px;padding:1px 4px;border:1px solid rgba(255,255,255,.16);border-radius:4px;color:var(--dsw-alias-label-secondary);font:inherit;font-size:9px;line-height:11px;text-align:center;}',
      '.dsh-lb-flash-workspace .dsh-lb-choice-card{width:min(560px,88vw);max-height:min(340px,46vh);}',
      '.dsh-lb-model-slot{display:flex;align-items:center;gap:8px;min-width:0;}',
      '.dsh-lb-model-slot.is-disabled{opacity:.4;pointer-events:none;filter:grayscale(.3);}',
      '.dsh-lb-home{display:flex;flex-direction:column;height:100%;min-height:0;overflow:hidden;}',
      '.dsh-lb-home .dsh-lb-list{display:flex;flex:1;width:auto;min-height:0;flex-direction:column;border-right:0;border-bottom:0;}',
      '.dsh-lb-home .dsh-lb-list-head{padding:20px 24px 8px;}',
      '.dsh-lb-home .dsh-lb-personas{padding:0 24px 10px;}',
      '.dsh-lb-home-scroll{flex:1;min-height:0;overflow:auto;padding:4px 24px 24px;}',
      '.dsh-lb-home .dsh-lb-rows{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px;flex-direction:row;align-items:stretch;}',
      '.dsh-lb-home .dsh-lb-rows > li{flex:none;min-width:0;}',
      '.dsh-lb-home .dsh-lb-row{min-height:64px;padding:13px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);grid-template-columns:minmax(0,1fr);}',
      '.dsh-lb-home .dsh-lb-row:hover{border-color:var(--dsw-alias-border-l2);background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 75%,transparent);}',
      '.dsh-lb-home .dsh-lb-row-course{font-size:14px;font-weight:600;line-height:20px;}',
      '.dsh-lb-home-head{flex:none;display:flex;flex-direction:column;}',
      '.dsh-lb-home-top{display:flex;flex-direction:column;gap:10px;padding:18px 24px 8px;}',
      '.dsh-lb-home-titlebar{display:flex;align-items:center;gap:16px;}',
      '.dsh-lb-home-titlebar h1{margin:0;font-size:24px;line-height:32px;font-weight:600;}',
      '.dsh-lb-home-title-actions{margin-left:auto;display:flex;align-items:center;gap:8px;}',
      '.dsh-lb-home-title-actions .dsh-lb-btn{height:34px;padding:0 12px;font-size:13.5px;}',
      '.dsh-lb-home-modelbar{display:flex;align-items:center;flex-wrap:wrap;gap:10px;min-height:34px;}',
      '.dsh-lb-home-modelbar .dsh-lb-model-label{font-size:12.5px;line-height:18px;}',
      '.dsh-lb-home-modelbar .dsh-lb-model-select{height:32px;font-size:13px;max-width:260px;}',
      '.dsh-lb-home-modelbar .dsh-lb-iconbtn{width:32px;height:32px;}',
      '.dsh-lb-home-head .dsh-lb-list-head{padding:20px 24px 8px;}',
      '.dsh-lb-home-head .dsh-lb-list-head h1{font-size:22px;line-height:30px;}',
      '.dsh-lb-home-head .dsh-lb-personas{padding:0 24px 10px;}',
      '.dsh-lb-home-head .dsh-lb-persona-chip{font-size:13px;height:30px;}',
      '.dsh-lb-home-body{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:18px;padding:4px 24px 24px;overflow:hidden;}',
      '.dsh-lb-home-main{min-height:0;overflow:auto;display:flex;flex-direction:column;gap:16px;padding-right:2px;}',
      '.dsh-lb-home-section{display:flex;align-items:center;gap:8px;margin-top:2px;}',
      '.dsh-lb-home-section h2{margin:0;font-size:16px;line-height:24px;font-weight:600;}',
      '.dsh-lb-home-section span{color:var(--dsw-alias-label-secondary);font-size:12px;}',
      '.dsh-lb-home-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px;}',
      '.dsh-lb-home-card{min-height:112px;display:flex;align-items:center;justify-content:space-between;gap:14px;padding:18px 20px;border:1px solid var(--dsw-alias-border-l1);border-radius:15px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 66%,transparent);color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer;transition:border-color .12s ease,background .12s ease,transform .12s ease;}',
      '.dsh-lb-home-card:hover{border-color:var(--dsw-alias-border-l2);background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 82%,transparent);transform:translateY(-1px);}',
      '.dsh-lb-home-card-name{font-size:19px;line-height:27px;font-weight:600;letter-spacing:.01em;}',
      '.dsh-lb-home-card-mark{color:var(--dsw-alias-label-secondary);font-size:20px;line-height:1;}',
      '.dsh-lb-home-aside{min-height:0;overflow:auto;display:flex;flex-direction:column;gap:12px;}',
      '.dsh-lb-home-panel{padding:14px;border:1px solid var(--dsw-alias-border-l1);border-radius:15px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 66%,transparent);}',
      '.dsh-lb-home-panel-head{display:flex;align-items:center;gap:8px;margin-bottom:8px;}',
      '.dsh-lb-home-panel-head h3{margin:0;font-size:14px;line-height:21px;font-weight:600;}',
      '.dsh-lb-home-panel-head span{margin-left:auto;color:var(--dsw-alias-label-secondary);font-size:11.5px;}',
      '.dsh-lb-home-stats{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin:4px 0 9px;padding-bottom:9px;border-bottom:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-lb-home-stats > div{display:flex;align-items:center;gap:5px;padding:6px 7px;border-radius:7px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 40%,transparent);}',
      '.dsh-lb-home-stats span{color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;}',
      '.dsh-lb-home-stats b{margin-left:auto;font-size:13px;line-height:16px;font-weight:600;}',
      '.dsh-lb-home-subhead{margin:0 0 3px;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;}',
      '.dsh-lb-home-recent{display:flex;flex-direction:column;align-items:flex-start;gap:3px;width:100%;padding:9px 7px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer;}',
      '.dsh-lb-home-recent:hover{background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 45%,transparent);}',
      '.dsh-lb-home-recent-main{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px;line-height:19px;}',
      '.dsh-lb-home-recent-sub{color:var(--dsw-alias-label-secondary);font-size:11px;line-height:17px;}',
      '@media (max-width:1180px){.dsh-lb-home-body{grid-template-columns:1fr;}.dsh-lb-home-aside{display:none;}}',
      '/* readable type scale */',
      '.dsh-lb-home-modelbar .dsh-lb-model-label{font-size:14px;line-height:20px;}',
      '.dsh-lb-home-modelbar .dsh-lb-model-select{height:34px;font-size:15px;}',
      '.dsh-lb-home-title-actions .dsh-lb-btn{height:36px;font-size:14px;}',
      '.dsh-lb-home .dsh-lb-persona-chip{height:32px;font-size:14px;}',
      '.dsh-lb-home-section h2{font-size:18px;line-height:26px;}',
      '.dsh-lb-home-section span{font-size:14px;}',
      '.dsh-lb-home-card-name{font-size:20px;line-height:28px;}',
      '.dsh-lb-home-panel-head h3{font-size:16px;line-height:23px;}',
      '.dsh-lb-home-panel-head span{font-size:14px;}',
      '.dsh-lb-home-stats span{font-size:14px;line-height:19px;}',
      '.dsh-lb-home-stats b{font-size:16px;line-height:20px;}',
      '.dsh-lb-home-subhead{font-size:14px;line-height:20px;}',
      '.dsh-lb-home-recent-main{font-size:14px;line-height:21px;}',
      '.dsh-lb-home-recent-sub{font-size:13px;line-height:19px;}',
      '.dsh-lb-course-page{font-size:15px;}',
      '.dsh-lb-course-page .dsh-lb-course-headtext h2{font-size:24px;line-height:32px;}',
      '.dsh-lb-course-page .dsh-lb-course-headtext p{font-size:14px;line-height:21px;}',
      '.dsh-lb-course-page .dsh-lb-course-tab{font-size:15px;}',
      '.dsh-lb-course-page .dsh-lb-card-head h3{font-size:16px;}',
      '.dsh-lb-course-page .dsh-lb-card-note{font-size:14px;line-height:21px;}',
      '.dsh-lb-course-page .dsh-lb-empty-hint{font-size:14px;line-height:21px;}',
      '.dsh-lb-course-page .dsh-lb-chapter-title{font-size:17px;line-height:24px;}',
      '.dsh-lb-course-page .dsh-lb-chapter-range{font-size:14px;line-height:21px;}',
      '.dsh-lb-course-page .dsh-lb-tags{font-size:14px;}',
      '.dsh-lb-course-page .dsh-lb-chapter-more{font-size:14px;}',
      '.dsh-lb-course-page .dsh-lb-btn{font-size:14px;height:34px;}',
      '.dsh-lb-course-page .dsh-lb-btn--sm{font-size:13.5px;height:30px;}',
      '.dsh-lb-course-page .dsh-lb-muted{font-size:14px;line-height:21px;}',
      '.dsh-lb-course-page .dsh-lb-item-main{font-size:14px;line-height:21px;}',
      '.dsh-lb-course-page .dsh-lb-kp-title{font-size:14px;line-height:21px;}',
      '.dsh-lb-course-page .dsh-lb-kp-count,.dsh-lb-course-page .dsh-lb-kp-levels{font-size:13px;line-height:20px;}',
      '.dsh-lb-study-sessions-head h3{font-size:16px;}',
      '.dsh-lb-study-status{margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;}',
      '.dsh-lb-course-mini{font-size:13.5px;height:28px;}',
      '.dsh-lb-study-group-title{font-size:14px;line-height:20px;}',
      '.dsh-lb-study-row-main{font-size:15px;line-height:22px;}',
      '.dsh-lb-study-row-meta{font-size:13px;line-height:19px;}',
      '.dsh-lb-study-form h3{font-size:20px;line-height:28px;}',
      '.dsh-lb-study-field{font-size:14px;}',
      '.dsh-lb-study-field select{font-size:15px;height:36px;}',
      '.dsh-lb-study-file{font-size:14px;min-height:30px;}',
      '.dsh-lb-study-files-hint{font-size:13px;line-height:19px;}',
      '.dsh-cr-textarea{font-size:15px;}',
      '.dsh-cr-course{font-size:15px;}',
      '.dsh-cr-unit{font-size:13px;}',
      '.dsh-cr-hint{font-size:13px;}',
      '.dsh-cr-cards{font-size:13px;}',
      '.dsh-cr-send{font-size:14px;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-front-text{font-size:clamp(24px,2.6vw,28px);}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-back-text{font-size:20px;line-height:1.75;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-question-above{font-size:14px;line-height:1.55;}',
      '.dsh-lb-flash-question-label{font-size:12px;line-height:16px;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-question-slot{height:62px;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-side{top:72px;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-grades .dsh-lb-btn{font-size:16px;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-grades .dsh-lb-flash-undo{font-size:14px;}',
      '.dsh-lb-flash-notes{font-size:14px;height:20px;min-height:20px;}',
      '.dsh-lb-flash-flipbar .dsh-lb-btn{min-width:160px;height:40px;font-size:15px;}',
      '.dsh-lb-flash-notes .dsh-lb-flash-delete,.dsh-lb-flash-notes .dsh-lb-flash-quality{font-size:14px;line-height:19px;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-select{height:32px;font-size:13px;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-wsback{font-size:14px;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-progress{font-size:13px;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-shuffle{height:32px;font-size:13px;}',
      '.dsh-lb-home-recent-sub{font-size:14px;line-height:20px;}',
      '.dsh-lb-course-mini{font-size:14px;}',
      '.dsh-lb-study-row-meta{font-size:14px;line-height:20px;}',
      '.dsh-lb-study-files-hint{font-size:14px;line-height:20px;}',
      '.dsh-lb-course-page .dsh-lb-kp-count{font-size:14px;}',
      '.dsh-cr-unit{font-size:14px;}',
      '.dsh-cr-hint,.dsh-cr-cards{font-size:14px;}',
      '.dsh-lb-flash-question-label{font-size:13px;}',
      '.dsh-lb-flash-key{font-size:12px;}',
      '.dsh-lb-home-modelbar .dsh-lb-model-label{font-size:16px;}',
      '.dsh-lb-home-modelbar .dsh-lb-model-select{font-size:16px;}',
      '.dsh-lb-home .dsh-lb-persona-chip{font-size:16px;height:34px;}',
      '.dsh-lb-home-title-actions .dsh-lb-btn{font-size:15px;}',
      '.dsh-lb-course-page .dsh-lb-course-tab{font-size:16px;}',
      '.dsh-lb-course-page .dsh-lb-btn{font-size:16px;}',
      '.dsh-lb-course-page .dsh-lb-btn--sm{font-size:15px;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-flipbar .dsh-lb-btn{font-size:16px;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-select,.dsh-lb-flash-workspace .dsh-lb-flash-progress,.dsh-lb-flash-workspace .dsh-lb-flash-shuffle{font-size:14px;}',
      '.dsh-lb-flash-question-label{font-size:14px;}',
      '.dsh-lb-home-body{display:flex;flex-direction:column;gap:20px;flex:1;min-height:0;overflow:auto;padding:6px 24px 24px;}',
      '.dsh-lb-home-dashboard{display:grid;grid-template-columns:minmax(0,1fr) minmax(360px,42%);gap:18px;align-items:stretch;}',
      '.dsh-lb-home-overview{display:flex;flex-direction:column;min-height:240px;}',
      '.dsh-lb-home-overview .dsh-lb-home-stats{margin-top:2px;}',
      '.dsh-lb-home-courses{display:flex;flex-direction:column;gap:12px;}',
      '.dsh-lb-home-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;}',
      '.dsh-lb-home-card{min-height:150px;}',
      '.dsh-lb-home-titlebar h1{font-size:22px;line-height:30px;}',
      '.dsh-lb-home-modelbar .dsh-lb-model-label{font-size:14px;}',
      '.dsh-lb-home-modelbar .dsh-lb-model-select{font-size:15px;height:34px;}',
      '.dsh-lb-home .dsh-lb-persona-chip{font-size:14px;height:32px;}',
      '.dsh-lb-home-title-actions .dsh-lb-btn{font-size:14px;height:34px;}',
      '.dsh-lb-home-panel-head h3{font-size:16px;}',
      '.dsh-lb-home-stats span{font-size:14px;}',
      '.dsh-lb-home-stats b{font-size:16px;}',
      '.dsh-lb-home-recent-main{font-size:14px;}',
      '.dsh-lb-home-recent-sub{font-size:14px;}',
      '.dsh-lb-course-split{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:14px;height:100%;min-height:0;overflow:hidden;}',
      '.dsh-lb-course-split .dsh-lb-course-scroll{height:100%;}',
      '.dsh-lb-course-side{min-height:0;overflow:auto;display:flex;flex-direction:column;gap:12px;padding:16px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 62%,transparent);}',
      '.dsh-lb-course-side h3{margin:0;font-size:17px;line-height:24px;font-weight:600;}',
      '.dsh-lb-course-root{display:flex;flex-direction:column;gap:3px;padding:10px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 38%,transparent);}',
      '.dsh-lb-course-root b{font-size:15px;line-height:21px;font-weight:600;}',
      '.dsh-lb-course-root span{color:var(--dsw-alias-label-secondary);font-size:14px;line-height:19px;}',
      '.dsh-lb-course-root p{margin:0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:19px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-course-side-hint{margin:0;color:var(--dsw-alias-label-secondary);font-size:14px;line-height:21px;}',
      '.dsh-lb-progress-layout{height:100%;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:14px;}',
      '.dsh-lb-progress-top{display:grid;grid-template-columns:1.15fr .85fr;gap:14px;align-items:stretch;}',
      '.dsh-lb-progress-top > .dsh-lb-card{height:100%;}',
      '.dsh-lb-progress-bottom{margin-top:0;}',
      '.dsh-lb-study-layout{grid-template-columns:340px minmax(0,1fr);}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-front-text{width:100%;max-width:100%;overflow-x:hidden;overflow-wrap:anywhere;word-break:break-word;white-space:normal;font-size:22px;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-front-text *{max-width:100%;}',
      '.dsh-lb-course-back{font-size:14px;}',
      '.dsh-lb-home-body{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:18px;align-items:start;flex:1;min-height:0;overflow:hidden;padding:6px 24px 24px;}',
      '.dsh-lb-home-main{min-height:0;overflow:auto;display:flex;flex-direction:column;gap:16px;padding-right:2px;}',
      '.dsh-lb-home-aside{min-height:0;overflow:auto;display:flex;flex-direction:column;gap:12px;align-self:start;}',
      '.dsh-lb-home-overview{min-height:0;}',
      '.dsh-lb-home-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;}',
      '.dsh-lb-home-card{min-height:140px;}',
      '.dsh-lb-home-head{width:100%;max-width:1280px;margin:0 auto;}',
      '.dsh-lb-home-body{width:100%;max-width:1280px;margin:0 auto;}',
      '.dsh-lb-home-card{min-height:112px;}',
      '.dsh-lb-home-modelbar .dsh-lb-model-label{font-size:14px;}',
      '.dsh-lb-course-page .dsh-lb-root-name{font-size:16px;line-height:23px;}',
      '.dsh-lb-course-page .dsh-lb-path{font-size:14px;line-height:20px;}',
      '.dsh-lb-course-page .dsh-lb-file{font-size:14px;line-height:20px;}',
      '.dsh-lb-course-page .dsh-lb-root-more{font-size:14px;line-height:20px;}',
      '.dsh-lb-course-page .dsh-lb-legend{font-size:14px;line-height:20px;}',
      '.dsh-lb-course-page .dsh-lb-progress-title{font-size:16px;line-height:23px;}',
      '.dsh-lb-course-page .dsh-lb-progress-text{font-size:14px;line-height:21px;}',
      '@media (max-width:1180px){.dsh-lb-home-body{grid-template-columns:1fr;}.dsh-lb-home-aside{display:none;}}',
      '.dsh-lb-home-modelbar .dsh-lb-model-select{font-size:15px;height:36px;}',
      '.dsh-lb-home .dsh-lb-persona-chip{font-size:14px;}',
      '.dsh-lb-course-page{font-size:16px;}',
      '.dsh-lb-course-page .dsh-lb-card-head h3{font-size:17px;}',
      '.dsh-lb-course-page .dsh-lb-chapter-title{font-size:18px;line-height:26px;}',
      '.dsh-lb-course-page .dsh-lb-item-main{font-size:15px;}',
      '.dsh-lb-course-page .dsh-lb-btn{font-size:15px;height:36px;}',
      '.dsh-lb-course-page .dsh-lb-btn--sm{font-size:14px;height:32px;}',
      '.dsh-lb-study-row-main{font-size:16px;line-height:23px;}',
      '.dsh-lb-study-form h3{font-size:22px;line-height:30px;}',
      '.dsh-lb-study-field{font-size:15px;}',
      '.dsh-lb-study-field select{font-size:16px;height:38px;}',
      '.dsh-lb-study-file{font-size:15px;min-height:32px;}',
      '.dsh-lb-course-page{display:flex;flex-direction:column;height:100%;min-height:0;overflow:hidden;}',
      '.dsh-lb-course-page > .dsh-lb-notice{flex:none;margin:8px 0 0;}',
      '.dsh-lb-course-head{display:flex;align-items:center;gap:11px;min-height:64px;flex:none;padding-top:12px;}',
      '.dsh-lb-course-back{height:28px;padding:0 8px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;cursor:pointer;}',
      '.dsh-lb-course-back:hover{background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-course-headtext{min-width:0;}',
      '.dsh-lb-course-headtext h2{margin:0;font-size:19px;line-height:25px;font-weight:650;letter-spacing:.01em;}',
      '.dsh-lb-course-headtext p{margin:2px 0 0;color:var(--dsw-alias-label-secondary);font-size:10.5px;line-height:16px;}',
      '.dsh-lb-course-actions{margin-left:auto;display:flex;align-items:center;gap:7px;flex-wrap:wrap;}',
      '.dsh-lb-course-tabs{display:flex;align-items:flex-end;gap:24px;height:42px;flex:none;border-bottom:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-lb-course-tab{height:41px;padding:0 2px;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;cursor:pointer;}',
      '.dsh-lb-course-tab:hover{color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-course-tab.is-active{border-bottom-color:var(--dsw-alias-label-primary);color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-course-body{flex:1;min-height:0;overflow:hidden;padding:14px 0 18px;}',
      '.dsh-lb-course-scroll{height:100%;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:14px;padding-right:2px;}',
      '.dsh-lb-course-review{height:100%;min-height:0;overflow:hidden;}',
      '.dsh-lb-course-review .dsh-lb-flash-workspace{height:100%;min-height:0;}',
      '.dsh-lb-course-review .dsh-lb-flash-wsback{display:none;}',
      '.dsh-lb-classroom-page{display:flex;flex-direction:column;height:100%;min-height:0;overflow:hidden;}',
      '.dsh-lb-classroom-page > .dsh-lb-classroom{height:100%;min-height:0;}',
      '.dsh-lb-course-page .dsh-lb-course-headtext h2{font-size:22px;line-height:29px;}',
      '.dsh-lb-course-page .dsh-lb-course-headtext p{font-size:12px;line-height:18px;}',
      '.dsh-lb-course-page .dsh-lb-course-tab{font-size:14px;}',
      '.dsh-lb-course-page .dsh-lb-card-head h3{font-size:13px;}',
      '.dsh-lb-course-page .dsh-lb-card-note{font-size:12.5px;line-height:19px;}',
      '.dsh-lb-course-page .dsh-lb-empty-hint{font-size:12.5px;line-height:19px;}',
      '.dsh-lb-course-page .dsh-lb-chapter-title{font-size:15px;line-height:21px;}',
      '.dsh-lb-course-page .dsh-lb-chapter-range{font-size:12.5px;line-height:19px;}',
      '.dsh-lb-course-page .dsh-lb-tags{font-size:12px;}',
      '.dsh-lb-course-page .dsh-lb-chapter-more{font-size:12px;}',
      '.dsh-lb-course-page .dsh-lb-btn{font-size:13px;height:32px;}',
      '.dsh-lb-course-page .dsh-lb-btn--sm{font-size:12.5px;height:28px;}',
      '.dsh-lb-course-page .dsh-lb-kp-title{font-size:13px;line-height:20px;}',
      '.dsh-lb-course-page .dsh-lb-kp-count,.dsh-lb-course-page .dsh-lb-kp-levels{font-size:12px;line-height:19px;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-face.dsh-lb-flash-back{align-items:center;justify-content:center;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-back-text{font-size:18px;line-height:1.8;text-align:center;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-back-text .dsh-cr-md{text-align:center;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-back-text .dsh-cr-md p,.dsh-lb-flash-workspace .dsh-lb-flash-back-text .dsh-cr-md li,.dsh-lb-flash-workspace .dsh-lb-flash-back-text .dsh-cr-md h1,.dsh-lb-flash-workspace .dsh-lb-flash-back-text .dsh-cr-md h2,.dsh-lb-flash-workspace .dsh-lb-flash-back-text .dsh-cr-md h3{text-align:center;}',
      '.dsh-lb-study-layout{display:grid;grid-template-columns:300px minmax(0,1fr);gap:12px;height:100%;min-height:0;}',
      '.dsh-lb-study-sessions,.dsh-lb-study-main{min-height:0;display:flex;flex-direction:column;overflow:hidden;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);}',
      '.dsh-lb-study-sessions-head{height:44px;flex:none;display:flex;align-items:center;gap:8px;padding:0 12px;border-bottom:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-lb-study-sessions-head h3{margin:0;font-size:13px;font-weight:600;}',
      '.dsh-lb-course-mini{margin-left:auto;height:26px;padding:0 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:10.5px;cursor:pointer;}',
      '.dsh-lb-course-mini:hover{color:var(--dsw-alias-label-primary);background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 60%,transparent);}',
      '.dsh-lb-study-sessions-scroll{flex:1;min-height:0;overflow:auto;padding:8px;}',
      '.dsh-lb-study-group{margin-bottom:10px;}',
      '.dsh-lb-study-group-title{margin:4px 7px 5px;color:var(--dsw-alias-label-secondary);font-size:10px;line-height:15px;}',
      '.dsh-lb-study-row{display:flex;flex-direction:column;align-items:flex-start;gap:3px;width:100%;padding:8px 9px;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer;}',
      '.dsh-lb-study-session-item{display:flex;align-items:stretch;gap:4px;}',
      '.dsh-lb-study-session-item .dsh-lb-study-row{flex:1;min-width:0;}',
      '.dsh-lb-study-row:hover{background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 45%,transparent);}',
      '.dsh-lb-study-row.is-active{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,transparent);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 14%,transparent);}',
      '.dsh-lb-study-row-main{font-size:11.5px;line-height:18px;}',
      '.dsh-lb-study-row-meta{color:var(--dsw-alias-label-secondary);font-size:9.5px;line-height:14px;}',
      '.dsh-lb-classroom--embedded .dsh-cr-head{height:46px;min-height:46px;padding:0 14px;gap:10px;}',
      '.dsh-lb-classroom--embedded .dsh-cr-body{padding:12px 14px;}',
      '.dsh-lb-classroom--embedded .dsh-cr-stream{padding:0;}',
      '.dsh-lb-study-form{height:100%;overflow:auto;padding:20px 22px;box-sizing:border-box;}',
      '.dsh-lb-study-form h3{margin:0 0 14px;font-size:16px;line-height:22px;font-weight:600;}',
      '.dsh-lb-study-field{display:flex;flex-direction:column;gap:6px;margin-bottom:14px;color:var(--dsw-alias-label-secondary);font-size:10.5px;}',
      '.dsh-lb-study-field select{height:32px;padding:0 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;}',
      '.dsh-lb-study-modes{display:flex;align-items:center;gap:6px;}',
      '.dsh-lb-study-modes button{height:28px;padding:0 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;cursor:pointer;}',
      '.dsh-lb-study-modes button.is-active{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-study-files{max-height:150px;overflow:auto;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:3px;}',
      '.dsh-lb-study-file{display:flex;align-items:center;gap:6px;min-height:26px;padding:0 5px;border-radius:5px;color:var(--dsw-alias-label-primary);font-size:10.5px;cursor:pointer;}',
      '.dsh-lb-study-file:hover,.dsh-lb-study-file.is-checked{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent);}',
      '.dsh-lb-study-file input{width:12px;height:12px;accent-color:var(--dsw-alias-brand-primary);}',
      '.dsh-lb-study-file span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-study-files-hint{color:var(--dsw-alias-label-secondary);font-size:9.5px;line-height:14px;}',
      '.dsh-lb-study-form-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:18px;}',
      '.dsh-lb-course-page .dsh-lb-study-sessions-head h3{font-size:14px;}',
      '.dsh-lb-course-page .dsh-lb-course-mini{font-size:11.5px;}',
      '.dsh-lb-course-page .dsh-lb-study-group-title{font-size:11.5px;line-height:17px;}',
      '.dsh-lb-course-page .dsh-lb-study-row-main{font-size:13px;line-height:20px;}',
      '.dsh-lb-course-page .dsh-lb-study-row-meta{font-size:11px;line-height:17px;}',
      '.dsh-lb-course-page .dsh-lb-study-form h3{font-size:18px;line-height:26px;}',
      '.dsh-lb-course-page .dsh-lb-study-field{font-size:12px;}',
      '.dsh-lb-course-page .dsh-lb-study-field select{font-size:13px;height:34px;}',
      '.dsh-lb-course-page .dsh-lb-study-modes button{font-size:12px;height:30px;}',
      '.dsh-lb-course-page .dsh-lb-study-file{font-size:12px;min-height:28px;}',
      '.dsh-lb-course-page .dsh-lb-study-files-hint{font-size:10.5px;line-height:16px;}',
      '.dsh-lb-course-page .dsh-lb-muted{font-size:12px;line-height:18px;}',
      '.dsh-lb-course-page .dsh-lb-item-main{font-size:13px;line-height:20px;}',
      '.dsh-lb-course-page .dsh-lb-card{font-size:13px;}',
      '.dsh-lb-course-page .dsh-lb-active-title{font-size:15px;line-height:22px;}',
      '.dsh-lb-course-page .dsh-lb-active-meta{font-size:12px;line-height:18px;}',
      '@media (max-width:1100px){.dsh-lb-flash-workspace .dsh-lb-flash-main{flex-direction:column;}.dsh-lb-flash-workspace .dsh-lb-flash-column{margin-right:0;}.dsh-lb-flash-workspace .dsh-lb-flash-side{position:static;left:auto;top:auto;width:min(560px,88vw);flex-direction:row;flex-wrap:wrap;margin-top:0;}.dsh-lb-flash-workspace .dsh-lb-flash-notes{height:auto;min-height:18px;flex-wrap:wrap;overflow:visible;}.dsh-lb-flash-workspace .dsh-lb-flash-grades .dsh-lb-btn{width:auto;flex:1 1 110px;}}',
      '.dsh-lb-chapters{display:flex;flex-direction:column;gap:14px;}',
      '.dsh-lb-chapter{display:flex;flex-direction:column;gap:8px;}',
      '.dsh-lb-chapter + .dsh-lb-chapter{padding-top:14px;border-top:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-lb-chapter-head{display:flex;align-items:flex-start;gap:8px;flex-wrap:wrap;}',
      '.dsh-lb-chapter-head h4{flex:1 1 auto;min-width:0;margin:0;font-size:13px;line-height:20px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-chapter-main{display:flex;flex-direction:column;gap:4px;min-width:0;flex:1 1 auto;}',
      '.dsh-lb-chapter-actions{display:flex;align-items:center;gap:6px;flex:none;flex-wrap:wrap;justify-content:flex-end;}',
      '.dsh-lb-chapter-more{align-self:flex-start;border:0;background:transparent;padding:0;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;line-height:1.5;text-align:left;cursor:pointer;}',
      '.dsh-lb-chapter-more:hover{color:var(--dsw-alias-brand-primary);}',
      '.dsh-lb-chapter-links{display:flex;align-items:center;flex-wrap:wrap;gap:10px;}',
      '.dsh-lb-sessions{margin-top:2px;padding-left:10px;border-left:2px solid var(--dsw-alias-border-l1);}',
      '.dsh-lb-sessions .dsh-lb-items{gap:4px;}',
      '.dsh-lb-session .dsh-lb-item-main{font-size:12px;color:var(--dsw-alias-label-secondary);}',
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
      '.dsh-lb-generate{display:flex;flex-direction:column;gap:12px;min-width:560px;max-width:860px;}',
      '.dsh-lb-generate-hint{margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;}',
      '.dsh-lb-generate-kinds{display:flex;gap:6px;}',
      '.dsh-lb-generate-kind{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border-radius:6px;padding:6px 12px;font-size:13px;cursor:pointer;}',
      '.dsh-lb-generate-kind.is-active{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);}',
      '.dsh-lb-generate-field{display:flex;flex-direction:column;gap:4px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-generate-field textarea{width:100%;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:7px 9px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;resize:vertical;}',
      '.dsh-lb-generate-model{width:100%;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:6px 8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;}',
      '.dsh-lb-generate-title{width:100%;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:6px 8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;}',
      '.dsh-lb-generate-prices{display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap;}',
      '.dsh-lb-generate-price{display:flex;flex-direction:column;gap:3px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-generate-price input{box-sizing:border-box;width:120px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:5px 7px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;}',
      '.dsh-lb-generate-price-hint{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-generate-picker{display:flex;flex-direction:column;gap:5px;}',
      '.dsh-lb-generate-picker-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:12px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-generate-picker-label{font-weight:500;}',
      '.dsh-lb-generate-picked{color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-generate-tree-search{box-sizing:border-box;flex:1;min-width:140px;max-width:260px;height:26px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:0 8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;}',
      '.dsh-lb-generate-tree{max-height:260px;overflow:auto;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:6px 8px;background:var(--dsw-alias-bg-layer-1);}',
      '.dsh-lb-generate-tree details{margin:2px 0;}',
      '.dsh-lb-generate-tree summary{cursor:pointer;font-size:12px;line-height:20px;color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-generate-tree-root{padding:5px 0 7px;border-bottom:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-lb-generate-tree-root:last-child{border-bottom:0;}',
      '.dsh-lb-generate-tree-root-head{font-size:12px;line-height:20px;font-weight:600;color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-generate-tree-node{margin-left:12px;}',
      '.dsh-lb-generate-tree-file{display:flex;align-items:center;gap:6px;margin-left:24px;font-size:12px;line-height:20px;color:var(--dsw-alias-label-secondary);cursor:pointer;}',
      '.dsh-lb-generate-tree-file.is-picked{color:var(--dsw-alias-brand-primary);}',
      '.dsh-lb-generate-progress{margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;}',
      '.dsh-lb-generate-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}',
      '.dsh-lb-generate-saved{font-size:12px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-generate-error{margin:0;color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:18px;}',
      '.dsh-lb-generate-preview{display:flex;flex-direction:column;gap:6px;min-width:0;}',
      '.dsh-lb-generate-preview-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-generate-preview pre{margin:0;max-height:320px;overflow:auto;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:10px;background:var(--dsw-alias-bg-layer-2);font-size:12px;line-height:18px;white-space:pre-wrap;word-break:break-word;}',
      '.dsh-lb-generate-structured{display:flex;flex-direction:column;gap:10px;max-height:420px;overflow:auto;padding-right:2px;}',
      '.dsh-lb-generate-structured-title{font-size:14px;font-weight:600;line-height:20px;}',
      '.dsh-lb-generate-question,.dsh-lb-generate-card{display:flex;flex-direction:column;gap:6px;padding:9px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:var(--dsw-alias-bg-layer-1);}',
      '.dsh-lb-generate-question-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-generate-question-stem{font-size:13px;line-height:20px;}',
      '.dsh-lb-generate-options{display:flex;flex-direction:column;gap:3px;}',
      '.dsh-lb-generate-option{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-generate-question-meta{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-generate-answer-hint{margin:0;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-generate-card-line{font-size:12px;line-height:19px;}',
      '.dsh-lb-generate-summary{margin:0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-generate-section h4{margin:0 0 3px;font-size:13px;line-height:19px;}',
      '.dsh-lb-generate-section ul,.dsh-lb-generate-tips ul{margin:0;padding-left:20px;font-size:12px;line-height:19px;}',
      '.dsh-lb-generate-tips{font-size:12px;line-height:19px;}',
      '.dsh-lb-generate-raw{margin-top:2px;font-size:12px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-generate-raw summary{cursor:pointer;}',
      '.dsh-lb-quiz-page{display:flex;flex-direction:column;gap:14px;padding:16px 18px;overflow:auto;}',
      '.dsh-lb-overview-summary{margin:0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-quiz-repair{border:1px solid var(--dsw-alias-border-l1);border-radius:5px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;padding:2px 6px;cursor:pointer;}',
      '.dsh-lb-quiz-head{display:flex;align-items:center;justify-content:space-between;gap:12px;}',
      '.dsh-lb-quiz-head h2{margin:0;font-size:18px;}',
      '.dsh-lb-quiz-actions{display:flex;gap:8px;}',
      '.dsh-lb-quiz-layout{display:grid;grid-template-columns:260px minmax(0,1fr);gap:16px;align-items:start;}',
      '.dsh-lb-quiz-list{display:flex;flex-direction:column;gap:10px;position:sticky;top:0;}',
      '.dsh-lb-quiz-select-label{display:flex;flex-direction:column;gap:5px;font-size:12px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-quiz-select-label select{border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:6px 8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-quiz-main{display:flex;flex-direction:column;gap:12px;min-width:0;}',
      '.dsh-lb-quiz-title{font-size:15px;font-weight:600;}',
      '.dsh-lb-quiz-title-row{display:flex;align-items:center;gap:10px;}',
      '.dsh-lb-quiz-rename{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}',
      '.dsh-lb-quiz-rename-input{min-width:220px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:6px 8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;}',
      '.dsh-lb-quiz-items{display:flex;flex-direction:column;gap:12px;margin:0;padding-left:22px;}',
      '.dsh-lb-quiz-item{display:flex;flex-direction:column;gap:8px;padding:10px 0;border-bottom:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-lb-quiz-question{display:flex;gap:8px;font-size:13px;line-height:20px;}',
      '.dsh-lb-quiz-number{flex:none;font-weight:600;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-quiz-options{display:flex;flex-direction:column;gap:5px;}',
      '.dsh-lb-quiz-option{text-align:left;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:6px 9px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:13px;line-height:18px;cursor:pointer;}',
      '.dsh-lb-quiz-option.is-on{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);}',
      '.dsh-lb-quiz-blank,.dsh-lb-quiz-short{border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:6px 8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;}',
      '.dsh-lb-quiz-blanks{display:flex;flex-wrap:wrap;gap:6px;}',
      '.dsh-lb-quiz-outcome{font-size:12px;line-height:18px;}',
      '.dsh-lb-quiz-outcome .is-correct{color:var(--dsw-alias-state-success-primary);}',
      '.dsh-lb-quiz-outcome .is-wrong{color:var(--dsw-alias-state-error-primary);}',
      '.dsh-lb-quiz-outcome .is-ungraded{color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-quiz-self{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px;line-height:18px;}',
      '.dsh-lb-quiz-self .is-correct{color:var(--dsw-alias-state-success-primary);}',
      '.dsh-lb-quiz-self .is-wrong{color:var(--dsw-alias-state-error-primary);}',
      '.dsh-lb-quiz-reference{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-quiz-result{display:flex;align-items:center;gap:12px;font-size:13px;}',
      '.dsh-lb-quiz-empty{display:flex;flex-direction:column;gap:10px;align-items:flex-start;}',
      '.dsh-lb-quiz-history{display:flex;flex-direction:column;gap:5px;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-lb-quiz-history h3{margin:0;font-size:12px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-quiz-history-row{display:flex;flex-direction:column;gap:2px;padding:4px 0;}',
      '.dsh-lb-quiz-history-main{font-size:12px;line-height:18px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-quiz-history-meta{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);}',
      '@media (max-width:900px){.dsh-lb-quiz-layout{grid-template-columns:minmax(0,1fr);}}',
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
      '/* v2 */ .dsh-lb-page{flex-direction:column;background:transparent;} .dsh-lb-list{width:auto;flex:none;border-right:0;border-bottom:1px solid var(--dsw-alias-border-l1);} .dsh-lb-list-head{justify-content:flex-start;align-items:center;gap:14px;padding:18px 24px 10px;} .dsh-lb-list-head h1{font-size:18px;font-weight:600;letter-spacing:.01em;} .dsh-lb-list-scroll{overflow-x:auto;overflow-y:hidden;padding:0 20px 12px;} .dsh-lb-rows{flex-direction:row;gap:8px;align-items:stretch;} .dsh-lb-rows > li{flex:0 0 244px;min-width:0;} .dsh-lb-row{grid-template-columns:32px minmax(0,1fr) auto;align-items:center;padding:10px 12px;border-radius:12px;border:1px solid transparent;} .dsh-lb-row:hover{background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);} .dsh-lb-row[aria-current="true"]{background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);border-color:var(--dsw-alias-border-l2);} .dsh-lb-avatar{grid-column:1;grid-row:1 / span 2;width:32px;height:32px;font-size:13px;} .dsh-lb-avatar--lg{width:44px;height:44px;font-size:17px;} .dsh-lb-row-main{grid-column:2;grid-row:1;} .dsh-lb-row-course{font-size:13.5px;font-weight:600;} .dsh-lb-row-teacher{font-size:11.5px;} .dsh-lb-row-time{grid-column:3;grid-row:1;justify-self:end;font-size:11px;} .dsh-lb-row-bar{grid-column:2 / span 2;grid-row:2;margin-top:8px;} .dsh-lb-bar{height:8px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-border-l1) 70%,transparent);} .dsh-lb-bar--mini{height:3px;border-radius:999px;} .dsh-lb-segment{border-radius:999px;} .dsh-lb-detail-inner{max-width:1080px;gap:18px;padding:26px clamp(20px,3vw,34px) 56px;} .dsh-lb-head{gap:16px;align-items:center;} .dsh-lb-head-text h2{font-size:21px;line-height:28px;font-weight:650;letter-spacing:.01em;} .dsh-lb-head-meta{font-size:12.5px;margin-top:4px;} .dsh-lb-head-path{font-size:11.5px;opacity:.75;margin-top:4px;} .dsh-lb-head-path + .dsh-lb-head-path{display:none;} .dsh-lb-head-actions{gap:8px;} .dsh-lb-card{border-color:var(--dsw-alias-border-l2);background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);border-radius:14px;padding:16px 18px;gap:12px;} .dsh-lb-card-head h3{font-size:11.5px;font-weight:600;letter-spacing:.08em;color:var(--dsw-alias-label-secondary);} .dsh-lb-card-note{font-size:11.5px;} .dsh-lb-active-list{gap:0;} .dsh-lb-active{border:0;border-radius:0;background:transparent;padding:12px 0;} .dsh-lb-active + .dsh-lb-active{border-top:1px solid var(--dsw-alias-border-l1);} .dsh-lb-active-title{font-size:14.5px;font-weight:600;} .dsh-lb-tags{font-size:11.5px;gap:10px;} .dsh-lb-grid{display:block;column-count:2;column-gap:16px;} .dsh-lb-grid > .dsh-lb-card{break-inside:avoid;margin:0 0 16px;} .dsh-lb-grid > .dsh-lb-card:last-child{margin-bottom:0;} .dsh-lb-units{gap:0;} .dsh-lb-unit{border:0;border-radius:0;background:transparent;padding:10px 0;border-top:1px solid var(--dsw-alias-border-l1);} .dsh-lb-units > .dsh-lb-unit:first-child{border-top:0;} .dsh-lb-unit-title{font-size:13.5px;} .dsh-lb-chapter + .dsh-lb-chapter{padding-top:16px;margin-top:2px;} .dsh-lb-btn{height:30px;border-radius:9px;font-size:12.5px;background:transparent;border-color:color-mix(in srgb,var(--dsw-alias-border-l2) 75%,transparent);} .dsh-lb-btn:hover{background:var(--dsw-alias-bg-layer-2);} .dsh-lb-btn--sm{height:26px;font-size:12px;padding:0 9px;} .dsh-lb-btn--primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,rgba(255,255,255,1));} .dsh-lb-btn--primary:hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 88%,#000);} .dsh-lb-card > .dsh-lb-bar{max-width:560px;} .dsh-lb-levels{gap:4px;} .dsh-lb-level{height:22px;font-size:11px;opacity:.5;transition:opacity .12s ease;} .dsh-lb-level[aria-pressed="true"]{opacity:1;background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l2);} .dsh-lb-item:hover .dsh-lb-level,.dsh-lb-levels:focus-within .dsh-lb-level{opacity:1;} .dsh-lb-file{font-size:12px;padding:2px 0;} .dsh-lb-path{font-size:11px;opacity:.8;} @media (max-width:900px){ .dsh-lb-list{max-height:none;} .dsh-lb-grid{column-count:1;} .dsh-lb-detail-inner{padding-top:20px;} } @media (max-width:640px){ .dsh-lb-rows > li{flex-basis:200px;} }',
      '/* v2b */ .dsh-lb-root-toggle{cursor:pointer;} .dsh-lb-root-more{display:inline-flex;align-items:center;gap:4px;margin:2px 0 0;padding:2px 0;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;cursor:pointer;} .dsh-lb-root-more:hover{color:var(--dsw-alias-brand-primary);}',
      '/* classroom */ .dsh-lb-classroom{display:flex;flex-direction:column;width:100%;height:100%;min-width:0;min-height:0;overflow:hidden;background:transparent;color:var(--dsw-alias-label-primary);font-size:var(--dsw-font-markdown-base-font-size,1rem);line-height:1.9;}',
      '.dsh-cr-head{display:flex;align-items:center;gap:18px;flex:none;height:56px;min-height:56px;box-sizing:border-box;padding:0 clamp(16px,3vw,32px);border-bottom:1px solid var(--dsw-alias-border-l1);background:transparent;}',
      '.dsh-cr-back{display:inline-flex;align-items:center;height:28px;padding:0 10px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12.5px;line-height:1;white-space:nowrap;cursor:pointer;}',
      '.dsh-cr-back:hover{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);}',
      '.dsh-cr-teacher{display:flex;align-items:center;gap:10px;min-width:0;}',
      '.dsh-cr-model-hint{margin-left:auto;display:flex;align-items:center;gap:8px;min-width:0;max-width:min(52vw,560px);padding:4px 8px 4px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 55%,transparent);color:var(--dsw-alias-label-secondary);font-size:11.5px;line-height:18px;}',
      '.dsh-cr-model-hint-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-cr-model-apply{flex:none;padding:2px 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 14%,transparent);color:var(--dsw-alias-label-primary);font:inherit;font-size:11.5px;line-height:18px;cursor:pointer;}',
      '.dsh-cr-model-apply:hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 24%,transparent);}',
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
      '.dsh-cr-start{height:34px;padding:0 16px;border:0;border-radius:999px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,rgba(255,255,255,1));font:inherit;font-size:13px;cursor:pointer;}',
      '.dsh-cr-hint{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-cr-composer-wrap{flex:none;padding:10px 0 20px;background:transparent;}',
      '.dsh-cr-composer-body{display:flex;justify-content:flex-start;gap:20px;padding:0 32px;box-sizing:border-box;}',
      '.dsh-cr-composer-body > .dsh-cr-column{flex:1 1 auto;max-width:1000px;min-width:0;}',
      '.dsh-cr-composer{display:flex;flex-direction:column;gap:6px;padding:10px 12px 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:18px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);}',
      '.dsh-cr-composer:focus-within{border-color:var(--dsw-alias-brand-primary);}',
      '.dsh-cr-textarea{width:100%;min-height:44px;max-height:220px;box-sizing:border-box;padding:0;border:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:var(--dsw-font-markdown-base-font-size,1rem);line-height:1.7;resize:vertical;outline:none;}',
      '.dsh-cr-textarea::placeholder{color:var(--dsw-alias-label-secondary);}',
      '.dsh-cr-composer-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;}',
      '.dsh-cr-attach{max-height:240px;overflow:auto;margin:0 0 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-2);}',
      '.dsh-cr-attach-head{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid var(--dsw-alias-border-l1);font-size:12px;}',
      '.dsh-cr-attach-count{margin-left:auto;color:var(--dsw-alias-label-secondary);font-size:10.5px;}',
      '.dsh-cr-attach-close{width:22px;height:22px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:15px;cursor:pointer;}',
      '.dsh-cr-attach-search{width:calc(100% - 20px);height:28px;margin:8px 10px 4px;padding:0 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;}',
      '.dsh-cr-attach-list{max-height:160px;overflow:auto;padding:4px 10px 8px;}',
      '.dsh-cr-attach-group{margin-top:6px;}',
      '.dsh-cr-attach-root{margin:0 0 3px;color:var(--dsw-alias-label-secondary);font-size:10px;line-height:15px;}',
      '.dsh-cr-attach-row{display:flex;align-items:center;gap:6px;min-height:26px;padding:0 4px;border-radius:5px;color:var(--dsw-alias-label-primary);font-size:11px;cursor:pointer;}',
      '.dsh-cr-attach-row:hover,.dsh-cr-attach-row.is-checked{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent);}',
      '.dsh-cr-attach-row input{width:12px;height:12px;accent-color:var(--dsw-alias-brand-primary);}',
      '.dsh-cr-attach-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-cr-attach-chips{display:flex;flex-wrap:wrap;gap:5px;margin:0 0 6px;}',
      '.dsh-cr-attach-chip{display:inline-flex;align-items:center;gap:4px;max-width:260px;padding:3px 7px;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-size:10px;line-height:15px;}',
      '.dsh-cr-attach-remove{border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:14px;cursor:pointer;}',
      '.dsh-cr-attach-error{margin:0 0 6px;color:var(--dsw-alias-state-error-primary);font-size:10.5px;}',
      '.dsh-cr-attachbtn{height:26px;padding:0 9px;border:1px solid var(--dsw-alias-border-l2);border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:10.5px;cursor:pointer;}',
      '.dsh-cr-send{height:32px;min-width:64px;padding:0 14px;border:0;border-radius:10px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,rgba(255,255,255,1));font:inherit;font-size:12.5px;cursor:pointer;}',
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
      '.dsh-cr-quiz-submit{height:32px;padding:0 14px;border:0;border-radius:10px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,rgba(255,255,255,1));font:inherit;font-size:12.5px;cursor:pointer;}',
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
      '.dsh-cr-walk{--walk-note:380px;}',
      '.dsh-cr-walk-row{display:grid;grid-template-columns:38px minmax(0,1fr) 12px var(--walk-note);column-gap:0;align-items:stretch;padding:1px 6px;margin:0 -6px;border-radius:6px;}',
      '.dsh-cr-walk-row:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 5%,transparent);}',
      '.dsh-cr-walk-no{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px;line-height:1.7;color:var(--dsw-alias-label-secondary);text-align:right;user-select:none;padding-right:12px;}',
      '.dsh-cr-walk-code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px;line-height:1.7;white-space:pre;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;color:var(--dsw-alias-label-primary);padding-right:10px;}',
      '.dsh-cr-pseudo{margin:4px 0 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);overflow:hidden;}',
      '.dsh-cr-pseudo-head{display:flex;align-items:center;gap:8px;padding:6px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-cr-pseudo-body{margin:0;padding:10px 12px;overflow-x:auto;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px;line-height:1.7;white-space:pre;color:var(--dsw-alias-label-primary);}',
      '.dsh-cr-walk-code::-webkit-scrollbar{height:0;width:0;}',
      '.dsh-cr-walk-note{font-size:14px;line-height:1.6;min-width:0;overflow-wrap:anywhere;color:var(--dsw-alias-label-primary);align-self:start;padding-left:24px;}',
      '.dsh-cr-walk-grip{position:relative;width:12px;margin:0 7px;align-self:stretch;cursor:col-resize;touch-action:none;background:transparent;outline:none;}',
      '.dsh-cr-walk-grip::before{content:"";position:absolute;left:50%;top:0;bottom:0;width:1px;background:var(--dsw-alias-border-l2);opacity:.75;transition:opacity .12s,background .12s;}',
      '.dsh-cr-walk-grip:hover::before,.dsh-cr-walk-grip:focus-visible::before{background:var(--dsw-alias-brand-primary);opacity:1;}',
      '.dsh-cr-walk-grip:focus-visible{box-shadow:inset 0 0 0 1px var(--dsw-alias-brand-primary);border-radius:4px;}',
      '.dsh-cr-walk-note code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;padding:1px 5px;border-radius:5px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent);}',
      '.dsh-cr-walk-note .katex{font-size:1em;}',
      '/* light syntax tint for the walkthrough column; slightly brighter in dark mode */ .dsh-cr-tok--kw{color:#7c3aed;} .dsh-cr-tok--fn{color:#0e7490;} .dsh-cr-tok--st{color:#047857;} .dsh-cr-tok--nm{color:#b45309;} .dsh-cr-tok--cm{color:#6b7280;font-style:italic;} .dsh-cr-tok--op{color:#4b5563;} body[data-ds-dark-theme] .dsh-cr-tok--kw{color:#c4b5fd;} body[data-ds-dark-theme] .dsh-cr-tok--fn{color:#67e8f9;} body[data-ds-dark-theme] .dsh-cr-tok--st{color:#86efac;} body[data-ds-dark-theme] .dsh-cr-tok--nm{color:#fcd34d;} body[data-ds-dark-theme] .dsh-cr-tok--cm{color:#8b919c;} body[data-ds-dark-theme] .dsh-cr-tok--op{color:#9aa0aa;}',
      '.dsh-cr-walk-narrow .dsh-cr-pre{margin:0;}',
      '.dsh-cr-walk-list{margin:0;padding-left:22px;display:flex;flex-direction:column;gap:4px;}',
      '.dsh-cr-walk-list-item{font-size:14px;line-height:1.6;}',
      '.dsh-cr-visual{display:block;margin:4px 0 14px;padding:8px 8px 4px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);}',
      '.dsh-cr-visual-frame{display:block;width:100%;border:0;border-radius:6px;background:transparent;}',
      '.dsh-cr-visual-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:2px 2px 0;}',
      '.dsh-cr-visual-chip{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-cr-visual-open{height:22px;padding:0 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;cursor:pointer;}',
      '.dsh-cr-visual-open:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2);}',
      '.dsh-cr-visual-hold{display:flex;align-items:center;justify-content:center;width:100%;border:1px dashed var(--dsw-alias-border-l2);border-radius:6px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 40%,transparent);color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer;}',
      '.dsh-cr-visual-hold:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-brand-primary);}',
      '.dsh-cr-walk-ref{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;color:var(--dsw-alias-label-secondary);}',
      '@media (max-width:860px){.dsh-cr-walk-wide{display:none;}.dsh-cr-walk-narrow{display:flex;flex-direction:column;gap:12px;}}',
      '@media (max-width:1180px){.dsh-cr-outline{display:none;}}',
      '@media (max-width:640px){.dsh-cr-head{gap:10px;}.dsh-cr-back{font-size:12px;}}',
      '/* addendum-collapse */ .dsh-lb-addendum-text--clamped{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;} .dsh-lb-addendum-toggle{border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:20px;padding:0 4px;cursor:pointer;} .dsh-lb-addendum-toggle:hover{color:var(--dsw-alias-brand-primary);}',
      '/* black-dialog */ .dsh-lb-dialog{background:#121316;color:#e9e7e4;border-color:rgba(255,255,255,.10);} .dsh-lb-dialog-head,.dsh-lb-dialog-foot{border-color:rgba(255,255,255,.08);} .dsh-lb-input,.dsh-lb-select,.dsh-lb-textarea{background:#0b0c0e;color:#e9e7e4;border-color:rgba(255,255,255,.13);} .dsh-lb-note-preview{background:#0b0c0e;border:1px solid rgba(255,255,255,.10);border-radius:10px;padding:12px 14px;} .dsh-lb-dialog .dsh-lb-btn{background:#1a1c20;border-color:rgba(255,255,255,.14);color:#e9e7e4;}',
      '/* personas */ .dsh-lb-personas{display:flex;align-items:center;gap:8px;padding:0 24px 12px;overflow-x:auto;overflow-y:hidden;} .dsh-lb-persona-chip{display:inline-flex;align-items:center;gap:6px;flex:none;height:30px;padding:0 10px 0 5px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 55%,transparent);color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:1;cursor:pointer;} .dsh-lb-persona-chip:hover{border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);} .dsh-lb-persona-chip--on{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 60%,transparent);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,transparent);color:var(--dsw-alias-label-primary);} .dsh-lb-persona-chip .dsh-lb-avatar{width:22px;height:22px;font-size:10px;grid-column:auto;grid-row:auto;} .dsh-lb-persona-chip-name{font-weight:600;} .dsh-lb-persona-chip-count{color:var(--dsw-alias-label-secondary);font-size:11px;}',
      '/* persona-row */ .dsh-lb-row{grid-template-rows:auto auto auto;} .dsh-lb-row .dsh-lb-avatar{grid-row:1 / span 3;align-self:center;} .dsh-lb-row-persona{grid-column:2 / span 2;grid-row:2;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;} .dsh-lb-row-bar{grid-row:3;} .dsh-lb-list-empty{display:flex;flex-direction:column;align-items:flex-start;gap:10px;padding:8px 4px;} .dsh-lb-head-persona{margin:2px 0 0;font-size:12px;color:var(--dsw-alias-label-secondary);} .dsh-lb-head-persona .dsh-lb-avatar{display:inline-flex;width:16px;height:16px;margin-right:5px;font-size:9px;vertical-align:-3px;} .dsh-lb-field-hint{margin-top:4px;font-size:11.5px;line-height:1.5;color:var(--dsw-alias-label-secondary);}',
      '/* persona-manager */ .dsh-lb-dialog--personas{width:min(940px,94vw);} .dsh-lb-persona-manager{display:flex;gap:18px;min-height:420px;} .dsh-lb-persona-list{flex:0 0 208px;display:flex;flex-direction:column;gap:4px;min-width:0;padding-right:14px;border-right:1px solid var(--dsw-alias-border-l1);overflow-y:auto;max-height:58vh;} .dsh-lb-persona-list-title{margin:0 0 6px;font-size:11px;letter-spacing:.08em;color:var(--dsw-alias-label-secondary);} .dsh-lb-persona-item{display:flex;align-items:flex-start;gap:8px;width:100%;box-sizing:border-box;padding:8px;border:1px solid transparent;border-radius:10px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;} .dsh-lb-persona-item:hover{background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);} .dsh-lb-persona-item--on{border-color:var(--dsw-alias-border-l2);background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 70%,transparent);} .dsh-lb-persona-item .dsh-lb-avatar{width:26px;height:26px;font-size:11px;flex:none;grid-column:auto;grid-row:auto;} .dsh-lb-persona-item-text{display:flex;flex-direction:column;gap:2px;min-width:0;} .dsh-lb-persona-item-name{font-size:12.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;} .dsh-lb-persona-item-tagline{font-size:10.5px;line-height:1.4;color:var(--dsw-alias-label-secondary);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;} .dsh-lb-persona-item-badge{font-size:10px;color:var(--dsw-alias-label-secondary);} .dsh-lb-persona-form{flex:1;min-width:0;display:flex;flex-direction:column;gap:10px;max-height:58vh;overflow-y:auto;} .dsh-lb-persona-form-head h3{margin:0;font-size:15px;} .dsh-lb-persona-hint{margin:4px 0 0;font-size:11.5px;line-height:1.6;color:var(--dsw-alias-label-secondary);} .dsh-lb-textarea--persona{min-height:300px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;line-height:1.65;}',
      '/* restart */ .dsh-lb-restart{align-items:center;justify-content:center;padding:40px 24px;} .dsh-lb-restart-card{max-width:560px;display:flex;flex-direction:column;gap:12px;padding:22px 24px;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 70%,transparent);} .dsh-lb-restart-card h2{margin:0;font-size:17px;} .dsh-lb-restart-card p{margin:0;font-size:12.5px;line-height:1.7;color:var(--dsw-alias-label-secondary);} .dsh-lb-restart-card .dsh-lb-btn{align-self:flex-start;}',
      '/* course-tabs */ .dsh-lb-rows > li.dsh-lb-row-item{flex:0 0 auto;} .dsh-lb-row--name-only{display:flex;width:auto;align-items:center;padding:9px 14px;} .dsh-lb-row--name-only .dsh-lb-row-course{font-size:13.5px;font-weight:600;line-height:20px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '/* home-layout: 首页尺寸的唯一权威定义。改首页间距/高度只改这一段——它在样式表最末尾，同属性会覆盖前面所有重复规则；不要再往后面追加新块。 */',
      '.dsh-lb-home-head{width:100%;max-width:1120px;margin:0 auto;}',
      '.dsh-lb-home-body{width:100%;max-width:1120px;margin:0 auto;grid-template-columns:minmax(0,1fr) 340px;gap:22px;padding:4px 24px 22px;}',
      '.dsh-lb-home-main{gap:16px;padding-right:4px;}',
      '.dsh-lb-home-section{margin-top:0;}',
      '.dsh-lb-home-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;}',
      '.dsh-lb-home-card{height:auto;min-height:80px;padding:14px 18px;gap:14px;}',
      '.dsh-lb-home-aside{min-width:0;gap:14px;}',
      '.dsh-lb-home-panel{padding:16px;}',
      '.dsh-lb-home-panel-head{margin-bottom:10px;}',
      '.dsh-lb-home-stats{gap:8px;margin:4px 0 10px;padding-bottom:10px;}',
      '.dsh-lb-home-stats > div{padding:7px 9px;}',
      '.dsh-lb-home-subhead{margin:0 0 4px;}',
      '.dsh-lb-home-recent{padding:9px 8px;}',
      '@media (max-width:1180px){.dsh-lb-home-body{grid-template-columns:minmax(0,1fr);}.dsh-lb-home-aside{display:none;}}',
      '@media (max-width:900px){.dsh-lb-home-grid{grid-template-columns:minmax(0,1fr);}}',
      '/* breathing-room */ .dsh-lb-course-page .dsh-lb-card{padding:20px 22px;} .dsh-lb-course-page .dsh-lb-card-head{margin-bottom:14px;} .dsh-lb-progress-layout{gap:20px;padding:2px 2px 20px;} .dsh-lb-progress-top{gap:20px;} .dsh-lb-progress-bottom{gap:20px;} .dsh-lb-grid{gap:20px;} .dsh-lb-active{padding:14px 0;} .dsh-lb-active + .dsh-lb-active{border-top:1px solid var(--dsw-alias-border-l1);} .dsh-lb-legend{gap:16px;font-size:15px;line-height:22px;} .dsh-lb-kp-summary{padding:12px 0;} .dsh-lb-weak-row{padding:12px 0;} .dsh-lb-notes-row{padding:12px 0;} .dsh-lb-study-layout{gap:20px;} .dsh-lb-course-split{gap:20px;} .dsh-lb-course-side{padding:20px;gap:14px;}',
      '/* course-layout: 课程内页（资料/学习/复习/进度）统一页边距，和首页同一套：内容列 1120 居中、左右 24；两个分栏面板都撑满高度。本段在样式表最后，优先生效。 */',
      '.dsh-lb-course-page{box-sizing:border-box;width:100%;max-width:1120px;margin:0 auto;padding:0 24px;}',
      '.dsh-lb-course-head{padding:12px 0 10px;}',
      '.dsh-lb-course-tabs{gap:26px;}',
      '.dsh-lb-course-body{display:flex;flex-direction:column;min-height:0;padding:14px 0 20px;}',
      '.dsh-lb-course-body > *{flex:1 1 auto;min-height:0;}',
      '.dsh-lb-course-review{display:flex;flex-direction:column;min-height:0;}',
      '.dsh-lb-study-layout{height:100%;align-items:stretch;}',
      '.dsh-lb-study-sessions{align-self:stretch;height:100%;}',
      '.dsh-lb-study-main{align-self:stretch;height:100%;}',
      '.dsh-lb-course-split{height:100%;align-items:stretch;}',
      '.dsh-lb-course-side{align-self:stretch;height:100%;}',
      '.dsh-lb-progress-layout{height:100%;}',
      '.dsh-lb-flash-workspace{min-height:0;}',
      '/* P3 library */ .dsh-lb-library-tab{display:flex;flex-direction:column;height:100%;min-height:0;}',
      '.dsh-lb-library-columns{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,.85fr);gap:16px;flex:1;min-height:0;}',
      '.dsh-lb-library-browser,.dsh-lb-library-preview{display:flex;flex-direction:column;min-height:0;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 66%,transparent);overflow:hidden;}',
      '.dsh-lb-library-browser-head,.dsh-lb-library-preview-title{display:flex;align-items:center;gap:10px;padding:14px 16px 8px;}',
      '.dsh-lb-library-browser-head h3,.dsh-lb-library-preview-title{margin:0;font-size:16px;line-height:22px;font-weight:600;}',
      '.dsh-lb-library-browser-head span{margin-left:auto;color:var(--dsw-alias-label-secondary);font-size:13px;}',
      '.dsh-lb-library-preview-title{padding-bottom:10px;border-bottom:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-lb-library-preview-tab{border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;line-height:20px;padding:2px 0;margin-right:14px;cursor:pointer;}',
      '.dsh-lb-library-preview-tab.is-active{color:var(--dsw-alias-label-primary);font-weight:600;border-bottom:2px solid var(--dsw-alias-brand-primary);}',
      '.dsh-lb-library-overview{display:flex;flex-direction:column;gap:8px;padding:12px 14px 16px;overflow:auto;}',
      '.dsh-lb-library-overview-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;}',
      '.dsh-lb-library-overview-head h4{margin:0;font-size:15px;line-height:22px;overflow-wrap:anywhere;}',
      '.dsh-lb-library-overview-actions{display:flex;gap:6px;flex:none;}',
      '.dsh-lb-library-overview-meta{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-library-overview-coverage{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-library-overview-stale{font-size:11px;line-height:16px;color:var(--dsw-alias-state-warning-primary, #d6a84b);}',
      '.dsh-lb-library-overview-range{display:flex;align-items:center;gap:8px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-library-overview-model{display:flex;align-items:center;gap:8px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-library-overview-model select{box-sizing:border-box;flex:1;min-width:0;max-width:280px;height:28px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:0 7px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;}',
      '.dsh-lb-library-overview-range input{box-sizing:border-box;flex:1;max-width:220px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:5px 7px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;}',
      '.dsh-lb-library-overview-range input:disabled{opacity:.55;cursor:not-allowed;}',
      '.dsh-lb-library-overview-section h5{margin:2px 0 3px;font-size:12px;line-height:18px;}',
      '.dsh-lb-library-overview-section ul,.dsh-lb-library-overview-tips ul{margin:0;padding-left:18px;font-size:12px;line-height:19px;}',
      '.dsh-lb-library-overview-locations{margin-top:3px;padding-left:2px;font-size:11px;line-height:17px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-library-overview-locations.is-missing{color:var(--dsw-alias-state-warning-primary, #d6a84b);}',
      '.dsh-lb-library-overview-tips{font-size:12px;line-height:19px;}',
      '.dsh-lb-library-search{height:32px;margin:0 16px 8px;padding:0 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;}',
      '.dsh-lb-library-scroll{flex:1;min-height:0;overflow:auto;padding:4px 12px 12px;}',
      '.dsh-lb-library-more{margin:4px 0 6px 20px;}',
      '.dsh-lb-library-scroll button:focus-visible,.dsh-lb-library-preview-tab:focus-visible,.dsh-lb-library-preview-title button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;}',
      '.dsh-lb-library-root{margin-top:8px;}',
      '.dsh-lb-library-root-head{display:flex;align-items:center;gap:8px;}',
      '.dsh-lb-library-root-toggle{border:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;font-weight:600;line-height:21px;padding:2px 0;cursor:pointer;text-align:left;}',
      '.dsh-lb-library-root-count{color:var(--dsw-alias-label-secondary);font-size:12px;margin-left:auto;}',
      '.dsh-lb-library-root-path{margin:0 0 2px 16px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-library-directory{margin:4px 0 2px 12px;}',
      '.dsh-lb-library-directory > summary{cursor:pointer;list-style:none;user-select:none;}',
      '.dsh-lb-library-directory > summary::-webkit-details-marker{display:none;}',
      '.dsh-lb-library-directory > summary::before{content:"▸";display:inline-block;width:12px;color:var(--dsw-alias-label-tertiary);}',
      '.dsh-lb-library-directory[open] > summary::before{content:"▾";}',
      '.dsh-lb-library-directory-name{margin:6px 0 3px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;}',
      '.dsh-lb-library-file{display:flex;align-items:center;gap:7px;min-height:30px;padding:2px 6px;border-radius:6px;color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-library-file:hover,.dsh-lb-library-file.is-preview{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 9%,transparent);}',
      '.dsh-lb-library-file.is-checked{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 13%,transparent);}',
      '.dsh-lb-library-file input{width:13px;height:13px;flex:none;accent-color:var(--dsw-alias-brand-primary);}',
      '.dsh-lb-library-file-name{display:flex;align-items:center;gap:7px;min-width:0;flex:1;border:0;background:transparent;color:inherit;font:inherit;font-size:13px;line-height:20px;text-align:left;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-library-file-ext{flex:none;padding:1px 5px;border:1px solid var(--dsw-alias-border-l1);border-radius:4px;color:var(--dsw-alias-label-secondary);font-size:10px;line-height:14px;}',
      '.dsh-lb-library-footer{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 12px;border-top:1px solid var(--dsw-alias-border-l1);background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 34%,transparent);}',
      '.dsh-lb-library-footer-count{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;}',
      '.dsh-lb-library-footer-hint{margin-left:auto;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;}',
      '.dsh-lb-library-preview{overflow:auto;padding-bottom:12px;}',
      '.dsh-lb-library-preview-title{flex:none;}',
      '.dsh-lb-library-preview-empty{margin:auto;padding:24px;color:var(--dsw-alias-label-secondary);font-size:14px;line-height:22px;text-align:center;}',
      '.dsh-lb-library-preview-head{display:flex;align-items:flex-start;gap:10px;padding:14px 16px 8px;}',
      '.dsh-lb-library-preview-head h4{margin:0;font-size:16px;line-height:23px;font-weight:600;overflow-wrap:anywhere;}',
      '.dsh-lb-library-preview-path{margin:4px 0 0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;overflow-wrap:anywhere;}',
      '.dsh-lb-library-type{flex:none;padding:5px 7px;border-radius:7px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 15%,transparent);color:var(--dsw-alias-label-primary);font-size:11px;line-height:15px;font-weight:600;}',
      '.dsh-lb-library-preview-meta{display:flex;flex-wrap:wrap;gap:4px 12px;padding:0 16px 10px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;}',
      '.dsh-lb-library-focus-location{margin:0 16px 8px;padding:5px 8px;border-left:2px solid var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2);font-size:11px;line-height:17px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-library-binary{margin:0 16px 12px;padding:12px;border:1px dashed var(--dsw-alias-border-l2);border-radius:9px;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:21px;}',
      '.dsh-lb-library-pdf{display:block;width:calc(100% - 32px);height:520px;min-height:320px;margin:0 16px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:#fff;}',
      '.dsh-lb-library-pdf-wrap{display:flex;flex-direction:column;gap:7px;}',
      '.dsh-lb-library-pdf-wrap .dsh-lb-library-pdf{width:auto;margin:0 16px;}',
      '.dsh-lb-library-pdf-open{padding:0 16px;color:var(--dsw-alias-brand-primary);font-size:12px;line-height:18px;text-decoration:none;}',
      '.dsh-lb-library-excerpt{flex:1;min-height:0;margin:0 16px 12px;padding:12px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 36%,transparent);color:var(--dsw-alias-label-primary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere;overflow:auto;}',
      '.dsh-lb-library-excerpt.dsh-lb-library-excerpt-md{font-family:inherit;font-size:13px;line-height:1.65;white-space:normal;}',
      '.dsh-lb-library-preview-actions{display:flex;gap:8px;flex-wrap:wrap;padding:0 16px;}',
      '.dsh-lb-library-preview-error{margin:12px 16px;color:var(--dsw-alias-state-error-primary);font-size:13px;line-height:21px;}',
      '.dsh-lb-study-file-chips{display:flex;flex-wrap:wrap;gap:5px;}',
      '.dsh-lb-study-file-chip{display:inline-flex;align-items:center;gap:5px;max-width:260px;padding:4px 7px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 40%,transparent);font-size:12px;line-height:17px;}',
      '.dsh-lb-study-file-chip > span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-study-file-remove{border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:15px;line-height:15px;cursor:pointer;padding:0 1px;}',
      '.dsh-lb-study-file-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:6px;}',
      '@media (max-width:1000px){.dsh-lb-library-columns{grid-template-columns:minmax(0,1fr);}.dsh-lb-library-preview{min-height:260px;}}',
      '/* P3 progress */ .dsh-lb-progress-dashboard{height:100%;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:16px;padding-bottom:4px;}',
      '.dsh-lb-progress-next{display:flex;align-items:center;gap:14px;padding:16px 18px;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,var(--dsw-alias-bg-layer-1));}',
      '.dsh-lb-progress-next-icon{flex:none;display:flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:50%;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 22%,transparent);color:var(--dsw-alias-label-primary);font-size:13px;}',
      '.dsh-lb-progress-next-text{min-width:0;flex:1;}',
      '.dsh-lb-progress-next-kicker{margin:0 0 2px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:17px;}',
      '.dsh-lb-progress-next h3{margin:0;font-size:17px;line-height:25px;font-weight:600;}',
      '.dsh-lb-progress-next p{margin:3px 0 0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px;}',
      '.dsh-lb-progress-main{display:grid;grid-template-columns:minmax(0,1.12fr) minmax(0,.88fr);gap:16px;align-items:start;}',
      '.dsh-lb-progress-panel{min-width:0;padding:16px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 66%,transparent);}',
      '.dsh-lb-progress-panel-head{display:flex;align-items:center;gap:10px;margin-bottom:12px;}',
      '.dsh-lb-progress-panel-head h3{margin:0;font-size:16px;line-height:23px;font-weight:600;}',
      '.dsh-lb-progress-panel-head > span{margin-left:auto;color:var(--dsw-alias-label-secondary);font-size:12px;}',
      '.dsh-lb-progress-chapter-list{display:flex;flex-direction:column;gap:12px;}',
      '.dsh-lb-progress-chapter{padding:12px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 26%,transparent);}',
      '.dsh-lb-progress-chapter-head{display:flex;align-items:center;gap:8px;}',
      '.dsh-lb-progress-chapter-title{font-size:14px;line-height:21px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-progress-chapter-meta{margin:5px 0 8px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;}',
      '.dsh-lb-progress-chapter-actions{display:flex;justify-content:flex-end;margin-top:8px;}',
      '.dsh-lb-progress-select{max-width:220px;height:30px;margin-left:auto;padding:0 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;}',
      '.dsh-lb-progress-segments{display:flex;gap:4px;margin-bottom:10px;padding:3px;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 40%,transparent);}',
      '.dsh-lb-progress-segment{flex:1;height:28px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer;}',
      '.dsh-lb-progress-segment.is-active{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);}',
      '.dsh-lb-progress-knowledge-scroll{display:flex;flex-direction:column;gap:5px;max-height:340px;overflow:auto;}',
      '.dsh-lb-progress-knowledge-row{display:flex;align-items:center;gap:8px;min-height:32px;padding:4px 2px;border-bottom:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-lb-progress-knowledge-row:last-child{border-bottom:0;}',
      '.dsh-lb-progress-level{flex:none;padding:2px 6px;border-radius:5px;font-size:11px;line-height:16px;}',
      '.dsh-lb-progress-level.level-mastered{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 16%,transparent);color:var(--dsw-alias-state-success-primary);}',
      '.dsh-lb-progress-level.level-basic{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 16%,transparent);color:var(--dsw-alias-state-warn-primary);}',
      '.dsh-lb-progress-level.level-needs-work{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 12%,transparent);color:var(--dsw-alias-state-error-primary);}',
      '.dsh-lb-progress-level.level-not-understood{background:color-mix(in srgb,var(--dsw-alias-label-secondary) 14%,transparent);color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-progress-knowledge-title{min-width:0;flex:1;font-size:13px;line-height:20px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-progress-knowledge-meta{flex:none;color:var(--dsw-alias-label-secondary);font-size:11px;}',
      '.dsh-lb-progress-more{align-self:flex-start;margin-top:6px;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer;padding:2px 0;}',
      '.dsh-lb-progress-embedded{max-height:340px;overflow:auto;}',
      '.dsh-lb-progress-embedded .dsh-lb-card{border:0;padding:0;background:transparent;}',
      '.dsh-lb-progress-embedded .dsh-lb-card-head{margin-bottom:8px;}',
      '.dsh-lb-progress-recent-row{display:flex;align-items:center;gap:12px;min-height:38px;padding:7px 2px;border-bottom:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-lb-progress-recent-row:last-child{border-bottom:0;}',
      '.dsh-lb-progress-recent-main{min-width:0;flex:1;font-size:13px;line-height:20px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-progress-recent-meta{flex:none;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;}',
      '.dsh-lb-progress-evidence-row{display:flex;flex-direction:column;gap:2px;padding:8px 2px;border-bottom:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-lb-progress-evidence-row:last-child{border-bottom:0;}',
      '.dsh-lb-progress-evidence-main{font-size:13px;line-height:20px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-progress-evidence-meta{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-progress-coverage-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:3px 10px;padding:8px 2px;border-bottom:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-lb-progress-panel-actions{display:flex;align-items:center;gap:6px;}',
      '.dsh-lb-progress-audit{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-progress-audit>summary{cursor:pointer;padding:4px 0;}',
      '.dsh-lb-progress-coverage-row:last-child{border-bottom:0;}',
      '.dsh-lb-progress-coverage-main{font-size:13px;line-height:20px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-lb-progress-coverage-meta{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;white-space:nowrap;}',
      '.dsh-lb-progress-coverage-bar{grid-column:1 / span 2;height:4px;border-radius:2px;background:var(--dsw-alias-bg-layer-2);overflow:hidden;}',
      '.dsh-lb-progress-coverage-next{grid-column:1 / span 2;display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-progress-coverage-bar i{display:block;height:100%;background:var(--dsw-alias-brand-primary);}',
      '.dsh-lb-progress-coverage-needs{grid-column:1 / span 2;font-size:11px;line-height:17px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-lb-progress-coverage-needs summary{cursor:pointer;}',
      '.dsh-lb-progress-coverage-needs div{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '@media (max-width:1000px){.dsh-lb-progress-main{grid-template-columns:minmax(0,1fr);}}',
      '/* composer footer: resources and card generation share the left side */ .dsh-cr-composer-foot{justify-content:flex-start;gap:8px;} .dsh-cr-attachbtn,.dsh-cr-cards{height:30px;padding:0 10px;border-radius:8px;font-size:13px;line-height:1;} .dsh-cr-send{margin-left:auto;}',
      '/* flash toolbar type scale + dark native options + flip key */ .dsh-lb-flash-workspace .dsh-lb-flash-title,.dsh-lb-flash-workspace .dsh-lb-flash-select,.dsh-lb-flash-workspace .dsh-lb-flash-select-label,.dsh-lb-flash-workspace .dsh-lb-flash-progress,.dsh-lb-flash-workspace .dsh-lb-flash-shuffle,.dsh-lb-flash-workspace .dsh-lb-flash-missing-chip{font-size:14px;line-height:20px;} .dsh-lb-flash-select{color-scheme:dark;background:rgba(11,12,14,.38);color:#e9e7e4;} .dsh-lb-flash-select option,.dsh-lb-flash-select optgroup{background:#0b0c0e;color:#e9e7e4;} .dsh-lb-flash-select option:checked{background:#1a1c20;color:#fff;}',
      '.dsh-lb-flash-flipbar{justify-content:center;} .dsh-lb-flash-flipbar .dsh-lb-btn{justify-content:space-between;gap:14px;min-width:210px;} .dsh-lb-flash-flip-key{font-size:10px;line-height:14px;padding:2px 5px;white-space:nowrap;}',
      '/* compact library preview header; PDF fills the remaining panel height */ .dsh-lb-library-preview{overflow:hidden;} .dsh-lb-library-preview-title{padding:12px 16px 8px;font-size:15px;line-height:21px;} .dsh-lb-library-preview-head{padding:10px 16px 6px;} .dsh-lb-library-preview-head h4{font-size:15px;line-height:21px;} .dsh-lb-library-preview-path{margin-top:2px;font-size:11px;line-height:16px;} .dsh-lb-library-preview-meta{padding:0 16px 8px;font-size:11px;line-height:16px;} .dsh-lb-library-pdf-wrap{flex:1;min-height:0;display:flex;flex-direction:column;gap:5px;padding-bottom:10px;} .dsh-lb-library-pdf-wrap .dsh-lb-library-pdf{flex:1;min-height:0;height:auto;width:auto;margin:0 16px;} .dsh-lb-library-pdf-open{padding:0 16px;font-size:11px;line-height:16px;}',
      '/* obsidian-like tree motion */ .dsh-lb-library-chevron{display:inline-flex;align-items:center;justify-content:center;width:14px;flex:none;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:16px;transition:transform .16s ease;} .dsh-lb-library-chevron.is-open{transform:rotate(90deg);} .dsh-lb-library-root-toggle{display:inline-flex;align-items:center;gap:6px;} .dsh-lb-library-collapse{display:grid;grid-template-rows:0fr;min-width:0;transition:grid-template-rows .18s ease;} .dsh-lb-library-collapse.is-open{grid-template-rows:1fr;} .dsh-lb-library-collapse-inner{min-height:0;overflow:hidden;} .dsh-lb-library-directory-head{display:flex;align-items:center;gap:6px;width:100%;padding:4px 0;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:18px;text-align:left;cursor:pointer;} .dsh-lb-library-directory-head:hover{color:var(--dsw-alias-label-primary);}',
      '/* low-saturation progress/level palette */ .dsh-lb-progress-level.level-mastered{background:rgba(166,184,154,.12);color:#a6b89a;} .dsh-lb-progress-level.level-basic{background:rgba(192,176,131,.12);color:#c0b083;} .dsh-lb-progress-level.level-needs-work{background:rgba(196,154,146,.12);color:#c49a92;} .dsh-lb-progress-level.level-not-understood{background:rgba(166,166,166,.10);color:#a3a3a3;} .dsh-lb-level-pill.level-mastered{color:#a6b89a;border-color:rgba(166,184,154,.38);} .dsh-lb-level-pill.level-basic{color:#c0b083;border-color:rgba(192,176,131,.38);} .dsh-lb-level-pill.level-needs-work{color:#c49a92;border-color:rgba(196,154,146,.38);} .dsh-lb-level-pill.level-not-understood{color:#a3a3a3;border-color:rgba(166,166,166,.30);} .dsh-lb-kp-bar-seg.is-on.level-mastered{background:#a6b89a;} .dsh-lb-kp-bar-seg.is-on.level-basic{background:#c0b083;} .dsh-lb-kp-bar-seg.is-on.level-needs-work{background:#c49a92;} .dsh-lb-kp-bar-seg.is-on.level-not-understood{background:#a3a3a3;} .dsh-lb-status--success .dsh-lb-dot{background:#a6b89a;} .dsh-lb-status--warn .dsh-lb-dot{background:#c0b083;} .dsh-lb-status--active .dsh-lb-dot{background:#d8a7b5;}',
      '.dsh-lb-progress-legend{display:flex;flex-wrap:wrap;gap:3px 12px;margin-top:7px;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;} .dsh-lb-progress-legend-item{display:inline-flex;align-items:center;gap:4px;} .dsh-lb-progress-legend-dot{display:inline-block;width:6px;height:6px;border-radius:50%;flex:none;} .dsh-lb-progress-legend-dot.level-mastered{background:#a6b89a;} .dsh-lb-progress-legend-dot.level-basic{background:#c0b083;} .dsh-lb-progress-legend-dot.level-needs-work{background:#c49a92;} .dsh-lb-progress-legend-dot.level-not-understood{background:#a3a3a3;}',
      '/* flash prompts and grades: low-saturation pink family */ .dsh-lb-flash-missing-chip{border-color:rgba(216,167,181,.34);background:rgba(216,167,181,.08);color:#d8b0bc;} .dsh-lb-flash-notes{height:24px;min-height:24px;gap:8px;font-size:12px;line-height:18px;} .dsh-lb-flash-notes .dsh-lb-flash-quality{display:inline-flex;align-items:center;padding:2px 8px;border:1px solid rgba(216,167,181,.24);border-radius:999px;background:rgba(216,167,181,.07);color:#d8b0bc;font-size:12px;line-height:18px;} .dsh-lb-flash-grades .dsh-lb-grade--again{border-color:rgba(196,154,146,.50);background:rgba(196,154,146,.13);} .dsh-lb-flash-grades .dsh-lb-grade--hard{border-color:rgba(192,176,131,.50);background:rgba(192,176,131,.13);} .dsh-lb-flash-grades .dsh-lb-grade--good{border-color:rgba(166,184,154,.50);background:rgba(166,184,154,.13);} .dsh-lb-flash-grades .dsh-lb-grade--easy{border-color:rgba(159,176,191,.50);background:rgba(159,176,191,.13);} .dsh-lb-flash-workspace .dsh-lb-flash-stage{padding-bottom:28px;}',
      '/* grade row spans the card; move the card block up a little */ .dsh-lb-flash-workspace .dsh-lb-flash-stage{padding-bottom:42px;} .dsh-lb-flash-workspace .dsh-lb-flash-main{flex-direction:column;gap:10px;} .dsh-lb-flash-workspace .dsh-lb-flash-column{display:contents;} .dsh-lb-flash-workspace .dsh-lb-flash-card{height:min(390px,52vh);} .dsh-lb-flash-workspace .dsh-lb-flash-side{order:3;width:min(680px,92vw);position:static;left:auto;top:auto;align-self:center;margin:0;gap:8px;} .dsh-lb-flash-workspace .dsh-lb-flash-side .dsh-lb-flash-grades{flex-direction:row;flex-wrap:nowrap;gap:8px;width:100%;} .dsh-lb-flash-workspace .dsh-lb-flash-side .dsh-lb-flash-grades .dsh-lb-btn{flex:1 1 0;min-width:0;width:auto;min-height:40px;padding:0 12px;font-size:14px;} .dsh-lb-flash-workspace .dsh-lb-flash-side .dsh-lb-flash-undo{width:100%;min-height:32px;padding:0 12px;font-size:12px;} .dsh-lb-flash-workspace .dsh-lb-flash-notes{order:4;} .dsh-lb-flash-workspace .dsh-lb-flash-grades .dsh-lb-grade--again{border-color:rgba(196,154,146,.65);background:rgba(196,154,146,.24);color:#f0e8e9;} .dsh-lb-flash-workspace .dsh-lb-flash-grades .dsh-lb-grade--hard{border-color:rgba(192,176,131,.65);background:rgba(192,176,131,.24);color:#f0e8e9;} .dsh-lb-flash-workspace .dsh-lb-flash-grades .dsh-lb-grade--good{border-color:rgba(166,184,154,.65);background:rgba(166,184,154,.24);color:#f0e8e9;} .dsh-lb-flash-workspace .dsh-lb-flash-grades .dsh-lb-grade--easy{border-color:rgba(159,176,191,.65);background:rgba(159,176,191,.24);color:#f0e8e9;}',
      '/* grades sit to the right, four buttons together match the card height */ .dsh-lb-flash-workspace .dsh-lb-flash-main{flex-direction:row;align-items:center;gap:18px;} .dsh-lb-flash-workspace .dsh-lb-flash-column{display:flex;flex-direction:column;gap:12px;} .dsh-lb-flash-workspace .dsh-lb-flash-notes{order:initial;} .dsh-lb-flash-workspace .dsh-lb-flash-side{order:initial;width:160px;height:min(390px,52vh);align-self:center;position:relative;left:auto;top:auto;margin:0;gap:8px;} .dsh-lb-flash-workspace .dsh-lb-flash-side .dsh-lb-flash-grades{display:flex;flex-direction:column;flex:1;gap:8px;width:100%;height:100%;} .dsh-lb-flash-workspace .dsh-lb-flash-side .dsh-lb-flash-grades .dsh-lb-btn{flex:1 1 0;min-height:0;width:100%;padding:0 12px;font-size:14px;} .dsh-lb-flash-workspace .dsh-lb-flash-face{background:var(--dsw-alias-bg-layer-1);} .dsh-lb-flash-workspace .dsh-lb-flash-grades .dsh-lb-grade--again{border-color:rgba(196,154,146,.55);background:#3a2a2c;color:#f0e8e9;} .dsh-lb-flash-workspace .dsh-lb-flash-grades .dsh-lb-grade--hard{border-color:rgba(192,176,131,.55);background:#3a3427;color:#f0e8e9;} .dsh-lb-flash-workspace .dsh-lb-flash-grades .dsh-lb-grade--good{border-color:rgba(166,184,154,.55);background:#2a352d;color:#f0e8e9;} .dsh-lb-flash-workspace .dsh-lb-flash-grades .dsh-lb-grade--easy{border-color:rgba(159,176,191,.55);background:#29323b;color:#f0e8e9;} .dsh-lb-flash-notes .dsh-lb-flash-undo--inline{display:inline-flex;align-items:center;gap:6px;margin-left:auto;padding:0;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:18px;cursor:pointer;} .dsh-lb-flash-notes .dsh-lb-flash-undo--inline:disabled{opacity:.4;cursor:not-allowed;} .dsh-lb-flash-notes .dsh-lb-flash-delete{margin-left:0;}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-column{margin-right:0;}',
      '.dsh-lb-progress-next{background:var(--dsw-alias-bg-layer-1);} .dsh-lb-progress-next-icon{background:rgba(216,167,181,.18);} .dsh-lb-library-browser,.dsh-lb-library-preview{background:var(--dsw-alias-bg-layer-1);}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-side:empty{display:flex;}',
      '/* note dialog: fixed shell, only the note body scrolls */ .dsh-lb-dialog--note{height:min(88vh,800px);max-height:min(88vh,800px);} .dsh-lb-dialog--note .dsh-lb-dialog-body{flex:1;min-height:0;overflow:hidden;} .dsh-lb-dialog--note .dsh-lb-dialog-body > .dsh-lb-field:last-child{flex:1;min-height:0;} .dsh-lb-dialog--note .dsh-lb-note-preview{flex:1;min-height:0;max-height:none;overflow:auto;} .dsh-lb-dialog--note .dsh-lb-textarea--tall{flex:1;min-height:0;max-height:none;resize:none;overflow:auto;}',
      '.dsh-cr-composer-wrap{padding-bottom:6px;}',
      '/* keep the outline anchored right; center the reading column and composer */ .dsh-cr-body{position:relative;justify-content:center;} .dsh-cr-stream{margin:0 auto;} .dsh-cr-outline-shell{position:absolute;right:24px;top:56px;bottom:0;width:var(--dsh-cr-outline-width,200px);display:flex;align-items:stretch;min-height:0;z-index:2;} .dsh-lb-classroom{position:relative;} .dsh-lb-classroom--embedded .dsh-cr-outline-shell{top:46px;} .dsh-cr-outline{position:relative;right:auto;top:auto;align-self:stretch;flex:1 1 auto;width:100%;height:100%;max-height:none;overflow-y:auto;} .dsh-cr-body--outline{padding-right:calc(var(--dsh-cr-outline-width,200px) + 52px);} .dsh-cr-body--outline-collapsed{padding-right:72px;} .dsh-cr-composer-body{justify-content:center;} .dsh-cr-composer-body--outline{padding-right:calc(var(--dsh-cr-outline-width,200px) + 52px);} .dsh-cr-composer-body--outline-collapsed{padding-right:72px;}  .dsh-cr-outline-resizer{position:absolute;left:0;top:0;bottom:0;width:14px;padding:0;border:0;background:transparent;cursor:col-resize;touch-action:none;z-index:3;} .dsh-cr-outline-resizer::after{content:"";position:absolute;left:2px;top:8px;bottom:8px;width:1px;border-radius:1px;background:transparent;transition:background .12s ease;} .dsh-cr-outline-resizer:hover::after,.dsh-cr-outline-resizer.is-active::after{background:rgba(255,255,255,.24);} .dsh-cr-outline-resizer:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;} .dsh-cr-outline-shell::after{content:"";position:absolute;left:0;top:8px;bottom:8px;width:1px;border-radius:1px;background:transparent;pointer-events:none;} .dsh-cr-outline-shell.is-resizing::after{background:rgba(255,255,255,.28);} .dsh-cr-outline-head{display:flex;align-items:center;justify-content:space-between;gap:6px;margin:0 0 8px;} .dsh-cr-outline-head .dsh-cr-outline-title{margin:0;} .dsh-cr-outline-collapse{flex:none;display:flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border:0;border-radius:5px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:14px;line-height:1;cursor:pointer;} .dsh-cr-outline-collapse:hover{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);} .dsh-cr-outline-reopen{position:absolute;right:14px;top:50%;transform:translateY(-50%);writing-mode:vertical-rl;text-orientation:mixed;padding:10px 5px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:1;letter-spacing:.08em;cursor:pointer;} .dsh-cr-outline-reopen:hover{color:var(--dsw-alias-label-primary);} @media (max-width:1180px){.dsh-cr-body--outline,.dsh-cr-body--outline-collapsed{padding-right:32px;} .dsh-cr-composer-body--outline,.dsh-cr-composer-body--outline-collapsed{padding-right:32px;} .dsh-cr-outline-shell,.dsh-cr-outline-reopen{display:none;}}',
      '.dsh-lb-flash-workspace .dsh-lb-flash-notes{justify-content:space-between;} .dsh-lb-flash-notes .dsh-lb-flash-undo--inline{margin-left:0;} .dsh-lb-flash-notes .dsh-lb-flash-delete{margin-left:0;}',
      '/* attachment picker mirrors the library folder tree */ .dsh-cr-attach-group{margin-top:6px;} .dsh-cr-attach-group>summary{list-style:none;display:flex;align-items:center;gap:5px;margin:0 0 3px;color:var(--dsw-alias-label-secondary);font-size:10px;line-height:15px;cursor:pointer;} .dsh-cr-attach-group>summary::-webkit-details-marker{display:none;} .dsh-cr-attach-group>summary::before{content:"▸";display:inline-block;transition:transform .12s ease;} .dsh-cr-attach-group[open]>summary::before{transform:rotate(90deg);} .dsh-cr-attach-body{padding-left:2px;} .dsh-cr-attach-dir{margin-left:10px;} .dsh-cr-attach-dir>summary{list-style:none;display:flex;align-items:center;gap:4px;padding:2px 0;color:var(--dsw-alias-label-secondary);font-size:10px;line-height:15px;cursor:pointer;} .dsh-cr-attach-dir>summary::-webkit-details-marker{display:none;} .dsh-cr-attach-dir>summary::before{content:"▸";display:inline-block;transition:transform .12s ease;} .dsh-cr-attach-dir[open]>summary::before{transform:rotate(90deg);} .dsh-cr-attach-dir .dsh-cr-attach-row{padding-left:10px;}',
      '/* grid keeps the four grade buttons exactly on the card row */ .dsh-lb-flash-workspace .dsh-lb-flash-main{display:grid;grid-template-columns:minmax(0,auto) 160px;grid-template-rows:auto auto auto auto;align-items:start;justify-content:center;column-gap:18px;row-gap:12px;} .dsh-lb-flash-workspace .dsh-lb-flash-column{display:contents;} .dsh-lb-flash-workspace .dsh-lb-flash-question-slot{grid-column:1;grid-row:1;} .dsh-lb-flash-workspace .dsh-lb-flash-card,.dsh-lb-flash-workspace .dsh-lb-choice-card{grid-column:1;grid-row:2;} .dsh-lb-flash-workspace .dsh-lb-flash-flipbar{grid-column:1;grid-row:3;} .dsh-lb-flash-workspace .dsh-lb-flash-notes{grid-column:1;grid-row:4;} .dsh-lb-flash-workspace .dsh-lb-flash-side{grid-column:2;grid-row:2;width:160px;height:100%;align-self:stretch;margin:0;position:relative;} @media (max-width:1100px){.dsh-lb-flash-workspace .dsh-lb-flash-main{display:flex;flex-direction:column;align-items:center;} .dsh-lb-flash-workspace .dsh-lb-flash-column{display:flex;flex-direction:column;gap:10px;} .dsh-lb-flash-workspace .dsh-lb-flash-side{width:min(560px,88vw);height:auto;align-self:center;} .dsh-lb-flash-workspace .dsh-lb-flash-question-slot,.dsh-lb-flash-workspace .dsh-lb-flash-card,.dsh-lb-flash-workspace .dsh-lb-flash-choice-card,.dsh-lb-flash-workspace .dsh-lb-flash-flipbar,.dsh-lb-flash-workspace .dsh-lb-flash-notes,.dsh-lb-flash-workspace .dsh-lb-flash-side{grid-column:auto;grid-row:auto;}}',
      '/* keep teacher reasoning and tool calls available without flooding the lesson */ .dsh-cr-trace{margin:2px 0 10px;padding:7px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 58%,transparent);color:var(--dsw-alias-label-secondary);} .dsh-cr-trace>summary{cursor:pointer;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);user-select:none;} .dsh-cr-trace>summary:hover{color:var(--dsw-alias-label-primary);} .dsh-cr-trace-section{margin-top:8px;} .dsh-cr-trace-label{margin:6px 0 3px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);} .dsh-cr-trace-pre{max-height:240px;overflow:auto;margin:0;padding:7px 9px;border-radius:7px;background:rgba(0,0,0,.18);color:var(--dsw-alias-label-secondary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere;} .dsh-cr-tool{margin:6px 0;padding:1px 0 1px 8px;border-left:1px solid var(--dsw-alias-border-l1);} .dsh-cr-tool>summary{cursor:pointer;color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px;} .dsh-cr-tool>summary:hover{color:var(--dsw-alias-brand-primary);} .dsh-cr-tool-error{color:var(--dsw-alias-state-error-primary);}',
      '/* deep-diving whale tail */ .dsh-cr-running{display:flex;align-items:center;gap:8px;padding:8px 0 14px;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px;} .dsh-cr-whale{width:18px;height:18px;flex:none;background:url("/dsh-learning-board/assets/running-whale@2x.png") center center / contain no-repeat;}',
      '.dsh-cr-native{margin-left:auto;height:28px;padding:0 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer;} .dsh-cr-native:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2);} .dsh-cr-native:disabled{opacity:.4;cursor:not-allowed;}',
      '/* native conversation classroom tools */ .dsh-native-learning-actions{display:inline-flex;align-items:center;gap:4px;margin-left:4px;} .dsh-native-learning-btn{height:24px;padding:0 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;cursor:pointer;} .dsh-native-learning-btn:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2);} .dsh-native-learning-dialog{width:min(540px,92vw);max-height:76vh;padding:0;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-overlay,#121316);color:var(--dsw-alias-label-primary);overflow:hidden;} .dsh-native-learning-dialog::backdrop{background:rgba(0,0,0,.5);} .dsh-native-learning-dialog-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px;border-bottom:1px solid var(--dsw-alias-border-l1);} .dsh-native-learning-close{width:24px;height:24px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:16px;cursor:pointer;} .dsh-native-learning-close:hover{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);} .dsh-native-learning-resources,.dsh-native-learning-outline{max-height:calc(76vh - 52px);overflow:auto;padding:8px 12px 12px;} .dsh-native-learning-search{box-sizing:border-box;width:100%;height:30px;margin:2px 0 8px;padding:0 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;outline:none;} .dsh-native-learning-search:focus{border-color:var(--dsw-alias-border-l2);} .dsh-native-learning-resource-group{margin:5px 0;} .dsh-native-learning-resource-root{list-style:none;margin:4px 0;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:18px;cursor:pointer;} .dsh-native-learning-resource-root::-webkit-details-marker{display:none;} .dsh-native-learning-resource-group>summary::before{content:"▸";display:inline-block;margin-right:4px;transition:transform .12s ease;} .dsh-native-learning-resource-group[open]>summary::before{transform:rotate(90deg);} .dsh-native-learning-resource-body{padding-left:3px;} .dsh-native-learning-resource-dir{margin-left:10px;} .dsh-native-learning-resource-dir>summary{list-style:none;padding:2px 0;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px;cursor:pointer;} .dsh-native-learning-resource-dir>summary::-webkit-details-marker{display:none;} .dsh-native-learning-resource-dir>summary::before{content:"▸";display:inline-block;margin-right:4px;transition:transform .12s ease;} .dsh-native-learning-resource-dir[open]>summary::before{transform:rotate(90deg);} .dsh-native-learning-resource-dir .dsh-native-learning-resource-row{padding-left:10px;} .dsh-native-learning-resource-row{display:flex;align-items:center;gap:7px;padding:4px 2px;color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px;cursor:pointer;} .dsh-native-learning-resource-row input{width:12px;height:12px;accent-color:var(--dsw-alias-brand-primary);} .dsh-native-learning-resource-row span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;} .dsh-native-learning-resource-root,.dsh-native-learning-resource-dir>summary{user-select:none;} .dsh-native-learning-dialog-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:10px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);font-size:11px;} .dsh-native-learning-confirm{height:26px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:6px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;cursor:pointer;} .dsh-native-learning-confirm:disabled{opacity:.4;cursor:not-allowed;} .dsh-native-learning-outline-row{display:block;width:100%;padding:4px 8px;border:0;border-radius:5px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:18px;text-align:left;cursor:pointer;} .dsh-native-learning-outline-row:hover{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);}',
      '.dsh-native-learning-error{margin:8px 0 0;color:var(--dsw-alias-state-error-primary);font-size:11px;line-height:16px;}',

      '.dsh-lb-study-input{height:32px;padding:0 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;outline:none;} .dsh-lb-study-input:focus{border-color:var(--dsw-alias-brand-primary);}',
    ].join('')

    return {
      __test: {
        parseBareQuizText,
        parseQuizBlock,
        parseMarkdown,
        BareQuizAction,
        parseVisual,
        buildVisualDoc,
        VisualFrame,
        VisualFence,
        visualIframeNode,
        buildPrompt,
        parseWalkthrough,
        WalkthroughBlock,
        codeTokens,
        messageTextById,
        clampWalkNoteWidth,
      },
      inject: [
        'slots',
        'locale',
        'sessions',
        'workspaces',
        'uiWorkspace',
        'layout',
      ],
      apply(ctx) {
        const t = ctx.locale.bind(NS)
        const controller = createController(ctx)

        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'learning: dictionaries')

        ctx.effect(() => {
          // Drop the stylesheet a previous mount of this same plugin left behind;
          // matching its own id keeps a reload from stacking two copies.
          for (const stale of Array.from(document.querySelectorAll('style[data-dsh-plugin]'))) {
            const owner = stale.getAttribute('data-dsh-plugin')
            if (owner !== null && owner === 'dsh-learning-board') {
              stale.remove()
            }
          }
          const element = document.createElement('style')
          element.setAttribute('data-dsh-plugin', 'dsh-learning-board')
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

        function useNativeSnapshot() {
          const [snapshot, setSnapshot] = useState(() => controller.getSnapshot())
          useEffect(() => controller.subscribe(() => setSnapshot(controller.getSnapshot())), [])
          return snapshot
        }

        async function promptNativeSession(sessionId, text) {
          if (typeof sessionId !== 'string' || sessionId === '' || text === '') return
          const reference = ctx.sessions.retain(sessionId, { source: 'learningNativeTools', connection: true })
          try {
            await reference.ready
            await reference.binding.session.prompt([{ type: 'text', text }], 'queue')
          } finally {
            reference.release()
          }
        }

        function NativeQuizFence(props) {
          if (props.streaming === true) return props.children
          const quiz = parseQuizBlock(props.code)
          if (quiz === null) return props.children
          return h(QuizCard, {
            quiz,
            t,
            onSubmit: (text) => promptNativeSession(props.sessionId, text),
          })
        }

        function NativeWalkthroughFence(props) {
          if (props.streaming === true) return props.children
          const walk = parseWalkthrough(props.code)
          if (walk === null) return props.children
          return h(WalkthroughBlock, { walk })
        }

        function NativeVisualFence(props) {
          return h(VisualFence, {
            meta: props.meta,
            code: props.code,
            streaming: props.streaming === true,
            children: props.children,
            t,
          })
        }

        /**
         * Pseudo-code has no grammar in the host highlighter, so an unlabelled or
         * `pseudo` fence would render flat. This layer paints it with the same
         * tokenizer the walkthrough uses; streaming keeps the host block so the
         * text never flickers between two shapes.
         */
        function NativePseudoFence(props) {
          if (props.streaming === true) return props.children
          const code = asText(props.code)
          if (code.trim() === '') return props.children
          const label = asText(props.meta).trim() === '' ? 'pseudo' : asText(props.meta).trim()
          return h('div', { className: 'dsh-cr-pseudo' },
            h('div', { className: 'dsh-cr-pseudo-head' }, h('span', null, label)),
            h('pre', { className: 'dsh-cr-pseudo-body' },
              h('code', null, codeBlockNodes(code, label))))
        }

        function NativeClassroomTools(props) {
          const sessionId = props.sessionId
          const snapshot = useNativeSnapshot()
          const [mode, setMode] = useState(null)
          const useChat = typeof props.useChat === 'function' ? props.useChat : () => null
          // The chat value is only needed while the outline dialog is open; the
          // store hands out a new object on every streamed token, so selecting
          // it unconditionally re-rendered this header constantly.
          const outlineWanted = mode === 'outline'
          const chat = useChat((value) => (outlineWanted ? value : null))
          const context = findClassroomSessionContext(snapshot, sessionId)
          const contextKey = context === null ? '' : context.teacher.id + ':' + context.unit.id
          const [selected, setSelected] = useState([])
          const [resourceQuery, setResourceQuery] = useState('')
          const [sending, setSending] = useState(false)
          const [insertError, setInsertError] = useState('')
          const dialogRef = useRef(null)
          const outlineItems = useMemo(() => {
            if (mode !== 'outline') return []
            const fromChat = outlineFromChat(chat)
            return fromChat.length > 0 ? fromChat : nativeVisibleOutline()
          }, [chat, mode])
          useEffect(() => {
            setMode(null)
            setSelected([])
            setResourceQuery('')
            setSending(false)
            setInsertError('')
          }, [sessionId, contextKey])
          useEffect(() => {
            const dialog = dialogRef.current
            if (dialog === null || dialog === undefined) return
            if (mode !== null && !dialog.open) dialog.showModal()
            if (mode === null && dialog.open) dialog.close()
          }, [mode])
          useEffect(() => {
            if (mode !== 'resources' || context === null) return
            const roots = asArray(context.teacher.roots)
            const library = snapshot.library[context.teacher.id]
            for (const root of roots) {
              if (library === undefined || library[root.id] === undefined) void controller.actions.refreshLibrary(context.teacher.id, root.id)
            }
          }, [mode, contextKey, snapshot.library])
          if (context === null) {
            return snapshot.nativeSessionId === sessionId
              ? h('span', { className: 'dsh-native-learning-actions' },
                  h('button', {
                    type: 'button',
                    className: 'dsh-native-learning-btn',
                    onClick: () => controller.actions.leaveNativeClassroom(),
                  }, t('crLeaveNative')))
              : null
          }
          const roots = asArray(context.teacher.roots)
          const library = snapshot.library[context.teacher.id]
          const toggleFile = (root, entry) => {
            setSelected((files) => files.some((file) => file.path === entry.path)
              ? files.filter((file) => file.path !== entry.path)
              : files.concat([{ rootId: root.id, rootPath: root.path, title: entry.name, relative: entry.relative, path: entry.path }]))
          }
          const sendFiles = async () => {
            if (selected.length === 0 || sending) return
            const files = selected.slice()
            setSending(true)
            setInsertError('')
            try {
              await promptNativeSession(sessionId, buildLibraryPaths(files))
              let recorded = false
              try {
                recorded = await controller.actions.recordSessionAttachments(sessionId, files)
              } catch (error) {
                console.error('learning: session attachment record failed', error)
              }
              if (!recorded) controller.actions.notify('noticeAttachmentsUnrecorded')
              setSelected([])
              setResourceQuery('')
              setMode(null)
            } catch (error) {
              console.error('learning: native resource send failed', error)
              setInsertError(t('crSendFailed'))
            } finally {
              setSending(false)
            }
          }
          return h(React.Fragment, null,
            h('span', {
              className: 'dsh-native-learning-actions',
              title: context.teacher.name + ' · ' + context.unit.title,
            },
              h('button', { type: 'button', className: 'dsh-native-learning-btn', onClick: () => setMode('resources') }, t('crAttachButton')),
              h('button', {
                type: 'button',
                className: 'dsh-native-learning-btn',
                onClick: () => { void promptNativeSession(sessionId, CARD_PROMPT).catch((error) => console.error('learning: native card prompt failed', error)) },
              }, t('crMakeCards')),
              h('button', { type: 'button', className: 'dsh-native-learning-btn', onClick: () => setMode('outline') }, t('crOutline')),
              h('button', { type: 'button', className: 'dsh-native-learning-btn', onClick: () => controller.actions.leaveNativeClassroom() }, t('crLeaveNative'))),
            h('dialog', {
              ref: dialogRef,
              className: 'dsh-native-learning-dialog',
              onClose: () => setMode(null),
            },
            h('div', { className: 'dsh-native-learning-dialog-head' },
              h('b', null, mode === 'outline' ? t('crOutline') : t('crAttachTitle')),
              h('button', { type: 'button', className: 'dsh-native-learning-close', onClick: () => setMode(null) }, '×')),
            mode === 'outline'
              ? h('div', { className: 'dsh-native-learning-outline' },
                  outlineItems.length === 0
                    ? h('p', { className: 'dsh-lb-empty-hint' }, t('crOutlineEmpty'))
                    : outlineItems.map((item) => h('button', {
                        key: item.id,
                        type: 'button',
                        className: 'dsh-native-learning-outline-row',
                        style: { paddingLeft: (10 + (item.level - 1) * 12) + 'px' },
                        onClick: () => {
                          setMode(null)
                          scrollNativeHeading(item.text)
                        },
                      }, item.text)))
              : h('div', { className: 'dsh-native-learning-resources' },
                  h('input', {
                    className: 'dsh-native-learning-search',
                    value: resourceQuery,
                    placeholder: t('crAttachSearch'),
                    onChange: (event) => setResourceQuery(event.target.value),
                  }),
                  roots.length === 0
                    ? h('p', { className: 'dsh-lb-empty-hint' }, t('crAttachNoRoots'))
                    : roots.map((root) => {
                        const state = library === undefined ? undefined : library[root.id]
                        const allEntries = state === undefined ? [] : asArray(state.entries).slice(0, 400)
                        const query = resourceQuery.trim().toLowerCase()
                        const filtered = allEntries.filter((entry) => {
                          if (query === '') return true
                          return (entry.name + ' ' + entry.relative).toLowerCase().indexOf(query) !== -1
                        })
                        const grouped = new Map()
                        for (const entry of filtered) {
                          const parts = asText(entry.relative).split(/[\\/]/)
                          const dir = parts.length > 1 ? parts.slice(0, -1).join('/') : ''
                          if (!grouped.has(dir)) grouped.set(dir, [])
                          grouped.get(dir).push(entry)
                        }
                        const dirs = Array.from(grouped.keys()).filter((dir) => dir !== '').sort((left, right) => left.localeCompare(right))
                        const renderRow = (entry) => h('label', { key: entry.path, className: 'dsh-native-learning-resource-row' },
                          h('input', {
                            type: 'checkbox',
                            checked: selected.some((file) => file.path === entry.path),
                            onChange: () => toggleFile(root, entry),
                          }),
                          h('span', { title: entry.relative }, entry.name))
                        return h('details', {
                          key: root.id,
                          className: 'dsh-native-learning-resource-group',
                          open: query !== '' ? true : undefined,
                        },
                        h('summary', { className: 'dsh-native-learning-resource-root' }, root.name + ' · ' + allEntries.length),
                        filtered.length === 0
                          ? h('p', { className: 'dsh-lb-empty-hint' }, state === undefined ? t('libraryLoading') : t('crAttachEmpty'))
                          : h('div', { className: 'dsh-native-learning-resource-body' },
                              (grouped.get('') || []).map(renderRow),
                              dirs.map((dir) => h('details', {
                                key: dir,
                                className: 'dsh-native-learning-resource-dir',
                                open: query !== '' ? true : undefined,
                              },
                              h('summary', null, dir + ' · ' + grouped.get(dir).length),
                              grouped.get(dir).map(renderRow)))))
                      }),
                  insertError === ''
                    ? null
                    : h('p', { className: 'dsh-native-learning-error' }, insertError),
                  h('div', { className: 'dsh-native-learning-dialog-foot' },
                    h('span', null, t('crAttachSelected', { count: selected.length })),
                    h('button', {
                      type: 'button',
                      className: 'dsh-native-learning-confirm',
                      disabled: selected.length === 0 || sending,
                      onClick: () => { void sendFiles() },
                    }, sending ? t('libraryLoading') : t('crSendResources')))))
          )
        }

        ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
          name: 'conversation.session.header.actions',
          id: 'learning-native-tools',
          order: 20,
          locale: NS,
        }, NativeClassroomTools)), 'learning: native classroom tools')

        ctx.effect(() => ctx.slots.inject('conversation.chat.markdown.fence', () => ctx.slots.register({
          name: 'conversation.chat.markdown.fence',
          key: 'quiz',
          id: 'learning-native-quiz',
          order: 10,
          locale: NS,
        }, NativeQuizFence)), 'learning: native quiz fence')

        ctx.effect(() => ctx.slots.inject('conversation.chat.markdown.fence', () => ctx.slots.register({
          name: 'conversation.chat.markdown.fence',
          key: 'json',
          id: 'learning-native-quiz-json',
          order: 10,
          locale: NS,
        }, NativeQuizFence)), 'learning: native quiz json fence')

        ctx.effect(() => ctx.slots.inject('conversation.chat.markdown.fence', () => ctx.slots.register({
          name: 'conversation.chat.markdown.fence',
          key: 'walkthrough',
          id: 'learning-native-walkthrough',
          order: 10,
          locale: NS,
        }, NativeWalkthroughFence)), 'learning: native walkthrough fence')

        ctx.effect(() => ctx.slots.inject('conversation.chat.markdown.fence', () => ctx.slots.register({
          name: 'conversation.chat.markdown.fence',
          key: 'visual',
          id: 'learning-native-visual',
          order: 10,
          locale: NS,
        }, NativeVisualFence)), 'learning: native visual fence')

        for (const pseudoKey of ['pseudo', 'algorithm']) {
          ctx.effect(() => ctx.slots.inject('conversation.chat.markdown.fence', () => ctx.slots.register({
            name: 'conversation.chat.markdown.fence',
            key: pseudoKey,
            id: 'learning-native-pseudo-' + pseudoKey,
            order: 10,
            locale: NS,
          }, NativePseudoFence)), 'learning: native pseudo fence ' + pseudoKey)
        }

        ctx.effect(() => ctx.slots.inject('conversation.chat.assistant-actions', () => ctx.slots.register({
          name: 'conversation.chat.assistant-actions',
          id: 'learning-bare-quiz-action',
          order: 11,
          locale: NS,
        }, BareQuizAction)), 'learning: native bare quiz repair')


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

