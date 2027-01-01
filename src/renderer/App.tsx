import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import WorkspaceSwitcher from './WorkspaceSwitcher'
import WorkspaceSettings from './WorkspaceSettings'
import {
  ArrowLeft, ArrowRight, Check, ChevronRight, Code, Columns2, Feather, FileDiff, FilePlus, Folder, FolderOpen,
  Monitor, Moon, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, PencilLine, Plus, Save, Search, Settings, Sun, X
} from 'kubai-icons-react/line'
import { WorkspaceIcon } from './WorkspaceIcon'
import icon from './icon.svg'
import Assistant from './Assistant'
import Changes, { ChangesContext } from './Changes'
import type { Proposal } from '../ai'
import { ChatFiles } from './ChatFiles'
import InlineEdit, { type SelectionTarget } from './InlineEdit'
import { useModels } from './ModelPicker'
import FileTree from './FileTree'
import WorkspaceSearch from './WorkspaceSearch'
import type { SearchMatch } from '../workspace'
import MarkdownEditor from './MarkdownEditor'
import { AlertDialog, AlertDialogContent, AlertDialogTrigger } from './ui/alert-dialog'
import { assistantVisible, panelPreference, type Panel } from './panels'
import { isDirty, useWorkspace } from './useWorkspace'

const ignore = () => {}
const wide = window.matchMedia('(min-width: 900px)')
type Drawer = 'files' | 'assistant'

function usePanelPreference(name: Panel) {
  const key = `panel:${name}`
  const [open, setOpen] = useState(() => panelPreference(name, localStorage.getItem(key)))
  return [open, (value: boolean) => {
    setOpen(value)
    localStorage.setItem(key, String(value))
  }] as const
}
const mac = navigator.userAgent.includes('Macintosh')
const modes = [
  { label: '编辑', icon: PencilLine },
  { label: '源码', icon: Code },
  { label: '分屏', icon: Columns2 }
] as const

const systemDark = window.matchMedia('(prefers-color-scheme: dark)')
const settingsTabs = [
  { id: 'appearance', label: '外观', icon: Sun },
  { id: 'workspaces', label: '工作区', icon: Folder }
] as const
const themes = [
  { value: 'light', label: '亮色', icon: Sun },
  { value: 'dark', label: '暗色', icon: Moon },
  { value: 'system', label: '跟随系统', icon: Monitor }
] as const

const palettes = [
  { value: 'blue', label: '晴蓝' },
  { value: 'pine', label: '松林' },
  { value: 'amber', label: '琥珀' },
  { value: 'iris', label: '鸢尾' },
  { value: 'rose', label: '玫瑰' },
  { value: 'graphite', label: '石墨' }
] as const

function Divider({ side }: { side: 'left' | 'right' }) {
  const left = side === 'left'
  return (
    <div className={`divider ${side}`} role="separator" aria-orientation="vertical"
      aria-label={left ? '调整工作区宽度' : '调整 AI 对话宽度'}
      onPointerDown={e => {
        if (e.button !== 0 || !e.isPrimary) return
        e.preventDefault()
        const handle = e.currentTarget
        const main = handle.parentElement!
        const layout = main.parentElement!
        const rect = main.getBoundingClientRect()
        const widths = { left: layout.querySelector<HTMLElement>('.files')!.offsetWidth, right: layout.querySelector<HTMLElement>('.assistant:not([hidden])')?.offsetWidth ?? 0 }
        const start = widths[side]
        const max = start + rect.width - parseFloat(getComputedStyle(main).minWidth)
        const startX = e.clientX
        const other = left ? 'right' : 'left'
        if (widths[other]) layout.style.setProperty(`--${other}-width`, `${widths[other]}px`)
        handle.setPointerCapture(e.pointerId)
        handle.onpointermove = event => {
          const width = start + (event.clientX - startX) * (left ? 1 : -1)
          layout.style.setProperty(`--${side}-width`, `${Math.max(0, Math.min(width, max))}px`)
        }
        handle.onlostpointercapture = () => { handle.onpointermove = null }
      }} />
  )
}

export default function App() {
  const files = useWorkspace()
  const { workspace, tabs, tab, path, draft, busy, dirty, saving, error, preview } = files
  const hasText = !!draft && /\S/.test(draft.text)
  const [query, setQuery] = useState('')
  const [reference, setReference] = useState<{ source?: number; target: string }>()
  const chatTab = !reference || (!busy && reference.target !== path) ? tab
    : reference.source == null ? undefined : tabs.find(t => t.id === reference.source) ?? tab
  const [leaving, setLeaving] = useState<number>()
  const [switching, setSwitching] = useState(false)
  const [selection, setSelection] = useState<SelectionTarget>()
  const [editing, setEditing] = useState<{ id: string; target: SelectionTarget }>()
  const [desktop, setDesktop] = useState(wide.matches)
  const [drawer, setDrawer] = useState<Drawer>()
  const [filesOpen, setFilesOpen] = usePanelPreference('files')
  const left = desktop ? filesOpen : drawer === 'files'
  const sidebarToggle = useRef<HTMLButtonElement>(null)
  const fileTrigger = useRef<HTMLButtonElement>(null)
  const searchTrigger = useRef<HTMLButtonElement>(null)
  const chatTrigger = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef<Drawer | 'search' | 'toggle' | null>(null)
  const [searching, setSearching] = useState(false)
  const [replacing, setReplacing] = useState(false)
  const [match, setMatch] = useState<SearchMatch>()
  const searchInput = useRef<HTMLInputElement>(null)
  const [settingsTab, setSettingsTab] = useState<typeof settingsTabs[number]['id']>()
  const settings = !!settingsTab
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem('theme')
    return themes.find(item => item.value === saved)?.value ?? 'system'
  })
  const [palette, setPalette] = useState(() => {
    const saved = localStorage.getItem('palette')
    return palettes.find(item => item.value === saved)?.value ?? 'graphite'
  })
  const [dark, setDark] = useState(systemDark.matches)
  const isDark = theme === 'system' ? dark : theme === 'dark'
  const nextTheme = isDark ? themes[0] : themes[1]
  const mode = tab?.mode
  const [normalPanel, setNormalPanel] = usePanelPreference('assistant')
  const [splitPanel, setSplitPanel] = usePanelPreference('splitAssistant')
  const right = !!workspace && !settings && assistantVisible({ desktop, drawer, mode, normalPanel, splitPanel })
  const models = useModels(!!workspace && (right || !!editing))
  const article = useRef<HTMLElement>(null)
  const progress = useRef<number | null>(null)
  const activeTab = useRef<HTMLDivElement>(null)

  // 窄窗的抽屉是临时状态，不能覆盖用户在桌面布局中的选择。
  function setLeft(open: boolean) {
    if (wide.matches) setFilesOpen(open)
    else setDrawer(open ? 'files' : undefined)
  }

  function setRight(open: boolean) {
    if (!wide.matches) setDrawer(open ? 'assistant' : undefined)
    else if (mode === '分屏') setSplitPanel(open)
    else setNormalPanel(open)
  }

  function showPanel(search: boolean) {
    setSearching(search)
    setLeft(true)
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (settings || event.isComposing || event.altKey || !event.shiftKey || !(event.metaKey || event.ctrlKey)) return
      const key = event.key.toLowerCase()
      if (document.querySelector('[role="alertdialog"]')) return
      if (key === 'k' && window.sprig && !busy && !saving) {
        event.preventDefault()
        event.stopPropagation()
        setLeft(true)
        setSwitching(value => !value)
        return
      }
      if (key !== 'f' && key !== 'e' && key !== 'h') return
      setSwitching(false)
      event.preventDefault()
      event.stopPropagation()
      showPanel(key !== 'e')
      if (key === 'h') setReplacing(true)
      if (key !== 'e') searchInput.current?.select()
    }
    window.addEventListener('keydown', shortcut, true)
    return () => window.removeEventListener('keydown', shortcut, true)
  }, [settings, mode, busy, saving])

  useEffect(() => {
    if (!left || settings) setSwitching(false)
  }, [left, settings])

  useEffect(() => {
    const update = () => setDark(systemDark.matches)
    systemDark.addEventListener('change', update)
    return () => systemDark.removeEventListener('change', update)
  }, [])

  useLayoutEffect(() => {
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light'
    localStorage.setItem('theme', theme)
  }, [theme, isDark])

  useLayoutEffect(() => {
    document.documentElement.dataset.palette = palette
    localStorage.setItem('palette', palette)
  }, [palette])

  useEffect(() => {
    if (!settings) return
    function back(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing || document.querySelector('[role=alertdialog], .workspace-icon-menu')) return
      event.preventDefault()
      setSettingsTab(undefined)
    }
    window.addEventListener('keydown', back, true)
    return () => window.removeEventListener('keydown', back, true)
  }, [settings])

  function editSelection() {
    if (!selection?.replace) return
    if (!wide.matches) setRight(false)
    setEditing({ id: crypto.randomUUID(), target: selection })
  }

  function scrollPane() {
    return article.current?.querySelector<HTMLElement>('.split-panes .cm-scroller') ?? article.current
  }

  function switchMode(next: typeof modes[number]['label']) {
    if (mode === next) return
    const body = scrollPane()
    if (body) progress.current = body.scrollTop / Math.max(1, body.scrollHeight - body.clientHeight)
    files.setMode(next)
  }

  useLayoutEffect(() => {
    const body = scrollPane()
    const id = tab?.id
    const ratio = progress.current
    progress.current = null
    if (settings || !body || !id) return
    const positions = files.view.scroll
    if (ratio !== null) body.scrollTop = ratio * (body.scrollHeight - body.clientHeight)
    else if (positions.has(id)) body.scrollTop = positions.get(id)!
    const remember = () => positions.set(id, body.scrollTop)
    body.addEventListener('scroll', remember)
    return () => body.removeEventListener('scroll', remember)
  }, [mode, tab?.id, files.view, !!preview, settings])

  useLayoutEffect(() => {
    const current = activeTab.current
    if (!current) return
    const reveal = () => current.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(current.parentElement!)
    return () => observer.disconnect()
  }, [path, tabs.length, preview?.proposal])

  useLayoutEffect(() => {
    setSelection(undefined)
    setEditing(undefined)
  }, [tab?.id, tab?.revision, mode, preview?.proposal])

  useEffect(() => {
    function resize() {
      setDesktop(wide.matches)
      if (wide.matches) setDrawer(undefined)
    }
    wide.addEventListener('change', resize)
    return () => wide.removeEventListener('change', resize)
  }, [])

  useLayoutEffect(() => {
    if (!drawer) {
      const from = returnFocus.current
      returnFocus.current = null
      if (from && !desktop && !settings) {
        const trigger = { assistant: chatTrigger, search: searchTrigger, files: fileTrigger, toggle: sidebarToggle }[from]
        trigger.current?.focus({ preventScroll: true })
      }
      return
    }
    if (drawer === 'assistant') returnFocus.current = 'assistant'
    else if (returnFocus.current !== 'toggle') returnFocus.current = searching ? 'search' : 'files'
    const panel = document.querySelector<HTMLElement>(`.workspace > .${drawer}:not([hidden])`)
    if (!panel?.contains(document.activeElement)) {
      const first = panel?.querySelector<HTMLElement>('input[type=search]') ??
        panel?.querySelector<HTMLElement>('header button:not([disabled])')
      first?.focus()
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented) return
      if (document.querySelector('[role="alertdialog"], [role="dialog"], .tree-menu, .file-suggestions')) return
      setDrawer(undefined)
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [drawer, searching, desktop, settings])

  useEffect(() => {
    setQuery('')
    setMatch(undefined)
    setReference(undefined)
  }, [workspace?.root])

  useEffect(() => {
    if (!busy && reference && reference.target !== path) setReference(undefined)
  }, [busy, path, reference])

  async function open(target: string, create = false, hit?: SearchMatch) {
    if (busy || saving) return
    setReference(undefined)
    if (create) setQuery('')
    if (!wide.matches) setLeft(false)
    const id = await files.open(target, { create })
    if (id && hit) setMatch(hit)
  }

  function openReference(target: string, proposal?: Proposal) {
    if (busy || saving) return
    // 点引用只切换正文，保留原对话，便于连续查看多篇文档。
    if (target !== path) setReference({ source: chatTab?.id, target })
    void files.open(target, { proposal })
    if (!wide.matches) {
      setDrawer(undefined)
    } else if (tabs.find(t => t.path === target)?.mode === '分屏') setSplitPanel(true)
    else setNormalPanel(true)
  }

  function chooseWorkspace(target: string) {
    setSwitching(false)
    if (target === workspace?.root) return
    void files.choose(target)
  }

  return (
    <ChangesContext value={{ files, view: openReference }}>
    {settings && <div className={mac ? 'settings-page mac' : 'settings-page'}>
      <nav aria-label="设置">
        <button autoFocus onClick={() => setSettingsTab(undefined)}><ArrowLeft trigger="auto" />返回编辑器</button>
        <div role="tablist" aria-label="设置分类" onKeyDown={event => {
          const step = ['ArrowDown', 'ArrowRight'].includes(event.key) ? 1 : ['ArrowUp', 'ArrowLeft'].includes(event.key) ? -1 : 0
          if (!step && event.key !== 'Home' && event.key !== 'End') return
          event.preventDefault()
          const buttons = [...event.currentTarget.querySelectorAll('button')]
          const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 :
            (buttons.indexOf(event.target as HTMLButtonElement) + step + buttons.length) % buttons.length
          buttons[index].focus()
          buttons[index].click()
        }}>
          {settingsTabs.map(({ id, label, icon: Icon }) => (
            <button key={id} role="tab" id={`tab-${id}`} aria-controls={`settings-${id}`}
              aria-selected={settingsTab === id} tabIndex={settingsTab === id ? 0 : -1} onClick={() => setSettingsTab(id)}>
              <Icon trigger="none" />{label}
            </button>
          ))}
        </div>
      </nav>
      <main aria-label="设置">
        {settingsTab === 'workspaces' && <WorkspaceSettings files={files} onSwitch={root => {
          setSettingsTab(undefined)
          chooseWorkspace(root)
        }} />}
        {settingsTab === 'appearance' && <section role="tabpanel" id="settings-appearance" aria-labelledby="tab-appearance">
          <h1>外观</h1>
          <h2>主题</h2>
          <div className="theme-options" role="group" aria-label="主题">
            {themes.map(({ value, label, icon: Icon }) => (
              <button key={value} aria-pressed={theme === value} onClick={() => setTheme(value)}>
                <div className={`theme-preview ${value}`} aria-hidden="true" />
                <Icon trigger="auto" />{label}{theme === value && <Check trigger="none" />}
              </button>
            ))}
          </div>
          <h2>配色</h2>
          <div className="palette-options" role="group" aria-label="配色">
            {palettes.map(({ value, label }) => (
              <button key={value} aria-pressed={palette === value} onClick={() => setPalette(value)}>
                <span className="palette-preview" data-palette={value} aria-hidden="true" />
                {label}{palette === value && <Check trigger="none" />}
              </button>
            ))}
          </div>
        </section>}
      </main>
    </div>}
    <div className={mac ? 'workspace mac' : 'workspace'} hidden={settings}>
      <header className="title-bar">
        <strong className="app-brand"><img src={icon} width={24} height={24} alt="" /><span>Sprig</span></strong>
        <button ref={sidebarToggle} title={left ? '收起工作区' : '展开工作区'} aria-expanded={left}
          aria-controls="workspace-files" disabled={drawer === 'assistant'} onClick={() => {
            if (!desktop && !left) returnFocus.current = 'toggle'
            setLeft(!left)
          }}>
          {left ? <PanelLeftClose /> : <PanelLeftOpen />}
        </button>
        <div className="tab-bar" inert={!!drawer}>
          <button title="后退" disabled={busy || !files.canBack} onClick={() => files.navigate(-1)}><ArrowLeft /></button>
          <button title="前进" disabled={busy || !files.canForward} onClick={() => files.navigate(1)}><ArrowRight /></button>
          <div className="tabs" role="tablist" aria-label="打开的文件"
            onWheel={e => { if (!e.deltaX && !e.shiftKey) e.currentTarget.scrollLeft += e.deltaY }}>
            {tabs.map(item => {
              const current = item === tab && !preview
              const unsaved = isDirty(item)
              const name = item.path.split('/').pop()
              const reviewing = item === tab && !!preview
              return <Fragment key={item.id}>
                <div className="file-tab" ref={current ? activeTab : null}>
                  <button role="tab" aria-selected={current} aria-controls={`document-${item.id}`} title={item.path}
                    onClick={() => open(item.path)}><span>{name}</span></button>
                  <button className="close-tab" title={`关闭 ${name}`} aria-label={`关闭 ${item.path}`}
                    data-dirty={unsaved} onClick={() => unsaved ? setLeaving(item.id) : files.close(item.id)}><X /></button>
                </div>
                {item.changes && <div className="file-tab" ref={reviewing ? activeTab : null}>
                  <button role="tab" aria-selected={reviewing} aria-controls={reviewing ? 'changes' : undefined}
                    title={`更改 · ${item.path}`} onClick={() => files.open(item.path, { proposal: item.changes })}>
                    <FileDiff /><span>更改 · {name}</span>
                  </button>
                  <button className="close-tab" title="关闭更改" data-dirty="false"
                    onClick={() => files.closeReview(item.id)}><X /></button>
                </div>}
              </Fragment>
            })}
          </div>
          <button title="新建文档" disabled={busy || !workspace} onClick={() => open('', true)}><Plus /></button>
          <button className="theme-toggle" title={`切换到${nextTheme.label}模式`} onClick={() => setTheme(nextTheme.value)}>
            <nextTheme.icon />
          </button>
        </div>
        <button ref={chatTrigger} title={right ? '收起 AI 对话' : '展开 AI 对话'} aria-expanded={right}
          disabled={!workspace || drawer === 'files'} onClick={() => setRight(!right)}>
          {right ? <PanelRightClose /> : <PanelRightOpen />}
        </button>
      </header>
      <nav className="activity-bar" aria-label="侧栏" inert={!!drawer}>
        <button ref={fileTrigger} aria-expanded={left && !searching} title={mac ? '文件夹 (⌘⇧E)' : '文件夹 (Ctrl+Shift+E)'} aria-label="文件夹"
          aria-pressed={left && !searching} onClick={() => left && !searching ? setLeft(false) : showPanel(false)}>
          <Folder />
        </button>
        <button ref={searchTrigger} aria-expanded={left && searching} title={mac ? '全局搜索 (⌘⇧F)' : '全局搜索 (Ctrl+Shift+F)'} aria-label="全局搜索"
          aria-pressed={left && searching} onClick={() => left && searching ? setLeft(false) : showPanel(true)}>
          <Search />
        </button>
        <button title="设置" aria-label="设置" onClick={() => {
          setSettingsTab('appearance')
          if (!wide.matches) setLeft(false)
        }}><Settings /></button>
      </nav>
      <aside id="workspace-files" className="files" aria-label={searching ? '全局搜索' : '工作区文件'} hidden={!left}>
        <WorkspaceSwitcher files={files} open={switching && left && !settings} onOpenChange={setSwitching}
          choose={chooseWorkspace} />
        <WorkspaceSearch key={workspace?.root} files={files} visible={!!workspace && left && searching} input={searchInput}
          replacing={replacing} setReplacing={setReplacing}
          open={(target, hit) => open(target, false, hit)} />
        {workspace && !searching && <label className="search">
          <Search size={16} />
          <input type="search" aria-label="搜索文件" placeholder="搜索文件" value={query}
            onChange={e => setQuery(e.target.value)} />
        </label>}
        <nav aria-label="工作区文件树" hidden={searching}>
          {workspace && <FileTree key={workspace.root} root={workspace.root} entries={workspace.entries} expandedPaths={files.view.expanded}
            active={path} query={query.trim().toLowerCase()} busy={busy} open={open} editEntry={files.editEntry}
            createFolder={(parent, name) => {
              setQuery('')
              void files.createFolder(parent, name)
            }} />}
        </nav>
      </aside>
      <main inert={!!drawer}>
        {left && <Divider side="left" />}
        {right && <Divider side="right" />}
        {tab && !preview && <div className="markdown-toolbar" role="toolbar" aria-label="Markdown 工具栏">
          <div className="document-path">
            <Folder size={16} />
            <span title={path}>{path.split('/').at(-2) ?? workspace?.name}</span>
            <ChevronRight size={12} />
            <input aria-label="文档名称" title={path} placeholder="未命名草稿" readOnly={busy}
              value={tab.draft.title} onChange={e => files.update({ title: e.target.value })}
              onKeyDown={e => {
                if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
                e.preventDefault()
                article.current?.querySelector<HTMLElement>('[contenteditable=true]')?.focus()
              }} />
          </div>
          {selection?.replace && <button className="ai-edit" title="AI 修改选区" onClick={editSelection}>
            <Feather />改写
          </button>}
          <button className="save" title="保存到原文件" disabled={busy || saving || !dirty} onClick={files.save}><Save /></button>
          <div className="modes view-modes" role="group" aria-label="Markdown 视图">
            {modes.map(({ label, icon: Icon }) => (
              <button key={label} title={label} aria-label={label} aria-pressed={mode === label}
                onClick={() => switchMode(label)}><Icon /><span>{label}</span></button>
            ))}
          </div>
        </div>}
        {error && <div className="notice" role="alert">
          <p>{error}</p>
          {dirty ? <AlertDialog>
            <AlertDialogTrigger disabled={busy || saving}>放弃修改</AlertDialogTrigger>
            <AlertDialogContent title="放弃未保存的修改？" description={`将重新载入「${path}」，此操作无法撤销。`}
              action="放弃修改" onConfirm={files.discard} />
          </AlertDialog> : <button title="关闭提示" onClick={files.dismiss}><X /></button>}
        </div>}
        {tabs.map(item => {
          const current = item === tab && !preview
          return <article key={item.id} id={`document-${item.id}`} role="tabpanel" aria-label={item.path}
            ref={current ? article : null} hidden={!current} className={item.mode === '分屏' ? 'split' : undefined}>
            {item.sourceOnly && <p className="source-hint" role="status">为保留原文格式，已切换到源码模式。</p>}
            <MarkdownEditor key={item.revision} mode={item.mode} busy={busy || !current} text={item.draft.text}
              match={current ? match : undefined} onReveal={found => found ? setMatch(undefined) : files.setMode('源码')}
              onChange={current ? text => files.update({ text }) : ignore} onSelect={current ? setSelection : ignore}
              onUnsupported={() => files.setMode('源码', true)} onEdit={editSelection} />
          </article>
        })}
        {preview && <Changes key={`${tab?.id}-${tab?.reviews?.indexOf(preview)}`} review={preview} />}
        {draft ? (
          <footer>
            <span role="status">{saving ? '保存中…' : dirty ? '未保存' : null}</span>
            <span>{Array.from(draft.text).length} 字符</span>
          </footer>
        ) : (
          <div className="empty">
            {workspace ? <WorkspaceIcon item={workspace} /> : <img src={icon} width={40} height={40} alt="" />}
            <h2 title={workspace?.root}>{workspace?.name ?? (busy ? '正在打开工作区…' : '未打开工作区')}</h2>
            <div className="empty-actions">
              {workspace && <button className="primary" disabled={busy} onClick={() => open('', true)}>
                <FilePlus />新建文档
              </button>}
              <button className={workspace ? undefined : 'primary'} disabled={busy || saving || !window.sprig}
                onClick={() => chooseWorkspace('browse')}><FolderOpen />打开文件夹…</button>
            </div>
          </div>
        )}
      </main>
      {leaving !== undefined && <AlertDialog open onOpenChange={() => setLeaving(undefined)}>
        <AlertDialogContent title="关闭文档？"
          description={`「${tabs.find(item => item.id === leaving)?.path}」中未保存的修改将丢失。`}
          action="放弃修改并关闭" onConfirm={() => files.close(leaving)} />
      </AlertDialog>}
      {drawer && <button className="backdrop" tabIndex={-1} aria-label="关闭侧栏" onClick={() => setDrawer(undefined)} />}
      {workspace && <ChatFiles workspace={workspace} open={openReference}>
        {[undefined, ...tabs].map(item =>
          <Assistant models={models} key={item?.id ?? workspace.root} visible={right && item === chatTab}
            documentKey={`chat:${workspace.root}/${item?.path ?? ''}`} currentPath={path} hasText={hasText}
            context={() => ({
              root: workspace.root,
              current: tab && { ...tab.draft, path: tab.path },
              drafts: tabs.filter(t => t !== tab && isDirty(t)).map(t => ({ ...t.draft, path: t.path }))
            })}
            present={files.present} selection={item === chatTab ? selection : undefined}
            edit={item === chatTab && selection?.replace ? editSelection : undefined} />)}
      </ChatFiles>}
      {editing && <InlineEdit models={models} key={editing.id} {...editing} close={() => setEditing(undefined)} />}
    </div>
    </ChangesContext>
  )
}
