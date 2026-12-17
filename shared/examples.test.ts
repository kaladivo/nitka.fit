import { expect, test } from 'bun:test'
import { parseFiles, validateRecord } from './validate'

const root = import.meta.dir + '/../protocol/v1/examples'
export const files = await Promise.all([...new Bun.Glob('**/*').scanSync({ cwd: root, onlyFiles: true })]
  .sort().map(async path => ({ path, content: await Bun.file(root + '/' + path).text() })))

export const { record, errors } = parseFiles(files)

test('the protocol example is valid in a folder, as individual files and as a snapshot', () => {
  expect(errors).toEqual([])
  expect(record.sessions).toHaveLength(2)
  expect(record.measurements).toHaveLength(2)
  expect(record.plans).toHaveLength(1)
  expect(record.notes).toHaveLength(1)
  expect(record.profile).toContain('weekday mornings')
  expect(record.goals).toContain('half marathon')
  expect(validateRecord(record)).toEqual([])
  for (const pathFor of [(path: string) => 'examples/' + path, (path: string) => path.split('/').pop()!]) {
    expect(parseFiles(files.map(f => ({ ...f, path: pathFor(f.path) })))).toEqual({ record, errors })
  }
})
