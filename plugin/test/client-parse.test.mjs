import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

function loadClient(environment) {
  const options = environment === undefined ? {} : environment
  let spec = null
  const window = Object.assign({
    __ModuleLoader__: { load: (value) => { spec = value } },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  }, options.window === undefined ? {} : options.window)
  const document = Object.assign({
    createElement: () => ({ style: {}, setAttribute: () => {}, appendChild: () => {}, remove: () => {} }),
    querySelectorAll: () => [],
    head: { appendChild: () => {} },
    body: { appendChild: () => {} },
    addEventListener: () => {},
    removeEventListener: () => {},
  }, options.document === undefined ? {} : options.document)
  const context = { window, document, console, setTimeout, clearTimeout, URL, Blob, TextDecoder, TextEncoder }
  vm.runInNewContext(source, context, { filename: 'client.js' })
  assert.ok(spec !== null && typeof spec.factory === 'function')
  const react = {
    createElement: (type, props, ...children) => ({ type, props: Object.assign({}, props, { children }) }),
    memo: (component) => component,
    Fragment: 'Fragment',
    useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
    useEffect: () => {},
    useLayoutEffect: () => {},
    useMemo: (factory) => factory(),
    useCallback: (callback) => callback,
    useRef: (value) => ({ current: value }),
    useDeferredValue: (value) => value,
    startTransition: (callback) => callback(),
  }
  return spec.factory(() => react)
}

test('client parser accepts bare quiz text and rejects fenced/invalid quiz', () => {
  const plugin = loadClient()
  const parsed = plugin.__test.parseBareQuizText('先说明\n\nquiz\n{"title":"t","questions":[{"type":"short_answer","stem":"q","rows":2}]}\n')
  assert.ok(parsed !== null)
  assert.equal(parsed.title, 't')
  assert.equal(parsed.items.length, 1)
  assert.equal(plugin.__test.parseBareQuizText('```quiz\n{"title":"t","questions":[]}\n```'), null)
  assert.equal(plugin.__test.parseBareQuizText('quiz\nnot json'), null)
})

test('markdown preview parser recognizes headings and lists', () => {
  const plugin = loadClient()
  const blocks = plugin.__test.parseMarkdown('## 标题\n\n**粗体**\n\n- 第一项\n- 第二项\n')
  assert.ok(blocks.some((block) => block.kind === 'heading' && block.level === 2))
  assert.ok(blocks.some((block) => block.kind === 'list' && block.items.length === 2))
})

test('fill-in blanks are not emphasis and do not swallow the math around them', () => {
  const plugin = loadClient()
  const body = JSON.stringify({
    title: '5.10 圆排列 · 检查点',
    questions: [{
      type: 'fill_blank',
      stem: '圆排列的解空间是____树，叶结点数为____；第一个圆圆心固定为 0 后，整排左端点恒为____；'
        + '下界判据是 $\\text{centerx}+r_t+$____$<min$。',
      blanks: 4,
    }],
  })
  const quiz = plugin.__test.parseQuizBlock(body)
  const nodes = plugin.__test.renderInlineMarkdown(quiz.items[0].prompt, 'q')

  const tex = []
  const text = []
  const walk = (node) => {
    if (typeof node === 'string') { text.push(node); return }
    if (Array.isArray(node)) { for (const item of node) walk(item); return }
    const name = typeof node.type === 'function' ? node.type.name : String(node.type)
    if (name === 'MathSpan') { tex.push(node.props.tex); return }
    assert.notStrictEqual(name, 'em', 'a blank run must not start emphasis')
    walk(node.props === undefined ? [] : node.props.children)
  }
  walk(nodes)

  assert.deepEqual(tex, ['\\text{centerx}+r_t+', '<min'])
  assert.ok(text.join('').includes('恒为____；'), 'the blanks stay literal')

  // Single underscores still italicise, and asterisks still bold.
  const em = plugin.__test.renderInlineMarkdown('这是 _重点_ 内容', 'e')
  assert.ok(em.some((node) => typeof node === 'object' && node.type === 'em'))
  const strong = plugin.__test.renderInlineMarkdown('这是 **重点** 内容', 'e')
  assert.ok(strong.some((node) => typeof node === 'object' && node.type === 'strong'))
})

test('walkthrough code tokens highlight structure without colouring every word', () => {
  const plugin = loadClient()
  const tokens = plugin.__test.codeTokens('if cw > bestw then      // 叶结点', 'pseudo')
  assert.ok(tokens.some((token) => token.cls === 'kw' && token.text === 'if'))
  assert.ok(tokens.some((token) => token.cls === 'kw' && token.text === 'then'))
  assert.ok(tokens.some((token) => token.cls === 'op' && token.text === '>'))
  assert.ok(tokens.some((token) => token.cls === 'cm' && token.text.startsWith('//')))
  // ordinary identifiers stay plain
  assert.ok(tokens.some((token) => token.cls === 'tx' && token.text.includes('cw')))

  // a string may contain the comment marker
  const mixed = plugin.__test.codeTokens('x = "a // b"', 'cpp')
  assert.ok(mixed.some((token) => token.cls === 'st' && token.text === '"a // b"'))
  assert.ok(!mixed.some((token) => token.cls === 'cm'))

  // python spells comments with #
  const python = plugin.__test.codeTokens('x = 1  # note', 'python')
  assert.ok(python.some((token) => token.cls === 'cm' && token.text.trim() === '# note'))
  assert.ok(python.some((token) => token.cls === 'nm' && token.text === '1'))

  // pseudo-code operators and calls
  const pseudo = plugin.__test.codeTokens('bestw ← cw', 'pseudo')
  assert.ok(pseudo.some((token) => token.cls === 'op' && token.text === '←'))
  const call = plugin.__test.codeTokens('Backtrack(i+1)', 'pseudo')
  assert.ok(call.some((token) => token.cls === 'fn' && token.text === 'Backtrack'))

  // the rendered block carries those spans
  const walk = plugin.__test.parseWalkthrough(JSON.stringify({
    lang: 'pseudo',
    code: 'if i > n then   // exit',
    notes: [{ line: 1, text: '出口' }],
  }))
  const classes = []
  const collect = (node) => {
    if (node === null || node === undefined) return
    if (Array.isArray(node)) {
      for (const item of node) collect(item)
      return
    }
    if (typeof node !== 'object') return
    if (node.props !== undefined && typeof node.props.className === 'string') classes.push(node.props.className)
    collect(node.props === undefined ? [] : node.props.children)
  }
  collect(plugin.__test.WalkthroughBlock({ walk }))
  assert.ok(classes.some((name) => name.includes('dsh-cr-tok--kw')))
  assert.ok(classes.some((name) => name.includes('dsh-cr-tok--cm')))
})

test('walkthrough note column is resizable and the width is bounded', () => {
  const plugin = loadClient()
  assert.equal(plugin.__test.clampWalkNoteWidth(380), 380)
  assert.equal(plugin.__test.clampWalkNoteWidth(10), 240)
  assert.equal(plugin.__test.clampWalkNoteWidth(9999), 640)
  assert.equal(plugin.__test.clampWalkNoteWidth('abc'), 440)
  assert.equal(plugin.__test.clampWalkNoteWidth('512.4'), 512)

  const walk = plugin.__test.parseWalkthrough(JSON.stringify({
    lang: 'c',
    code: 'if (i > n) { return; }\nreturn;',
    notes: [{ line: 1, text: '出口' }],
  }))
  const classes = []
  const collect = (node) => {
    if (node === null || node === undefined) return
    if (Array.isArray(node)) {
      for (const item of node) collect(item)
      return
    }
    if (typeof node !== 'object') return
    if (node.props !== undefined && typeof node.props.className === 'string') classes.push(node.props.className)
    collect(node.props === undefined ? [] : node.props.children)
  }
  collect(plugin.__test.WalkthroughBlock({ walk, t: (key) => key }))
  assert.ok(classes.filter((name) => name === 'dsh-cr-walk-grip').length >= 1, 'each row carries a grip')
})

test('figure markup has its math flattened to unicode, since the frame has no KaTeX', () => {
  const plugin = loadClient()
  const svg = '<svg viewBox="0 0 800 200">'
    + '<text x="20" y="40">可连续表示 $[1,\\ r-1]=[1,3]$</text>'
    + '<text x="20" y="80">$x[2]$ 只能取 $x[1]+1,\\ r$=[2,4]</text>'
    + '<text x="20" y="120">$\\sqrt{2} \\le 2 \\to 3$</text>'
    + '<text x="20" y="160">$x^{\\Phi(n)} \\equiv 1 \\pmod n$</text>'
    + '<text x="20" y="200">$a_i + b_j$，且 $p \\Rightarrow q$</text>'
    + '<text x="20" y="240" aria-label="$keep $">比较 $x &lt; min$</text>'
    + '</svg>'
  const doc = plugin.__test.buildVisualDoc(plugin.__test.parseVisual('svg', svg))
  const body = doc.slice(doc.indexOf('<body>'), doc.indexOf('<script>'))
  assert.ok(body.includes('可连续表示 [1, r-1]=[1,3]'))
  assert.ok(body.includes('x[2] 只能取 x[1]+1, r=[2,4]'))
  assert.ok(body.includes('√(2) ≤ 2 → 3'))
  assert.ok(!body.includes('\\'), 'no TeX backslashes survive in the figure')

  // Scripts become real SVG tspans instead of a literal caret or underscore.
  assert.ok(body.includes('x<tspan baseline-shift="super" font-size="70%">Φ(n)</tspan> ≡ 1 (mod n)'))
  assert.ok(body.includes('a<tspan baseline-shift="sub" font-size="70%">i</tspan> + b<tspan baseline-shift="sub" font-size="70%">j</tspan>'))
  assert.ok(body.includes('p ⇒ q'))

  // Only text between tags is rewritten: attributes stay verbatim, and an
  // existing entity is not escaped twice.
  assert.ok(body.includes('aria-label="$keep $"'))
  assert.ok(body.includes('比较 x &lt; min'))
  assert.ok(!body.includes('&amp;lt;'))

  // Prose outside a figure keeps real math.
  const nodes = plugin.__test.renderInlineMarkdown('上界是 $r+1$', 'p')
  assert.ok(nodes.some((node) => typeof node === 'object' && node.type.name === 'MathSpan'))
})

test('a blank inside a formula is shown plainly instead of as a KaTeX error', () => {
  const plugin = loadClient()
  const nodes = plugin.__test.renderInlineMarkdown('它由 $\\alpha^{____}$ 生成', 'q')
  const math = nodes.find((node) => typeof node === 'object' && node.type.name === 'MathSpan')
  assert.ok(math !== undefined, 'the span is still a MathSpan')
  assert.equal(math.props.plain, true, 'it takes the plain path')
  assert.equal(math.props.tex, '\\alpha^{____}', 'the source is kept for the readable form')
  // The rendered text is the flattened formula: no delimiters, no backslashes.
  const span = math.type(Object.assign({}, math.props))
  assert.deepEqual(span.props.children, ['α^____'])

  // Ordinary formulas keep the KaTeX path.
  const plainMath = plugin.__test.renderInlineMarkdown('上界是 $r+1$', 'q')
  const normal = plainMath.find((node) => typeof node === 'object' && node.type.name === 'MathSpan')
  assert.equal(normal.props.plain, false)
})

test('quiz text fields are uncontrolled, so typing never re-renders the card', () => {
  const plugin = loadClient()
  const body = JSON.stringify({
    title: 't',
    questions: [
      { type: 'short_answer', stem: '说明理由', rows: 3 },
      { type: 'fill_blank', stem: '元素 a 的阶是____', blanks: 1 },
    ],
  })
  const quiz = plugin.__test.parseQuizBlock(body)
  const card = plugin.__test.QuizCard({ quiz, t: (key) => key, onSubmit: () => true, draftKey: 'test:key' })

  const found = { textarea: null, input: null }
  const walk = (node) => {
    if (node === null || node === undefined) return
    if (Array.isArray(node)) { for (const item of node) walk(item); return }
    if (typeof node !== 'object') return
    if (node.type === 'textarea') found.textarea = node
    if (node.type === 'input') found.input = node
    walk(node.props === undefined ? [] : node.props.children)
  }
  walk(card)

  assert.ok(found.textarea !== null, 'the short answer renders a textarea')
  assert.ok(!('value' in found.textarea.props), 'it is not a controlled field')
  assert.equal(typeof found.textarea.props.defaultValue, 'string')
  assert.equal(typeof found.textarea.props.onChange, 'function')

  assert.ok(found.input !== null, 'the blank renders an input')
  assert.ok(!('value' in found.input.props), 'the blank is not a controlled field')
  assert.equal(typeof found.input.props.defaultValue, 'string')
})

test('a draft write does not enumerate storage on every keystroke', () => {
  const store = new Map()
  let keyCalls = 0
  const localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)) },
    removeItem: (key) => { store.delete(key) },
    key: (index) => { keyCalls += 1; const keys = Array.from(store.keys()); return index < keys.length ? keys[index] : null },
    get length() { return store.size },
  }
  const plugin = loadClient({ window: { localStorage } })
  const key = plugin.__test.quizDraftKeyOf('session-1', '{"title":"t","questions":[]}')

  for (let index = 0; index < 10; index += 1) {
    plugin.__test.writeQuizDraft(key, { 0: 'x'.repeat(index + 1) }, false)
  }
  assert.equal(keyCalls, 0, 'typing must not walk the whole storage')
  assert.equal(JSON.parse(localStorage.getItem(key)).answers[0], 'xxxxxxxxxx')
})

test('quiz drafts survive an unmount and are cleared once submitted', () => {
  const store = new Map()
  const localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)) },
    removeItem: (key) => { store.delete(key) },
    key: (index) => { const keys = Array.from(store.keys()); return index < keys.length ? keys[index] : null },
    get length() { return store.size },
  }
  const plugin = loadClient({ window: { localStorage } })
  const code = JSON.stringify({ title: 't', questions: [{ type: 'fill_blank', stem: '元素 a 的阶是____', blanks: 1 }] })

  // The key must be stable for the same quiz and differ per scope.
  const key = plugin.__test.quizDraftKeyOf('session-1', code)
  assert.equal(key, plugin.__test.quizDraftKeyOf('session-1', code))
  assert.notEqual(key, plugin.__test.quizDraftKeyOf('session-2', code))
  assert.equal(plugin.__test.quizDraftKeyOf('session-1', ''), '')

  // Values come from the vm realm, so compare their JSON form.
  const draftJson = () => JSON.stringify(plugin.__test.readQuizDraft(key))
  assert.equal(draftJson(), JSON.stringify({ answers: {}, submitted: false }))
  plugin.__test.writeQuizDraft(key, { 0: ['有限'] }, false)
  assert.equal(draftJson(), JSON.stringify({ answers: { 0: ['有限'] }, submitted: false }))
  assert.ok(localStorage.getItem(key) !== null, 'the draft is persisted')

  // A submitted quiz stays submitted after a remount.
  plugin.__test.writeQuizDraft(key, {}, true)
  assert.equal(draftJson(), JSON.stringify({ answers: {}, submitted: true }))

  // Clearing an untouched draft removes the entry instead of storing an empty one.
  plugin.__test.writeQuizDraft(key, {}, false)
  assert.equal(draftJson(), JSON.stringify({ answers: {}, submitted: false }))
  assert.equal(localStorage.getItem(key), null)
})


test('figure document crops vertical white space without changing the scale', () => {
  const plugin = loadClient()
  const svg = '<svg viewBox="0 0 760 460"><text x="40" y="40">标题</text></svg>'
  const doc = plugin.__test.buildVisualDoc(plugin.__test.parseVisual('svg', svg))
  assert.ok(doc.includes('getBBox'), 'the document measures its drawing')
  assert.ok(doc.includes('svg.setAttribute("viewBox"'), 'it rewrites the viewBox')
  // The crop must keep x/width: only y and height may change, otherwise the
  // drawing would rescale to fill the card width and grow even taller.
  assert.ok(doc.includes('[vb.x,top,vb.width,height].join(" ")'), 'only y/height are rewritten')
  assert.ok(doc.includes('dsh-visual-height'), 'it still reports its height')
})

test('visual fence parses raw svg/html and refuses external or oversized payloads', () => {
  const plugin = loadClient()
  const svg = '<svg viewBox="0 0 760 400"><rect x="1" y="1" width="10" height="10"/></svg>'
  const parsed = plugin.__test.parseVisual('svg', svg)
  assert.equal(parsed.kind, 'svg')
  assert.equal(parsed.full, false)
  assert.equal(parsed.height, 0)
  assert.equal(plugin.__test.parseVisual('svg h=520', svg).height, 520)
  assert.equal(plugin.__test.parseVisual('html h=100', '<div>x</div>').height, 200)
  assert.equal(plugin.__test.parseVisual('', svg).kind, 'svg')
  assert.equal(plugin.__test.parseVisual('', '<div>x</div>').kind, 'html')
  assert.equal(plugin.__test.parseVisual('html', '<!doctype html><html><body>x</body></html>').full, true)
  assert.equal(plugin.__test.parseVisual('svg', '   '), null)
  assert.equal(plugin.__test.parseVisual('svg', '<div>not svg</div>'), null)
  assert.equal(plugin.__test.parseVisual('html', '<img src="https://example.com/a.png">'), null)
  assert.equal(plugin.__test.parseVisual('html', '<link rel="stylesheet" href="/a.css">'), null)
  assert.equal(plugin.__test.parseVisual('html', '<style>@import url(a.css)</style>'), null)
  assert.equal(plugin.__test.parseVisual('html', '<a href="javascript:alert(1)">x</a>'), null)
  // A figure with ~10 KB of markup (a 4×4 matrix of rects) must still render.
  const bigSvg = '<svg viewBox="0 0 760 320">' + '<rect x="1" y="1" width="10" height="10"/>'.repeat(240) + '</svg>'
  assert.ok(bigSvg.length > 8192 && bigSvg.length < 32768)
  assert.equal(plugin.__test.parseVisual('svg', bigSvg).kind, 'svg')
  assert.equal(plugin.__test.parseVisual('svg', '<svg>' + 'x'.repeat(32769) + '</svg>'), null)
  assert.equal(plugin.__test.parseVisual('html', 'x'.repeat(65537)), null)
})

test('visual frame renders a sandboxed document with theme tokens and a height report', () => {
  const plugin = loadClient()
  const visual = plugin.__test.parseVisual('svg', '<svg viewBox="0 0 760 400"><rect/></svg>')
  const doc = plugin.__test.buildVisualDoc(visual)
  assert.ok(doc.startsWith('<!doctype html>'))
  assert.ok(doc.includes('--fg:'))
  assert.ok(doc.includes('dsh-visual-height'))
  assert.ok(doc.includes('<svg viewBox="0 0 760 400">'))
  const frame = plugin.__test.VisualFrame({ visual, t: (key) => key })
  assert.equal(frame.type, 'figure')
  assert.equal(frame.props.className, 'dsh-cr-visual')
  // Until the card scrolls near the viewport it shows a placeholder, not an
  // iframe: a history full of figures must not mount dozens of documents.
  const [placeholder, bar] = frame.props.children
  assert.equal(placeholder.type, 'button')
  assert.equal(placeholder.props.className, 'dsh-cr-visual-hold')
  assert.equal(placeholder.props.style.height, '360px')
  assert.deepEqual(placeholder.props.children[0].props.children, ['visualLoad'])
  assert.deepEqual(bar.props.children[0].props.children, ['visualKindSvg'])
  assert.deepEqual(bar.props.children[1].props.children, ['visualOpen'])

  // The frame node itself keeps the sandbox contract.
  const iframe = plugin.__test.visualIframeNode(visual, doc, 360, 'svg', { current: null })
  assert.equal(iframe.type, 'iframe')
  assert.equal(iframe.props.sandbox, 'allow-scripts')
  assert.equal(iframe.props.srcDoc, doc)
  assert.equal(iframe.props.style.height, '360px')

  const full = plugin.__test.parseVisual('html', '<!doctype html><html><body>x</body></html>')
  assert.equal(plugin.__test.buildVisualDoc(full), full.source)
  assert.equal(plugin.__test.VisualFrame({ visual: full, t: (key) => key }).props.children[0].props.style.height, '480px')
})

test('visual fence keeps the code block while streaming or when the payload is invalid', () => {
  const plugin = loadClient()
  const children = { type: 'code' }
  const svg = '<svg viewBox="0 0 100 100"><rect/></svg>'
  const element = plugin.__test.VisualFence({ code: svg, meta: 'svg', streaming: false, children, t: (key) => key })
  assert.ok(element !== null)
  assert.equal(element.type, plugin.__test.VisualFrame)
  assert.equal(plugin.__test.VisualFence({ code: svg, meta: 'svg', streaming: true, children }), children)
  assert.equal(plugin.__test.VisualFence({ code: 'not a fence', meta: 'svg', children }), children)
  assert.equal(plugin.__test.VisualFence({ code: '<img src="https://x/y.png">', meta: 'html', children }), children)
})

test('visual frame reads the palette from body and renders dark tokens', () => {
  const palette = {
    '--dsw-alias-label-primary': ' #e9e7e4',
    '--dsw-alias-label-secondary': '#9aa0aa',
    '--dsw-alias-border-l1': 'rgba(255,255,255,0.14)',
    '--dsw-alias-bg-layer-1': '#1b1c20',
    '--dsw-alias-bg-layer-2': '#22242a',
    '--dsw-alias-brand-primary': '#7aa2ff',
  }
  const plugin = loadClient({
    document: { body: { hasAttribute: (name) => name === 'data-ds-dark-theme' } },
    window: { getComputedStyle: () => ({ getPropertyValue: (name) => palette[name] || '' }) },
  })
  const doc = plugin.__test.buildVisualDoc(plugin.__test.parseVisual('svg', '<svg viewBox="0 0 10 10"></svg>'))
  assert.ok(doc.includes('color-scheme:dark'))
  assert.ok(doc.includes('--fg:#e9e7e4'))
  assert.ok(doc.includes('--canvas:#1b1c20'))
  assert.ok(doc.includes('--surface:#22242a'))
})

test('opening prompt asks for the archive, not a handoff card to paste back', () => {
  const plugin = loadClient()
  const teacher = { id: 't1', name: '专业课d老师', course: '网络安全', workspace: 'X:\\ws' }
  const persona = { id: 'p1', name: '专业课d老师' }
  const archive = { points: [], weak: [] }
  const chapter = { id: 'c1', title: '第二章 计算机网络基础', units: [{ id: 'u1', title: '全章' }] }
  const unit = { id: 'u1', title: '全章', breakpoint: '', status: 'learning', mode: 'main' }
  const prompt = plugin.__test.buildPrompt(teacher, persona, archive, chapter, unit, 'main')
  assert.ok(prompt.includes('【学习板块 · 开场指令】'))
  assert.ok(prompt.includes('本次范围：第二章 计算机网络基础'))
  assert.ok(!prompt.includes('贴回'), 'the page must not ask the learner to paste anything back')
  assert.ok(prompt.includes('不要在回复里输出交接卡'))
  assert.ok(prompt.includes('updates JSON'))
  assert.ok(prompt.includes('笔记'))
  assert.ok(prompt.includes('以系统提示里的教学规范和本课程补充设定为准'), 'opening must defer to course addendum')
  assert.ok(prompt.includes('检查点只用课程设定允许的明确题型'))
  assert.ok(!prompt.includes('一次只讲一段'), 'pacing must be controlled by course addendum')
  assert.ok(!prompt.includes('白纸复现'), 'opening must not hardcode retired rules')
  const review = plugin.__test.buildPrompt(teacher, persona, archive, chapter, unit, 'review')
  assert.ok(!review.includes('贴回'))
  assert.ok(review.includes('按课程补充设定的节奏推进'), 'review opening defers to course pacing')
  assert.ok(!review.includes('三步修复'), 'review opening must not hardcode retired repair flow')
  const resumed = plugin.__test.buildPrompt(
    teacher,
    persona,
    archive,
    chapter,
    { id: 'u1', title: '全章', breakpoint: '2.2.2 OSI 七层', status: 'learning', mode: 'main' },
    'main',
  )
  assert.ok(resumed.includes('上次断点：2.2.2 OSI 七层'))
})

test('bare quiz assistant action renders a repair button from chat nodes', () => {
  const plugin = loadClient()
  const chat = {
    nodes: new Map([['n1', {
      data: {
        messageId: 'm1',
        blocks: [{ kind: 'text', text: '说明\n\nquiz\n{"title":"t","questions":[{"type":"short_answer","stem":"q","rows":2}]}' }],
      },
    }]]),
  }
  const action = plugin.__test.BareQuizAction({
    messageId: 'm1',
    useChat: (selector) => selector(chat),
    t: (key) => key,
  })
  assert.ok(action !== null)
  assert.equal(action.type, 'Fragment')
  const button = action.props.children[0]
  assert.equal(button.type, 'button')
  assert.equal(button.props.className, 'dsh-lb-quiz-repair')
  assert.equal(button.props.children[0], 'quizRepairAction')
  assert.equal(plugin.__test.BareQuizAction({
    messageId: 'm1',
    useChat: (selector) => selector(chat),
    t: (key) => key,
  }) !== null, true)
  const fencedChat = {
    nodes: new Map([['n2', { data: { messageId: 'm2', blocks: [{ kind: 'text', text: '```quiz\n{"title":"t","questions":[]}\n```' }] } }]]),
  }
  assert.equal(plugin.__test.BareQuizAction({
    messageId: 'm2',
    useChat: (selector) => selector(fencedChat),
    t: (key) => key,
  }), null)
})
