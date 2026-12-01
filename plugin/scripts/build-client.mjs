import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const clientPath = resolve(root, 'client.js')
const modules = [
  { marker: 'format', source: 'src/format.js' },
  { marker: 'library-tree', source: 'src/library-tree.js' },
]
let client = readFileSync(clientPath, 'utf8')
for (const module of modules) {
  const start = `/* @generated:${module.marker}:start */`
  const end = `/* @generated:${module.marker}:end */`
  const source = readFileSync(resolve(root, module.source), 'utf8').trimEnd()
  const before = client.indexOf(start)
  const after = client.indexOf(end)
  if (before === -1 || after === -1 || after <= before) {
    throw new Error(`${module.marker} generation markers are missing from client.js`)
  }
  const indented = source.split(/\r?\n/).map((line) => '    ' + line).join('\n')
  client = client.slice(0, before + start.length)
    + '\n' + indented + '\n    '
    + client.slice(after)
  console.log(`generated client.js ${module.marker} block`)
}
writeFileSync(clientPath, client)
