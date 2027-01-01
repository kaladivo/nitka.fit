import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js'
import { emptyRecord, type FitnessRecord } from '../shared/types.ts'
import { createApp } from './app.ts'
import { registerTools } from './tools.ts'
import { randomKey, resource, Vault } from './vault.ts'

async function request<T>(record: FitnessRecord, run: (client: Client) => Promise<T>) {
  const server = new McpServer({ name: 'nitka', version: '1' })
  const client = new Client({ name: 'test', version: '1' })
  registerTools(server, record)
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  try {
    await client.connect(b)
    return await run(client)
  } finally {
    await client.close()
    await server.close()
  }
}

function setup() {
  const record = emptyRecord()
  const call = (name: string, args: Record<string, unknown> = {}) => request(record, async client => {
    const result = CallToolResultSchema.parse(await client.callTool({ name, arguments: args }))
    const item = result.content[0]
    assert.equal(item.type, 'text')
    if (result.isError) throw new Error(item.text)
    return item.text
  })
  async function reject(name: string, args: Record<string, unknown>) {
    const before = structuredClone(record)
    await assert.rejects(call(name, args))
    assert.deepEqual(record, before)
  }
  async function retry(name: string, args: Record<string, unknown>) {
    const response = await call(name, args)
    const saved = structuredClone(record)
    assert.equal(await call(name, args), response)
    assert.deepEqual(record, saved)
  }
  return { record, call, reject, retry }
}

const date = '2026-12-17'
const startedAt = date + 'T00:15:00+05:00'
const exercise = { name: 'Bench press', sets: 3, reps: [8, 12], restSec: 120 }
const week = {
  id: 'w1', weekStart: '2026-12-14', activities: [
    { id: 'a1', date, activity: 'strength', exercises: [exercise] },
    { id: 'a2', date, activity: 'meditation', targetMinutes: 20 },
    { id: 'a3', date: '2026-12-18', activity: 'run', targetKm: 5 },
  ],
}
const start = { id: 's1', startedAt, plannedActivityId: 'a1' }
const first = { sessionId: 's1', exercise: 'Bench press', setId: 'set1', reps: 10, kg: 60 }

test('advertises explicit safety and OAuth annotations for every tool', async () => {
  const { tools } = await request(emptyRecord(), client => client.listTools())
  const reads = ['getFitnessContext', 'getProfile', 'getGoals', 'listNotes', 'searchExercises', 'getPlan', 'getSessions', 'getMeasurements']
  const additions = ['addNote', 'startSession', 'logSet']
  const changes = ['updateProfile', 'updateGoals', 'updateNote', 'updatePlan', 'moveActivity',
    'swapExercise', 'finishSession', 'skipActivity', 'recordMeasurement']
  assert.deepEqual(tools.map(t => t.name).sort(), [...reads, ...additions, ...changes].sort())
  for (const t of tools) {
    assert.deepEqual(t._meta?.securitySchemes, [{ type: 'oauth2', scopes: ['fitness'] }])
    assert.equal(t.annotations?.readOnlyHint, reads.includes(t.name), t.name)
    assert.equal(t.annotations?.destructiveHint, changes.includes(t.name), t.name)
    assert.equal(t.annotations?.openWorldHint, false, t.name)
    if (!reads.includes(t.name)) assert.equal(t.annotations?.idempotentHint, true, t.name)
    assert.equal(t.inputSchema.type, 'object')
    assert.doesNotMatch(JSON.stringify(t.inputSchema), /"items":\[/, t.name + ' must use a single array item schema')
  }
})

test('tool descriptions state the fitness scope without directing unrelated file searches or tool calls', async () => {
  const { tools } = await request(emptyRecord(), client => client.listTools())
  const descriptions = new Map(tools.map(tool => [tool.name, tool.description]))
  for (const name of ['getFitnessContext', 'getProfile', 'updateProfile', 'getGoals', 'updateGoals', 'listNotes', 'addNote', 'updateNote']) {
    const description = descriptions.get(name) ?? ''
    assert.match(description, /training data only.*medical records, diagnoses and treatment details/i, name)
    assert.doesNotMatch(description, /searching files|calling tools/i, name)
  }
  for (const name of ['getPlan', 'moveActivity']) {
    assert.match(descriptions.get(name) ?? '', /workout and destination date before lookup/i, name)
  }
})

test('catalog search keeps batch order and unmatched names, with bounded candidates', async () => {
  const { call, reject } = setup()
  const queries = ['Reverse machine fly', 'My custom movement', 'bench']
  const [reverse, custom, bench] = JSON.parse(await call('searchExercises', { queries }))
  assert.equal(reverse.matches[0].exerciseId, 'machine-reverse-fly')
  assert.equal(reverse.matches[0].hasVideo, true)
  assert.equal('timed' in reverse.matches[0], false)
  const [carry] = JSON.parse(await call('searchExercises', { queries: ['dumbbell-farmers-carry'] }))
  assert.equal(carry.matches[0].timed, true)
  assert.deepEqual(custom, { query: queries[1], matches: [] })
  assert.equal(bench.matches.length, 5)
  await reject('searchExercises', { queries: ['  '] })
  await reject('searchExercises', { queries: Array(21).fill('press') })
})

test('display names survive catalog links, and renaming a movement cannot carry a stale link', async () => {
  const { record, call, reject } = setup()
  const patch = (item: typeof exercise & { exerciseId?: string }) => ({
    ...week, activities: [{ ...week.activities[0], exercises: [item] }],
  })
  const press = { ...exercise, name: 'Tlaky vsedě', exerciseId: 'seated-dumbbell-press' }
  await reject('updatePlan', patch({ ...press, exerciseId: 'invented' }))
  await call('updatePlan', patch(press))
  assert.deepEqual(record.plans[0].activities[0].exercises, [press])
  await call('updatePlan', patch({ ...exercise, name: press.name, sets: 2 }))
  assert.deepEqual(record.plans[0].activities[0].exercises, [{ ...press, sets: 2 }])
  record.plans[0].activities[0].exercises![0].exerciseId = 'retired-id'
  await call('updatePlan', patch({ ...press, exerciseId: 'retired-id' }))
  assert.equal(record.plans[0].activities[0].exercises![0].exerciseId, 'retired-id')
  await call('updatePlan', patch(exercise))
  assert.deepEqual(record.plans[0].activities[0].exercises, [exercise])
})

test('spontaneous sets reuse their own link while custom swaps stay unlinked', async () => {
  const { record, call, reject } = setup()
  await call('startSession', { id: start.id, startedAt, activity: 'strength' })
  await reject('logSet', { ...first, exerciseId: 'invented' })
  await call('logSet', { ...first, exerciseId: 'barbell-bench-press' })
  await call('logSet', { ...first, exercise: 'Custom', setId: 'second' })
  await call('logSet', { ...first, setId: 'third' })
  await call('swapExercise', { sessionId: start.id, from: first.exercise, to: 'My variation' })
  await call('logSet', { ...first, exercise: 'My variation', setId: 'fourth' })
  assert.deepEqual(record.sessions[0].exercises!.map(e => e.exerciseId),
    ['barbell-bench-press', undefined, 'barbell-bench-press', undefined])
})

test('retired links allow ongoing sets and exact retries but cannot be assigned anew', async () => {
  const { record, call, retry, reject } = setup()
  await call('updatePlan', week)
  record.plans[0].activities[0].exercises![0].exerciseId = 'retired-press'
  await call('startSession', start)
  const prior = { ...first, exerciseId: 'retired-press' }
  await retry('logSet', prior)
  await reject('logSet', { ...prior, exercise: 'Another press', setId: 'other' })
  const swap = { sessionId: start.id, from: first.exercise, to: 'Fly', swapId: 'switch' }
  await reject('swapExercise', { ...swap, toExerciseId: 'retired-fly' })
  await call('swapExercise', { ...swap, toExerciseId: 'machine-reverse-fly' })
  record.sessions[0].exercises![1].exerciseId = 'retired-fly'
  await retry('swapExercise', { ...swap, toExerciseId: 'retired-fly' })
  await retry('logSet', { ...first, setId: 'fly', exercise: 'Fly', exerciseId: 'retired-fly' })
  await call('logSet', prior)
  assert.deepEqual(record.sessions[0].exercises!.map(e => e.sets.length), [1, 1])
})

test('an extra set of the original movement cannot fill or relink its replacement', async () => {
  const { record, call } = setup()
  await call('updatePlan', week)
  await call('startSession', start)
  await call('swapExercise', {
    sessionId: start.id, from: first.exercise, to: 'Fly', toExerciseId: 'machine-reverse-fly',
  })
  await call('logSet', { ...first, exerciseId: 'barbell-bench-press' })
  await call('logSet', { ...first, exercise: 'Fly', setId: 'fly1' })
  await call('logSet', { ...first, exercise: 'Fly', setId: 'fly2' })
  assert.equal(record.sessions[0].exercises![2].exerciseId, 'machine-reverse-fly')
  await call('swapExercise', { sessionId: start.id, from: 'Fly', to: 'Push-up' })
  assert.equal(Reflect.get(record.sessions[0].exercises![3], 'nitkaSlot'), '["bench press",0]')
})

test('reordering or removing duplicate names preserves extensions and retired links', async () => {
  const { record, call } = setup()
  await call('updatePlan', week)
  const press = { name: 'Press', reps: 8, sets: 3 }
  const retired = { ...press, exerciseId: 'retired-press' }
  const current = { ...press, exerciseId: 'barbell-bench-press' }
  const old = { ...retired, tempo: 'slow' }
  const other = { ...current, tempo: 'fast' }
  record.plans[0].activities[0].exercises = [old, other]
  const patch = (exercises: typeof press[]) => ({ id: 'w1', activities: [{ id: 'a1', exercises }] })
  await call('updatePlan', patch([press, retired]))
  assert.deepEqual(record.plans[0].activities[0].exercises, [other, old])
  await call('updatePlan', patch([retired]))
  assert.deepEqual(record.plans[0].activities[0].exercises, [old])
})

test('the active occurrence carries its catalog ID through interleaved sets and swaps', async () => {
  const { record, call, reject, retry } = setup()
  const press = { ...exercise, name: 'Press', exerciseId: 'barbell-bench-press', sets: 1 }
  const other = { ...press, exerciseId: 'dumbbell-bench-press', sets: 3 }
  await call('updatePlan', { ...week, activities: [{ ...week.activities[0], exercises: [press, other] }] })
  await call('startSession', start)
  const set = { ...first, exercise: press.name }
  await retry('logSet', set)
  await reject('logSet', { ...set, exerciseId: other.exerciseId })
  await call('logSet', { ...set, setId: 'second' })
  const swap = { sessionId: start.id, from: press.name, to: 'My fly', toExerciseId: 'machine-reverse-fly', swapId: 'switch' }
  await reject('swapExercise', { ...swap, toExerciseId: 'invented' })
  await retry('swapExercise', swap)
  await reject('swapExercise', { ...swap, toExerciseId: press.exerciseId })
  await call('logSet', { ...set, exercise: 'Custom', setId: 'extra' })
  await reject('logSet', { ...set, exercise: swap.to, setId: 'third', exerciseId: other.exerciseId })
  await retry('logSet', { ...set, exercise: swap.to, setId: 'third' })
  const logged = record.sessions[0].exercises!.filter(e => e.sets.length)
  assert.deepEqual(logged.map(e => e.exerciseId), [press.exerciseId, other.exerciseId, undefined, swap.toExerciseId])
})

test('updatePlan accepts a rep count or exactly two positive range endpoints', async () => {
  const { call, reject, record } = setup()
  const patch = (reps: number | number[]) => ({
    ...week, activities: [{ ...week.activities[0], exercises: [{ ...exercise, reps }] }],
  })
  for (const reps of [10, [8, 12]]) {
    await call('updatePlan', patch(reps))
    assert.deepEqual(record.plans[0].activities[0].exercises?.[0].reps, reps)
  }
  for (const reps of [[8], [8, 10, 12], [0, 12]]) await reject('updatePlan', patch(reps))
})

test('unauthorized calls challenge ChatGPT and HTTP clients without accessing a record', async t => {
  const vault = new Vault(':memory:')
  t.after(() => vault.db.close())
  const run = t.mock.fn(async () => { throw new Error('Unexpected record access') })
  const app = createApp(vault, run)
  const post = (body: string, token?: string) => {
    const headers = new Headers({ 'Content-Type': 'application/json' })
    if (token) headers.set('Authorization', 'Bearer ' + token)
    return app.request(resource, { method: 'POST', headers, body })
  }
  const challenge = 'Bearer resource_metadata="https://mcp.nitka.fit/.well-known/oauth-protected-resource/mcp", scope="fitness"'
  for (const [id, token] of [[0, undefined], ['abc', randomKey()]] as const) {
    const params = { name: 'updateGoals', arguments: { content: 'Private' } }
    const response = await post(JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params }), token)
    assert.equal(response.status, 401)
    assert.equal(response.headers.get('WWW-Authenticate'), challenge + (token ? ', error="invalid_token"' : ''))
    assert.deepEqual(await response.json(), { error: 'unauthorized' })
  }
  for (const body of [
    '{',
    '{"jsonrpc":"2.0","id":1,"method":"initialize"}',
    '{"jsonrpc":"2.0","id":1,"method":"tools/call"}',
    '{"jsonrpc":"2.0","method":"tools/call","params":{"name":"getGoals"}}',
  ]) {
    const response = await post(body)
    assert.equal(response.status, 401)
    assert.equal(response.headers.get('WWW-Authenticate'), challenge)
    assert.deepEqual(await response.json(), { error: 'unauthorized' })
  }
  assert.equal(run.mock.callCount(), 0)
})

test('Markdown documents, note revisions and local context', async () => {
  const { call, retry, reject } = setup()
  const note = { id: 'n1', date, content: 'Keep **Friday** free.' }
  await call('updateGoals', { content: '# Goals\n\nRun 5 km' })
  await call('updateProfile', { content: 'Weekdays only' })
  assert.equal(await call('getGoals'), '# Goals\n\nRun 5 km')
  assert.equal(await call('getProfile'), 'Weekdays only')
  await retry('addNote', note)
  await reject('addNote', { ...note, content: 'duplicate ID' })
  await reject('updateNote', { ...note, content: '---\nid: n2\n---\nBad ID' })
  await call('updateNote', { id: 'n1', content: 'Move Friday' })
  assert.equal(await call('listNotes', { id: 'n1' }), 'Move Friday')
  assert.match(await call('listNotes', { from: date, to: date }), /2026-12-17 \(n1\)/)
  assert.match(await call('getFitnessContext', { date }), /2026-12-17[\s\S]*Weekdays only[\s\S]*Move Friday/)
})

test('swaps preserve the plan and all actual sets, including phone extensions', async () => {
  const { record, call, retry, reject } = setup()
  await retry('updatePlan', week)
  const before = structuredClone(record.plans)
  await retry('startSession', start)
  await reject('skipActivity', { id: 'another', plannedActivityId: 'a1' })
  await reject('logSet', { ...first, kgPerHand: 25 })
  await retry('logSet', first)
  await reject('logSet', { ...first, reps: 8 })
  await call('logSet', { ...first, setId: 'set2', reps: 9 })
  Object.assign(record.sessions[0].exercises![0].sets[0], { tempo: 'slow' })
  await retry('swapExercise', { sessionId: 's1', from: 'Bench press', to: 'Dumbbell press' })
  await retry('logSet', { sessionId: 's1', exercise: 'Dumbbell press', setId: 'set3', reps: 8, kgPerHand: 20 })
  await retry('finishSession', { sessionId: 's1', durationSeconds: 845, rpe: 7 })
  await call('startSession', start)
  await call('logSet', first)
  assert.deepEqual(record.plans, before)
  const session = record.sessions[0]
  assert.equal(session.status, 'completed')
  assert.equal(session.exercises?.length, 2)
  assert.deepEqual(session.exercises?.[0].sets, [
    { id: 'set1', reps: 10, kg: 60, tempo: 'slow' }, { id: 'set2', reps: 9, kg: 60 },
  ])
  assert.equal(Reflect.get(session.exercises![1], 'replaces'), 'Bench press')
  assert.equal(Reflect.get(session.exercises![1], 'nitkaSlot'), '["bench press",0]')
  assert.deepEqual(session.exercises?.[1].sets, [{ id: 'set3', reps: 8, kgPerHand: 20 }])
  await reject('logSet', { ...first, setId: 'set4' })
  const detailed = await call('getSessions', { id: 's1' })
  assert.match(detailed, /60 kg × 10\/9/)
  assert.match(detailed, /20 kg per hand/)
  assert.match(detailed, /replaces Bench press/)
  assert.match(detailed, /3 × 8–12 reps/)
  assert.doesNotMatch(detailed, /unavailable/)
  assert.match(await call('getSessions', { detail: 'full' }), /"tempo": "slow"/)
  assert.match(await call('getSessions', { detail: 'summary' }), /3 working sets · 14 min 5 s/)
})

test('plan edits and cross-week moves preserve extensions, siblings and actuals', async () => {
  const { record, call, reject, retry } = setup()
  await call('updatePlan', week)
  await call('startSession', start)
  await call('logSet', first)
  const actuals = structuredClone(record.sessions)
  const plan = record.plans[0]
  Object.assign(plan, { source: 'coach' })
  Object.assign(plan.activities[0], { venue: 'gym' })
  Object.assign(plan.activities[0].exercises![0], { tempo: 'slow' })
  await call('updatePlan', { id: 'w1', activities: [{ id: 'a1', exercises: [{ ...exercise, sets: 4 }] }] })
  assert.match(await call('getPlan', { detail: 'full' }), /"source": "coach"/)
  await reject('updatePlan', { id: 'w1', removeActivityIds: ['a1'] })
  await retry('moveActivity', { activityId: 'a1', date: '2026-12-22' })
  assert.equal(record.plans.length, 2)
  assert.deepEqual(record.plans[0].activities, week.activities.slice(1))
  assert.equal(record.plans[1].weekStart, '2026-12-21')
  assert.deepEqual(record.plans[1].activities, [{
    ...week.activities[0], date: '2026-12-22', venue: 'gym', exercises: [{ ...exercise, sets: 4, tempo: 'slow' }],
  }])
  assert.deepEqual(record.sessions, actuals)
  assert.deepEqual(JSON.parse(await call('getSessions', { from: date, to: date, format: 'json' })), actuals)
  assert.match(await call('getPlan', { from: '2026-12-22' }), /in progress \(s1\)/)
  assert.doesNotMatch(await call('getPlan', { from: date, to: date }), /run/i)
  assert.deepEqual(JSON.parse(await call('getPlan', { from: date, to: date, format: 'json' })), [record.plans[0]])
})

test('a complete exercise replacement clears omitted prescriptions and keeps extensions', async () => {
  const { record, call } = setup()
  await call('updatePlan', week)
  Object.assign(record.plans[0].activities[0].exercises![0], { tempo: 'slow', rir: 2, superset: 'A', notes: 'old' })
  const replacement = { name: 'Push-up', sets: 2, reps: 8 }
  await call('updatePlan', { id: 'w1', activities: [{ id: 'a1', exercises: [replacement] }] })
  assert.deepEqual(record.plans[0].activities[0].exercises, [{ ...replacement, tempo: 'slow' }])
})

test('untagged results count toward the first occurrence and extra sets stay with the last', async () => {
  const { record, call } = setup()
  const single = { ...exercise, sets: 1 }
  await call('updatePlan', { ...week, activities: [{ ...week.activities[0], exercises: [single, single] }] })
  await call('startSession', start)
  record.sessions[0].exercises = [{ name: exercise.name, sets: [{ reps: 8 }] }]
  await call('logSet', { ...first, exercise: 'bench press' })
  await call('logSet', { ...first, setId: 'extra' })
  const results = record.sessions[0].exercises
  assert.deepEqual(results.map(e => e.sets.length), [1, 2])
  assert.equal(Reflect.get(results[1], 'nitkaSlot'), '["bench press",1]')
})

test('identical swaps can target both occurrences without replaying an earlier switch', async () => {
  const { record, call, reject, retry } = setup()
  await call('updatePlan', { ...week, activities: [{ ...week.activities[0], exercises: [exercise, exercise] }] })
  await call('startSession', start)
  const args = { sessionId: 's1', from: 'bench press', to: 'Push-up' }
  await retry('swapExercise', { ...args, swapId: 'a' })
  await retry('swapExercise', { ...args, swapId: 'b' })
  await call('swapExercise', { ...args, swapId: 'a' })
  await reject('swapExercise', { ...args, to: 'Row', swapId: 'a' })
  assert.deepEqual(record.sessions[0].exercises?.map(e => Reflect.get(e, 'nitkaSlot')),
    ['["bench press",0]', '["bench press",1]'])
  const chained = { sessionId: 's1', from: 'Push-up', to: 'Press' }
  await call('swapExercise', chained)
  await call('swapExercise', { ...chained, from: 'Press', to: 'Dumbbell press' })
  const saved = structuredClone(record)
  await call('swapExercise', chained)
  assert.deepEqual(record, saved)
})

test('skips use the planned date and never invent results', async () => {
  const { record, call, retry, reject } = setup()
  await call('updatePlan', week)
  await retry('skipActivity', { id: 'skip', plannedActivityId: 'a2' })
  await reject('finishSession', { sessionId: 'skip', durationSeconds: 1200 })
  await reject('startSession', { ...start, plannedActivityId: 'a2' })
  await call('startSession', { ...start, plannedActivityId: 'a3' })
  await call('finishSession', { sessionId: 's1' })
  assert.equal(record.sessions[1].distanceKm, undefined)
  assert.match(await call('getSessions', { from: date, to: date }), /skipped/)
  assert.equal(await call('getSessions', { to: '2026-12-16', format: 'json' }), '[]')
  assert.match(await call('getPlan', { detail: 'summary' }), /1 completed · 0 in progress · 1 skipped · 1 remaining/)
  record.plans = []
  assert.equal(await call('getSessions', { id: 'skip', to: date, format: 'json' }), '[]')
  assert.match(await call('getSessions', { id: 'skip' }), /unavailable/)
})

test('spontaneous history excludes warm-ups and marks missing duration as partial', async () => {
  const { call } = setup()
  for (const id of ['s1', 's2']) await call('startSession', { id, startedAt, activity: 'strength' })
  await call('logSet', { ...first, isWarmup: true })
  await call('logSet', { ...first, setId: 'regular' })
  await call('finishSession', { sessionId: 's1', durationSeconds: 30 })
  await call('finishSession', { sessionId: 's2' })
  assert.match(await call('getSessions', { detail: 'summary' }), /2 completed · 1 working set \(partial\) · 30 s \(partial\)/)
})

test('measurements preserve repeated readings, units and extension data on correction', async () => {
  const { record, call, retry } = setup()
  const reading = { id: 'm1', measuredAt: startedAt, metric: 'weight', value: 75.4, unit: 'kg' }
  await retry('recordMeasurement', reading)
  Object.assign(record.measurements[0], { device: 'scale' })
  await call('recordMeasurement', { ...reading, id: 'm2', value: 75.2 })
  await call('recordMeasurement', { ...reading, id: 'm3', value: 166, unit: 'lb' })
  await call('recordMeasurement', { ...reading, value: 75.35 })
  assert.equal(record.measurements.length, 3)
  assert.match(await call('getMeasurements', { id: 'm1', detail: 'full' }), /"device": "scale"/)
  const summary = await call('getMeasurements', { detail: 'summary', from: date, to: date })
  assert.match(summary, /75.35 → 75.2 kg · 2 readings/)
  assert.match(summary, /166 lb · 1 reading/)
  await call('recordMeasurement', { ...reading, id: 'm4', measuredAt: date + 'T01:00:00+09:00', value: 76 })
  assert.match(await call('getMeasurements', { detail: 'summary' }), /76 → 75.2 kg · 3 readings/)
})

test('invalid inputs and cross-record conflicts leave the record untouched', async () => {
  const { call, reject } = setup()
  await reject('startSession', start)
  await reject('startSession', { ...start, startedAt: date + 'T12:00:00' })
  await reject('updatePlan', { ...week, weekStart: date })
  await call('updatePlan', week)
  await reject('updatePlan', { ...week, id: 'another' })
  await reject('updatePlan', { id: 'w1', title: 'Bad', activities: [{ id: 'a2', date: '2027-01-01' }] })
  await reject('updatePlan', { id: 'w1', activities: [{ id: 'a1', exercises: [{ ...exercise, reps: [12, 8] }] }] })
  await reject('updatePlan', { id: 'w1', activities: [{ id: 'a2' }, { id: 'a2' }] })
  await reject('getSessions', { from: date, to: '2026-12-16' })
  await reject('moveActivity', { activityId: 'a1', date: '2026-02-29' })
  await reject('updateProfile', { content: 'Oops', extra: 'unexpected' })
})

test('finishing a tracker workout freezes the clock and drops temporary state on retries', async () => {
  for (const since of [null, Date.now() - 15000]) {
    const { record, call, retry } = setup()
    await call('updatePlan', week)
    await call('startSession', start)
    Object.assign(record.sessions[0], {
      durationSeconds: 30, nitkaLive: { since, restEnd: 60, selected: { slot: 'press' } },
    })
    await retry('finishSession', { sessionId: 's1' })
    const session = record.sessions[0]
    assert.equal('nitkaLive' in session, false)
    if (since === null) assert.equal(session.durationSeconds, 30)
    else assert.ok(session.durationSeconds! >= 45)
  }
})

function strengthWeek(...exercises: Record<string, unknown>[]) {
  return { ...week, activities: [{ ...week.activities[0], exercises }] }
}

test('timed sets store one rep and retries compare time, drops and a supplied timestamp', async () => {
  const { record, call, retry, reject } = setup()
  await call('startSession', { id: 's1', startedAt, activity: 'strength' })
  const hold = { sessionId: 's1', exercise: 'Plank', setId: 'hold', durationSeconds: 45, completedAt: startedAt }
  await retry('logSet', hold)
  const { completedAt, durationSeconds, ...untimed } = hold
  const saved = structuredClone(record)
  await call('logSet', { ...untimed, durationSeconds, reps: 1 })
  assert.deepEqual(record, saved)
  assert.deepEqual(record.sessions[0].exercises![0].sets, [{ id: 'hold', reps: 1, durationSeconds: 45, completedAt }])
  await reject('logSet', { ...hold, durationSeconds: 50 })
  await reject('logSet', { ...hold, isDrop: true })
  await reject('logSet', { ...hold, completedAt: date + 'T00:16:00+05:00' })
  await reject('logSet', { ...untimed, setId: 'empty' })
  await reject('logSet', { ...hold, setId: 'zero', durationSeconds: 0 })
  await reject('logSet', { ...hold, setId: 'local', completedAt: date + 'T00:16:00' })
  await reject('logSet', { ...hold, setId: 'both', isWarmup: true, isDrop: true })
})

test('a drop joins the working set it continues and counts toward nothing', async () => {
  const { record, call, retry } = setup()
  const single = { ...exercise, sets: 1, exerciseId: 'barbell-bench-press' }
  await call('updatePlan', strengthWeek(single, { ...single, exerciseId: 'dumbbell-bench-press' }))
  await call('startSession', start)
  await call('logSet', first)
  await call('logSet', { ...first, exercise: 'Row', setId: 'row' })
  await retry('logSet', { ...first, setId: 'drop', kg: 40, isDrop: true, exerciseId: 'barbell-bench-press' })
  await call('logSet', { ...first, setId: 'next' })
  await call('finishSession', { sessionId: 's1' })
  const results = record.sessions[0].exercises!
  assert.deepEqual(results.map(e => [e.exerciseId, e.sets.map(s => s.id)]), [
    ['barbell-bench-press', ['set1', 'drop']], [undefined, ['row']], ['dumbbell-bench-press', ['next']],
  ])
  assert.match(await call('getSessions', { detail: 'summary' }), /3 working sets/)
})

test('slots follow removals, order, queued set counts and superset changes made in the tracker', async () => {
  const { record, call, reject } = setup()
  const press = { ...exercise, sets: 1 }
  await call('updatePlan', strengthWeek(press, press, press, { name: 'Row', sets: 2, reps: 8, superset: 'A' }))
  await call('startSession', start)
  const slots = [0, 1, 2].map(index => JSON.stringify(['bench press', index]))
  const row = JSON.stringify(['row', 0])
  Object.assign(record.sessions[0], { nitkaLive: {
    order: [slots[2], slots[1], row, slots[0]],
    changes: { [slots[0]]: { removed: true }, [slots[1]]: { superset: 'B' } },
    queue: { [slots[2]]: { done: 0, sets: [{ isWarmup: true }, {}, { isDrop: true }, {}] }, [row]: { done: 0, sets: [{}] } },
  } })
  for (const setId of ['a', 'b', 'c']) await call('logSet', { ...first, setId })
  await call('logSet', { ...first, exercise: 'Row', setId: 'd' })
  await reject('swapExercise', { sessionId: 's1', from: 'Row', to: 'Pulldown' })
  await call('logSet', { ...first, exercise: 'Row', setId: 'extra' })
  const results = record.sessions[0].exercises!
  assert.deepEqual(results.map(e => [Reflect.get(e, 'nitkaSlot'), e.superset, e.sets.length]),
    [[slots[2], undefined, 2], [slots[1], 'B', 1], [row, 'A', 2]])
  Object.assign(record.sessions[0], { nitkaLive: { changes: { [row]: { superset: '' } } }, exercises: [] })
  await call('logSet', { ...first, exercise: 'Row', setId: 'plain' })
  const plain = record.sessions[0].exercises!.at(-1)!
  assert.deepEqual(plain, { name: 'Row', sets: [{ id: 'plain', reps: 10, kg: 60 }], nitkaSlot: row })
})

test('assistant sets use up rows queued in the tracker, and a swap clears what belonged to the old movement', async () => {
  const { record, call } = setup()
  await call('updatePlan', strengthWeek({ ...exercise, sets: 2 }))
  await call('startSession', start)
  const slot = JSON.stringify(['bench press', 0])
  Object.assign(record.sessions[0], { nitkaLive: {
    queue: { [slot]: { done: 0, sets: [{ isWarmup: true }, { kg: 70 }, { isDrop: true }, { kg: 75 }] } },
    changes: { [slot]: { restSec: 30, perHand: true } }, hold: { slot, start: 5 },
  } })
  const live = () => Reflect.get(record.sessions[0], 'nitkaLive')
  await call('logSet', { ...first, setId: 'warm', isWarmup: true })
  assert.deepEqual(live().queue[slot], { done: 0, sets: [{ kg: 70 }, { isDrop: true }, { kg: 75 }] })
  await call('logSet', first)
  await call('logSet', first)
  await call('logSet', { ...first, setId: 'drop', isDrop: true })
  assert.deepEqual(live().queue[slot], { done: 1, sets: [{ kg: 75 }] })
  await call('logSet', { ...first, setId: 'another', isDrop: true })
  assert.deepEqual(live().queue[slot], { done: 1, sets: [{ kg: 75 }] })
  await call('swapExercise', { sessionId: 's1', from: first.exercise, to: 'Plank' })
  assert.deepEqual(live(), { queue: { [slot]: { done: 1, sets: [{}] } }, changes: { [slot]: { restSec: 30, durationSeconds: 30 } } })
})

test('a replacement keeps the superset of the exercise it replaces', async () => {
  const { record, call } = setup()
  await call('updatePlan', strengthWeek({ ...exercise, superset: 'A' }))
  await call('startSession', start)
  await call('logSet', first)
  await call('swapExercise', { sessionId: 's1', from: first.exercise, to: 'Push-up' })
  await call('logSet', { ...first, exercise: 'Push-up', setId: 'set2' })
  assert.deepEqual(record.sessions[0].exercises!.map(e => [e.superset, e.sets.length]), [['A', 1], ['A', 1]])
})

test('plans accept time, load and warm-ups, and clear them when omitted', async () => {
  const { record, call, reject } = setup()
  const hold = { name: 'Plank', sets: 3, durationSeconds: 45, kg: 10, warmupSets: 1 }
  await call('updatePlan', strengthWeek(hold))
  const saved = () => record.plans[0].activities[0].exercises
  assert.deepEqual(saved(), [{ ...hold, reps: 1 }])
  assert.match(await call('getPlan'), /Plank · 3 × 45 s · 10 kg · 1 warm-up set/)
  await reject('updatePlan', strengthWeek({ ...hold, kgPerHand: 5 }))
  await reject('updatePlan', strengthWeek({ name: 'Plank', sets: 3 }))
  await reject('updatePlan', strengthWeek({ ...hold, durationSeconds: 0 }))
  await call('updatePlan', strengthWeek({ name: 'Plank', sets: 3, reps: 12, kgPerHand: 5 }))
  assert.deepEqual(saved(), [{ name: 'Plank', sets: 3, reps: 12, kgPerHand: 5 }])
})
