import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import test from 'node:test'
import { emptyRecord, type FitnessRecord } from '../../shared/types.ts'
import { changes, nutritionRows, readNutrition, readRecord, recordRows } from '../rows.ts'
import { withRecord } from '../server.ts'

test('a stale goals edit preserves newer remote work', () => {
  const before = { ...emptyRecord(), profile: 'first', goals: 'old' }
  const remote = { ...before, profile: 'current', notes: [{ id: 'n', date: '2026-01-01', content: 'new' }] }
  const patch = changes(recordRows(before), recordRows({ ...before, goals: '' }))
  const merged = recordRows(remote)
  for (const { id, payload } of patch) merged.set(id, payload)
  assert.deepEqual(readRecord(changes(new Map(), merged)), { ...remote, goals: '' })
})

test('row identity does not depend on dates and unsupported versions are rejected', () => {
  const record = emptyRecord()
  record.plans.push({ id: 'w1', weekStart: '2026-01-05', version: 1, activities: [] })
  const before = recordRows(record)
  record.plans[0].weekStart = '2026-01-12'
  const patch = changes(before, recordRows(record))
  assert.equal(patch.length, 1)
  assert.deepEqual(readRecord(patch), record)
  patch[0].payload = patch[0].payload.replace('"version":1', '"version":2')
  assert.throws(() => readRecord(patch), /Unsupported record version/)
})

const dish: FitnessRecord = {
  ...emptyRecord(),
  goals: 'Eat well',
  recipes: [{ id: 'r1', version: 1, name: 'Soup', servings: 2, ingredients: [], steps: [] }],
  meals: [{ id: 'p1', version: 1, date: '2026-01-05', name: 'Soup', recipeId: 'r1' }],
  food: [{ id: 'f1', version: 1, eatenAt: '2026-01-05T12:00:00+01:00', name: 'Soup' }],
  shopping: [{ id: 's1', version: 1, weekStart: '2026-01-05', name: 'Salt', extra: true }],
}

test('food never enters the fitness table, where installed apps throw on unknown kinds', () => {
  const { recipes, meals, food, shopping } = dish
  assert.deepEqual(readRecord(changes(new Map(), recordRows(dish))), { ...emptyRecord(), goals: dish.goals })
  assert.deepEqual(readNutrition(changes(new Map(), nutritionRows(dish))), { recipes, meals, food, shopping })
})

test('unreadable food rows are skipped and survive later edits', () => {
  const [recipe, meal, food, shopping] = changes(new Map(), nutritionRows(dish))
  const stored = [
    { ...recipe, payload: recipe.payload.replace('"recipes"', '"supplements"') },
    { ...meal, payload: meal.payload.replace('"version":1', '"version":2') },
    { ...shopping, payload: '{"kind":"shopping"' },
    { ...shopping, payload: 'null' },
    food,
  ]
  const before = { ...emptyRecord(), ...readNutrition(stored) }
  assert.deepEqual(before, { ...emptyRecord(), food: dish.food })
  assert.deepEqual(changes(nutritionRows(before), nutritionRows(emptyRecord())), [{ id: food.id, payload: '' }])
})

test('malformed credentials never reach the callback', async () => {
  await assert.rejects(withRecord('invalid', async () => assert.fail()), /Invalid fitness credential/)
})

test('fresh requests recover encrypted history and discard failed edits', {
  skip: process.env.NITKA_LIVE_SYNC !== '1',
}, async () => {
  const secret = randomBytes(32).toString('base64url')
  await withRecord(secret, async record => {
    assert.deepEqual(record, emptyRecord())
    record.profile = 'Synthetic'
    record.goals = 'Test'
    record.notes = Array.from({ length: 64 }, (_, i) => ({
      id: 'note-' + i, date: '2026-01-01', content: 'Testing',
    }))
  })
  await assert.rejects(withRecord(secret, async record => {
    record.profile = 'Abandoned'
    throw new Error('Cancel')
  }), /Cancel/)
  await withRecord(secret, async record => {
    assert.equal(record.profile, 'Synthetic')
    assert.equal(record.notes.length, 64)
    record.profile = 'Edited'
    record.goals = ''
    record.notes = []
  })
  const result = await withRecord(secret, async record => record)
  assert.deepEqual(result, { ...emptyRecord(), profile: 'Edited' })
})
