import { contextBridge, ipcRenderer } from 'electron'
import type { AIEvent } from '../ai'
import type { WorkspaceChange } from '../workspace'

ipcRenderer.on('window-fullscreen', (_event, fullscreen: boolean) => {
  document.documentElement?.classList.toggle('fullscreen', fullscreen)
})

const sprig: Window['sprig'] = {
  ai: {
    status: () => ipcRenderer.invoke('ai:status'),
    models: () => ipcRenderer.invoke('ai:models'),
    sessions: (cursor, query) => ipcRenderer.invoke('ai:sessions', cursor, query),
    history: threadId => ipcRenderer.invoke('ai:history', threadId),
    deleteSession: threadId => ipcRenderer.invoke('ai:deleteSession', threadId),
    chat: (...args) => ipcRenderer.invoke('ai:chat', ...args),
    edit: (...args) => ipcRenderer.invoke('ai:edit', ...args),
    cancel: id => ipcRenderer.invoke('ai:cancel', id),
    onEvent(listener) {
      const receive = (_event: Electron.IpcRendererEvent, event: AIEvent) => listener(event)
      ipcRenderer.on('ai:event', receive)
      return () => { ipcRenderer.removeListener('ai:event', receive) }
    }
  },
  workspace: target => ipcRenderer.invoke('workspace', target),
  listWorkspaces: () => ipcRenderer.invoke('listWorkspaces'),
  updateWorkspaces: action => ipcRenderer.invoke('updateWorkspaces', action),
  read: path => ipcRenderer.invoke('read', path),
  search: (...args) => ipcRenderer.invoke('search', ...args),
  replace: (...args) => ipcRenderer.invoke('replace', ...args),
  create: folder => ipcRenderer.invoke('create', folder),
  createFolder: (parent, name) => ipcRenderer.invoke('createFolder', parent, name),
  editEntry: (path, action) => ipcRenderer.invoke('editEntry', path, action),
  save: (path, title, text, previous) => ipcRenderer.invoke('save', path, title, text, previous),
  onChange(listener) {
    const receive = (_event: Electron.IpcRendererEvent, change: WorkspaceChange) => listener(change)
    ipcRenderer.on('workspace-changed', receive)
    return () => { ipcRenderer.removeListener('workspace-changed', receive) }
  }
}

contextBridge.exposeInMainWorld('sprig', sprig)
