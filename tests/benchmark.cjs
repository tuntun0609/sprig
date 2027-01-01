const assert = require('node:assert/strict')

const paragraph = '用户在离线写作时，仍然可以编辑项目文档并核对其中的引用。'.repeat(10)
const blocks = '- 环境\n  - 测试\n  - 发布\n\n|项|数值|\n|---|---|\n|版本|2|\n\n```js\nconst n = 1\n```\n\n'
exports.document = article => article + '\n' + Array.from({ length: 170 }, (_, i) =>
  '## 第 ' + i + ' 节\n\n' + paragraph + '\n\n' + (i % 10 ? '' : blocks)).join('')

exports.measure = async ({ js, wait, frames, click, open, request, save, read, chatVisible, create }) => {
  if (await chatVisible()) await click('[title="收起 AI 对话"]')
  await open('长稿.md')
  const original = read('长稿.md')
  await js(`{
    const paragraphs = [...document.activeElement.children].filter(el => el.tagName === 'P' && el.innerText.startsWith('用户在'))
    const p = paragraphs[85]
    p.scrollIntoView({ block: 'center' })
    getSelection().collapse(p.firstChild, 0)
  }`)
  await frames()
  const input = await js(`(async () => {
    const durations = []
    const long = []
    const observer = new PerformanceObserver(list => long.push(...list.getEntries().map(e => e.duration)))
    observer.observe({ entryTypes: ['longtask'] })
    const text = getSelection().anchorNode
    if (getSelection().anchorOffset !== 0 || !text.data.startsWith('用户在')) throw Error('长稿定位失败')
    for (let i = 0; i < 100; i++) {
      performance.mark('input')
      if (!document.execCommand('insertText', false, '写')) throw Error('无法输入')
      await new Promise(done => requestAnimationFrame(() => setTimeout(done, 0)))
      durations.push(performance.measure('input-to-frame', 'input').duration)
      if (getSelection().anchorNode !== text || getSelection().anchorOffset !== i + 1) {
        throw Error('第 ' + (i + 1) + ' 次输入后选区位置不符，连续写字数量为 ' + text.data.match(/^写*/)[0].length)
      }
    }
    observer.disconnect()
    return { durations, long, head: text.data.slice(0, 104), count: getSelection().anchorOffset }
  })()`)
  assert.equal(input.count, 100)
  assert.equal(input.head, '写'.repeat(100) + '用户在离')
  await save()
  const saved = read('长稿.md')
  assert.ok(saved.includes('写'.repeat(100) + '用户在离'))
  assert.ok(saved.includes('第 169 节'))
  assert.equal(saved.split('写'.repeat(100)).length, 2)
  if (!process.argv.includes('--baseline')) {
    const middle = '## 第 85 节\n\n'
    assert.ok(saved === original.replace(middle, middle + '写'.repeat(100)), '长稿其他部分有变动')
  }
  await request()
  await frames()
  await js(`performance.mark('accept'); document.querySelector('#changes [data-change="0"] .apply-block').click()`)
  await wait('document.querySelector("#changes [data-change]").innerText.includes("已应用") && document.querySelector("#changes").innerText.includes("我们下周发布")')
  const accept = await js('new Promise(done => requestAnimationFrame(() => setTimeout(() => done(performance.measure("accept-to-frame", "accept").duration), 0)))')
  await wait('!document.querySelector("footer").innerText.includes("保存中")')
  const earlyWrite = read('长稿.md') !== saved
  await click('button[role="tab"][title="长稿.md"]')
  await wait('document.activeElement.ariaLabel === "草稿正文" && document.activeElement.innerText.includes("我们下周发布。首批邀请 20 人")')
  const sorted = input.durations.sort((a, b) => a - b)
  console.log('BENCH', JSON.stringify({
    length: original.length, create, accept, earlyWrite, p95: sorted[94], long: input.long.length, inputs: sorted.length
  }))
  if (!process.argv.includes('--baseline')) assert.equal(earlyWrite, false)
}
