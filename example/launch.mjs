// Optional transport for a compatible authenticated command. See benchmark/agent.mjs.
import { transport } from '../benchmark/agent.mjs'
import { performance } from 'node:perf_hooks'

const { AGENT_CLI, AGENT_MODEL } = process.env
if (!AGENT_CLI || !AGENT_MODEL) throw Error('Set AGENT_CLI and AGENT_MODEL first')
const calls = []
const launch = transport(AGENT_CLI, AGENT_MODEL, performance.now() + 300000, calls)
export async function invoke(context, work) {
  const result = launch(context, work)
  const { input, output } = calls.at(-1)
  if (input != null && output != null) result.tokens = input + output
  return result
}
