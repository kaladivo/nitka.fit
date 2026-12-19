export type AppLink = { kind: 'exercise'; id: string } | { kind: 'approve'; request: string } | { kind: 'workout' }

export function appLink(url: string): AppLink | undefined {
  const approval = /^nitka:\/\/approve\/([A-Za-z0-9_-]{43})$/.exec(url)
  if (approval) return { kind: 'approve', request: approval[1] }
  if (url === 'nitka://workout') return { kind: 'workout' }
  const match = /^nitka:\/\/(?:exercise\/|\?exercise=)([a-z0-9-]+)$/.exec(url)
  if (match) return { kind: 'exercise', id: match[1] }
}
