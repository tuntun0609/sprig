import { createContext, Fragment, memo, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { diffChars } from 'diff'
import { ArrowDown, ArrowUp, Check, Columns2, Rows as RowsIcon, Sparkles, X } from 'kubai-icons-react/line'
import type { Proposal } from '../ai'
import { FileReference } from './ChatFiles'
import { Diff } from './InlineEdit'
import { documentDiff, reviewText, type Review } from './review'
import type { useWorkspace } from './useWorkspace'

export const ChangesContext = createContext<{
  files: ReturnType<typeof useWorkspace>
  view: (path: string, proposal: Proposal) => void
}>(null!)

function summary({ blocks }: Review) {
  const applied = blocks.filter(b => b.decision === 'applied').length
  const pending = blocks.filter(b => !b.decision).length
  if (pending) return `${pending} 处待处理`
  if (!applied) return '已全部拒绝'
  if (applied === blocks.length) return '已全部应用'
  return `已应用 ${applied} 处，已拒绝 ${blocks.length - applied} 处`
}

function Actions({ review, stale, compact }: { review: Review; stale: boolean; compact?: boolean }) {
  const { files: { busy, saving, decide } } = useContext(ChangesContext)
  const remaining = review.blocks.some(b => b.decision)
  return <>
    <button disabled={busy || saving} onClick={() => decide(review, 'rejected')}>
      {compact ? '拒绝' : remaining ? '拒绝剩余' : '全部拒绝'}
    </button>
    <button className="primary" disabled={busy || saving || stale} onClick={() => decide(review, 'applied')}>
      <Check />{compact ? '应用' : remaining ? '应用剩余' : '全部应用'}
    </button>
  </>
}

export function ChatReview({ proposal }: { proposal: Proposal }) {
  const { files: { tab, tabs }, view } = useContext(ChangesContext)
  const owner = tabs.find(t => t.reviews?.some(r => r.proposal === proposal))
  const review = owner?.reviews?.find(r => r.proposal === proposal)
  const path = owner?.path ?? proposal.path
  const pending = review?.blocks.some(b => !b.decision)
  const file = <FileReference target={path} exact>{path}</FileReference>
  if (review && !pending) return <div className="review-status">
    {file}<button onClick={() => view(path, proposal)}>{summary(review)} · 查看更改</button>
  </div>
  const before = review ? reviewText(review) : proposal.before
  const stale = !!owner && before !== owner.draft.text
  return <div className="chat-review">
    <strong>{file}{review && <span>{summary(review)}</span>}</strong>
    <Diff before={before} after={review ? reviewText(review, true) : proposal.after} compact />
    {stale && <p className="ai-error" role="alert">草稿已变化，请重新生成修改。</p>}
    <div className="edit-row">
      <button onClick={() => view(path, proposal)}>查看更改</button>
      {review && owner === tab && <Actions review={review} stale={stale} compact />}
    </div>
  </div>
}

function lines(text: string) {
  const rows = text.split(/\r?\n/)
  if (!rows.at(-1)) rows.pop()
  return rows
}

const Rows = memo(function Rows({ before, after, oldLine, newLine, split }: {
  before: string; after?: string; oldLine: number; newLine: number; split: boolean
}) {
  const original = lines(before)
  const proposed = after === undefined ? undefined : lines(after)
  const diffs = proposed?.map((line, i) => original[i] && line
    ? diffChars(original[i], line, { timeout: 15 }) : undefined)
  function render(text: string | undefined, i: number, right = false) {
    if (text === undefined) return <div className="diff-gap" aria-hidden />
    const kind = !proposed ? 'context' : right ? 'added' : 'removed'
    const diff = diffs?.[i]
    const newline = after !== undefined && before.endsWith('\n') !== after.endsWith('\n') &&
      (right ? after : before).endsWith('\n') && i === (right ? proposed! : original).length - 1
    return <div key={i} className={`diff-line ${kind}`}>
      <div className="line-numbers" aria-hidden>
        {split ? <span>{(right ? newLine : oldLine) + i}</span> : <>
          <span>{!right && oldLine + i}</span>
          <span>{kind !== 'removed' && newLine + i}</span>
        </>}
        <b>{proposed && (right ? '+' : '−')}</b>
      </div>
      <p className={/^#{1,6} /.test(text) ? 'heading' : undefined}>{diff ? diff.map((part, j) => {
        if (right ? part.removed : part.added) return null
        return part.added || part.removed ? <mark key={j}>{part.value}</mark> : part.value
      }) : text}{newline && <small title="行尾换行">↵</small>}</p>
    </div>
  }
  if (split) {
    const updated = proposed ?? original
    return Array.from({ length: Math.max(original.length, updated.length) }, (_, i) =>
      <div className="diff-pair" key={i}>
        {render(original[i], i)}
        {render(updated[i], i, true)}
      </div>)
  }
  return <>
    {original.map((text, i) => render(text, i))}
    {proposed?.map((text, i) => render(text, i, true))}
  </>
})

export default function Changes({ review }: { review: Review }) {
  const { files: { tab, busy, saving, decide, open, save, dirty } } = useContext(ChangesContext)
  const { blocks } = review
  const { sections, tail, oldLine, newLine } = useMemo(() => documentDiff(review), [review])
  const [split, setSplit] = useState(() => localStorage.getItem('diffLayout') !== 'unified')
  const [current, setCurrent] = useState(() => Math.max(0, blocks.findIndex(b => !b.decision)))
  const body = useRef<HTMLElement>(null)
  const stale = tab?.draft.text !== reviewText(review)
  const disabled = busy || saving

  function jump(index: number) {
    const next = (index + blocks.length) % blocks.length
    setCurrent(next)
    body.current?.querySelector(`[data-change="${next}"]`)?.scrollIntoView({ block: 'center' })
  }

  useLayoutEffect(() => {
    localStorage.setItem('diffLayout', split ? 'split' : 'unified')
    jump(current)
  }, [split])

  return <>
    <div className="markdown-toolbar changes-toolbar">
      <strong><Sparkles size={16} />{summary(review)}</strong>
      <div className="change-nav">
        <button title="上一处更改" disabled={blocks.length < 2} onClick={() => jump(current - 1)}><ArrowUp /></button>
        <span>{current + 1} / {blocks.length}</span>
        <button title="下一处更改" disabled={blocks.length < 2} onClick={() => jump(current + 1)}><ArrowDown /></button>
      </div>
      <div className="modes" role="group" aria-label="对比方式">
        <button title="上下对比" aria-label="上下对比" aria-pressed={!split} onClick={() => setSplit(false)}>
          <RowsIcon />
        </button>
        <button title="左右对比" aria-label="左右对比" aria-pressed={split} onClick={() => setSplit(true)}>
          <Columns2 />
        </button>
      </div>
      {blocks.some(b => !b.decision) ? <Actions review={review} stale={stale} /> : <>
        <button onClick={() => tab && open(tab.path)}>返回正文</button>
        {dirty && !saving && <button className="primary" disabled={disabled} onClick={save}>保存草稿</button>}
      </>}
    </div>
    {stale && <p className="notice" role="alert">原文已变化，无法继续应用。请基于最新草稿重新生成。</p>}
    <article ref={body} className="changes" data-split={split} role="tabpanel" id="changes" aria-label="更改对比">
      {split ? <div className="diff-pair diff-header">
        <div>原文<span>{tab?.path}</span></div>
        <div>新文<span>{tab?.path}</span></div>
      </div> : <div className="changes-path"><div className="line-numbers"><span>原文</span><span>新文</span></div>{tab?.path}</div>}
      {sections.map(({ context, count, before, after, first, blocks, oldLine, newLine }) => {
        return <Fragment key={first}>
          <Rows split={split} before={context} oldLine={oldLine} newLine={newLine} />
          <section className="change-block" data-current={current >= first && current < first + blocks.length}>
            {blocks.map(({ decision, before, after }, offset) => {
              const i = first + offset
              return <div key={i} className="edit-row" data-change={i} aria-current={current === i}
                onClick={() => setCurrent(i)}>
                <strong>更改 {i + 1}{blocks.length > 1 && <span>{before || '∅'} → {after || '∅'}</span>}</strong>
                {decision ? <>
                  <span>{decision === 'applied' ? '已应用' : '已拒绝'}</span>
                  <button disabled={disabled || (stale && decision === 'applied')} onClick={() => decide(review, undefined, i)}>撤销</button>
                </> : <>
                  <button disabled={disabled} onClick={() => decide(review, 'rejected', i)}><X />拒绝</button>
                  <button className="apply-block" disabled={disabled || stale} onClick={() => decide(review, 'applied', i)}><Check />应用</button>
                </>}
              </div>
            })}
            <Rows split={split} before={before} after={before === after ? undefined : after} oldLine={oldLine + count} newLine={newLine + count} />
          </section>
        </Fragment>
      })}
      <Rows split={split} before={tail} oldLine={oldLine} newLine={newLine} />
    </article>
  </>
}
