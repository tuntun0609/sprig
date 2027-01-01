type IconStyle = { back: string; front: string; mark?: string }
type IconOption = IconStyle & { id: string; label: string; match?: RegExp }

const works = /作品|小说|文集|书籍|books?|novels?/i
const manuscript = { id: 'pen', label: '手稿', match: /草稿|手稿|初稿|正文|章节|draft|chapter/i, back: '#4986d3', front: '#74aaf0',
  mark: 'M4 20l4.8-1.1L21 6.7 17.3 3 5 15.3 4 20ZM14.2 6.2l3.7 3.7' }

export const folderIcons: IconOption[] = [
  { id: 'spark', label: '灵感', match: /灵感|想法|收集|idea|inbox/i, back: '#cb7a0c', front: '#edb044',
    mark: 'M10 2c.8 7.6 2.4 9.2 9 10-6.6.8-8.2 2.4-9 10-.8-7.6-2.4-9.2-9-10 6.6-.8 8.2-2.4 9-10ZM19 2v6M16 5h6' },
  { id: 'book', label: '作品', match: works, back: '#3676df', front: '#669ff8',
    mark: 'M12 6C9 4 5 3 2 4v14c3-1 7 0 10 2 3-2 7-3 10-2V4c-3-1-7 0-10 2Zm0 0v14' },
  manuscript,
  { id: 'user', label: '人物', match: /人物|角色|character|people/i, back: '#9063d8', front: '#ae8bed',
    mark: 'M16.2 7a4.2 4.2 0 1 1-8.4 0 4.2 4.2 0 1 1 8.4 0ZM4 21c0-4.1 3.3-6.5 8-6.5s8 2.4 8 6.5' },
  { id: 'leaf', label: '随笔', match: /随笔|日记|笔记|日志|日常|journal|diary|notes?/i, back: '#299575', front: '#56be9d',
    mark: 'M20.5 3C17 6.5 9 2.6 5 10c-3 6.2 2 11.8 8.3 9C21 15.7 20.5 8.2 20.5 3ZM3 22l12-12' },
  { id: 'stack', label: '资料', match: /参考|资料|素材|文献|文档|资源|reference|assets?|docs?/i, back: '#bd5c6c', front: '#e98a96',
    mark: 'M3 4v16M8 4v16M14 5l5 15M2 8h7' },
  { id: 'box', label: '归档', match: /归档|存档|旧稿|备份|archive|backup/i, back: '#79879b', front: '#98a7ba',
    mark: 'M2 4h20v5H2ZM4 9v11h16V9M10 13h4' },
  { id: 'folder', label: '普通', back: '#72829a', front: '#9aaec9' }
]

export function resolveFolderIcon(path: string, choice?: string): IconStyle {
  const selected = choice && folderIcons.find(icon => icon.id === choice)
  if (selected) return selected
  const parts = path.split('/')
  const name = parts.pop()!
  const matched = folderIcons.find(icon => icon.match?.test(name))
  if (matched) return matched
  if (works.test(parts.at(-1) ?? '')) return manuscript

  // 未识别的目录只用名称决定颜色，避免排序或筛选时变色。
  let hash = 0
  for (const char of name) hash = (hash * 31 + char.codePointAt(0)!) >>> 0
  const { back, front } = folderIcons[hash % folderIcons.length]
  return { back, front }
}

export function FolderIcon({ icon, open }: { icon: IconStyle; open?: boolean }) {
  return <svg className="folder-icon" viewBox="0 0 24 24" aria-hidden="true">
    <path fill={icon.back} d="M1.25 18V5.6A2.6 2.6 0 0 1 3.85 3h5.1c1.8 0 2.2 2.6 4 2.6h6.6a2.6 2.6 0 0 1 2.6 2.6V18Z" />
    {open && <rect x="3.5" y="7" width="17" height="9" rx="1.4" fill="white" opacity=".85" />}
    <path fill={icon.front} d={open
      ? 'M2 18.6l2.2-8A2 2 0 0 1 6.3 9h15.2a1.7 1.7 0 0 1 1.7 2.2l-2 7.6c-.3 1.2-1 2-2.5 2H4c-1.3 0-2.4-.8-2-2.2Z'
      : 'M1.25 7h21.5v11a2.8 2.8 0 0 1-2.8 2.8H4.05a2.8 2.8 0 0 1-2.8-2.8Z'} />
    {icon.mark && <path d={icon.mark} transform={open
      ? 'translate(12.6 14.9) skewX(-15) scale(.48 .41) translate(-12 -12)'
      : 'translate(6.3 8.1) scale(.48)'}
      stroke="white" fill="none" strokeWidth="3.1" strokeLinejoin="round" strokeLinecap="round" />}
  </svg>
}
