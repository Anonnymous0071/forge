import { run as runTui, type TuiInput } from "@forge-ai/tui"
import { Global } from "@forge-ai/core/global"
import { AppNodeBuilder } from "@forge-ai/core/effect/app-node-builder"
import { Effect } from "effect"

export function run(input: TuiInput) {
  return runTui(input).pipe(Effect.provide(AppNodeBuilder.build(Global.node)))
}
