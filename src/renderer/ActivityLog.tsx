import { useEffect, useState } from 'react'
import { Brain, ChevronRight, FileText, ListChecks, MessageCircleReply, MessageSquare, Search, Wrench } from 'kubai-icons-react/line'
import type { Activity, Step } from '../ai'
import { FileReference } from './ChatFiles'

const icons = { search: Search, read: FileText, thinking: Brain, plan: ListChecks, note: MessageSquare, tool: Wrench, reply: MessageCircleReply }
const labels = { inProgress: '运行中', completed: '已完成', failed: '失败', interrupted: '已停止' }

function duration(ms: number) {
  const seconds = Math.floor(ms / 1000)
  return seconds < 60 ? `${seconds} 秒` : `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`
}

function StepRow({ step, status }: { step: Step; status: Activity['status'] }) {
  const Icon = icons[step.kind]
  const state = step.status === 'inProgress' ? status : step.status
  const ms = step.durationMs
  const row = <>
    {step.path ? <FileReference target={step.path}>{step.label}</FileReference>
      : <><Icon /><span title={step.label}>{step.label}</span></>}
    {step.detail && <ChevronRight className="disclosure" />}
    <small>{state !== 'completed' || ms == null ? labels[state] : ms < 1000 ? `${ms} ms` : duration(ms)}</small>
  </>
  return <li data-state={state} data-kind={step.kind}>
    {step.detail ? <details>
      <summary>{row}</summary>
      <pre>{step.kind === 'search' ? step.detail.split('\n').map((path, i) =>
        <div key={i}><FileReference target={path}>{path}</FileReference></div>) : step.detail}</pre>
    </details> : <div>{row}</div>}
  </li>
}

export default function ActivityLog({ activity }: { activity: Activity }) {
  const { steps, status, startedAt, durationMs } = activity
  const live = status === 'inProgress'
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!live) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [live])

  const elapsed = live ? Math.max(0, now - startedAt) : durationMs
  const current = steps.find(step => step.status === 'inProgress')
  const title = live && current && current.kind !== 'note' ? `正在${current.label}` : labels[status]
  const failed = steps.filter(step => step.status === 'failed').length
  const summary = <>
    {live && <i className="activity-spinner" />}
    <span role="status">{title}</span>
    {elapsed != null && <span>· {duration(elapsed)}</span>}
    {!!steps.length && <span>· {steps.length} 步</span>}
    {!!failed && <span className="activity-failed">{failed} 项失败</span>}
  </>
  return steps.length ? <details className="activity" open={!!failed || status !== 'completed'}>
    <summary>{summary}<ChevronRight className="disclosure" /></summary>
    <ol>{steps.map(step => <StepRow key={step.id} step={step} status={status} />)}</ol>
  </details> : <div className="activity">{summary}</div>
}
