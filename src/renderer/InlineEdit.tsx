import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { VirtualElement } from '@floating-ui/dom'
import { positionPopup } from './ui/position-popup'
import { diffChars } from 'diff'
import { ArrowUp, Check, Sparkles, X } from 'kubai-icons-react/line'
import ModelPicker, { type Models } from './ModelPicker'
import { useGeneration } from './useGeneration'

export type SelectionTarget = {
  text: string
  anchor: VirtualElement
  replace?: (value: string) => boolean
}

const actions = {
  润色: '润色文字，保留原意，让表达更自然。',
  精简: '精简内容，保留核心信息。',
  扩写: '扩写段落，补充具体细节。'
}

export const Diff = memo(function Diff({ before, after, compact }: { before: string; after: string; compact?: boolean }) {
  const changes = diffChars(before, after, { timeout: 40 })
  return <div className="edit-preview">{changes ? changes.map(({ added, removed, value }, i) => {
    if (added) return <ins key={i}>{value}</ins>
    if (removed) return <del key={i}>{value}</del>
    if (!compact || value.length <= 160) return value
    return (i ? value.slice(0, 70) + '\n' : '') + '…' + (i < changes.length - 1 ? '\n' + value.slice(-70) : '')
  }) : <><del>{before}</del><br /><ins>{after}</ins></>}</div>
})

export default function InlineEdit({ target, close, models }: {
  models: Models
  target: SelectionTarget
  close: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const preview = useRef<HTMLDivElement>(null)
  const [prompt, setPrompt] = useState('')
  const [result, setResult] = useState<string>()
  const { run, cancel, running, output, error, setError } = useGeneration()

  useEffect(() => {
    if (preview.current) preview.current.scrollTop = preview.current.scrollHeight
  }, [output])

  useLayoutEffect(() => {
    const panel = ref.current!
    return positionPopup(target.anchor, panel)
  }, [target])

  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.isComposing && !event.defaultPrevented) close()
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [close])

  async function edit(instruction: string) {
    if (!instruction.trim() || running || models.loading) return
    setPrompt(instruction)
    setResult(undefined)
    const answer = await run(id => window.sprig.ai.edit(id, target.text, instruction, models.settings))
    if (answer) setResult(answer.text)
  }

  return <div ref={ref} className="editor-popup inline-edit" role="dialog" aria-label="AI 选区编辑">
    <div className="edit-row">
      <strong><Sparkles size={15} />{running ? '正在改写…' : result ? '对比修改' : '修改选区'}</strong>
      {!running && !result && Object.entries(actions).map(([name, instruction]) =>
        <button key={name} disabled={models.loading} onClick={() => edit(instruction)}>{name}</button>)}
      {running ? <button onClick={cancel}>停止</button> : <button title="关闭" onClick={close}><X /></button>}
    </div>
    {!running && !result && <p className="ai-scope">仅向 Codex 发送选区文字和修改要求。</p>}
    {!running && <ModelPicker models={models} />}
    {running && output && <div ref={preview} className="edit-preview">{output}</div>}
    {result && <Diff before={target.text} after={result} />}
    {error && <p role="alert" className="ai-error">{error}</p>}
    {!running && (result ? <div className="edit-row">
      <button disabled={models.loading} onClick={() => edit(prompt)}>重新生成</button>
      <button onClick={close}>拒绝</button>
      <button className="primary" onClick={() => {
        if (target.replace?.(result)) close()
        else setError('原文已变化，请重新选择后再修改。')
      }}><Check />接受</button>
    </div> : <form className="edit-row" onSubmit={e => { e.preventDefault(); void edit(prompt) }}>
      <input autoFocus placeholder="输入修改要求…" value={prompt} onChange={e => setPrompt(e.target.value)} />
      <button title="生成" disabled={models.loading || !prompt.trim()}><ArrowUp /></button>
    </form>)}
  </div>
}
