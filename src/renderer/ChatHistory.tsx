import { useEffect, useState } from 'react'
import { Check, Copy, MessageSquare, Quote, Search, Trash, X } from 'kubai-icons-react/line'
import type { ChatSummary, Message } from '../ai'
import { ChatReview } from './Changes'
import ActivityLog from './ActivityLog'
import ChatMarkdown from './ChatMarkdown'
import claudeIcon from './claude.svg'
import { userText } from './ChatFiles'
import { aiError } from './useGeneration'
import { AlertDialog, AlertDialogContent } from './ui/alert-dialog'

// 选区通过独立上下文发送，历史消息正文里没有原文。
export async function loadHistory(threadId: string) {
  const messages = await window.sprig.ai.history(threadId)
  return messages.map(message => {
    const quote = message.turnId && localStorage.getItem(`quote:${threadId}:${message.turnId}`)
    return quote ? { ...message, quote } : message
  })
}

export function ChatMessages({ messages, output }: {
  messages: Message[]
  output?: string
}) {
  return messages.map(({ role, text, quote, activity, proposal }, i) => <div key={i} className={role === 'user' ? 'message user' : 'message'}>
    {activity && <ActivityLog activity={activity} />}
    {quote && <div className="message-quote" title={quote}><Quote size={12} /><span>{quote}</span></div>}
    {role === 'user' ? <p>{userText(text)}</p> : <ChatMarkdown text={text} stream={i === messages.length - 1 ? output : undefined} />}
    {role === 'assistant' && text && <div className="message-actions">
      <button title="复制回复" onClick={() => navigator.clipboard.writeText(text)}><Copy /></button>
    </div>}
    {proposal && <ChatReview proposal={proposal} />}
  </div>)
}

export function ChatLoading() {
  return <span className="chat-loading" role="status"><i className="activity-spinner" />加载中…</span>
}

const date = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })

function SessionIcon({ provider }: { provider: string }) {
  if (provider === 'claude-code' || provider === 'claude') {
    return <img src={claudeIcon} width={20} height={20} alt="Claude" title="Claude Code" />
  }
  if (provider === 'codex') return <i className="codex-icon" role="img" aria-label="Codex" title="Codex" />
  return <MessageSquare />
}

function highlight(text: string, term: string) {
  if (!term) return text
  const start = text.toLowerCase().indexOf(term)
  if (start < 0) return text
  const end = start + term.length
  return <>{text.slice(0, start)}<mark>{text.slice(start, end)}</mark>{text.slice(end)}</>
}

interface Props {
  currentId?: string
  close: () => void
  resume: (threadId: string, messages: Message[]) => void
  onDeleted: (threadId: string) => void
}

export default function ChatHistory({ currentId, close, resume, onDeleted }: Props) {
  const [page, setPage] = useState<{ query: string; cursor: string | null }>({ query: '', cursor: null })
  const term = page.query.trim().toLowerCase()
  const [sessions, setSessions] = useState<ChatSummary[]>([])
  const [next, setNext] = useState<string | null>(null)
  const [selected, setSelected] = useState<string>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState<ChatSummary>()
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  async function remove(id: string) {
    setDeleting(true)
    setDeleteError('')
    try {
      await window.sprig.ai.deleteSession(id)
      onDeleted(id)
      setSessions(current => current.filter(item => item.id !== id))
      if (selected === id) {
        setSelected(undefined)
        setError('')
      }
    } catch (error) {
      setDeleteError(aiError(error))
    } finally {
      setDeleting(false)
    }
  }

  function load(query: string, cursor: string | null = null) {
    if (!cursor) setSessions([])
    setSelected(undefined)
    setLoading(true)
    setError('')
    setDeleteError('')
    setPage({ query, cursor })
  }

  useEffect(() => {
    let active = true
    async function fetchPage() {
      let cursor = page.cursor
      try {
        while (active) {
          const { data, nextCursor } = await window.sprig.ai.sessions(cursor, term)
          if (!active) return
          if (data.length || !nextCursor) {
            setSessions(current => current.concat(data))
            setNext(nextCursor)
            return
          }
          cursor = nextCursor
        }
      } catch (error) {
        if (active) setError(aiError(error))
      } finally {
        if (active) setLoading(false)
      }
    }
    const timer = setTimeout(fetchPage, term && !page.cursor ? 250 : 0)
    return () => { active = false; clearTimeout(timer) }
  }, [page, term])

  useEffect(() => {
    if (!selected || !loading) return
    let active = true
    loadHistory(selected)
      .then(data => { if (active) resume(selected, data) })
      .catch(error => {
        if (!active) return
        setError(aiError(error))
        setLoading(false)
      })
    return () => { active = false }
  }, [selected, loading])

  function open(id: string) {
    setDeleteError('')
    setError('')
    setLoading(true)
    setSelected(id)
  }

  return <>
    <header>
      <strong>历史会话</strong>
      <button title="返回当前对话" disabled={deleting} onClick={close}><X /></button>
    </header>
    <label className="search history-search">
      <Search size={16} />
      <input autoFocus type="search" aria-label="搜索会话标题和内容" placeholder="搜索标题和内容"
        value={page.query} disabled={deleting} onChange={e => load(e.target.value)} />
    </label>
    <section className="chat-history" aria-label="所有工作区的会话，按更新时间倒序">
      {!!sessions.length && <p>所有工作区</p>}
      {sessions.map(item => <div className="history-item" key={item.id}>
        <button className="history-row" title={item.title} aria-current={currentId === item.id}
          disabled={loading || deleting} onClick={() => open(item.id)}>
          <SessionIcon provider={item.provider} />
          <span>{highlight(item.title, term)}
            {item.snippet && <small className="history-snippet">{highlight(item.snippet, term)}</small>}
            <small>{loading && selected === item.id ? <ChatLoading /> : date.format(item.updatedAt)}</small>
          </span>
          {currentId === item.id && <Check />}
        </button>
        <button className="history-delete" title="删除会话" aria-label={`删除会话「${item.title}」`}
          disabled={loading || deleting} onClick={() => setConfirm(item)}><Trash /></button>
      </div>)}
      {loading && !selected && <ChatLoading />}
      {!loading && !error && (next ? <button disabled={deleting} onClick={() => load(page.query, next)}>加载更多</button>
        : !sessions.length && <p role="status">{term ? '没有匹配的会话' : '暂无历史会话'}</p>)}
    </section>
    {deleting && <p className="history-status" role="status">正在删除…</p>}
    {deleteError && <p className="history-status ai-error" role="alert">{deleteError}</p>}
    {error && <div className="history-status">
      <p className="ai-error" role="alert">{error}</p>
      <button disabled={deleting} onClick={() => selected ? open(selected) : load(page.query, page.cursor)}>重试</button>
    </div>}
    {confirm && <AlertDialog open onOpenChange={() => setConfirm(undefined)}>
      <AlertDialogContent title="删除会话？"
        description={`「${confirm.title}」的全部消息将从本机 Codex 永久删除，并解除与所有文档的关联。`}
        action="删除" onConfirm={() => void remove(confirm.id)} />
    </AlertDialog>}
  </>
}
