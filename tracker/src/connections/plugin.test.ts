import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import manifest from '../../../skill/plugin.json'
import { linkedPlugin, pluginId } from './plugin'

const id = 'plugin_asdk_app_0123456789abcdef0123456789abcdef'
const appId = id.slice('plugin_'.length)
const url = 'https://chatgpt.com/plugins/' + id

test('reads one ChatGPT connection ID from the ID or Plugins URL', () => {
  expect(pluginId('  ' + id + '\n')).toBe(appId)
  expect(pluginId(appId)).toBe(appId)
  expect(pluginId(url + '?pluginId=' + id)).toBe(appId)
  expect(pluginId(url + '?source=personal')).toBe(appId)
  expect(pluginId('https://chatgpt.com/plugins?pluginId=' + id)).toBe(appId)
})

test('rejects secrets, ambiguous IDs and URLs outside ChatGPT Plugins', () => {
  for (const value of [
    '', 'recovery secret', 'sk-' + id, 'plugin_asdk_app_', id + '.', id + '/',
    id + ' ' + id, url + '?pluginId=' + id + '1', 'http://chatgpt.com/plugins/' + id,
    'https://chatgpt.com.evil.example/plugins/' + id, 'https://chatgpt.com@evil.example/plugins/' + id,
    'https://chatgpt.com/c/' + id, 'https://example.com/?pluginId=' + id,
    'https://chatgpt.com/plugins/../c/' + id, 'https://chatgpt.com/plugins?next=https://example.com/' + id,
  ]) expect(pluginId(value)).toBeUndefined()
})

test('the linked ZIP replaces the portable manifest and MCP server with one registered app', () => {
  const skill = 'skills/nitka/SKILL.md'
  const icon = 'assets/icon.png'
  const source = {
    'plugin.json': strToU8(JSON.stringify(manifest)),
    'mcp.json': readFileSync(new URL('../../../skill/mcp.json', import.meta.url)),
    [skill]: readFileSync(new URL('../../../skill/nitka/SKILL.md', import.meta.url)),
    [icon]: readFileSync(new URL('../../public/icon-192.png', import.meta.url)),
  }
  for (const path of [skill, icon, 'plugin.json']) {
    const incomplete = zipSync({ ...source, [path]: new Uint8Array() })
    expect(() => linkedPlugin(incomplete, id)).toThrow('Incomplete Nitka plugin')
  }
  const zip = zipSync(source)
  expect(() => linkedPlugin(zip, url)).toThrow('Invalid ChatGPT connection ID')
  const files = unzipSync(linkedPlugin(zip, id))
  const path = '.codex-plugin/plugin.json'
  expect(Object.keys(files).sort()).toEqual([path, '.app.json', skill, icon].sort())
  expect(JSON.parse(strFromU8(files[path]))).toEqual({
    name: 'nitka-coach', homepage: manifest.homepage, version: manifest.version, description: manifest.description,
    skills: './skills/', apps: './.app.json', interface: { ...manifest.extensions['com.openai'].interface, displayName: 'Nitka Coach' },
  })
  expect(JSON.parse(strFromU8(files['.app.json']))).toEqual({ apps: { nitka: { id: appId } } })
  expect(files[skill]).toEqual(new Uint8Array(source[skill]))
  expect(files[icon]).toEqual(new Uint8Array(source[icon]))
})
