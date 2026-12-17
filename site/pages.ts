import { Marked, Renderer } from 'marked'
import { posix } from 'node:path'

export const version = 'v1'
const spec = '/spec/'
const agent = '/protocol/' + version + '/README.md'
const app = 'https://app.nitka.fit'
const origin = 'https://nitka.fit'
const iconVersion = 2
const imageAlt = 'Nitka Protocol logo with three chalk strokes and vermilion dimensions on a graphite grid.'
const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const arrow = '<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 10h15m-6-6 6 6-6 6"/></svg>'
const external = arrow.replace('<svg ', '<svg class="external" ')
const records = [
  ['Profile', 'profile'], ['Goals', 'goals'], ['Notes', 'notes'],
  ['Plans', 'plans'], ['Sessions', 'sessions'], ['Measurements', 'measurements'],
]

export function page(title: string, content: string, path: string, description = 'Read the Nitka specification, JSON schemas and examples for a portable fitness record.') {
  const links = [[spec, 'Specification'], ['/explore/', 'Record viewer'], ['/#agents', 'For agents']]
  const current = path.startsWith(spec) || path === '/protocol/' ? spec : path
  const name = escape(path === '/' ? title : title + ' · Nitka Protocol')
  const url = escape(origin + path)
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="connect-src ${path === '/explore/' ? 'wss://evolu.linky.fit wss://evolu.eu.freedomrelay.dev' : "'none'"}">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#191b1c">
  <title>${name}</title>
  <meta name="description" content="${escape(description)}">
  <link rel="canonical" href="${url}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Nitka">
  <meta property="og:url" content="${url}">
  <meta property="og:title" content="${name}">
  <meta property="og:description" content="${escape(description)}">
  <meta property="og:image" content="${origin}/share.png">
  <meta property="og:image:type" content="image/png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${imageAlt}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${name}">
  <meta name="twitter:description" content="${escape(description)}">
  <meta name="twitter:image" content="${origin}/share.png">
  <meta name="twitter:image:alt" content="${imageAlt}">
  <link rel="icon" href="/favicon.ico?v=${iconVersion}" sizes="16x16 32x32">
  <link rel="icon" href="/favicon.png?v=${iconVersion}" type="image/png" sizes="32x32">
  <link rel="icon" href="/favicon.svg?v=${iconVersion}" type="image/svg+xml" sizes="any">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png?v=${iconVersion}" sizes="180x180">
  <link rel="preload" href="/inter.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/style.css">
  <script defer src="/offline.js"></script>
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="frame"><nav aria-label="Main">
    <a class="brand" href="/"><img src="/mark.svg" width="32" height="32" alt="">Nitka <span class="mono signal">${version}</span></a>
    <div class="links">${links.map(([href, label]) => `<a href="${href}" ${current === href ? 'aria-current="page"' : ''}>${label}</a>`).join('')}</div>
    <a class="open" href="${app}">Open tracker ${external}</a>
  </nav></header>
  <main class="frame" id="main">${content}</main>
  <footer class="frame">
    <span>Nitka Protocol <span class="mono signal">${version}</span></span>
    <a href="/protocol/README.md">Source Markdown</a>
    <a href="${agent}">Agent index</a>
    <a href="/example.zip" download>Example ZIP</a>
  </footer>
</body></html>`
}

export const home = page('Nitka Protocol', `
  <section class="hero">
    <div class="pitch">
      <h1>Nitka<br>Protocol</h1>
      <p>An open format for taking your fitness record with you across apps, assistants and coaches.</p>
      <div class="actions">
        <a class="button primary" href="${spec}">Read the spec ${arrow}</a>
        <a class="button" href="/explore/">Explore example</a>
      </div>
    </div>
    <img class="drawing" src="/split.svg" alt="Construction drawing of the three strokes in the Nitka mark" width="540" height="475">
  </section>
  <nav class="kinds" aria-label="Explore the six record types">
    ${records.map(([name, hash], i) => `<a href="/explore/#${hash}"><span class="mono">0${i + 1}</span> ${name} ${arrow}</a>`).join('')}
  </nav>
  <section class="feature">
    <h2>When the plan <br>changes</h2>
    <div>
      <p>You finish one set of bench press. Someone else needs the bench, so you switch to dumbbells. What should your coach see next week?</p>
      <p>The plan keeps your original target. The session records every set you did. A note explains why you switched. Follow the links between them in the example week.</p>
      <a class="inline" href="/explore/#plans">Follow the bench press ${arrow}</a>
      <a class="inline" href="/explore/#import">Open your own record ${arrow}</a>
    </div>
  </section>
  <section class="feature" id="agents">
    <h2>For agents</h2>
    <div>
      <p>Start with the <a href="${agent}">Markdown index</a>. It links to the specification, JSON Schemas and example files. Share it with an assistant to explain how your record works.</p>
      <p>To work with a live record, add the Nitka MCP server in your assistant and approve the connection in the <a href="${app}/connect">tracker</a>. A connected assistant can read and change your entire fitness record.</p>
      <code class="endpoint">https://mcp.nitka.fit/mcp</code>
      <a class="inline" href="/explore/#context">See what an assistant reads ${arrow}</a>
    </div>
  </section>`, '/', 'An open format for taking your fitness record with you across apps, assistants and coaches.')

export const viewer = page('Record viewer', `
  <section class="viewer">
    <h1>Record viewer</h1>
    <div id="viewer"></div><noscript>Enable JavaScript to inspect records on this device.</noscript>
    <script type="module" src="/viewer.js"></script>
  </section>`, '/explore/', 'Explore a sample week or open your own fitness record privately in your browser.')

const raw = (file: string) => '/protocol/' + file
const route = (file: string) => spec + file.replace(/README\.md$/, '').replace(/\.(md|json)$/, '/')
const groups = [
  ['Specification', 'README.md'],
  ['Markdown for agents', version + '/formats/'],
  ['JSON Schemas', version + '/schemas/'],
  ['Example files', version + '/examples/'],
]

export function docs(files: Map<string, string>) {
  const names = new Map<string, string>()
  for (const [file, text] of files) {
    const title = text.match(/^# (.*)/m)?.[1] ?? posix.basename(file)
    names.set(file, file.endsWith('.schema.json') ? JSON.parse(text).title : title)
  }
  const linkGroups = groups.map(([label, prefix]) => ({
    label, entries: [...names].filter(([file]) => file.startsWith(prefix)),
  }))
  const index = [
    '# Nitka Protocol ' + version,
    'Read the specification first. Use the bundled schemas for validation. All examples are fictional.',
    ...linkGroups.flatMap(({label, entries}) => [
      '## ' + label, entries.map(([file, title]) => `- [${title}](${origin}${raw(file)})`).join('\n')
    ])
  ].join('\n\n') + '\n'
  const pages = new Map<string, string>()
  for (const [file, text] of files) {
    const renderer = new Renderer()
    const heading = renderer.heading.bind(renderer)
    renderer.heading = token => {
      const id = token.text.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replaceAll(' ', '-')
      return heading(token).replace('>', ` id="${id}">`)
    }
    const link = renderer.link.bind(renderer)
    renderer.link = token => {
      const {href} = token
      if (/^(?:\w+:|#|\/)/.test(href)) return link(token)
      const [path, anchor] = href.split('#')
      const target = posix.join(posix.dirname(file), path)
      const url = files.has(target) ? route(target) : raw(target)
      return link({...token, href: url + (anchor ? '#' + anchor : '')})
    }
    const table = renderer.table.bind(renderer)
    renderer.table = token => `<div class="scroll">${table(token)}</div>`
    const title = names.get(file)!
    const markdown = text.replace(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/, (_, metadata) =>
      '<h1>' + escape(title) + '</h1>\n<pre>' + escape(metadata) + '</pre>\n\n')
    const html = file.endsWith('.json')
      ? `<h1>${title}</h1><pre>${escape(text)}</pre>`
      : new Marked().parse(markdown, { renderer, async: false })
    const nav = linkGroups.map(({label, entries}) => `
      <div><h2 class="mono">${label}</h2>
      ${entries.map(([path, name]) => `<a href="${route(path)}" ${path === file ? 'aria-current="page"' : ''}>${name}</a>`).join('')}
      </div>`).join('')
    const content = `
      <div class="reference">
        <aside>
          <details><summary>Browse specification</summary><nav aria-label="Reference">${nav}</nav></details>
          <nav class="desktop" aria-label="Reference">${nav}</nav>
        </aside>
        <article>
          <div class="source"><span class="mono">Nitka Protocol <span class="signal">${version}</span></span>
            <a href="${raw(file)}">View source ${external}</a></div>
          ${html}
          <a class="inline" href="/explore/">Open the record viewer ${arrow}</a>
        </article>
      </div>`
    pages.set(route(file), page(title, content, route(file)))
    if (file === 'README.md') pages.set('/protocol/', page(title, content, '/protocol/'))
  }
  return { pages, index }
}
