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
