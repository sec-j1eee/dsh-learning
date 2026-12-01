import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

const hostUrl = new URL('../index.js', import.meta.url).href
const { extractOfficeText, renderVisualPages, pageRangeSet, pdfParagraphs, readCoverage, writeCoverage, latestUserText } = await import(hostUrl)

test('latestUserText ignores time-context and system-reminder records', async () => {
  const answer = '【答题】单元 1\nQ1: C\nQ2: B'
  const controller = {
    events: async () => ({
      records: [
        { event: { type: 'user/message', data: { content: [{ type: 'text', text: answer }], source: { kind: 'user' } } } },
        { event: { type: 'user/message', data: { content: [{ type: 'text', text: 'Time sampled while preparing turn 4' }], source: { kind: 'time-context' } } } },
        { event: { type: 'user/message', data: { content: [{ type: 'text', text: '<system-reminder>ctx</system-reminder>' }], source: { kind: 'runtime-context' } } } },
      ],
    }),
  }
  assert.equal(await latestUserText(controller, 'session-test'), answer)
})

test('coverage writes reject stale revisions', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-learning-coverage-'))
  try {
    await writeCoverage(root, { a: { sourceId: 'a', path: 'a.md', explained: [], needsReview: [] } }, 1, 0)
    const read = await readCoverage(root)
    assert.equal(read.rev, 1)
    await assert.rejects(
      () => writeCoverage(root, { a: { sourceId: 'a', path: 'a.md', explained: [], needsReview: [] } }, 2, 0),
      /覆盖已被其他操作更新/,
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('overview page ranges accept lists and reject invalid input', () => {
  assert.deepEqual(Array.from(pageRangeSet('1-2,4', 10)), [1, 2, 4])
  assert.equal(pageRangeSet('全文', 10), null)
  assert.throws(() => pageRangeSet('x', 10))
  assert.throws(() => pageRangeSet('4-2', 10))
})

test('PDF paragraphs preserve a page-local sequence', () => {
  assert.deepEqual(pdfParagraphs('first\n\nsecond\n\nthird'), ['first', 'second', 'third'])
  assert.deepEqual(pdfParagraphs('first\nsecond'), ['first', 'second'])
})

test('office extraction uses the host conversion service', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-learning-office-'))
  try {
    const output = join(root, 'converted.txt')
    writeFileSync(output, '课件正文', 'utf8')
    const ctx = {
      get: (name) => name === 'officeKit'
        ? {
            convertTo: async (request) => {
              assert.equal(request.extension, 'docx')
              assert.equal(request.format, 'txt')
              return { path: output }
            },
          }
        : undefined,
    }
    const text = await extractOfficeText(ctx, {
      path: join(root, 'source.docx'),
      extension: '.docx',
      version: '1:1',
      size: 1,
    })
    assert.equal(text, '课件正文')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('visual PDF pages become image blocks only for image-capable models', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-learning-visual-'))
  try {
    const source = join(root, 'source.pdf')
    writeFileSync(source, Buffer.from('pdf'))
    const attachment = { attachmentId: 'a1', mediaType: 'image/png', bytes: 3, width: 1, height: 1 }
    const ctx = {
      get: (name) => {
        if (name === 'officeKit') {
          return {
            renderImages: async (request) => {
              assert.deepEqual(request.pages, [2])
              return { images: [{ png: new Uint8Array([1, 2, 3]), page: 2 }] }
            },
          }
        }
        if (name === 'attachments') {
          return { saveImages: async (images) => images.map(() => attachment) }
        }
        return undefined
      },
    }
    const material = {
      unit: null,
      sources: [{
        title: '纯图页.pdf',
        visual: { file: { path: source, version: '1:1', size: 3 }, pages: [2] },
      }],
    }
    const blocks = await renderVisualPages(
      ctx,
      { resolveModel: async () => ({ inputModalities: ['image'] }) },
      { provider: 'p', model: 'm' },
      material,
      undefined,
      () => {},
    )
    assert.equal(blocks.length, 1)
    assert.equal(blocks[0].type, 'image')
    assert.deepEqual(blocks[0].attachment, attachment)
    const noVision = await renderVisualPages(
      ctx,
      { resolveModel: async () => ({ inputModalities: ['text'] }) },
      { provider: 'p', model: 'm' },
      material,
      undefined,
      () => {},
    )
    assert.deepEqual(noVision, [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
