import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import type { EditorView } from '@codemirror/view'

const blocks: Record<string, string> = {
  Paragraph: 'P', Task: 'P', Blockquote: 'BLOCKQUOTE', BulletList: 'UL', OrderedList: 'OL', ListItem: 'LI',
  FencedCode: 'PRE', CodeBlock: 'PRE', Table: 'DIV', HorizontalRule: 'HR'
}

type Point = [number, number]

// 用两边实际排版后的块位置做锚点，块内按比例插值。
function anchors(view: EditorView, preview: HTMLElement, bodyStart: number) {
  const source = view.scrollDOM
  const leftMax = source.scrollHeight - source.clientHeight
  const rightMax = preview.scrollHeight - preview.clientHeight
  const leftTop = view.documentTop - source.getBoundingClientRect().top + source.scrollTop
  const rightTop = preview.scrollTop - preview.getBoundingClientRect().top
  const points: Point[] = [[0, 0]]
  const tree = ensureSyntaxTree(view.state, view.state.doc.length, 10) ?? syntaxTree(view.state)
  // 以视口中线对齐，减少换行和段间距不同造成的上下偏差。
  const center = source.clientHeight / 2

  function collect(parent: typeof tree.topNode, container: Element) {
    const elements = [...container.children].filter(el =>
      el.tagName !== 'P' || el.textContent || el.querySelector('img'))
    let index = 0
    for (let node = parent.firstChild; node; node = node.nextSibling) {
      if (node.from < bodyStart) continue
      const tag = node.type.is('Heading') ? 'H' + node.name.at(-1) : blocks[node.name]
      if (!tag) continue
      // 连续空段落、混合列表等可能使两边的块数量不同。
      let i = index
      while (i < elements.length && i < index + 3 && elements[i].tagName !== tag) i++
      const el = elements[i]
      if (el?.tagName !== tag) continue
      index = i + 1
      // 折叠项仍占用对应的源码位置，只有可见的段落参与定位。
      const rect = el.getBoundingClientRect()
      if (!rect.height) continue
      const x = leftTop + view.lineBlockAt(node.from).top - center
      const y = rightTop + rect.top - center
      if (x >= leftMax || y >= rightMax) break
      const prev = points.at(-1)!
      if (x > prev[0] && y > prev[1]) points.push([x, y])
      if (tag === 'UL' || tag === 'OL' || tag === 'BLOCKQUOTE') collect(node, el)
      if (tag === 'LI') collect(node, el.querySelector(':scope > button + div, :scope > label + div') ?? el)
    }
  }
  collect(tree.topNode, preview.querySelector('.prose')!)
  points.push([leftMax, rightMax])
  return points
}

export function syncScroll(view: EditorView, preview: HTMLElement, bodyStart: number) {
  const panes = [view.scrollDOM, preview]
  const expected = [-1, -1]
  let points: Point[] = []
  let driver = 0
  let disposed = false

  function follow() {
    const other = 1 - driver
    const top = panes[driver].scrollTop
    let i = 1
    while (i < points.length - 1 && points[i][driver] < top) i++
    const a = points[i - 1], b = points[i]
    const fraction = (top - a[driver]) / Math.max(1, b[driver] - a[driver])
    const pane = panes[other]
    pane.scrollTop = a[other] + fraction * (b[other] - a[other])
    expected[other] = pane.scrollTop
  }

  function scroll(event: Event) {
    const side = event.target === panes[0] ? 0 : 1
    if (panes[side].scrollTop === expected[side]) return
    expected[side] = -1
    driver = side
    if (points.length) follow()
  }

  function measure() {
    // 等源码编辑器按新宽度完成换行测量，再读取每段的位置。
    view.requestMeasure({
      key: measure,
      read: () => disposed ? [] : anchors(view, preview, bodyStart),
      write(next) {
        if (disposed) return
        points = next
        follow()
      }
    })
  }

  const observer = new ResizeObserver(measure)
  for (const pane of panes) {
    pane.addEventListener('scroll', scroll)
    observer.observe(pane)
  }
  observer.observe(view.contentDOM)
  observer.observe(preview.querySelector('.prose')!)
  measure()
  return () => {
    disposed = true
    observer.disconnect()
    for (const pane of panes) pane.removeEventListener('scroll', scroll)
  }
}
