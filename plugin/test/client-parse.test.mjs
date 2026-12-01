import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

function loadClient() {
  let spec = null
  const window = {
    __ModuleLoader__: { load: (value) => { spec = value } },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  }
  const document = {
    createElement: () => ({ style: {}, setAttribute: () => {}, appendChild: () => {}, remove: () => {} }),
    querySelectorAll: () => [],
    head: { appendChild: () => {} },
    body: { appendChild: () => {} },
    addEventListener: () => {},
    removeEventListener: () => {},
  }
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
