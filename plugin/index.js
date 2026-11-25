/**
 * Host half of the 学习板块 bundle.
 *
 * The browser page never touches the filesystem; this half owns three local
 * records and serves them over one authenticated Web route:
 *
 * - the teacher roster (`$DSH_HOME/data/learning-board/roster.json`): name,
 *   course, teaching instructions, workspace directory and 1–4 library roots;
 * - each teacher's learning archive, fixed to `<workspace>/学习档案/`:
 *   `progress.json` (chapters, units with their own session ids, one mastery
 *   record per knowledge point, weak points/mistakes, note index), the note
 *   Markdown files, and exported handoff cards. An existing directory is
 *   reused and the course root is never written;
 * - one index-only read of each library root: document extensions are listed
 *   recursively (hidden directories and `node_modules` skipped), and nothing
 *   is copied, moved or modified.
 *
 * Every route requires an admitted Peer, which is the same owner-only trust
 * the shipped file routes use. The browser reaches these routes through the
 * page origin, so the desktop shell forwards the request with its own
 * credential.
 */
import { promises as fs } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Mount point of this bundle's Web routes. */
const ROUTE_PREFIX = '/dsh-learning-board'
/** Read-only static assets shipped with the bundle (KaTeX runtime, styles and fonts). */
const ASSETS_DIR = fileURLToPath(new URL('./assets/', import.meta.url))
/** Extensions the asset route may answer, with their media types. */
const ASSET_TYPES = {
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
}
/** Long-lived cache header for these immutable package assets. */
const ASSET_CACHE = 'public, max-age=31536000, immutable'
/** Directory, inside the teacher's workspace, that owns every learning record. */
const ARCHIVE_DIR = '学习档案'
/** Upper bound for a course addendum, mirrored by the client. */
const ADDENDUM_MAX = 4000
/** Upper bound for a chapter scope note, mirrored by the client. */
const CHAPTER_RANGE_MAX = 1000
/** Name of the archive document inside `ARCHIVE_DIR`. */
const PROGRESS_FILE = 'progress.json'
/** Version written into the roster and archive documents. */
const RECORD_VERSION = 1
/** Document extensions the library index reports (lowercase). */
const DOCUMENT_EXTENSIONS = new Set([
  '.md', '.markdown', '.txt', '.pdf', '.pptx', '.ppt', '.docx', '.doc', '.tex',
  '.ipynb', '.c', '.h', '.cpp', '.cc', '.cxx', '.hpp', '.java', '.py', '.js', '.ts', '.zip',
])
/** Directory names never descended into. */
const SKIPPED_DIRECTORIES = new Set(['node_modules'])
/** Maximum directory depth below one library root. */
const MAX_DEPTH = 6
/** Maximum document rows one root may report. */
const MAX_ENTRIES = 400
/** Body ceiling for one write request. */
const MAX_BODY_BYTES = 4 * 1024 * 1024
/** Message and status carried by a refused request. */
class RequestError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

/** Resolve a path under the shared DSH home the same way the harness does. */
function dshHome(...segments) {
  const configured = (process.env.DSH_HOME ?? '').trim()
  const home = configured === '' ? join(homedir(), '.dsh') : configured
  return join(home, ...segments)
}

function rosterFile() {
  return dshHome('data', 'learning-board', 'roster.json')
}

function personaFile() {
  return dshHome('data', 'learning-board', 'persona.md')
}

async function readPersonaText() {
  try {
    return await fs.readFile(personaFile(), 'utf8')
  } catch (error) {
    if (error && error.code === 'ENOENT') return ''
    throw new RequestError(500, '读取学习人设失败：' + messageOf(error))
  }
}

async function writePersonaText(text) {
  const file = personaFile()
  await fs.mkdir(dirname(file), { recursive: true })
  let backup = null
  try {
    const existing = await fs.readFile(file)
    backup = file + '.bak-' + new Date().toISOString().replace(/[:.]/g, '-')
    await fs.writeFile(backup, existing)
  } catch (error) {
    if (!error || error.code !== 'ENOENT') {
      throw new RequestError(500, '备份学习人设失败：' + messageOf(error))
    }
  }
  await fs.writeFile(file, text, 'utf8')
  return { file, backup }
}

function asText(value) {
  return typeof value === 'string' ? value : ''
}

function asArray(value) {
  return Array.isArray(value) ? value : []
}

function messageOf(error) {
  if (error instanceof Error && error.message) return error.message
  const text = String(error === undefined || error === null ? '' : error)
  return text === '' ? 'unknown error' : text
}

/** True when the value names a fixed filesystem location. */
function isPathLike(value) {
  if (typeof value !== 'string') return false
  const text = value.trim()
  if (text === '') return false
  return /^[A-Za-z]:[\\/]/.test(text) || text.indexOf('\\\\') === 0 || text.charAt(0) === '/'
}

function normalizeAbsolute(value, label) {
  if (!isPathLike(value)) throw new RequestError(400, label + ' 必须是绝对路径')
  if (!isAbsolute(value)) throw new RequestError(400, label + ' 必须是绝对路径')
  return resolve(value)
}

async function requireDirectory(target, label) {
  let stats
  try {
    stats = await fs.stat(target)
  } catch (error) {
    if (error && error.code === 'ENOENT') throw new RequestError(400, label + ' 不存在：' + target)
    throw new RequestError(400, label + ' 无法访问：' + messageOf(error))
  }
  if (!stats.isDirectory()) throw new RequestError(400, label + ' 不是文件夹：' + target)
  return target
}

async function readJsonFile(file) {
  let text
  try {
    text = await fs.readFile(file, 'utf8')
  } catch (error) {
    if (error && error.code === 'ENOENT') return { missing: true, value: null }
    throw error
  }
  try {
    return { missing: false, value: JSON.parse(text) }
  } catch (error) {
    return { missing: false, corrupt: true, value: null }
  }
}

async function writeJsonFile(file, value) {
  await fs.mkdir(dirname(file), { recursive: true })
  const data = JSON.stringify(value, null, 2)
  const temporary = file + '.' + process.pid + '.' + Math.random().toString(36).slice(2, 8) + '.tmp'
  await fs.writeFile(temporary, data, 'utf8')
  // Windows can refuse the rename while a scanner or reader still holds the
  // destination; retry briefly, then fall back to writing in place so a record
  // is never lost to a transient sharing violation.
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      await fs.rename(temporary, file)
      return
    } catch (error) {
      if (attempt === 5) {
        await fs.writeFile(file, data, 'utf8')
        try {
          await fs.unlink(temporary)
        } catch (cleanupError) {
          // The temporary copy is harmless if it cannot be removed.
        }
        return
      }
      await new Promise((resolve) => setTimeout(resolve, 20 * (attempt + 1)))
    }
  }
}

function archiveDirectory(workspace) {
  return join(workspace, ARCHIVE_DIR)
}

function updatesDirectory(workspace) {
  return join(archiveDirectory(workspace), 'updates')
}

function updatesDoneDirectory(workspace) {
  return join(updatesDirectory(workspace), 'done')
}

function progressFile(workspace) {
  return join(archiveDirectory(workspace), PROGRESS_FILE)
}

/** Keep a corrupt archive beside the fresh one instead of silently deleting it. */
async function quarantine(file) {
  const backup = file + '.corrupt-' + Date.now() + '.json'
  try {
    await fs.rename(file, backup)
    return backup
  } catch (error) {
    return null
  }
}

// ---------------------------------------------------------------------------
// Roster
// ---------------------------------------------------------------------------

function normalizeRoot(value, index) {
  if (!value || typeof value !== 'object') return null
  const target = asText(value.path).trim()
  if (target === '') return null
  const name = asText(value.name).trim()
  return {
    id: asText(value.id) || 'root-' + (index + 1),
    name: name === '' ? target.split(/[\\/]/).filter(Boolean).slice(-1)[0] || target : name,
    path: target,
  }
}

/**
 * A teacher avatar is either a small image data URL or a 1–2 character glyph.
 * Invalid or oversized values are dropped instead of rejecting the roster.
 */
function normalizeAvatar(value) {
  if (typeof value !== 'string') return ''
  const text = value.trim()
  if (text === '') return ''
  if (text.startsWith('data:image/')) {
    if (text.length > 120 * 1024) return ''
    return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(text) ? text : ''
  }
  return Array.from(text).slice(0, 2).join('')
}

function normalizeTeacher(value, index) {
  if (!value || typeof value !== 'object') return null
  const name = asText(value.name)
  const course = asText(value.course)
  const workspace = asText(value.workspace).trim()
  if ((name.trim() === '' && course.trim() === '') || workspace === '') return null
  const rawRoots = asArray(value.roots).map(normalizeRoot).filter(Boolean)
  if (rawRoots.length === 0 || rawRoots.length > 4) return null
  const roots = rawRoots
  return {
    id: asText(value.id) || 'teacher-' + (index + 1),
    name,
    course,
    persona: asText(value.persona),
    addendum: asText(value.addendum).trim().slice(0, ADDENDUM_MAX),
    workspace,
    roots,
    accent: Number.isInteger(value.accent) ? value.accent : index,
    avatar: normalizeAvatar(value.avatar),
    createdAt: asText(value.createdAt) || new Date().toISOString(),
    updatedAt: asText(value.updatedAt) || new Date().toISOString(),
  }
}

function normalizeRoster(value) {
  if (!value || typeof value !== 'object' || !Array.isArray(value.teachers)) {
    throw new RequestError(400, '老师名单格式无效')
  }
  const teachers = []
  for (const [index, raw] of value.teachers.entries()) {
    const teacher = normalizeTeacher(raw, index)
    if (teacher === null) {
      throw new RequestError(400, '第 ' + (index + 1) + ' 位老师缺少工作区或资料库根（需要 1–4 个）')
    }
    teachers.push(teacher)
  }
  const ids = new Set(teachers.map((teacher) => teacher.id))
  if (ids.size !== teachers.length) throw new RequestError(400, '老师 ID 重复')
  const selected = asText(value.selectedTeacherId)
  return {
    version: RECORD_VERSION,
    teachers,
    selectedTeacherId: teachers.some((teacher) => teacher.id === selected) ? selected : (teachers[0] ? teachers[0].id : null),
  }
}

async function readRoster() {
  const file = rosterFile()
  const result = await readJsonFile(file)
  if (result.missing) return { roster: null, repaired: null }
  if (result.corrupt) {
    const backup = await quarantine(file)
    return { roster: null, repaired: backup }
  }
  try {
    return { roster: normalizeRoster(result.value), repaired: null }
  } catch (error) {
    const backup = await quarantine(file)
    return { roster: null, repaired: backup }
  }
}

// ---------------------------------------------------------------------------
// Learning archive
// ---------------------------------------------------------------------------

function normalizeUnit(value) {
  if (!value || typeof value !== 'object') return null
  const title = asText(value.title)
  if (title.trim() === '') return null
  const modes = ['main', 'review']
  const statuses = ['not-started', 'learning', 'review', 'mastered']
  return {
    id: asText(value.id) || 'unit',
    title,
    mode: modes.includes(value.mode) ? value.mode : 'main',
    status: statuses.includes(value.status) ? value.status : 'not-started',
    sessionId: asText(value.sessionId) || null,
    breakpoint: asText(value.breakpoint),
    updatedAt: asText(value.updatedAt) || new Date().toISOString(),
  }
}

function normalizeChapter(value) {
  if (!value || typeof value !== 'object') return null
  const title = asText(value.title)
  if (title.trim() === '') return null
  return {
    id: asText(value.id) || 'chapter',
    title,
    range: asText(value.range).trim().slice(0, CHAPTER_RANGE_MAX),
    units: asArray(value.units).map(normalizeUnit).filter(Boolean),
  }
}

function normalizePoint(value) {
  if (!value || typeof value !== 'object') return null
  const title = asText(value.title)
  if (title.trim() === '') return null
  const levels = ['mastered', 'basic', 'needs-work', 'not-understood']
  return {
    id: asText(value.id) || 'point',
    chapterId: asText(value.chapterId) || null,
    unitId: asText(value.unitId) || null,
    title,
    level: levels.includes(value.level) ? value.level : 'not-understood',
    updatedAt: asText(value.updatedAt) || new Date().toISOString(),
  }
}

function normalizeWeak(value) {
  if (!value || typeof value !== 'object') return null
  const title = asText(value.title)
  if (title.trim() === '') return null
  return {
    id: asText(value.id) || 'weak',
    chapterId: asText(value.chapterId) || null,
    unitId: asText(value.unitId) || null,
    title,
    type: asText(value.type) || 'other',
    note: asText(value.note),
    createdAt: asText(value.createdAt) || new Date().toISOString(),
    updatedAt: asText(value.updatedAt) || new Date().toISOString(),
  }
}

function normalizeNoteIndexEntry(value) {
  if (!value || typeof value !== 'object') return null
  const file = asText(value.file)
  if (file === '') return null
  return {
    file,
    title: asText(value.title) || file.replace(/\.md$/i, ''),
    unitId: asText(value.unitId) || null,
    updatedAt: asText(value.updatedAt) || new Date().toISOString(),
  }
}

function normalizeArchive(value) {
  if (!value || typeof value !== 'object') throw new RequestError(400, '学习档案格式无效')
  const teacher = value.teacher && typeof value.teacher === 'object' ? value.teacher : {}
  return {
    version: RECORD_VERSION,
    teacher: { name: asText(teacher.name), course: asText(teacher.course) },
    chapters: asArray(value.chapters).map(normalizeChapter).filter(Boolean),
    points: asArray(value.points).map(normalizePoint).filter(Boolean),
    weak: asArray(value.weak).map(normalizeWeak).filter(Boolean),
    notes: asArray(value.notes).map(normalizeNoteIndexEntry).filter(Boolean),
    lastStudiedAt: Number.isFinite(value.lastStudiedAt) ? value.lastStudiedAt : null,
    updatedAt: asText(value.updatedAt) || new Date().toISOString(),
  }
}

function emptyArchive(teacher) {
  return {
    version: RECORD_VERSION,
    teacher: { name: teacher.name, course: teacher.course },
    chapters: [],
    points: [],
    weak: [],
    notes: [],
    lastStudiedAt: null,
    updatedAt: new Date().toISOString(),
  }
}

async function readArchive(workspace) {
  const file = progressFile(workspace)
  const result = await readJsonFile(file)
  if (result.missing) return { archive: null, file, archiveDirectory: archiveDirectory(workspace), repaired: null }
  if (result.corrupt) {
    const backup = await quarantine(file)
    return { archive: null, file, archiveDirectory: archiveDirectory(workspace), repaired: backup }
  }
  try {
    return { archive: normalizeArchive(result.value), file, archiveDirectory: archiveDirectory(workspace), repaired: null }
  } catch (error) {
    const backup = await quarantine(file)
    return { archive: null, file, archiveDirectory: archiveDirectory(workspace), repaired: backup }
  }
}

async function writeArchive(workspace, value) {
  await fs.mkdir(archiveDirectory(workspace), { recursive: true })
  const archive = normalizeArchive(value)
  archive.updatedAt = new Date().toISOString()
  await writeJsonFile(progressFile(workspace), archive)
  return archive
}

// ---------------------------------------------------------------------------
// Notes and handoff cards (Markdown files inside the archive directory)
// ---------------------------------------------------------------------------

/** A note or card file name: one path segment, no traversal, `.md` suffix. */
function safeMarkdownName(value, fallback) {
  const base = asText(value)
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 80)
  const name = base === '' ? fallback : base
  return name.toLowerCase().endsWith('.md') ? name : name + '.md'
}

function safeExistingName(value) {
  const text = asText(value)
  if (text === '' || text.includes('/') || text.includes('\\') || text === '.' || text === '..') {
    throw new RequestError(400, '笔记文件名无效')
  }
  if (!text.toLowerCase().endsWith('.md')) throw new RequestError(400, '笔记文件必须是 .md')
  return text
}

/** One flat `updates/*.json` file name; no separators, `.`, `..` or traversal. */
function safeUpdateName(value) {
  const text = asText(value).trim()
  if (text === '' || text.includes('/') || text.includes('\\') || text.includes('..')
    || text === '.' || text === '..') {
    throw new RequestError(400, '更新文件名无效')
  }
  if (!text.toLowerCase().endsWith('.json')) throw new RequestError(400, '更新文件必须是 .json')
  return text
}

async function fileExists(file) {
  try {
    await fs.access(file)
    return true
  } catch (error) {
    if (error && error.code === 'ENOENT') return false
    throw error
  }
}

async function listUpdateFiles(workspace) {
  const directory = updatesDirectory(workspace)
  let entries
  try {
    entries = await fs.readdir(directory, { withFileTypes: true })
  } catch (error) {
    if (error && error.code === 'ENOENT') return []
    throw error
  }
  const files = []
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    if (!entry.isFile()) continue
    if (!entry.name.toLowerCase().endsWith('.json')) continue
    const content = await fs.readFile(join(directory, entry.name), 'utf8')
    files.push({ name: entry.name, content })
  }
  return files
}

async function ackUpdateFiles(workspace, names) {
  const sourceDirectory = updatesDirectory(workspace)
  const doneDirectory = updatesDoneDirectory(workspace)
  await fs.mkdir(doneDirectory, { recursive: true })
  const moved = []
  for (const raw of names) {
    const name = safeUpdateName(raw)
    const source = join(sourceDirectory, name)
    if (!(await fileExists(source))) throw new RequestError(500, '更新文件不存在：' + name)
    let destination = join(doneDirectory, name)
    if (await fileExists(destination)) {
      const base = name.replace(/\.json$/i, '')
      let attempt = 1
      do {
        destination = join(doneDirectory, base + '-' + stamp() + (attempt > 1 ? '-' + attempt : '') + '.json')
        attempt += 1
      } while (await fileExists(destination))
    }
    await fs.rename(source, destination)
    moved.push(name)
  }
  return { moved, directory: doneDirectory }
}

async function listMarkdownFiles(directory) {
  let entries
  try {
    entries = await fs.readdir(directory, { withFileTypes: true })
  } catch (error) {
    if (error && error.code === 'ENOENT') return []
    throw error
  }
  const files = []
  for (const entry of entries) {
    if (!entry.isFile()) continue
    if (!entry.name.toLowerCase().endsWith('.md')) continue
    let stats = null
    try {
      stats = await fs.stat(join(directory, entry.name))
    } catch (error) {
      stats = null
    }
    files.push({
      file: entry.name,
      size: stats === null ? 0 : stats.size,
      modifiedAt: stats === null ? null : stats.mtime.toISOString(),
    })
  }
  files.sort((left, right) => String(right.modifiedAt).localeCompare(String(left.modifiedAt)))
  return files
}

function uniqueMarkdownName(existing, desired) {
  if (!existing.has(desired)) return desired
  const stem = desired.replace(/\.md$/i, '')
  for (let index = 2; index < 200; index += 1) {
    const candidate = stem + ' (' + index + ').md'
    if (!existing.has(candidate)) return candidate
  }
  return stem + '-' + Date.now() + '.md'
}

async function writeNote(workspace, request) {
  await fs.mkdir(archiveDirectory(workspace), { recursive: true })
  const directory = archiveDirectory(workspace)
  const files = await listMarkdownFiles(directory)
  const known = new Set(files.map((entry) => entry.file))
  const title = asText(request.title).trim()
  const body = asText(request.body)
  if (title === '' && body.trim() === '') throw new RequestError(400, '笔记内容为空')
  const previous = asText(request.file) === '' ? null : safeExistingName(request.file)
  const desired = safeMarkdownName(title === '' ? body.trim().split(/\r?\n/)[0].slice(0, 40) : title, '笔记')
  const target = previous !== null && previous === desired ? previous : uniqueMarkdownName(known, desired)
  await fs.writeFile(join(directory, target), body, 'utf8')
  if (previous !== null && previous !== target) {
    try {
      await fs.unlink(join(directory, previous))
    } catch (error) {
      // A vanished previous file leaves the new one in place.
    }
  }
  const read = await readArchive(workspace)
  const archive = read.archive === null ? emptyArchive({ name: '', course: '' }) : read.archive
  archive.notes = archive.notes
    .filter((entry) => entry.file !== previous && entry.file !== target)
    .concat([{
      file: target,
      title: title === '' ? target.replace(/\.md$/i, '') : title,
      unitId: asText(request.unitId) || null,
      updatedAt: new Date().toISOString(),
    }])
  await writeJsonFile(progressFile(workspace), archive)
  return { file: target, archive }
}

async function deleteNote(workspace, request) {
  const file = safeExistingName(request.file)
  const directory = archiveDirectory(workspace)
  try {
    await fs.unlink(join(directory, file))
  } catch (error) {
    if (!error || error.code !== 'ENOENT') throw error
  }
  const read = await readArchive(workspace)
  if (read.archive !== null) {
    read.archive.notes = read.archive.notes.filter((entry) => entry.file !== file)
    await writeJsonFile(progressFile(workspace), read.archive)
  }
  return { deleted: file }
}

async function writeCard(workspace, request) {
  const content = asText(request.content)
  if (content.trim() === '') throw new RequestError(400, '交接卡内容为空')
  await fs.mkdir(archiveDirectory(workspace), { recursive: true })
  const directory = archiveDirectory(workspace)
  const files = await listMarkdownFiles(directory)
  const known = new Set(files.map((entry) => entry.file))
  const requested = asText(request.name) === '' ? '学习进度交接卡-' + stamp() + '.md' : safeMarkdownName(request.name, '学习进度交接卡.md')
  const target = uniqueMarkdownName(known, requested)
  const file = join(directory, target)
  await fs.writeFile(file, content, 'utf8')
  return { file: target, absolutePath: file }
}

function stamp() {
  const date = new Date()
  const pad = (number) => String(number).padStart(2, '0')
  return '' + date.getFullYear() + pad(date.getMonth() + 1) + pad(date.getDate())
    + '-' + pad(date.getHours()) + pad(date.getMinutes())
}

// ---------------------------------------------------------------------------
// Library index (read-only)
// ---------------------------------------------------------------------------

async function indexLibraryRoot(rootPath) {
  const root = await requireDirectory(normalizeAbsolute(rootPath, '资料库根'), '资料库根')
  const entries = []
  let truncated = false

  async function walk(directory, depth) {
    if (truncated) return
    let dirents
    try {
      dirents = await fs.readdir(directory, { withFileTypes: true })
    } catch (error) {
      return
    }
    dirents.sort((left, right) => left.name.localeCompare(right.name))
    for (const dirent of dirents) {
      if (truncated) return
      if (dirent.name.startsWith('.')) continue
      const full = join(directory, dirent.name)
      if (dirent.isDirectory()) {
        if (SKIPPED_DIRECTORIES.has(dirent.name) || depth >= MAX_DEPTH) continue
        await walk(full, depth + 1)
        continue
      }
      if (!dirent.isFile()) continue
      const extension = extname(dirent.name).toLowerCase()
      if (!DOCUMENT_EXTENSIONS.has(extension)) continue
      entries.push({
        name: dirent.name,
        path: full,
        relative: relative(root, full).split(sep).join('/'),
        extension,
      })
      if (entries.length >= MAX_ENTRIES) {
        truncated = true
        return
      }
    }
  }

  await walk(root, 1)
  return { root, entries, truncated }
}

// ---------------------------------------------------------------------------
// HTTP plumbing
// ---------------------------------------------------------------------------

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  })
  response.end(body)
}

function sendError(response, status, message) {
  sendJson(response, status, { ok: false, error: { status, message } })
}

async function readBody(request) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw new RequestError(413, '请求内容过大')
    chunks.push(chunk)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  if (text.trim() === '') return {}
  try {
    const value = JSON.parse(text)
    if (!value || typeof value !== 'object') throw new Error('not an object')
    return value
  } catch (error) {
    throw new RequestError(400, '请求内容不是合法 JSON')
  }
}

function requireWorkspace(value) {
  return normalizeAbsolute(value, '工作区')
}

async function workspaceDirectory(value) {
  return requireDirectory(requireWorkspace(value), '工作区')
}

/**
 * Serve one file below the bundle's `assets/` directory. Only GET/HEAD, only
 * whitelisted extensions, and only paths that resolve inside the directory;
 * everything else is a 404 so the route never exposes package files.
 */
async function serveAsset(request, response, encodedPath) {
  const method = request.method ?? 'GET'
  if (method !== 'GET' && method !== 'HEAD') {
    sendError(response, 405, '资源只支持 GET')
    return
  }
  let decoded
  try {
    decoded = decodeURIComponent(encodedPath)
  } catch (error) {
    sendError(response, 404, '资源不存在')
    return
  }
  if (decoded === '' || decoded.includes('..') || decoded.includes('\\') || decoded.includes('\u0000') || decoded.startsWith('/')) {
    sendError(response, 404, '资源不存在')
    return
  }
  const extension = extname(decoded).toLowerCase()
  if (!Object.prototype.hasOwnProperty.call(ASSET_TYPES, extension)) {
    sendError(response, 404, '资源不存在')
    return
  }
  const root = resolve(ASSETS_DIR)
  const target = resolve(root, decoded)
  if (target !== root && !target.startsWith(root + sep)) {
    sendError(response, 404, '资源不存在')
    return
  }
  let data
  try {
    data = await fs.readFile(target)
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      sendError(response, 404, '资源不存在')
      return
    }
    throw error
  }
  response.writeHead(200, {
    'content-type': ASSET_TYPES[extension],
    'content-length': data.length,
    'cache-control': ASSET_CACHE,
  })
  response.end(method === 'HEAD' ? undefined : data)
}

async function handleRequest(request, response) {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1')
  const route = url.pathname.slice(ROUTE_PREFIX.length) || '/'
  const method = request.method ?? 'GET'

  if (route.startsWith('/assets/')) {
    await serveAsset(request, response, route.slice('/assets/'.length))
    return
  }

  if (route === '/health' && method === 'GET') {
    sendJson(response, 200, { ok: true, route: ROUTE_PREFIX, version: RECORD_VERSION })
    return
  }

  if (route === '/roster' && method === 'GET') {
    const read = await readRoster()
    sendJson(response, 200, { ok: true, roster: read.roster, repaired: read.repaired })
    return
  }

  if (route === '/roster' && method === 'PUT') {
    const body = await readBody(request)
    const roster = normalizeRoster(body.roster)
    await writeJsonFile(rosterFile(), roster)
    sendJson(response, 200, { ok: true, roster })
    return
  }

  if (route === '/persona' && method === 'GET') {
    const text = await readPersonaText()
    sendJson(response, 200, { ok: true, text, file: personaFile() })
    return
  }

  if (route === '/persona' && method === 'PUT') {
    const body = await readBody(request)
    if (typeof body.text !== 'string') throw new RequestError(400, '人设内容必须是字符串')
    const written = await writePersonaText(body.text)
    sendJson(response, 200, { ok: true, file: written.file, backup: written.backup })
    return
  }

  if (route === '/updates' && method === 'GET') {
    const workspace = await workspaceDirectory(url.searchParams.get('workspace'))
    const files = await listUpdateFiles(workspace)
    sendJson(response, 200, { ok: true, files })
    return
  }

  if (route === '/updates/ack' && method === 'POST') {
    const body = await readBody(request)
    const workspace = await workspaceDirectory(body.workspace)
    if (!Array.isArray(body.files)) throw new RequestError(400, '更新文件列表无效')
    const names = body.files.map((name) => {
      if (typeof name !== 'string') throw new RequestError(400, '更新文件名无效')
      return safeUpdateName(name)
    })
    const acked = await ackUpdateFiles(workspace, names)
    sendJson(response, 200, { ok: true, moved: acked.moved, directory: acked.directory })
    return
  }

  if (route === '/archive' && method === 'GET') {
    const workspace = await workspaceDirectory(url.searchParams.get('workspace'))
    const read = await readArchive(workspace)
    sendJson(response, 200, {
      ok: true,
      archive: read.archive,
      archiveDirectory: read.archiveDirectory,
      archiveFile: read.file,
      repaired: read.repaired,
    })
    return
  }

  if (route === '/archive' && method === 'PUT') {
    const body = await readBody(request)
    const workspace = await workspaceDirectory(body.workspace)
    const archive = await writeArchive(workspace, body.archive)
    sendJson(response, 200, { ok: true, archive, archiveFile: progressFile(workspace) })
    return
  }

  if (route === '/library' && method === 'GET') {
    const indexed = await indexLibraryRoot(url.searchParams.get('root'))
    sendJson(response, 200, { ok: true, ...indexed })
    return
  }

  if (route === '/notes' && method === 'GET') {
    const workspace = await workspaceDirectory(url.searchParams.get('workspace'))
    const requested = url.searchParams.get('file')
    if (requested !== null) {
      const file = safeExistingName(requested)
      const content = await fs.readFile(join(archiveDirectory(workspace), file), 'utf8')
      sendJson(response, 200, { ok: true, file, content })
      return
    }
    const files = await listMarkdownFiles(archiveDirectory(workspace))
    sendJson(response, 200, { ok: true, files })
    return
  }

  if (route === '/notes' && method === 'POST') {
    const body = await readBody(request)
    const workspace = await workspaceDirectory(body.workspace)
    const action = asText(body.action) || 'save'
    if (action === 'delete') {
      await deleteNote(workspace, body)
      const files = await listMarkdownFiles(archiveDirectory(workspace))
      sendJson(response, 200, { ok: true, files })
      return
    }
    if (action !== 'save') throw new RequestError(400, '未知的笔记操作')
    const saved = await writeNote(workspace, body)
    const files = await listMarkdownFiles(archiveDirectory(workspace))
    sendJson(response, 200, { ok: true, file: saved.file, files, archive: saved.archive })
    return
  }

  if (route === '/card' && method === 'POST') {
    const body = await readBody(request)
    const workspace = await workspaceDirectory(body.workspace)
    const written = await writeCard(workspace, body)
    sendJson(response, 200, { ok: true, file: written.file, absolutePath: written.absolutePath })
    return
  }

  throw new RequestError(404, '未知接口：' + route)
}

/**
 * Host plugin body: one authenticated prefix route serves the whole feature.
 * @param ctx - Host context carrying the web server.
 */
export function apply(ctx) {
  ctx.effect(
    () => ctx.webServer.register({
      kind: 'prefix',
      path: ROUTE_PREFIX,
      handler: async (request, response) => {
        try {
          await handleRequest(request, response)
        } catch (error) {
          if (response.headersSent) {
            try {
              response.end()
            } catch (closeError) {
              // The socket may already be gone; nothing else to answer.
            }
            return
          }
          const status = error instanceof RequestError ? error.status : 500
          if (status >= 500) console.error('learning-board: request failed', error)
          sendError(response, status, messageOf(error))
        }
      },
    }),
    'learning-board: routes',
  )
}

export const inject = ['webServer']
