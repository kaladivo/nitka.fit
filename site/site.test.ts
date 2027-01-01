import { expect, test } from 'bun:test'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { zipSync } from 'fflate'
import { importFiles, asOf, inspect, inspectText, inspectEvolu } from './local'
import { emptyRecord } from '../shared/types'
import { formatFood, formatMeals, formatRecipe, getFitnessContext } from '../shared/format'
import { library } from '../shared/exercises'

const output = join(import.meta.dir, 'dist')
const icons = ['favicon.svg', 'favicon.ico', 'favicon.png', 'apple-touch-icon.png']

test('all generated pages link to the current source, worked examples and existing anchors', () => {
  const paths = readdirSync(output, {recursive: true, encoding: 'utf8'})
  const pages = paths.filter(path => path.endsWith('.html'))
  expect(pages).toContain('spec/index.html')
  expect(pages).toContain('support/index.html')
  for (const page of pages) {
    const html = readFileSync(join(output, page), 'utf8')
    expect(html).toContain('href="https://github.com/kaladivo/nitka.fit"')
    expect(html).toContain('href="/support/"')
    expect(html).not.toContain('/delete-profile')
    expect(html).toContain('href="/privacy/"')
    expect(html).toContain('href="/terms/"')
    const policy = page === 'explore/index.html' ? 'wss://evolu.linky.fit wss://evolu.eu.freedomrelay.dev' : "'none'"
    expect(html).toContain(`content="connect-src ${policy}"`)
    const iconLinks = html.matchAll(/<link rel="(?:icon|apple-touch-icon)" href="\/([^?"]+)\?v=\d+"/g)
    expect(Array.from(iconLinks, match => match[1]).sort()).toEqual([...icons].sort())
    for (const [, href] of html.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
      const { pathname: path, hash } = new URL(href, 'https://nitka.fit')
      const file = join(output, path, path.endsWith('/') ? 'index.html' : '')
      expect(existsSync(file), page + ' → ' + path).toBe(true)
      if (hash && file.endsWith('.html') && path !== '/explore/') expect(readFileSync(file, 'utf8')).toContain('id="' + hash.slice(1) + '"')
    }
  }
  const index = readFileSync(join(output, 'llms.txt'), 'utf8')
  for (const file of readdirSync(join(import.meta.dir, '../protocol'), {recursive: true, encoding: 'utf8'})) {
    if (!/\.(md|json)$/.test(file)) continue
    expect(index).toContain('https://nitka.fit/protocol/' + file)
    expect(readFileSync(join(output, 'protocol', file), 'utf8')).toBe(readFileSync(join(import.meta.dir, '../protocol', file), 'utf8'))
  }
})

test('the public catalog, static pages and tracker links agree on each exercise ID', () => {
  const index = readFileSync(join(output, 'llms.txt'), 'utf8')
  const list = readFileSync(join(output, 'exercises/index.html'), 'utf8')
  const catalog = JSON.parse(readFileSync(join(output, 'exercises/v1/exercises.json'), 'utf8'))
  expect(index).toContain('https://nitka.fit/exercises/v1/index.md')
  expect(index).toContain('https://nitka.fit/exercises/v1/exercises.json')
  expect(catalog).toHaveLength(library.length)
  for (const [i, {id, name, video}] of library.entries()) {
    const path = '/exercises/' + id + '/'
    expect(catalog[i]).toMatchObject({id, name, url: 'https://nitka.fit' + path})
    expect(catalog[i]).not.toHaveProperty('sha256')
    expect(list.includes('href="' + path + '"')).toBe(true)
    const page = readFileSync(join(output, path, 'index.html'), 'utf8')
    expect(page).toContain('href="https://app.nitka.fit/?exercise=' + id + '"')
    expect(page).toContain('https://www.youtube.com/results?search_query=')
    if (video) {
      const clip = '/exercises/videos/' + video + '.mp4'
      expect(catalog[i].video).toBe('https://nitka.fit' + clip)
      expect(page).toContain('src="' + clip)
      expect(existsSync(join(output, clip))).toBe(true)
    } else expect(catalog[i]).not.toHaveProperty('video')
  }
  expect(readFileSync(join(output, 'sw.js'), 'utf8')).not.toContain('/exercises/')
})

test('public notices include all sections, effective dates and contact details, without review notes', () => {
  for (const slug of ['privacy', 'terms']) {
    const html = readFileSync(join(output, slug, 'index.html'), 'utf8')
    const source = readFileSync(join(import.meta.dir, '../legal', slug + '.md'), 'utf8')
    expect(html).toContain(slug === 'privacy' ? 'Effective 20 December 2026' : 'Effective 17 December 2026')
    if (slug === 'privacy') expect(html).toContain('Apple Health on iPhone')
    expect(html).toContain('href="mailto:support@qplatby.cz"')
    expect(html).not.toMatch(/Draft for review|Not in effect|Internal notes/)
    for (const [, heading] of source.matchAll(/^## (.+)$/gm)) expect(html).toContain(heading + '</h2>')
    expect(readFileSync(join(output, 'sw.js'), 'utf8')).toContain('"/' + slug + '/"')
  }
  expect(existsSync(join(output, 'legal/README.md'))).toBe(false)
})

test('support is public, works offline and gives users a safe contact route', () => {
  const support = readFileSync(join(output, 'support/index.html'), 'utf8')
  expect(support).toContain('Q platby s.r.o.')
  expect(support).toContain('href="mailto:support@qplatby.cz"')
  expect(support).toContain('Never send your recovery secret, viewer key')
  expect(support).toContain('Settings → Delete account')
  expect(support).toContain('Finish deletion')
  expect(support).toContain('older versions')
  expect(support).not.toContain('<form')
  expect(readFileSync(join(output, 'sw.js'), 'utf8')).toContain('"/support/"')
})

test('tab icons have a contrasting tile and both desktop sizes are available offline', () => {
  const icon = readFileSync(join(output, 'favicon.svg'), 'utf8')
  expect(icon).toContain('fill="#191b1c"')
  expect(icon).toContain('stroke="#f5f5ee"')
  const ico = readFileSync(join(output, 'favicon.ico'))
  expect(ico.readUInt16LE(4)).toBe(2)
  expect([ico[6], ico[22]]).toEqual([16, 32])
  const worker = readFileSync(join(output, 'sw.js'), 'utf8')
  for (const file of icons) expect(worker).toContain(`"/${file}"`)
})

test('every page has a static link preview with its own address and the full-size protocol image', () => {
  const image = readFileSync(join(output, 'share.png'))
  expect(image.toString('hex', 0, 8)).toBe('89504e470d0a1a0a')
  expect([image.readUInt32BE(16), image.readUInt32BE(20)]).toEqual([1200, 630])
  const paths = readdirSync(output, {recursive: true, encoding: 'utf8'})
  for (const file of paths.filter(path => path.endsWith('index.html'))) {
    const url = 'https://nitka.fit/' + file.slice(0, -'index.html'.length)
    const head = readFileSync(join(output, file), 'utf8').split('</head>')[0]
    const title = head.match(/<title>(.+)<\/title>/)?.[1]
    expect(head).toContain(`rel="canonical" href="${url}"`)
    expect(head).toContain(`property="og:url" content="${url}"`)
    expect(head).toContain(`property="og:title" content="${title}"`)
    expect(head).toContain('property="og:image" content="https://nitka.fit/share.png"')
    expect(head).toContain('name="twitter:card" content="summary_large_image"')
    expect(head).toContain('name="twitter:image" content="https://nitka.fit/share.png"')
  }
})

test('the downloadable example opens in the viewer and generates the linked context', async () => {
  const file = new File([readFileSync(join(output, 'example.zip'))], 'example.zip')
  const { record, errors, counts } = await importFiles([file])
  expect(errors).toEqual([])
  expect(counts).toEqual({ profile: 1, goals: 1, notes: 1, plans: 1, sessions: 2, measurements: 2, recipes: 1, meals: 3, food: 2, shopping: 2 })
  const press = record.plans[0].activities.find(a => a.exercises?.some(e => e.name === 'Bench press'))
  const session = record.sessions.find(s => s.plannedActivityId === press?.id)
  expect(session?.exercises?.[1].name).toBe('Dumbbell press')
  expect(getFitnessContext(record, asOf(record))).toContain('The bench was busy')
})

test('a broken archive or unsupported JSON never hides other files in the selection', async () => {
  const data = await importFiles([
    new File(['broken'], 'bad.zip'),
    new File(['{"id":"x","version":2}'], '2026-12-17-x.json'),
    new File(['# Goals\n\nWork on mobility.'], 'GOALS.md'),
  ])
  expect(data.total).toBe(1)
  expect(data.record.goals).toContain('mobility')
  expect(data.errors.join('\n')).toContain('bad.zip')
  expect(data.errors.join('\n')).toContain('unsupported version 2')
})

test('a rejected ZIP leaves the full byte and file budget for later files', async () => {
  const tooLarge = zipSync({ first: new Uint8Array(16 * 1024 * 1024), extra: new Uint8Array(1) })
  const tooMany = zipSync(Object.fromEntries(Array.from({ length: 4001 }, (_, i) => [i, new Uint8Array()])), { level: 0 })
  for (const archive of [tooLarge, tooMany]) {
    const data = await importFiles([new File([archive], 'large.zip'), new File(['# Goals'], 'GOALS.md')])
    expect(data.errors).toEqual(['large.zip · Open up to 16 MB or 4,000 files at a time.'])
    expect(data.record.goals).toBe('# Goals')
    expect(data.total).toBe(1)
  }
})

test('only accepted profile and goals paths count, including empty documents', () => {
  const rejected = inspect(['./PROFILE.md', '../GOALS.md'].map(path => ({ path, content: 'invalid' })))
  expect(rejected.errors).toHaveLength(2)
  expect(rejected.total).toBe(0)
  const accepted = inspect(['export/PROFILE.md', 'GOALS.md'].map(path => ({ path, content: '' })))
  expect(accepted.errors).toEqual([])
  expect(accepted.total).toBe(2)
})

test('plan-only context starts on the latest week regardless of selection order', () => {
  const weeks = ['2026-12-07', '2026-12-21', '2026-12-14']
  const { record, errors } = inspect(weeks.map(weekStart => ({
    path: weekStart + '.json',
    content: JSON.stringify({ version: 1, id: weekStart, weekStart, activities: [] }),
  })))
  expect(errors).toEqual([])
  expect(asOf(record)).toBe('2026-12-21')
})

test('pasted files use the same validated format, with an inferred or explicit filename', () => {
  const sources = join(import.meta.dir, '../protocol/v1/examples')
  for (const group of ['sessions', 'plans', 'measurements', 'notes', 'recipes', 'meals', 'food', 'shopping']) {
    for (const filename of readdirSync(join(sources, group))) {
      const content = readFileSync(join(sources, group, filename), 'utf8')
      expect(inspectText(content, '')).toEqual(inspect([{path: filename, content}]))
    }
  }
  expect(inspectText('# Profile\nCyclist', '').record.profile).toContain('Cyclist')
  expect(inspectText('# Goals\nA faster 5 km', '').record.goals).toContain('5 km')
  expect(inspectText('No heading', 'GOALS.md').record.goals).toBe('No heading')
  expect(inspectText('A walk', '2026-12-17-xyz.md').record.notes[0].id).toBe('xyz')
  const note = '---\nid: "n1"\ndate: "2026-12-17"\nauthor: Dave\n---\nA walk'
  expect(inspectText('\n  ' + note, '').record.notes[0]).toEqual({id:'n1', date:'2026-12-17', content:note})
  expect(() => inspectText('{', '')).toThrow('JSON syntax')
  expect(() => inspectText('Unnamed', '')).toThrow('original filename')
  expect(() => inspectText('test', '../PROFILE.md')).toThrow('Unsafe path')
  expect(() => inspectText('{"version":2,"weekStart":"2026-12-14"}', '')).toThrow('unsupported version')
})

test('context for planned meals alone starts on the latest planned day', () => {
  const meal = { version: 1, id: 'p', date: '2026-12-18', name: 'Soup' }
  expect(asOf(inspectText(JSON.stringify(meal), '').record)).toBe('2026-12-18')
  const entry = { version: 1, id: 'f', eatenAt: '2026-12-19T12:00:00+01:00', name: 'Soup' }
  expect(asOf(inspectText(JSON.stringify(entry), '').record)).toBe('2026-12-19')
})

test('the home page leads to every record type and the worked food example', () => {
  const html = readFileSync(join(output, 'index.html'), 'utf8')
  const row = html.match(/<nav class="kinds"[\s\S]*?<\/nav>/)![0]
  const groups = Array.from(row.matchAll(/href="\/explore\/#(\w+)"><span class="mono">(\d+)</g), match => match.slice(1))
  expect(groups.map(([, number]) => number)).toEqual(['01', '02', '03', '04', '05', '06', '07', '08', '09', '10'])
  expect(groups.map(([group]) => group).sort()).toEqual(Object.keys(emptyRecord()).sort())
  expect(html).toContain('href="/spec/#food"')
})

test('documented food views match the formatter output for the example files', async () => {
  const { record } = await importFiles([new File([readFileSync(join(output, 'example.zip'))], 'example.zip')])
  const meals = formatMeals(record, '2026-12-14', '2026-12-20')
  const views = {
    recipe: formatRecipe(record.recipes[0]), meal: meals,
    food: [...record.food].reverse().map(formatFood).join('\n'), context: getFitnessContext(record, '2026-12-17'),
  }
  for (const [name, view] of Object.entries(views)) {
    expect(readFileSync(join(import.meta.dir, '../protocol/v1/formats', name + '.md'), 'utf8')).toContain('```markdown\n' + view + '\n```')
  }
})

test('synced snapshots validate before display and omit absent documents', async () => {
  expect(inspectEvolu(emptyRecord()).total).toBe(0)
  const file = new File([readFileSync(join(output, 'example.zip'))], 'example.zip')
  const data = await importFiles([file])
  expect(inspectEvolu(data.record)).toEqual(data)
  data.record.plans[0].activities[0].date = 'invalid'
  const partial = inspectEvolu(data.record)
  expect(partial.record.plans).toHaveLength(0)
  expect(partial.record.sessions).toEqual(data.record.sessions)
  expect(partial.errors.join(' ')).toContain('Unavailable planned activity')
  expect(() => inspectEvolu({ ...emptyRecord(), notes: [{ id: 'a', date: '2026-12-17', content: '---\n' }] })).toThrow()
})

test('record navigation starts with the latest item while preserving the original snapshot', () => {
  const source = emptyRecord()
  for (const [id, date] of [['one', '2026-12-07'], ['two', '2026-12-14']]) {
    const startedAt = date + 'T09:00:00Z'
    source.plans.push({ version: 1, id, weekStart: date, activities: [{ id, date, activity: 'run' }] })
    source.sessions.push({ version: 1, id, plannedActivityId: id, status: 'completed', startedAt, activity: 'run' })
    source.notes.push({ id, date, content: '## Review' })
    source.measurements.push({ version: 1, id, metric: 'Weight', unit: 'kg', value: 75, measuredAt: startedAt })
    source.meals.push({ version: 1, id, date, name: 'Soup' })
    source.food.push({ version: 1, id, eatenAt: startedAt, name: 'Soup' })
    source.shopping.push({ version: 1, id, weekStart: date, name: 'Soap', extra: true })
  }
  const { record, errors } = inspectEvolu(source)
  expect(errors).toEqual([])
  for (const group of ['plans', 'sessions', 'notes', 'measurements', 'meals', 'food', 'shopping'] as const) {
    expect(record[group].map(item => item.id)).toEqual(['two', 'one'])
    expect(source[group][0].id).toBe('one')
  }
})
