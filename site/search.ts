import { byId, search } from '../shared/exercises'

const filters = document.querySelector<HTMLElement>('#filters')!
const query = document.querySelector<HTMLInputElement>('#query')!
const muscle = document.querySelector<HTMLSelectElement>('#muscle')!
const equipment = document.querySelector<HTMLSelectElement>('#equipment')!
const video = document.querySelector<HTMLInputElement>('#video')!
const list = document.querySelector<HTMLElement>('#movements')!
const rows = new Map(Array.from(list.querySelectorAll('a'), row => [row.dataset.id!, row]))
const alphabetical = Array.from(rows.keys(), byId).filter(item => item !== undefined)
const more = document.querySelector<HTMLButtonElement>('#more')!
const clear = document.querySelector<HTMLButtonElement>('#clear')!
const batch = 30
let limit = history.state?.limit ?? batch

function update() {
  const text = query.value.trim()
  const filtering = !!(text || muscle.value || equipment.value || video.checked)
  const items = (text ? search(text) : alphabetical).filter(item =>
    rows.has(item.id) && (!video.checked || item.video) && (!muscle.value || item.primary.includes(muscle.value)) &&
    (!equipment.value || item.equipment.includes(equipment.value)))
  const count = items.length
  const videos = items.filter(item => item.video).length
  document.querySelector<HTMLElement>('#featured')!.hidden = filtering
  document.querySelector('[role=status]')!.textContent = count
    ? count + (count === 1 ? ' exercise' : ' exercises') + ' · ' + videos + (videos === 1 ? ' video' : ' videos')
    : 'No matches. Try another name or clear the filters.'
  list.replaceChildren(...items.slice(0, limit).map(item => rows.get(item.id)!))
  more.hidden = limit >= count
  clear.hidden = !filtering
}

function save() {
  history.replaceState({ query: query.value, muscle: muscle.value, equipment: equipment.value, video: video.checked, limit }, '')
}

query.value = history.state?.query ?? ''
muscle.value = history.state?.muscle ?? ''
equipment.value = history.state?.equipment ?? ''
video.checked = history.state?.video ?? false
filters.hidden = false
update()
filters.oninput = () => {
  limit = batch
  update()
  save()
}
clear.onclick = () => {
  query.value = muscle.value = equipment.value = ''
  video.checked = false
  query.focus()
  filters.dispatchEvent(new Event('input'))
}
more.onclick = () => {
  limit += batch
  update()
  save()
  list.querySelectorAll('a')[limit - batch]?.focus({ preventScroll: true })
}
