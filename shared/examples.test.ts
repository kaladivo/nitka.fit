import { expect, test } from 'bun:test'
import { getFitnessContext, formatPlan, formatSession, formatMeasurement } from './format'
import { parseFiles, validateRecord } from './validate'

const root = import.meta.dir + '/../protocol/v1/examples'
const files = await Promise.all([...new Bun.Glob('**/*').scanSync({ cwd: root, onlyFiles: true })]
  .sort().map(async path => ({ path, content: await Bun.file(root + '/' + path).text() })))

const { record, errors } = parseFiles(files)

test('the protocol example is valid in a folder, as individual files and as a snapshot', () => {
  expect(errors).toEqual([])
  expect(record.sessions).toHaveLength(2)
  expect(record.measurements).toHaveLength(2)
  expect(record.plans).toHaveLength(1)
  expect(record.notes).toHaveLength(1)
  expect(record.profile).toContain('weekday mornings')
  expect(record.goals).toContain('half marathon')
  expect(validateRecord(record)).toEqual([])
  for (const pathFor of [(path: string) => 'examples/' + path, (path: string) => path.split('/').pop()!]) {
    expect(parseFiles(files.map(f => ({ ...f, path: pathFor(f.path) })))).toEqual({
      record, errors, documents: new Set(['PROFILE.md', 'GOALS.md']),
    })
  }
})

test('context and individual views agree with the worked example', () => {
  const context = getFitnessContext(record, '2026-12-17')
  expect(context).toContain('2026-12-17 · athlete (n1)')
  expect(context).toContain('The bench was busy after the first set.')
  expect(context).toContain('Thu 17 · Strength (a1) · completed (s1)')
  expect(context).toContain('Meditation (a2) · 20 min target · in progress (s2)')
  expect(context).toContain('Fri 18 · Running (a3) · 5 km target · planned')
  expect(context).toContain('Strength · 1 completed · 3 working sets · 14 min')
  expect(context).toContain('Bodyweight · 75.2 kg · 2026-12-17 (m2)')
  expect(context).not.toContain('75.4')
  expect(formatPlan(record.plans[0])).toContain('Bench press · 3 × 8–12 reps · rest 120 s · exercise (barbell-bench-press)')
  expect(formatSession(record.sessions[0])).toContain('Dumbbell press · 20 kg per hand × 10/9 · exercise (dumbbell-bench-press)')
  expect(formatMeasurement(record.measurements[0])).toContain('2026-12-14 06:45 · 75.4 kg (m1)')
})

test('the timed and drop set example is valid and matches its documented rendering', async () => {
  const doc = await Bun.file(root + '/../formats/session.md').text()
  const [, source, rendered] = doc.match(/```json\n([\s\S]+?)```\s+```markdown\n([\s\S]+?)```/)!
  const session = { ...record.sessions[0], exercises: JSON.parse(source) }
  expect(validateRecord({ ...record, sessions: [session] })).toEqual([])
  expect(formatSession(session)).toContain(rendered.trim())
})
