import { useEffect, useRef, useState } from 'react'
import type { AI, Progress } from '../ai'

export function aiError(error: unknown) {
  return String(error).replace(/^.*?Error: (?:Error invoking remote method '[^']+': Error: )?/, '')
}

export function useGeneration() {
  const current = useRef('')
  const [running, setRunning] = useState(false)
  const [output, setOutput] = useState('')
  const [error, setError] = useState('')

  function cancel() {
    if (current.current) void window.sprig.ai.cancel(current.current)
    current.current = ''
    setRunning(false)
    setOutput('')
  }

  useEffect(() => () => {
    if (current.current) void window.sprig.ai.cancel(current.current)
    current.current = ''
  }, [])

  async function run(request: (id: string) => ReturnType<AI['chat']>, progress?: (event: Progress) => void) {
    if (current.current) return
    const id = current.current = crypto.randomUUID()
    const off = window.sprig.ai.onEvent(event => {
      if (event.id !== id || current.current !== id) return
      if ('text' in event) setOutput(event.text)
      else progress?.(event)
    })
    setRunning(true)
    setOutput('')
    setError('')
    try {
      const result = await request(id)
      if (id !== current.current) return
      return result
    } catch (error) {
      if (id === current.current) {
        setOutput('')
        setError(aiError(error))
      }
    } finally {
      off()
      if (id === current.current) {
        current.current = ''
        setRunning(false)
      }
    }
  }

  return { run, cancel, running, output, error, setError }
}
