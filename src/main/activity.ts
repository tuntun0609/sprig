import type { Message, RunStatus, Step } from '../ai'

type Item = { id: string; durationMs?: number; startedAtMs?: number; completedAtMs?: number } & (
  | { type: 'userMessage'; content: { text?: string }[] }
  | { type: 'agentMessage'; text: string; phase?: string }
  | { type: 'reasoning' | 'contextCompaction' }
  | { type: 'plan'; text: string }
  | { type: 'webSearch'; query: string }
  | { type: 'commandExecution'; command: string; status: string }
  | { type: 'dynamicToolCall' | 'mcpToolCall'; tool: string; status: string; success?: boolean
      arguments?: { query?: string; path?: string; offset?: number }; contentItems?: { text?: string }[] }
)

export type Turn = { id: string; items: Item[]; status: RunStatus; durationMs?: number; startedAt?: number }

function preview(output?: string) {
  if (!output) return
  try {
    const data = JSON.parse(output)
    if (Array.isArray(data.results)) return data.results.map((r: { path: string }) => r.path).join('\n') || '未找到匹配文档'
    if (typeof data.text === 'string') return data.text.slice(0, 500) + (data.text.length > 500 || data.nextOffset ? '…' : '') || '文档为空'
  } catch { /* 工具失败时会返回纯文本 */ }
  return output.slice(0, 500)
}

// 实时事件和历史记录共用同一套显示规则，只保留面板需要的内容。
export function toStep(item: Item, done: boolean): Step | undefined {
  const failed = ('status' in item && ['failed', 'declined'].includes(item.status)) || ('success' in item && item.success === false)
  const status: RunStatus = failed ? 'failed' : done ? 'completed' : 'inProgress'
  const durationMs = item.durationMs ?? (item.completedAtMs && item.startedAtMs ? item.completedAtMs - item.startedAtMs : undefined)
  const base = { id: item.id, status, durationMs }
  switch (item.type) {
    case 'reasoning': return { ...base, kind: 'thinking', label: '思考' }
    case 'agentMessage': return item.phase === 'commentary'
      ? { ...base, kind: 'note', label: item.text || '更新进度' }
      : { ...base, kind: 'reply', label: '生成回复' }
    case 'plan': return { ...base, kind: 'plan', label: '制定计划', detail: item.text }
    case 'contextCompaction': return { ...base, kind: 'tool', label: '整理对话上下文' }
    case 'webSearch': return { ...base, kind: 'search', label: '搜索网页', detail: item.query }
    case 'commandExecution': return { ...base, kind: 'tool', label: '执行命令', detail: item.command }
    case 'mcpToolCall':
    case 'dynamicToolCall': {
      const { query, path, offset } = item.arguments ?? {}
      const output = item.contentItems?.[0]?.text
      if (item.tool === 'search_documents') {
        return { ...base, kind: 'search', label: query ? `检索「${query}」` : '查看工作区目录', detail: preview(output) }
      }
      if (item.tool === 'read_document') {
        return { ...base, kind: 'read', path, label: `${offset ? '继续阅读' : '阅读'} ${path || '文档'}`, detail: preview(output) }
      }
      if (item.tool === 'propose_edit') {
        return { ...base, kind: 'tool', label: '生成修改预览', detail: failed ? output : path }
      }
      return { ...base, kind: 'tool', label: item.tool }
    }
  }
}

export function turnMessages(turn: Turn): Message[] {
  const messages: Message[] = []
  const steps: Step[] = []
  let text = ''
  for (const item of turn.items) {
    if (item.type === 'userMessage') {
      messages.push({ role: 'user', turnId: turn.id, text: item.content.map(c => c.text).join('') })
      continue
    }
    if (item.type === 'agentMessage' && item.phase !== 'commentary') text += (text ? '\n\n' : '') + item.text
    const step = toStep(item, true)
    if (step) steps.push(step)
  }
  if (steps.length || turn.status !== 'completed') messages.push({
    role: 'assistant', text,
    activity: { steps, status: turn.status, startedAt: (turn.startedAt ?? 0) * 1000, durationMs: turn.durationMs }
  })
  return messages
}
