import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import type manifestSource from '../../../skill/plugin.json'

const appId = (value: string) => /^(?:plugin_)?(asdk_app_[a-zA-Z0-9][a-zA-Z0-9_-]*)$/.exec(value)?.[1]

export function pluginId(input: string) {
  const value = input.trim()
  if (!value.startsWith('https://chatgpt.com/') || /\s/.test(value)) return appId(value)
  const { pathname, searchParams, hash } = new URL(value)
  if (pathname !== '/plugins' && !pathname.startsWith('/plugins/')) return
  const parts = [...pathname.split('/'), ...searchParams.values(), hash.slice(1)]
  const ids = new Set(parts.map(appId).filter(Boolean))
  if (ids.size === 1) return ids.values().next().value
}

export function linkedPlugin(source: Uint8Array, value: string) {
  const id = appId(value)
  if (!id) throw new Error('Invalid ChatGPT connection ID')
  const files = unzipSync(source)
  for (const path of ['plugin.json', 'skills/nitka/SKILL.md', 'assets/icon.png']) {
    if (!files[path]?.length) throw new Error('Incomplete Nitka plugin')
  }
  const { version, description, homepage, extensions }: typeof manifestSource = JSON.parse(strFromU8(files['plugin.json']))
  const manifest = {
    name: 'nitka-coach', version, description, homepage, skills: './skills/', apps: './.app.json',
    interface: { ...extensions['com.openai'].interface, displayName: 'Nitka Coach' },
  }
  delete files['plugin.json']
  delete files['mcp.json']
  return zipSync({
    ...files,
    '.codex-plugin/plugin.json': strToU8(JSON.stringify(manifest, null, 2)),
    '.app.json': strToU8(JSON.stringify({ apps: { nitka: { id } } }, null, 2)),
  })
}
