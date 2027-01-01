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
  const reads = ['getFitnessContext', 'getProfile', 'getGoals', 'listNotes', 'searchExercises', 'getPlan', 'getSessions', 'getMeasurements',
    'getMeals', 'getRecipes', 'getShoppingList']
  const additions = ['addNote', 'startSession', 'logSet']
  const changes = ['updateProfile', 'updateGoals', 'updateNote', 'updatePlan', 'moveActivity',
    'swapExercise', 'finishSession', 'skipActivity', 'recordMeasurement',
    'updateMeals', 'updateRecipes', 'updateShoppingList', 'logFood']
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

test('tool descriptions state the training and food scope without directing unrelated file searches or tool calls', async () => {
  const { tools } = await request(emptyRecord(), client => client.listTools())
  const descriptions = new Map(tools.map(tool => [tool.name, tool.description]))
  for (const name of ['getFitnessContext', 'getProfile', 'updateProfile', 'getGoals', 'updateGoals', 'listNotes', 'addNote', 'updateNote']) {
    const description = descriptions.get(name) ?? ''
    assert.match(description, /training and everyday food data only.*medical records, diagnoses and treatment details/i, name)
    assert.doesNotMatch(description, /searching files|calling tools/i, name)
  }
  for (const name of ['getMeals', 'updateMeals', 'getRecipes', 'updateRecipes', 'getShoppingList', 'updateShoppingList', 'logFood']) {
    assert.doesNotMatch(descriptions.get(name) ?? '', /searching files|calling tools/i, name)
  }
  assert.match(descriptions.get('updateProfile') ?? '', /avoid peanuts.*diagnoses do not/i)
  assert.match(descriptions.get('updateMeals') ?? '', /not agreed to with proposed: true.*save recipes before/i)
  for (const name of ['getRecipes', 'updateRecipes']) assert.match(descriptions.get(name) ?? '', /never claim.*allergen-safe/i, name)
  for (const name of ['updateRecipes', 'logFood']) assert.match(descriptions.get(name) ?? '', /estimate.*never write 0 for unknown/i, name)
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

const curry = {
  id: 'curry', name: 'Chicken curry', servings: 2, minutes: 30, perServing: { kcal: 600 },
  ingredients: [{ name: 'Chicken breast', amount: 400, unit: 'g', aisle: 'Meat' }, { name: 'Salt' }],
  steps: [{ text: 'Cook it', timerSeconds: 600 }],
}
const dinner = { id: 'd1', date, slot: 'dinner', name: 'Curry night', recipeId: 'curry' }
const eaten = { id: 'f1', eatenAt: date + 'T19:00:00+01:00', name: 'Curry', plannedMealId: 'd1', kcal: 650 }

async function kitchen() {
  const nitka = setup()
  await nitka.call('updateRecipes', { recipes: [curry] })
  await nitka.call('updateMeals', { meals: [dinner] })
  return nitka
}

test('recipes patch by ID, replace supplied lists and keep unknown stored fields', async () => {
  const { record, call, reject, retry } = setup()
  await reject('updateRecipes', { recipes: [{ id: 'curry', name: 'Curry', servings: 2, steps: [] }] })
  await retry('updateRecipes', { recipes: [curry] })
  Object.assign(record.recipes[0], { source: 'grandma' })
  const ingredients = [{ name: 'Tofu', amount: 300, unit: 'g' }]
  await retry('updateRecipes', { recipes: [{ id: 'curry', ingredients }] })
  assert.deepEqual(record.recipes, [{ version: 1, ...curry, ingredients, source: 'grandma' }])
  await reject('updateRecipes', { recipes: [{ id: 'curry' }, { id: 'curry' }] })
  await reject('updateRecipes', { recipes: [{ id: 'curry' }], removeIds: ['curry'] })
  await reject('updateRecipes', { recipes: [{ id: 'curry', name: 'Changed' }, { id: 'new', name: 'Incomplete' }] })
  await reject('updateRecipes', { recipes: Array.from({ length: 21 }, (_, i) => ({ ...curry, id: 'r' + i })) })
  await reject('updateRecipes', {})
  await retry('updateRecipes', { removeIds: ['curry'] })
  assert.deepEqual(record.recipes, [])
})

test('recipes list as an index and open in full by ID, name or ingredient', async () => {
  const { record, call } = await kitchen()
  await call('updateRecipes', { recipes: [{ id: 'soup', name: 'Soup', servings: 4, ingredients: [{ name: 'Leek' }], steps: [] }] })
  const index = await call('getRecipes')
  assert.match(index, /Chicken curry \(curry\) · servings 2 · 30 min · per serving kcal 600\n- Soup \(soup\) · servings 4$/)
  assert.deepEqual(JSON.parse(await call('getRecipes', { format: 'json' }))[1], { id: 'soup', name: 'Soup', servings: 4 })
  assert.match(await call('getRecipes', { query: 'CURRY' }), /### Steps\n1\. Cook it · timer 10 min$/)
  assert.deepEqual(JSON.parse(await call('getRecipes', { query: 'leek', format: 'json' })), [record.recipes[1]])
  assert.deepEqual(JSON.parse(await call('getRecipes', { ids: ['curry'], format: 'json' })), [record.recipes[0]])
  assert.equal(await call('getRecipes', { query: 'beef' }), 'No matching recipes.')
})

test('a retried suggestion cannot undo acceptance, and declining removes the meal', async () => {
  const { record, call, reject, retry } = await kitchen()
  const suggestion = { meals: [{ ...dinner, id: 'd2', proposed: true }] }
  await retry('updateMeals', suggestion)
  assert.equal(record.meals[1].proposed, true)
  await retry('updateMeals', { meals: [{ id: 'd2', proposed: false }] })
  assert.equal('proposed' in record.meals[1], false)
  await call('updateMeals', suggestion)
  assert.equal('proposed' in record.meals[1], false)
  await retry('updateMeals', { removeIds: ['d2'] })
  assert.deepEqual(record.meals, [{ version: 1, ...dinner }])
  await reject('updateMeals', { meals: [{ id: 'd2', proposed: false }] })
})

test('meals need a known recipe when linked and keep their food links when moved', async () => {
  const { record, call, reject, retry } = await kitchen()
  await reject('updateMeals', { meals: [{ id: 'd1', servings: 4 }, { ...dinner, id: 'd2', recipeId: 'invented' }] })
  await reject('updateMeals', { meals: [{ id: 'd1' }], removeIds: ['d1'] })
  await call('logFood', { entries: [eaten] })
  await call('updateRecipes', { removeIds: ['curry'] })
  await retry('updateMeals', { meals: [{ ...dinner, date: '2026-12-18' }] })
  assert.equal(record.meals[0].date, '2026-12-18')
  assert.match(await call('getMeals', { from: '2026-12-18' }), /Curry night \(d1\) · recipe \(curry\) · logged \(f1\)/)
})

test('one planned meal is logged once unless the person ate another portion', async () => {
  const { record, call, reject, retry } = await kitchen()
  await reject('logFood', { entries: [{ ...eaten, plannedMealId: 'invented' }] })
  await reject('logFood', { entries: [{ ...eaten, eatenAt: date + 'T19:00:00' }] })
  await reject('logFood', { entries: [{ id: 'f1', name: 'Curry' }] })
  await retry('logFood', { entries: [eaten] })
  const second = { ...eaten, id: 'f2', kcal: 300 }
  await reject('logFood', { entries: [second] })
  await assert.rejects(call('logFood', { entries: [second] }), /already logged as f1\. Update that entry by ID/)
  await call('logFood', { entries: [{ id: 'f3', eatenAt: eaten.eatenAt, name: 'Curry' }] })
  await reject('logFood', { entries: [{ id: 'f3', plannedMealId: 'd1' }] })
  await retry('logFood', { entries: [{ ...second, anotherPortion: true }], removeIds: ['f3'] })
  assert.deepEqual(record.food, [{ version: 1, ...eaten }, { version: 1, ...second }])
  Object.assign(record.food[0], { photo: 'plate' })
  await retry('logFood', { entries: [{ id: 'f1', kcal: 700 }] })
  assert.deepEqual(record.food[0], { version: 1, ...eaten, kcal: 700, photo: 'plate' })
  await call('updateMeals', { removeIds: ['d1'] })
  await retry('logFood', { entries: [{ ...eaten, kcal: 710 }] })
})

test('getMeals filters inclusive local dates and leaves unknown calories unknown', async () => {
  const { record, call, reject } = await kitchen()
  assert.equal(await setup().call('getMeals'), 'No planned meals or logged food.')
  const late = { id: 'f2', eatenAt: '2026-12-18T00:30:00+05:00', name: 'Toast' }
  await call('logFood', { entries: [late, eaten] })
  const all = await call('getMeals')
  assert.match(all, /2026-12-17[\s\S]*1 entry · 650 kcal[\s\S]*2026-12-18[\s\S]*Toast \(f2\) · calories unknown/)
  assert.doesNotMatch(await call('getMeals', { from: date, to: date }), /Toast/)
  assert.deepEqual(JSON.parse(await call('getMeals', { to: date, format: 'json' })), { meals: record.meals, food: [record.food[1]] })
  await reject('getMeals', { from: '2026-12-18', to: date })
})

test('the shopping list shows what remains and names the meals it cannot include', async () => {
  const { call, retry } = await kitchen()
  await call('updateMeals', { meals: [
    { id: 'out', date, name: 'Eating out' }, { ...dinner, id: 'maybe', proposed: true },
    { ...dinner, id: 'rest', name: 'Leftovers', servings: 0 }, { ...dinner, id: 'later', date: '2026-12-21', name: 'Next week' },
  ] })
  const items = [{ name: 'chicken breast', unit: 'kg', got: 0.1 }, { name: 'Dish soap', extra: true }]
  await retry('updateShoppingList', { weekStart: '2026-12-20', items })
  const list = await call('getShoppingList', { weekStart: date })
  assert.match(list, /week of 2026-12-14\n\n### Meat\n- Chicken breast · need 400 g · got 100 g · remaining 300 g · for Curry night/)
  assert.match(list, /### Other\n- Dish soap · need unspecified · extra wanted\n- Salt · need unspecified · for Curry night/)
  assert.match(list, /may be incomplete\n.*Curry night \(maybe\) · not accepted yet\n.*Eating out \(out\) · no recipe$/)
  await call('updateRecipes', { removeIds: ['curry'] })
  const json = JSON.parse(await call('getShoppingList', { weekStart: date, format: 'json' }))
  assert.equal(json.weekStart, '2026-12-14')
  assert.deepEqual(json.items.map((item: { name: string }) => item.name), ['Dish soap'])
  assert.deepEqual(json.notIncluded.map((m: { id: string; reason: string }) => [m.id, m.reason]),
    [['d1', 'recipe missing'], ['maybe', 'not accepted yet'], ['out', 'no recipe']])
  assert.match(await call('getShoppingList'), /Nothing on the list/)
})

test('shopping updates convert units, clear fields and drop empty items', async () => {
  const { record, call, reject, retry } = setup()
  const update = (...items: Record<string, unknown>[]) => ({ weekStart: date, items })
  await retry('updateShoppingList', update({ name: 'Rice', unit: 'g', extra: 200 }))
  Object.assign(record.shopping[0], { shop: 'corner' })
  await retry('updateShoppingList', update({ name: 'rice', unit: 'kg', got: 1.5 }))
  const rice = { version: 1, id: '2026-12-14-rice--g', weekStart: '2026-12-14', name: 'Rice', unit: 'g', shop: 'corner' }
  assert.deepEqual(record.shopping, [{ ...rice, extra: 200, got: 1500 }])
  await reject('updateShoppingList', update({ name: 'Rice', unit: 'g', got: true }, { name: 'rice', unit: 'kg', got: true }))
  await reject('updateShoppingList', update({ name: 'Rice', unit: 'g' }))
  await reject('updateShoppingList', update({ name: 'Rice', unit: 'g', got: 0 }))
  await retry('updateShoppingList', update({ name: 'Rice', unit: 'g', got: false }))
  assert.deepEqual(record.shopping, [{ ...rice, extra: 200 }])
  const other = { version: 1 as const, id: '2026-12-07-tea', weekStart: '2026-12-07', name: 'Tea' }
  record.shopping.push(other)
  await retry('updateShoppingList', update({ name: 'Rice', unit: 'g', extra: false }, { name: 'Oil', got: false }))
  assert.deepEqual(record.shopping, [other])
  assert.match(await call('updateShoppingList', update({ name: 'Eggs', got: true })), /Not on the list under that name and unit: Eggs/)
})
