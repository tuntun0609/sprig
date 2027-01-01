import { useEffect, useId, useRef, useState } from 'react'
import {
  AlignLeft, ArrowUp, AtSign, FileSearch, FileText, History, Lightbulb, List,
  PencilLine, Plus, Quote, Scissors, Sparkles, SpellCheck, Square, TextQuote, X
} from 'kubai-icons-react/line'
import ModelPicker, { type Models } from './ModelPicker'
import type { Editor } from '@tiptap/react'
import ChatInput, { mentionedFiles } from './ChatInput'
import ChatHistory, { ChatLoading, ChatMessages, loadHistory } from './ChatHistory'
import type { SelectionTarget } from './InlineEdit'
import type { ChatContext, Message, Proposal, RunStatus, Step } from '../ai'
import { aiError, useGeneration } from './useGeneration'

interface Props {
  models: Models
  visible: boolean
  documentKey: string
  currentPath: string
  hasText: boolean
  context: () => ChatContext
  selection?: SelectionTarget
  edit?: () => void
  present: (proposal: Proposal) => void
}

// Codex 仅在新建会话时注册工具。旧会话保留历史，下一次发送时带入新会话。
function session(key: string): { previous: string[]; threadId?: string } {
  const value = localStorage.getItem(key)
  if (!value) return { previous: [] }
  if (!value.startsWith('{')) return { previous: [value] }
  const { previous = [], threadId } = JSON.parse(value)
  const ids = typeof previous === 'string' ? [previous] : previous
  if (threadId && !localStorage.getItem('editable:' + threadId)) return { previous: [...ids, threadId] }
  return { previous: ids, threadId }
}

// 同一个会话可以在多个文档里继续，其他标签下次显示时重新读取。
const chatChanges = new EventTarget()

function syncChats(threadId: string, change: 'updated' | 'deleted', source?: string) {
  for (const key of Object.keys(localStorage)) {
    if (change === 'deleted' && key.startsWith(`quote:${threadId}:`)) localStorage.removeItem(key)
    if (!key.startsWith('chat:') || key === source) continue
    const chat = session(key)
    if (chat.threadId !== threadId && !chat.previous.includes(threadId)) continue
    if (change === 'deleted') {
      if (chat.threadId === threadId) delete chat.threadId
      chat.previous = chat.previous.filter(id => id !== threadId)
      if (chat.threadId || chat.previous.length) localStorage.setItem(key, JSON.stringify(chat))
      else localStorage.removeItem(key)
    }
    chatChanges.dispatchEvent(new Event(key))
  }
  if (change === 'deleted') localStorage.removeItem('editable:' + threadId)
}

const selectionActions = [
  { icon: Sparkles, label: '润色', prompt: '请润色选中的文字，保留原意，让表达更自然。' },
  { icon: Scissors, label: '精简', prompt: '请精简选中的文字，保留核心信息。' },
  { icon: AlignLeft, label: '扩写', prompt: '请扩写选中的文字，补充具体细节。' }
]
const documentActions = [
  { icon: List, label: '总结文档', prompt: '请总结当前文档的要点。' },
  { icon: SpellCheck, label: '检查错别字和语病', prompt: '请检查当前文档中的错别字和语病。' },
  { icon: Lightbulb, label: '给出修改建议', prompt: '请从结构和表达上给出修改建议。' }
]
const writingActions = [
  { icon: Lightbulb, label: '构思选题', prompt: '请帮我构思几个选题，方向是' },
  { icon: List, label: '拟大纲', prompt: '请帮我拟一份写作大纲，主题是' },
  { icon: TextQuote, label: '写开头', prompt: '请帮我写一段开头，主题是' }
]

function ConnectionStatus({ status, hasText, quote }: { status: string; hasText: boolean; quote?: string }) {
  const id = useId()
  const [dismissed, setDismissed] = useState(false)
  return <>
    <i className="connected" role="img" tabIndex={0} aria-label={status} aria-describedby={id}
      onMouseEnter={() => setDismissed(false)} onFocus={() => setDismissed(false)}
      onKeyDown={event => {
        if (event.key === 'Escape' && !dismissed) {
          event.preventDefault()
          setDismissed(true)
        }
      }} />
    <div id={id} role="tooltip" hidden={dismissed}>
      <strong aria-hidden="true">{status}</strong>
      {hasText && <>消息附带当前文档片段{quote && '和选区'}。</>}Codex 可读取工作区内的 Markdown 文件。
    </div>
  </>
}

export default function Assistant({ models, visible, documentKey, currentPath, hasText, context, selection, edit, present }: Props) {
  const [messages, setMessages] = useState<Message[]>([])
  const [showHistory, setShowHistory] = useState(false)
  const [prompt, setPrompt] = useState('')
  const stop = useRef<() => void>(undefined)
  const [ignored, setIgnored] = useState<SelectionTarget>()
  const quote = selection !== ignored ? selection?.text : undefined
  const actions = quote ? selectionActions : hasText ? documentActions : writingActions
  const [status, setStatus] = useState('正在连接…')
  const [retry, setRetry] = useState(0)
  const { run, cancel, running, output, error, setError } = useGeneration()
  const panel = useRef<HTMLElement>(null)
  const follow = useRef(true)
  const input = useRef<Editor>(null)
  const key = useRef(documentKey)
  key.current = documentKey
  const connected = status === 'Codex 已连接'

  useEffect(() => {
    function refresh() {
      setMessages([])
      setStatus('正在连接…')
      setRetry(value => value + 1)
    }
    chatChanges.addEventListener(documentKey, refresh)
    return () => chatChanges.removeEventListener(documentKey, refresh)
  }, [documentKey])

  useEffect(() => {
    if (!visible || connected || !window.sprig) return
    let active = true
    const { previous, threadId } = session(key.current)
    setStatus('正在连接…')
    setError('')
    async function connect() {
      try {
        const ids = threadId ? [...previous, threadId] : previous
        if (!ids.length) await window.sprig.ai.status()
        const history = await Promise.all(ids.map(loadHistory))
        if (!active) return
        setMessages(history.flat())
        setStatus('Codex 已连接')
      } catch (error) {
        if (!active) return
        setStatus('连接失败')
        setError(aiError(error))
      }
    }
    void connect()
    return () => { active = false }
  }, [visible, retry, connected, setError])

  useEffect(() => {
    if (visible && !showHistory && follow.current && panel.current) panel.current.scrollTop = panel.current.scrollHeight
  }, [messages, output, running, visible, error, showHistory])

  function resume(threadId: string, history: Message[]) {
    localStorage.setItem(key.current, JSON.stringify({ threadId }))
    follow.current = true
    setMessages(history)
    setError('')
    setStatus('Codex 已连接')
    setShowHistory(false)
    requestAnimationFrame(() => input.current?.commands.focus())
  }

  function appendPrompt(text: string) {
    const editor = input.current
    if (!editor) return
    editor.chain().focus().insertContentAt(editor.state.doc.content.size - 1,
      { type: 'text', text: (prompt ? ' ' : '') + text }).run()
  }

  async function send() {
    if (running || models.loading || !connected || !prompt.trim()) return
    const text = prompt.trim()
    follow.current = true
    const { previous, threadId } = session(key.current)
    const snapshot = context()
    if (quote) snapshot.selection = { text: quote }
    if (input.current) snapshot.references = mentionedFiles(input.current)
    if (previous.length && !threadId) snapshot.history = messages.map(({ role, text }) => ({ role, text }))
    function remember(id: string) {
      localStorage.setItem('editable:' + id, '1')
      localStorage.setItem(key.current, JSON.stringify({ previous, threadId: id }))
    }
    const startedAt = Date.now()
    const steps = new Map<string, Step>()
    let durationMs: number | undefined
    function show(status: RunStatus, reply = '', proposal?: Proposal) {
      const activity = { startedAt, status, steps: [...steps.values()],
        durationMs: status === 'inProgress' ? undefined : durationMs ?? Date.now() - startedAt }
      setMessages([...messages, { role: 'user', text, quote }, { role: 'assistant', text: reply, activity, proposal }])
    }
    const interrupt = () => {
      cancel()
      stop.current = undefined
      show('interrupted')
    }
    stop.current = interrupt
    show('inProgress')
    const result = await run(id => window.sprig.ai.chat(id, threadId ?? null, text, snapshot, models.settings), event => {
      if ('step' in event) {
        steps.set(event.step.id, event.step)
        show('inProgress')
      } else if ('threadId' in event) {
        remember(event.threadId)
        if (quote) {
          try { localStorage.setItem(`quote:${event.threadId}:${event.turnId}`, quote) }
          catch { /* 本地空间不足时仍保留当前消息的预览。 */ }
        }
      } else durationMs = event.durationMs
    })
    if (stop.current !== interrupt) return
    stop.current = undefined
    if (!result) return show('failed')
    remember(result.threadId)
    syncChats(result.threadId, 'updated', key.current)
    show('completed', result.text, result.proposal)
    if (result.proposal) present(result.proposal)
    input.current?.commands.clearContent()
    setPrompt('')
    if (quote) setIgnored(selection)
    requestAnimationFrame(() => input.current?.commands.focus())
  }

  const connecting = status === '正在连接…'
  const current = visible && (showHistory || connecting) ? session(documentKey) : undefined
  const currentId = current?.threadId ?? current?.previous.at(-1)

  return (
    <aside className="assistant" aria-label="AI 对话" hidden={!visible}>
      {visible && showHistory && <ChatHistory currentId={currentId} close={() => setShowHistory(false)}
        resume={resume} onDeleted={id => syncChats(id, 'deleted')} />}
      <div className="current-chat" hidden={showHistory}>
        <header>
          <strong><Sparkles size={16} />AI 对话</strong>
          <button title="历史会话" aria-label="历史会话" disabled={running || connecting} onClick={() => setShowHistory(true)}><History /></button>
          <button title="新建对话" disabled={running || connecting} onClick={() => {
            localStorage.removeItem(key.current)
            setMessages([])
            input.current?.commands.clearContent()
            setPrompt('')
            setError('')
            setRetry(retry + 1)
          }}><Plus /></button>
        </header>
        <section ref={panel} onScroll={e => {
          const el = e.currentTarget
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48
        }}>
          {connecting && currentId ? <ChatLoading /> : !messages.length && !running && <div className="chat-actions"
            role="group" aria-label={quote ? '选区操作' : hasText ? '文档操作' : '写作建议'}>
            {actions.map(({ icon: Icon, label, prompt }) =>
              <button key={label} onClick={() => appendPrompt(prompt)}><Icon />{label}</button>)}
            {quote && edit
              ? <button onClick={edit}><PencilLine />在文中改写…</button>
              : <button onClick={() => appendPrompt('请在工作区查找与以下内容相关的文档：')}><FileSearch />查找工作区文档</button>}
          </div>}
          <ChatMessages messages={messages} output={running ? output : undefined} />
          {error && <p role="alert" className="ai-error">{error}</p>}
        </section>
        <div className="composer">
          {!running && <div className="chat-context">
            <button aria-label="引用文件" title="随消息发送引用的文件片段" onClick={() => appendPrompt('@')}><AtSign /></button>
            {quote ? <div className="quote">
              <Quote /><span title={quote}>{quote}</span>
              <button title="取消引用" onClick={() => setIgnored(selection)}><X /></button>
            </div> : currentPath && <div className="quote" title={`当前文档 · ${currentPath}`}>
              <FileText /><span>{currentPath.split('/').pop()}</span>
            </div>}
          </div>}
          {(visible || prompt) && <ChatInput input={input} running={running} change={setPrompt} send={send} />}
          <div className="connection">
            {connected && !running && visible ? <>
              <ConnectionStatus status={status} hasText={hasText} quote={quote} />
              <ModelPicker models={models} />
            </> : <span>{status}</span>}
            {status === '连接失败' ? <button onClick={() => setRetry(retry + 1)}>重试</button>
              : running ? <button title="停止生成" onClick={() => stop.current?.()}><Square /></button>
              : <button disabled={!connected || models.loading || !prompt.trim()} title="发送" onClick={send}><ArrowUp /></button>}
          </div>
        </div>
      </div>
    </aside>
  )
}
