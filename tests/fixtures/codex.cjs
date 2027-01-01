const { appendFileSync } = require('node:fs')
const { createInterface } = require('node:readline')
const send = value => console.log(JSON.stringify(value))
const reply = (id, result) => send({ id, result })
const threadId = 'sample'
const turn = { id: 'test', status: 'completed' }
function finish() {
  send({ method: 'turn/completed', params: { threadId, turn } })
}
createInterface({ input: process.stdin }).on('line', line => {
  const { method, id, params, result } = JSON.parse(line)
  if (method) appendFileSync(process.env.SPRIG_CALLS, method + '\n')
  if (id === 'proposal') {
    if (!result.success) { appendFileSync(process.env.SPRIG_CALLS, JSON.stringify(result)); process.exit(1) }
    return finish()
  }
  if (id == null) return
  if (method === 'account/read') return reply(id, { account: {}, requiresOpenaiAuth: false })
  if (method === 'model/list') return reply(id, { data: [
    { model: 'test', displayName: '试验', supportedReasoningEfforts: [] }
  ] })
  if (method === 'config/read') return reply(id, { config: {} })
  if (method === 'thread/read') return reply(id, { thread: { turns: [] } })
  if (method === 'thread/start') return reply(id, { thread: { id: threadId } })
  if (method === 'turn/start') {
    reply(id, { turn })
    const context = params.additionalContext?.sprig
    if (!context) {
      send({ method: 'item/agentMessage/delta', params: { threadId, turnId: turn.id, itemId: 'a', delta: '计划' } })
      return finish()
    }
    const { current } = JSON.parse(context.value)
    setTimeout(() => send({ id: 'proposal', method: 'item/tool/call', params: {
      threadId, turnId: turn.id, tool: 'propose_edit', arguments: { path: current.path, edits: [
        { before: '我们将会在', after: '我们' },
        { before: '20 人', after: '200 人' }
      ] }
    } }), 15)
    return
  }
  reply(id, {})
})
