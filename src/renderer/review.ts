import { diffLines } from 'diff'
import type { Proposal } from '../ai'

export type Decision = 'applied' | 'rejected' | undefined
type Block = { from: number; before: string; after: string; decision?: Decision }
export type Review = { proposal: Proposal; blocks: Block[] }

export function createReview(proposal: Proposal): Review {
  const { before, after, ranges = [{ from: 0, to: before.length, text: after }] } = proposal
  const blocks: Block[] = []
  for (const { from, to, text } of ranges) {
    const original = before.slice(from, to)
    if (original === text) continue
    // 保留独立的编辑范围；一处编辑跨越未修改的行时，再按行拆分。
    const changes = diffLines(original, text, { timeout: 50 }) ?? [
      { removed: true, added: false, value: original }, { added: true, removed: false, value: text }
    ]
    let offset = from
    let block: Block | undefined
    for (const { added, removed, value } of changes) {
      if (!added && !removed) block = undefined
      else {
        if (!block) {
          block = { from: offset, before: '', after: '' }
          blocks.push(block)
        }
        if (added) block.after += value
        else block.before += value
      }
      if (!added) offset += value.length
    }
  }
  return { proposal, blocks }
}

// 始终用原文坐标重建，先接受后面的块也不会影响前面的定位。
export function reviewText({ proposal, blocks }: Review, includePending = false, start = 0, end = proposal.before.length) {
  let cursor = start
  let result = ''
  for (const block of blocks) {
    if (block.decision === 'rejected' || (!block.decision && !includePending)) continue
    result += proposal.before.slice(cursor, block.from) + block.after
    cursor = block.from + block.before.length
  }
  return result + proposal.before.slice(cursor, end)
}

// 只把展示范围扩到整行，同一行里的独立修改共用上下文，应用时仍用各自的原文坐标。
export function documentDiff({ proposal, blocks }: Review) {
  const source = proposal.before
  const groups: { start: number; end: number; first: number; blocks: Block[] }[] = []
  blocks.forEach((block, first) => {
    const { from, before, after } = block
    const start = from === 0 ? 0 : source.lastIndexOf('\n', from - 1) + 1
    const to = from + before.length
    const endsLine = (text: string) => text ? text.endsWith('\n') : start === from
    const newline = source.indexOf('\n', to)
    const end = endsLine(before) && endsLine(after) ? to : (newline < 0 ? source.length : newline + 1)
    const last = groups.at(-1)
    if (last && start < last.end) {
      last.blocks.push(block)
      last.end = Math.max(last.end, end)
    } else groups.push({ start, end, first, blocks: [block] })
  })

  let cursor = 0
  let oldLine = 1
  let newLine = 1
  const sections = groups.map(({ start, end, first, blocks }) => {
    const context = source.slice(cursor, start)
    const before = reviewText({ proposal, blocks }, false, start, end)
    const after = reviewText({ proposal, blocks }, true, start, end)
    const count = context.split('\n').length - 1
    const section = { context, count, before, after, oldLine, newLine, first, blocks }
    oldLine += count + before.split('\n').length - 1
    newLine += count + after.split('\n').length - 1
    cursor = end
    return section
  })
  return { sections, tail: source.slice(cursor), oldLine, newLine }
}
