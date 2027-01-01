import { useRef, useState } from 'react'
import * as Popover from '@radix-ui/react-popover'
import { Image } from 'kubai-icons-react/line'
import { workspaceIconPrefix, type Workspace } from '../workspace'
import { FolderIcon, folderIcons, resolveFolderIcon } from './FolderIcon'

const extraIcons: typeof folderIcons = [
  { id: 'mountain', label: '山野', match: /山野|徒步|摄影|travel|photo/i, back: '#2766d8', front: '#5295f6',
    mark: 'M1.5 19 9.5 5 15 15l3-5 5 9ZM7 10l2.5 2 2.4-2' },
  { id: 'design', label: '设计', match: /设计|项目|方案|design|project/i, back: '#7954d7', front: '#a084ed',
    mark: 'M3 3h7v7H3ZM14 14h7v7h-7ZM3 14h7v7H3Zm14.5-12L22 6.5 17.5 11 13 6.5Z' },
  { id: 'reading', label: '阅读', match: /阅读|文学|reading/i, back: '#18856c', front: '#43ba99',
    mark: resolveFolderIcon('', 'book').mark },
  { id: 'star', label: '收藏', match: /收藏|favorites/i, back: '#ce5f3b', front: '#f58a63',
    mark: 'M12 2l3 6.4 7 1-5 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5-5 7-1Z' }
]
const choices = [...extraIcons, ...folderIcons]
type Item = Pick<Workspace, 'name' | 'icon'>

export function WorkspaceIcon({ item }: { item: Item }) {
  if (item.icon?.startsWith(workspaceIconPrefix)) {
    return <img className="folder-icon" src={item.icon} alt="" draggable={false} />
  }
  const icon = choices.find(option => option.id === item.icon)
    ?? extraIcons.find(option => option.match?.test(item.name))
    ?? resolveFolderIcon(item.name)
  return <FolderIcon icon={icon} />
}

type PickerProps = {
  item: Item
  disabled: boolean
  onChoose: (icon?: string) => void
  onImport: (file: File) => void
}

export function WorkspaceIconPicker({ item, disabled, onChoose, onImport }: PickerProps) {
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const custom = !!item.icon?.startsWith(workspaceIconPrefix)
  return <Popover.Root>
    <input ref={input} hidden type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif,image/avif,.ico"
      onChange={event => {
        const file = event.currentTarget.files?.[0]
        event.currentTarget.value = ''
        if (file) onImport(file)
      }} />
    <Popover.Trigger className="workspace-icon-trigger" aria-label={`更换 ${item.name} 的图标`}
      title="更换图标" disabled={disabled} data-dragging={dragging}
      onDragOver={event => {
        if (disabled || !event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={event => {
        event.preventDefault()
        setDragging(false)
        const file = event.dataTransfer.files[0]
        if (!disabled && file) onImport(file)
      }}>
      <WorkspaceIcon item={item} />
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content className="workspace-icon-menu" align="start" sideOffset={4} collisionPadding={8}
        aria-label="更换图标" onOpenAutoFocus={event => {
          event.preventDefault()
          const menu = event.target as HTMLElement
          menu.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus()
        }}
        onKeyDown={event => {
          const buttons = [...event.currentTarget.querySelectorAll('button')]
          const index = buttons.indexOf(event.target as HTMLButtonElement)
          const columns = index < choices.length ? 4 : 1
          const step = ({ ArrowUp: -columns, ArrowDown: columns, ArrowLeft: -1, ArrowRight: 1 } as Record<string, number>)[event.key]
          if (!step) return
          event.preventDefault()
          const last = index < choices.length ? choices.length : buttons.length - 1
          buttons[Math.max(0, Math.min(index + step, last))]?.focus()
        }}>
        <div className="tree-icons">
          {choices.map(icon => <Popover.Close key={icon.id} title={icon.label} aria-label={icon.label}
            aria-pressed={item.icon === icon.id} onClick={() => onChoose(icon.id)}>
            <FolderIcon icon={icon} />
          </Popover.Close>)}
        </div>
        <Popover.Close aria-pressed={custom} onClick={() => input.current?.click()}>
          {custom ? <WorkspaceIcon item={item} /> : <Image />}自定义图片…
        </Popover.Close>
        <Popover.Close aria-pressed={!item.icon} onClick={() => onChoose()}>
          <WorkspaceIcon item={{ name: item.name }} />自动匹配
        </Popover.Close>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>
}
