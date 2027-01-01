import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { search } from '../shared/exercises.ts'
import { getFitnessContext } from '../shared/format.ts'
import type { FitnessRecord } from '../shared/types.ts'
import { validateRecord } from '../shared/validate.ts'
import {
  foodPatch, getMeals, getRecipes, getShoppingList, logFood, mealPatch, mealView, recipePatch, recipeView,
  shoppingPatch, shoppingView, updateMeals, updateRecipes, updateShoppingList,
} from './tools/food.ts'
import { moveActivity, planPatch, updatePlan } from './tools/plan.ts'
import { getMeasurements, getPlan, getSessions, listNotes, range, view } from './tools/reads.ts'
import { createSession, finish, finishSession, logSet, set, skip, start, swap, swapExercise } from './tools/sessions.ts'
import { scope } from './vault.ts'

const auth = { securitySchemes: [{ type: 'oauth2', scopes: [scope] }] }
const scopeText = 'For training and everyday food data only. Medical records, diagnoses and treatment details are outside the scope of this tool.'
const foodRules = 'Practical food rules such as "avoid peanuts" belong here, diagnoses do not. '
const estimates = 'If nutrition is not given, estimate it and tell the person it is an estimate. Omit what you cannot estimate and never write 0 for unknown values.'
const allergens = 'Never claim a recipe is allergen-safe.'
const reschedule = 'For rescheduling, clarify the workout and destination date before lookup unless the user asks for help choosing.'
const id = z.string().min(1)
const date = z.iso.date()
const content = z.string()
const measurement = z.strictObject({
  id,
  measuredAt: z.iso.datetime({ offset: true }),
  metric: z.string().min(1),
  value: z.number(),
  unit: z.string().min(1),
  notes: z.string().optional(),
})

function text(value: string) {
  return { content: [{ type: 'text' as const, text: value }] }
}

export function registerTools(server: McpServer, record: FitnessRecord): void {
  function read<S extends z.ZodRawShape>(
    name: string, description: string, inputSchema: z.ZodObject<S>,
    run: (source: FitnessRecord, args: z.output<z.ZodObject<S>>) => string,
  ) {
    server.registerTool<z.ZodObject, z.ZodObject<S>>(name, {
      description, inputSchema, _meta: auth, annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    }, args => text(run(record, args)))
  }

  function write<S extends z.ZodRawShape>(
    name: string, effect: 'append' | 'change', description: string, inputSchema: z.ZodObject<S>,
    run: (draft: FitnessRecord, args: z.output<z.ZodObject<S>>) => string,
  ) {
    server.registerTool<z.ZodObject, z.ZodObject<S>>(name, {
      description, inputSchema, _meta: auth,
      annotations: { readOnlyHint: false, destructiveHint: effect === 'change', idempotentHint: true, openWorldHint: false },
    }, args => {
      const draft = structuredClone(record)
      const saved = run(draft, args)
      const errors = validateRecord(draft)
      if (errors.length) throw new Error(errors.join('\n'))
      Object.assign(record, draft)
      return text('Saved ' + saved)
    })
  }

  read('getFitnessContext', `Read the fitness overview. Supply the user’s local date. Defaults to UTC today. Skip for general questions. ${scopeText}`,
    z.strictObject({ date: date.optional() }),
    (source, args) => getFitnessContext(source, args.date ?? new Date().toISOString().slice(0, 10)))

  for (const [field, label, hint] of [['profile', 'Profile', foodRules], ['goals', 'Goals', '']] as const) {
    read('get' + label, `Read the current ${field} Markdown. ${scopeText}`, z.strictObject({}), source => source[field])
    write('update' + label, 'change', `Replace the ${field} Markdown. Read first and preserve unrelated text. ${hint}${scopeText}`,
      z.strictObject({ content }), (draft, args) => {
        draft[field] = args.content
        return field
      })
  }

  read('listNotes', `Read dated Markdown notes, newest first. Supply id for the original source. ${scopeText}`,
    range, listNotes)
  write('addNote', 'append', `Add a dated Markdown note. Choose a unique ID and reuse it for retries. ${scopeText}`,
    z.strictObject({ id, date, content }), (draft, note) => {
      const current = draft.notes.find(n => n.id === note.id)
      if (!current) draft.notes.push(note)
      else if (current.date !== note.date || current.content !== note.content) {
        throw new Error('Note ID in use. Use updateNote to edit it.')
      }
      return note.id
    })
  write('updateNote', 'change', `Replace the Markdown of one existing note, optionally correcting its date. ${scopeText}`,
    z.strictObject({ id, date: date.optional(), content }), (draft, note) => {
      const current = draft.notes.find(n => n.id === note.id)
      if (!current) throw new Error('Unknown note ID.')
      Object.assign(current, note)
      return note.id
    })

  read('searchExercises', 'Search the Nitka exercise library before planning or swapping. Supply up to 20 exercise names, aliases, muscles or equipment. Each query returns up to five candidates. Use exerciseId only for a matching movement and variant.',
    z.strictObject({ queries: z.array(z.string().trim().min(1).max(120)).min(1).max(20) }),
    (_, { queries }) => JSON.stringify(queries.map(query => ({
      query,
      matches: search(query).slice(0, 5).map(({ id, name, primary, secondary, equipment, video }) =>
        ({ exerciseId: id, name, primary, secondary, equipment, hasVideo: !!video })),
    }))))
  read('getPlan', `Read plans by week ID or inclusive activity dates. JSON returns complete matching weeks. ${reschedule}`,
    view, getPlan)
  write('updatePlan', 'change', 'Patch a plan by ID. New plans need a Monday weekStart. Merge activities by stable ID. New activities need date and activity. Supply the complete exercise list when changing exercises. Keep the requested names and include exerciseId from searchExercises where matched. Only remove unlinked activities using removeActivityIds.',
    planPatch, updatePlan)
  write('moveActivity', 'change', `Reschedule one activity by ID, including across weeks. Keeps session links. ${reschedule}`,
    z.strictObject({ activityId: id, date }), (draft, args) => moveActivity(draft, args.activityId, args.date))

  read('getSessions', 'Read sessions by ID or inclusive local dates. Skips use their planned dates.',
    view, getSessions)
  write('startSession', 'append', 'Start a session with a unique ID and an offset timestamp. Provide plannedActivityId or a spontaneous activity. Reuse the ID on retry.',
    start, createSession)
  write('logSet', 'append', 'Append one actual set to an ongoing session. Use a setId unique within the session, reused on retry. Specify kg or kgPerHand, never both. Use the current exercise name. Inherits exerciseId from the plan or swap. For new movements use searchExercises when available.',
    set, logSet)
  write('swapExercise', 'change', 'Switch the first unfinished matching exercise, preserving the plan and logged sets. Include toExerciseId from searchExercises if the replacement matches. Choose a unique swapId for each switch and reuse it on retry. Without swapId, identical from/to pairs count as retries.',
    swap, swapExercise)
  write('finishSession', 'change', 'Complete a started session, or correct reported results by ID. Omit unknown metrics.',
    finish, finishSession)
  write('skipActivity', 'change', 'Skip an unstarted planned activity. Choose a unique session ID and reuse it on retry.',
    skip, createSession)

  read('getMeasurements', 'Read observations by ID, metric or inclusive local dates.',
    view.safeExtend({ metric: z.string().optional() }), getMeasurements)
  write('recordMeasurement', 'change', 'Record an observation with an offset timestamp. Use a new ID per reading. Reuse the ID to retry or correct a reading.',
    measurement, (draft, reading) => {
      const current = draft.measurements.find(m => m.id === reading.id)
      if (current) Object.assign(current, reading)
      else draft.measurements.push({ version: 1, ...reading })
      return reading.id
    })

  read('getMeals', 'Read planned meals, logged food and daily totals for inclusive local dates, or for the whole record without dates. Partial totals cover only entries with known values. JSON returns the source records.',
    mealView, getMeals)
  write('updateMeals', 'change', 'Plan, patch, move or remove meals by ID. Write suggestions the person has not agreed to with proposed: true, which only applies to new meals. Use proposed: false once they accept, and removeIds if they decline. New meals need date and name. Save recipes before the meals that use them. servings is how many to cook, 0 for leftovers. Change the date to move a meal and keep its food links.',
    mealPatch, updateMeals)
  read('getRecipes', `List saved recipes, or read full recipes by ID or search text in a recipe or ingredient name. ${allergens}`,
    recipeView, getRecipes)
  write('updateRecipes', 'change', `Save, patch or remove recipes by ID. New recipes need name, servings, ingredients and steps. Supplied ingredients, steps or perServing replace the stored ones completely. Use one consistent name and unit per ingredient across recipes so the shopping list adds up. List every measured ingredient, including water, and keep amounts out of the steps, because only ingredients scale with servings. ${estimates} ${allergens}`,
    recipePatch, updateRecipes)
  read('getShoppingList', 'Read the shopping list for the week containing weekStart, worked out from accepted meals and extras. States meals that could not be included. Defaults to UTC today.',
    shoppingView, getShoppingList)
  write('updateShoppingList', 'change', 'Set what to buy on top of the planned meals (extra) and what is bought or already at home (got) for the week containing weekStart. Use the name and unit shown on the list. Amounts are totals, not additions. Use true when no amount is given and false to clear.',
    shoppingPatch, updateShoppingList)
  write('logFood', 'change', `Log, correct or remove food eaten, by ID. Reuse the ID on retry. New entries need name and eatenAt, the person’s local time with their UTC offset rather than Z, so the food counts on the right day. Nutrition values are totals for what was eaten. Link a planned meal with plannedMealId. If that meal is already logged, update its entry, or set anotherPortion: true for a further portion. ${estimates}`,
    foodPatch, logFood)
}
