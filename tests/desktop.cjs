const { app } = require('electron')
const { mkdtempSync, writeFileSync, readFileSync, existsSync, mkdirSync, realpathSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { once } = require('node:events')
const assert = require('node:assert/strict')

const root = realpathSync(mkdtempSync(join(tmpdir(), 'sprig-desktop-')))
const folder = join(root, 'Sprig')
mkdirSync(folder)
for (const key of ['userData', 'sessionData', 'documents']) app.setPath(key, root)
process.env.SPRIG_CALLS = join(root, 'requests')
const children = require('node:child_process')
const spawn = children.spawn
let connections = 0
children.spawn = (command, args, options) => {
  assert.equal(command, 'codex')
  assert.deepEqual(args, ['app-server'])
  connections++
  return spawn(process.execPath, [join(__dirname, 'fixtures/codex.cjs')], {
    ...options, env: { ...options.env, ELECTRON_RUN_AS_NODE: '1' }
  })
}
const bench = process.argv.includes('--bench')
const benchmark = require('./benchmark.cjs')
delete process.env.ELECTRON_RENDERER_URL
const read = name => readFileSync(join(folder, name), 'utf8')
const write = (name, text) => writeFileSync(join(folder, name), text)
const requests = () => existsSync(process.env.SPRIG_CALLS) ? readFileSync(process.env.SPRIG_CALLS, 'utf8') : ''
const sample = '---\ntitle: 上线说明\n---\n\n# 让搜索更快\n\n首批邀请 20 人。\n\n* Mac 版\n* Windows 版\n\n详见[指南][doc]。\n\n[doc]: https://example.org/guide "手册"\n\n<!-- 待法务核对 -->\n\n上线时间待定。\n'
const list = '\uFEFF---\r\ntitle: 列表\r\n---\r\n\r\n# 标题\r\n\r\n* 相同\r\n* 相同  \r\n'
const article = '# 标题\n\n我们将会在下周发布。首批邀请 20 人。\n\n结尾。\n'
write('编辑.md', sample)
write('源码.md', sample)
if (!bench) {
  write('列表.md', list)
  write('块操作.md', '# 标题\n\n首段。\n\n末段。\n')
}
write('审稿.md', article)
write('选区.md', article)
write('冲突.md', article)
const complex = '<div data-flag="ok">注释</div>\n'
write('复杂.md', complex)
if (bench) write('长稿.md', benchmark.document(article))
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
app.commandLine.appendSwitch('disable-renderer-backgrounding')
app.once('browser-window-created', (_, window) => {
  window.setFocusable(false)
  window.setOpacity(0)
  window.setIgnoreMouseEvents(true)
  const wc = window.webContents
  wc.setBackgroundThrottling(false)
  wc.on('console-message', (event) => { if (event.level === 'error') console.error(event.message) })
  wc.once('did-finish-load', async () => {
    try {
      wc.debugger.attach()
      await wc.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true })
      console.log('fixture', folder)
      await run(window, wc)
      console.log('PASS')
      app.exit(0)
    } catch (error) {
      console.error(error)
      app.exit(1)
    }
  })
})
require(join(process.cwd(), 'out/main/index.js'))

async function run(window, wc) {
  const js = code => wc.executeJavaScript(code)
  const wait = condition => js(`new Promise((resolve, reject) => {
    const end = performance.now() + 6000
    function check() {
      if (${condition}) return resolve(true)
      if (performance.now() >= end) return reject(new Error(${JSON.stringify(condition)}))
      requestAnimationFrame(check)
    }
    check()
  })`)
  const click = selector => js(`document.querySelector(${JSON.stringify(selector)}).click()`)
  const focus = selector => js(`document.querySelector(${JSON.stringify(selector)}).focus()`)
  const open = async name => {
    await click('nav button[title="' + name + '"]')
    await wait(`document.querySelector('article:not([hidden])')?.ariaLabel === '${name}' && document.activeElement.ariaLabel === '草稿正文'`)
  }
  const dirty = () => wait('document.querySelector("footer")?.innerText.includes("未保存")')
  const clean = () => wait('document.querySelector("footer [role=status]")?.textContent === ""')
  const save = async () => {
    await dirty()
    await click('button[title="保存到原文件"]')
    await clean()
  }
  const frames = () => js('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))')
  await wait('document.querySelector(\'nav button[title="编辑.md"]\')')
  await frames()
  const chatVisible = () => js('!!document.querySelector(".assistant:not([hidden])")')
  const openChat = async () => {
    const bounds = action => js(`{
      const button = document.querySelector('.title-bar button[title="${action} AI 对话"]')
      const { x, y, width, height } = button.getBoundingClientRect()
      button.contains(document.elementFromPoint(x + width / 2, y + height / 2)) ? [x, y, width, height] : null
    }`)
    const before = await bounds('展开')
    assert.ok(before)
    await click('[title="展开 AI 对话"]')
    await wait('document.querySelector(".assistant:not([hidden])")')
    assert.deepEqual(await bounds('收起'), before)
  }
  const request = async () => {
    if (!(await chatVisible())) await openChat()
    await wait('document.querySelector(".connected") && document.querySelector(".model-trigger")')
    await focus('[aria-label="发送消息"]')
    await wc.insertText('精简段落')
    await wait('document.querySelector(\'.assistant:not([hidden]) button[title="发送"]:enabled\')')
    await click('.assistant:not([hidden]) button[title="发送"]')
    await wait('document.querySelectorAll("#changes .apply-block").length === 2')
  }
  if (!bench) {
    assert.equal(await chatVisible(), false)
    assert.equal(await js('document.querySelector(".empty h2").title'), folder)
    assert.equal((await js('document.querySelector(".empty").innerText')).includes(folder), false)
    await click('[aria-label="全局搜索"]')
    await wait('document.activeElement.ariaLabel === "搜索工作区正文"')
    assert.equal(await js('document.querySelector(".search-status").textContent'), '')
    await wc.insertText('不存在的关键词')
    await wait('document.querySelector(".search-status").innerText.includes("没有匹配")')
    assert.equal(await js('document.activeElement.value'), '不存在的关键词')
    await click('[aria-label="文件夹"]')
  }
  await js(`performance.mark('create'); document.querySelector('header button[title="新建文档"]').click()`)
  await wait('document.activeElement.ariaLabel === "草稿正文"')
  const create = await js('performance.measure("new-to-focus", "create").duration')
  await wc.insertText('首字')
  await save()
  assert.equal(read('未命名草稿.md'), '首字')
  assert.equal(await js('document.querySelector("footer").innerText.trim()'), '2 字符')
  if (bench) return benchmark.measure({ js, wait, frames, click, open, request, save, read, chatVisible, create })
  assert.equal(connections, 0)
  assert.equal(requests(), '')
  console.log('首次启动、焦点及首字保存通过')
  await open('编辑.md')
  await wc.insertText('再')
  await save()
  const expected = sample.replace('# 让', '# 再让')
  assert.equal(read('编辑.md'), expected)
  await open('源码.md')
  await click('[aria-label="源码"]')
  await wait('document.activeElement.ariaLabel === "Markdown 源码"')
  await js(`{
    const line = document.activeElement.querySelectorAll('.cm-line')[4]
    const node = [...line.querySelectorAll('*'), line].flatMap(el => [...el.childNodes]).find(n => n.nodeType === 3 && n.data.includes("让搜索"))
    getSelection().collapse(node, node.data.indexOf('让'))
  }`)
  await frames()
  await wc.insertText('再')
  await save()
  assert.equal(read('源码.md'), expected)
  console.log('编辑和源码模式逐字节比对通过')
  await open('列表.md')
  await wc.insertText('新')
  await js('getSelection().collapse(document.activeElement.querySelectorAll("li p")[1].firstChild, 0)')
  await frames()
  await wc.insertText('不')
  await save()
  assert.equal(read('列表.md'), list.replace('# 标题', '# 新标题').replace('* 相同  ', '* 不相同  '))
  console.log('重复列表、BOM、CRLF 和尾空格保留通过')
  await open('块操作.md')
  await checkBlockMenus({ wc, js, wait, frames, save })
  assert.equal(connections, 0)
  assert.equal(requests(), '')
  await open('审稿.md')
  await wc.insertText('新')
  await dirty()
  await js(`document.querySelector('.markdown-toolbar input[aria-label="文档名称"]').select()`)
  await wc.insertText('定稿')
  for (const type of ['keyDown', 'keyUp']) {
    await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
  }
  await wait('document.activeElement.ariaLabel === "草稿正文"')
  assert.equal(await js('document.activeElement.firstElementChild.tagName'), 'H1')
  const unchanged = () => {
    assert.equal(read('审稿.md'), article)
    assert.equal(existsSync(join(folder, '定稿.md')), false)
  }
  await request()
  assert.match(requests(), /account\/read/)
  assert.match(requests(), /model\/list/)
  const dot = '.assistant:not([hidden]) .connected'
  const tooltip = `document.getElementById(document.querySelector("${dot}").getAttribute("aria-describedby"))`
  const scope = async () => {
    await wait(`document.querySelector("${dot}")`)
    return js(`${tooltip}.textContent`)
  }
  assert.match(await scope(), /当前文档片段.*工作区内的 Markdown/)
  assert.doesNotMatch(await scope(), /选区/)
  assert.doesNotMatch(await js('document.querySelector(".assistant:not([hidden]) .composer").innerText'), /可读取/)
  const visibleTip = `${tooltip}.checkVisibility({ visibilityProperty: true, opacityProperty: true })`
  const point = await js(`{
    const { x, y, width, height } = document.querySelector("${dot}").getBoundingClientRect()
    ;({ x: x + width / 2, y: y + height / 2 })
  }`)
  await wc.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point })
  await wait(visibleTip)
  await wc.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 0, y: 0 })
  await wait('!' + visibleTip)
  await focus(dot)
  await wait(visibleTip)
  await js('document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))')
  await wait('!' + visibleTip)
  const apply = index => click('#changes [data-change="' + index + '"] .apply-block')
  const action = (index, text) => js(`[...document.querySelectorAll('#changes [data-change="${index}"] button')].find(b => b.innerText.trim() === '${text}').click()`)
  await apply(0)
  await wait('document.querySelector("#changes").innerText.includes("已应用") && !document.querySelector("footer").innerText.includes("保存中")')
  const revised = article.replace('# 标题', '# 新标题').replace('将会在', '')
  unchanged()
  await action(1, '拒绝')
  unchanged()
  await action(0, '撤销')
  await wait('document.querySelector("#changes .apply-block:enabled")')
  unchanged()
  await apply(0)
  await wait('document.querySelector(".changes-toolbar").innerText.includes("返回正文") && !document.querySelector("footer").innerText.includes("保存中")')
  await dirty()
  unchanged()
  await save()
  assert.equal(existsSync(join(folder, '审稿.md')), false)
  assert.equal(read('定稿.md'), revised)
  console.log('接受、拒绝、撤销、重新应用和手动保存通过')
  wc.reload()
  await once(wc, 'did-finish-load')
  await wait('document.querySelector(\'nav button[title="定稿.md"]\')')
  assert.equal(await chatVisible(), true)
  assert.doesNotMatch(await scope(), /当前文档|选区/)
  await click('header button[title="新建文档"]')
  await wait('document.activeElement.ariaLabel === "草稿正文"')
  const suggestions = () => js('document.querySelector(".assistant:not([hidden]) .chat-actions").innerText')
  assert.match(await suggestions(), /拟大纲/)
  assert.doesNotMatch(await scope(), /当前文档|选区/)
  await wc.insertText('山脊上的风')
  await dirty()
  assert.match(await suggestions(), /总结文档/)
  assert.match(await scope(), /当前文档片段/)
  await save()
  await open('定稿.md')
  assert.equal(await js('document.activeElement.querySelector("h1").innerText'), '新标题')
  assert.match(await js('document.activeElement.innerText'), /我们下周发布。首批邀请 20 人。/)
  console.log('重开定稿、偏好恢复通过')
  await click('button[title="收起 AI 对话"]')
  await open('选区.md')
  const select = (i, n) => js(`{
    const node = document.activeElement.children[${i}].firstChild
    getSelection().setBaseAndExtent(node, 0, node, ${n})
  }`)
  await select(1, 5)
  await wait('document.querySelector(".markdown-toolbar .ai-edit")')
  await openChat()
  assert.match(await scope(), /选区/)
  await click('button[title="收起 AI 对话"]')
  await click('.markdown-toolbar .ai-edit')
  await wait('document.querySelector(".inline-edit")')
  assert.match(await js('document.querySelector(".inline-edit").innerText'), /仅向 Codex 发送选区文字和修改要求/)
  await js(`[...document.querySelectorAll('.inline-edit button')].find(b => b.innerText === '精简').click()`)
  await wait('document.querySelector(".inline-edit ins")')
  await js(`[...document.querySelectorAll('.inline-edit button')].find(b => b.innerText === '接受').click()`)
  await dirty()
  assert.equal(read('选区.md'), article)
  assert.match(await js('document.querySelector("article:not([hidden])").innerText'), /计划下周发布/)
  await js(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {
    metaKey: ${process.platform === 'darwin'}, ctrlKey: ${process.platform !== 'darwin'},
    key: 'z', code: 'KeyZ', bubbles: true, cancelable: true
  }))`)
  await clean()
  console.log('选区改写接受及撤销通过')
  await click('button[aria-label="分屏"]')
  await wait('document.querySelector(".split-panes")')
  assert.equal(await chatVisible(), false)
  await openChat()
  await click('button[aria-label="编辑"]')
  await wait('!document.querySelector(".assistant:not([hidden])")')
  window.setSize(750, 720)
  await wait('window.innerWidth < 900 && document.querySelector("#workspace-files").hidden')
  await openChat()
  await wait('document.querySelector(".backdrop")')
  await click('.backdrop')
  window.setSize(1080, 760)
  await wait('window.innerWidth >= 900 && !document.querySelector("#workspace-files").hidden')
  assert.equal(await chatVisible(), false)
  await click('button[aria-label="分屏"]')
  await wait('document.querySelector(".assistant:not([hidden])")')
  console.log('分屏和窄窗偏好通过')
  await click('nav button[title="复杂.md"]')
  await wait('document.querySelector("article:not([hidden])")?.ariaLabel === "复杂.md"')
  await frames()
  assert.match(await js('document.querySelector(".source-hint").innerText'), /原文格式/)
  await wait('document.activeElement.ariaLabel === "Markdown 源码"')
  assert.equal(read('复杂.md'), complex)
  await wc.insertText('引言')
  await save()
  assert.equal(read('复杂.md'), '引言' + complex)
  console.log('源码回退通过')
  await open('冲突.md')
  await wc.insertText('新')
  await dirty()
  write('冲突.md', article + '外部改动')
  await wait('document.querySelector("[role=alert]")?.innerText.includes("外部修改")')
  assert.equal(read('冲突.md'), article + '外部改动')
  assert.match(await js('document.querySelector("article:not([hidden])").innerText'), /新标题/)
  console.log('外部更新与本地草稿均已保留')
}

async function checkBlockMenus({ wc, js, wait, frames, save }) {
  const key = async key => {
    const codes = { ArrowDown: 40, ArrowRight: 39, ArrowLeft: 37, Enter: 13, Escape: 27 }
    for (const type of ['rawKeyDown', 'keyUp']) {
      await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: codes[key] })
    }
    await frames()
  }
  const menu = async (block, label) => {
    const { x, y, height } = await js(`document.querySelector('article:not([hidden]) .prose > ${block}').getBoundingClientRect().toJSON()`)
    const point = { x: x - (label === '块操作' ? 16 : 40), y: y + height / 2 }
    await wc.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point })
    await frames()
    assert.equal(await js(`document.elementFromPoint(${point.x}, ${point.y}).closest('button')?.ariaLabel`), label)
    for (const type of ['mousePressed', 'mouseReleased']) {
      await wc.debugger.sendCommand('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 })
    }
    await frames()
  }
  await menu('p', '在下方插入')
  await wait('document.activeElement.ariaLabel === "搜索块类型"')
  await wc.insertText('图片')
  await frames()
  await key('Enter')
  await wait('document.activeElement.matches(".address-form input")')
  await key('Escape')
  assert.equal(await js('document.activeElement.ariaLabel'), '草稿正文')
  assert.equal(await js('document.activeElement.childElementCount'), 3)
  await menu('p', '在下方插入')
  await wc.insertText('标题')
  await frames()
  await key('ArrowDown')
  await key('Enter')
  await wc.insertText('新标题')
  await frames()
  await menu('h2', '块操作')
  await key('ArrowRight')
  assert.equal(await js('document.querySelector(".command-list [aria-current=true]").innerText'), '二级标题')
  await key('ArrowLeft')
  await key('Enter')
  for (let i = 0; i < 3; i++) await key('ArrowDown')
  await key('Enter')
  await save()
  assert.equal(read('块操作.md'), '# 标题\n\n首段。\n\n### 新标题\n\n末段。\n')
  console.log('块手柄、取消插图、搜索插入及转换菜单通过')
}
