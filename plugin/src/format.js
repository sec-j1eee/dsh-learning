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
