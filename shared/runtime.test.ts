import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

test('Node 24 with tsx and the offline browser build work without runtime code generation', async () => {
  const script = `
    import { parseFiles, validateRecord } from './validate.ts'
    import { getFitnessContext } from './format.ts'
    const { record, errors } = parseFiles(${JSON.stringify(['plans/2026-12-14.json', 'sessions/2026-12-17-s1.json',
      'notes/2026-12-17-n1.md'].map(path => ({
        path, content: readFileSync(import.meta.dir + '/../protocol/v1/examples/' + path, 'utf8'),
      })))})
    if (errors.length || validateRecord(record).length) throw new Error('Import failed')
    console.log(getFitnessContext(record, '2026-12-17'))
  `
  const build = await Bun.build({
    target: 'browser', entrypoints: ['offline.ts'], minify: true,
    plugins: [{
      name: 'test-entry',
      setup(builder) {
        builder.onResolve({ filter: /^offline\.ts$/ }, () => ({ path: import.meta.dir + '/offline.ts' }))
        builder.onLoad({ filter: /\/offline\.ts$/ }, () => ({ contents: script, loader: 'ts' }))
      },
    }],
  })
  const run = (input: string) => {
    const result = Bun.spawnSync(['node', '--disallow-code-generation-from-strings', '--import', 'tsx',
      '--input-type=module'], { stdin: Buffer.from(input), cwd: import.meta.dir })
    expect(result.stderr.toString()).toBe('')
    expect(result.exitCode).toBe(0)
    return result.stdout.toString()
  }
  const output = run(script)
  expect(output).toContain('Strength · 1 completed · 3 working sets · 14 min')
  expect(output).toContain('athlete (n1)')
  const logs: string[] = []
  const browserCode = await build.outputs[0].text()
  expect(run(browserCode)).toBe(output)
  runInNewContext(browserCode, { console: { log: (value: string) => logs.push(value) } },
    { contextCodeGeneration: { strings: false, wasm: false } })
  expect(logs).toEqual([output.trimEnd()])
})
