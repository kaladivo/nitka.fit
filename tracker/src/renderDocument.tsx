import { astToJSX, type MarkdownToJSX } from 'markdown-to-jsx/react'

export function renderDocument(nodes: MarkdownToJSX.ASTNode[], options: MarkdownToJSX.Options) {
  return <article className="record-text">{astToJSX(nodes, {
    ...options,
    wrapper: null,
    overrides: {
      code: ({ children }: React.ComponentProps<'code'>) => <code>{children}</code>,
      img: ({ alt }: { alt?: string }) => <span>{alt}</span>,
      a: ({ href, children }: React.ComponentProps<'a'>) => href && /^https?:\/\//i.test(href)
        ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> : <>{children}</>,
    },
  })}</article>
}
