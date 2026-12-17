import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import type manifestSource from '../../../skill/plugin.json'

const idPattern = /^plugin_asdk_app_[a-f0-9]{32}$/

export function pluginId(input: string) {
  const value = input.trim()
  if (idPattern.test(value)) return value
  if (!value.startsWith('https://chatgpt.com/') || /\s/.test(value)) return
  const { pathname, searchParams, hash } = new URL(value)
  if (pathname !== '/plugins' && !pathname.startsWith('/plugins/')) return
  const parts = [...pathname.split('/'), ...searchParams.values(), hash.slice(1)]
  const ids = parts.filter(part => idPattern.test(part))
  if (ids.length === 1) return ids[0]
}

export function linkedPlugin(source: Uint8Array, id: string) {
  if (!idPattern.test(id)) throw new Error('Invalid ChatGPT connection ID')
  const files = unzipSync(source)
  const { name, version, description, extensions }: typeof manifestSource = JSON.parse(strFromU8(files['plugin.json']))
  const manifest = {
    name, version, description, skills: './skills/', apps: './.app.json',
    interface: extensions['com.openai'].interface,
  }
  return zipSync({
    '.codex-plugin/plugin.json': strToU8(JSON.stringify(manifest, null, 2)),
    '.app.json': strToU8(JSON.stringify({ apps: { nitka: { id } } }, null, 2)),
    'skills/nitka/SKILL.md': files['skills/nitka/SKILL.md'],
    'assets/icon.png': files['assets/icon.png'],
  })
}
