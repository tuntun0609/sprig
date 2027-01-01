import { Plus } from 'kubai-icons-react/line'
import type { WorkspaceFolder } from '../workspace'
import { WorkspaceIconPicker } from './WorkspaceIcon'
import { useWorkspaceManager, type WorkspaceFiles } from './WorkspaceManagement'

type Props = { files: WorkspaceFiles; onSwitch: (root: string) => void }

export default function WorkspaceSettings({ files, onSwitch }: Props) {
  const { folders, current, busy, available, missing, unavailable, update, remove, dialog, undo, error } =
    useWorkspaceManager(files)

  function group(items: WorkspaceFolder[], title?: string) {
    if (!items.length) return null
    return <>
      {title && <div className="workspace-settings-group">
        <h2>{title}</h2>
        {items[0].status === 'missing' && items.length > 1 && <button disabled={busy} className="workspace-remove"
          onClick={() => remove(items)}>全部移除</button>}
      </div>}
      <ul aria-label={title ?? '可用工作区'}>
        {items.map(item => <li key={item.root} aria-current={item.root === current}>
          <WorkspaceIconPicker item={item} disabled={busy}
            onImport={file => update({ type: 'importIcon', root: item.root, file })}
            onChoose={icon => update({ type: 'icon', root: item.root, icon })} />
          <div className="workspace-settings-info" title={item.root}>
            <div><span>{item.name}</span>{item.root === current && <small>当前</small>}</div>
            <span dir="rtl"><bdi dir="ltr">{item.displayPath}</bdi></span>
          </div>
          {item.status !== 'available'
            ? <button disabled={busy} onClick={() => update({ type: 'locate', root: item.root })}
                aria-label={`重新定位 ${item.name}`}>重新定位</button>
            : item.root !== current && <button disabled={busy} aria-label={`切换到 ${item.name}`}
                onClick={() => onSwitch(item.root)}>切换</button>}
          <button className="workspace-remove" disabled={busy} aria-label={`移除 ${item.name}`}
            onClick={() => remove([item])}>移除</button>
        </li>)}
      </ul>
    </>
  }

  return <section className="workspace-settings" id="settings-workspaces" role="tabpanel" aria-labelledby="tab-workspaces">
    <div className="workspace-settings-heading">
      <h1>工作区</h1>
      <button className="primary" disabled={busy || !window.sprig} onClick={() => update({ type: 'add' })}><Plus />添加工作区</button>
    </div>
    {group(available)}
    {group(missing, '已失效')}
    {group(unavailable, '暂时无法访问')}
    {folders?.length === 0 && <p>暂无工作区</p>}
    {error && <p role="alert">{error}</p>}
    {undo}
    {dialog}
  </section>
}
