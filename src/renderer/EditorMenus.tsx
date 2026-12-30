import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { positionPopup } from './ui/position-popup'
import { useEditorState, type ChainedCommands, type Editor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import { DragHandle } from '@tiptap/extension-drag-handle-react'
import {
  Bold, Check, ChevronDown, Code, Copy, GripVertical, Heading1, Heading2, Heading3,
  Image, Italic, Link, List, ListChecks, ListOrdered, Minus, Pilcrow, Plus, Quote,
  RemoveFormatting, Sparkles, SquareCode, Strikethrough, Table, Trash, Underline, Unlink
} from 'kubai-icons-react/line'

type Action = {
  label: string
  icon: typeof Bold
  hint?: string
  next?: 'image' | 'convert'
  run: (chain: ChainedCommands) => ChainedCommands
}

const blocks: Action[] = [
  { label: '正文', icon: Pilcrow, hint: 'text', run: c => c.setParagraph() },
  { label: '一级标题', icon: Heading1, hint: 'h1 #', run: c => c.setHeading({ level: 1 }) },
  { label: '二级标题', icon: Heading2, hint: 'h2 ##', run: c => c.setHeading({ level: 2 }) },
  { label: '三级标题', icon: Heading3, hint: 'h3 ###', run: c => c.setHeading({ level: 3 }) },
  { label: '无序列表', icon: List, hint: 'bullet -', run: c => c.toggleBulletList() },
  { label: '有序列表', icon: ListOrdered, hint: 'ordered 1.', run: c => c.toggleOrderedList() },
  { label: '任务列表', icon: ListChecks, hint: 'todo []', run: c => c.toggleTaskList() },
  { label: '折叠块', icon: ChevronDown, hint: 'details toggle', run: c => c.setDetails().updateAttributes('details', { open: true }) },
  { label: '引用', icon: Quote, hint: 'quote >', run: c => c.setBlockquote() },
  { label: '代码块', icon: SquareCode, hint: 'code ```', run: c => c.setCodeBlock() }
]

const insertions: Action[] = [
  ...blocks,
  { label: '分隔线', icon: Minus, hint: 'line ---', run: c => c.setHorizontalRule() },
  { label: '表格', icon: Table, hint: 'table', run: c => c.insertTable({ rows: 3, cols: 3 }) },
  { label: '图片', icon: Image, hint: 'image', next: 'image', run: c => c }
]

const marks = [
  { name: 'bold', icon: Bold, label: '加粗' },
  { name: 'italic', icon: Italic, label: '斜体' },
  { name: 'underline', icon: Underline, label: '下划线' },
  { name: 'strike', icon: Strikethrough, label: '删除线' },
  { name: 'code', icon: Code, label: '行内代码' }
]

type Menu = { kind: 'insert' | 'block'; pos: number } | { kind: 'convert' | 'link' | 'image' }

const handlePosition = { placement: 'left' } as const

function firstLineAnchor(editor: Editor, pos: number) {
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

function Popup({ editor, pos, close, children }: {
  editor: Editor
  pos?: number
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const panel = ref.current!
    const anchor = {
      contextElement: editor.view.dom,
      getBoundingClientRect() {
        const block = pos !== undefined && editor.view.nodeDOM(pos)
        if (block instanceof HTMLElement) {
          const { left, top } = block.getBoundingClientRect()
          return new DOMRect(left, top, 0, 28)
        }
        const { left, top, bottom } = editor.view.coordsAtPos(editor.state.selection.from)
        return new DOMRect(left, top, 0, bottom - top)
      }
    }
    return positionPopup(anchor, panel)
  }, [editor, pos])
  useEffect(() => {
    function outside(event: PointerEvent) {
      if (!ref.current?.contains(event.target as Node)) close()
    }
    function escape(event: KeyboardEvent) {
      if (event.isComposing || event.key !== 'Escape') return
      event.preventDefault()
      close()
      editor.commands.focus()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [close, editor])

  return createPortal(<div ref={ref} className="editor-popup" onMouseDown={e => {
    if (!(e.target instanceof HTMLInputElement)) e.preventDefault()
  }}>{children}</div>, document.body)
}

function CommandList({ title, items, choose }: {
  title: string
  items: Action[]
  choose: (item: Action) => void
}) {
  const [index, setIndex] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    function navigate(e: KeyboardEvent) {
      if (e.isComposing || !items.length || !['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) return
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Enter') return choose(items[index])
      const next = (index + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
      setIndex(next)
      list.current?.querySelectorAll('button')[next].scrollIntoView({ block: 'nearest' })
    }
    document.addEventListener('keydown', navigate, true)
    return () => document.removeEventListener('keydown', navigate, true)
  }, [index, items, choose])

  return <div className="command-list" ref={list} role="menu" aria-label={title}>
    <div>{title}</div>
    {items.map((item, i) => <button key={item.label} role="menuitem" data-selected={i === index}
      onMouseMove={() => setIndex(i)} onClick={() => choose(item)}>
      <item.icon />{item.label}<small>{item.hint?.split(' ').at(-1)}</small>
    </button>)}
  </div>
}

function AddressForm({ editor, image, close }: { editor: Editor; image: boolean; close: () => void }) {
  const link = !image && editor.getAttributes('link').href
  const [address, setAddress] = useState<string>(link || '')
  const valid = /^https?:\/\/[^\s]+$/i.test(address.trim()) || (!image && /^(mailto:|#|\.\.?\/)[^\s]+$/i.test(address.trim()))
  return <form className="address-form" onSubmit={e => {
    e.preventDefault()
    if (!valid) return
    const href = address.trim()
    const chain = editor.chain().focus()
    if (image) chain.setImage({ src: href, alt: '图片' })
    else if (!link && editor.state.selection.empty)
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
  const [dismissed, setDismissed] = useState(false)
  const { slash, active, table, link, selected } = useEditorState({
    editor,
    selector: ({ editor }) => {
      const { $from, empty } = editor.state.selection
      const slash = empty && $from.parent.type.name === 'paragraph' &&
        ($from.depth === 1 || $from.node(-1).type.name === 'detailsContent') &&
        $from.parent.textContent.match(/^\/([^\s/]*)$/)?.[1]
      return {
        selected: !empty,
        slash: editor.isFocused && $from.parentOffset === $from.parent.content.size ? slash : undefined,
        active: marks.map(mark => editor.isActive(mark.name)),
        table: empty && editor.isActive('table'), link: editor.isActive('link')
      }
    }
  })
  const query = typeof slash === 'string' ? slash.toLowerCase() : undefined
  const showSlash = query !== undefined && !menu && !dismissed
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

  function apply(item: Action) {
    const chain = editor.chain().focus()
    if (showSlash) {
      const { $from } = editor.state.selection
      chain.deleteRange({ from: $from.start(), to: $from.pos })
    }
    if (menu?.kind === 'insert') {
      const pos = menu.pos + editor.state.doc.nodeAt(menu.pos)!.nodeSize
      chain.insertContentAt(pos, { type: 'paragraph' }).setTextSelection(pos + 1)
    }
    if (menu?.kind === 'convert') chain.clearNodes()
    item.run(chain).run()
    if (item.next) setMenu({ kind: item.next })
    else close()
  }

  function blockActions(pos: number): Action[] {
    const node = pos >= 0 && pos < editor.state.doc.content.size && editor.state.doc.nodeAt(pos)
    if (!node) return []
    const end = pos + node.nodeSize
    const actions: Action[] = [
      { label: '复制一份', icon: Copy, run: c => c.insertContentAt(end, node.toJSON()) },
      { label: '删除块', icon: Trash, run: c => c.deleteRange({ from: pos, to: end }) }
    ]
    if (node.isTextblock) actions.unshift({
      label: '转换为', icon: Pilcrow, next: 'convert', run: c => c.setTextSelection(pos + 1)
    })
    if (node.type.name === 'details') actions.unshift({
      label: '取消折叠块', icon: Pilcrow, run: c => c.setTextSelection(pos + 2).unsetDetails()
    })
    return actions
  }

  const items = menu?.kind === 'block' ? blockActions(menu.pos) : menu?.kind === 'convert' ? blocks :
    insertions.filter(item => !showSlash || (item.label + item.hint).includes(query))

  return <>
    <DragHandle editor={editor} onNodeChange={({ pos }) => { hovered.current = pos }}
      computePositionConfig={handlePosition} getReferencedVirtualElement={() => firstLineAnchor(editor, hovered.current)}
      onElementDragEnd={() => editor.view.dom.style.removeProperty('--drop-top')}>
      <button title="在下方插入" onMouseDown={e => e.preventDefault()}
        onClick={() => setMenu({ kind: 'insert', pos: hovered.current })}><Plus /></button>
      <button title="拖动排序，点击操作"
        onClick={() => setMenu({ kind: 'block', pos: hovered.current })}><GripVertical /></button>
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
    {(menu || (showSlash && items.length > 0)) && <Popup editor={editor} close={close}
      pos={menu && 'pos' in menu ? menu.pos : undefined}>
      {menu?.kind === 'link' || menu?.kind === 'image'
        ? <AddressForm editor={editor} image={menu.kind === 'image'} close={close} />
        : <CommandList key={menu?.kind ?? query} items={items} choose={apply}
          title={menu?.kind === 'block' ? '段落操作' : menu?.kind === 'convert' ? '转换为' : '插入内容'} />}
    </Popup>}
  </>
}
