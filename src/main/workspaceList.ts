import { randomUUID } from 'node:crypto'
import { access, constants, mkdir, readFile, realpath, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, isAbsolute, sep } from 'node:path'
import {
  workspaceIconPrefix, workspaceIconSize, type Entry, type Workspace, type WorkspaceAction,
  type WorkspaceFolder, type WorkspaceUpdate
} from '../workspace'

const nameOf = (root: string) => basename(root) || root

// 只接受预设名或本地生成的小尺寸 PNG，不从配置中加载文件路径、远程地址或 SVG 标记。
function isIcon(value: unknown): value is string {
  if (typeof value !== 'string') return false
  if (/^[a-z-]{1,32}$/.test(value)) return true
  if (!value.startsWith(workspaceIconPrefix) || value.length > 65536) return false
  const png = Buffer.from(value.slice(workspaceIconPrefix.length), 'base64')
  return png.length >= 45 && png.toString('hex', 0, 16) === '89504e470d0a1a0a0000000d49484452' &&
    png.readUInt32BE(16) === workspaceIconSize && png.readUInt32BE(20) === workspaceIconSize &&
    png.subarray(-8, -4).toString('ascii') === 'IEND'
}

async function describe(root: string, icon?: string): Promise<WorkspaceFolder> {
  const home = homedir()
  const displayPath = root.startsWith(home + sep) ? '~' + root.slice(home.length) : root
  let status: WorkspaceFolder['status']
  try {
    if (await realpath(root) !== root || !(await stat(root)).isDirectory()) status = 'missing'
    else {
      await access(root, constants.R_OK | constants.X_OK)
      status = 'available'
    }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    status = code === 'ENOENT' || code === 'ENOTDIR' ? 'missing' : 'unavailable'
  }
  return { root, name: nameOf(root), displayPath, status, icon }
}

// 兼容旧版单个绝对路径和最近目录数组。当前项独立存储，切换不改变列表顺序。
async function readList(settings: string) {
  let value
  try {
    const text = await readFile(settings, 'utf8')
    value = isAbsolute(text) ? [text] : JSON.parse(text)
  } catch (error) {
    if (!(error instanceof SyntaxError) && (error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  const saved = Array.isArray(value) ? value : value?.roots
  const roots: string[] = Array.isArray(saved) ? [...new Set(saved.filter(p => typeof p === 'string' && isAbsolute(p)))] : []
  const current: string = roots.includes(value?.current) ? value.current : roots[0] ?? ''
  const icons = new Map<string, string>()
  for (const root of roots) {
    const icon = value?.icons?.[root]
    if (isIcon(icon)) icons.set(root, icon)
  }
  return { current, roots, icons, initialized: Array.isArray(saved) }
}

export function workspaceList(
  defaultDir: string, settings: string, scan: (path: string) => Promise<Entry[]>,
  activate: (root: string, entries: Entry[]) => void
) {
  let roots: string[] = []
  let icons = new Map<string, string>()
  let current = ''
  let loaded = false
  let removed: { root: string; index: number; icon?: string }[] = []

  async function commit(paths: string[], selected: string, choices = icons) {
    const temp = settings + '.' + randomUUID() + '.tmp'
    try {
      const data = { current: selected, roots: paths, icons: Object.fromEntries(choices) }
      await writeFile(temp, JSON.stringify(data), { flag: 'wx' })
      await rename(temp, settings)
    } catch (error) {
      await unlink(temp).catch(() => {})
      throw error
    }
    roots = paths
    current = selected
    icons = choices
  }

  // 新位置只能来自原生文件夹选择器。拒绝跟随被替换为符号链接的旧路径。
  async function open(path: string, trusted = false): Promise<Workspace> {
    const root = await realpath(path)
    if (!trusted && root !== path) throw new Error('工作区路径已变更，请重新选择文件夹。')
    return { root, name: nameOf(root), icon: icons.get(root), entries: await scan(root) }
  }

  async function firstAvailable(paths: string[]) {
    for (const path of paths) {
      const next = await open(path).catch(() => null)
      if (next) return next
    }
    return null
  }

  async function workspace(chosen?: string, fromDialog = false): Promise<Workspace | null> {
    let next: Workspace | null
    const saved = !loaded ? await readList(settings) : undefined
    if (saved) {
      roots = saved.roots
      current = saved.current
      icons = saved.icons
    }
    if (chosen && !fromDialog && !roots.includes(chosen)) throw new Error('请通过文件夹选择器打开新的工作区。')
    if (chosen) next = await open(chosen, fromDialog)
    else if (!saved) next = current ? await open(current) : null
    else if (!saved.initialized) {
      // 只在首次使用时创建默认目录。失效或已移除的工作区不能因重启被重新创建。
      await mkdir(defaultDir, { recursive: true })
      next = await open(defaultDir, true)
    } else {
      next = await firstAvailable(current ? [current, ...roots.filter(path => path !== current)] : roots)
      if (next && current && next.root !== current) next.notice = '上次的工作区无法访问，已打开「' + next.name + '」。'
    }
    if (next && current !== next.root) await commit(roots.includes(next.root) ? roots : [...roots, next.root], next.root)
    loaded = true
    if (!next) current = ''
    activate(current, next?.entries ?? [])
    return next
  }

  const listWorkspaces = () => Promise.all(roots.map(root => describe(root, icons.get(root))))

  // 写入成功后才切换文件监听、替换撤销记录，避免磁盘和界面状态不一致。
  async function applyList(paths: string[], choices: Map<string, string>, update: WorkspaceUpdate, undo: typeof removed = []) {
    const next = update.workspace
    if (next) next.icon = choices.get(next.root)
    await commit(paths, next === undefined ? current : next?.root ?? '', choices)
    removed = undo
    if (next !== undefined) activate(current, next?.entries ?? [])
    return update
  }

  async function updateWorkspaces(action: WorkspaceAction, selected?: string): Promise<WorkspaceUpdate> {
    if (!loaded) throw new Error('请先打开工作区。')
    const choices = new Map(icons)
    if (action.type === 'icon') {
      if (!roots.includes(action.root)) throw new Error('工作区已移除。')
      if (action.icon === undefined) choices.delete(action.root)
      else if (isIcon(action.icon)) choices.set(action.root, action.icon)
      else throw new Error('无效的工作区图标。')
      await commit(roots, current, choices)
      return {}
    }
    if (action.type === 'add') {
      if (!selected) throw new Error('请选择文件夹。')
      const root = await realpath(selected)
      if (roots.includes(root)) throw new Error('该文件夹已在工作区列表中。')
      if ((await describe(root)).status !== 'available') throw new Error('无法访问该文件夹。')
      return applyList([...roots, root], choices, current ? {} : { workspace: await open(root) })
    }
    if (action.type === 'undo') {
      if (!removed.length) throw new Error('没有可撤销的移除操作。')
      const paths = [...roots]
      for (const { root, index, icon } of removed) {
        if (paths.includes(root)) continue
        paths.splice(index, 0, root)
        if (icon) choices.set(root, icon)
      }
      return applyList(paths, choices, current ? {} : { workspace: await firstAvailable(paths) })
    }
    if (action.type !== 'locate' && action.type !== 'remove' && action.type !== 'forget') throw new Error('无效的工作区操作。')
    const targets = action.type === 'remove' ? action.roots : [action.root]
    if (!Array.isArray(targets) || !targets.length || !targets.every(path => roots.includes(path))) {
      throw new Error('工作区列表已变化，请重新打开。')
    }
    // 只有设置页的单项移除可以针对可用目录，失效项清理仍需复查。
    const checked = await Promise.all(targets.map(root => describe(root)))
    if (checked.some(item => action.type === 'forget' ? item.status !== 'available'
      : item.status === 'available' || (targets.length > 1 && item.status !== 'missing'))) {
      throw new Error('工作区状态已变化，请重试。')
    }

    if (action.type === 'locate') {
      if (!selected) throw new Error('请重新选择文件夹。')
      const next = await open(selected, true)
      if (roots.includes(next.root) && next.root !== action.root) throw new Error('该文件夹已在工作区列表中。')
      const paths = roots.map(path => path === action.root ? next.root : path)
      const icon = choices.get(action.root)
      choices.delete(action.root)
      if (icon) choices.set(next.root, icon)
      const update: WorkspaceUpdate = { moved: { from: action.root, to: next.root } }
      if (current === action.root || !current) update.workspace = next
      return applyList(paths, choices, update)
    }
    const paths = roots.filter(path => !targets.includes(path))
    for (const root of targets) choices.delete(root)
    const undo = roots.flatMap((root, index) =>
      targets.includes(root) ? [{ root, index, icon: icons.get(root) }] : [])
    const update = targets.includes(current) ? { workspace: await firstAvailable(paths) } : {}
    return applyList(paths, choices, update, undo)
  }
  return { workspace, listWorkspaces, updateWorkspaces }
}
