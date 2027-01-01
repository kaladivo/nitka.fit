type Member = { superset: string }

const sameGroup = (a?: Member, b?: Member) => !!a?.superset && a.superset === b?.superset
const groupOf = <T extends Member>(list: T[], item: T) => list.filter(other => other === item || sameGroup(other, item))

function relabel<T extends Member>(list: T[], members: T[], superset: string) {
  return list.map(item => members.includes(item) ? { ...item, superset } : item)
}

function freeLetter(list: Member[]) {
  const used = new Set(list.map(item => item.superset.trim().toUpperCase()))
  let index = 0
  const letter = () => String.fromCharCode(65 + index % 26) + (index < 26 ? '' : Math.floor(index / 26))
  while (used.has(letter())) index++
  return letter()
}

export const linkedToNext = (list: Member[], index: number) => sameGroup(list[index], list[index + 1])

export function toggleLink<T extends Member>(list: T[], index: number) {
  const item = list[index]
  const next = list[index + 1]
  const group = groupOf(list, item)
  if (!linkedToNext(list, index)) {
    return relabel(list, [...group, ...groupOf(list, next)], item.superset || next.superset || freeLetter(list))
  }
  const before = group.filter(member => list.indexOf(member) <= index)
  const after = group.filter(member => !before.includes(member))
  if (before.length > 1 && after.length > 1) return relabel(list, after, freeLetter(list))
  return relabel(list, [before, after].filter(part => part.length === 1).flat(), '')
}

export function removeAt<T extends Member>(list: T[], index: number) {
  const rest = list.filter((_, i) => i !== index)
  const group = rest.filter(item => sameGroup(item, list[index]))
  return group.length === 1 ? relabel(rest, group, '') : rest
}

// Reorders inside a linked run. At its edge the whole run moves, so a move never splits neighbours.
export function moveAt<T extends Member>(list: T[], index: number, by: -1 | 1) {
  if (!list[index + by]) return list
  const blocks: T[][] = []
  const within = linkedToNext(list, Math.min(index, index + by))
  list.forEach((item, i) => !within && linkedToNext(list, i - 1) ? blocks[blocks.length - 1].push(item) : blocks.push([item]))
  const from = blocks.findIndex(block => block.includes(list[index]))
  const [block] = blocks.splice(from, 1)
  blocks.splice(from + by, 0, block)
  return blocks.flat()
}
