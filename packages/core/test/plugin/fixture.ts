import { AgentV2 } from "@forge-ai/core/agent"
import { AISDK } from "@forge-ai/core/aisdk"
import { Catalog } from "@forge-ai/core/catalog"
import { CommandV2 } from "@forge-ai/core/command"
import { Credential } from "@forge-ai/core/credential"
import { AppNodeBuilder } from "@forge-ai/core/effect/app-node-builder"
import { LayerNodePlatform } from "@forge-ai/core/effect/app-node-platform"
import { LayerNode } from "@forge-ai/core/effect/layer-node"
import { EventV2 } from "@forge-ai/core/event"
import { FileSystem } from "@forge-ai/core/filesystem"
import { FSUtil } from "@forge-ai/core/fs-util"
import { Integration } from "@forge-ai/core/integration"
import { Location } from "@forge-ai/core/location"
import { Npm } from "@forge-ai/core/npm"
import { PluginV2 } from "@forge-ai/core/plugin"
import { Reference } from "@forge-ai/core/reference"
import { SkillV2 } from "@forge-ai/core/skill"
import { Effect, Layer } from "effect"
import { tempLocationLayer } from "../fixture/location"

const npmLayer = Layer.succeed(
  Npm.Service,
  Npm.Service.of({
    add: () => Effect.succeed({ directory: "", entrypoint: undefined }),
    install: () => Effect.void,
    which: () => Effect.succeed(undefined),
  }),
)

export const PluginTestLayer = AppNodeBuilder.build(
  LayerNode.group([
    FileSystem.node,
    FSUtil.node,
    Location.node,
    Npm.node,
    Credential.node,
    EventV2.node,
    LayerNodePlatform.httpClient,
    PluginV2.node,
    AgentV2.node,
    AISDK.node,
    Catalog.node,
    CommandV2.node,
    Integration.node,
    Reference.node,
    SkillV2.node,
  ]),
  [
    [Location.node, tempLocationLayer],
    [Npm.node, npmLayer],
  ],
)
