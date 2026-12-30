import { createHash, randomUUID } from 'node:crypto'
import { watch, type FSWatcher } from 'node:fs'
import { link, lstat, mkdir, readFile, readdir, realpath, rename, unlink, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, isAbsolute, join, posix, relative, sep } from 'node:path'
import { shell } from 'electron'
import {
  remapPath, type Entry, type EntryAction, type DocumentFile, type ReplaceRequest, type ReplaceResult,
  type SearchOptions, type SearchResults, type Workspace, type WorkspaceChange
} from '../workspace'

const markdown = /\.(md|markdown)$/i
const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT'

function searchPattern(query: string, options: SearchOptions) {
  const literal = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // 中文也算作词的一部分，避免用只识别英文等字符的 \b 判断边界。
  const word = String.raw`[\p{L}\p{M}\p{N}\p{Pc}\u200c\u200d]`
  const source = options.wholeWord ? `(?<!${word})${literal}(?!${word})` : literal
  return new RegExp(source, options.caseSensitive ? 'gu' : 'giu')
}

function versionOf(text: string) {
  return createHash('sha256').update(text).digest('hex')
}

async function writeText(file: string, text: string, previous: string, mode: number) {
  const temporary = join(dirname(file), '.' + randomUUID() + '.tmp')
  try {
    await writeFile(temporary, text, { flag: 'wx', mode })
    if (await readFile(file, 'utf8') !== previous) throw new Error('原文件已在外部修改。已保留草稿，请先复制需要的内容。')
    await rename(temporary, file)
  } catch (error) {
    await unlink(temporary).catch(() => {})
    throw error
  }
}

function validName(name: string) {
  return name && !name.startsWith('.') && name !== 'node_modules' && !/[/\\\0]/.test(name)
}

// 先创建硬链接再移除原文件，防止并发写入的同名文件被覆盖。
async function moveFile(source: string, target: string) {
  await link(source, target)
  try {
    await unlink(source)
  } catch (error) {
    await unlink(target).catch(() => {})
    throw error
  }
}

async function tree(root: string, parent = ''): Promise<Entry[]> {
  const entries: Entry[] = []
  for (const item of await readdir(join(root, parent), { withFileTypes: true })) {
    const name = item.name
    if (name.startsWith('.') || name === 'node_modules') continue
    const path = posix.join(parent, name)
    if (item.isDirectory()) {
      try {
        entries.push({ name, path, children: await tree(root, path) })
      } catch (error) {
        if (!['EACCES', 'EPERM', 'ENOENT'].includes((error as NodeJS.ErrnoException).code!)) throw error
      }
    } else if (item.isFile() && markdown.test(name)) {
      entries.push({ name, path })
    }
  }
  return entries.sort((a, b) => Number(!!b.children) - Number(!!a.children) ||
    a.name.localeCompare(b.name, 'zh-CN', { numeric: true }))
}

export function localWorkspace(defaultDir: string, settings: string, notify: (change: WorkspaceChange) => void) {
  let root = ''
  let recent: string[] = []
  let cachedEntries: Entry[] = []
  let active: DocumentFile | undefined
  let watcher: FSWatcher | undefined
  let timer: NodeJS.Timeout | undefined
  let revision = 0

  function dispose() {
    revision++
    clearTimeout(timer)
    watcher?.close()
    watcher = undefined
  }

  function listen() {
    try {
      watcher = watch(root, { recursive: true }, (_event, name) => {
        if (name?.split(sep).some(part => part.startsWith('.') || part === 'node_modules')) return
        schedule()
      })
      watcher.once('error', retry)
      // 补上首次扫描结束到监听启动之间发生的变动。
      schedule()
    } catch {
      retry()
    }
  }

  function retry() {
    dispose()
    timer = setTimeout(listen, 2000)
  }

  function schedule() {
    clearTimeout(timer)
    const id = ++revision
    timer = setTimeout(async () => {
      try {
        const entries = await tree(root)
        if (id !== revision) return
        const path = active?.path
        const change: WorkspaceChange = { root, entries, path }
        if (path) {
          try {
            change.text = await readText(path)
          } catch (error) {
            if (missing(error)) change.text = null
          }
        }
        if (id === revision) {
          cachedEntries = entries
          notify(change)
        }
      } catch {
        if (id === revision) retry()
      }
    }, 180)
  }

  async function workspace(chosen?: string, fromDialog = false): Promise<Workspace> {
    let notice = ''
    if (!root) {
      try {
        const saved = await readFile(settings, 'utf8')
        // 旧版只保存了上一次打开的绝对路径。
        const paths = isAbsolute(saved) ? [saved] : JSON.parse(saved)
        if (Array.isArray(paths)) recent = paths.filter(p => typeof p === 'string' && isAbsolute(p))
      } catch (error) {
        if (!missing(error) && !(error instanceof SyntaxError)) throw error
      }
    }
    if (chosen && !fromDialog && !recent.includes(chosen)) throw new Error('请通过文件夹选择器打开新的工作区。')
    let dir = chosen || root || recent[0] || defaultDir
    if (!chosen && dir === defaultDir) {
      await mkdir(defaultDir, { recursive: true })
    }

    let entries: Entry[]
    try {
      dir = await realpath(dir)
      if (chosen && !fromDialog && dir !== chosen) throw new Error('工作区路径已变更，请重新选择文件夹。')
      entries = await tree(dir)
    } catch (error) {
      if (root || chosen || dir === defaultDir) throw error
      notice = '上次的工作区无法访问，已打开默认工作区。'
      await mkdir(defaultDir, { recursive: true })
      dir = await realpath(defaultDir)
      entries = await tree(dir)
    }
    const paths = [dir, ...recent.filter(path => path !== dir)].slice(0, 5)
    if (chosen) await writeFile(settings, JSON.stringify(paths), 'utf8')
    recent = paths
    cachedEntries = entries
    if (dir !== root) {
      dispose()
      active = undefined
      root = dir
      listen()
    }
    const folder = (root: string) => ({ root, name: basename(root) || root })
    return { ...folder(root), recent: recent.map(folder), entries, notice }
  }

  // 只允许访问工作区内的真实路径，拒绝越界路径和符号链接。
  async function resolveEntry(path: string) {
    if (!root || isAbsolute(path)) throw new Error('无效的工作区路径')
    const file = join(root, path)
    const rel = relative(root, file)
    if (rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel) || await realpath(file) !== file) {
      throw new Error('路径不在工作区内')
    }
    return file
  }

  async function readText(path: string) {
    const file = await resolveEntry(path)
    if (!markdown.test(path) || !(await lstat(file)).isFile()) throw new Error('请选择 Markdown 文件')
    const bytes = await readFile(file)
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  }

  async function read(path: string) {
    active = { path, title: basename(path, extname(path)), text: await readText(path) }
    return active
  }

  // AI 和搜索只能读文件树里的文档，不能改变编辑器正在保存的 active。
  function documents(expectedRoot: string) {
    if (!root || root !== expectedRoot) throw new Error('工作区已切换，请重试。')
    function paths(items: Entry[]): string[] {
      return items.flatMap(item => item.children ? paths(item.children) : item.path)
    }
    const files = new Set(paths(cachedEntries))
    return {
      files,
      read(path: string) {
        if (root !== expectedRoot || !files.has(path)) throw new Error('文档不在当前工作区内')
        return readText(path)
      }
    }
  }

  let searchId = 0
  async function search(expectedRoot: string, query: string, drafts: [string, string][], options: SearchOptions) {
    const id = ++searchId
    const docs = documents(expectedRoot)
    const unsaved = new Map(drafts)
    const result: SearchResults = { groups: [], count: 0, skipped: 0, limited: false }
    if (!query) return result
    const pattern = searchPattern(query, options)
    for (const path of docs.files) {
      if (id !== searchId || root !== expectedRoot) break
      let content: string
      try {
        content = unsaved.get(path) ?? await docs.read(path)
      } catch {
        result.skipped++
        continue
      }
      const matches = []
      let count = 0
      let line = 1
      let newline = content.indexOf('\n')
      for (const match of content.matchAll(pattern)) {
        count++
        if (++result.count > 500) {
          result.limited = true
          continue
        }
        const offset = match.index!
        while (newline !== -1 && newline < offset) {
          line++
          newline = content.indexOf('\n', newline + 1)
        }
        const end = offset + match[0].length
        const before = content.slice(Math.max(0, offset - 30), offset).split('\n').pop()!.trimStart()
        const after = content.slice(end, end + 60).split('\n')[0].trimEnd()
        matches.push({ offset, line, before, text: match[0], after })
      }
      if (count) result.groups.push({ path, version: versionOf(content), count, matches })
    }
    return result
  }

  async function replace(expectedRoot: string, request: ReplaceRequest, drafts: [string, string][], open: string[]) {
    const docs = documents(expectedRoot)
    const { query, options, replacement, targets, offset } = request
    const unsaved = new Map(drafts)
    const result: ReplaceResult = { count: 0, failed: [], updates: [] }
    if (!query) return result
    const pattern = searchPattern(query, options)
    for (const { path, version } of targets) {
      try {
        const previous = unsaved.get(path) ?? await docs.read(path)
        if (versionOf(previous) !== version) {
          result.failed.push(path)
          continue
        }
        let count = 0
        const text = previous.replace(pattern, (word, index) => {
          if ((offset !== undefined && offset !== index) || word === replacement) return word
          count++
          return replacement
        })
        if (!count) continue
        // 已修改的标签只更新内存，保留用户原来的保存时机。
        if (!unsaved.has(path)) {
          const file = await resolveEntry(path)
          const info = await lstat(file)
          if (root !== expectedRoot || !info.isFile()) throw new Error('文件已变更')
          await writeText(file, text, previous, info.mode)
        }
        if (open.includes(path)) result.updates.push([path, text])
        result.count += count
      } catch {
        result.failed.push(path)
      }
    }
    return result
  }

  async function createFolder(parent: string, name: string) {
    name = name.trim()
    if (!validName(name)) throw new Error('请输入有效的文件夹名称')
    await mkdir(join(await resolveEntry(parent), name))
  }

  async function editEntry(path: string, action: EntryAction) {
    if (!path.split('/').every(validName)) throw new Error('无效的工作区路径')
    const source = await resolveEntry(path)
    const info = await lstat(source)
    if (!info.isDirectory() && !(info.isFile() && markdown.test(path))) throw new Error('无效的文件类型')

    let next: string | null = null
    if (action.type === 'delete') {
      await shell.trashItem(source)
    } else {
      const folder = action.type === 'move' ? action.folder : path.substring(0, path.lastIndexOf('/'))
      if (folder && !folder.split('/').every(validName)) throw new Error('无效的目标文件夹')
      if (folder === path || folder.startsWith(path + '/')) throw new Error('不能移入自身或其子文件夹')
      let name = action.type === 'rename' ? action.name.trim() : posix.basename(path)
      if (!validName(name)) throw new Error('请输入有效的名称')
      if (info.isFile() && !markdown.test(name)) name += extname(path)
      next = posix.join(folder, name)
      if (next === path) return path
      const target = join(await resolveEntry(folder), name)
      const existing = await lstat(target).catch(error => {
        if (!missing(error)) throw error
      })
      if (existing && (existing.isSymbolicLink() || await realpath(target) !== source)) {
        throw new Error('同名文件或文件夹已经存在，请换一个名称。')
      }
      if (info.isDirectory() || existing) await rename(source, target)
      else await moveFile(source, target)
    }
    if (active) {
      const updated = remapPath(active.path, path, next)
      if (!updated) active = undefined
      else {
        active.path = updated
        active.title = basename(updated, extname(updated))
      }
    }
    schedule()
    return next
  }

  async function create(folder: string) {
    const dir = await resolveEntry(folder)
    for (let n = 1; ; n++) {
      const title = n === 1 ? '未命名草稿' : '未命名草稿 ' + n
      const name = title + '.md'
      try {
        await writeFile(join(dir, name), '', { flag: 'wx' })
        active = { path: posix.join(folder, name), title, text: '' }
        return active
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      }
    }
  }

  async function save(path: string, title: string, text: string, previous: string) {
    if (!active || active.path !== path) throw new Error('无法访问原文件。已保留草稿，请先复制需要的内容。')
    const file = await resolveEntry(active.path)
    const info = await lstat(file)
    if (!info.isFile() || await readFile(file, 'utf8') !== previous) {
      throw new Error('原文件已在外部修改。已保留草稿，请先复制需要的内容。')
    }

    if (title !== active.title) {
      if (!title.trim() || title.startsWith('.') || /[/\\\0]/.test(title)) throw new Error('请输入有效的文档名称')
      const name = title + extname(file)
      const target = join(dirname(file), name)
      await moveFile(file, target)
      active.path = posix.join(posix.dirname(active.path), name)
      active.title = title
    }
    if (text !== previous) await writeText(join(root, active.path), text, previous, info.mode)
    return active.path
  }

  return { workspace, documents, read, search, replace, create, createFolder, editEntry, save, dispose }
}
