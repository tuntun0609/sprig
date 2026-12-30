import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details'
import { ListItem } from '@tiptap/extension-list'
import type { Node } from '@tiptap/pm/model'

function toggleButton(element: HTMLButtonElement, open: boolean) {
  element.className = 'fold-toggle'
  element.setAttribute('aria-label', open ? '收起折叠块' : '展开折叠块')
  element.setAttribute('aria-expanded', String(open))
}

// 加粗标题后跟缩进段落的无序列表也可以临时折叠，保持原有列表语法。
function canFold(item: Node) {
  const title = item.firstChild
  const text = title?.firstChild
  return item.childCount > 1 && item.child(1).type.name === 'paragraph' &&
    title?.childCount === 1 && text?.isText && text.marks.some(mark => mark.type.name === 'bold')
}

const FoldableListItem = ListItem.extend({
  addNodeView() {
    return ({ node, getPos, editor }) => {
      const dom = document.createElement('li')
      const pos = getPos()
      if (pos === undefined || editor.state.doc.resolve(pos).parent.type.name !== 'bulletList')
        return { dom, contentDOM: dom }
      if (!canFold(node)) return { dom, contentDOM: dom, update: next => !canFold(next) }

      const button = document.createElement('button')
      button.type = 'button'
      button.contentEditable = 'false'
      toggleButton(button, false)
      button.onclick = () => toggleButton(button, button.ariaExpanded !== 'true')
      const contentDOM = document.createElement('div')
      dom.append(button, contentDOM)
      return {
        dom, contentDOM,
        update: next => !!canFold(next),
        ignoreMutation: mutation => mutation.target === button
      }
    }
  }
})

// 保留通用的 HTML 外壳，内部交给 Markdown 解析，避免段落和列表被当成整段 HTML。
const Fold = Details.extend({
  markdownTokenizer: {
    name: 'details',
    level: 'block',
    start: src => src.search(/^ {0,3}<details[\s>]/im),
    tokenize(src, _, lexer) {
      const head = src.match(/^ {0,3}<details\b([^>]*)>\s*<summary\b[^>]*>([\s\S]*?)<\/summary>/i)
      if (!head) return
      const rest = src.slice(head[0].length)
      let depth = 1
      // 嵌套的折叠块和代码里的标签不能提前结束当前块。
      for (const match of rest.matchAll(/(`+|~{3,})[\s\S]*?\1|<\/?details\b[^>]*>/gi)) {
        if (match[1]) continue
        depth += match[0][1] === '/' ? -1 : 1
        if (depth) continue
        const body = rest.slice(0, match.index).replace(/^\n{1,2}|\n{1,2}$/g, '')
        return {
          type: 'details', raw: src.slice(0, head[0].length + match.index + match[0].length),
          open: /\sopen(?:\s|=|$)/i.test(head[1]),
          summary: lexer.inlineTokens(head[2].trim()), tokens: lexer.blockTokens(body)
        }
      }
    }
  },
  parseMarkdown(token, h) {
    const body = h.parseBlockChildren!(token.tokens ?? [])
    return h.createNode('details', { open: token.open }, [
      h.createNode('detailsSummary', undefined, h.parseInline(token.summary)),
      h.createNode('detailsContent', undefined, body.length ? body : [h.createNode('paragraph')])
    ])
  },
  renderMarkdown(node, h) {
    const content = h.renderChildren(node.content ?? [], '\n\n')
    // 跨块选区可能只包含正文的一部分。
    if (node.content?.length !== 2) return content
    return `<details${node.attrs?.open ? ' open' : ''}>\n${content}\n\n</details>`
  },
  addKeyboardShortcuts() {
    const shortcuts = this.parent!()
    return {
      ...shortcuts,
      Enter: props => {
        const { editor } = props
        const { $from } = editor.state.selection
        if ($from.parent.type.name === 'detailsSummary' && $from.node(-1).attrs.open) {
          const first = $from.node(-1).lastChild?.firstChild
          if (first?.type.name === 'paragraph' && !first.content.size)
            return editor.commands.setTextSelection($from.after() + 2)
        }
        return shortcuts.Enter(props)
      }
    }
  }
}).configure({
  persist: true,
  openWithoutDelay: true,
  renderToggleButton: ({ element, isOpen }) => toggleButton(element, isOpen)
})

export const details = [
  FoldableListItem, Fold,
  DetailsSummary.extend({
    renderMarkdown: (node, h) => `<summary>${h.renderChildren(node.content ?? [])}</summary>`
  }),
  DetailsContent.extend({
    renderMarkdown: (node, h) => h.renderChildren(node.content ?? [], '\n\n')
  })
]
