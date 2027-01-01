import { useEffect, useState } from 'react'
import type { WorkspaceFolder } from '../workspace'
import { AlertDialog, AlertDialogContent } from './ui/alert-dialog'
import { message, type WorkspaceCommand, type useWorkspace } from './useWorkspace'

export type WorkspaceFiles = ReturnType<typeof useWorkspace>

// 设置和切换器共用同一套状态检查、确认和撤销行为。
export function useWorkspaceManager(files: WorkspaceFiles) {
  const [folders, setFolders] = useState<WorkspaceFolder[]>()
  const [error, setError] = useState('')
  const [removed, setRemoved] = useState(0)
  const [confirm, setConfirm] = useState<WorkspaceFolder[]>()
  const [version, setVersion] = useState(0)
  const current = files.workspace?.root
  const busy = files.busy || files.saving

  useEffect(() => {
    const refresh = () => setVersion(value => value + 1)
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [])

  useEffect(() => {
    if (!window.sprig || busy) return
    let cancelled = false
    window.sprig.listWorkspaces().then(items => {
      if (!cancelled) setFolders(items)
    }).catch(error => { if (!cancelled) setError(message(error)) })
    return () => { cancelled = true }
  }, [busy, version])

  async function update(action: WorkspaceCommand) {
    setError('')
    try {
      if (await files.manage(action)) {
        if (action.type === 'forget') setRemoved(1)
        else if (action.type === 'remove') setRemoved(action.roots.length)
        else if (action.type !== 'icon' && action.type !== 'importIcon') setRemoved(0)
      }
    } catch (error) {
      setError(message(error))
    } finally {
      setVersion(value => value + 1)
    }
  }

  function remove(items: WorkspaceFolder[]) {
    const [item] = items
    if (items.length > 1 || item.status === 'available' || item.root === current || files.hasDraft(item.root)) {
      setConfirm(items)
    } else void update({ type: 'remove', roots: [item.root] })
  }

  const undo = removed > 0 && <div className="workspace-undo" role="status">
    已从列表移除 {removed} 个工作区
    <button disabled={busy} onClick={() => update({ type: 'undo' })}>撤销</button>
  </div>

  const hasDraft = confirm?.some(item => files.hasDraft(item.root))
  const dialog = confirm && <AlertDialog open onOpenChange={() => setConfirm(undefined)}>
    <AlertDialogContent title={confirm.length > 1 ? `移除这 ${confirm.length} 个工作区？` : `移除「${confirm[0].name}」？`}
      description={confirm.map(item => item.displayPath).join('、') + ' 将从列表移除，本地文件不受影响。' +
        (hasDraft ? '未保存的草稿仅保留到退出应用，可撤销移除后继续编辑。' : '')}
      action="从列表移除" onConfirm={() => update(confirm[0].status === 'available'
        ? { type: 'forget', root: confirm[0].root }
        : { type: 'remove', roots: confirm.map(item => item.root) })} />
  </AlertDialog>

  return {
    folders, current, busy, update, remove, dialog, undo, error,
    available: folders?.filter(item => item.status === 'available') ?? [],
    missing: folders?.filter(item => item.status === 'missing') ?? [],
    unavailable: folders?.filter(item => item.status === 'unavailable') ?? []
  }
}
