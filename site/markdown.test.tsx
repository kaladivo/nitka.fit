import { expect, test } from 'bun:test'
import { render } from 'preact-render-to-string'
import { Markdown } from './Markdown'

test('reading view keeps heading hierarchy, inline formatting and task lists', () => {
  const text = '# Profile\n\n## Training\n\n**Runs** &amp; *rides*\n\n- [x] Easy run\n- [ ] Tempo\n\n> Review\n\n| Day | Result |\n|---|---:|\n| Tue | 5 km |'
  const html = render(<Markdown text={text} title="Profile" />)
  expect(html).not.toContain('Profile')
  expect(html).toContain('<h3>Training</h3>')
  expect(html).toContain('<strong>Runs</strong> &amp; <em>rides</em>')
  expect(html).toContain('checked disabled')
  expect(html).toContain('<blockquote>')
  expect(html).toContain('<td data-align="right">5 km</td>')
})

test('imported HTML is inert, remote images stay local and links require HTTP or HTTPS', () => {
  const text = '<script>alert(1)</script>\n\n![photo](https://external.test/image) [bad](javascript:alert(1)) [good](https://example.test/)'
  const html = render(<Markdown text={text} />)
  expect(html).toContain('&lt;script')
  expect(html).toContain('photo')
  expect(html).not.toMatch(/<script|<img|external\.test|javascript:/)
  expect(html).toContain('href="https://example.test/" target="_blank" rel="noopener noreferrer"')
})
