import { autoUpdate, computePosition, flip, offset, shift, size, type VirtualElement } from '@floating-ui/dom'

// 编辑区和右键菜单都使用视口坐标。先选空间更大的一侧，再限制内部滚动区。
export function positionPopup(anchor: VirtualElement, panel: HTMLElement, gap = 8) {
  const padding = 16
  return autoUpdate(anchor, panel, async () => {
    const { x, y } = await computePosition(anchor, panel, {
      strategy: 'fixed',
      placement: 'bottom-start',
      middleware: [
        offset(gap),
        flip({ padding }),
        shift({ padding }),
        size({
          padding,
          apply({ availableHeight }) {
            panel.style.setProperty('--available-height', Math.max(0, availableHeight) + 'px')
          }
        })
      ]
    })
    Object.assign(panel.style, { left: x + 'px', top: y + 'px' })
  })
}
