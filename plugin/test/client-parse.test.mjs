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
  assert.equal(plugin.__test.parseVisual('html', 'x'.repeat(20481)), null)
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
  const [iframe, bar] = frame.props.children
  assert.equal(iframe.type, 'iframe')
  assert.equal(iframe.props.sandbox, 'allow-scripts')
  assert.equal(iframe.props.srcDoc, doc)
  assert.equal(iframe.props.style.height, '360px')
  assert.deepEqual(bar.props.children[0].props.children, ['visualKindSvg'])
  assert.deepEqual(bar.props.children[1].props.children, ['visualOpen'])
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
  const teacher = { id: 't1', name: '专业课d老师', course: '网络安全', workspace: 'D:\\ws' }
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
  const review = plugin.__test.buildPrompt(teacher, persona, archive, chapter, unit, 'review')
  assert.ok(!review.includes('贴回'))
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
