const assert = require('node:assert/strict')
const { join } = require('node:path')
const { app, BrowserWindow } = require('electron')

async function checkPalettes() {
  const win = new BrowserWindow({ show: false, webPreferences: { partition: 'palette-test' } })
  const load = () => win.loadFile(join(__dirname, '../out/renderer/index.html'))
  const run = code => win.webContents.executeJavaScript(code)
  const click = label => run(`[...document.querySelectorAll('button')].find(button =>
    (button.ariaLabel || button.innerText || button.title) === ${JSON.stringify(label)}
  ).click()`)
  const selected = group => run(`document.querySelector('[aria-label="${group}"] [aria-pressed=true]')?.innerText`)
  const canvas = () => run(`getComputedStyle(document.querySelector('.workspace > main')).backgroundColor`)

  await load()
  const original = await canvas()
  await click('设置')
  assert.equal(await selected('配色'), '晴蓝')
  const palettes = ['晴蓝', '松林', '琥珀', '鸢尾', '玫瑰', '石墨']
  for (const mode of ['亮色', '暗色']) {
    await click(mode)
    const colors = new Set()
    for (const palette of palettes) {
      await click(palette)
      assert.equal(await selected('配色'), palette)
      assert.equal(await selected('主题'), mode)
      colors.add(await canvas())
    }
    assert.equal(colors.size, palettes.length)
  }
  const graphite = await canvas()
  await load()
  assert.equal(await canvas(), graphite)
  await click('切换到亮色模式')
  assert.notEqual(await canvas(), graphite)
  await click('设置')
  assert.equal(await selected('配色'), '石墨')
  await click('跟随系统')
  await click('晴蓝')
  assert.equal(await selected('主题'), '跟随系统')

  await run("localStorage.setItem('palette', 'missing'); localStorage.setItem('theme', 'dark')")
  await load()
  assert.equal(await canvas(), original)
  await click('设置')
  assert.equal(await selected('配色'), '晴蓝')
}

app.whenReady().then(checkPalettes).then(() => app.exit(0), error => {
  console.error(error)
  app.exit(1)
})
