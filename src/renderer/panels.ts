const defaults = { files: true, assistant: false, splitAssistant: false }
export type Panel = keyof typeof defaults

export function panelPreference(name: Panel, saved: string | null) {
  return saved === null ? defaults[name] : saved === 'true'
}

export function assistantVisible(layout: {
  desktop: boolean
  drawer?: 'files' | 'assistant'
  mode?: '分屏' | '编辑' | '源码'
  normalPanel: boolean
  splitPanel: boolean
}) {
  if (!layout.desktop) return layout.drawer === 'assistant'
  return layout.mode === '分屏' ? layout.splitPanel : layout.normalPanel
}
