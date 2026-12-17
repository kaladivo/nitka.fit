import { decodeHTMLStrict } from 'entities/decode'
import { marked, type MarkedToken, type Token } from 'marked'
import { h, type ComponentChildren } from 'preact'

// Map the built-in tokens to elements directly. Imported HTML stays text.
function render(tokens: Token[], depth: number): ComponentChildren {
  const children = (items: Token[]) => render(items, depth)
  return (tokens as MarkedToken[]).map(token => {
    switch (token.type) {
      case 'space': case 'def': return null
      case 'text': return token.tokens ? children(token.tokens) : decodeHTMLStrict(token.text)
      case 'escape': case 'html': return token.text
      case 'paragraph': return <p>{children(token.tokens)}</p>
      case 'heading': return h('h' + Math.max(3, Math.min(6, token.depth - depth + 3)), null, children(token.tokens))
      case 'strong': return <strong>{children(token.tokens)}</strong>
      case 'em': return <em>{children(token.tokens)}</em>
      case 'del': return <del>{children(token.tokens)}</del>
      case 'hr': return <hr />
      case 'br': return <br />
      case 'blockquote': return <blockquote>{children(token.tokens)}</blockquote>
      case 'codespan': return <code>{token.text}</code>
      case 'code': return <pre><code>{token.text}</code></pre>
      case 'image': return children(token.tokens)
      case 'link': {
        const href = token.autolink ? token.href : decodeHTMLStrict(token.href)
        const label = children(token.tokens)
        return /^https?:\/\//i.test(href)
          ? <a href={href} target="_blank" rel="noopener noreferrer">{label}</a> : label
      }
      case 'list': return token.ordered
        ? <ol start={token.start || 1}>{children(token.items)}</ol>
        : <ul>{children(token.items)}</ul>
      case 'list_item': return <li class={token.task ? 'task' : undefined}>{children(token.tokens)}</li>
      case 'checkbox': return <input type="checkbox" checked={token.checked} disabled />
      case 'table': return <div class="scroll"><table>
        <thead><tr>{token.header.map(cell => <th scope="col" data-align={cell.align}>{children(cell.tokens)}</th>)}</tr></thead>
        <tbody>{token.rows.map(row => <tr>{row.map(cell => <td data-align={cell.align}>{children(cell.tokens)}</td>)}</tr>)}</tbody>
      </table></div>
    }
  })
}

export function Markdown({ text, title }: { text: string; title?: string }) {
  try {
    const tokens = marked.lexer(text.replace(/^\uFEFF/, '')).filter(token => token.type !== 'space')
    const first = tokens[0]
    if (first?.type === 'heading' && first.depth === 1 && first.text.toLowerCase() === title?.toLowerCase()) tokens.shift()
    if (!tokens.length) return <p>Empty document</p>
    const depth = tokens.reduce((min, token) => token.type === 'heading' ? Math.min(min, token.depth) : min, 6)
    return <article class="markdown">{render(tokens, depth)}</article>
  } catch {
    return <pre class="raw">{text}</pre>
  }
}
