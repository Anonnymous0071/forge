import { test, expect } from "bun:test"
import { initDAG, forkFrom, appendToBranch, switchBranch, mergeBranch, getAncestryPath, serializeDAG, deserializeDAG } from "./session-dag"

test("initDAG creates root node and branch", () => {
  const dag = initDAG("sess_1", "msg_root")
  expect(dag.sessionID).toBe("sess_1")
  expect(dag.nodes.size).toBe(1)
  expect(dag.branches.size).toBe(1)
  const root = Array.from(dag.nodes.values())[0]
  expect(root.messageID).toBe("msg_root")
  expect(root.parentID).toBeUndefined()
})

test("forkFrom creates new branch at message", () => {
  let dag = initDAG("sess_1", "msg_1")
  dag = appendToBranch(dag, dag.activeBranch, "msg_2")
  dag = appendToBranch(dag, dag.activeBranch, "msg_3")
  const { dag: forked, newBranch } = forkFrom(dag, "msg_2", "experiment-a")
  expect(forked.branches.size).toBe(2)
  expect(forked.activeBranch).toBe(newBranch)
  const newBr = forked.branches.get(newBranch)!
  expect(newBr.messages).toEqual(["msg_2"])
  expect(newBr.isActive).toBe(true)
  const oldBr = forked.branches.get(dag.activeBranch)!
  expect(oldBr.isActive).toBe(false)
})

test("appendToBranch extends branch messages", () => {
  let dag = initDAG("sess_1", "msg_1")
  dag = appendToBranch(dag, dag.activeBranch, "msg_2")
  dag = appendToBranch(dag, dag.activeBranch, "msg_3")
  const br = dag.branches.get(dag.activeBranch)!
  expect(br.messages).toEqual(["msg_1", "msg_2", "msg_3"])
  expect(dag.nodes.size).toBe(3)
})

test("switchBranch changes active branch", () => {
  let dag = initDAG("sess_1", "msg_1")
  const { dag: forked, newBranch } = forkFrom(dag, "msg_1", "branch-b")
  const switched = switchBranch(forked, dag.activeBranch)
  expect(switched.activeBranch).toBe(dag.activeBranch)
  expect(switched.branches.get(dag.activeBranch)!.isActive).toBe(true)
  expect(switched.branches.get(newBranch)!.isActive).toBe(false)
})

test("mergeBranch appends source messages to target", () => {
  let dag = initDAG("sess_1", "msg_1")
  dag = appendToBranch(dag, dag.activeBranch, "msg_2")
  const { dag: forked, newBranch } = forkFrom(dag, "msg_1", "feature")
  const withFeature = appendToBranch(forked, newBranch, "msg_feature_1")
  const withFeature2 = appendToBranch(withFeature, newBranch, "msg_feature_2")
  const merged = mergeBranch(withFeature2, newBranch, dag.activeBranch)
  const mainBr = merged.branches.get(dag.activeBranch)!
  expect(mainBr.messages).toContain("msg_feature_1")
  expect(mainBr.messages).toContain("msg_feature_2")
  expect(merged.branches.has(newBranch)).toBe(false)
})

test("getAncestryPath returns correct chain", () => {
  let dag = initDAG("sess_1", "msg_1")
  dag = appendToBranch(dag, dag.activeBranch, "msg_2")
  dag = appendToBranch(dag, dag.activeBranch, "msg_3")
  const head = dag.branches.get(dag.activeBranch)!.headForkPoint
  const path = getAncestryPath(dag, head)
  expect(path.length).toBe(3)
  expect(path[0].messageID).toBe("msg_1")
  expect(path[2].messageID).toBe("msg_3")
})

test("serialize + deserialize roundtrip", () => {
  let dag = initDAG("sess_1", "msg_1")
  dag = appendToBranch(dag, dag.activeBranch, "msg_2")
  const { dag: forked } = forkFrom(dag, "msg_1", "br2")
  const raw = serializeDAG(forked)
  const restored = deserializeDAG(raw)
  expect(restored.sessionID).toBe(forked.sessionID)
  expect(restored.nodes.size).toBe(forked.nodes.size)
  expect(restored.branches.size).toBe(forked.branches.size)
  expect(restored.activeBranch).toBe(forked.activeBranch)
})

