import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import * as Popover from '@radix-ui/react-popover'
import { Check, ChevronDown, RotateCw, Search, Star, Zap } from 'kubai-icons-react/line'
import type { AI, Model, ModelSettings } from '../ai'
import { aiError } from './useGeneration'

type Catalog = Awaited<ReturnType<AI['models']>>
const efforts: Record<string, string> = {
  none: '关闭', minimal: '极低', low: '低', medium: '中', high: '高', xhigh: '超高', max: 'Max', ultra: 'Ultra', persistent: '持续'
}
const speeds: Record<string, string> = { priority: '快速', ultrafast: '极速', flex: '弹性' }

function preferences(item: Model, defaults: Catalog['defaults']): ModelSettings {
  const { model, supportedReasoningEfforts, serviceTiers } = item
  const effort = localStorage.getItem(`effort:${model}`) ?? defaults.effort
  const tier = localStorage.getItem(`tier:${model}`) ?? defaults.serviceTier ?? item.defaultServiceTier
  return {
    model,
    effort: supportedReasoningEfforts.some(e => e.reasoningEffort === effort) ? effort : item.defaultReasoningEffort,
    serviceTier: serviceTiers?.find(t => t.id === tier)?.id ?? null
  }
}

export function useModels(enabled: boolean) {
  const [favorites, setFavorites] = useState(() => new Set(localStorage.getItem('favoriteModels')?.split(' ').filter(Boolean)))
  const [catalog, setCatalog] = useState<Catalog>()
  const [settings, setSettings] = useState<ModelSettings>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function refresh() {
    setLoading(true)
    setError('')
    try {
      const data = await window.sprig.ai.models()
      const saved = localStorage.getItem('codexModel')
      const model = data.models.find(m => m.model === saved)
        ?? data.models.find(m => m.model === data.defaults.model)
        ?? data.models.find(m => m.isDefault) ?? data.models[0]
      if (!model) throw new Error('Codex 没有返回可用模型')
      setCatalog(data)
      setSettings(preferences(model, data.defaults))
    } catch (error) {
      setError(aiError(error))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (enabled && !catalog && !loading && !error) void refresh()
  }, [enabled, catalog, loading, error])

  function select(next: ModelSettings) {
    localStorage.setItem('codexModel', next.model)
    if (next.effort) localStorage.setItem(`effort:${next.model}`, next.effort)
    localStorage.setItem(`tier:${next.model}`, next.serviceTier ?? '')
    setSettings(next)
  }

  function favorite(id: string) {
    const next = new Set(favorites)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setFavorites(next)
    localStorage.setItem('favoriteModels', [...next].join(' '))
  }

  return { catalog, settings, select, refresh, loading, error, favorites, favorite }
}

export type Models = ReturnType<typeof useModels>

function navigate(event: KeyboardEvent<HTMLDivElement>) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  const rows = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=radio]')]
  if (!rows.length) return
  event.preventDefault()
  const index = rows.indexOf(event.target as HTMLButtonElement)
  const next = event.key === 'ArrowDown' ? index + 1 : Math.max(0, index) - 1
  rows[(next + rows.length) % rows.length].focus()
}

export default function ModelPicker({ models }: { models: Models }) {
  const { catalog, settings, select, refresh, loading, error, favorites, favorite } = models
  const current = catalog?.models.find(m => m.model === settings?.model)
  const [query, setQuery] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const levels = useRef<HTMLDivElement>(null)
  if (loading) return <div className="model-picker">获取模型中…</div>
  if (error) return <div className="model-picker" title={error}>
    <span>{current?.displayName ?? 'Codex 默认'} · 获取模型失败</span>
    <button onClick={refresh}>重试</button>
  </div>
  if (!catalog || !current || !settings) return null

  const effort = settings.effort && (efforts[settings.effort] ?? settings.effort)
  const tiers = current.serviceTiers ?? []
  const filter = query.trim().toLowerCase()
  const matches = catalog.models.filter(m => (m.displayName + ' ' + m.model).toLowerCase().includes(filter))
    .sort((a, b) => Number(favorites.has(b.model)) - Number(favorites.has(a.model)))

  const choose = (model: Model) => {
    select(preferences(model, catalog.defaults))
    requestAnimationFrame(() => levels.current?.querySelector<HTMLButtonElement>('[aria-checked=true]')?.focus())
  }

  return <div className="model-picker">
    <Popover.Root onOpenChange={() => setQuery('')}>
      <Popover.Trigger className="model-trigger" title="模型与推理强度">
        <span>{current.displayName}</span>
        {effort && <small>{effort}</small>}
        {settings.serviceTier && <Zap />}
        <ChevronDown />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="model-menu" aria-label="模型与推理强度" side="top" align="start"
          sideOffset={8} collisionPadding={16}>
          <div className="model-column" onKeyDown={navigate}>
            <div className="model-search">
              <Search />
              <input type="search" ref={search} aria-label="搜索模型" placeholder="搜索模型…" value={query}
                onChange={e => setQuery(e.target.value)}
                onKeyDown={e => {
                  if (e.nativeEvent.isComposing) return
                  if (e.key === 'Enter' && matches[0]) choose(matches[0])
                  if (e.key === 'ArrowRight' && e.currentTarget.selectionStart === query.length) choose(filter ? matches[0] ?? current : current)
                }} />
              <button title="刷新模型列表" onClick={refresh}><RotateCw /></button>
            </div>
            <div className="model-list" role="radiogroup" aria-label="Codex 模型">
              {!matches.length && <p role="status">没有匹配的模型</p>}
              {matches.map(m => <div className="model-row" key={m.model}>
                <button role="radio" aria-checked={m.model === current.model} onClick={() => choose(m)}
                  onKeyDown={e => { if (e.key === 'ArrowRight') choose(m) }}>
                  <span>{m.displayName}</span>{m.model === current.model && <Check />}
                </button>
                <button className="favorite" aria-pressed={favorites.has(m.model)}
                  title={favorites.has(m.model) ? '取消收藏' : '收藏模型'} onClick={() => favorite(m.model)}><Star /></button>
              </div>)}
            </div>
          </div>
          <div className="model-options" onKeyDown={e => {
            if (e.key === 'ArrowLeft' && e.target instanceof HTMLButtonElement) search.current?.focus()
            else if (!(e.target instanceof HTMLSelectElement)) navigate(e)
          }}>
            <div className="model-heading">推理强度</div>
            <div ref={levels} role="radiogroup" aria-label="推理强度">
              {current.supportedReasoningEfforts.map(({ reasoningEffort: id, description }) =>
                <button key={id} role="radio" aria-checked={id === settings.effort} title={description}
                  onClick={() => select({ ...settings, effort: id })}>
                  <span>{efforts[id] ?? id}</span>
                  {id === settings.effort ? <Check /> : id === current.defaultReasoningEffort && <small aria-hidden="true">默认</small>}
                </button>)}
              {!current.supportedReasoningEfforts.length && <p>此模型不支持调节</p>}
            </div>
            {!!tiers.length && <label className="model-speed" title="加速可能消耗更多额度">
              <Zap />速度
              <select aria-label="生成速度" value={settings.serviceTier ?? ''}
                onChange={e => select({ ...settings, serviceTier: e.target.value || null })}>
                <option value="">标准</option>
                {tiers.map(({ id, name }) => <option key={id} value={id}>{speeds[id] ?? name}</option>)}
              </select>
            </label>}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  </div>
}
