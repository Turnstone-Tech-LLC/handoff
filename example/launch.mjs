// Optional transport for a compatible authenticated command. See benchmark/agent.mjs.
import { transport } from '../benchmark/agent.mjs'
import { performance } from 'node:perf_hooks'

const { AGENT_CLI, AGENT_MODEL } = process.env
if (!AGENT_CLI || !AGENT_MODEL) throw Error('Set AGENT_CLI and AGENT_MODEL first')
const calls = []
const deadline = performance.now() + 300000
export async function invoke(context, work, measure, selection) {
  const launch = transport(
    AGENT_CLI,
    selection?.model ?? AGENT_MODEL,
    deadline,
    calls,
    selection?.effort ?? 'medium',
  )
  return launch(context, work, measure)
}
