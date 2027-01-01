import { useContext, useId, useImperativeHandle, useMemo, useRef, useState, type RefObject } from 'react'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import { Node } from '@tiptap/core'
import { Document } from '@tiptap/extension-document'
import { Paragraph } from '@tiptap/extension-paragraph'
import { Text } from '@tiptap/extension-text'
import { HardBreak } from '@tiptap/extension-hard-break'
import { Placeholder, UndoRedo } from '@tiptap/extensions'
import { FileText } from 'kubai-icons-react/line'
import { OpenFile, WorkspacePaths } from './ChatFiles'

const mention = Node.create({
  name: 'fileMention',
  inline: true,
  group: 'inline',
  atom: true,
  selectable: false,
  addAttributes: () => ({ path: {} }),
  renderText: ({ node }) => '@' + JSON.stringify(node.attrs.path),
  renderHTML({ node }) {
    const path = node.attrs.path
    return ['span', { class: 'file-mention', title: path },
      ['span', {}, '@' + path], ['span', { 'data-remove': '', title: '移除引用' }, '×']]
  }
})

const extensions = [Document, Paragraph, Text, HardBreak, UndoRedo, mention,
  Placeholder.configure({ placeholder: '输入消息，@ 引用文件' })]

export function mentionedFiles(editor: Editor) {
  const paths = new Set<string>()
  editor.state.doc.descendants(node => {
    if (node.type.name === mention.name) paths.add(node.attrs.path)
  })
  return [...paths]
}

export default function ChatInput({ input, change, send, running }: {
  input: RefObject<Editor | null>
  change: (value: string) => void
  send: () => void
  running: boolean
}) {
  const paths = useContext(WorkspacePaths)
  const open = useContext(OpenFile)
  const [query, setQuery] = useState<string>()
  const [index, setIndex] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const id = useId()

  function update({ editor }: { editor: Editor }) {
    const { empty, $from } = editor.state.selection
    const before = $from.parent.textBetween(0, $from.parentOffset, '', '\ufffc')
    // 中文句子中可直接输入 @，避开邮箱和前一个文件标签。
    const match = empty && /(?<![\w.+%@＠-])[@＠]([^@＠\n\ufffc]*)$/.exec(before)
    setQuery(match ? match[1] : undefined)
    setIndex(0)
  }

  const editor = useEditor({
    extensions,
    editable: !running,
    editorProps: {
      attributes: { class: 'chat-input', role: 'textbox', 'aria-label': '发送消息', 'aria-multiline': 'true',
        'aria-autocomplete': 'list', 'aria-controls': id },
      handleClickOn(view, _pos, node, pos, event) {
        if (node.type.name !== mention.name) return false
        if ((event.target as HTMLElement).hasAttribute('data-remove')) {
          view.dispatch(view.state.tr.delete(pos, pos + node.nodeSize))
          view.focus()
        } else if (paths.includes(node.attrs.path)) open(node.attrs.path)
        return true
      }
    },
    onUpdate(event) {
      change(event.editor.getText({ blockSeparator: '\n' }))
      update(event)
    },
    onSelectionUpdate: update,
    onBlur: () => setQuery(undefined)
  })
  useImperativeHandle(input, () => editor, [editor])

  const matches = useMemo(() => {
    const filter = query?.trim().toLowerCase()
    if (!filter) return paths.slice(0, 50)
    const prefix = (path: string) => Number(path.split('/').pop()!.toLowerCase().startsWith(filter))
    return paths.filter(path => path.toLowerCase().includes(filter))
      .sort((a, b) => prefix(b) - prefix(a)).slice(0, 50)
  }, [paths, query])
  const selected = index < matches.length ? index : 0
  function choose(path: string) {
    if (query === undefined) return
    const to = editor.state.selection.from
    editor.chain().focus().insertContentAt({ from: to - query.length - 1, to },
      { type: mention.name, attrs: { path } }).run()
    setQuery(undefined)
  }

  return <div className="chat-input-wrap" onKeyDownCapture={e => {
    if (running || e.nativeEvent.isComposing || e.keyCode === 229 || e.shiftKey) return
    if (query !== undefined && ['Escape', 'ArrowUp', 'ArrowDown', 'Tab', 'Enter'].includes(e.key)) {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') return setQuery(undefined)
      const count = matches.length
      if (!count) return
      if (e.key === 'Tab' || e.key === 'Enter') return choose(matches[selected])
      const next = (selected + (e.key === 'ArrowDown' ? 1 : -1) + count) % count
      setIndex(next)
      list.current?.children[next].scrollIntoView({ block: 'nearest' })
    } else if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      send()
    }
  }}>
    {!running && query !== undefined && <div className="file-suggestions" onMouseDown={e => e.preventDefault()}>
      {matches.length ? <div className="suggestion-heading">工作区文件<small>↑↓ 选择　↵ 引用</small></div>
        : <p role="status">{paths.length ? '没有匹配的文件' : '暂无可引用的文件'}</p>}
      <div key={query} ref={list} id={id} role="listbox" aria-label="引用工作区文件">
        {matches.map((path, i) => <button key={path} role="option" aria-selected={i === selected}
          tabIndex={-1} title={path} onMouseMove={() => setIndex(i)} onClick={() => choose(path)}>
          <FileText /><span>{path.split('/').pop()}</span>
          <small>{path.slice(0, path.lastIndexOf('/') + 1)}</small>
        </button>)}
      </div>
    </div>}
    <EditorContent editor={editor} hidden={running} />
  </div>
}
