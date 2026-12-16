# OASIS 世界组件设计与接入指南

如果要组合区域、实体、视图、设备以及世界级服务，请从 [v2 通用组件指南](COMPOSITION.md) 开始。本文保留 v1 玩家与角色协议，供现有游戏运行时和剧情世界包接入。

`oasis-components/1.0.0` 是可独立演进的世界能力清单。一个世界决定玩家能做什么、哪些角色存在、每个角色能做什么。引擎自行组织对象和系统。宿主在载入时检查依赖，在执行时裁决请求。

[组件清单 Schema](../schema/components.schema.json) · [四组样例](../examples/component-plans.json) · [Rust 核心](../crates/oasis-core/src/components.rs) · [JavaScript SDK](../sdk/components.js) · [创作教程](../CREATOR.md)

## 从玩法选择组件

| 世界 | 玩家 | 角色 | 触发方式 |
| --- | --- | --- | --- |
| 静观空间 | 转向、设置 | 无 | 相机观察 |
| 展厅 | 转向、移动、交互 | 无 | 玩家靠近展品或出口后交互 |
| 空港 | 选择分支 | 无 | 玩家选择或场景定时器 |
| 守门人 | 选择分支 | 守门人只行动 | 到时开门，之后玩家选择路线 |
| 海上邮局 | 选择、交谈 | 迟星预设对话，小满 AI 对话 | 玩家交谈只产生回复，事件单独推进剧情 |
| 混合角色 | 选择、交谈 | 一名角色同时行动和对话 | 独立配置事件执行者与说话角色 |

表中空间玩法和剧情玩法各有自己的宿主。统一的是组件名称、依赖及裁决方式。当前空间宿主支持玩家动作，剧情宿主支持 NPC、选择、对话与事件。静观空间仍提供第一人称基础设置。跨宿主混合玩法需要引擎实现对应组件。

## 组件的边界

| 组件 | 含义 | 约束 |
| --- | --- | --- |
| `action.look`、`action.settings` | 观察、打开设置 | 第一人称适配器保留 |
| `action.move`、`action.sprint` | 位移、冲刺 | 冲刺依赖位移 |
| `action.jump`、`action.crouch`、`action.dive` | 跳跃、蹲伏、下潜 | 分别授权。实际动作仍受地面、水域和碰撞约束 |
| `action.activate` | 请求场景交互 | 宿主检查交互对象和距离 |
| `action.cycle`、`action.outline` | 切换目标、轮廓提示 | 由支持它们的客户端实现 |
| `action.choose` | 触发剧情选项 | 仅允许当前场景的玩家动作 |
| `action.talk` | 向可交谈角色提问 | 至少一位角色具备对话时启用 |
| `npc.action` | 作为剧情动作的执行者 | 当前支持定时事件，由服务端计时并记录执行者 |
| `npc.dialogue` | 接受提问、输出预设台词 | 不授予事件写入权限 |
| `npc.ai` | 由模型生成回复 | 依赖对话，保留备用台词。模型端点由宿主配置 |

每个 NPC 独立组合。只行动的角色可以等待事件，无需模型、介绍或提示。零角色时清单的 `npcs` 为空数组。旁白属于场景，旅人是玩家。二者都不计入 NPC 名单。剧情中的对话许可仍由原作品的 `usage` 决定。

## 如何落到引擎

| 参考 | 在 OASIS 中的应用 |
| --- | --- |
| [Unity 的 GameObject 组件](https://docs.unity3d.com/6000.0/Documentation/Manual/Components.html) | 适配器可将移动、交互和对话分别挂到同一对象。更换世界时按清单重新启用对应行为。 |
| [Unreal Engine 的 Actor Component](https://dev.epicgames.com/documentation/en-us/unreal-engine/components-in-unreal-engine) | 该组件可承载无视觉表现的行为。守门人的计时事件与开门动画分开，后者由引擎表现。 |
| [Godot 的节点和场景](https://docs.godotengine.org/en/stable/getting_started/step_by_step/nodes_and_scenes.html) | 可把对话、控制和事件监听组织为子节点，复用同一角色场景。节点路径留在工程里。 |
| [Bevy ECS Component](https://docs.rs/bevy_ecs/0.18.1/bevy_ecs/component/trait.Component.html) | 官方参考运行时把权限集合挂到实体，移动系统批量查询姿态、意图和运动组件。 |

前三项是适配建议。当前实现覆盖 Rust 核心、JavaScript 宿主和浏览器创作者中心。原生引擎插件的自动装配与认证留待各适配器实现。

### Rust 执行路径

1. 载入时用 `Manifest::compile()` 检查能力类别、重复项、角色编号和依赖。旧空间客户端仍可通过 `Abilities::from_caps` 读取设置档。
2. `Ability` trait 为类型提供协议名与本地位标识。`PlayerAction` 关联输出类型。移动读取二维向量，跳跃等动作读取布尔值。权限缺失时返回零向量或 false。碰撞和重力仍由运动系统处理。
3. Bevy 实体保存紧凑的 `Abilities`。每帧调用 `abilities.action::<Jump>(&input)`，无需动态查找字符串。流式换区保留原能力，跨世界创建新帧后重新挂载。
4. 原生剧情宿主使用 `World::load(...).with_components(&plan)` 校验角色与规则，绑定可交谈角色。JS 剧情宿主使用相同的清单规则，无需安装 Rust。角色引用跨引擎稳定，本地实体编号不出进程。

### 空间世界

给 `series.levels[i]` 设置 `composition`，例如展厅允许步行和交互。

```json
{
  "format": "oasis-components/1.0.0",
  "player": ["action.move", "action.activate"],
  "npcs": []
}
```

[画廊示例](../examples/unified/gallery.mjs) 的花园额外允许跳跃。没有显式清单的旧世界从 `settings.capabilities` 推导。提供清单时以其玩家动作取代旧动作配置，保留显示、音频等设置。访问 `/.well-known/oasis-unified.json` 的 `worlds[].composition` 查看实际清单，顶层 `components` 仍表示姿态同步字段。

设备绑定先转换成动作，再进入权限检查。按键、摇杆和手势可以触发同一动作。客户端只展示本地支持且世界允许的选项，服务端仍独立检查。世界切换保留个人设置。新增组件须分别实现声明、服务端执行、客户端输入或表现及兼容性测试。

### 剧情世界

创作者在「编排角色与剧情」里配置角色、场景、事件。SDK 用 `writeStory` 生成 `experience.composition`。例如下方清单允许守门人执行事件，邮差接收 AI 对话。

```json
{
  "format": "oasis-components/1.0.0",
  "player": ["action.choose", "action.talk"],
  "npcs": [
    {"ref":"keeper@1","components":["npc.action"]},
    {"ref":"post@1","components":["npc.dialogue","npc.ai"]}
  ]
}
```

`speaker` 为空表示旁白。定时事件的 `actor` 可指定 NPC 引用，省略则沿用旧计时规则。示例 `{id:"open",label:"打开铁门",delay:2,actor:"keeper@1",to:"hall"}` 会被编译成场景条件、定时调度和执行者为 `keeper` 的规则。玩家不能通过选择接口抢先执行。故事包中清单与实际角色、规则不一致时拒绝载入。旧单向导世界包保持兼容。

### 验证和后续范围

运行 `cargo test --locked -p oasis-core`、`npm run build:runtime` 和 `npm run test:components`。浏览器测试生成两个世界包，验证导出、重新导入、进入世界、拒绝对话及事件回放。Rust 和 JS 使用同一组清单样例。

后续可拆出感知、寻路、巡逻、物品栏和空间交互目标。这些功能需要明确各自的输入、状态、执行频率和可写事件，当前版本不对外声明这些能力。
