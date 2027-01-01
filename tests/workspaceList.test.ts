import { afterEach, expect, test } from 'bun:test'
import { mkdtemp, mkdir, readFile, readdir, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { workspaceList } from '../src/main/workspaceList'

let temp = ''
afterEach(async () => {
  if (temp) await rm(temp, { recursive: true, force: true })
})

async function setup() {
  temp = await realpath(await mkdtemp(join(tmpdir(), 'sprig-workspaces-')))
  const settings = join(temp, 'workspace.txt')
  const paths = ['默认', '甲/同名', '乙/同名', '阅读笔记', '产品设计', '山野手记', '日记'].map((name) =>
    join(temp, name)
  )
  await Promise.all(paths.map((path) => mkdir(path, { recursive: true })))
  let active = ''
  const start = () =>
    workspaceList(
      paths[0],
      settings,
      async (path) => {
        await readdir(path)
        return []
      },
      (path) => {
        active = path
      }
    )
  return { settings, paths, start, active: () => active }
}

test('兼容旧路径，超过五个工作区，切换与重启保持顺序和当前项', async () => {
  const { settings, paths, start } = await setup()
  await writeFile(settings, paths[0])
  const api = start()
  expect((await api.workspace())?.root).toBe(paths[0])
  await expect(api.workspace(paths[1])).rejects.toThrow('文件夹选择器')
  for (const path of paths.slice(1)) await api.workspace(path, true)
  await api.workspace(paths[2], true)
  await api.workspace(paths[1])
  const next = start()
  expect((await next.workspace())?.root).toBe(paths[1])
  expect((await next.listWorkspaces()).map((folder) => folder.root)).toEqual(paths)
})

test('旧列表去重，失效的上次目录回退到可用项，清理与撤销都不触及文件', async () => {
  const {
    settings,
    paths: [a, b, c],
    start,
    active
  } = await setup()
  await rename(a, a + '-moved')
  await writeFile(join(a + '-moved', '原文.md'), '原文')
  await writeFile(settings, JSON.stringify([a, b, b, c, 'relative', false]))
  const api = start()
  expect((await api.workspace())?.root).toBe(b)
  expect((await api.listWorkspaces()).map((w) => w.status)).toEqual(['missing', 'available', 'available'])
  await expect(api.updateWorkspaces({ type: 'remove', roots: [a, c] })).rejects.toThrow('状态已变化')
  await expect(api.updateWorkspaces({ type: 'remove', roots: [temp] })).rejects.toThrow('列表已变化')
  await api.updateWorkspaces({ type: 'remove', roots: [a] })
  expect(active()).toBe(b)
  expect(JSON.parse(await readFile(settings, 'utf8')).roots).toEqual([b, c])
  await api.updateWorkspaces({ type: 'undo' })
  expect((await api.listWorkspaces()).map((w) => w.root)).toEqual([a, b, c])
  expect(await readFile(join(a + '-moved', '原文.md'), 'utf8')).toBe('原文')
  await expect(api.updateWorkspaces({ type: 'locate', root: a }, c)).rejects.toThrow('已在工作区列表')
  await api.updateWorkspaces({ type: 'locate', root: a }, a + '-moved')
  expect(active()).toBe(b)
  expect((await api.listWorkspaces()).map((w) => w.root)).toEqual([a + '-moved', b, c])
})

test('失效路径不会跟随替换的符号链接，重新出现时不能被误删', async () => {
  const {
    paths: [a, b, c],
    start,
    active
  } = await setup()
  const api = start()
  await api.workspace()
  await api.workspace(b, true)
  await rename(a, a + '-old')
  await symlink(c, a, 'dir')
  expect((await api.listWorkspaces())[0].status).toBe('missing')
  await expect(api.workspace(a)).rejects.toThrow('路径已变更')
  expect(active()).toBe(b)
  await rm(a)
  await rename(a + '-old', a)
  await expect(api.updateWorkspaces({ type: 'remove', roots: [a] })).rejects.toThrow('状态已变化')
})

test('批量移除失效项会切换当前目录，清空列表后仍能添加，重启不恢复旧记录', async () => {
  const {
    paths: [a, b, c],
    start,
    active
  } = await setup()
  const api = start()
  await api.workspace()
  await api.workspace(b, true)
  await api.workspace(c, true)
  await rename(b, b + '-old')
  await rename(c, c + '-old')
  const change = await api.updateWorkspaces({ type: 'remove', roots: [b, c] })
  expect(change.workspace?.root).toBe(a)
  expect(active()).toBe(a)
  await rename(a, a + '-old')
  expect((await api.updateWorkspaces({ type: 'remove', roots: [a] })).workspace).toBeNull()
  expect(active()).toBe('')
  expect(await api.listWorkspaces()).toEqual([])
  const empty = start()
  expect(await empty.workspace()).toBeNull()
  expect(await empty.listWorkspaces()).toEqual([])
  await expect(readdir(a)).rejects.toThrow()
  await empty.workspace(c + '-old', true)
  const next = start()
  expect((await next.workspace())?.root).toBe(c + '-old')
  expect((await next.listWorkspaces()).length).toBe(1)
})

test('启动时全部目录失效，仍可重新定位并打开，不会重建旧目录', async () => {
  const {
    settings,
    paths: [a],
    start,
    active
  } = await setup()
  await writeFile(settings, a)
  await rename(a, a + '-moved')
  const api = start()
  expect(await api.workspace()).toBeNull()
  expect((await api.listWorkspaces())[0].status).toBe('missing')
  await api.updateWorkspaces({ type: 'locate', root: a }, a + '-moved')
  expect(active()).toBe(a + '-moved')
  expect((await start().workspace())?.root).toBe(a + '-moved')
})

test('设置里添加工作区不打断当前文稿，同名工作区的图标独立保存并随重新定位迁移', async () => {
  const { start, paths: [a, b, c], active } = await setup()
  const api = start()
  await api.workspace()
  await api.updateWorkspaces({ type: 'add' }, b)
  await api.updateWorkspaces({ type: 'add' }, c)
  expect(active()).toBe(a)
  await expect(api.updateWorkspaces({ type: 'add' }, b)).rejects.toThrow('已在工作区列表')
  await expect(api.updateWorkspaces({ type: 'icon', root: temp, icon: 'leaf' })).rejects.toThrow('已移除')
  await expect(api.updateWorkspaces({ type: 'icon', root: b, icon: '../bad' })).rejects.toThrow('无效')
  await api.updateWorkspaces({ type: 'icon', root: b, icon: 'leaf' })
  await api.updateWorkspaces({ type: 'icon', root: c, icon: 'design' })
  expect((await api.workspace(c))?.icon).toBe('design')
  const restored = start()
  expect((await restored.workspace())?.icon).toBe('design')
  expect((await restored.listWorkspaces()).map(item => item.icon)).toEqual([undefined, 'leaf', 'design'])
  await rename(c, c + '-new')
  const result = await restored.updateWorkspaces({ type: 'locate', root: c }, c + '-new')
  expect(result.workspace?.icon).toBe('design')
  await restored.updateWorkspaces({ type: 'icon', root: c + '-new' })
  expect((await start().workspace())?.icon).toBeUndefined()
})

test('移除可用工作区只更新列表，撤销可恢复原顺序和图标', async () => {
  const { start, paths: [a, b], active, settings } = await setup()
  const api = start()
  await api.workspace()
  await api.updateWorkspaces({ type: 'add' }, b)
  await api.updateWorkspaces({ type: 'icon', root: a, icon: 'mountain' })
  await writeFile(join(a, '文稿.md'), '保留在本地')
  await expect(api.updateWorkspaces({ type: 'remove', roots: [a] })).rejects.toThrow('状态已变化')
  await expect(api.updateWorkspaces({ type: 'forget', root: temp })).rejects.toThrow('列表已变化')
  const result = await api.updateWorkspaces({ type: 'forget', root: a })
  expect(result.workspace?.root).toBe(b)
  expect(active()).toBe(b)
  expect(await readFile(join(a, '文稿.md'), 'utf8')).toBe('保留在本地')
  expect(JSON.parse(await readFile(settings, 'utf8')).icons).toEqual({})
  await api.updateWorkspaces({ type: 'undo' })
  expect((await api.listWorkspaces()).map(item => [item.root, item.icon])).toEqual([[a, 'mountain'], [b, undefined]])
  expect(active()).toBe(b)
  expect((await api.updateWorkspaces({ type: 'forget', root: a })).workspace).toBeUndefined()
  expect((await api.updateWorkspaces({ type: 'forget', root: b })).workspace).toBeNull()
  expect(active()).toBe('')
  expect((await api.updateWorkspaces({ type: 'undo' })).workspace?.root).toBe(b)
  await api.updateWorkspaces({ type: 'forget', root: b })
  expect((await api.updateWorkspaces({ type: 'add' }, a)).workspace?.root).toBe(a)
})

test('自定义图标随配置重启、撤销和重新定位保留，不接受原始路径、外链或 SVG', async () => {
  const { start, paths: [root] } = await setup()
  // 96 × 96 单色 PNG
  const icon = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABgAQAAAADK40qVAAAAEklEQVR4nGNgGAWjYBSMguEJAATgAAEC/x7WAAAAAElFTkSuQmCC'
  const api = start()
  await api.workspace()
  await api.updateWorkspaces({ type: 'icon', root, icon })
  for (const invalid of ['/tmp/x.png', 'https://example.com/x.png', 'data:image/svg+xml,<svg/>', icon.slice(0, -16)]) {
    await expect(api.updateWorkspaces({ type: 'icon', root, icon: invalid })).rejects.toThrow('无效')
  }
  const restored = start()
  expect((await restored.workspace())?.icon).toBe(icon)
  await restored.updateWorkspaces({ type: 'forget', root })
  expect((await restored.updateWorkspaces({ type: 'undo' })).workspace?.icon).toBe(icon)
  const target = root + '-new'
  await rename(root, target)
  await restored.updateWorkspaces({ type: 'locate', root }, target)
  expect((await start().workspace())?.icon).toBe(icon)
  await restored.updateWorkspaces({ type: 'icon', root: target })
  expect((await start().workspace())?.icon).toBeUndefined()
})
