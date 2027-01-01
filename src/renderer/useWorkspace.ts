import { useEffect, useRef, useState } from 'react'
import type { Proposal } from '../ai'
import { importWorkspaceIcon } from './importWorkspaceIcon'
import { createReview, reviewText, type Decision, type Review } from './review'
import {
  remapPath, type DocumentFile, type Entry, type EntryAction, type ReplaceRequest, type Workspace,
  type WorkspaceAction, type WorkspaceUpdate
} from '../workspace'

type Draft = Pick<DocumentFile, 'title' | 'text'>
export type WorkspaceCommand = WorkspaceAction | { type: 'importIcon'; root: string; file: File }
type Tab = {
  id: number
  path: string
  draft: Draft
  saved: Draft
  mode: '编辑' | '源码' | '分屏'
  revision: number
  sourceOnly?: boolean
  reviews?: Review[]
  changes?: Proposal
  preview?: boolean
}
const createView = () => ({ expanded: new Set<string>(), scroll: new Map<number, number>() })
type Session = { tabs: Tab[]; active?: number; past: number[]; future: number[]; view: ReturnType<typeof createView> }

export function isDirty(tab: Tab) {
  return tab.draft.title !== tab.saved.title || tab.draft.text !== tab.saved.text
}

export function decideReview(tab: Tab, review: Review, decision: Decision, index?: number): Tab {
  if (!tab.reviews?.includes(review)) return tab
  const blocks = review.blocks.map((block, i) =>
    (index === undefined ? !block.decision : i === index) ? { ...block, decision } : block)
  const next = { ...review, blocks }
  const reviews = tab.reviews.map(r => r === review ? next : r)
  if (decision !== 'applied' && (index === undefined || review.blocks[index].decision !== 'applied'))
    return { ...tab, reviews }
  if (tab.draft.text !== reviewText(review)) return tab
  return { ...tab, reviews, draft: { ...tab.draft, text: reviewText(next) }, revision: tab.revision + 1 }
}

const conflict = '原文件已在外部修改或移除。已保留草稿，请先复制需要的内容。'

export function message(error: unknown) {
  const text = String(error).replace(/^.*?Error: (?:Error invoking remote method '[^']+': Error: )?/, '')
  if (text.includes('EEXIST')) return '同名文件或文件夹已经存在，请换一个名称。'
  if (text.includes('EACCES') || text.includes('EPERM')) return '没有访问权限，请检查文件或文件夹的权限。'
  if (text.includes('ENOENT')) return '文件或文件夹已被移动或删除。'
  return text
}

function contains(entries: Entry[], path: string): boolean {
  return entries.some(item => item.children
    ? path.startsWith(item.path + '/') && contains(item.children, path)
    : item.path === path)
}

export function useWorkspace() {
  const [workspace, setWorkspace] = useState<Workspace>()
  const sessions = useRef(new Map<string, Session>())
  const [view, setView] = useState(createView)
  const [tabs, setTabs] = useState<Tab[]>([])
  const nextId = useRef(0)
  const [active, setActive] = useState<number>()
  const [past, setPast] = useState<number[]>([])
  const [future, setFuture] = useState<number[]>([])
  // 关闭中间的标签后，历史记录里可能连续出现同一个文件。
  const back = past.findIndex(id => id !== active)
  const forward = future.findIndex(id => id !== active)
  const tab = tabs.find(item => item.id === active)
  const path = tab?.path ?? ''
  const draft = tab?.draft
  const preview = tab?.preview ? tab.reviews?.find(review => review.proposal === tab.changes) : undefined
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const dirty = !!tab && isDirty(tab)

  function patch(changes: Partial<Tab>, id = active) {
    setTabs(current => current.map(item => item.id === id ? { ...item, ...changes } : item))
  }

  // 切换时只缓存当前会话的编辑状态，不写入原文件。返回时重新核对磁盘版本。
  async function activate({ workspace: next, moved }: WorkspaceUpdate) {
    const cache = sessions.current
    const switching = next !== undefined && workspace?.root !== next?.root
    if (switching && workspace) cache.set(workspace.root, { tabs, active, past, future, view })
    if (moved) {
      const previous = cache.get(moved.from)
      if (previous) {
        cache.delete(moved.from)
        cache.set(moved.to, previous)
      }
    }
    if (next === undefined) return
    if (switching) {
      const session = next && cache.get(next.root)
      const restored = next && session
        ? session.tabs.filter(item => isDirty(item) || contains(next.entries, item.path))
        : []
      const selected = restored.find(item => item.id === session?.active) ?? restored.at(-1)
      if (selected) {
        try {
          const file = await window.sprig.read(selected.path)
          if (isDirty(selected)) {
            if (selected.saved.text !== file.text) setError(conflict)
          } else {
            restored[restored.indexOf(selected)] = { ...selected, draft: file, saved: file }
          }
        } catch (error) {
          setError(isDirty(selected) ? conflict : message(error))
        }
      }
      if (next) cache.delete(next.root)
      const valid = new Set(restored.map(item => item.id))
      setTabs(restored)
      setView(session?.view ?? createView())
      setActive(selected?.id)
      setPast(session?.past.filter(id => valid.has(id)) ?? [])
      setFuture(session?.future.filter(id => valid.has(id)) ?? [])
    }
    setWorkspace(next ?? undefined)
    if (next?.notice) setError(next.notice)
  }

  async function refresh(target?: string) {
    const next = await window.sprig.workspace(target)
    if (next) await activate({ workspace: next })
  }

  async function manage(command: WorkspaceCommand) {
    if (busy || saving) return false
    setBusy(true)
    try {
      const action: WorkspaceAction = command.type === 'importIcon'
        ? { type: 'icon', root: command.root, icon: await importWorkspaceIcon(command.file) }
        : command
      const change = await window.sprig.updateWorkspaces(action)
      if (!change) return false
      if (action.type === 'icon') {
        setWorkspace(current => current?.root === action.root ? { ...current, icon: action.icon } : current)
        return true
      }
      if (change.workspace !== undefined) setError('')
      await activate(change)
      return true
    } finally {
      setBusy(false)
    }
  }

  function moveChats(from: string, to: string | null) {
    const prefix = `chat:${workspace?.root}/`
    for (const key of Object.keys(localStorage)) {
      const moved = remapPath(key, prefix + from, to && prefix + to)
      if (key === moved) continue
      if (moved) localStorage.setItem(moved, localStorage.getItem(key)!)
      localStorage.removeItem(key)
    }
  }

  async function save() {
    if (!tab || !draft || busy || saving || !dirty) return
    setSaving(true)
    try {
      const next = await window.sprig.save(path, draft.title, draft.text, tab.saved.text)
      patch({ path: next, saved: draft })
      setError('')
      if (next !== path) {
        moveChats(path, next)
        await refresh()
      }
    } catch (error) {
      setError(message(error))
    } finally {
      setSaving(false)
    }
  }

  async function run<T>(action: () => Promise<T>) {
    if (busy || saving) return
    setBusy(true)
    setError('')
    try {
      return await action()
    } catch (error) {
      setError(message(error))
    } finally {
      setBusy(false)
    }
  }

  function replace(request: ReplaceRequest) {
    return run(async () => {
      const drafts = tabs.filter(isDirty).map((item): [string, string] => [item.path, item.draft.text])
      const result = await window.sprig.replace(workspace!.root, request, drafts, tabs.map(item => item.path))
      const updates = new Map(result.updates)
      setTabs(current => current.map(item => {
        const text = updates.get(item.path)
        if (text === undefined) return item
        const draft = { ...item.draft, text }
        return { ...item, draft, saved: isDirty(item) ? item.saved : draft, revision: item.revision + 1 }
      }))
      return { count: result.count, failed: result.failed }
    })
  }

  // 切换标签时同步主进程的当前文档，保留未保存的草稿。
  async function select(target: string, create = false) {
    const existing = !create && tabs.find(item => item.path === target)
    let file: DocumentFile
    try {
      file = create ? await window.sprig.create(target) : await window.sprig.read(target)
    } catch (error) {
      if (!existing || !isDirty(existing)) throw error
      setActive(existing.id)
      setError(conflict)
      return existing.id
    }
    if (existing) {
      if (isDirty(existing)) {
        if (existing.saved.text !== file.text) setError(conflict)
      } else {
        const revision = existing.revision + Number(existing.draft.text !== file.text)
        patch({ draft: file, saved: file, revision }, existing.id)
      }
      setActive(existing.id)
      return existing.id
    } else {
      const id = ++nextId.current
      setTabs(current => [...current, { id, path: file.path, draft: file, saved: file, mode: '编辑', revision: 0 }])
      setActive(id)
      return id
    }
  }

  function present(proposal: Proposal, id = active) {
    setTabs(current => current.map(item => {
      if (item.id !== id) return item
      const reviews = item.reviews ?? []
      const existing = reviews.some(review => review.proposal === proposal)
      if (!existing && item.path !== proposal.path) return item
      return { ...item, changes: proposal, preview: true, reviews: existing ? reviews : [...reviews, createReview(proposal)] }
    }))
  }

  function open(target: string, { create = false, step = 0, proposal }: {
    create?: boolean; step?: number; proposal?: Proposal
  } = {}) {
    if (!create && target === path) {
      if (proposal) present(proposal)
      else if (preview) patch({ preview: false })
      return tab?.id
    }
    return run(async () => {
      const id = await select(target, create)
      if (proposal) present(proposal, id)
      else patch({ preview: false }, id)
      setPast(step < 0 ? past.slice(back + 1) : tab ? [tab.id, ...past] : past)
      setFuture(step > 0 ? future.slice(forward + 1) : step < 0 && tab ? [tab.id, ...future] : [])
      if (create) await refresh()
      return id
    })
  }

  function decide(review: Review, decision: Decision, index?: number) {
    if (busy || saving) return
    setTabs(current => current.map(item =>
      item.id === active ? decideReview(item, review, decision, index) : item))
  }

  function remove(ids: number[]) {
    if (!ids.length) return
    for (const id of ids) view.scroll.delete(id)
    const keep = (id: number) => !ids.includes(id)
    setTabs(current => current.filter(item => keep(item.id)))
    setPast(current => current.filter(keep))
    setFuture(current => current.filter(keep))
    setActive(current => current && !keep(current) ? undefined : current)
  }

  function close(id: number) {
    if (busy || saving) return
    if (id !== active) return remove([id])
    return run(async () => {
      const index = tabs.findIndex(item => item.id === id)
      const next = tabs[index + 1] ?? tabs[index - 1]
      if (next) await select(next.path)
      remove([id])
    })
  }

  function navigate(step: number) {
    const id = step < 0 ? past[back] : future[forward]
    const target = tabs.find(item => item.id === id)
    if (target) return open(target.path, { step })
  }

  function editEntry(source: string, action: EntryAction) {
    return run(async () => {
      const target = await window.sprig.editEntry(source, action)
      moveChats(source, target)
      for (const path of [...view.expanded]) {
        const moved = remapPath(path, source, target)
        if (path === moved) continue
        view.expanded.delete(path)
        if (moved) view.expanded.add(moved)
      }
      const removed: number[] = []
      for (const item of tabs) {
        const next = remapPath(item.path, source, target)
        if (next === item.path) continue
        if (!next) {
          removed.push(item.id)
          continue
        }
        const title = next.split('/').pop()!.replace(/\.(md|markdown)$/i, '')
        const draft = item.draft.title === item.saved.title ? { ...item.draft, title } : item.draft
        patch({ path: next, draft, saved: { ...item.saved, title } }, item.id)
      }
      remove(removed)
      await refresh()
      return target
    })
  }

  useEffect(() => {
    if (window.sprig) void run(() => refresh())
    else setError('请在 Sprig 桌面应用中打开本地工作区。')
  }, [])

  useEffect(() => {
    if (!tab && tabs.length && !busy && !error) void open(tabs.at(-1)!.path)
  }, [tab, tabs, busy, error])

  useEffect(() => window.sprig?.onChange?.(change => {
    if (change.root !== workspace?.root) return
    setWorkspace(current => current?.root === change.root ? { ...current, entries: change.entries } : current)
    if (busy || saving) return
    remove(tabs.filter(item => item !== tab && !isDirty(item) && !contains(change.entries, item.path)).map(item => item.id))
    if (!tab || path !== change.path || change.text === undefined || change.text === tab.saved.text) return
    if (dirty) {
      setError(conflict)
      return
    }
    if (change.text === null) remove([tab.id])
    else {
      const saved = { ...tab.draft, text: change.text }
      patch({ draft: saved, saved, revision: tab.revision + 1 })
    }
  }), [workspace?.root, tabs, active, busy, saving, dirty])

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void save()
      }
    }
    function closing(event: BeforeUnloadEvent) {
      if (!tabs.some(isDirty) && ![...sessions.current.values()].some(session => session.tabs.some(isDirty))) return
      event.preventDefault()
      event.returnValue = false
    }
    window.addEventListener('keydown', shortcut)
    window.addEventListener('beforeunload', closing)
    return () => {
      window.removeEventListener('keydown', shortcut)
      window.removeEventListener('beforeunload', closing)
    }
  })

  function discard() {
    if (tab) void run(async () => {
      const file = await window.sprig.read(path)
      patch({ draft: file, saved: file, revision: tab.revision + 1 })
    })
  }

  return {
    workspace, view, tabs, tab, path, draft, dirty, busy, saving, error, open, close, editEntry, replace, save, discard,
    navigate, canBack: back >= 0, canForward: forward >= 0,
    setMode: (mode: Tab['mode'], sourceOnly = false) => patch({ mode, sourceOnly }),
    preview, present, decide,
    closeReview: (id: number) => patch({ preview: false, changes: undefined }, id),
    createFolder: (parent: string, name: string) => run(async () => {
      await window.sprig.createFolder(parent, name)
      await refresh()
    }),
    update: (changes: Partial<Draft>) => {
      if (!draft || busy) return
      patch({ draft: { ...draft, ...changes } })
      setError('')
    },
    dismiss: () => setError(''),
    hasDraft: (root: string) => (workspace?.root === root ? tabs : sessions.current.get(root)?.tabs)?.some(isDirty) ?? false,
    manage, choose: (target: string) => run(() => refresh(target))
  }
}
