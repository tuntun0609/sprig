import { useLayoutEffect, useRef, type RefObject } from 'react'
import type { SelectionTarget } from './InlineEdit'
import { Compartment, EditorState } from '@codemirror/state'
import { EditorView, keymap, lineNumbers, placeholder } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { HighlightStyle, LRLanguage, syntaxHighlighting, type Language } from '@codemirror/language'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { javascriptLanguage, typescriptLanguage, jsxLanguage, tsxLanguage } from '@codemirror/lang-javascript'
import { jsonLanguage } from '@codemirror/lang-json'
import { tags } from '@lezer/highlight'
import { parser as yamlParser } from '@lezer/yaml'

const languages: Record<string, Language> = {
  js: javascriptLanguage, javascript: javascriptLanguage, ts: typescriptLanguage,
  typescript: typescriptLanguage, jsx: jsxLanguage, tsx: tsxLanguage, json: jsonLanguage
}

const yaml = yamlParser.configure({ dialect: 'coreSchema' })
const yamlLanguage = LRLanguage.define({ parser: yaml })
const syntax = new Compartment()
const markdownOptions = {
  base: markdownLanguage,
  codeLanguages: (info: string) => {
    const name = info.split(/\s/)[0].toLowerCase()
    return Object.hasOwn(languages, name) ? languages[name] : null
  }
}
const plain = markdown(markdownOptions)
// 仅在预览识别出文档头时启用，正文仍由 Markdown 解析。
const withFrontmatter = markdown({
  ...markdownOptions,
  extensions: {
    parseBlock: [{
      name: 'Frontmatter',
      before: 'HorizontalRule',
      parse(cx, line) {
        if (cx.lineStart !== 0 || !/^\uFEFF?---[ \t]*$/.test(line.text)) return false
        let header = line.text
        while (cx.nextLine()) {
          header += '\n' + line.text
          if (/^(?:---|\.\.\.)[ \t]*$/.test(line.text)) {
            cx.nextLine()
            break
          }
        }
        cx.addElement(cx.elt(yaml.parse(header), 0))
        return true
      }
    }]
  }
})

const highlight = HighlightStyle.define([
  { tag: [tags.heading, tags.strong], color: 'var(--text)', fontWeight: '700' },
  { tag: tags.quote, color: 'var(--muted)', fontStyle: 'italic' },
  { tag: tags.emphasis, color: 'var(--text)', fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: tags.link, color: 'var(--accent)', textDecoration: 'underline' },
  { tag: [tags.url, tags.string], color: 'var(--muted)' },
  { tag: [tags.monospace, tags.labelName, tags.keyword, tags.definition(tags.propertyName)], color: 'var(--text)', fontWeight: '600' },
  { tag: [tags.number, tags.bool, tags.propertyName], color: 'var(--text)' },
  { tag: tags.meta, color: 'var(--muted)' },
  { tag: tags.comment, color: 'var(--subtle)' },
  { tag: [tags.processingInstruction, tags.contentSeparator], color: 'var(--accent)' }
])

function wrap(left: string, right = left) {
  return (view: EditorView) => {
    if (view.state.readOnly || view.composing) return false
    const { from, to } = view.state.selection.main
    const link = left === '['
    const anchor = link ? to + 3 : from + left.length
    view.dispatch({
      changes: { from, to, insert: left + view.state.sliceDoc(from, to) + right },
      selection: { anchor, head: link ? anchor : to + left.length },
      scrollIntoView: true, userEvent: 'input'
    })
    return true
  }
}

const editing = new Compartment()
const permissions = (busy: boolean) => [EditorState.readOnly.of(busy), EditorView.editable.of(!busy)]

interface Props {
  view: RefObject<EditorView | null>
  mode: '源码' | '分屏' | '编辑'
  busy: boolean
  frontmatter?: boolean
  text: string
  onChange: (text: string) => void
  onSelect: (target?: SelectionTarget) => void
}

export default function SourceEditor(props: Props) {
  const { view, mode, busy, frontmatter } = props
  const headerOnly = mode === '编辑'
  const mount = useRef<HTMLDivElement>(null)
  const latest = useRef(props)
  latest.current = props

  useLayoutEffect(() => {
    const { text, busy } = latest.current
    const crlf = text.includes('\r\n')
    const cm = new EditorView({
      parent: mount.current!,
      doc: text,
      extensions: [
        editing.of(permissions(busy)), history(), EditorView.lineWrapping, EditorState.tabSize.of(2),
        EditorView.contentAttributes.of({ 'aria-label': headerOnly ? 'YAML 文档头' : 'Markdown 源码', spellcheck: 'false' }),
        headerOnly ? [yamlLanguage, placeholder('YAML 文档头')] : [
          lineNumbers(), placeholder('从这里开始写 Markdown…'),
          syntax.of(latest.current.frontmatter ? withFrontmatter : plain),
          keymap.of([
            { key: 'Mod-b', run: wrap('**') },
            { key: 'Mod-i', run: wrap('*') },
            { key: 'Mod-k', run: wrap('[', ']()') }
          ])
        ],
        syntaxHighlighting(highlight),
        keymap.of([...historyKeymap, ...defaultKeymap, indentWithTab]),
        EditorView.updateListener.of(update => {
          if (update.docChanged) {
            const value = update.state.doc.toString()
            latest.current.onChange(crlf ? value.replaceAll('\n', '\r\n') : value)
          }
          if (update.selectionSet || update.docChanged) {
            const { from, to } = update.state.selection.main
            const { doc } = update.state
            const cm = update.view
            latest.current.onSelect(from === to ? undefined : {
              text: update.state.sliceDoc(from, to),
              anchor: {
                contextElement: cm.dom,
                getBoundingClientRect: () => {
                  const rect = cm.coordsAtPos(Math.min(to, cm.state.doc.length))
                  return rect ? new DOMRect(rect.left, rect.top, 0, rect.bottom - rect.top) : cm.dom.getBoundingClientRect()
                }
              },
              replace(insert) {
                if (view.current !== cm || cm.state.doc !== doc || cm.state.readOnly) return false
                cm.dispatch({ changes: { from, to, insert }, scrollIntoView: true, userEvent: 'input' })
                cm.focus()
                return true
              }
            })
          }
        })
      ]
    })
    view.current = cm
    return () => {
      view.current = null
      cm.destroy()
    }
  }, [view, headerOnly])

  useLayoutEffect(() => {
    if (headerOnly) return
    const cm = view.current!
    const language = frontmatter ? withFrontmatter : plain
    if (syntax.get(cm.state) !== language) cm.dispatch({ effects: syntax.reconfigure(language) })
  }, [view, frontmatter, headerOnly])

  useLayoutEffect(() => {
    const cm = view.current!
    if (cm.state.readOnly !== busy) cm.dispatch({ effects: editing.reconfigure(permissions(busy)) })
    if (!busy) {
      cm.requestMeasure()
      if (!headerOnly) cm.focus()
    }
  }, [busy, mode, view, headerOnly])

  return <div className={headerOnly ? 'source frontmatter' : 'source'} ref={mount} />
}
