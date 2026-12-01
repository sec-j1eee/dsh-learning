import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import test from 'node:test'

const hostUrl = new URL('../index.js', import.meta.url).href
const toolsEntry = process.env.DSH_TOOLS_ENTRY

test('learning tools pass the real DSH JSON-schema assertions', { skip: !toolsEntry }, async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-learning-native-'))
  const previousHome = process.env.DSH_HOME
  t.after(() => {
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
    rmSync(root, { recursive: true, force: true })
  })
  process.env.DSH_HOME = root

  const tools = {}
  const ctx = {
    webServer: { register: () => () => {} },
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
          return () => {}
        },
      },
      sessionController: {},
    }),
  }
  const { apply } = await import(hostUrl)
  apply(ctx)
  assert.ok(tools.learning_record)
  assert.ok(tools.learning_read)

  const mod = await import(pathToFileURL(toolsEntry).href)
  assert.equal(typeof mod.assertSupportedJsonSchema, 'function')
  for (const name of ['learning_record', 'learning_read']) {
    mod.assertSupportedJsonSchema(tools[name].definition.parameters)
    mod.assertSupportedJsonSchema(tools[name].definition.output.schema)
  }
})
