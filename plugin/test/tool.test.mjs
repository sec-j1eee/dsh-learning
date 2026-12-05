import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import test from 'node:test'

const hostUrl = new URL('../index.js', import.meta.url).href

const asText = (value) => (typeof value === 'string' ? value : '')

test('learning_record writes evidence and rejects a model-authored answer', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-learning-record-'))
  const previousHome = process.env.DSH_HOME
  t.after(() => {
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
    rmSync(root, { recursive: true, force: true })
  })
  process.env.DSH_HOME = root

  const workspace = join(root, 'workspace')
  const data = join(root, 'data', 'learning-board')
  const refs = join(root, 'refs')
  mkdirSync(join(data, 'personas'), { recursive: true })
  mkdirSync(join(workspace, '学习档案'), { recursive: true })
  mkdirSync(refs, { recursive: true })
  writeFileSync(join(data, 'roster.json'), JSON.stringify({
    personas: [{ id: 'p1', name: '测试老师' }],
    teachers: [{
      id: 't1',
      name: '测试老师',
      course: '测试课',
      personaId: 'p1',
      workspace,
      addendum: '',
      roots: [{ id: 'r1', name: '资料', path: refs }],
    }],
  }))
  writeFileSync(join(workspace, '学习档案', 'progress.json'), JSON.stringify({
    version: 1,
    chapters: [{
      id: 'c1',
      title: '第一章',
      units: [{
        id: 'u1',
        title: '全章',
        mode: 'main',
        status: 'learning',
        sessionId: 'session-test',
        sessions: [{ id: 'session-test', mode: 'main', attachments: [] }],
        breakpoint: '',
        updatedAt: '2026-12-01T00:00:00.000Z',
      }],
    }],
    points: [{ id: 'pt1', chapterId: 'c1', unitId: 'u1', title: '知识点一', level: 'basic' }],
    weak: [],
    cards: [],
    notes: [],
    reviewRuns: [],
    lastStudiedAt: null,
    updatedAt: '2026-12-01T00:00:00.000Z',
    rev: 1,
  }))

  const { apply } = await import(hostUrl)
  let registered = null
  const tools = {}
  const routes = []
  const session = { id: 'session-test', header: { cwd: workspace, agentPreset: 'learning' } }
  const agent = { session }
  const sessionController = {
    modelCatalog: async () => ({ default: { provider: 'test-provider', model: 'test-model' }, groups: [] }),
    events: async () => ({
      records: [{
        type: 'event',
        event: {
          type: 'user/message',
          data: { content: [{ type: 'text', text: '我的答案是：因为活动按结束时间排序，所以选第一个。' }] },
        },
      }],
    }),
  }
  let fakeMode = 'normal'
  const fakeLlm = {
    async *stream(options) {
      if (fakeMode === 'bad') {
        yield { type: 'text-delta', text: '{bad json' }
        yield { type: 'finish', reason: { kind: 'stop' } }
        return
      }
      if (fakeMode === 'slow') await new Promise((resolve) => setTimeout(resolve, 150))
      const prompt = (asText(options && options.messages && options.messages[0] && options.messages[0].content && options.messages[0].content[0] && options.messages[0].content[0].text))
      if (prompt.includes('4–8 道')) {
        yield { type: 'text-delta', text: '{"title":"测试题","questions":[{"type":"single_choice","stem":"哪个是正确项？","options":["A","B"],"answer":0,"pointTitle":"活动排序"},{"type":"fill_blank","stem":"填 ____","blanks":1,"answers":["X"]}]}' }
      } else if (prompt.includes('一页复习概述')) {
        yield { type: 'text-delta', text: '{"title":"测试概述","summary":"这是摘要","sections":[{"heading":"第一节","points":["要点一"],"locations":["notes.md › 第 1 页"]}],"examTips":["考试提示一"]}' }
      } else {
        yield { type: 'text-delta', text: '{"cards":[{"type":"basic","front":"活动按什么排序？","back":"结束时间"}]}' }
      }
      yield { type: 'finish', reason: { kind: 'stop' } }
    },
  }
  const ctx = {
    webServer: {
      register: (route) => {
        routes.push(route)
        return () => {}
      },
    },
    get: (name) => (name === 'llm' ? fakeLlm : (name === 'sessionController' ? sessionController : undefined)),
    effect: (fn) => {
      fn()
      return () => {}
    },
    inject: (_dependencies, callback) => callback({
      effect: (fn) => {
        fn()
        return () => {}
      },
      tools: {
        register: (definition, options) => {
          if (!definition.output || typeof definition.output.render !== 'function') {
            throw new TypeError('output.render must be a function')
          }
          tools[definition.name] = { definition, options }
          if (definition.name === 'learning_record') registered = tools[definition.name]
          return () => {}
        },
      },
      agentPresets: { presetForSession: (value) => (value.id === 'session-test' ? 'learning' : 'other') },
      sessionController,
    }),
  }
  const notes = [
    '# 第一章',
    '',
    '## 1.1 活动安排',
    '',
    '活动按结束时间排序，这是贪心选择的第一步。',
    '',
    '每次选择最早结束且与已选活动兼容的活动。',
    '',
  ].join('\n')
  writeFileSync(join(refs, 'notes.md'), notes, 'utf8')
  writeFileSync(join(workspace, '学习档案', 'test-note.md'), notes, 'utf8')
  apply(ctx)
  assert.ok(registered, 'learning_record must be registered')
  assert.ok(tools.learning_read, 'learning_read must be registered')
  for (const name of ['learning_record', 'learning_read']) {
    const definition = tools[name].definition
    assert.equal(definition.parameters.type, 'object')
    assert.ok(Array.isArray(definition.parameters.required))
    assert.equal(definition.output.schema.type, 'string')
    assert.equal(typeof definition.output.render, 'function')
    assert.equal(typeof tools[name].options.when, 'function')
  }
  assert.equal(registered.options.when({ agent }), true)
  assert.equal(registered.options.when({ agent: { session: { id: 'other' } } }), false)

  const result = JSON.parse(await registered.definition.execute({
    unitId: '全章',
    pointIds: ['知识点一'],
    kind: 'check',
    assistance: 'hint',
    question: '为什么选第一个活动？',
    answer: '因为活动按结束时间排序',
    correct: true,
    note: '回答了排序依据；还需补“最早结束”的证明。',
    breakpoint: '下次补最早结束的证明',
  }, { agent, signal: new AbortController().signal, turn: 3 }))
  assert.equal(result.ok, true)
  assert.equal(result.breakpointSaved, true)

  const evidence = JSON.parse(readFileSync(join(workspace, '学习档案', 'evidence.json'), 'utf8'))
  assert.equal(evidence.records.length, 1)
  assert.equal(evidence.records[0].kind, 'check')
  assert.equal(evidence.records[0].assistance, 'hint')
  assert.equal(evidence.records[0].turnId, '3')
  assert.deepEqual(evidence.records[0].pointIds, ['pt1'])
  const archive = JSON.parse(readFileSync(join(workspace, '学习档案', 'progress.json'), 'utf8'))
  assert.equal(archive.chapters[0].units[0].breakpoint, '下次补最早结束的证明')

  const outline = JSON.parse(await tools.learning_read.definition.execute({
    path: 'notes.md',
    outline: true,
  }, { agent, signal: new AbortController().signal, turn: 5 }))
  assert.equal(outline.ok, true)
  assert.ok(outline.total >= 2)
  assert.ok(outline.sections.length >= 1)

  const read = JSON.parse(await tools.learning_read.definition.execute({
    path: 'notes.md',
    count: 2,
  }, { agent, signal: new AbortController().signal, turn: 6 }))
  assert.equal(read.ok, true)
  assert.ok(typeof read.packetId === 'string' && read.packetId !== '')
  assert.equal(read.blocks.length, 2)
  assert.match(read.blocks[0].location, /第一章/)
  assert.match(read.blocks[0].text, /结束时间/)

  // The prompt size per read is capped: asking for more than 3 blocks must not
  // return more than 3.
  const capped = JSON.parse(await tools.learning_read.definition.execute({
    path: 'notes.md',
    count: 99,
  }, { agent, signal: new AbortController().signal, turn: 12 }))
  assert.equal(capped.ok, true)
  assert.ok(capped.blocks.length <= 3, 'count caps at 3, got ' + capped.blocks.length)

  const covered = JSON.parse(await registered.definition.execute({
    unitId: '全章',
    pointIds: ['知识点一'],
    packetId: read.packetId,
    blockIds: [read.blocks[0].id],
    kind: 'explained',
    note: '按原文块讲了活动安排的第一段。',
  }, { agent, signal: new AbortController().signal, turn: 7 }))
  assert.equal(covered.ok, true)
  assert.equal(covered.blocks, 1)
  const coverage = JSON.parse(readFileSync(join(workspace, '学习档案', 'coverage.json'), 'utf8'))
  assert.deepEqual(coverage.sources[read.sourceId].explained, [read.blocks[0].id])
  const evidenceAgain = JSON.parse(readFileSync(join(workspace, '学习档案', 'evidence.json'), 'utf8'))
  assert.equal(evidenceAgain.records.length, 2)
  assert.deepEqual(evidenceAgain.records[1].blockIds, [read.blocks[0].id])
  assert.deepEqual(covered.points, ['知识点一'])
  assert.deepEqual(covered.unmatchedPoints, [])

  // A topic the archive has no row for yet keeps its title instead of failing
  // the call: the mastery sync creates the row later and the two can be joined.
  const pending = JSON.parse(await registered.definition.execute({
    unitId: '全章',
    pointIds: ['知识点一', '还没建档的知识点'],
    kind: 'explained',
    note: '补测：档案里还不存在的知识点按标题记录。',
  }, { agent, signal: new AbortController().signal, turn: 9 }))
  assert.equal(pending.ok, true)
  assert.deepEqual(pending.points, ['知识点一', '还没建档的知识点'])
  assert.deepEqual(pending.unmatchedPoints, ['还没建档的知识点'])
  const evidencePending = JSON.parse(readFileSync(join(workspace, '学习档案', 'evidence.json'), 'utf8'))
  assert.equal(evidencePending.records.length, 3)
  assert.deepEqual(evidencePending.records[2].pointIds, ['pt1'])
  assert.deepEqual(evidencePending.records[2].pointTitles, ['知识点一', '还没建档的知识点'])

  await assert.rejects(
    () => registered.definition.execute({
      unitId: 'u1',
      kind: 'check',
      assistance: 'none',
      question: 'q',
      answer: '模型代答',
      correct: true,
      note: 'n',
    }, { agent, signal: new AbortController().signal, turn: 4 }),
    /真实用户回答/,
  )

  async function callRoute(path, body, method = 'POST') {
    const route = routes.find((item) => item.path === '/dsh-learning-board')
    assert.ok(route, 'learning-board prefix route must be registered')
    const request = Readable.from(method === 'GET' ? [] : [Buffer.from(JSON.stringify(body))])
    request.method = method
    request.url = '/dsh-learning-board' + path
    request.headers = { 'content-type': 'application/json' }
    return await new Promise((resolve, reject) => {
      const chunks = []
      const response = {
        statusCode: 200,
        headers: {},
        get headersSent() { return false },
        setHeader(name, value) { this.headers[name] = value },
        writeHead(status, headers) { this.statusCode = status; Object.assign(this.headers, headers || {}) },
        end(chunk) {
          if (chunk !== undefined) chunks.push(Buffer.from(chunk))
          resolve({ status: this.statusCode, body: Buffer.concat(chunks).toString('utf8') })
        },
      }
      Promise.resolve(route.handler(request, response)).catch(reject)
    })
  }

  const evidenceRoute = await callRoute('/evidence?workspace=' + encodeURIComponent(workspace), null, 'GET')
  assert.equal(evidenceRoute.status, 200)
  const evidencePayload = JSON.parse(evidenceRoute.body)
  assert.ok(evidencePayload.ok === true)
  assert.equal(evidencePayload.records.length, 3)
  assert.deepEqual(evidencePayload.records[0].pointTitles, ['知识点一'])
  assert.deepEqual(evidencePayload.records[2].pointTitles, ['知识点一', '还没建档的知识点'])

  const generatedResponse = await callRoute('/generate', {
    workspace,
    kind: 'cards',
    chapterId: 'c1',
    sourcePaths: [],
  })
  assert.equal(generatedResponse.status, 200)
  const generated = JSON.parse(generatedResponse.body)
  assert.equal(generated.ok, true)
  assert.equal(generated.kind, 'cards')
  assert.equal(generated.data.cards[0].front, '活动按什么排序？')

  const savedResponse = await callRoute('/generate/save', {
    workspace,
    kind: 'cards',
    data: generated.data,
  })
  assert.equal(savedResponse.status, 200)
  const saved = JSON.parse(savedResponse.body)
  assert.equal(saved.ok, true)
  assert.match(saved.file, /background-.*\.json$/)

  const startResponse = await callRoute('/generate/start', {
    workspace,
    kind: 'cards',
    chapterId: 'c1',
  })
  assert.equal(startResponse.status, 200)
  const started = JSON.parse(startResponse.body)
  assert.equal(started.job.status, 'running')
  let finishedJob = started.job
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const statusResponse = await callRoute('/generate/status?workspace=' + encodeURIComponent(workspace) + '&id=' + encodeURIComponent(started.job.id), null, 'GET')
    assert.equal(statusResponse.status, 200)
    finishedJob = JSON.parse(statusResponse.body).job
    if (finishedJob.status !== 'running') break
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  assert.equal(finishedJob.status, 'done')
  assert.equal(finishedJob.result.data.cards[0].front, '活动按什么排序？')

  const generatedQuizResponse = await callRoute('/generate', {
    workspace,
    kind: 'quiz',
    chapterId: 'c1',
    title: '自定义测验名',
  })
  assert.equal(generatedQuizResponse.status, 200)
  const generatedQuiz = JSON.parse(generatedQuizResponse.body)
  assert.equal(generatedQuiz.kind, 'quiz')
  assert.equal(generatedQuiz.data.title, '自定义测验名')
  assert.equal(generatedQuiz.data.questions[0].answer, 0)
  assert.equal(generatedQuiz.preview.questions[0].answer, undefined)
  assert.equal(generatedQuiz.preview.hasAnswer, true)

  const savedQuizResponse = await callRoute('/generate/save', {
    workspace,
    kind: 'quiz',
    data: generatedQuiz.data,
    chapterId: 'c1',
    unitId: 'u1',
  })
  assert.equal(savedQuizResponse.status, 200)
  const savedQuiz = JSON.parse(savedQuizResponse.body)
  assert.match(savedQuiz.file, /quiz-.*\.json$/)

  const listResponse = await callRoute('/quizzes?workspace=' + encodeURIComponent(workspace), null, 'GET')
  assert.equal(listResponse.status, 200)
  const list = JSON.parse(listResponse.body)
  assert.equal(list.quizzes.length, 1)
  assert.equal(list.quizzes[0].file, savedQuiz.file.split(/[\\/]/).pop())
  assert.equal(list.quizzes[0].title, '自定义测验名')

  const renamedResponse = await callRoute('/quiz/rename', {
    workspace,
    file: list.quizzes[0].file,
    title: '改名后的测验',
  })
  assert.equal(renamedResponse.status, 200)
  assert.equal(JSON.parse(renamedResponse.body).title, '改名后的测验')

  const quizResponse = await callRoute('/quiz?workspace=' + encodeURIComponent(workspace) + '&file=' + encodeURIComponent(list.quizzes[0].file), null, 'GET')
  assert.equal(quizResponse.status, 200)
  const quizPage = JSON.parse(quizResponse.body)
  assert.equal(quizPage.quiz.title, '改名后的测验')
  assert.equal(quizPage.quiz.questions[0].answer, undefined)

  const submitResponse = await callRoute('/quiz/submit', {
    workspace,
    file: list.quizzes[0].file,
    chapterId: 'c1',
    unitId: 'u1',
    answers: [[0], ['X']],
  })
  assert.equal(submitResponse.status, 200)
  const submitted = JSON.parse(submitResponse.body)
  assert.equal(submitted.score, 2)
  assert.equal(submitted.graded, 2)
  assert.equal(submitted.results[0].correct, true)

  const wrongResponse = await callRoute('/quiz/submit', {
    workspace,
    file: list.quizzes[0].file,
    chapterId: 'c1',
    unitId: 'u1',
    answers: [[1], ['Y']],
  })
  assert.equal(wrongResponse.status, 200)
  const wrong = JSON.parse(wrongResponse.body)
  assert.equal(wrong.score, 0)
  assert.equal(wrong.weakAdded, 2)
  assert.equal(wrong.pointsAdded, 1)
  const archiveAfterQuiz = JSON.parse(readFileSync(join(workspace, '学习档案', 'progress.json'), 'utf8'))
  assert.ok(archiveAfterQuiz.weak.some((item) => item.title === '活动排序'))
  assert.ok(archiveAfterQuiz.points.some((item) => item.title === '活动排序' && item.level === 'needs-work'))
  const attempts = JSON.parse(readFileSync(join(workspace, '学习档案', 'quiz-runs.json'), 'utf8'))
  assert.equal(attempts.runs.length, 2)
  const runsResponse = await callRoute('/quiz/runs?workspace=' + encodeURIComponent(workspace), null, 'GET')
  assert.equal(runsResponse.status, 200)
  assert.equal(JSON.parse(runsResponse.body).runs.length, 2)

  const selfGradeResponse = await callRoute('/quiz/self-grade', {
    workspace,
    file: list.quizzes[0].file,
    index: 1,
    correct: false,
    chapterId: 'c1',
    unitId: 'u1',
  })
  assert.equal(selfGradeResponse.status, 200)
  assert.equal(JSON.parse(selfGradeResponse.body).correct, false)
  const attemptsAfterSelfGrade = JSON.parse(readFileSync(join(workspace, '学习档案', 'quiz-runs.json'), 'utf8'))
  assert.equal(attemptsAfterSelfGrade.runs.at(-1).selfGrades['1'], false)

  const deleteResponse = await callRoute('/quiz/delete', { workspace, file: list.quizzes[0].file })
  assert.equal(deleteResponse.status, 200)
  const afterDelete = JSON.parse((await callRoute('/quizzes?workspace=' + encodeURIComponent(workspace), null, 'GET')).body)
  assert.equal(afterDelete.quizzes.length, 0)

  const coverageResponse = await callRoute('/coverage?workspace=' + encodeURIComponent(workspace), null, 'GET')
  assert.equal(coverageResponse.status, 200)
  assert.ok(JSON.parse(coverageResponse.body).sources[read.sourceId].explained.length >= 1)

  const sourcePath = join(refs, 'notes.md')
  const sourceOverviewResponse = await callRoute('/source-overview/save', {
    workspace,
    path: sourcePath,
    title: '笔记概述',
    summary: '资料摘要',
    sections: [{ heading: '小节', points: ['要点'], locations: ['notes.md › 小节 · p1'] }],
    examTips: ['提示'],
    model: { provider: 'test-provider', model: 'test-model' },
    range: '全文',
  })
  assert.equal(sourceOverviewResponse.status, 200)
  const sourceOverview = JSON.parse(sourceOverviewResponse.body).summary
  assert.equal(sourceOverview.title, '笔记概述')
  const sourceOverviewList = JSON.parse((await callRoute('/source-overviews?workspace=' + encodeURIComponent(workspace), null, 'GET')).body)
  assert.equal(sourceOverviewList.summaries[sourceOverview.sourceId].summary, '资料摘要')
  assert.deepEqual(sourceOverviewList.summaries[sourceOverview.sourceId].sections[0].locations, ['notes.md › 小节 · p1'])
  const conflictResponse = await callRoute('/source-overview/save', {
    workspace,
    path: sourcePath,
    title: '旧版本',
    summary: '旧摘要',
    rev: 0,
  })
  assert.equal(conflictResponse.status, 409)
  const outsideResponse = await callRoute('/source-overview/save', {
    workspace,
    path: 'D:/outside/notes.md',
    title: '越界',
    summary: '越界',
  })
  assert.equal(outsideResponse.status, 400)
  await callRoute('/source-overview/delete', { workspace, path: sourcePath })
  const sourceOverviewListAfterDelete = JSON.parse((await callRoute('/source-overviews?workspace=' + encodeURIComponent(workspace), null, 'GET')).body)
  assert.equal(sourceOverviewListAfterDelete.summaries[sourceOverview.sourceId], undefined)

  mkdirSync(join(workspace, '学习档案', 'generated'), { recursive: true })
  writeFileSync(join(workspace, '学习档案', 'generated', 'overview-old.json'), '{}', 'utf8')
  await callRoute('/source-overviews?workspace=' + encodeURIComponent(workspace), null, 'GET')
  assert.equal(existsSync(join(workspace, '学习档案', 'legacy-overviews', 'overview-old.json')), true)

  const overviewJobStart = JSON.parse((await callRoute('/generate/start', {
    workspace,
    kind: 'overview',
    sourcePaths: [sourcePath],
    range: '1',
    includeNotes: false,
  })).body)
  let overviewJob = overviewJobStart.job
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (overviewJob.status === 'done' || overviewJob.status === 'error' || overviewJob.status === 'cancelled') break
    await new Promise((resolve) => setTimeout(resolve, 10))
    const statusResponse = await callRoute('/generate/status?workspace=' + encodeURIComponent(workspace) + '&id=' + encodeURIComponent(overviewJobStart.job.id), null, 'GET')
    overviewJob = JSON.parse(statusResponse.body).job
  }
  assert.equal(overviewJob.status, 'done')
  assert.deepEqual(overviewJob.result.data.sections[0].locations, ['notes.md › 第 1 页'])
  assert.equal(overviewJob.result.material.notes, 0)

  fakeMode = 'bad'
  const badResponse = await callRoute('/generate', { workspace, kind: 'cards', chapterId: 'c1' })
  assert.equal(badResponse.status, 502)

  fakeMode = 'slow'
  const slowStart = JSON.parse((await callRoute('/generate/start', { workspace, kind: 'cards', chapterId: 'c1' })).body)
  const cancelled = JSON.parse((await callRoute('/generate/cancel', { id: slowStart.job.id })).body)
  assert.equal(cancelled.job.status, 'cancelled')
  let finalJob = cancelled.job
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const statusResponse = await callRoute('/generate/status?workspace=' + encodeURIComponent(workspace) + '&id=' + encodeURIComponent(slowStart.job.id), null, 'GET')
    finalJob = JSON.parse(statusResponse.body).job
    if (finalJob.status !== 'running') break
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  assert.equal(finalJob.status, 'cancelled')
  fakeMode = 'normal'
})
