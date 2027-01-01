import type { ComponentChildren } from 'preact'
import { monday } from '../shared/dates'
import { amountText, byMealTime, dayFood, ingredientText, nutrients, shoppingList, total, type ShoppingLine } from '../shared/food'
import { duration } from '../shared/format'
import type { FitnessRecord, FoodEntry, Meal, Nutrition, Recipe } from '../shared/types'
import { count, date, join, reference, shoppingWeeks, type Collection } from './RecordBrowser'

type Open = (group: Collection, index: number) => void
type Props<T> = { record: FitnessRecord; item: T; open: Open }
const units = { kcal: ' kcal', proteinG: ' g protein', carbsG: ' g carbs', fatG: ' g fat' }

function nutrition(values: Nutrition) {
  return join(...nutrients.map(key => values[key] !== undefined && values[key] + units[key]))
}

function cooking({ proposed, servings, recipeId }: Meal) {
  return join(proposed && 'Proposed', servings === 0 ? 'Leftovers' :
    servings !== undefined ? 'Cook ' + count(servings, 'serving') : recipeId && 'Cook the full recipe')
}

function Jump({ id, children, go }: { id: string; children: ComponentChildren; go: () => void }) {
  return <button class="jump" onClick={go}>{children} {reference(id)} →</button>
}

function MealJumps({ record, meals, open }: { record: FitnessRecord; meals: Meal[]; open: Open }) {
  return <>{[...meals].sort(byMealTime).map(meal => <Jump id={meal.id} go={() => open('meals', record.meals.indexOf(meal))}>
    <small>{join(date(meal.date), cooking(meal))}</small> · {meal.name}
  </Jump>)}</>
}

export function RecipeDetail({ record, item, open }: Props<Recipe>) {
  const meals = record.meals.filter(meal => meal.recipeId === item.id)
  return <>
    <p>{join(count(item.servings, 'serving'), item.minutes !== undefined && item.minutes + ' min')}</p>
    <p>Per serving · {nutrition(item.perServing ?? {}) || 'nutrition unknown'}</p>
    {item.notes && <p>{item.notes}</p>}
    <section>
      <h3>Ingredients</h3>
      {item.ingredients.map(ingredient => <div class="exercise">
        <strong>{ingredient.name}</strong>
        <p>{join(ingredientText(ingredient) || 'No amount', ingredient.notes, ingredient.aisle)}</p>
      </div>)}
    </section>
    <section class="markdown">
      <h3>Steps</h3>
      <ol>{item.steps.map(step => <li>{step.text} {step.timerSeconds !== undefined && <small>{duration(step.timerSeconds)}</small>}</li>)}</ol>
    </section>
    <section>
      <h3>Planned meals</h3>
      {meals.length ? <MealJumps {...{ record, meals, open }} /> : <p>No planned meal uses this recipe.</p>}
    </section>
  </>
}

export function MealDetail({ record, item, open }: Props<Meal>) {
  const recipe = record.recipes.find(({ id }) => id === item.recipeId)
  return <>
    <div class="mono">{join(date(item.date), item.slot)} · {reference(item.id)}</div>
    {item.proposed && <p><span class="signal">Proposed</span> · Waiting for the person to accept. Nothing is added to the shopping list yet.</p>}
    {item.servings === 0 ? <p>Leftovers · Nothing to cook or buy</p> : cooking(item) && <p>{cooking({ ...item, proposed: false })}</p>}
    {item.notes && <p>{item.notes}</p>}
    <section>
      <h3>Recipe</h3>
      {recipe ? <Jump id={recipe.id} go={() => open('recipes', record.recipes.indexOf(recipe))}>{recipe.name}</Jump>
        : item.recipeId ? <p>Unavailable recipe · {reference(item.recipeId)}</p> : <p>No recipe linked.</p>}
      <button class="jump" onClick={() => open('shopping', shoppingWeeks(record).indexOf(monday(item.date)))}>Shopping for this week →</button>
    </section>
    <section>
      <h3>Eaten</h3>
      {record.food.map((entry, i) => entry.plannedMealId === item.id && <Jump id={entry.id} go={() => open('food', i)}>
        <small>{date(entry.eatenAt)}</small> · {entry.name}
      </Jump>)}
      {!record.food.some(entry => entry.plannedMealId === item.id) && <p>Nothing logged for this meal.</p>}
    </section>
  </>
}

export function FoodDetail({ record, item, open }: Props<FoodEntry>) {
  const meal = record.meals.find(({ id }) => id === item.plannedMealId)
  const day = item.eatenAt.slice(0, 10)
  const entries = dayFood(record, day)
  return <>
    <div class="mono">{date(day)} · {item.eatenAt.slice(11, 16)} · {reference(item.id)}</div>
    <p>{join(item.kcal === undefined && 'Calories unknown', nutrition(item))}</p>
    {item.notes && <p>{item.notes}</p>}
    <section>
      <h3>Planned meal</h3>
      {meal ? <MealJumps {...{ record, open }} meals={[meal]} />
        : item.plannedMealId ? <p>Unavailable meal · {reference(item.plannedMealId)}</p> : <p>Eaten outside the plan.</p>}
    </section>
    <section>
      <h3>Total for the day</h3>
      <p>{count(entries.length, 'entry', 'entries')}</p>
      {nutrients.map(key => {
        const { sum, known } = total(entries, key)
        return known > 0 && <p>{sum + units[key]}{known < entries.length && ` · partial, known for ${known} of ${entries.length}`}</p>
      })}
      {!total(entries, 'kcal').known && <p>Calories unknown</p>}
    </section>
  </>
}

function shoppingAmounts({ need, unit, remaining, done, partial, item }: ShoppingLine) {
  const got = item?.got
  return join(need ? 'need ' + amountText(need, unit) + (partial ? ' plus an unspecified amount' : '') : 'no amount given',
    got && (got === true ? 'got enough' : 'got ' + amountText(got, item.unit)),
    done ? 'nothing left to buy' : remaining > 0 && amountText(remaining, unit) + ' remaining')
}

export function ShoppingDetail({ record, item: week, open }: Props<string>) {
  const lines = shoppingList(record, week)
  const meals = record.meals.filter(meal => monday(meal.date) === week)
  const items = record.shopping.filter(({ weekStart }) => weekStart === week)
  return <>
    <p>The list is worked out from planned meals and stored shopping items. It is never stored itself.</p>
    <section>
      <h3>List</h3>
      {lines.map(line => <div class="exercise">
        <strong>{line.name}</strong>
        <div>
          <p>{shoppingAmounts(line)}</p>
          <small>{join(line.meals.join(', '), line.item?.extra && 'Added by hand', line.aisle)}</small>
        </div>
      </div>)}
      {!lines.length && <p>Nothing on the list for this week.</p>}
    </section>
    <section>
      <h3>Planned meals</h3>
      <p>{meals.length ? 'Proposed meals, leftovers and meals without an available recipe add nothing.' : 'No planned meals this week.'}</p>
      <MealJumps {...{ record, meals, open }} />
    </section>
    <section>
      <h3>Stored items</h3>
      {!items.length && <p>No stored items for this week.</p>}
      {items.map(({ id, name, unit, extra, got }) => <div class="exercise">
        <strong>{name}</strong>
        <div>
          <p>{join(extra && 'extra' + (extra === true ? '' : ' ' + amountText(extra, unit)),
            got && 'got' + (got === true ? ' enough' : ' ' + amountText(got, unit)))}</p>
          <small>{id}</small>
        </div>
      </div>)}
    </section>
  </>
}
