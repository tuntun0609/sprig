import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import { Slice } from '@tiptap/pm/model'
import type { SelectionTarget } from './InlineEdit'
import { StarterKit } from '@tiptap/starter-kit'
import { Markdown } from '@tiptap/markdown'
import { Placeholder } from '@tiptap/extensions'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { TableKit } from '@tiptap/extension-table'
import { Image } from '@tiptap/extension-image'
import { Paragraph } from '@tiptap/extension-paragraph'
import type { EditorView } from '@codemirror/view'
import SourceEditor from './SourceEditor'
import { syncScroll } from './syncScroll'
import EditorMenus from './EditorMenus'
import { blockDrop } from './blockDrop'
import { details } from './details'
import type { SearchMatch } from '../workspace'

interface Props {
  mode: '源码' | '编辑' | '分屏'
  text: string
  busy: boolean
  onChange: (value: string) => void
  onSelect: (target?: SelectionTarget) => void
  onEdit: () => void
  match?: SearchMatch
  onReveal: (found: boolean) => void
}

const extensions = [
  StarterKit.configure({
    link: { openOnClick: false, defaultProtocol: 'https' },
    dropcursor: { color: 'var(--accent)', width: 2 },
    trailingNode: false,
    listItem: false,
    paragraph: false
  }),
  // 让单独一行的图片和段内图片使用同一种节点。
  Paragraph.extend({
    parseMarkdown(token, helpers) {
      if (token.tokens?.length === 1 && token.tokens[0].type === 'image')
        return helpers.createNode('paragraph', undefined, helpers.parseInline(token.tokens))
      return this.parent!(token, helpers)
    }
  }),
  Image.configure({ inline: true, HTMLAttributes: { referrerpolicy: 'no-referrer' } }),
  TaskList, TaskItem.configure({ nested: true }),
  ...details,
  TableKit.configure({ table: { renderWrapper: true } }),
  Placeholder.configure({ placeholder: '从这里开始写作，输入 / 插入内容…' }),
  Markdown.configure({ markedOptions: { gfm: true } })
]

function metadata(text: string) {
  const header = text.match(/^\uFEFF?---[ \t]*\r?\n(?:[^\n]*\n)*?(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/)?.[0]
  return header && /^[^\s#:][^:\n]*:/m.test(header) ? header : text.match(/^\uFEFF/)?.[0] ?? ''
}

function RichEditor({ mode, busy, text, onChange, onSelect, onEdit, live, match, onReveal }: Props & { live: boolean }) {
  const editable = !busy && mode === '编辑'
  const headerView = useRef<EditorView>(null)
  const [source] = useState(() => {
    const prefix = metadata(text)
    const bom = text.startsWith('\uFEFF') ? '\uFEFF' : ''
    const header = prefix.slice(bom.length).replace(/\r?\n$/, '')
    const rest = text.slice(bom.length + header.length)
    const gap = header ? rest.match(/^[\r\n]*/)![0] : ''
    const body = rest.slice(gap.length)
    const eol = text.includes('\r\n') ? '\r\n' : '\n'
    return { bom, header, gap, body, eol }
  })
  // 两个编辑区各自更新，未修改的部分始终保留原文。
  const draft = useRef({ header: source.header, body: source.body })
  function publish() {
    const { header, body } = draft.current
    const gap = source.gap || (body && source.eol)
    const separator = header.endsWith('\n') ? gap.replace(/^\r?\n/, '') : gap
    onChange(source.bom + (header ? header + separator : '') + body)
  }

  const editor: Editor = useEditor({
    extensions,
    content: source.body,
    contentType: 'markdown',
    editable,
    editorProps: {
      ...blockDrop,
      attributes: { class: 'prose', role: 'textbox', 'aria-label': '草稿正文', 'aria-multiline': 'true' },
      handlePaste(view, event): boolean {
        const data = event.clipboardData
        if (!data || !view.editable || view.state.selection.$from.parent.type.spec.code) return false
        const markdown = data.getData('text/markdown') || (!data.getData('text/html') && data.getData('text/plain'))
        if (!markdown || !/^(?:#{1,6} |[-*+] |\d+\. |> |`{3}|\|| {0,3}<details[\s>])|\*\*.+?\*\*|\[.*?\]\(.+?\)/im.test(markdown)) return false
        return editor.commands.insertContent(markdown, { contentType: 'markdown' })
      }
    },
    onUpdate({ editor }) {
      if (!editor.isEditable) return
      if (editor.state.doc.eq(original)) draft.current.body = source.body
      else {
        let body = editor.getMarkdown()
        if (source.body.endsWith('\n') && body && !body.endsWith('\n')) body += '\n'
        draft.current.body = body.replace(/\r?\n/g, source.eol)
      }
      publish()
    },
    onSelectionUpdate({ editor }) {
      if (live && !editor.isFocused) return
      const { doc, selection: { from, to, $from, $to } } = editor.state
      if (from === to) return onSelect()
      const plain = doc.textBetween(from, to, '\n')
      if (!plain) return onSelect()
      const code = $from.sameParent($to) && $from.parent.type.spec.code
      const text = code ? plain : editor.markdown!.serialize({ type: 'doc', content: doc.slice(from, to).content.toJSON() })
      onSelect({
        text: text || plain,
        anchor: {
          contextElement: editor.view.dom,
          getBoundingClientRect() {
            if (editor.isDestroyed) return new DOMRect()
            const rect = editor.view.coordsAtPos(Math.min(to, editor.state.doc.content.size))
            return new DOMRect(rect.left, rect.top, 0, rect.bottom - rect.top)
          }
        },
        replace: editable ? value => {
          if (editor.isDestroyed || !editor.isEditable || editor.state.doc !== doc) return false
          const tr = editor.state.tr
          if (code) tr.insertText(value, from, to)
          else {
            const parsed = editor.schema.nodeFromJSON(editor.markdown!.parse(value))
            tr.replace(from, to, Slice.maxOpen(parsed.content))
          }
          if (!tr.docChanged) return false
          editor.view.dispatch(tr.scrollIntoView())
          editor.view.focus()
          return true
        } : undefined
      })
    }
  })
  const [original] = useState(() => editor.state.doc)
  const rendered = useRef(text)

  useLayoutEffect(() => {
    if (!live || rendered.current === text) return
    const body = text.slice(metadata(text).length)
    editor.chain().setMeta('addToHistory', false)
      .setContent(body, { contentType: 'markdown', emitUpdate: false }).run()
    rendered.current = text
  }, [editor, live, text])

  useLayoutEffect(() => {
    // 分屏预览里的开合只改变显示，恢复编辑前对齐文档中的状态。
    if (editable && !editor.isEditable) editor.state.doc.descendants((node, pos) => {
      if (node.type.name !== 'details') return
      const button = (editor.view.nodeDOM(pos) as HTMLElement)?.querySelector('button')
      if (button && button.ariaExpanded !== String(node.attrs.open)) button.click()
    })
    editor.setEditable(editable, false)
    if (editable) editor.commands.focus(undefined, { scrollIntoView: false })
  }, [editor, editable])

  useEffect(() => {
    if (!editable || !match) return
    const { offset, text: word } = match
    // 按出现顺序对应源码和正文。链接地址等不可见内容会导致次数不同，改在源码中定位。
    let next = text.indexOf(word, metadata(text).length)
    let from = -1
    let extra = false
    editor.state.doc.descendants((node, pos) => {
      if (!node.text) return
      for (let i = node.text.indexOf(word); i !== -1; i = node.text.indexOf(word, i + word.length)) {
        if (next === -1) { extra = true; break }
        if (next === offset) from = pos + i
        next = text.indexOf(word, next + word.length)
      }
    })
    if (extra || next !== -1 || from === -1) return onReveal(false)
    if (!editor.view.domAtPos(from, 1).node.parentElement?.checkVisibility()) return onReveal(false)
    editor.chain().focus().setTextSelection({ from, to: from + word.length }).run()
    editor.view.dispatch(editor.state.tr.scrollIntoView())
    onReveal(true)
  }, [editor, editable, text, match, onReveal])

  return <div className="rich" aria-label={editable ? undefined : 'Markdown 预览'} hidden={mode === '源码'}>
    {mode === '编辑' && source.header && <SourceEditor view={headerView} mode={mode} busy={busy}
      text={draft.current.header} onSelect={onSelect} onChange={header => {
        draft.current.header = header
        publish()
      }} />}
    <EditorContent editor={editor} className="editor-content" />
    {editable && <EditorMenus editor={editor} onEdit={onEdit} />}
  </div>
}

export default function MarkdownEditor(props: Props) {
  const { mode, text, busy, onSelect, onChange, match, onReveal } = props
  const view = useRef<EditorView>(null)
  const panes = useRef<HTMLDivElement>(null)
  const split = mode === '分屏'
  const [sourceChanged, setSourceChanged] = useState(false)
  // 源码首次变动后独立更新预览，回到编辑时从当前源码创建新的撤销记录。
  const live = sourceChanged && mode !== '编辑'

  useLayoutEffect(() => {
    if (mode === '编辑') setSourceChanged(false)
    onSelect()
  }, [mode, onSelect])

  useLayoutEffect(() => {
    if (!split || busy) return
    const preview = panes.current!.querySelector<HTMLElement>('.rich')!
    return syncScroll(view.current!, preview, metadata(text).replaceAll('\r\n', '\n').length)
  }, [split, text, live, busy])

  useEffect(() => {
    const cm = view.current
    if (busy || !match || !cm) return
    const anchor = text.slice(0, match.offset).replace(/\r\n?/g, '\n').length
    const head = anchor + match.text.length
    if (head <= cm.state.doc.length && cm.state.sliceDoc(anchor, head) === match.text) {
      cm.dispatch({ selection: { anchor, head }, scrollIntoView: true })
      cm.focus()
    }
    onReveal(true)
  }, [busy, mode, text, match, onReveal])

  return <div ref={panes} className={split ? 'split-panes' : 'single-pane'}>
    {mode !== '编辑' && <SourceEditor view={view} mode={mode} text={text} busy={busy}
      frontmatter={metadata(text).includes('---')}
      onSelect={onSelect} onChange={value => {
        setSourceChanged(true)
        onChange(value)
      }} />}
    {(!live || mode !== '源码') && <RichEditor key={live ? 'live' : 'main'} {...props} live={live} />}
  </div>
}
