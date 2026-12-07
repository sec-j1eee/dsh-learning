import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

function localeKeys(start, end) {
  const block = source.slice(source.indexOf(start), source.indexOf(end))
  const keys = new Set()
  for (const match of block.matchAll(/^\s{6}([A-Za-z0-9_]+):/gm)) keys.add(match[1])
  return keys
}

test('learning board i18n has both locales for every literal t() key', () => {
  const zh = localeKeys('const zh = {', 'const en = {')
  const en = localeKeys('const en = {', 'const STYLES = [')
  assert.ok(zh.size > 100, 'zh locale should be populated')
  assert.ok(en.size > 100, 'en locale should be populated')
  const used = new Set()
  for (const match of source.matchAll(/\bt\('([A-Za-z0-9_]+)'\)/g)) used.add(match[1])
  const missingZh = Array.from(used).filter((key) => !zh.has(key))
  const missingEn = Array.from(used).filter((key) => !en.has(key))
  assert.deepEqual(missingZh, [])
  assert.deepEqual(missingEn, [])
})

test('learning board generation and coverage surfaces are present', () => {
  for (const marker of [
    'function GenerateDialog',
    'function CourseLibraryTab',
    'function ProgressCoverage',
    'function ProgressEvidence',
    "extension === 'MD'",
    'MarkdownView, { text: asText(payload.excerpt)',
    '/* @generated:format:start */',
    '/* @generated:library-tree:start */',
    'function formatBytes',
    'function buildLibraryTree',
    'var(--walk-note)',
    'dsh-cr-walk-grip',
    'clampWalkNoteWidth',
    'dsh-cr-pseudo',
    'learning-native-pseudo-',
    'libraryOverviewRange',
    'libraryOverviewCoverage',
    'libraryOverviewStale',
    'dsh-lb-library-overview-model',
    'coverageOpenSource',
    'libraryFocusLocation',
    'source-overview/save',
    'exportCardsCsv',
    'downloadCsv',
    'cardsCsvRows',
    'quizCsvRows',
    'generateSources',
    'progressCoverage',
    'coverageStats',
    'BareQuizAction',
    'quizRepairAction',
    'function VisualFrame',
    'function VisualFence',
    'learning-native-visual',
    'allow-scripts',
    'dsh-cr-visual',
  ]) {
    assert.ok(source.includes(marker), 'missing client marker: ' + marker)
  }
})

test('learning board English and Chinese have the new generation keys', () => {
  const zh = localeKeys('const zh = {', 'const en = {')
  const en = localeKeys('const en = {', 'const STYLES = [')
  for (const key of [
    'actionGenerate',
    'generateTitle',
    'generateHint',
    'generateRun',
    'generateSave',
    'generateCsv',
    'generatePreview',
    'progressCoverage',
    'progressEvidence',
    'actionExportCsv',
    'visualKindSvg',
    'visualKindHtml',
    'visualOpen',
  ]) {
    assert.ok(zh.has(key), 'zh missing ' + key)
    assert.ok(en.has(key), 'en missing ' + key)
  }
})
