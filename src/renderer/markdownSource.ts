import { extractAbsorbedBlankLines, type MarkdownManager } from '@tiptap/markdown'
import type { Node } from '@tiptap/pm/model'
import type { ChangeSet } from '@codemirror/state'

export function sourceWriter(text: string) {
  const eol = text.match(/\r\n?|\n/)?.[0] ?? '\n'
  return (changes: ChangeSet) => {
    const crlf = text.matchAll(/\r\n/g)
    let next = crlf.next()
    let extra = 0
    function rawOffset(pos: number) {
      while (!next.done && next.value.index < pos + extra) {
        extra++
        next = crlf.next()
      }
      return pos + extra
    }
    let end = 0
    let result = ''
    changes.iterChanges((from, to, _start, _end, inserted) => {
      result += text.slice(end, rawOffset(from)) + inserted.sliceString(0, inserted.length, eol)
      end = rawOffset(to)
    })
    text = result + text.slice(end)
    return text
  }
}

export function metadata(text: string) {
  const header = text.match(/^\uFEFF?---[ \t]*\r?\n(?:[^\n]*\n)*?(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/)?.[0]
  return header && /^[^\s#:][^:\n]*:/m.test(header) ? header : text.match(/^\uFEFF/)?.[0] ?? ''
}

export function splitSource(text: string) {
  const prefix = metadata(text)
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : ''
  const header = prefix.slice(bom.length).replace(/\r?\n$/, '')
  const rest = text.slice(bom.length + header.length)
  const gap = header ? rest.match(/^[\r\n]*/)![0] : ''
  const body = rest.slice(gap.length)
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  return {
    body, header, eol,
    join(nextHeader: string, nextBody: string) {
      const space = gap || (nextBody && eol)
      const separator = nextHeader.endsWith('\n') ? space.replace(/^\r?\n/, '') : space
      return bom + (nextHeader ? nextHeader + separator : '') + nextBody
    }
  }
}

type Block = { node: Node; raw: string }
const types: Record<string, string[]> = {
  paragraph: ['paragraph'], heading: ['heading'], list: ['bulletList', 'orderedList', 'taskList'],
  blockquote: ['blockquote'], table: ['table'], code: ['codeBlock'], hr: ['horizontalRule'],
  details: ['details'], taskList: ['taskList'], html: ['paragraph']
}

function indexSource(source: string, original: Node, manager: MarkdownManager) {
  const lexed = manager.instance.lexer(source)
  let unsupported = false
  manager.instance.walkTokens(lexed, token => {
    if (token.type === 'html' && (!token.block || !/^\s*<!--[\s\S]*?-->\s*$/.test(token.raw))) unsupported = true
  })
  if (unsupported) return
  const tokens = extractAbsorbedBlankLines(lexed)
  const endings = source.match(/\r\n?|\n/g) ?? []
  const blocks: Block[] = []
  const gaps: string[] = []
  let line = 0
  let offset = 0
  let end = 0

  function add(from: number, to: number, type: string) {
    const node = original.maybeChild(blocks.length)
    if (!node || !types[type]?.includes(node.type.name)) return false
    gaps.push(source.slice(end, from))
    blocks.push({ node, raw: source.slice(from, to) })
    end = to
    return true
  }

  for (const [index, token] of tokens.entries()) {
    const raw = (token.raw ?? '').replace(/\n/g, () => endings[line++])
    if (!source.startsWith(raw, offset)) return
    const start = offset
    offset += raw.length
    if (token.type === 'def') continue
    if (token.type === 'space') {
      const pairs = [...raw.matchAll(/(?:\r?\n){2}/g)]
      if (index && index < tokens.length - 1) pairs.pop()
      for (const pair of pairs) {
        const at = start + pair.index + (index ? pair[0].length : 0)
        if (!add(at, at, 'paragraph') || blocks.at(-1)!.node.content.size) return
      }
      continue
    }
    const from = start + (raw.match(/^[\r\n]+/)?.[0].length ?? 0)
    const to = offset - (raw.match(/[\r\n]+$/)?.[0].length ?? 0)
    if (!add(from, to, token.type ?? '')) return
  }
  if (!source.trim() && !blocks.length) add(0, 0, 'paragraph')
  if (offset !== source.length || blocks.length !== original.childCount) return
  gaps.push(source.slice(end))
  return { blocks, gaps }
}

function editLine(previous: Block, next: Node, manager: MarkdownManager) {
  if (!previous.node.sameMarkup(next)) return
  let before = previous.node
  let after = next
  const list = ['bulletList', 'orderedList'].includes(next.type.name)
  const lines = previous.raw.split(/(\r?\n)/)
  let index = 0
  if (list) {
    if (before.childCount !== after.childCount || lines.length !== 2 * after.childCount - 1) return
    const pos = before.content.findDiffStart(after.content)
    if (pos === null) return previous.raw
    index = before.resolve(pos).index(0)
    for (let i = index + 1; i < before.childCount; i++)
      if (!before.child(i).eq(after.child(i))) return
    if (before.child(index).childCount !== 1 || after.child(index).childCount !== 1) return
    before = before.child(index).child(0)
    after = after.child(index).child(0)
  } else if (next.type.name === 'heading') {
    if (lines.length !== 1 && !(lines.length === 3 && /^ {0,3}(?:=+|-+)[ \t]*$/.test(lines[2]))) return
  } else if (lines.length !== 1 || next.type.name !== 'paragraph') return

  const first = before.firstChild
  const replacement = after.firstChild
  if (!first?.isText || first.marks.length || !replacement?.isText || replacement.marks.length) return
  if (!before.cut(first.nodeSize).eq(after.cut(replacement.nodeSize))) return

  const prefix = list ? /^ {0,3}(?:[-+*]|\d+[.)])[ \t]+/ : /^ {0,3}(?:#{1,6}[ \t]+)?/
  const raw = lines[2 * index]
  const start = raw.match(prefix)?.[0].length
  if (start === undefined || !raw.startsWith(first.text!, start)) return
  const suffix = raw.slice(start + first.nodeSize)
  if (before.childCount === 1 && !/^(?:[ \t]+#*)?[ \t]*$/.test(suffix)) return
  const comment = /^<!--[\s\S]*-->$/
  const text = comment.test(first.text!) && comment.test(replacement.text!)
    ? replacement.text : manager.serialize({ type: 'paragraph', content: [replacement.toJSON()] })
  lines[2 * index] = raw.slice(0, start) + text + suffix
  return lines.join('')
}

export function markdownWriter(source: string, original: Node, manager: MarkdownManager, eol: string) {
  const initial = indexSource(source, original, manager)
  if (!initial) return
  const cache = new WeakMap<Node, string>()
  for (const block of initial.blocks) cache.set(block.node, block.raw)
  let blocks = initial.blocks.slice()
  let gaps = initial.gaps.slice()
  return (doc: Node) => {
    if (doc.eq(original)) {
      blocks = initial.blocks.slice()
      gaps = initial.gaps.slice()
      return source
    }
    let from = 0
    let oldEnd = blocks.length
    let newEnd = doc.childCount
    while (from < oldEnd && from < newEnd && blocks[from].node === doc.child(from)) from++
    while (from < oldEnd && from < newEnd && blocks[oldEnd - 1].node === doc.child(newEnd - 1)) {
      oldEnd--
      newEnd--
    }

    const next: Block[] = []
    for (let i = from; i < newEnd; i++) {
      const node = doc.child(i)
      const base = doc.childCount === initial.blocks.length ? initial.blocks[i] : undefined
      const raw = cache.get(node)
        ?? (base?.node.eq(node) ? base.raw : undefined)
        ?? (oldEnd === newEnd ? editLine(blocks[i], node, manager) : undefined)
        ?? manager.serialize({ type: 'doc', content: [node.toJSON()] }).replace(/\r?\n/g, eol)
      cache.set(node, raw)
      next.push({ node, raw })
    }

    if (newEnd > oldEnd) {
      const originalGaps = initial.gaps.slice(oldEnd, newEnd + 1)
      const restored = doc.childCount === initial.blocks.length &&
        next.every(({ node }, i) => node.eq(initial.blocks[from + i].node)) &&
        originalGaps.filter(gap => gap.trim()).join('').trim() === gaps[oldEnd].trim()
      if (restored) gaps.splice(oldEnd, 1, ...originalGaps)
      else {
        const at = oldEnd === blocks.length && oldEnd > 0 ? oldEnd : oldEnd + 1
        gaps.splice(at, 0, ...Array(newEnd - oldEnd).fill(eol + eol))
      }
    } else if (newEnd < oldEnd) {
      // 引用定义没有对应的编辑节点。删段落时仍需保留夹在段落之间的定义。
      const merged = gaps.slice(newEnd, oldEnd + 1)
      let definitions = merged.filter(gap => gap.trim()).join('')
      if (newEnd === 0) definitions = definitions.replace(/^(?:\r?\n)+/, '')
      const space = newEnd === doc.childCount ? gaps[oldEnd] : gaps[newEnd]
      gaps.splice(newEnd, merged.length, definitions || space)
    }
    blocks.splice(from, oldEnd - from, ...next)
    for (let i = Math.max(1, from); i <= newEnd && i < blocks.length; i++) {
      if (blocks[i - 1].node.type.name === 'paragraph' && blocks[i].node.type.name === 'paragraph'
          && /^\r?\n$/.test(gaps[i])) gaps[i] += eol
    }
    return blocks.map(({ raw }, i) => gaps[i] + raw).join('') + gaps.at(-1)!
  }
}
