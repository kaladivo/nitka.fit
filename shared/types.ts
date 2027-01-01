import type { AlertState, PlanEdit } from './planChanges.ts'

export interface Exercise {
  name: string
  exerciseId?: string
  sets: number
  reps: number | [number, number]
  restSec?: number
  rir?: number
  superset?: string
  notes?: string
}
export interface Activity {
  id: string
  date: string
  activity: string
  title?: string
  notes?: string
  targetMinutes?: number
  targetKm?: number
  exercises?: Exercise[]
}
export interface Plan {
  version: 1
  id: string
  weekStart: string
  title?: string
  focus?: string
  notes?: string
  activities: Activity[]
}
export interface LoggedSet {
  id?: string
  reps: number
  kg?: number
  kgPerHand?: number
  rir?: number
  isWarmup?: boolean
}
export interface Session {
  version: 1
  id: string
  plannedActivityId?: string
  activity: string
  status: 'in_progress' | 'completed' | 'skipped'
  startedAt?: string
  durationSeconds?: number
  distanceKm?: number
  avgHr?: number
  rpe?: number
  notes?: string
  exercises?: { name: string; exerciseId?: string; sets: LoggedSet[]; notes?: string }[]
}
export interface Measurement {
  version: 1
  id: string
  measuredAt: string
  metric: string
  value: number
  unit: string
  notes?: string
}
export interface Note {
  id: string
  date: string
  content: string
}
export interface Nutrition {
  kcal?: number
  proteinG?: number
  carbsG?: number
  fatG?: number
}
export interface Ingredient {
  name: string
  amount?: number
  unit?: string
  aisle?: string
  notes?: string
}
export interface Recipe {
  version: 1
  id: string
  name: string
  servings: number
  minutes?: number
  ingredients: Ingredient[]
  steps: { text: string; timerSeconds?: number }[]
  perServing?: Nutrition
  notes?: string
}
export interface Meal {
  version: 1
  id: string
  date: string
  slot?: string
  name: string
  recipeId?: string
  servings?: number
  proposed?: boolean
  notes?: string
}
export interface FoodEntry extends Nutrition {
  version: 1
  id: string
  eatenAt: string
  name: string
  plannedMealId?: string
  notes?: string
}
export interface ShoppingItem {
  version: 1
  id: string
  weekStart: string
  name: string
  unit?: string
  extra?: number | true
  got?: number | true
}
export interface FitnessRecord {
  profile: string
  goals: string
  notes: Note[]
  plans: Plan[]
  sessions: Session[]
  measurements: Measurement[]
  recipes: Recipe[]
  meals: Meal[]
  food: FoodEntry[]
  shopping: ShoppingItem[]
}
export interface Connection {
  id: string
  name: string
  createdAt: string
  revokeKey: string
}
export type ProfileRequest = { type: 'create'; notices: string } | { type: 'login'; secret: string }
export interface ProfileStore {
  planEdits?(): PlanEdit[]
  readonly alertState?: AlertState
  saveAlerts?(patch: Partial<AlertState>): Promise<void>
  toggleAlerts?(enabled: boolean): Promise<void>
  syncPlan?(): Promise<boolean>
  snapshot(): FitnessRecord
  requestSync?(): void
  refreshWorkout?(): Promise<void>
  subscribe(callback: () => void): () => void
  save(record: FitnessRecord, previous?: FitnessRecord, guard?: (current: FitnessRecord) => boolean): Promise<void>
  readonly accountId: string
  readonly recoverySecret: string
  readonly secret: string
  readonly viewerKey: string
  readonly connections: Connection[]
  setConnections(list: Connection[], previous?: Connection[]): Promise<void>
  readonly deleted: boolean
  deleteAccount(revoke: (link: Connection) => Promise<void>): Promise<void>
  logout(): Promise<void>
  onLogout(callback: () => void): () => void
  close(): Promise<void>
}
export function emptyRecord(): FitnessRecord {
  return {
    profile: '', goals: '', notes: [], plans: [], sessions: [], measurements: [],
    recipes: [], meals: [], food: [], shopping: [],
  }
}
