import { Schema } from "effect"

export type ForkPointID = string & { readonly __brand: "ForkPointID" }


export type BranchID = string & { readonly __brand: "BranchID" }


export interface ForkNode {
  id: ForkPointID
  sessionID: string
  messageID: string
  parentID: ForkPointID | undefined
  children: ForkPointID[]
  branchID: BranchID | undefined
  createdAt: number
  label: string
}

export interface SessionBranch {
  id: BranchID
  rootForkPoint: ForkPointID
  headForkPoint: ForkPointID
  messages: string[]
  isActive: boolean
  metadata: Record<string, unknown>
}

export interface ForkDAG {
  sessionID: string
  nodes: Map<ForkPointID, ForkNode>
  branches: Map<BranchID, SessionBranch>
  activeBranch: BranchID
}

export function createForkPointID(): ForkPointID {
  return `fp_${Date.now()}_${Math.random().toString(36).slice(2, 10)}` as ForkPointID
}

export function createBranchID(): BranchID {
  return `br_${Date.now()}_${Math.random().toString(36).slice(2, 10)}` as BranchID
}

export function initDAG(sessionID: string, initialMessageID: string): ForkDAG {
  const fpID = createForkPointID()
  const brID = createBranchID()
  const node: ForkNode = {
    id: fpID,
    sessionID,
    messageID: initialMessageID,
    parentID: undefined,
    children: [],
    branchID: brID,
    createdAt: Date.now(),
    label: "root",
  }
  const branch: SessionBranch = {
    id: brID,
    rootForkPoint: fpID,
    headForkPoint: fpID,
    messages: [initialMessageID],
    isActive: true,
    metadata: {},
  }
  return {
    sessionID,
    nodes: new Map([[fpID, node]]),
    branches: new Map([[brID, branch]]),
    activeBranch: brID,
  }
}

export function forkFrom(dag: ForkDAG, atMessageID: string, label: string): { dag: ForkDAG; newBranch: BranchID } {
  let ancestor: ForkNode | undefined
  for (const node of dag.nodes.values()) {
    if (node.messageID === atMessageID) {
      ancestor = node
      break
    }
  }
  if (!ancestor) throw new Error(`Fork point not found for message ${atMessageID}`)

  const fpID = createForkPointID()
  const brID = createBranchID()
  const newNode: ForkNode = {
    id: fpID,
    sessionID: dag.sessionID,
    messageID: atMessageID,
    parentID: ancestor.id,
    children: [],
    branchID: brID,
    createdAt: Date.now(),
    label,
  }

  const updatedParent = { ...ancestor, children: [...ancestor.children, fpID] }
  const newBranch: SessionBranch = {
    id: brID,
    rootForkPoint: fpID,
    headForkPoint: fpID,
    messages: [atMessageID],
    isActive: true,
    metadata: {},
  }

  const newNodes = new Map(dag.nodes)
  newNodes.set(ancestor.id, updatedParent)
  newNodes.set(fpID, newNode)

  const newBranches = new Map(dag.branches)
  for (const [id, br] of newBranches) {
    newBranches.set(id, { ...br, isActive: false })
  }
  newBranches.set(brID, newBranch)

  return {
    dag: { sessionID: dag.sessionID, nodes: newNodes, branches: newBranches, activeBranch: brID },
    newBranch: brID,
  }
}

export function appendToBranch(dag: ForkDAG, branchID: BranchID, messageID: string): ForkDAG {
  const branch = dag.branches.get(branchID)
  if (!branch) throw new Error(`Branch ${branchID} not found`)

  const headNode = dag.nodes.get(branch.headForkPoint)
  if (!headNode) throw new Error(`Head fork point ${branch.headForkPoint} not found`)

  const fpID = createForkPointID()
  const newNode: ForkNode = {
    id: fpID,
    sessionID: dag.sessionID,
    messageID,
    parentID: headNode.id,
    children: [],
    branchID,
    createdAt: Date.now(),
    label: `msg-${branch.messages.length}`,
  }

  const updatedHead = { ...headNode, children: [...headNode.children, fpID] }
  const updatedBranch = {
    ...branch,
    headForkPoint: fpID,
    messages: [...branch.messages, messageID],
  }

  const newNodes = new Map(dag.nodes)
  newNodes.set(headNode.id, updatedHead)
  newNodes.set(fpID, newNode)

  const newBranches = new Map(dag.branches)
  newBranches.set(branchID, updatedBranch)

  return { sessionID: dag.sessionID, nodes: newNodes, branches: newBranches, activeBranch: dag.activeBranch }
}

export function switchBranch(dag: ForkDAG, branchID: BranchID): ForkDAG {
  if (!dag.branches.has(branchID)) throw new Error(`Branch ${branchID} not found`)
  const newBranches = new Map(dag.branches)
  for (const [id, br] of newBranches) {
    newBranches.set(id, { ...br, isActive: id === branchID })
  }
  return { ...dag, branches: newBranches, activeBranch: branchID }
}

export function mergeBranch(dag: ForkDAG, sourceBranchID: BranchID, targetBranchID: BranchID): ForkDAG {
  const source = dag.branches.get(sourceBranchID)
  const target = dag.branches.get(targetBranchID)
  if (!source || !target) throw new Error("Source or target branch not found")

  const targetHead = dag.nodes.get(target.headForkPoint)
  if (!targetHead) throw new Error("Target head not found")

  const sourceMessagesAfterRoot = source.messages.slice(1)
  let currentHead = targetHead
  const newNodes = new Map(dag.nodes)

  for (const msgID of sourceMessagesAfterRoot) {
    const fpID = createForkPointID()
    const newNode: ForkNode = {
      id: fpID,
      sessionID: dag.sessionID,
      messageID: msgID,
      parentID: currentHead.id,
      children: [],
      branchID: targetBranchID,
      createdAt: Date.now(),
      label: `merged-${msgID.slice(0, 8)}`,
    }
    const updatedCurrent = { ...currentHead, children: [...currentHead.children, fpID] }
    newNodes.set(currentHead.id, updatedCurrent)
    newNodes.set(fpID, newNode)
    currentHead = newNode
  }

  const mergedBranch = {
    ...target,
    headForkPoint: currentHead.id,
    messages: [...target.messages, ...sourceMessagesAfterRoot],
  }

  const newBranches = new Map(dag.branches)
  newBranches.set(targetBranchID, mergedBranch)
  newBranches.delete(sourceBranchID)

  return { sessionID: dag.sessionID, nodes: newNodes, branches: newBranches, activeBranch: dag.activeBranch }
}

export function getAncestryPath(dag: ForkDAG, forkPointID: ForkPointID): ForkNode[] {
  const path: ForkNode[] = []
  let current: ForkNode | undefined = dag.nodes.get(forkPointID)
  while (current) {
    path.unshift(current)
    current = current.parentID ? dag.nodes.get(current.parentID) : undefined
  }
  return path
}

export function serializeDAG(dag: ForkDAG): string {
  const obj = {
    sessionID: dag.sessionID,
    activeBranch: dag.activeBranch,
    nodes: Array.from(dag.nodes.entries()),
    branches: Array.from(dag.branches.entries()),
  }
  return JSON.stringify(obj)
}

export function deserializeDAG(raw: string): ForkDAG {
  const obj = JSON.parse(raw)
  return {
    sessionID: obj.sessionID,
    activeBranch: obj.activeBranch,
    nodes: new Map(obj.nodes),
    branches: new Map(obj.branches),
  }
}
