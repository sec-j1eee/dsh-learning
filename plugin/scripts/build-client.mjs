import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const clientPath = resolve(root, 'client.js')
const sourcePath = resolve(root, 'src', 'format.js')
const start = '/* @generated:format:start */'
const end = '/* @generated:format:end */'
const client = readFileSync(clientPath, 'utf8')
const source = readFileSync(sourcePath, 'utf8').trimEnd()
const before = client.indexOf(start)
const after = client.indexOf(end)
if (before === -1 || after === -1 || after <= before) {
  throw new Error('format generation markers are missing from client.js')
}
const indented = source.split(/\r?\n/).map((line) => '    ' + line).join('\n')
const next = client.slice(0, before + start.length)
  + '\n' + indented + '\n    '
  + client.slice(after)
writeFileSync(clientPath, next)
console.log('generated client.js format block')
