// 使用正式主进程、预加载脚本和渲染层。文件、图片选择均指向测试目录。
const { app, dialog } = require('electron')
const { mkdtempSync, writeFileSync, readFileSync, existsSync, mkdirSync, realpathSync, renameSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { once } = require('node:events')
const assert = require('node:assert/strict')

const temp = realpathSync(mkdtempSync(join(tmpdir(), 'sprig-switch-')))
app.once('quit', () => rmSync(temp, { recursive: true, force: true }))
for (const key of ['userData', 'sessionData', 'documents']) app.setPath(key, temp)
delete process.env.ELECTRON_RENDERER_URL
const names = ['山野手记', '产品设计', '阅读笔记', '灵感收集', '旅行旧稿', '项目归档']
const folders = names.map((name) => join(temp, name))
const file = '同名.md'
const make = (path, name) => {
  mkdirSync(path, { recursive: true })
  writeFileSync(join(path, file), '# ' + name + '\n')
}
folders.slice(0, 4).forEach((path, i) => make(path, names[i]))
for (const root of folders.slice(0, 2)) mkdirSync(join(root, '参考'))
const paragraphs = '\n一段正文。\n'.repeat(80)
writeFileSync(join(folders[0], file), '# 山野手记\n' + paragraphs)
const settings = join(temp, 'workspace.txt')
writeFileSync(settings, JSON.stringify(folders))
let selected
dialog.showOpenDialog = async () => ({ canceled: !selected, filePaths: selected ? [selected] : [] })
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
app.commandLine.appendSwitch('disable-renderer-backgrounding')
app.once('browser-window-created', (_, win) => {
  win.setFocusable(false)
  win.setOpacity(0)
  win.setIgnoreMouseEvents(true)
  const wc = win.webContents
  wc.setBackgroundThrottling(false)
  wc.on('console-message', (event) => {
    if (event.level === 'error') console.error(event.message)
  })
  wc.once('did-finish-load', async () => {
    try {
      wc.debugger.attach()
      await wc.debugger.sendCommand('Page.enable')
      await wc.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true })
      await run(wc)
      console.log('PASS 多工作区桌面回归')
      app.exit(0)
    } catch (error) {
      console.error(error, await wc.executeJavaScript('document.body.innerText.slice(-900)'))
      app.exit(1)
    }
  })
})
require(join(process.cwd(), 'out/main/index.js'))

async function run(wc) {
  const js = (code) => wc.executeJavaScript(code)
  const wait = (condition) =>
    js(`new Promise((resolve,reject) => {
    const end = performance.now() + 5000
    function check() {
      if (${condition}) return resolve(true)
      if (performance.now() > end) return reject(new Error(${JSON.stringify(condition)}))
      requestAnimationFrame(check)
    }
    check()
  })`)
  const click = async (selector) => {
    const element = `document.querySelector(${JSON.stringify(selector)})`
    await wait(`${element} && !${element}.disabled`)
    await js(element + '.click()')
  }
  const menu = async () => {
    await wait('!document.querySelector(".workspace-menu")')
    await click('.workspace-trigger')
    await wait('document.activeElement.ariaLabel === "搜索工作区" && document.querySelector(".workspace-row")')
  }
  const choose = async (name) => {
    await menu()
    await wc.insertText(name)
    await wait('document.querySelectorAll(".workspace-row").length === 1')
    await js(
      'document.activeElement.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true,cancelable:true}))'
    )
    await wait(`document.querySelector(".workspace-trigger:enabled")?.innerText.includes("${name}")`)
  }
  const open = async () => {
    await click('nav button[title="同名.md"]')
    await wait('document.activeElement.ariaLabel === "草稿正文"')
  }
  const escape = () => js(
    'document.activeElement.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true}))'
  )
  const manage = async () => {
    await click('button[aria-label="设置"]')
    await click('#tab-workspaces')
    await wait('document.querySelector("#tab-workspaces[aria-selected=true]") && document.querySelector(".workspace-settings li")')
  }
  const icon = (selector) => js(`document.querySelector(${JSON.stringify(selector)}).querySelector('.folder-icon').outerHTML`)
  const importImage = async (name, file) => {
    await click(`[aria-label="更换 ${name} 的图标"]`)
    await wait('document.querySelector(".workspace-icon-menu")')
    await wc.debugger.sendCommand('Page.setInterceptFileChooserDialog', { enabled: true })
    let chooser
    const opened = (_, method, params) => {
      if (method === 'Page.fileChooserOpened') chooser = params
    }
    wc.debugger.on('message', opened)
    try {
      await wc.executeJavaScript(`[...document.querySelectorAll('.workspace-icon-menu button')]
        .find(button => button.innerText.includes('自定义图片')).click()`, true)
      await wait('!document.querySelector(".workspace-icon-menu")')
      assert.ok(chooser?.backendNodeId, '已打开图片选择器')
      await wc.debugger.sendCommand('DOM.setFileInputFiles', {
        backendNodeId: chooser.backendNodeId, files: file ? [file] : []
      })
    } finally {
      wc.debugger.off('message', opened)
      await wc.debugger.sendCommand('Page.setInterceptFileChooserDialog', { enabled: false })
    }
  }
  const dirty = 'document.querySelector("footer")?.innerText.includes("未保存")'
  await wait('document.querySelector(".workspace-trigger")?.innerText.includes("山野手记")')
  const originalIcon = await icon('.workspace-trigger')
  await manage()
  assert.equal(await js('document.querySelectorAll(".workspace-settings li").length'), 6)
  await click('[aria-label="更换 山野手记 的图标"]')
  await wait('document.activeElement.ariaPressed === "true"')
  assert.equal(await js('document.querySelectorAll(".workspace-icon-menu .tree-icons button").length'), 12)
  const newIcon = await icon('.workspace-icon-menu [title=随笔]')
  assert.notEqual(newIcon, originalIcon)
  await click('.workspace-icon-menu [title=随笔]')
  await wait('document.querySelector(".workspace-settings .workspace-icon-trigger:enabled") && !document.querySelector(".workspace-icon-menu")')
  await wait(`document.querySelector('.workspace-settings li .folder-icon').outerHTML === ${JSON.stringify(newIcon)}`)
  assert.equal(await icon('.workspace-trigger'), newIcon)
  const picture = join(temp, '自定义.svg')
  writeFileSync(picture, '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" fill="#ff8811"/></svg>')
  await importImage('产品设计', picture)
  const product = '[aria-label="更换 产品设计 的图标"]'
  await wait(`document.querySelector('${product} img')?.naturalWidth === 96`)
  const custom = JSON.parse(readFileSync(settings)).icons[folders[1]]
  assert.match(custom, /^data:image\/png;base64,/)
  assert.equal(await js(`document.querySelector('${product} img').src`), custom)
  assert.equal(await icon('.workspace-trigger'), newIcon)
  assert.deepEqual(await js(`(() => {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    context.drawImage(document.querySelector('${product} img'), 0, 0)
    return [context.getImageData(48, 8, 1, 1).data[3], ...context.getImageData(48, 48, 1, 1).data]
  })()`), [0, 255, 136, 17, 255])
  rmSync(picture)
  await importImage('产品设计')
  assert.equal(JSON.parse(readFileSync(settings)).icons[folders[1]], custom)
  writeFileSync(picture, '损坏的图片')
  await importImage('产品设计', picture)
  await wait('document.querySelector(".workspace-settings [role=alert]")?.innerText.includes("无法读取")')
  assert.equal(JSON.parse(readFileSync(settings)).icons[folders[1]], custom)
  await js(`(async () => {
    const target = document.querySelector('.workspace-icon-trigger')
    const transfer = new DataTransfer()
    const png = await (await fetch(document.querySelector('${product} img').src)).blob()
    transfer.items.add(new File([png], '图标.png', { type: 'image/png' }))
    for (const type of ['dragover', 'drop']) {
      target.dispatchEvent(new DragEvent(type, { dataTransfer: transfer, bubbles: true, cancelable: true }))
    }
  })()`)
  await wait('document.querySelector(".workspace-trigger img")?.naturalWidth === 96')
  await wait('document.querySelector(".workspace-icon-trigger img")?.naturalWidth === 96')
  assert.equal(await js('!!document.querySelector(".workspace-settings [role=alert]")'), false)
  await click('[aria-label="更换 山野手记 的图标"]')
  await click('.workspace-icon-menu [title=随笔]')
  await wait(`document.querySelector('.workspace-trigger .folder-icon').outerHTML === ${JSON.stringify(newIcon)}`)
  await click('#tab-appearance')
  await wait('document.querySelector(".theme-options")')
  await click('.settings-page nav > button')
  await click('button[title="收起工作区"]')
  await wait('document.querySelector("#workspace-files").hidden')
  await js('window.dispatchEvent(new KeyboardEvent("keydown",{key:"K",shiftKey:true,ctrlKey:true,cancelable:true}))')
  await wait('document.activeElement.ariaLabel === "搜索工作区" && document.querySelector(".workspace-row")')
  assert.equal(await icon('.workspace-row[aria-current=true]'), newIcon)
  await escape()
  await wait('!document.querySelector(".workspace-menu")')
  await click('.tree-toggle[title="参考"]')
  await open()
  await wc.insertText('新')
  await wait(dirty)
  await js('document.querySelector("article").scrollTop = 400')
  await menu()
  const rows = await js(`[...document.querySelectorAll('.workspace-row')].map(b => {
    const r = b.getBoundingClientRect()
    return [b.title,r.height,r.top,b.querySelector('.folder-icon')!==null]
  })`)
  assert.deepEqual(
    rows.map((r) => r[0]),
    folders.slice(0, 4)
  )
  assert.equal(rows[1][2] - rows[0][2] - rows[0][1], 4)
  assert.ok(rows.every((r) => r[1] === 40 && r[3]))
  assert.doesNotMatch(await js('document.querySelector(".workspace-menu").innerText'), /失效|旅行旧稿|项目归档/)
  await wc.insertText('旧稿')
  await wait('document.querySelector(".workspace-menu")?.innerText.includes("没有匹配")')
  assert.equal(await js('document.querySelectorAll(".workspace-row").length'), 0)
  await click('[aria-label="清空搜索"]')
  await click('button[aria-label="管理工作区"]')
  await click('button[aria-label="移除 旅行旧稿"]')
  await wait('document.querySelector(".workspace-undo button:enabled")')
  // 编辑器重新启用后会请求聚焦，管理面板仍应可用。
  await js('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))')
  assert.ok(await js('document.activeElement.closest(".workspace-menu") !== null'))
  assert.ok(!JSON.parse(readFileSync(settings)).roots.includes(folders[4]))
  await click('.workspace-undo button')
  await wait('document.querySelectorAll(".workspace-invalid").length === 2')
  await click('.workspace-group button')
  await click('.alert-dialog-content .destructive')
  await wait('document.querySelector(".workspace-undo")?.innerText.includes("2")')
  assert.deepEqual(JSON.parse(readFileSync(settings)).roots, folders.slice(0, 4))
  await click('button[aria-label="返回工作区列表"]')
  await click('.workspace-options .workspace-row:nth-child(2)')
  await wait('document.querySelector(".workspace-trigger:enabled")?.innerText.includes("产品设计")')
  assert.equal(await js('document.querySelector(".workspace-trigger img").src'), custom)
  assert.equal(await js('document.querySelectorAll("article").length'), 0)
  assert.equal(await js('document.querySelector(".tree-toggle[title=参考]").ariaExpanded'), 'false')
  assert.equal(await js('window.dispatchEvent(new Event("beforeunload",{cancelable:true}))'), false)
  await open()
  await wc.insertText('另')
  await wait(dirty)
  await choose('山野')
  await wait(dirty)
  await wait('document.querySelector("article").scrollTop === 400')
  assert.equal(await js('document.querySelector(".tree-toggle[title=参考]").ariaExpanded'), 'true')
  assert.match(await js('document.querySelector("article:not([hidden])").innerText'), /新山野手记/)
  await click('[title="保存到原文件"]')
  await wait('document.querySelector("footer")?.innerText.includes("已保存到本地")')
  assert.equal(readFileSync(join(folders[0], file), 'utf8'), '# 新山野手记\n' + paragraphs)
  assert.equal(readFileSync(join(folders[1], file), 'utf8'), '# 产品设计\n')
  writeFileSync(join(folders[1], file), '# 外部内容\n')
  await choose('产品')
  await wait('document.querySelector("[role=alert]")?.innerText.includes("外部修改")')
  assert.match(await js('document.querySelector("article:not([hidden])").innerText'), /另产品设计/)
  console.log('验证外部修改保护，预期主进程拒绝本次保存')
  await click('[title="保存到原文件"]')
  await wait(
    'document.querySelector("[role=alert]")?.innerText.includes("外部修改") && document.querySelector("[title=保存到原文件]:enabled")'
  )
  assert.equal(readFileSync(join(folders[1], file), 'utf8'), '# 外部内容\n')
  await click('.notice button')
  await click('.alert-dialog-content .destructive')
  await wait('document.querySelector("footer")?.innerText.includes("已保存到本地")')
  selected = join(temp, '移动后的目录')
  renameSync(folders[2], selected)
  await menu()
  await click('[aria-label="管理工作区"]')
  await click('[aria-label="重新定位 阅读笔记"]')
  await wait('!document.querySelector(".workspace-invalid")')
  assert.equal(JSON.parse(readFileSync(settings)).roots[2], selected)
  assert.ok(existsSync(join(selected, file)))
  await click('[aria-label="返回工作区列表"]')
  selected = join(temp, '新工作区')
  make(selected, '新工作区')
  await click('.workspace-add button')
  await wait('document.querySelector(".workspace-trigger:enabled")?.innerText.includes("新工作区")')
  const reloaded = once(wc, 'did-finish-load')
  wc.reload()
  await reloaded
  await wait('document.querySelector(".workspace-trigger:enabled")?.innerText.includes("新工作区")')
  await menu()
  assert.equal(await js('document.querySelectorAll(".workspace-row").length'), 5)
  assert.equal(await js('document.querySelector(".workspace-row img").src'), custom)
  assert.equal(await js('!!document.querySelector("[aria-label=管理工作区]")'), false)
  await click('.workspace-row[aria-current=true]')
  const moved = join(temp, '已移动')
  renameSync(selected, moved)
  await menu()
  await click('[aria-label="管理工作区"]')
  await click('[aria-label="移除 新工作区"]')
  await click('.alert-dialog-content .destructive')
  await wait('document.querySelector(".workspace-trigger:enabled")?.innerText.includes("山野手记")')
  await click('.workspace-undo button')
  selected = moved
  await click('[aria-label="重新定位 新工作区"]')
  await wait('!document.querySelector(".workspace-invalid")')
  assert.ok(JSON.parse(readFileSync(settings)).roots.includes(moved))
  assert.equal(readFileSync(join(moved, file), 'utf8'), '# 新工作区\n')
  await click('[aria-label="返回工作区列表"]')
  await click('.workspace-row[aria-current=true]')
  await wait('!document.querySelector(".workspace-menu")')
  assert.equal(await icon('.workspace-trigger'), newIcon)

  await open()
  await wc.insertText('保留')
  await wait(dirty)
  await manage()
  await click('[aria-label="移除 山野手记"]')
  await wait('document.querySelector("[role=alertdialog]")?.innerText.includes("未保存")')
  await escape()
  await wait('!document.querySelector("[role=alertdialog]")')
  assert.ok(await js('!!document.querySelector(".workspace-settings")'))
  await click('[aria-label="移除 山野手记"]')
  await click('.alert-dialog-content .destructive')
  await wait('document.querySelector(".workspace-settings li[aria-current=true]")?.innerText.includes("产品设计")')
  assert.ok(!JSON.parse(readFileSync(settings)).roots.includes(folders[0]))
  assert.equal(readFileSync(join(folders[0], file), 'utf8'), '# 新山野手记\n' + paragraphs)
  await click('.workspace-undo button')
  await click('[aria-label="切换到 山野手记"]')
  await wait(dirty)
  assert.match(await js('document.querySelector("article:not([hidden])").innerText'), /保留新山野手记/)
  assert.equal(await icon('.workspace-trigger'), newIcon)
  await manage()
  selected = join(temp, '设置新增')
  make(selected, '设置新增')
  await click('.workspace-settings-heading button')
  await wait(`document.querySelector('[aria-label="切换到 设置新增"]')`)
  assert.equal(JSON.parse(readFileSync(settings)).current, folders[0])
  wc.getOwnerBrowserWindow().setSize(480, 360)
  await wait('window.innerWidth <= 480 && document.querySelector(".settings-page nav").clientWidth > 300')
  await click('[aria-label="更换 山野手记 的图标"]')
  await wait('document.querySelector(".workspace-icon-menu")?.getBoundingClientRect().top > 0')
  assert.ok(await js('document.querySelector(".workspace-icon-menu").getBoundingClientRect().bottom <= innerHeight'))
  await escape()
  await wait('!document.querySelector(".workspace-icon-menu")')
  await click('[aria-label="更换 山野手记 的图标"]')
  await click('.workspace-icon-menu > button:last-child')
  await wait(`document.querySelector('.workspace-trigger .folder-icon').outerHTML === ${JSON.stringify(originalIcon)}`)
  assert.equal(JSON.parse(readFileSync(settings)).icons[folders[0]], undefined)
}
