import { useEffect, useRef, useState } from 'react'
import * as Popover from '@radix-ui/react-popover'
import { ArrowLeft, Check, ChevronsUpDown, Folder, FolderPlus, Search, X } from 'kubai-icons-react/line'
import type { WorkspaceFolder } from '../workspace'
import { WorkspaceIcon } from './WorkspaceIcon'
import { useWorkspaceManager, type WorkspaceFiles } from './WorkspaceManagement'

type Props = {
  files: WorkspaceFiles
  open: boolean
  onOpenChange: (open: boolean) => void
  choose: (target: string) => void
}

function Caption({ item }: { item: WorkspaceFolder }) {
  return <span>{item.name}<small dir="rtl"><bdi dir="ltr">{item.displayPath}</bdi></small></span>
}

function WorkspaceMenu({ files, choose }: Pick<Props, 'files' | 'choose'>) {
  const { folders, current, available, missing, unavailable, update, remove, dialog, undo, error, busy } =
    useWorkspaceManager(files)
  const [managing, setManaging] = useState(false)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(-1)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const term = query.trim().toLowerCase()
  const results = available.filter(item => [item.root, item.displayPath].some(path => path.toLowerCase().includes(term)))

  useEffect(() => {
    if (!managing) input.current?.focus()
  }, [managing])

  useEffect(() => {
    if (index >= 0) list.current?.querySelectorAll('button')[index]?.scrollIntoView({ block: 'nearest' })
  }, [index])

  function group(title: string, items: WorkspaceFolder[], bulk = false) {
    if (!items.length) return null
    return <>
      <div className="workspace-group">
        <span>{title} <small>{items.length}</small></span>
        {bulk && items.length > 1 && <button disabled={busy} onClick={() => remove(items)}>全部移除</button>}
      </div>
      {items.map(item => <div className="workspace-invalid" key={item.root}>
        <button className="workspace-row" title={`重新定位 · ${item.root}`} aria-label={`重新定位 ${item.name}`}
          disabled={busy} onClick={() => update({ type: 'locate', root: item.root })}>
          <WorkspaceIcon item={item} /><Caption item={item} />
        </button>
        <button className="workspace-remove" title="仅从列表移除" aria-label={`移除 ${item.name}`}
          disabled={busy} onClick={() => remove([item])}>移除</button>
      </div>)}
    </>
  }

  return <Popover.Content className="workspace-menu" align="start" sideOffset={5} collisionPadding={12}
    aria-label={managing ? '管理工作区' : '切换工作区'}
    onInteractOutside={event => { if (dialog) event.preventDefault() }}
    onEscapeKeyDown={event => {
      if (managing) { event.preventDefault(); setManaging(false) }
    }}>
    {managing ? <>
      <div className="workspace-filter">
        <button autoFocus aria-label="返回工作区列表" onClick={() => setManaging(false)}><ArrowLeft /></button>管理工作区
      </div>
      <div className="workspace-options">
        {group('已失效', missing, true)}
        {group('暂时无法访问', unavailable)}
        {!missing.length && !unavailable.length && !undo && <p>没有失效工作区</p>}
      </div>
      {undo}
    </> : <>
      <div className="workspace-filter">
        <Search />
        <input ref={input} aria-label="搜索工作区" placeholder="搜索工作区…" value={query}
          onChange={e => { setQuery(e.target.value); setIndex(-1) }}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing || !results.length) return
            if (e.key === 'Enter') {
              e.preventDefault()
              if (index >= 0 || term) choose(results[Math.max(index, 0)].root)
            } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault()
              setIndex(e.key === 'ArrowDown' ? (index + 1) % results.length : index <= 0 ? results.length - 1 : index - 1)
            }
          }} />
        {query ? <button aria-label="清空搜索" onClick={() => {
          setQuery(''); setIndex(-1); input.current?.focus()
        }}><X /></button> : <kbd>Esc</kbd>}
      </div>
      {!!(missing.length || unavailable.length) && <div className="workspace-group">
        <span>可用工作区 <small>{available.length}</small></span>
        <button aria-label="管理工作区" onClick={() => {
          setIndex(-1); setManaging(true)
        }}>管理</button>
      </div>}
      <div className="workspace-options" ref={list} role="group" aria-label={`可用工作区，共 ${available.length} 个`}>
        {results.map((item, i) => <button className="workspace-row" key={item.root} title={item.root}
          aria-current={item.root === current} data-highlighted={index === i}
          onPointerMove={() => { if (index >= 0) setIndex(-1) }}
          onClick={() => choose(item.root)}>
          <WorkspaceIcon item={item} /><Caption item={item} />
          {item.root === current && <Check />}
        </button>)}
        {folders && !results.length && <p role="status">{term ? '没有匹配的工作区' : '暂无可用工作区'}</p>}
      </div>
      <div className="workspace-add">
        <button onClick={() => choose('browse')}><FolderPlus />添加工作区…</button>
      </div>
    </>}
    {error && <p role="alert">{error}</p>}
    {dialog}
  </Popover.Content>
}

export default function WorkspaceSwitcher({ files, open, onOpenChange, choose }: Props) {
  const { workspace } = files
  const shortcut = navigator.userAgent.includes('Macintosh') ? '⌘⇧K' : 'Ctrl+Shift+K'
  return <Popover.Root modal open={open} onOpenChange={onOpenChange}>
    <Popover.Trigger className="workspace-trigger" disabled={files.busy || files.saving || !window.sprig}
      title={`${workspace?.root ?? '切换工作区'} (${shortcut})`} aria-label={`切换工作区，当前为${workspace?.name ?? '未选择'}`}>
      {workspace ? <WorkspaceIcon item={workspace} /> : <Folder />}
      <span>{workspace?.name ?? '选择工作区'}</span>
      <ChevronsUpDown />
    </Popover.Trigger>
    <Popover.Portal>
      <WorkspaceMenu files={files} choose={choose} />
    </Popover.Portal>
  </Popover.Root>
}
