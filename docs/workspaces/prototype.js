// 原型只处理本页样例，路径是展示数据。
const $ = id => document.getElementById(id)
const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const icon = (name, cls = '') => `<svg aria-hidden="true" class="${cls}"><use href="#${name}"/></svg>`
const shorten = text => `<span class="ellipsis">${esc(text)}</span>`
const basename = path => path.split('/').at(-1)
function caption(path) {
  return `<span class="caption" title="${esc(path)}"><b>${esc(basename(path))}</b><small><bdi>${esc(path)}</bdi></small></span>`
}
const colors = {
  mountain: ['#2766d8', '#5295f6'], blocks: ['#7954d7', '#a084ed'], book: ['#18856c', '#43ba99'],
  spark: ['#d68512', '#f2ae3f'], leaf: ['#2d9372', '#65b695'], pen: ['#c26070', '#ec8d9e']
}
function folder(path) {
  const name = basename(path)
  const kind = /山野|徒步|摄影/.test(name) ? 'mountain' : /设计|项目|方案/.test(name) ? 'blocks'
    : /阅读|文学/.test(name) ? 'book' : /灵感|选题/.test(name) ? 'spark'
    : /旧稿|归档|周刊/.test(name) ? 'pen' : 'leaf'
  const [back, front] = colors[kind]
  return `<svg class="color-folder" viewBox="0 0 32 28" aria-hidden="true">
    <path fill="${back}" d="M1 22V5q0-3 3-3h8c2 0 3 3.8 5.3 3.8H28q3 0 3 3V22Z"/>
    <rect x="3.8" y="6.6" width="24.4" height="13" rx="1.4" fill="white" opacity=".78"/>
    <rect x="1" y="8" width="30" height="18" rx="3.3" fill="${front}"/>
    <use href="#${kind}" x="9" y="10" width="14" height="14" stroke="white" stroke-width="2.3" fill="none"/>
  </svg>`
}

const article = [
  '山路与云海',
  '清晨五点半，我们从山脚下的村子出发。石阶上还留着昨夜的雨水，松针沾满了露珠。走到第一座木桥时，回头已经看不见村口的灯了。',
  '@山景',
  '## 穿过松林',
  '过桥以后，山路陡了起来。林子里很静，只听见鞋底踩过松针的沙沙声，偶尔有一两声鸟叫，从山谷的另一边传过来。',
  '向导在岔路口停下来，指了指树梢间的一线亮色。再走一段，就能看见云海了。',
  '> 慢一点走，才看得见风从一片松林吹到另一片松林。',
  '## 山脊上的十分钟',
  '最后一段路没有树。风一下子大起来，背包上的带子在肩边拍打。我们在一块平坦的岩石上坐下，把保温壶里剩下的茶分了。',
  '太阳从远处的山背后升起来，云海里露出一座座青色的峰顶。出发时经过的那个村子，就在脚下的某一处。'
]
const samples = [
  ['~/Documents/山野手记', [
    ['徒步随笔', '山路与云海', article],
    ['徒步随笔', '溪谷里的夏天', ['溪谷里的夏天', '午后沿着溪水往上走。石头被晒得发烫，水却凉得让人只敢伸进去一只脚。', '## 上游', '穿过一片竹林，河道突然变窄，水声从山壁上反弹回来。']],
    ['徒步随笔', '林间小径', ['林间小径', '沿着白桦树上的红布条，一直走到林场旧址。']],
    ['路线规划', '周末徒步计划', ['周末徒步计划', '周六清晨在车站集合，乘第一班车到山脚。', '## 随身装备', '雨衣、头灯、水和简餐。山脊风大，多带一件薄外套。']],
    ['路线规划', '山脊线地图', ['山脊线地图', '西坡有两段碎石路，雨天可以从北边的林道绕行。']],
    ['灵感收集', '风的声音', ['风的声音', '分别录一段山顶、竹林、海边的风声。']],
    ['旅行归档', '秋日小记', ['秋日小记', '十月的最后一个周末，去河谷看红叶。']],
    ['', '装备清单', ['装备清单', '把急救包和头灯放在背包最上层。']]
  ]],
  ['~/Projects/产品设计', [
    ['产品方案', '搜索体验优化', ['搜索体验优化', '当读者只记得文中的一句话时，搜索结果应该让他看见这句话前后的内容。', '## 试用任务', '在三十篇游记里找出木桥所在的那段路，记下用了几次搜索，以及最有帮助的线索。', '## 结果呈现', '按文档归组，每一处命中保留前后各一行。点击结果后，编辑器定位到对应段落。']],
    ['产品方案', '版本规划', ['版本规划', '本周先试用正文搜索，下周整理访谈记录。']],
    ['用户研究', '访谈提纲', ['访谈提纲', '上一次找一篇旧稿是什么时候？你最先想起来的是什么？']],
    ['', '发布日志', ['发布日志', '把发布前后的搜索结果并排放在这里。']]
  ]],
  ['~/Documents/阅读笔记', [
    ['文学', '山居岁月', ['山居岁月', '这次读得很慢。隔了两周再打开书，最先想起的还是那间厨房，和窗外一棵被风吹斜的树。', '## 随手记', '写一个地方，可以先从桌子上的物件开始。']],
    ['文学', '远方的灯塔', ['远方的灯塔', '第三遍读到结尾，才注意到开头那束光。']],
    ['待阅读', '冬日书单', ['冬日书单', '找两本山林题材的散文集。']]
  ]],
  ['~/Library/Mobile Documents/灵感收集', [
    ['选题', '城市的另一面', ['城市的另一面', '在同一个路口，从清晨到深夜，每隔一小时拍一张照片。', '## 清晨', '早点铺拉起卷帘门，送报的车从画面里经过。']],
    ['选题', '声音地图', ['声音地图', '把每天上班路上经过的声音画成一张地图。']],
    ['', '一闪而过的句子', ['一闪而过的句子', '一艘渡轮把江面上所有的灯都摇碎了。']]
  ]],
  ['~/Desktop/旅行旧稿', [['', '海岛日记', ['海岛日记', '渡船到港时刚好日落，灯塔亮了一瞬。']]], true],
  ['~/Documents/旧项目/项目归档', [['', '项目回顾', ['项目回顾', '春天开始的项目，在入秋前告一段落。']]], true]
]
const suggestions = [
  '~/Documents/生活日记', '~/Projects/设计周刊', '~/Work/阅读笔记', '~/Documents/摄影计划'
]
function workspace(id, path, entries = [], missing = false) {
  const files = entries.map(([dir, name, lines]) => ({
    dir, name: name + '.md', scroll: 0,
    blocks: lines.map(line => {
      if (line === '@山景') return { tag: 'img' }
      if (line.startsWith('## ')) return { tag: 'h2', text: line.slice(3) }
      if (line.startsWith('> ')) return { tag: 'blockquote', text: line.slice(2) }
      return { tag: line === name ? 'h1' : 'p', text: line }
    })
  }))
  return { id, path, files, missing, tabs: files.slice(0, 2).map((_, i) => i),
    current: files.length ? 0 : null, closed: [], mode: 'edit', removed: false }
}
function initial() {
  return { spaces: samples.map((item, id) => workspace(id, ...item)), active: 0, dark: false }
}
const storeKey = 'sprig:prototype:workspaces:v1'
function restore() {
  try { return JSON.parse(localStorage.getItem(storeKey)) ?? initial() }
  catch { return initial() }
}
let data = restore()
let persisted = true
function save() {
  try { localStorage.setItem(storeKey, JSON.stringify(data)); persisted = true }
  catch { persisted = false }
}
const listed = () => data.spaces.filter(w => !w.removed)
const live = () => listed().filter(w => !w.missing)
const active = () => data.spaces[data.active]
const current = () => active()?.files[active().current]
const narrow = matchMedia('(max-width: 860px)')
const shortcut = navigator.platform.includes('Mac') ? '⌘⇧K' : 'Ctrl+Shift+K'
const menu = $('menu')
const query = $('query')
const modal = $('modal')
let keyboardIndex = -1
let managing = false

// 切换器只改变当前索引。目录、打开的文档和草稿均归各自的工作区所有。
function setPanel(show) {
  $('files').hidden = !show
  $('scrim').hidden = !show
  $('sidebar').setAttribute('aria-expanded', show)
  $('showFiles').setAttribute('aria-pressed', show)
  if (!show) hideMenu()
}
function showMenu() {
  setPanel(true)
  managing = false
  query.value = ''
  menu.hidden = false
  $('trigger').setAttribute('aria-expanded', true)
  renderList()
  query.focus({ preventScroll: true })
}
function hideMenu(focus = false) {
  menu.hidden = true
  $('trigger').setAttribute('aria-expanded', false)
  if (focus) $('trigger').focus({ preventScroll: true })
}
function renderTrigger() {
  const w = active()
  const mark = !w ? icon('folder') : w.missing ? icon('missing') : folder(w.path)
  $('trigger').innerHTML = mark + shorten(w ? basename(w.path) : '选择工作区') + icon('select')
  $('trigger').title = (w ? w.path + ' · ' : '') + '切换工作区 (' + shortcut + ')'
  $('trigger').setAttribute('aria-label', '切换工作区，当前为' + (w ? basename(w.path) : '未选择'))
}
function renderList() {
  const q = query.value.trim().toLowerCase()
  $('searchBar').hidden = $('menuEnd').hidden = managing
  $('manager').hidden = !managing
  menu.setAttribute('aria-label', managing ? '管理工作区' : '切换工作区')
  $('erase').hidden = !query.value
  $('escape').hidden = !!query.value
  const valid = live().filter(w => w.path.toLowerCase().includes(q))
  const broken = listed().filter(w => w.missing)
  let html = ''
  if (!managing) {
    html += `<div class="group"><span>可用工作区 <small>${live().length}</small></span>
      ${broken.length ? '<button id="manage" aria-label="管理工作区">管理</button>' : ''}</div>`
    html += valid.map(w => `<button class="row" data-switch="${w.id}" aria-current="${w === active()}" title="${esc(w.path)}">
      ${folder(w.path)}${caption(w.path)}${w === active() ? icon('check', 'tick') : ''}</button>`).join('')
    if (!valid.length) html += `<div class="no-match">${q ? '没有匹配的工作区' : '暂无可用工作区'}</div>`
  } else if (broken.length) {
    html += `<div class="group"><span>已失效 <small>${broken.length}</small></span>
      ${broken.length > 1 ? '<button id="removeAll">全部移除</button>' : ''}</div>`
    html += broken.map(w => `<div class="unavailable">
      <button class="row" data-repair="${w.id}" aria-label="重新定位 ${esc(basename(w.path))}" title="重新定位">
        ${icon('missing', 'missing')}${caption(w.path)}${w === active() ? icon('check', 'tick') : ''}</button>
      <button class="remove" data-remove="${w.id}" aria-label="移除 ${esc(basename(w.path))}" title="仅从工作区列表移除">移除</button></div>`).join('')
  }
  $('results').innerHTML = html || '<div class="no-match">没有失效工作区</div>'
  keyboardIndex = -1
  $('add').classList.remove('target')
  $('results').scrollTop = 0
}
function rememberPosition() {
  if (current()) current().scroll = $('scroll').scrollTop
}
function switchTo(w) {
  if (!w || w.removed || w.missing) return
  rememberPosition()
  hideMenu(true)
  if (narrow.matches) setPanel(false)
  if (w === active()) return
  data.active = w.id
  $('fileQuery').value = ''
  render()
}
$('trigger').onclick = () => menu.hidden ? showMenu() : hideMenu(true)
$('sidebar').onclick = $('showFiles').onclick = () => setPanel($('files').hidden)
$('scrim').onclick = () => setPanel(false)
$('findFile').onclick = () => { setPanel(true); $('fileQuery').focus() }
query.oninput = renderList
$('backToList').onclick = () => { managing = false; refreshMenu() }
$('erase').onclick = () => { query.value = ''; renderList(); query.focus() }
$('results').onclick = e => {
  const b = e.target.closest('button')
  if (!b) return
  if (b.id === 'manage') { managing = true; refreshMenu() }
  if (b.hasAttribute('data-switch')) switchTo(data.spaces[b.dataset.switch])
  if (b.hasAttribute('data-repair')) pickFolder(data.spaces[b.dataset.repair])
  if (b.hasAttribute('data-remove')) requestRemoval([data.spaces[b.dataset.remove]])
  if (b.id === 'removeAll') requestRemoval(listed().filter(w => w.missing))
}
document.addEventListener('pointerdown', e => {
  if (modal.open || e.target.closest('#switcher, #toast')) return
  hideMenu()
})
document.addEventListener('focusin', e => {
  if (!menu.hidden && !modal.open && !e.target.closest('#switcher, #toast')) hideMenu()
})
document.addEventListener('keydown', e => {
  if (e.isComposing || modal.open) return
  if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    if (menu.hidden) showMenu()
    else hideMenu(true)
  } else if (e.key === 'Escape') {
    if (!menu.hidden && managing) $('backToList').click()
    else if (!menu.hidden) hideMenu(true)
    else if (narrow.matches) setPanel(false)
  } else if (!menu.hidden && !managing && ['ArrowDown','ArrowUp','Enter'].includes(e.key)) {
    const rows = [...menu.querySelectorAll('.row'), $('add')]
    if (e.key === 'Enter') {
      if (e.target !== query) return
      e.preventDefault()
      if (keyboardIndex !== -1 || (query.value.trim() && rows.length > 1)) rows[Math.max(keyboardIndex, 0)].click()
      return
    }
    e.preventDefault()
    if (e.target !== query) keyboardIndex = rows.indexOf(e.target)
    keyboardIndex = e.key === 'ArrowDown' ? (keyboardIndex + 1) % rows.length :
      (keyboardIndex <= 0 ? rows.length - 1 : keyboardIndex - 1)
    query.focus({ preventScroll: true })
    rows.forEach((row, i) => row.classList.toggle('target', i === keyboardIndex))
    rows[keyboardIndex].scrollIntoView({ block: 'nearest' })
  }
})
narrow.addEventListener('change', () => setPanel(!narrow.matches || !menu.hidden))

// 仅在原型列表里隐藏记录，不访问路径。再次添加相同路径也能恢复演示内容。
const toast = $('toast')
let dismiss
function notify(text, undo) {
  clearTimeout(dismiss)
  toast.innerHTML = `<span>${esc(text)}</span>` +
    (undo ? '<button class="undo">撤销</button>' : '') +
    `<button aria-label="关闭提示">${icon('x')}</button>`
  toast.hidden = false
  toast.onclick = e => {
    const button = e.target.closest('button')
    if (!button) return
    toast.hidden = true
    if (button.classList.contains('undo')) undo()
  }
  const startTimer = () => { dismiss = setTimeout(() => { toast.hidden = true }, undo ? 10000 : 3500) }
  toast.onmouseenter = toast.onfocusin = () => clearTimeout(dismiss)
  toast.onmouseleave = toast.onfocusout = startTimer
  startTimer()
}
function dialog(title, description, content, label, done, danger = false) {
  $('box').innerHTML = `<h2 id="modalTitle">${esc(title)}</h2>${description ? `<p>${description}</p>` : ''}${content}
    <div class="actions"><button id="cancel" class="action">${label ? '取消' : '关闭'}</button>
    ${label ? `<button id="confirm" class="action ${danger ? 'danger' : 'primary'}">${esc(label)}</button>` : ''}</div>`
  $('cancel').onclick = () => modal.close()
  if (label) $('confirm').onclick = done
  if (!modal.open) modal.showModal()
  $('cancel').focus()
}
modal.addEventListener('click', e => { if (e.target === modal) modal.close() })
function requestRemoval(items) {
  const remove = () => {
    if (modal.open) modal.close()
    const currentRemoved = items.includes(active())
    rememberPosition()
    for (const w of items) w.removed = true
    if (currentRemoved) {
      data.active = live()[0]?.id ?? null
      $('fileQuery').value = ''
      render()
    } else save()
    refreshMenu()
    const what = items.length > 1 ? items.length + ' 个失效工作区' : '「' + basename(items[0].path) + '」'
    notify('已移除' + what, () => {
      for (const w of items) w.removed = false
      save()
      if (menu.hidden) showMenu()
      managing = true
      refreshMenu()
    })
  }
  if (items.length === 1 && !items.includes(active())) return remove()
  const title = items.length === 1 ? '移除当前工作区？' : '从列表移除 ' + items.length + ' 个工作区？'
  let detail = ''
  if (items.includes(active())) detail = live().length ? '切换到「' + esc(basename(live()[0].path)) + '」' : ''
  dialog(title, detail, items.map(w => `<div class="location">${icon('missing', 'missing')}${caption(w.path)}</div>`).join(''),
    items.length === 1 ? '从列表移除' : '全部移除', remove, true)
}
function refreshMenu() {
  if (menu.hidden) return
  renderList()
  const focus = managing ? $('backToList') : query
  focus.focus({ preventScroll: true })
}

$('add').onclick = () => pickFolder()
function pickFolder(old) {
  const candidates = [...new Set(old ? ['~/Documents/已整理/' + basename(old.path), old.path]
    : [...suggestions, ...data.spaces.filter(w => w.removed).map(w => w.path)])]
  dialog(old ? '重新定位「' + basename(old.path) + '」' : '添加工作区', '',
    `<div id="pick"></div>
     <label class="path-input"><input aria-label="示例文件夹路径" id="path" autocomplete="off" placeholder="示例文件夹路径" spellcheck="false"></label>
     <div id="pathError" role="status"></div>`,
    old ? '更新位置' : '添加并切换', () => {
      const path = normalized()
      if (!available(path) || $('confirm').disabled) return
      let w = data.spaces.find(item => item.removed && item.path === path)
      if (old) {
        old.path = path
        old.missing = false
        w = old
      } else if (w) {
        w.missing = w.removed = false
      } else {
        w = workspace(data.spaces.length, path)
        data.spaces.push(w)
      }
      modal.close()
      toast.hidden = true
      if (old) {
        if (w === active() || !active()) {
          rememberPosition()
          data.active = w.id
          render()
        } else save()
        refreshMenu()
        notify('已更新「' + basename(w.path) + '」的位置')
      } else {
        switchTo(w)
        notify('已添加「' + basename(w.path) + '」')
      }
    })
  const input = $('path')
  const normalized = () => input.value.trim().replace(/\/{2,}/g, '/').replace(/\/$/, '')
  const available = path => !data.spaces.some(w => w !== old && w.path === path && (old || !w.removed))
  $('pick').innerHTML = candidates.map((path, i) => `
    <button class="row" data-index="${i}" ${available(path) ? '' : 'disabled'}>
      ${folder(path)}${caption(path)}${available(path) ? icon('check', 'tick') : '<em>已添加</em>'}
    </button>`).join('')
  function validate() {
    const path = normalized()
    const valid = /^(~?\/)\S/.test(path) && !path.split('/').some(part => part === '.' || part === '..')
    $('pathError').textContent = !path ? '' : !valid ? '请填写以 ~/ 或 / 开头的文件夹路径。'
      : !available(path) ? '该路径已在工作区列表中。' : ''
    $('confirm').disabled = !valid || !available(path)
    $('pick').querySelectorAll('button').forEach((button, i) => {
      const checked = candidates[i] === path && !button.disabled
      button.setAttribute('aria-pressed', checked)
      const mark = button.querySelector('.tick')
      if (mark) mark.style.display = checked ? '' : 'none'
    })
  }
  $('pick').onclick = e => {
    const b = e.target.closest('button')
    if (!b || b.disabled) return
    input.value = candidates[b.dataset.index]
    validate()
  }
  input.oninput = validate
  input.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) $('confirm').click() }
  validate()
}
function reset() {
  dialog('清除修改并重置演示？', '', '', '重置演示', () => {
    modal.close()
    toast.hidden = true
    data = initial()
    $('fileQuery').value = ''
    render()
    showMenu()
  }, true)
}
$('demo').onclick = $('options').onclick = () => {
  const w = active()
  dialog('演示选项', '', `
    <button class="option" id="simulate" ${w && !w.missing ? '' : 'disabled'}>模拟当前工作区失效</button>
    <button class="option" id="resetDemo">重置演示</button>`)
  $('resetDemo').onclick = reset
  $('simulate').onclick = () => {
    modal.close()
    w.missing = true
    renderWarning()
    renderTrigger()
    save()
    showMenu()
  }
}

// 可编辑样稿，用来检验切换前后的工作状态。
function renderWarning() {
  const w = active()
  $('warning').hidden = !w?.missing
  if (!w?.missing) return
  $('warning').innerHTML = `<span>当前工作区已失效</span>
    <button id="locateNow">重新定位</button><button id="removeNow">移除</button>`
  $('locateNow').onclick = () => pickFolder(w)
  $('removeNow').onclick = () => requestRemoval([w])
}
function renderTabs() {
  const w = active()
  $('create').disabled = !w
  $('tabs').innerHTML = w ? w.tabs.map(i => {
    const name = w.files[i].name
    return `<div class="tab" data-selected="${i === w.current}">
      <button aria-current="${i === w.current}" title="${esc(name)}" data-open="${i}">${icon('hash')}${shorten(name)}</button>
      <button data-close="${i}" aria-label="关闭 ${esc(name)}">${icon('x')}</button></div>`
  }).join('') : ''
  $('tabs').querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
function openDoc(index) {
  const w = active()
  rememberPosition()
  if (!w.tabs.includes(index)) w.tabs.push(index)
  w.current = index
  if (narrow.matches) setPanel(false)
  render()
}
$('tabs').onclick = e => {
  const b = e.target.closest('button')
  if (!b) return
  if (b.hasAttribute('data-open')) return openDoc(+b.dataset.open)
  const w = active()
  const index = +b.dataset.close
  rememberPosition()
  const pos = w.tabs.indexOf(index)
  w.tabs.splice(pos, 1)
  if (index === w.current) w.current = w.tabs[pos] ?? w.tabs.at(-1) ?? null
  render()
}
function renderTree() {
  const w = active()
  const q = $('fileQuery').value.trim().toLowerCase()
  const tree = $('tree')
  if (!w || !w.files.length) {
    tree.innerHTML = '<div class="no-match">' + (w ? '还没有文档' : '请选择工作区') + '</div>'
    return
  }
  const groups = new Map()
  w.files.forEach((file, i) => {
    if (!(file.dir + '/' + file.name).toLowerCase().includes(q)) return
    if (!groups.has(file.dir)) groups.set(file.dir, [])
    groups.get(file.dir).push(i)
  })
  tree.innerHTML = [...groups.entries()].map(([name, files]) => {
    const rows = files.map(index => `<button class="doc" data-open="${index}" aria-current="${index === w.current}">
      ${icon('file')}${shorten(w.files[index].name)}</button>`).join('')
    if (!name) return rows
    const open = !!q || !w.closed.includes(name)
    return `<button class="dir" data-folder="${esc(name)}" aria-expanded="${open}">${icon('chevron')}${folder(name)}${shorten(name)}</button>
      ${open ? '<div class="children">' + rows + '</div>' : ''}`
  }).join('') || '<div class="no-match">没有匹配的文档</div>'
}
$('fileQuery').oninput = renderTree
$('tree').onclick = e => {
  const b = e.target.closest('button')
  if (!b) return
  if (b.hasAttribute('data-open')) return openDoc(+b.dataset.open)
  const w = active()
  const dir = b.dataset.folder
  if ($('fileQuery').value) $('fileQuery').value = ''
  if (w.closed.includes(dir)) w.closed.splice(w.closed.indexOf(dir), 1)
  else w.closed.push(dir)
  renderTree()
  save()
}
function renderStatus() {
  const file = current()
  $('count').textContent = file ? Array.from(file.blocks.map(b => b.text).join('')).length + ' 字符' : ''
  $('status').textContent = persisted ? '' : '未保存'
}
function renderDoc() {
  const w = active()
  const file = current()
  $('crumbs').innerHTML = `<button id="fromPath" title="切换工作区 (${shortcut})">${icon('folder')}${shorten(w ? basename(w.path) : '选择工作区')}</button>` +
    (file?.dir ? icon('chevron') + `<span class="dir-crumb ellipsis">${esc(file.dir)}</span>` : '') +
    (file ? icon('chevron') + shorten(file.name) : '')
  $('fromPath').onclick = showMenu
  $('modes').hidden = !file
  for (const b of $('modes').children) b.setAttribute('aria-pressed', b.dataset.mode === w?.mode)
  if (!file) {
    $('article').innerHTML = `<div class="empty">
      <h2>${w ? esc(basename(w.path)) : '选择工作区'}</h2>
      ${w ? `<p>${esc(w.path)}</p>` : ''}
      <button class="primary action" id="start">${w ? '新建文档' : '添加工作区'}</button>
      <button class="action" id="openList">切换工作区</button></div>`
    $('start').onclick = () => w ? createDoc() : pickFolder()
    $('openList').onclick = showMenu
    return
  }
  $('article').innerHTML = file.blocks.map(({ tag, text }, i) => {
    if (tag === 'img') return '<img src="ridge.svg" alt="晨雾中的群山与松林" draggable="false">'
    return `<${tag} data-block="${i}" contenteditable="${w.mode === 'edit' ? 'plaintext-only' : 'false'}"
      spellcheck="false" data-hint="${i === 0 ? '标题' : '在这里写下正文…'}">${esc(text)}</${tag}>`
  }).join('')
  $('scroll').scrollTop = file.scroll
}
function createDoc() {
  const w = active()
  let number = 1
  while (w.files.some(file => file.name === '未命名 ' + number + '.md')) number++
  w.files.push({ dir: '', name: '未命名 ' + number + '.md', scroll: 0, blocks: [{tag:'h1', text:''}, {tag:'p', text:''}] })
  w.mode = 'edit'
  $('fileQuery').value = ''
  openDoc(w.files.length - 1)
  $('article').firstElementChild.focus()
}
$('create').onclick = createDoc
$('article').oninput = e => {
  const block = e.target.closest('[data-block]')
  if (!block) return
  current().blocks[block.dataset.block].text = block.innerText
  save()
  renderStatus()
}
$('modes').onclick = e => {
  const b = e.target.closest('button')
  if (!b) return
  rememberPosition()
  active().mode = b.dataset.mode
  renderDoc()
  save()
}
$('theme').onclick = () => {
  data.dark = !data.dark
  renderTheme()
  save()
}
function renderTheme() {
  document.documentElement.classList.toggle('dark', data.dark)
  $('theme').innerHTML = icon(data.dark ? 'sun' : 'moon')
}
function render() {
  renderTheme()
  renderTrigger()
  renderTree()
  renderTabs()
  renderWarning()
  renderDoc()
  save()
  renderStatus()
}
window.addEventListener('pagehide', () => { rememberPosition(); save() })
render()
showMenu()
