import { expect, test } from 'bun:test'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { importFiles, asOf } from './local'
import { getFitnessContext } from '../shared/format'

const output = join(import.meta.dir, 'dist')

test('all generated pages link to the current source, worked examples and existing anchors', () => {
  const paths = readdirSync(output, {recursive: true, encoding: 'utf8'})
  const pages = paths.filter(path => path.endsWith('.html'))
  expect(pages).toContain('spec/index.html')
  for (const page of pages) {
    const html = readFileSync(join(output, page), 'utf8')
    for (const [, path, hash] of html.matchAll(/(?:href|src)="(\/[^"#]*)(#[^"]+)?"/g)) {
      const file = join(output, path, path.endsWith('/') ? 'index.html' : '')
      expect(existsSync(file), page + ' → ' + path).toBe(true)
      if (hash && path !== '/explore/') expect(readFileSync(file, 'utf8')).toContain('id="' + hash.slice(1) + '"')
    }
  }
  const index = readFileSync(join(output, 'llms.txt'), 'utf8')
  for (const file of readdirSync(join(import.meta.dir, '../protocol'), {recursive: true, encoding: 'utf8'})) {
    if (!/\.(md|json)$/.test(file)) continue
    expect(index).toContain('https://nitka.fit/protocol/' + file)
    expect(readFileSync(join(output, 'protocol', file), 'utf8')).toBe(readFileSync(join(import.meta.dir, '../protocol', file), 'utf8'))
  }
})

test('the downloadable example opens in the viewer and generates the linked context', async () => {
  const file = new File([readFileSync(join(output, 'example.zip'))], 'example.zip')
  const { record, errors, counts } = await importFiles([file])
  expect(errors).toEqual([])
  expect(counts).toEqual({ profile: 1, goals: 1, notes: 1, plans: 1, sessions: 2, measurements: 2 })
  const press = record.plans[0].activities.find(a => a.exercises?.some(e => e.name === 'Bench press'))
  const session = record.sessions.find(s => s.plannedActivityId === press?.id)
  expect(session?.exercises?.[1].name).toBe('Dumbbell press')
  expect(getFitnessContext(record, asOf(record))).toContain('The bench was busy')
})

test('a broken archive or unsupported JSON never hides other files in the selection', async () => {
  const data = await importFiles([
    new File(['broken'], 'bad.zip'),
    new File(['{"id":"x","version":2}'], '2026-12-17-x.json'),
    new File(['# Goals\n\nWork on mobility.'], 'GOALS.md'),
  ])
  expect(data.total).toBe(1)
  expect(data.record.goals).toContain('mobility')
  expect(data.errors.join('\n')).toContain('bad.zip')
  expect(data.errors.join('\n')).toContain('unsupported version 2')
})
