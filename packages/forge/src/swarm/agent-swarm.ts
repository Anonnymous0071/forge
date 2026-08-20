import { initDAG, forkFrom, appendToBranch, mergeBranch, type ForkDAG, type BranchID } from "../fork/session-dag"

export type AgentRole = "researcher" | "coder" | "reviewer" | "planner" | "critic" | "synthesizer"

export interface AgentSpec {
  id: string
  role: AgentRole
  provider: string
  model: string
  capabilities: string[]
  maxConcurrency: number
}

export interface SwarmTask {
  id: string
  description: string
  assignedAgent?: string
  dependencies: string[]
  status: "pending" | "running" | "done" | "failed"
  output?: string
  error?: string
}

export interface SwarmResult {
  taskID: string
  agentID: string
  output: string
  merged: boolean
}

export type AgentRunner = (agent: AgentSpec, task: SwarmTask) => Promise<string>

export interface SwarmOptions {
  runner: AgentRunner
  maxParallel: number
}

export class AgentSwarm {
  private agents: Map<string, AgentSpec> = new Map()
  private tasks: Map<string, SwarmTask> = new Map()
  private runner: AgentRunner
  private maxParallel: number
  private dag: ForkDAG
  private agentBranches: Map<string, BranchID> = new Map()
  private taskAgent: Map<string, string> = new Map()

  constructor(sessionID: string, options: SwarmOptions) {
    this.runner = options.runner
    this.maxParallel = options.maxParallel
    this.dag = initDAG(sessionID, `swarm_${sessionID}`)
  }

  registerAgent(spec: AgentSpec): void {
    if (this.agents.has(spec.id)) return
    this.agents.set(spec.id, spec)
    const rootMsg = this.dag.branches.get(this.dag.activeBranch)!.messages[0]!
    const forked = forkFrom(this.dag, rootMsg, `agent_${spec.id}`)
    this.agentBranches.set(spec.id, forked.newBranch)
    this.dag = forked.dag
  }

  submitTask(task: Omit<SwarmTask, "status">): string {
    const full: SwarmTask = { ...task, status: "pending" }
    this.tasks.set(full.id, full)
    return full.id
  }

  getAgent(id: string): AgentSpec | undefined {
    return this.agents.get(id)
  }

  getTask(id: string): SwarmTask | undefined {
    return this.tasks.get(id)
  }

  private resolveOrder(): string[] {
    const ordered: string[] = []
    const visited = new Set<string>()
    const visiting = new Set<string>()
    const visit = (id: string) => {
      if (visited.has(id)) return
      if (visiting.has(id)) throw new Error(`Circular dependency detected at task ${id}`)
      visiting.add(id)
      const task = this.tasks.get(id)
      if (!task) throw new Error(`Unknown task ${id}`)
      for (const dep of task.dependencies) {
        if (!this.tasks.has(dep)) throw new Error(`Missing dependency ${dep} for task ${id}`)
        visit(dep)
      }
      visiting.delete(id)
      visited.add(id)
      ordered.push(id)
    }
    for (const id of this.tasks.keys()) visit(id)
    return ordered
  }

  async run(): Promise<SwarmResult[]> {
    const order = this.resolveOrder()
    const results: SwarmResult[] = []
    let cursor = 0
    while (cursor < order.length) {
      const batch: string[] = []
      for (const id of order.slice(cursor)) {
        const task = this.tasks.get(id)!
        const depsDone = task.dependencies.every((d) => this.tasks.get(d)?.status === "done")
        if (!depsDone) continue
        if (batch.length >= this.maxParallel) break
        batch.push(id)
      }
      if (batch.length === 0) {
        const stuck = order.slice(cursor).filter((id) => {
          const t = this.tasks.get(id)!
          return t.status === "pending" && t.dependencies.every((d) => this.tasks.get(d)?.status === "done")
        })
        if (stuck.length === 0) break
        cursor++
        continue
      }
      const settled = await Promise.allSettled(
        batch.map(async (id) => {
          const task = this.tasks.get(id)!
          task.status = "running"
          const agent = task.assignedAgent ? this.agents.get(task.assignedAgent) : this.pickAgent(task)
          if (!agent) throw new Error(`No agent available for task ${id}`)
          const output = await this.runner(agent, task)
          task.output = output
          task.status = "done"
          this.taskAgent.set(id, agent.id)
          const branch = this.agentBranches.get(agent.id)!
          this.dag = appendToBranch(this.dag, branch, `task_${id}`)
          results.push({ taskID: id, agentID: agent.id, output, merged: false })
          return id
        }),
      )
      for (let i = 0; i < settled.length; i++) {
        const r = settled[i]!
        if (r.status === "rejected") {
          const id = batch[i]!
          const task = this.tasks.get(id)!
          task.status = "failed"
          task.error = String(r.reason)
        }
      }
      cursor += batch.length
    }
    return results
  }

  private pickAgent(task: SwarmTask): AgentSpec | undefined {
    for (const agent of this.agents.values()) {
      if (agent.capabilities.some((c) => task.description.toLowerCase().includes(c.toLowerCase()))) {
        return agent
      }
    }
    return this.agents.values().next().value
  }

  mergeToSynthesizer(synthAgentID: string, taskIDs: string[], output: string): SwarmResult {
    const synth = this.agents.get(synthAgentID)
    if (!synth) throw new Error(`Unknown synthesizer agent ${synthAgentID}`)
    const synthBranch = this.agentBranches.get(synthAgentID)
    if (!synthBranch) throw new Error(`Synthesizer branch not initialized`)
    for (const tid of taskIDs) {
      const task = this.tasks.get(tid)
      if (!task || task.status !== "done") {
        throw new Error(`Task ${tid} not done, cannot merge`)
      }
      const agentID = this.taskAgent.get(tid)
      const srcBranch = agentID ? this.agentBranches.get(agentID) : undefined
      if (srcBranch && srcBranch !== synthBranch) {
        this.dag = mergeBranch(this.dag, srcBranch, synthBranch)
      }
    }
    this.dag = appendToBranch(this.dag, synthBranch, `merge_${Date.now()}`)
    return { taskID: `merge_${Date.now()}`, agentID: synthAgentID, output, merged: true }
  }

  getDAG(): ForkDAG {
    return this.dag
  }

  status(): { agents: number; tasks: number; done: number; failed: number } {
    let done = 0
    let failed = 0
    for (const t of this.tasks.values()) {
      if (t.status === "done") done++
      if (t.status === "failed") failed++
    }
    return { agents: this.agents.size, tasks: this.tasks.size, done, failed }
  }

  exportTrace(): string {
    return JSON.stringify(this.dag, null, 2)
  }
}

