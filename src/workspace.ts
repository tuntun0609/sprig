export type Entry = { name: string; path: string; children?: Entry[] }
export type EntryAction = { type: 'rename'; name: string } | { type: 'move'; folder: string } | { type: 'delete' }

export function remapPath(path: string, from: string, to: string | null) {
  if (path !== from && !path.startsWith(from + '/')) return path
  return to ? to + path.slice(from.length) : ''
}

type WorkspaceFolder = { root: string; name: string }
export type Workspace = WorkspaceFolder & { recent: WorkspaceFolder[]; entries: Entry[]; notice?: string }
export type DocumentFile = { path: string; title: string; text: string }
export type WorkspaceChange = { root: string; entries: Entry[]; path?: string; text?: string | null }
export type SearchOptions = { caseSensitive: boolean; wholeWord: boolean }
export type SearchMatch = { offset: number; line: number; before: string; text: string; after: string }
export type SearchGroup = { path: string; version: string; count: number; matches: SearchMatch[] }
export type SearchResults = {
  groups: SearchGroup[]
  count: number
  skipped: number
  limited: boolean
}
export type ReplaceRequest = {
  query: string
  options: SearchOptions
  replacement: string
  targets: Pick<SearchGroup, 'path' | 'version'>[]
  offset?: number
}
export type ReplaceResult = { count: number; failed: string[]; updates: [string, string][] }

export interface WorkspaceAPI {
  workspace: (target?: string) => Promise<Workspace | null>
  read: (path: string) => Promise<DocumentFile>
  search: (root: string, query: string, drafts: [string, string][], options: SearchOptions) => Promise<SearchResults>
  replace: (root: string, request: ReplaceRequest, drafts: [string, string][], open: string[]) => Promise<ReplaceResult>
  create: (folder: string) => Promise<DocumentFile>
  createFolder: (parent: string, name: string) => Promise<void>
  editEntry: (path: string, action: EntryAction) => Promise<string | null>
  save: (path: string, title: string, text: string, previous: string) => Promise<string>
  onChange: (listener: (change: WorkspaceChange) => void) => () => void
}

declare global {
  interface Window { sprig: WorkspaceAPI & { ai: import('./ai').AI } }
}
