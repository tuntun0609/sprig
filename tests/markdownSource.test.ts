import { describe, expect, test } from 'bun:test'
import { getSchema } from '@tiptap/core'
import { MarkdownManager } from '@tiptap/markdown'
import { StarterKit } from '@tiptap/starter-kit'
import { TableKit } from '@tiptap/extension-table'
import { Image } from '@tiptap/extension-image'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { EditorState } from '@tiptap/pm/state'
import { history, undo } from '@tiptap/pm/history'
import { EditorState as SourceState } from '@codemirror/state'
import { details } from '../src/renderer/details'
import { markdownWriter, sourceWriter, splitSource } from '../src/renderer/markdownSource'

const extensions = [
  StarterKit.configure({ listItem: false, trailingNode: false }), ...details, TableKit,
  Image.configure({ inline: true }), TaskList, TaskItem.configure({ nested: true })
]
const manager = new MarkdownManager({ extensions })
const schema = getSchema(extensions)
function open(text: string) {
  const source = splitSource(text)
  const parsed = manager.parse(source.body)
  const doc = parsed.content?.length ? schema.nodeFromJSON(parsed) : schema.topNodeType.createAndFill()!
  const write = markdownWriter(source.body, doc, manager, source.eol)
  let state = EditorState.create({ doc, plugins: [history()] })
  return {
    write,
    read: () => source.join(source.header, write!(state.doc)),
    insert(block: number, text: string, inner = 1) {
      const pos = state.doc.resolve(0).posAtIndex(block) + inner
      state = state.apply(state.tr.insertText(text, pos))
    },
    insertParagraph(block: number, text: string) {
      const pos = state.doc.resolve(0).posAtIndex(block)
      state = state.apply(state.tr.insert(pos, schema.node('paragraph', null, schema.text(text))))
    },
    remove(block: number) {
      const pos = state.doc.resolve(0).posAtIndex(block)
      state = state.apply(state.tr.delete(pos, pos + state.doc.child(block).nodeSize))
    },
    undo() { undo(state, tr => { state = state.apply(tr) }) }
  }
}

const article = [
  '# 让搜索更快', '', '首批邀请 20 人。', '', '* Mac 版', '* Windows 版', '',
  '详见[指南][doc]。', '', '[doc]: https://example.org/guide "手册"', '',
  '<!-- 待法务核对 -->', '', '上线时间待定。', ''
].join('\n')

describe('富文本与源码往返', () => {
  for (const [name, text] of Object.entries({
    '引用、注释与列表': article,
    'BOM、CRLF、YAML 与空行': ('\uFEFF---\ntitle: 测试\n---\n\n\n' + article + '\n\n\n后记\n\n').replaceAll('\n', '\r\n'),
    '行尾空格与混合换行': article.replaceAll('。\n','。  \r\n'),
    '分隔线、引用和代码': '# 让搜索更快\n\n---\n\n> test\n\n~~~js\nconst n = 1\n~~~',
    '折叠块与表格': '# 让搜索更快\n\n<details><summary>标题</summary>\n\n内容\n\n</details>\n\n|甲|乙|\n|---|---|\n|a|b|\n',
    '列表和任务': '# 让搜索更快\n\n* foo\n  * bar\n\n- [x] test\n'
  })) {
    test(name, () => {
      const file = open(text)
      expect(file.read()).toBe(text)
      file.insert(0, '再')
      expect(file.read()).toBe(text.replace('# 让搜索更快', '# 再让搜索更快'))
      file.undo()
      expect(file.read()).toBe(text)
    })
  }
  test('编辑重复的段落只改指定位置，连续修改后可单独撤销', () => {
    const file = open('# 标题\n\n相同\n\n相同\n\n* A')
    file.insert(2, '不')
    expect(file.read()).toBe('# 标题\n\n相同\n\n不相同\n\n* A')
    file.insert(0, '大')
    expect(file.read()).toBe('# 大标题\n\n相同\n\n不相同\n\n* A')
    file.undo()
    expect(file.read()).toBe('# 标题\n\n相同\n\n不相同\n\n* A')
  })
  test('删除引用定义旁的一段不丢定义', () => {
    const text = '起始\n\n[指南][doc]\n\n[doc]: /guide\n\n尾段\n'
    const file = open(text)
    file.remove(1)
    expect(file.read()).toBe('起始\n\n[doc]: /guide\n\n尾段\n')
    file.undo()
    expect(file.read()).toBe(text)
  })
  test('编辑重复列表的第二项仍保留首项和两行星号', () => {
    const file = open('* 相同\r\n* 相同  \r\n')
    file.insert(0, '不', 9)
    expect(file.read()).toBe('* 相同\r\n* 不相同  \r\n')
  })
  test('标题保持缩进、标记和尾空格', () => {
    const file = open('  ##  标题   ##  \n紧接一段')
    file.insert(0, '新')
    expect(file.read()).toBe('  ##  新标题   ##  \n紧接一段')
  })
  test('下划线标题和同一行后面的引用式链接保持原样', () => {
    const text = '标题\r\n===\r\n\r\n详见[指南][doc]。\n\n[doc]: /guide\n'
    const file = open(text)
    file.insert(0, '新')
    expect(file.read()).toBe('新' + text)
    file.insert(1, '请')
    expect(file.read()).toBe('新' + text.replace('详见', '请详见'))
  })
  test('行内隐藏标注和不支持的 HTML 在输入前转为源码，代码块里的标签仍可编辑', () => {
    expect(open('第一段 <!--内部--> 正文').write).toBeUndefined()
    expect(open('<div>正文</div>').write).toBeUndefined()
    expect(open('~~~html\n<div>正文</div>\n~~~').write).toBeFunction()
  })
  test('增删紧邻正文的标题时相邻两段仍分开', () => {
    const text = '# H\nbody\n## H2\nbody\n\nlast'
    const file = open(text)
    file.insertParagraph(2, '插入')
    expect(file.read()).toBe('# H\nbody\n\n插入\n\n## H2\nbody\n\nlast')
    file.undo()
    expect(file.read()).toBe(text)
    file.remove(2)
    expect(file.read()).toBe('# H\nbody\n\nbody\n\nlast')
  })
  test('删除首块后定义从首行开始，撤销后恢复原位', () => {
    const text = '* A\n* B\n\n[doc]: /doc\n\n> c\n\nD\n'
    const file = open(text)
    file.remove(0)
    expect(file.read()).toBe('[doc]: /doc\n\n> c\n\nD\n')
    file.undo()
    expect(file.read()).toBe(text)
  })
  test('先改标题后删除与定义相邻的一段，撤销删除时恢复原间隔', () => {
    const file = open('# 标题\n\nA\n\n[doc]: /doc\n\nB')
    file.insert(0, '新')
    expect(file.read()).toBe('# 新标题\n\nA\n\n[doc]: /doc\n\nB')
    file.remove(1)
    expect(file.read()).toBe('# 新标题\n\n[doc]: /doc\n\nB')
    file.undo()
    expect(file.read()).toBe('# 新标题\n\nA\n\n[doc]: /doc\n\nB')
  })
  test('空文档可输入', () => {
    const file = open('')
    file.insert(0, '开始')
    expect(file.read()).toBe('开始')
  })
  test('遇到重复且被解析器丢弃的定义时禁止有损回写', () => {
    expect(open('标题\n\n[id]: 1\n\n[id]: 2').write).toBeUndefined()
  })
})

test('源码编辑按原始行尾定位，连续多处修改及撤销都不统一换行符', () => {
  const text = '\uFEFF# 说明\r\n\r\n正文\n\n尾段\r\n'
  const write = sourceWriter(text)
  const doc = SourceState.create({ doc: text })
  const changes = doc.changes([{ from: 3, insert: '新' }, { from: doc.doc.line(5).from, insert: '末' }])
  const edited = write(changes)
  expect(edited).toBe(text.replace('说明', '新说明').replace('尾段', '末尾段'))
  expect(write(changes.invert(doc.doc))).toBe(text)
})
