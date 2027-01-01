import type { ValidateFunction } from 'ajv'
import type { FoodEntry, Meal, Measurement, Plan, Recipe, Session, ShoppingItem } from './types'

export const plan: ValidateFunction<Plan>
export const session: ValidateFunction<Session>
export const measurement: ValidateFunction<Measurement>
export const recipe: ValidateFunction<Recipe>
export const meal: ValidateFunction<Meal>
export const food: ValidateFunction<FoodEntry>
export const shopping: ValidateFunction<ShoppingItem>
export const date: ValidateFunction<string>
