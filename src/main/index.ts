import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, dialog, nativeTheme, shell } from 'electron'
import icon from './icon.png?asset'
import { codex } from './codex'
import { localWorkspace } from './workspace'
import type { WorkspaceAPI } from '../workspace'

// 旧版会话按 userData 下的绝对路径检索，沿用原目录，避免移动用户文件。
const legacyData = join(app.getPath('appData'), 'Writer')
const useLegacyData = existsSync(legacyData) && !existsSync(app.getPath('userData'))
if (useLegacyData) {
  app.setPath('userData', legacyData)
  app.setPath('sessionData', legacyData)
}

function createWindow() {
  const window = new BrowserWindow({
    icon,
    width: 1080,
    height: 760,
    minWidth: 480,
    minHeight: 360,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#18191b' : '#fcfcfc',
    titleBarStyle: process.platform === 'darwin' ? 'hidden' : 'default',
    // 原生按钮与 48px 顶栏共用 y=24 的中心线。
    trafficLightPosition: { x: 14, y: 17 },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  const url = (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) ||
    pathToFileURL(join(__dirname, '../renderer/index.html')).href
  const contents = window.webContents
  if (process.platform === 'darwin') {
    const syncFullscreen = () => contents.send('window-fullscreen', window.isFullScreen())
    contents.on('dom-ready', syncFullscreen)
    window.on('enter-full-screen', syncFullscreen)
    window.on('leave-full-screen', syncFullscreen)
  }
  contents.on('will-prevent-unload', event => {
    const choice = dialog.showMessageBoxSync(window, {
      type: 'warning',
      message: '有未保存的修改，确定离开吗？',
      detail: '离开将丢失所有未保存的修改。可以取消并手动保存。',
      buttons: ['取消', '放弃修改并离开'],
      defaultId: 0,
      cancelId: 0
    })
    if (choice === 1) event.preventDefault()
  })
  const legacyFolder = join(app.getPath('documents'), 'Writer')
  const files = localWorkspace(
    useLegacyData && existsSync(legacyFolder) ? legacyFolder : join(app.getPath('documents'), 'Sprig'),
    join(app.getPath('userData'), 'workspace.txt'),
    change => contents.send('workspace-changed', change)
  )
  contents.once('destroyed', files.dispose)
  const api: Omit<WorkspaceAPI, 'onChange'> = {
    read: files.read,
    search: files.search,
    replace: files.replace,
    create: files.create,
    createFolder: files.createFolder,
    editEntry: files.editEntry,
    save: files.save,
    listWorkspaces: files.listWorkspaces,
    async updateWorkspaces(action) {
      if (action.type !== 'locate' && action.type !== 'add') return files.updateWorkspaces(action)
      const result = await dialog.showOpenDialog(window, action.type === 'locate'
        ? { title: '重新定位工作区', properties: ['openDirectory'] }
        : { title: '添加工作区', properties: ['openDirectory', 'createDirectory'] })
      return result.canceled ? null : files.updateWorkspaces(action, result.filePaths[0])
    },
    async workspace(target) {
      if (target !== 'browse') return files.workspace(target)
      const result = await dialog.showOpenDialog(window, {
        title: '选择工作区', properties: ['openDirectory', 'createDirectory']
      })
      return result.canceled ? null : files.workspace(result.filePaths[0], true)
    }
  }
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  contents.on('will-navigate', event => event.preventDefault())
  const ai = codex(join(app.getPath('userData'), 'codex'), files, event => {
    if (!contents.isDestroyed()) contents.send('ai:event', event)
  })
  contents.once('destroyed', ai.dispose)
  const aiChannels = Object.entries(ai.api).map(([name, fn]) => [`ai:${name}`, fn] as const)
  for (const [channel, handler] of [...Object.entries(api), ...aiChannels]) {
    contents.ipc.handle(channel, (event, ...args) => {
      if (event.senderFrame !== contents.mainFrame || event.senderFrame.url !== new URL(url).href) {
        throw new Error('无效的窗口来源')
      }
      return Reflect.apply(handler, undefined, args)
    })
  }
  return window.loadURL(url)
}

app.whenReady().then(() => {
  app.dock?.setIcon(icon)
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
  return createWindow()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
