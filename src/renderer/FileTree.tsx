import { useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { positionPopup } from './ui/position-popup'
import { ChevronRight, FilePlus, FileText, FolderPlus, Palette, Pencil, Trash } from 'kubai-icons-react/line'
import { FolderIcon, folderIcons, resolveFolderIcon } from './FolderIcon'
import { AlertDialog, AlertDialogContent } from './ui/alert-dialog'
import { remapPath, type Entry, type EntryAction } from '../workspace'

interface Props {
  entries: Entry[]
  expandedPaths: Set<string>
  active: string
  query: string
  busy: boolean
  open: (path: string, create?: boolean) => void
  createFolder: (parent: string, name: string) => void
  editEntry: (path: string, action: EntryAction) => Promise<string | null | undefined>
}

function filterTree(entries: Entry[], query: string): Entry[] {
  return entries.flatMap(item => {
    if (item.path.toLowerCase().includes(query)) return [item]
    if (!item.children) return []
    const children = filterTree(item.children, query)
    return children.length ? [{ ...item, children }] : []
  })
}

function navigateTree(e: KeyboardEvent<HTMLDivElement>) {
  const row = e.target
  if (!(row instanceof HTMLButtonElement) || !row.matches('.tree-toggle, .tree-item')) return
  if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return
  e.preventDefault()
  const expanded = row.getAttribute('aria-expanded')
  if (e.key === 'ArrowLeft') {
    if (expanded === 'true') row.click()
    else row.closest('.branch')?.previousElementSibling?.querySelector<HTMLButtonElement>('.tree-toggle')?.focus()
  } else if (e.key === 'ArrowRight') {
    if (expanded === 'false') row.click()
    else row.closest('.tree-folder')?.nextElementSibling?.querySelector<HTMLButtonElement>('.tree-toggle, button.tree-item')?.focus()
  } else {
    const rows = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('.tree-toggle, button.tree-item'))
    rows[rows.indexOf(row) + (e.key === 'ArrowDown' ? 1 : -1)]?.focus()
  }
}

function FileName({ name }: { name: string }) {
  const ext = name.match(/\.(?:md|markdown)$/i)?.[0]
  return ext ? <span>{name.slice(0, -ext.length)}<span className="tree-extension">{ext}</span></span> : <span>{name}</span>
}

function NameInput({ item, choice, finish }: { item?: Entry; choice?: string; finish: (name?: string) => void }) {
  return <div className="tree-item">
    {!item || item.children ? <FolderIcon icon={resolveFolderIcon(item?.path ?? '', item ? choice : 'folder')} /> : <FileText />}
    <input autoFocus aria-label={item ? '重命名' : '新建文件夹名称'} placeholder={item?.name || '文件夹名称'}
      defaultValue={item?.name} onFocus={e => {
        const name = e.currentTarget.value
        e.currentTarget.setSelectionRange(0, item?.children ? name.length : name.replace(/\.(md|markdown)$/i, '').length)
      }}
      onBlur={() => finish()}
      onKeyDown={e => {
        if (e.nativeEvent.isComposing) return
        if (e.key !== 'Enter' && e.key !== 'Escape') return
        e.preventDefault()
        const name = e.currentTarget.value.trim()
        if (e.key === 'Escape') finish()
        else if (name) finish(name)
      }} />
  </div>
}

type ExpandFolder = (create?: 'file' | 'folder') => void

export default function FileTree({ root, ...props }: Props & { root: string }) {
  const storageKey = 'folder-icons:' + root
  const [icons, setIcons] = useState<Map<string, string>>(() => {
    try { return new Map(JSON.parse(localStorage.getItem(storageKey) ?? '[]')) }
    catch { return new Map() }
  })
  const [menu, setMenu] = useState<{ path: string; expand?: ExpandFolder; x: number; y: number; picker?: boolean }>()
  const [deleting, setDeleting] = useState<{ path: string; folder: boolean }>()
  const [renaming, setRenaming] = useState('')
  const [target, setTarget] = useState<string>()
  const drag = useRef('')
  const menuRef = useRef<HTMLDivElement>(null)
  const menuTrigger = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (icons.size) localStorage.setItem(storageKey, JSON.stringify([...icons]))
    else localStorage.removeItem(storageKey)
  }, [icons, storageKey])

  async function editEntry(path: string, action: EntryAction) {
    const target = await props.editEntry(path, action)
    if (target !== undefined && icons.size) {
      setIcons(current => {
        const next = new Map<string, string>()
        for (const [key, value] of current) {
          const moved = remapPath(key, path, target)
          if (moved) next.set(moved, value)
        }
        return next
      })
    }
    return target
  }

  function showIcons(path: string, trigger: HTMLButtonElement) {
    menuTrigger.current = trigger
    const { left, bottom } = trigger.getBoundingClientRect()
    setMenu({ path, x: left, y: bottom, picker: true })
  }

  function chooseIcon(path: string, id?: string) {
    const next = new Map(icons)
    if (id) next.set(path, id)
    else next.delete(path)
    setIcons(next)
    setMenu(undefined)
    menuTrigger.current?.focus({ preventScroll: true })
  }

  useLayoutEffect(() => {
    if (!menu || !menuRef.current) return
    const point = { getBoundingClientRect: () => new DOMRect(menu.x, menu.y, 0, 0) }
    return positionPopup(point, menuRef.current, 0)
  }, [menu])

  function treeRow(path: string, expand?: ExpandFolder): HTMLAttributes<HTMLElement> {
    function canMove() {
      const from = drag.current
      return expand && from && !props.busy && path !== from && !path.startsWith(from + '/') &&
        path !== from.substring(0, from.lastIndexOf('/'))
    }
    return {
      draggable: !!path && !props.busy,
      onContextMenu(e) {
        if (e.defaultPrevented || e.target instanceof HTMLInputElement) return
        e.preventDefault()
        if (props.busy) return
        menuTrigger.current = e.currentTarget.matches('button') ? e.currentTarget : e.currentTarget.querySelector('.tree-toggle')
        setMenu({ path, expand, x: e.clientX, y: e.clientY })
      },
      onDragStart(e) {
        drag.current = path
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('application/x-sprig-entry', path)
      },
      onDragEnd() { drag.current = ''; setTarget(undefined) },
      onDragOver(e) {
        if (!canMove()) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        setTarget(path)
      },
      onDragLeave(e) {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setTarget(undefined)
      },
      onDrop(e) {
        e.preventDefault()
        setTarget(undefined)
        if (!canMove()) return
        expand?.()
        void editEntry(drag.current, { type: 'move', folder: path })
        drag.current = ''
      }
    }
  }

  return <>
    <TreeFolder {...props} name="文件" path="" icons={icons} showIcons={showIcons} editEntry={editEntry}
      treeRow={treeRow} target={target} renaming={renaming} finishRename={() => setRenaming('')} />
    {menu && createPortal(<div ref={menuRef} className="tree-menu" role="menu"
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setMenu(undefined) }}
      onKeyDown={e => {
        if (e.key === 'Escape') {
          e.preventDefault()
          setMenu(undefined)
          menuTrigger.current?.focus({ preventScroll: true })
        }
        const step = menu.picker
          ? ({ ArrowDown: 4, ArrowUp: -4, ArrowLeft: -1, ArrowRight: 1 } as Record<string, number>)[e.key]
          : e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
        if (!step) return
        e.preventDefault()
        const items = Array.from(e.currentTarget.querySelectorAll('button'))
        const i = items.indexOf(e.target as HTMLButtonElement)
        items[(i + step + items.length) % items.length].focus()
      }}>
      {menu.picker && <>
        <div className="tree-icons" role="group" aria-label="文件夹图标">
          {folderIcons.map(icon => <button key={icon.id} role="menuitemradio" title={icon.label}
            aria-checked={icons.get(menu.path) === icon.id} autoFocus={icons.get(menu.path) === icon.id}
            onClick={() => chooseIcon(menu.path, icon.id)}><FolderIcon icon={icon} /></button>)}
        </div>
        <button role="menuitemradio" aria-checked={!icons.has(menu.path)} autoFocus={!icons.has(menu.path)}
          onClick={() => chooseIcon(menu.path)}>
          <FolderIcon icon={resolveFolderIcon(menu.path)} />自动匹配
        </button>
      </>}
      {menu.expand && <>
        <button autoFocus role="menuitem" onClick={() => {
          setMenu(undefined)
          menu.expand?.('file')
        }}><FilePlus />新建文件</button>
        <button role="menuitem" onClick={() => {
          setMenu(undefined)
          menu.expand?.('folder')
        }}><FolderPlus />新建文件夹</button>
      </>}
      {menu.path && !menu.picker && <>
        {menu.expand && <button role="menuitem" onClick={() => setMenu({ ...menu, expand: undefined, picker: true })}>
          <Palette />更换图标
        </button>}
        <button autoFocus={!menu.expand} role="menuitem" onClick={() => {
          setMenu(undefined)
          setRenaming(menu.path)
        }}><Pencil />重命名</button>
        <button className="delete" role="menuitem" onClick={() => {
          setMenu(undefined)
          setDeleting({ path: menu.path, folder: !!menu.expand })
        }}><Trash />删除</button>
      </>}
    </div>, document.body)}
    {deleting && <AlertDialog open onOpenChange={() => setDeleting(undefined)}>
      <AlertDialogContent title={deleting.folder ? '将文件夹移到废纸篓？' : '将文件移到废纸篓？'}
        description={`「${deleting.path}」${deleting.folder ? '及其全部内容' : ''}将被移到废纸篓，未保存的修改将丢失。`}
        action="移到废纸篓" onConfirm={() => editEntry(deleting.path, { type: 'delete' })} />
    </AlertDialog>}
  </>
}

interface FolderProps extends Props {
  name: string
  path: string
  icons: Map<string, string>
  showIcons: (path: string, trigger: HTMLButtonElement) => void
  treeRow: (path: string, expand?: ExpandFolder) => HTMLAttributes<HTMLElement>
  target?: string
  renaming: string
  finishRename: () => void
}

function TreeFolder({ name, path, entries, ...props }: FolderProps) {
  const { active, query, busy, open, createFolder, treeRow, expandedPaths } = props
  const [expanded, setExpanded] = useState(!path || !!query || active.startsWith(path + '/') || expandedPaths.has(path))
  const [creating, setCreating] = useState(false)

  function toggle(value: boolean) {
    if (value) expandedPaths.add(path)
    else expandedPaths.delete(path)
    setExpanded(value)
  }

  function expand(create?: 'file' | 'folder') {
    toggle(true)
    if (create === 'file') open(path, true)
    if (create === 'folder') setCreating(true)
  }

  useEffect(() => {
    if (query || (active && (!path || active.startsWith(path + '/')))) setExpanded(true)
  }, [active, path, query])

  if (!path && query) entries = filterTree(entries, query)

  const row = treeRow(path, expand)
  const content = <>
    <div className="tree-folder" data-drop={props.target === path} {...row}>
      <button className="tree-toggle" title={path || name} aria-expanded={expanded}
        onClick={() => toggle(!expanded)}>
        <ChevronRight />
        {path && <FolderIcon icon={resolveFolderIcon(path, props.icons.get(path))} open={expanded} />}
        <span>{name}</span>
      </button>
      {path && <button title="更换图标" disabled={busy} aria-haspopup="menu"
        onClick={e => props.showIcons(path, e.currentTarget)}><Palette /></button>}
      <button title={path ? `在 ${name} 中新建文档` : '新建文档'} disabled={busy}
        onClick={() => expand('file')}><FilePlus /></button>
      <button title={path ? `在 ${name} 中新建文件夹` : '新建文件夹'} disabled={busy}
        onClick={() => expand('folder')}><FolderPlus /></button>
    </div>
    {expanded && <div className="branch">
      {creating && <NameInput finish={value => {
        setCreating(false)
        if (value) createFolder(path, value)
      }} />}
      {entries.map(item => props.renaming === item.path ? (
        <NameInput key={item.path} item={item} choice={props.icons.get(item.path)} finish={value => {
          props.finishRename()
          if (value && value !== item.name) props.editEntry(item.path, { type: 'rename', name: value })
        }} />
      ) : item.children ? (
        <TreeFolder key={item.path} name={item.name} path={item.path} entries={item.children} {...props} />
      ) : (
        <button className="tree-item" key={item.path} title={item.path} aria-current={item.path === active}
          {...treeRow(item.path)} onClick={() => open(item.path)}>
          <FileText /><FileName name={item.name} />
        </button>
      ))}
      {!entries.length && !creating && <p className="no-results">
        {query && !path ? '没有匹配的文件或文件夹' : '空文件夹'}
      </p>}
    </div>}
  </>
  return path ? <div className="tree-node">{content}</div>
    : <div className="tree-root" onKeyDown={navigateTree} onContextMenu={row.onContextMenu}>{content}</div>
}
