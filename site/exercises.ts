import { byId, library, type Movement } from '../shared/exercises'
import { arrow, escape, external, page } from './pages'

const base = 'https://nitka.fit/exercises'
const media = (video: string) => '/exercises/videos/' + video + '.mp4'
const list = (values: string[]) => escape(values.join(', '))
const demos = library.filter(item => item.video)
const play = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><path d="M10 8l6 4-6 4z" fill="currentColor" stroke="none"/></svg>'

export const catalogJSON = JSON.stringify(library.map(({ id, name, aliases, primary, secondary, equipment, timed, cues, video }) => ({
  id, name, aliases, primary, secondary, equipment, timed, cues,
  video: video && 'https://nitka.fit' + media(video), url: base + '/' + id + '/',
})))

export const catalogGuide = `# Nitka exercise catalog v1

[Download the JSON array](${base}/v1/exercises.json) or [browse exercises](${base}/).
This public catalog is versioned independently of the [fitness record](https://nitka.fit/protocol/README.md).

Each exercise has a stable \`id\`, a display \`name\`, arrays of \`primary\` and \`secondary\` muscle groups, an \`equipment\` array and a public \`url\`.
Some entries also have \`aliases\`, technique \`cues\` and a silent MP4 \`video\` URL.
\`timed: true\` marks holds, carries and other movements logged by time. Plan and log them with \`durationSeconds\` and \`reps: 1\`.

## Planning and logging

1. Search the catalog by name or alias. Connected assistants can batch several names with the Nitka MCP tool \`searchExercises\`.
2. Check equipment, movement and variation. Prefer a video when otherwise equivalent.
3. Keep the person's own exercise name. Copy the exact catalog ID into \`exerciseId\` on the planned or logged exercise. Omit it if there is no suitable match. Never invent IDs.
4. Log the exercise actually performed. A substitution changes the ID for the replacement, preserving the original plan and prior sets.

Example from a plan

    {"name":"Bench press","exerciseId":"barbell-bench-press","sets":3,"reps":[8,12]}

[Workout Free Videos](https://github.com/namnq/workout-free-videos) supplies the demos and cues under CC0.
Additional metadata comes from [Free Exercise DB](https://github.com/yuhonas/free-exercise-db) under the Unlicense.
`

function options(key: 'primary' | 'equipment') {
  return [...new Set(library.flatMap(item => item[key]))].sort()
    .map(value => `<option>${escape(value)}</option>`).join('')
}

function previews(items: Movement[]) {
  return items.map(item => `
    <a class="preview" href="/exercises/${item.id}/">
      <video src="${media(item.video!)}#t=0.1" muted playsinline preload="metadata" aria-hidden="true"></video>
      <span>${escape(item.name)}</span>${play}
    </a>`).join('')
}

const rows = [...library].sort((a, b) => a.name.localeCompare(b.name, 'en')).map(item => `
  <a class="movement" href="/exercises/${item.id}/" data-id="${item.id}">
    <strong>${escape(item.name)}</strong>
    <span>${list(item.primary)}</span><span>${list(item.equipment) || '—'}</span>
    ${item.video ? '<span class="demo">' + play + '<span>Video</span></span>' : ''}${arrow}
  </a>`).join('')

export const exerciseIndex = page('Exercise library', `
  <section class="catalog">
    <div class="catalog-heading">
      <h1>Exercise library</h1>
      <div class="catalog-links">
        <a href="/exercises/v1/exercises.json" download>Catalog JSON ${arrow}</a>
        <a href="/exercises/v1/index.md">Agent guide ${external}</a>
      </div>
    </div>
    <div id="filters" hidden>
      <label class="catalog-search">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 6 6"/></svg>
        <input type="search" id="query" aria-label="Search exercises" placeholder="Search exercises" autocomplete="off">
      </label>
      <label class="catalog-select">
        <select id="muscle" aria-label="Primary muscle"><option value="">All muscles</option>${options('primary')}</select>
      </label>
      <label class="catalog-select">
        <select id="equipment" aria-label="Equipment"><option value="">All equipment</option>${options('equipment')}</select>
      </label>
      <label class="with-video"><input type="checkbox" id="video">With video</label>
    </div>
    <section class="previews" id="featured" aria-label="Featured demos">
      ${previews(['barbell-bench-press', 'barbell-back-squat', 'seated-cable-row'].map(id => byId(id)!))}
    </section>
    <div class="catalog-summary">
      <p role="status">${library.length} exercises · ${demos.length} videos</p>
      <button id="clear" hidden>Clear filters</button>
    </div>
    <div class="movement mono" aria-hidden="true"><span>Exercise</span><span>Primary muscle</span><span>Equipment</span></div>
    <div id="movements">${rows}</div>
    <button class="button" id="more" hidden>Show more exercises</button>
    <script type="module" src="/search.js"></script>
  </section>`, '/exercises/', `Browse ${library.length} exercises by muscle and equipment. Watch ${demos.length} demo videos and find exercise IDs for workout plans and sessions.`)

export function exercisePage(item: Movement) {
  const { name, id, video, cues, primary, secondary, equipment } = item
  const related = demos.filter(other => other !== item && other.primary.includes(primary[0])).slice(0, 3)
  const tutorials = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(name + ' proper form tutorial')
  return page(name, `
    <section class="movement-detail">
      <div class="crumb">
        <a href="/exercises/">${arrow} All exercises</a>
        <span>Exercise ID <code>${id}</code></span>
      </div>
      <h1>${escape(name)}</h1>
      <div class="movement-info">
        ${video ? `<video aria-label="${escape(name)} demonstration" muted playsinline controls loop preload="metadata" src="${media(video)}#t=0.1"></video>` : ''}
        <div class="facts">
          <dl>
            <dt class="mono">Primary</dt><dd>${list(primary)}</dd>
            ${secondary.length ? `<dt class="mono">Secondary</dt><dd>${list(secondary)}</dd>` : ''}
            ${equipment.length ? `<dt class="mono">Equipment</dt><dd>${list(equipment)}</dd>` : ''}
          </dl>
          <div class="actions">
            <a class="button primary" href="https://app.nitka.fit/?exercise=${id}">Open in Nitka ${external}</a>
            <a class="tutorial" href="${tutorials}" target="_blank" rel="noopener noreferrer">YouTube tutorials ${external}</a>
          </div>
        </div>
      </div>
      ${cues?.length ? `<section class="technique"><h2>Technique</h2><ol>${cues.map(cue => '<li>' + escape(cue) + '</li>').join('')}</ol></section>` : ''}
      ${related.length ? `<section class="related"><h2>More for ${escape(primary[0].toLowerCase())}</h2><div class="previews">${previews(related)}</div></section>` : ''}
    </section>`, '/exercises/' + id + '/', `${name} targets ${primary.join(' and ').toLowerCase()}.${video ? ' Watch the demo and check the technique cues.' : ''} See the muscles worked and equipment on Nitka.`)
}
