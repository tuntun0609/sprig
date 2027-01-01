import { expect, test } from 'bun:test'
import { createReview } from '../src/renderer/review'
import { decideReview, isDirty } from '../src/renderer/useWorkspace'
import { assistantVisible, panelPreference } from '../src/renderer/panels'

const saved = { title: '旧名', text: '# 标题\n\n我们将会在下周发布。\n\n邀请 20 人。' }
const draft = { title: '新名', text: saved.text.replace('标题', '新标题') }
const review = createReview({ path: '旧名.md', before: draft.text, after: '# 新标题\n\n下周发布。\n\n邀请 200 人。' })
const tab = { id: 1, path: '旧名.md', saved, draft, mode: '编辑' as const, revision: 0, reviews: [review] }

test('乱序应用和撤销只更新草稿，保留手改标题、旧文件名和保存版本', () => {
  const accepted = decideReview(tab, review, 'applied', 1)
  expect(accepted.draft.text).toBe('# 新标题\n\n我们将会在下周发布。\n\n邀请 200 人。')
  const undone = decideReview(accepted, accepted.reviews![0], undefined, 1)
  expect(undone.draft).toEqual(draft)
  const rejected = decideReview(undone, undone.reviews![0], 'rejected', 1)
  const result = decideReview(rejected, rejected.reviews![0], 'applied')
  expect(result.draft).toEqual({ title: '新名', text: '# 新标题\n\n下周发布。\n\n邀请 20 人。' })
  expect(result.saved).toEqual(saved)
  expect(result.path).toBe('旧名.md')
  expect(isDirty(result)).toBeTrue()
})

test('外部重载后过期的建议不能覆盖当前文档', () => {
  const newer = { title: '旧名', text: '外部新内容' }
  const changed = { ...tab, draft: newer, saved: newer }
  expect(decideReview(changed, review, 'applied')).toEqual(changed)
  expect(isDirty(changed)).toBeFalse()
})

test('无保存偏好时默认只开文件树，已保存的展开或收起优先', () => {
  expect(panelPreference('files', null)).toBeTrue()
  expect(panelPreference('assistant', null)).toBeFalse()
  expect(panelPreference('splitAssistant', null)).toBeFalse()
  expect(panelPreference('assistant', 'true')).toBeTrue()
  expect(panelPreference('assistant', 'false')).toBeFalse()
})

test('分屏偏好独立，窄窗只看临时抽屉', () => {
  const wide = { desktop: true, normalPanel: true, splitPanel: false }
  expect(assistantVisible(wide)).toBeTrue()
  expect(assistantVisible({ ...wide, mode: '分屏' })).toBeFalse()
  const narrow = { ...wide, desktop: false }
  expect(assistantVisible(narrow)).toBeFalse()
  expect(assistantVisible({ ...narrow, drawer: 'assistant', mode: '分屏' })).toBeTrue()
  expect(assistantVisible({ ...narrow, drawer: 'files' })).toBeFalse()
})
