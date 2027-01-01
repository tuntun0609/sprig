import { useEffect, useState, type RefObject } from 'react'
import { ChevronRight, FileText, Replace, ReplaceAll } from 'kubai-icons-react/line'
import type { ReplaceResult, SearchGroup, SearchMatch, SearchResults } from '../workspace'
import { AlertDialog, AlertDialogContent } from './ui/alert-dialog'
import { isDirty, type useWorkspace } from './useWorkspace'

interface Props {
  files: ReturnType<typeof useWorkspace>
  visible: boolean
  input: RefObject<HTMLInputElement | null>
  replacing: boolean
  setReplacing: (value: boolean) => void
  open: (path: string, match: SearchMatch) => void
}

export default function WorkspaceSearch({ files, visible, input, replacing, setReplacing, open }: Props) {
  const { workspace, tabs, busy, saving } = files
  const [query, setQuery] = useState('')
  const [replacement, setReplacement] = useState('')
  const [options, setOptions] = useState({ caseSensitive: false, wholeWord: false })
  const [results, setResults] = useState<SearchResults>()
  const [failed, setFailed] = useState(false)
  const [selected, setSelected] = useState<{ path: string; offset: number }>()
  const [pending, setPending] = useState<SearchGroup[]>()
  const [report, setReport] = useState<Pick<ReplaceResult, 'count' | 'failed'>>()
  const draftTabs = tabs.some(isDirty) ? tabs : undefined

  useEffect(() => {
    if (!visible || !workspace || !query) return
    let active = true
    const timer = setTimeout(async () => {
      try {
        const drafts = draftTabs?.filter(isDirty).map((tab): [string, string] => [tab.path, tab.draft.text]) ?? []
        const next = await window.sprig.search(workspace.root, query, drafts, options)
        if (active) {
          setResults(next)
          setFailed(false)
        }
      } catch {
        if (active) {
          setResults(undefined)
          setFailed(true)
        }
      }
    }, 200)
    return () => { active = false; clearTimeout(timer) }
  }, [visible, workspace, query, draftTabs, options, report])

  if (!visible) return null

  function resetResults() {
    setResults(undefined)
    setSelected(undefined)
    setFailed(false)
    setReport(undefined)
  }

  function toggle(key: keyof typeof options) {
    resetResults()
    setOptions({ ...options, [key]: !options[key] })
  }

  function reveal(path: string, match: SearchMatch) {
    if (busy || saving) return
    setSelected({ path, offset: match.offset })
    open(path, match)
  }

  async function replace(groups: SearchGroup[], offset?: number) {
    const targets = groups.map(({ path, version }) => ({ path, version }))
    const result = await files.replace({ query, options, replacement, targets, offset })
    if (result) {
      resetResults()
      setReport(result)
    }
  }

  const first = results?.groups[0]
  const current = results?.groups.find(group => group.path === selected?.path && files.path === group.path)
  const hit = current?.matches.find(match => match.offset === selected?.offset)
  const scope = pending?.length === 1 ? `「${pending[0].path}」` : `${pending?.length} 个文件`
  const operation = replacement ? `把「${query}」替换为「${replacement}」` : `删除「${query}」`

  function replaceOne() {
    if (current && hit) void replace([current], hit.offset)
    else if (first) void replace([first], first.matches[0].offset)
  }

  return <>
    <div className="search-fields">
      <button className="replace-toggle" aria-expanded={replacing} title={replacing ? '收起替换' : '展开替换'}
        onClick={() => setReplacing(!replacing)}><ChevronRight /></button>
      <div className="search workspace-search">
        <input ref={input} autoFocus type="search" aria-label="搜索工作区正文" placeholder="搜索正文" title="搜索工作区内的 Markdown 文档"
          value={query} onFocus={e => e.currentTarget.select()} onChange={e => {
            resetResults()
            setQuery(e.target.value)
          }} onKeyDown={e => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
            e.preventDefault()
            if (first) reveal(first.path, first.matches[0])
          }} />
        <button title="区分大小写" aria-label="区分大小写" aria-pressed={options.caseSensitive}
          onMouseDown={e => e.preventDefault()} onClick={() => toggle('caseSensitive')}>Aa</button>
        <button title="全字匹配" aria-label="全字匹配" aria-pressed={options.wholeWord}
          onMouseDown={e => e.preventDefault()} onClick={() => toggle('wholeWord')}><span>ab</span></button>
      </div>
      {replacing && <div className="search workspace-search">
        <input aria-label="替换为" placeholder="替换为" title="留空可删除匹配内容" value={replacement}
          onChange={e => setReplacement(e.target.value)}
          onKeyDown={e => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
            e.preventDefault()
            replaceOne()
          }} />
        <button title="替换当前匹配" disabled={busy || saving || !first} onClick={replaceOne}><Replace /></button>
        <button title="全部替换" disabled={busy || saving || !first}
          onClick={() => setPending(results?.groups)}><ReplaceAll /></button>
      </div>}
    </div>
    <p className="search-status" role="status">
      {report && <>已替换 {report.count} 处<br /></>}
      {!!report?.failed.length && <span className="replace-failed" title={report.failed.join('\n')}>
        已跳过 {report.failed.length} 个已变更或无法写入的文件
      </span>}
      {query && (failed ? '搜索失败，请重试' : !results ? '正在搜索…'
        : !results.count ? '没有匹配的内容'
        : `${results.groups.length} 个文件，${results.count} 处匹配`)}
      {results?.limited && <><br />仅显示前 500 处，全部替换涵盖所有匹配</>}
      {!!results?.skipped && <><br />已跳过 {results.skipped} 个无法读取的文件</>}
    </p>
    <nav className="search-results" aria-label="搜索结果">
      {results?.groups.map(group => {
        const { path, matches, count } = group
        if (!matches.length) return null
        return <details open key={path}>
          <summary title={path}>
            <ChevronRight /><FileText /><span>{path.split('/').pop()}</span>
            <small>{path.substring(0, path.lastIndexOf('/'))}</small>
            <b>{count}</b>
            {replacing && <button className="replace-action" title={`替换 ${path} 中的全部匹配`}
              disabled={busy || saving} onClick={e => {
                e.preventDefault()
                setPending([group])
              }}><ReplaceAll /></button>}
          </summary>
          {matches.map(match => <div key={match.offset} className="search-hit">
            <button disabled={busy || saving}
              title={`${path} · 第 ${match.line} 行\n${match.before}${match.text}${match.after}`}
              aria-current={group === current && match === hit} onClick={() => reveal(path, match)}>
              <small>{match.line}</small>
              <span dir="rtl"><bdi dir="ltr">{match.before}</bdi></span>
              <span>{replacing ? <><del>{match.text}</del><ins>{replacement}</ins></> : <mark>{match.text}</mark>}{match.after}</span>
            </button>
            {replacing && <button className="replace-action" title={`替换第 ${match.line} 行的此处匹配`}
              disabled={busy || saving} onClick={() => replace([group], match.offset)}><Replace /></button>}
          </div>)}
        </details>
      })}
    </nav>
    {pending && <AlertDialog open onOpenChange={() => setPending(undefined)}>
      <AlertDialogContent title={`${replacement ? '替换' : '删除'} ${pending.reduce((n, group) => n + group.count, 0)} 处匹配？`}
        description={`在${scope}中${operation}。有未保存修改的文件只更新草稿，其余直接保存。`}
        action={replacement ? '全部替换' : '全部删除'} onConfirm={() => replace(pending)} />
    </AlertDialog>}
  </>
}
