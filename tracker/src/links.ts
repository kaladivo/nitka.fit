import type { Reminder } from './reminders'

export type AppLink = Reminder | { kind: 'assistant'; event: string } | { kind: 'exercise'; id: string } | { kind: 'approve'; request: string } | { kind: 'workout'; key?: string; finish?: boolean; restDeadline?: number }

export function appLink(url: string): AppLink | undefined {
  const approval = /^nitka:\/\/approve\/([A-Za-z0-9_-]{43})$/.exec(url)
  if (approval) return { kind: 'approve', request: approval[1] }
  if (url === 'nitka://workout') return { kind: 'workout' }
  const workout = /^nitka:\/\/workout\/([A-F0-9-]{36})(\/finish)?$/.exec(url)
  if (workout) return { kind: 'workout', key: workout[1], finish: !!workout[2] }
  const match = /^nitka:\/\/(?:exercise\/|\?exercise=)([a-z0-9-]+)$/.exec(url)
  if (match) return { kind: 'exercise', id: match[1] }
}
