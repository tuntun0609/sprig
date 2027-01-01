import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { ChainedCommands, Editor } from '@tiptap/react'
import type { Node } from '@tiptap/pm/model'
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react'
import {
  ArrowDown01Icon, ArrowLeft01Icon, ArrowLeftRightIcon, ArrowRight01Icon, CheckIcon, CheckListIcon,
  CopyIcon, Heading01Icon, Heading02Icon, Heading03Icon, Image01Icon, LayoutTable02Icon,
  LeftToRightListBulletIcon, LeftToRightListNumberIcon, MinusSignIcon, PilcrowIcon, QuoteIcon,
  Search01Icon, SourceCodeIcon, TextIcon, TrashIcon
} from '@hugeicons/core-free-icons'

function CommandIcon({ icon }: { icon: IconSvgElement }) {
  return <HugeiconsIcon icon={icon} size={16} aria-hidden="true" />
}

export type Action = {
  label: string
  icon: IconSvgElement
  group?: string
  syntax?: string
  keywords?: string
  type?: string
  danger?: boolean
} & ({ next: 'image' | 'convert' } | {
  next?: never
  run: (chain: ChainedCommands) => ChainedCommands
})

const blocks: Action[] = [
  { label: '正文', icon: TextIcon, group: '文本', type: 'paragraph', keywords: 'text', run: c => c.setParagraph() },
  { label: '一级标题', icon: Heading01Icon, group: '文本', type: 'h1', syntax: '#', run: c => c.setHeading({ level: 1 }) },
  { label: '二级标题', icon: Heading02Icon, group: '文本', type: 'h2', syntax: '##', run: c => c.setHeading({ level: 2 }) },
  { label: '三级标题', icon: Heading03Icon, group: '文本', type: 'h3', syntax: '###', run: c => c.setHeading({ level: 3 }) },
  { label: '无序列表', icon: LeftToRightListBulletIcon, group: '列表', type: 'bulletList', syntax: '-', run: c => c.toggleBulletList() },
  { label: '有序列表', icon: LeftToRightListNumberIcon, group: '列表', type: 'orderedList', syntax: '1.', run: c => c.toggleOrderedList() },
  { label: '任务列表', icon: CheckListIcon, group: '列表', type: 'taskList', keywords: 'todo []', syntax: '- [ ]', run: c => c.toggleTaskList() },
  { label: '折叠块', icon: ArrowDown01Icon, group: '更多内容', type: 'details', keywords: 'toggle', run: c => c.setDetails().updateAttributes('details', { open: true }) },
  { label: '引用', icon: QuoteIcon, group: '更多内容', type: 'blockquote', syntax: '>', run: c => c.setBlockquote() },
  { label: '代码块', icon: SourceCodeIcon, group: '更多内容', type: 'codeBlock', syntax: '```', run: c => c.setCodeBlock() }
]

const insertions: Action[] = [
  ...blocks,
  { label: '分隔线', icon: MinusSignIcon, group: '更多内容', type: 'horizontalRule', keywords: 'line', syntax: '---', run: c => c.setHorizontalRule() },
  { label: '表格', icon: LayoutTable02Icon, group: '更多内容', type: 'table', run: c => c.insertTable({ rows: 3, cols: 3 }) },
  { label: '图片', icon: Image01Icon, group: '更多内容', type: 'image', syntax: '![]()', next: 'image' }
]

export function matchingBlocks(value: string) {
  const query = value.trim().toLowerCase()
  return insertions.filter(item =>
    [item.label, item.type, item.keywords, item.syntax].some(word => word?.toLowerCase().includes(query)))
}

export function blockType(node: Node | null) {
  return node?.type.name === 'heading' ? 'h' + node.attrs.level : node?.type.name
}

function blockActions(node: Node, pos: number): Action[] {
  const end = pos + node.nodeSize
  const actions: Action[] = [
    { label: '复制一份', icon: CopyIcon, run: c => c.insertContentAt(end, node.toJSON()) },
    { label: '删除块', icon: TrashIcon, danger: true, run: c => c.deleteRange({ from: pos, to: end }) }
  ]
  if (node.isTextblock) actions.unshift({
    label: '转换为', icon: ArrowLeftRightIcon, next: 'convert'
  })
  if (node.type.name === 'details') actions.unshift({
    label: '取消折叠块', icon: PilcrowIcon, run: c => c.setTextSelection(pos + 2).unsetDetails()
  })
  return actions
}

export function BlockCommands({ editor, kind, pos, above, slash, choose, back }: {
  editor: Editor
  kind?: 'block' | 'insert' | 'convert'
  pos?: number
  above?: boolean
  slash?: string
  choose: (item: Action) => void
  back?: () => void
}) {
  const [index, setIndex] = useState(0)
  const [query, setQuery] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const id = useId()
  const { doc, selection } = editor.state
  const node = pos === undefined ? selection.$from.parent : pos < doc.content.size ? doc.nodeAt(pos) : null
  const type = blockType(node)
  const current = insertions.find(item => item.type === type)
  const search = kind === 'insert'
  const actions = kind === 'block'
  const convert = kind === 'convert'
  const items = actions && pos !== undefined && node ? blockActions(node, pos) : convert ? blocks : matchingBlocks(slash ?? query)
  const blockName = current?.label ?? (node?.type.name === 'heading' ? node.attrs.level + ' 级标题' : '块操作')
  const title = actions ? blockName : convert ? '转换为' : '插入内容'

  useLayoutEffect(() => {
    if (kind && kind !== 'insert') list.current?.focus({ preventScroll: true })
  }, [kind])

  useEffect(() => {
    const scope = kind ? list.current!.parentElement! : editor.view.dom
    function navigate(e: KeyboardEvent) {
      if (e.isComposing || e.keyCode === 229 || e.metaKey || e.ctrlKey || e.altKey) return
      if (back && e.key === 'ArrowLeft') {
        e.preventDefault()
        e.stopPropagation()
        return back()
      }
      if (e.key === 'ArrowRight' && items[index]?.next === 'convert') {
        e.preventDefault()
        return choose(items[index])
      }
      if (!items.length || !['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.key === 'Enter') return choose(items[index])
      const next = (index + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
      setIndex(next)
      if (!next) list.current?.scrollTo(0, 0)
      else list.current?.querySelectorAll('button')[next].scrollIntoView({ block: 'nearest' })
    }
    scope.addEventListener('keydown', navigate, true)
    return () => scope.removeEventListener('keydown', navigate, true)
  }, [editor, kind, index, items, choose, back])

  const active = items[index] ? id + '-' + index : undefined
  return <div className="block-commands" data-compact={pos !== undefined && !search}>
    {search && <label className="command-search">
      <CommandIcon icon={Search01Icon} /><input autoFocus placeholder={above ? '在上方插入…' : '搜索块类型…'} aria-label="搜索块类型" value={query}
        role="combobox" aria-expanded="true" aria-controls={id} aria-activedescendant={active}
        onChange={e => {
          setQuery(e.target.value)
          setIndex(0)
          list.current?.scrollTo(0, 0)
        }} />
    </label>}
    {(actions || convert) && <div className="command-heading">
      {back && <button aria-label="返回块操作" onClick={back}><CommandIcon icon={ArrowLeft01Icon} /></button>}
      {actions && current && <CommandIcon icon={current.icon} />}{title}
    </div>}
    <div className="command-list" ref={list} role={search ? 'listbox' : 'menu'} aria-label={title} id={id}
      tabIndex={-1} aria-activedescendant={active}>
      {!items.length && <p role="status">没有匹配的内容</p>}
      {items.map((item, i) => <div key={item.label}>
        {!slash && !query.trim() && item.group !== items[i - 1]?.group && <div className="command-group">{item.group}</div>}
        <button id={id + '-' + i} role={search ? 'option' : 'menuitem'} aria-selected={search ? i === index : undefined}
          tabIndex={-1} data-selected={i === index}
          aria-haspopup={item.next === 'convert' ? 'menu' : undefined}
          aria-current={convert && item === current} data-danger={item.danger}
          onMouseMove={() => setIndex(i)} onClick={() => choose(item)}>
          <span><CommandIcon icon={item.icon} /></span>{item.label}
          {item.next === 'convert' && <CommandIcon icon={ArrowRight01Icon} />}
          {convert && item === current ? <CommandIcon icon={CheckIcon} /> : item.syntax && <small aria-hidden="true">{item.syntax}</small>}
        </button>
      </div>)}
    </div>
  </div>
}
