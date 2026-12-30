import { isNodeRangeSelection } from '@tiptap/extension-node-range'
import { Selection } from '@tiptap/pm/state'
import type { EditorProps, EditorView } from '@tiptap/pm/view'

// 手柄拖动的是整块，落在引用、列表或表格上时也只在顶层排序。
function boundary(view: EditorView, event: DragEvent) {
  if (!isNodeRangeSelection(view.state.selection)) return
  const hit = view.posAtCoords({ left: event.clientX, top: event.clientY })
  if (!hit) return
  const pos = view.state.doc.resolve(hit.pos)
  const start = pos.depth ? pos.before(1) : pos.pos
  const block = view.nodeDOM(start)
  if (!(block instanceof HTMLElement)) return
  const rect = block.getBoundingClientRect()
  return event.clientY < rect.top + rect.height / 2
    ? { pos: start, y: rect.top }
    : { pos: start + view.state.doc.nodeAt(start)!.nodeSize, y: rect.bottom }
}

export const blockDrop: EditorProps = {
  handleDOMEvents: {
    dragover(view, event) {
      const target = boundary(view, event)
      if (target) view.dom.style.setProperty('--drop-top', target.y - view.dom.getBoundingClientRect().top + 'px')
    },
    dragleave(view) {
      view.dom.style.removeProperty('--drop-top')
    }
  },
  handleDrop(view, event, slice, move) {
    view.dom.style.removeProperty('--drop-top')
    const target = boundary(view, event)
    if (!target) return false
    const { selection, tr } = view.state
    if (move && target.pos >= selection.from && target.pos <= selection.to) return true
    if (move) tr.deleteSelection()
    const pos = tr.mapping.map(target.pos)
    tr.insert(pos, slice.content)
    tr.setSelection(Selection.near(tr.doc.resolve(pos)))
    view.dispatch(tr.setMeta('uiEvent', 'drop'))
    view.focus()
    return true
  }
}
