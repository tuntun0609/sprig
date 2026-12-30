import { Children, createContext, useContext, useMemo, type ReactNode } from 'react'
import { FileText } from 'kubai-icons-react/line'
import type { Entry, Workspace } from '../workspace'

function indexFiles({ root, entries }: Workspace) {
  const paths = new Set<string>()
  const names = new Map<string, string | undefined>()
  function collect(items: Entry[]) {
    for (const { path, name, children } of items) {
      if (children) collect(children)
      else {
        paths.add(path)
        names.set(name, names.has(name) ? undefined : path)
      }
    }
  }
  collect(entries)
  const prefix = root.replaceAll('\\', '/').replace(/\/$/, '') + '/'
  function resolve(reference: string) {
    let path = reference.trim()
    if (paths.has(path)) return path
    try { path = decodeURIComponent(path) } catch { return }
    path = path.replaceAll('\\', '/').replace(/^file:\/\/(?=\/)/i, '').replace(/^\.\//, '')
    if (path.startsWith(prefix)) path = path.slice(prefix.length)
    if (paths.has(path)) return path
    path = path.replace(/(\.(?:md|markdown))(?:[?#].*|:\d+(?::\d+)?)$/i, '$1')
    if (paths.has(path)) return path
    if (!path.includes('/')) return names.get(path)
  }
  return { paths: [...paths], resolve }
}

const ResolveFile = createContext<ReturnType<typeof indexFiles>['resolve']>(() => undefined)
export const OpenFile = createContext<(path: string) => void>(() => {})
export const WorkspacePaths = createContext<string[]>([])

// Markdown 链接里的行内代码只作为标签，不能再嵌套文件按钮。
export function LinkLabel({ children }: { children: ReactNode }) {
  return <ResolveFile value={noFile}>{children}</ResolveFile>
}
const noFile = () => undefined

export function ChatFiles({ workspace, open, children }: {
  workspace: Workspace
  open: (path: string) => void
  children: ReactNode
}) {
  const { paths, resolve } = useMemo(() => indexFiles(workspace), [workspace])
  return <WorkspacePaths value={paths}>
    <ResolveFile value={resolve}><OpenFile value={open}>{children}</OpenFile></ResolveFile>
  </WorkspacePaths>
}

// 路径用 JSON 字符串保存，空格、引号和同名文件都能在恢复历史时准确还原。
export function userText(text: string) {
  return text.split(/@("(?:[^"\\]|\\.)*")/g).map((part, i) => {
    if (i % 2 === 0) return part
    let path: string
    try { path = JSON.parse(part) } catch { return '@' + part }
    return <FileReference key={i} target={path} fallback={'@' + part} exact>@{path}</FileReference>
  })
}

export function FileReference({ target, children, fallback = children, exact }: {
  target: string
  children: ReactNode
  fallback?: ReactNode
  exact?: boolean
}) {
  const resolve = useContext(ResolveFile)
  const open = useContext(OpenFile)
  const path = resolve(target)
  if (!path || (exact && path !== target)) return fallback
  return <button className="chat-file" title={path} aria-label={`打开 ${path}`} onClick={event => {
    event.preventDefault()
    open(path)
  }}><FileText /><span>{children}</span></button>
}

// 兼容旧回复里直接写出的路径，跳过链接、代码块等已经解析的节点。
export function linkText(children: ReactNode) {
  return Children.map(children, child => {
    if (typeof child !== 'string' || !/\.m(?:d|arkdown)/i.test(child)) return child
    return child.split(/(?:^|(?<=[\s「『（《“"'：，、(]))([^\s「」『』（）《》“”"'：，、()]+?\.(?:md|markdown)(?::\d+)?)(?=$|[\s」』）》”"'，。、：；,;:!?)])/gi)
      .map((text, i) => i % 2 ? <FileReference key={i} target={text}>{text}</FileReference> : text)
  })
}
