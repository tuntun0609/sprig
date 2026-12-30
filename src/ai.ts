import type { DocumentFile } from './workspace'

export type RunStatus = 'inProgress' | 'completed' | 'failed' | 'interrupted'
export type Step = {
  id: string
  kind: 'search' | 'read' | 'note' | 'plan' | 'thinking' | 'tool' | 'reply'
  label: string
  path?: string
  detail?: string
  status: RunStatus
  durationMs?: number
}
export type Activity = { steps: Step[]; status: RunStatus; startedAt: number; durationMs?: number }
export type Proposal = {
  path: string
  before: string
  after: string
  ranges?: { from: number; to: number; text: string }[]
}
export type Message = { role: 'user' | 'assistant'; text: string; turnId?: string; quote?: string; activity?: Activity; proposal?: Proposal }
export type ChatSummary = { id: string; provider: string; title: string; updatedAt: number; snippet?: string }
export type ChatContext = {
  root: string
  current?: DocumentFile
  selection?: { text: string }
  drafts: DocumentFile[]
  history?: Message[]
  references?: string[]
}
export type Progress = { threadId: string; turnId: string } | { step: Step } | { durationMs: number }
export type AIEvent = { id: string } & ({ text: string } | Progress)
export type ModelSettings = { model: string; effort?: string; serviceTier: string | null }
export type Model = {
  model: string
  displayName: string
  isDefault: boolean
  defaultReasoningEffort: string
  supportedReasoningEfforts: { reasoningEffort: string; description: string }[]
  defaultServiceTier?: string | null
  serviceTiers?: { id: string; name: string; description: string }[]
}

export interface AI {
  status(): Promise<void>
  models(): Promise<{ models: Model[]; defaults: Partial<ModelSettings> }>
  sessions(cursor: string | null, query?: string): Promise<{ data: ChatSummary[]; nextCursor: string | null }>
  history(threadId: string): Promise<Message[]>
  deleteSession(threadId: string): Promise<void>
  chat(id: string, threadId: string | null, message: string, context: ChatContext, settings?: ModelSettings): Promise<{ threadId: string; text: string; proposal?: Proposal }>
  edit(id: string, selection: string, instruction: string, settings?: ModelSettings): Promise<{ threadId: string; text: string }>
  cancel(id: string): Promise<void>
  onEvent(listener: (event: AIEvent) => void): () => void
}
