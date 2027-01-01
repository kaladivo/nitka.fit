import { Marked, Renderer } from 'marked'
import { posix } from 'node:path'

export const version = 'v1'
const spec = '/spec/'
const agent = '/protocol/' + version + '/README.md'
const app = 'https://app.nitka.fit'
const origin = 'https://nitka.fit'
const iconVersion = 2
const imageAlt = 'Nitka Protocol logo with three chalk strokes and vermilion dimensions on a graphite grid.'
export const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
export const arrow = '<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 10h15m-6-6 6 6-6 6"/></svg>'
export const external = arrow.replace('<svg ', '<svg class="external" ')
const records = [
  ['Profile', 'profile'], ['Goals', 'goals'], ['Notes', 'notes'],
  ['Plans', 'plans'], ['Sessions', 'sessions'], ['Measurements', 'measurements'],
  ['Recipes', 'recipes'], ['Meals', 'meals'], ['Food', 'food'], ['Shopping', 'shopping'],
]

export function page(title: string, content: string, path: string, description = 'Read the Nitka specification, JSON schemas and examples for a portable record of training and food.') {
  const current = path.startsWith(spec) || path === '/protocol/' ? spec : path.startsWith('/exercises/') ? '/exercises/' : path
  const links = [
    [spec, 'Specification'], ['/explore/', 'Record viewer'],
    ['/exercises/', 'Exercises'], ['/#agents', 'For agents'],
  ].map(([href, label]) => `<a href="${href}" ${current === href ? 'aria-current="page"' : ''}>${label}</a>`).join('')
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
  ${current === '/exercises/' ? '<link rel="stylesheet" href="/exercises.css">' : ''}
  <script defer src="/site.js"></script>
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="frame"><nav aria-label="Main">
    <a class="brand" href="/"><img src="/mark.svg" width="32" height="32" alt="">Nitka <span class="mono signal">${version}</span></a>
    <div class="links">${links}</div>
    <a class="open" href="${app}">Open tracker ${external}</a>
    <button class="menu-toggle" popovertarget="main-menu" aria-label="Navigation menu"></button>
    <div id="main-menu" popover><div class="menu-panel">${links}</div></div>
  </nav></header>
  <main class="frame" id="main">${content}</main>
  <footer class="frame">
    <span>Nitka Protocol <span class="mono signal">${version}</span></span>
    <a href="https://github.com/kaladivo/nitka.fit">GitHub</a>
    <a href="/protocol/README.md">Source Markdown</a>
    <a href="${agent}">Agent index</a>
    <a href="/example.zip" download>Example ZIP</a>
    <a href="/support/">Support</a>
    <a href="/privacy/">Privacy policy</a>
    <a href="/terms/">Terms of service</a>
  </footer>
</body></html>`
}

export function notice(slug: 'privacy' | 'terms', markdown: string) {
  const renderer = new Renderer()
  const headings: string[] = []
  const heading = renderer.heading.bind(renderer)
  renderer.heading = token => {
    if (token.depth !== 2) return heading(token)
    const id = token.text.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    headings.push(`<a href="#${id}">${escape(token.text)}</a>`)
    return heading(token).replace('>', ` id="${id}">`)
  }
  const body = new Marked().parse(markdown, { renderer, async: false })
  const nav = headings.join('')
  const privacy = slug === 'privacy'
  return page(privacy ? 'Privacy policy' : 'Terms of service', `
    <div class="reference">
      <aside>
        <details><summary>On this page</summary><nav aria-label="Sections">${nav}</nav></details>
        <nav class="desktop sections" aria-label="Sections"><h2 class="mono">On this page</h2>${nav}</nav>
      </aside>
      <article>${body}<a class="inline" href="/support/">Contact Nitka support ${arrow}</a></article>
    </div>`, '/' + slug + '/', privacy
    ? 'How Nitka stores and syncs your fitness record, what assistants can access and how to manage your data.'
    : 'Terms for using Nitka’s fitness tracker, record viewer and assistant connections.')
}

export const home = page('Nitka Protocol', `
  <section class="hero">
    <div class="pitch">
      <h1>Nitka<br>Protocol</h1>
      <p>An open format for taking your training and food record with you across apps, assistants and coaches.</p>
      <div class="actions">
        <a class="button primary" href="${spec}">Read the spec ${arrow}</a>
        <a class="button" href="/explore/">Explore example</a>
      </div>
    </div>
    <img class="drawing" src="/split.svg" alt="Construction drawing of the three strokes in the Nitka mark" width="540" height="475">
  </section>
  <nav class="kinds" aria-label="Explore the ten record types">
    ${records.map(([name, hash], i) => `<a href="/explore/#${hash}"><span class="mono">${String(i + 1).padStart(2, '0')}</span> ${name} ${arrow}</a>`).join('')}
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
  <section class="feature">
    <h2>When dinner <br>is for four</h2>
    <div>
      <p>You plan a chicken rice bowl for four on Thursday. The recipe makes two servings, and 500 g of chicken is already in the fridge. How much do you still need to buy?</p>
      <p>The planned dinner scales the recipe to 800 g, so the shopping list asks for 300 g more. Friday’s lunch is leftovers and adds nothing to the list.</p>
      <p>On Thursday you log the bowl at 620 kcal and a cheese sandwich without calories. The day’s total reads 620 kcal and says it covers one of two entries. The sandwich never counts as zero.</p>
      <a class="inline" href="/explore/#recipes">Follow the chicken bowl ${arrow}</a>
      <a class="inline" href="/explore/#shopping">See the shopping list ${arrow}</a>
      <a class="inline" href="/explore/#food">Check the day’s total ${arrow}</a>
    </div>
  </section>
  <section class="feature" id="agents">
    <h2>For agents</h2>
    <div>
      <p>Start with the <a href="${agent}">Markdown index</a>. It links to the specification, JSON Schemas and example files. Use the <a href="/exercises/v1/index.md">exercise catalog</a> to find stable IDs for planned movements. The <a href="${spec}#food">food rules</a> explain how planned meals, logged food and the shopping list fit together.</p>
      <p>To work with a live record, add the Nitka MCP server in your assistant and approve the connection in the <a href="${app}/connect">tracker</a>. A connected assistant can read and change your entire record, including training, meals and shopping.</p>
      <code class="endpoint">https://mcp.nitka.fit/mcp</code>
      <a class="inline" href="/explore/#context">See what an assistant reads ${arrow}</a>
    </div>
  </section>`, '/', 'An open format for taking your training and food record with you across apps, assistants and coaches.')

export const support = page('Support', `
  <section class="feature support">
    <div>
      <h1>Nitka support</h1>
      <p>For help, complaints or privacy requests, email Q platby s.r.o. at <a href="mailto:support@qplatby.cz">support@qplatby.cz</a>.</p>
      <p>For a technical issue, tell us your device, browser or app, what you tried and the error message. Remove personal details and codes first.</p>
      <p><strong>Keep your record private.</strong> Never send your recovery secret, viewer key, sign-in links or workout files to support.</p>
    </div>
    <div>
      <details>
        <summary>How do I connect ChatGPT?</summary>
        <p>With the Nitka plugin installed, open a new chat and ask “@Nitka, what’s on my plan this week?” Follow the sign-in link in the browser where you use Nitka.</p>
        <p>Check that you’re in the right account. Approve only a request you started. A connected assistant can read and change your entire fitness record.</p>
      </details>
      <details>
        <summary>Why is Nitka missing on desktop?</summary>
        <p>Restart ChatGPT and check <strong>Settings → MCP servers</strong>. If Nitka appears, choose <strong>Authenticate</strong> and approve on the same computer.</p>
        <p>If it’s missing, open <strong>Settings → Connections → Manual setup</strong> in the <a href="${app}">Nitka tracker</a> for the server address and setup steps.</p>
      </details>
      <details>
        <summary>Why is my record empty?</summary>
        <p>Keep both devices online and give them time to sync. An in-app browser or installed web app can use a separate account. Check the original browser before creating another account or clearing site data.</p>
        <p>If linking failed, start again from your assistant and open the new request in the browser that shows your workouts.</p>
      </details>
      <details>
        <summary>How do I recover my account?</summary>
        <p>On a device where you’re still signed in, open <strong>Settings → Recovery secret</strong>. Otherwise check your password manager for app.nitka.fit. Choose <strong>Log in</strong> in Nitka and enter your secret there. Older 24-word backups also work.</p>
        <p>Support can’t reset your secret. The public relays reset periodically, so a secret alone can’t restore a record once all copies are gone. Keep a private export.</p>
      </details>
      <details>
        <summary>How do I disconnect an assistant?</summary>
        <p>In Nitka, open <strong>Settings → Connections</strong> and choose <strong>Disconnect</strong> for each connection you want to stop. Logging out alone leaves access active. Manage past chats separately in your assistant.</p>
      </details>
      <details>
        <summary>How do I export or delete my data?</summary>
        <p>Use <strong>Settings → Export record</strong> for a readable ZIP. Store it privately. You can open a copy in the <a href="/explore/#import">record viewer</a>.</p>
        <p>Stop editing on other devices. Open <strong>Settings → Delete account</strong> while online to disconnect known assistants, clear the current record and remove this device’s copy. Both relays need to respond. On your other devices, open Nitka and choose <strong>Finish deletion</strong>.</p>
        <p>Someone with a viewer key can still read older versions while the relays retain them. Devices may upload them again. Remove exports, saved secrets and assistant chats separately. For help with deletion, email support without attaching your record or keys.</p>
      </details>
    </div>
  </section>`, '/support/', 'Contact Nitka support for help with ChatGPT, account recovery, syncing, exports or privacy requests.')

export const viewer = page('Record viewer', `
  <section class="viewer">
    <h1>Record viewer</h1>
    <div id="viewer"></div><noscript>Enable JavaScript to inspect records on this device.</noscript>
    <script type="module" src="/viewer.js"></script>
  </section>`, '/explore/', 'Explore a sample week of training, meals and shopping, or open your own record privately in your browser.')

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
    ]),
    '## Exercise catalog',
    `- [Lookup guide](${origin}/exercises/v1/index.md)\n- [Exercise list](${origin}/exercises/v1/exercises.json)`,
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
