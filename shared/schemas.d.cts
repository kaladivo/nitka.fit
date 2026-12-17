import type { ValidateFunction } from 'ajv'
import type { Measurement, Plan, Session } from './types'

export const plan: ValidateFunction<Plan>
export const session: ValidateFunction<Session>
export const measurement: ValidateFunction<Measurement>
export const date: ValidateFunction<string>
