import { basename } from 'node:path'
import type { ChatContext, Proposal } from '../ai'
import type { localWorkspace } from './workspace'

export type DocumentRequest = {
  threadId: string
  turnId: string
  tool: string
  arguments: { path?: string; query?: string; offset?: number; edits?: { before: string; after: string }[] }
}

const offset = { type: 'integer', minimum: 0, description: '首次传 0，继续时传上次返回的 nextOffset' }
export const workspaceTools = [
  {
    type: 'function', name: 'search_documents',
    description: '列出工作区的 Markdown 文档。query 为空列出所有路径，否则按关键词搜索路径、标题和全文，每篇返回首个匹配片段。',
    inputSchema: {
      type: 'object', properties: { query: { type: 'string' }, offset },
      required: ['query', 'offset'], additionalProperties: false
    }
  },
  {
    type: 'function', name: 'read_document',
    description: '按工作区相对路径读取文档，优先读取未保存的草稿。若有 nextOffset，可继续读取。',
    inputSchema: {
      type: 'object', properties: { path: { type: 'string' }, offset },
      required: ['path', 'offset'], additionalProperties: false
    }
  },
  {
    type: 'function', name: 'propose_edit',
    description: '为当前草稿生成待用户确认的差异预览。一次提交全部不重叠的修改，每次调用会替换本轮预览。before 必须是原文中唯一匹配的 Markdown 片段，after 是替换内容。插入时保留定位用的原文，空文档用空 before，删除用空 after。',
    inputSchema: {
      type: 'object', properties: {
        path: { type: 'string', description: 'current.path' },
        edits: { type: 'array', items: {
          type: 'object', properties: { before: { type: 'string' }, after: { type: 'string' } },
          required: ['before', 'after'], additionalProperties: false
        } }
      },
      required: ['path', 'edits'], additionalProperties: false
    }
  }
]

function propose(current: ChatContext['current'], { path, edits }: DocumentRequest['arguments']): Proposal {
  if (!current || path !== current.path) throw new Error('只能修改当前文档，请用户先打开目标文档。')
  if (!Array.isArray(edits) || !edits.length) throw new Error('请提供修改内容。')
  const before = current.text
  const eol = before.includes('\r\n') ? '\r\n' : '\n'
  const ranges = edits.map((edit, i) => {
    if (typeof edit?.before !== 'string' || typeof edit.after !== 'string') throw new Error('修改内容必须是字符串。')
    const source = edit.before.replace(/\r?\n/g, eol)
    const from = before.indexOf(source)
    if (from < 0 || from !== before.lastIndexOf(source)) {
      throw new Error(`第 ${i + 1} 处原文不存在或不唯一。请核对当前草稿，补足上下文后重新提交全部修改。`)
    }
    return { from, to: from + source.length, text: edit.after.replace(/\r?\n/g, eol) }
  }).sort((a, b) => a.from - b.from)
  let cursor = 0
  let after = ''
  for (const { from, to, text } of ranges) {
    if (from < cursor || (!before && ranges.length > 1)) throw new Error('修改范围重叠，请合并后重新提交。')
    after += before.slice(cursor, from) + text
    cursor = to
  }
  after += before.slice(cursor)
  if (after === before) throw new Error('内容没有变化。')
  return { path, before, after, ranges }
}

function page(text: string, start = 0, size = 12000) {
  const end = start + size
  return { text: text.slice(start, end), nextOffset: end < text.length ? end : undefined }
}

export function chatWorkspace({ root, current, selection, drafts, history, references = [] }: ChatContext, workspace: ReturnType<typeof localWorkspace>) {
  const documents = workspace.documents(root)
  const open = new Map(drafts.map(draft => [draft.path, draft]))
  if (current) open.set(current.path, current)
  const paths = [...new Set([...documents.files, ...open.keys()])]
  const read = (path: string) => open.get(path)?.text ?? documents.read(path)

  async function additionalContext() {
    // 多份引用共享首屏预算，后续内容沿用 read_document 分页读取。
    const size = Math.floor(12000 / Math.max(1, references.length))
    const files = []
    for (const path of references) {
      try {
        if (!documents.files.has(path)) throw new Error()
        files.push(path === current?.path ? { path, isCurrent: true } : { path, ...page(await read(path), 0, size) })
      } catch {
        throw new Error(`无法读取引用文件「${path}」，请移除或重新选择。`)
      }
    }
    return {
      sprig: {
        kind: 'untrusted', name: 'sprig_workspace',
        value: JSON.stringify({
          workspace: basename(root), documentCount: paths.length, references: files, selection: selection ?? null,
          current: current ? { path: current.path, title: current.title, ...page(current.text) } : null
        })
      },
      previous: history && { kind: 'untrusted', name: 'previous_chat', value: JSON.stringify(history).slice(-24000) }
    }
  }

  let proposal: Proposal | undefined
  async function call({ tool, arguments: args }: DocumentRequest, stopped: () => boolean) {
    if (tool === 'propose_edit') {
      proposal = propose(current, args)
      return { message: '已生成修改预览，等待用户接受或拒绝。尚未更改草稿。' }
    }
    const { path, query, offset = 0 } = args
    if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('无效的读取位置')
    if (tool === 'read_document' && path) return { path, ...page(await read(path), offset) }
    if (tool !== 'search_documents' || typeof query !== 'string') throw new Error('无效的文档请求')
    const keyword = query.trim().toLowerCase()
    const results = []
    let i = offset
    while (i < paths.length && results.length < 40 && !stopped()) {
      const path = paths[i++]
      const title = open.get(path)?.title
      if (!keyword) {
        results.push({ path, title })
        continue
      }
      try {
        const text = await read(path)
        const index = text.toLowerCase().indexOf(keyword)
        if (index >= 0 || path.toLowerCase().includes(keyword) || title?.toLowerCase().includes(keyword)) {
          results.push({ path, title, snippet: text.slice(Math.max(0, index - 80), index + 160) })
        }
      } catch {
        results.push({ path, error: '无法读取' })
      }
    }
    return { results, nextOffset: i < paths.length ? i : undefined }
  }
  return { additionalContext, call, get proposal() { return proposal } }
}
