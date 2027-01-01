import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { autoUpdate } from '@floating-ui/dom'
import { createPortal } from 'react-dom'
import { positionPopup } from './ui/position-popup'
import { useEditorState, type ChainedCommands, type Editor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import { DragHandle } from '@tiptap/extension-drag-handle-react'
import {
  Bold, Check, ChevronDown, Code, GripVertical, Italic, Link, Pilcrow, Plus, RemoveFormatting,
  Sparkles, Strikethrough, Trash, Underline, Unlink
} from 'kubai-icons-react/line'
import { BlockCommands, blockType, matchingBlocks, type Action } from './BlockCommands'

const marks = [
  { name: 'bold', icon: Bold, label: '加粗' },
  { name: 'italic', icon: Italic, label: '斜体' },
  { name: 'underline', icon: Underline, label: '下划线' },
  { name: 'strike', icon: Strikethrough, label: '删除线' },
  { name: 'code', icon: Code, label: '行内代码' }
]

type Target = { pos: number; button: HTMLButtonElement; above?: boolean }
type Menu = {
  kind: 'insert' | 'block' | 'convert' | 'link' | 'image'
  target?: Target
  slashRange?: { from: number; to: number }
}

const handlePosition = { placement: 'left' } as const

function firstLineAnchor(editor: Editor, pos: number) {
  if (pos < 0) return null
  const block = editor.view.nodeDOM(pos)
  if (!(block instanceof HTMLElement)) return null
  return {
    getBoundingClientRect() {
      // 列表、引用和表格取首行的高度，手柄仍靠整块的左边缘。
      const text = block.querySelector('p, h1, h2, h3, h4, h5, h6, pre, summary') ?? block
      const { paddingTop, lineHeight } = getComputedStyle(text)
      const { top, height } = text.getBoundingClientRect()
      return new DOMRect(block.getBoundingClientRect().left, top + parseFloat(paddingTop), 0,
        Math.min(height, parseFloat(lineHeight)))
    }
  }
}

function BlockTarget({ editor, pos }: { editor: Editor; pos: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const container = editor.view.dom.parentElement!
  useLayoutEffect(() => {
    const block = editor.view.nodeDOM(pos)
    const layer = ref.current!
    if (!(block instanceof HTMLElement)) return
    editor.commands.setMeta('lockDragHandle', true)
    const stop = autoUpdate(block, layer, () => {
      const { top, height } = block.getBoundingClientRect()
      layer.style.top = top - container.getBoundingClientRect().top + 'px'
      layer.style.height = height + 'px'
    })
    return () => {
      stop()
      if (editor.isDestroyed) return
      if (container.querySelector('.drag-handle:hover')) editor.commands.setMeta('lockDragHandle', false)
      else editor.commands.setMeta('hideDragHandle', true)
    }
  }, [editor, pos, container])
  return createPortal(<div ref={ref} className="block-target" />, container)
}

function Popup({ editor, target, close, back, children }: {
  editor: Editor
  target?: Target
  close: () => void
  back?: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const panel = ref.current!
    const anchor = target?.button ?? {
      contextElement: editor.view.dom,
      getBoundingClientRect() {
        const { left, top, bottom } = editor.view.coordsAtPos(editor.state.selection.from)
        return new DOMRect(left, top, 0, bottom - top)
      }
    }
    return positionPopup(anchor, panel, target ? 4 : 8)
  }, [editor, target])
  useEffect(() => {
    function outside(event: Event) {
      const node = event.target as Node
      if (!ref.current?.contains(node) && !target?.button.parentElement?.contains(node)) close()
    }
    function escape(event: KeyboardEvent) {
      if (event.isComposing || event.keyCode === 229) return
      const leavingMenu = event.key === 'Tab' && ref.current?.querySelector('.block-commands')
      if (event.key !== 'Escape' && !leavingMenu) return
      event.preventDefault()
      event.stopPropagation()
      if (event.key === 'Escape' && back) return back()
      close()
      editor.commands.focus(undefined, { scrollIntoView: false })
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape, true)
    }
  }, [back, close, editor, target])

  return createPortal(<div ref={ref} className="editor-popup" onMouseDown={e => {
    if (!(e.target instanceof HTMLInputElement)) e.preventDefault()
  }}>{children}</div>, document.body)
}

function prepareInsertion(editor: Editor, chain: ChainedCommands, { slashRange, target }: Pick<Menu, 'slashRange' | 'target'>) {
  if (slashRange) chain.deleteRange(slashRange)
  if (!target) return
  const { pos } = target
  const node = editor.state.doc.nodeAt(pos)!
  if (node.type.name === 'paragraph' && !node.content.size) chain.setTextSelection(pos + 1)
  else {
    const insert = target.above ? pos : pos + node.nodeSize
    chain.insertContentAt(insert, { type: 'paragraph' }).setTextSelection(insert + 1)
  }
}

function AddressForm({ editor, menu, close }: { editor: Editor; menu: Menu; close: () => void }) {
  const image = menu.kind === 'image'
  const link = !image && editor.getAttributes('link').href
  const [address, setAddress] = useState<string>(link || '')
  const valid = /^https?:\/\/[^\s]+$/i.test(address.trim()) || (!image && /^(mailto:|#|\.\.?\/)[^\s]+$/i.test(address.trim()))
  return <form className="address-form" onSubmit={e => {
    e.preventDefault()
    if (!valid) return
    const href = address.trim()
    const chain = editor.chain().focus()
    if (image) {
      prepareInsertion(editor, chain, menu)
      chain.setImage({ src: href, alt: '图片' })
    } else if (!link && editor.state.selection.empty)
      chain.insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] })
    else chain.extendMarkRange('link').setLink({ href })
    chain.run()
    close()
  }}>
    <label>{image ? '图片地址' : '链接地址'}
      <input autoFocus placeholder="https://" value={address} onChange={e => setAddress(e.target.value)} />
    </label>
    {link && <button type="button" title="移除链接" onClick={() => {
      editor.chain().focus().extendMarkRange('link').unsetLink().run()
      close()
    }}><Unlink /></button>}
    <button className="primary" title="应用" disabled={!valid}><Check /></button>
  </form>
}

export default function EditorMenus({ editor, onEdit }: { editor: Editor; onEdit: () => void }) {
  const hovered = useRef(-1)
  const [menu, setMenu] = useState<Menu>()
  const target = menu?.target
  const [dismissed, setDismissed] = useState(false)
  const { slash, focused, active, table, link, selected } = useEditorState({
    editor,
    selector: ({ editor }) => {
      const { $from, empty } = editor.state.selection
      const slash = empty && $from.parent.type.name === 'paragraph' &&
        ($from.depth === 1 || $from.node(-1).type.name === 'detailsContent') &&
        $from.parent.textContent.match(/^\/([^\s/]*)$/)?.[1]
      return {
        selected: !empty,
        focused: editor.isFocused,
        slash: $from.parentOffset === $from.parent.content.size ? slash : undefined,
        active: marks.map(mark => editor.isActive(mark.name)),
        table: empty && editor.isActive('table'), link: editor.isActive('link')
      }
    }
  })
  const query = typeof slash === 'string' ? slash.toLowerCase() : undefined
  const showSlash = focused && query !== undefined && !menu && !dismissed
  useEffect(() => {
    if (query === undefined) setDismissed(false)
  }, [query])
  useEffect(() => {
    if (!menu) return
    const dismiss = () => setMenu(undefined)
    editor.on('update', dismiss)
    return () => { editor.off('update', dismiss) }
  }, [editor, menu])
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (e.isComposing || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'k') return
      e.preventDefault()
      setMenu({ kind: 'link' })
    }
    const dom = editor.view.dom
    dom.addEventListener('keydown', shortcut)
    return () => dom.removeEventListener('keydown', shortcut)
  }, [editor])

  function close() {
    setMenu(undefined)
    setDismissed(query !== undefined)
  }

  function toggle(kind: 'insert' | 'block', button: HTMLButtonElement, above = false) {
    if (target?.button === button) {
      close()
      editor.commands.focus(undefined, { scrollIntoView: false })
      return
    }
    const pos = target?.pos ?? hovered.current
    if (pos >= 0 && pos < editor.state.doc.content.size) setMenu({ kind, target: { pos, button, above } })
  }

  function apply(item: Action) {
    const { $from } = editor.state.selection
    const slashRange = showSlash ? { from: $from.start(), to: $from.pos } : undefined
    if (item.next) return setMenu({ kind: item.next, target, slashRange })

    const chain = editor.chain().focus()
    if (showSlash || menu?.kind === 'insert') prepareInsertion(editor, chain, { target, slashRange })
    if (menu?.kind === 'convert') {
      if (target && item.type === blockType(editor.state.doc.nodeAt(target.pos))) {
        chain.run()
        return close()
      }
      if (target) chain.setTextSelection(target.pos + 1)
      chain.clearNodes()
    }
    item.run(chain).run()
    close()
  }

  const adding = menu?.kind === 'insert' || menu?.kind === 'image'
  const back = menu?.kind === 'convert' && target ? () => setMenu({ kind: 'block', target }) : undefined

  return <>
    {target && <BlockTarget editor={editor} pos={target.pos} />}
    <DragHandle editor={editor} onNodeChange={({ pos }) => { hovered.current = pos }}
      computePositionConfig={handlePosition} getReferencedVirtualElement={() => firstLineAnchor(editor, hovered.current)}
      onElementDragEnd={() => editor.view.dom.style.removeProperty('--drop-top')}>
      <button aria-label="在下方插入" aria-description="按住 Shift 点击可在上方插入" aria-haspopup="listbox" aria-expanded={!!target && adding}
        draggable={false} onMouseDown={e => e.preventDefault()}
        onClick={e => toggle('insert', e.currentTarget, e.shiftKey)}>
        <Plus trigger="none" /><span aria-hidden="true">在下方插入<small>按住 Shift 在上方插入</small></span>
      </button>
      <button aria-label="块操作" aria-description="拖动排序，点击打开菜单" aria-haspopup="menu" aria-expanded={!!target && !adding}
        draggable={!target} onClick={e => toggle('block', e.currentTarget)}>
        <GripVertical trigger="none" /><span aria-hidden="true">拖动排序<small>点击打开菜单</small></span>
      </button>
    </DragHandle>
    <BubbleMenu editor={editor} className="editor-popup bubble" updateDelay={80}
      shouldShow={({ editor, view, state }) => view.hasFocus() && editor.isEditable && state.selection.$from.depth > 0 &&
        (!state.selection.empty || editor.isActive('link') || editor.isActive('table'))}
      options={{ offset: 8, flip: { padding: 16 }, shift: { padding: 16 } }}>
      <div role="toolbar" aria-label="格式" onMouseDown={e => e.preventDefault()} hidden={!!menu}>
        {selected && <button title="AI 修改选区" onClick={onEdit}><Sparkles />AI</button>}
        {table ? <>
          <button onClick={() => editor.chain().focus().addRowAfter().run()}>加行</button>
          <button onClick={() => editor.chain().focus().addColumnAfter().run()}>加列</button>
          <button onClick={() => editor.chain().focus().deleteRow().run()}>删行</button>
          <button onClick={() => editor.chain().focus().deleteColumn().run()}>删列</button>
          <button title="删除表格" onClick={() => editor.chain().focus().deleteTable().run()}><Trash /></button>
        </> : <>
          <button title="转换为" onClick={() => setMenu({ kind: 'convert' })}><Pilcrow /><ChevronDown /></button>
          {marks.map(({ name, icon: Icon, label }, i) => (
            <button key={name} title={label} aria-pressed={active[i]}
              onClick={() => editor.chain().focus().toggleMark(name).run()}><Icon /></button>
          ))}
          <button title="编辑链接" aria-pressed={link} onClick={() => setMenu({ kind: 'link' })}><Link /></button>
          <button title="清除格式" onClick={() => editor.chain().focus().unsetAllMarks().run()}><RemoveFormatting /></button>
        </>}
      </div>
    </BubbleMenu>
    {(menu || (showSlash && matchingBlocks(query).length > 0)) && <Popup editor={editor} close={close} target={target} back={back}>
      {menu?.kind === 'link' || menu?.kind === 'image'
        ? <AddressForm editor={editor} menu={menu} close={close} />
        : <BlockCommands key={menu?.kind ?? query} editor={editor} kind={menu?.kind} pos={target?.pos} above={target?.above}
          slash={showSlash ? query : undefined} choose={apply} back={back} />}
    </Popup>}
  </>
}
