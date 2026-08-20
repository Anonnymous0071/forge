import { test, expect, beforeAll, afterAll } from "bun:test"
import { AgentSwarm, type AgentSpec, type AgentRunner, type SwarmTask } from "./agent-swarm"

const runner: AgentRunner = async (agent, task) => {
  await new Promise((r) => setTimeout(r, 10))
  return `[${agent.role}] ${task.description} -> resolved`
}

let swarm: AgentSwarm

beforeAll(() => {
  swarm = new AgentSwarm("swarm_session_1", { runner, maxParallel: 2 })
  const agents: AgentSpec[] = [
    { id: "a1", role: "researcher", provider: "openai", model: "gpt-5.6-luna", capabilities: ["search", "analyze"], maxConcurrency: 1 },
    { id: "a2", role: "coder", provider: "anthropic", model: "claude-opus-5", capabilities: ["code", "implement"], maxConcurrency: 1 },
    { id: "a3", role: "synthesizer", provider: "google", model: "gemini-3-pro", capabilities: ["summarize"], maxConcurrency: 1 },
  ]
  for (const a of agents) swarm.registerAgent(a)
})

afterAll(() => {}, { timeout: 5000 })

test("registers agents and submits tasks", () => {
  swarm.submitTask({ id: "t1", description: "search for API docs", dependencies: [], assignedAgent: "a1" })
  swarm.submitTask({ id: "t2", description: "implement the client code", dependencies: ["t1"], assignedAgent: "a2" })
  expect(swarm.getAgent("a1")?.role).toBe("researcher")
  expect(swarm.getTask("t2")?.dependencies).toContain("t1")
})

test("runs tasks respecting dependency order", async () => {
  const results = await swarm.run()
  expect(results.length).toBe(2)
  expect(swarm.getTask("t1")?.status).toBe("done")
  expect(swarm.getTask("t2")?.status).toBe("done")
  expect(swarm.getTask("t2")?.output).toContain("resolved")
})

test("merges completed tasks into synthesizer", () => {
  const merged = swarm.mergeToSynthesizer("a3", ["t1", "t2"], "Combined summary of search and code")
  expect(merged.merged).toBe(true)
  expect(merged.agentID).toBe("a3")
})

test("detects circular dependency", async () => {
  const s2 = new AgentSwarm("swarm_session_2", { runner, maxParallel: 1 })
  s2.registerAgent({ id: "x1", role: "planner", provider: "p", model: "m", capabilities: [], maxConcurrency: 1 })
  s2.submitTask({ id: "c1", description: "plan a", dependencies: ["c2"] })
  s2.submitTask({ id: "c2", description: "plan b", dependencies: ["c1"] })
  await expect(s2.run()).rejects.toThrow("Circular dependency")
})

test("reports status correctly", async () => {
  const st = swarm.status()
  expect(st.agents).toBe(3)
  expect(st.done).toBeGreaterThanOrEqual(2)
})

