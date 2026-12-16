# 绿洲开发指南

接入已有作品时，先读[原生引擎优先准则](ARCHITECTURE.md)。如果只需要共享一次点灯或开启入口，参阅[原生事件接入](NATIVE-EVENTS.md)。

[项目首页](../README.md) · [开始创作](../CREATOR.md) · [作品导览](../examples/README.md) · [贡献指南](../CONTRIBUTING.md)

想设计一个世界，先看 [v2 通用组件指南](COMPOSITION.md)，从空间、区域、实体、视图和设备组装作品。玩家动作和 NPC 对话的现有执行约定见 [v1 角色与动作组件](COMPONENTS.md)。

想决定模拟和渲染分别放在哪里，参阅[执行层 v0.1.0](EXECUTION.md)。雾灯航线已支持本机或服务器模拟，云渲染与跨端迁移仍在设计中。

已有 Unity 或 Unreal 第一人称工程，可从[双引擎接入实验](FPS-ADAPTER.md)开始。包含原生工程副本接入、双人联测与供其他 AI 使用的 Skill。

想从工程的实际碰撞数据建立共享世界，参阅 [L2 地图导入与 L3 跨引擎联机](NATIVE-WORLDS.md)。

希望本机立即响应移动，由服务器判定多人位置、事件和通行时，参阅 [Hybrid 混合运行与 Unity 双人测试](HYBRID.md)。

**已经可以动手的两条路线**　[从剧情到分镜](#从剧情到分镜)用世界包传递已发生的事件。[从动作到多人空间](#从动作到多人空间)用实时协议同步玩家和场景。两套协议独立版本化。关注后续接口设计，请看[摄像机与时间轴](#摄像机与时间轴)。

所有命令在仓库根目录执行。需要 Node.js 22.13+，首次运行先执行 `npm ci --ignore-scripts`。

## 从剧情到分镜

用[雾港站分支样例](../examples/fogharbor.json)查看交还钥匙后的状态，再导出引用同一时刻的镜头。

```sh
node src/cli.js examples/fogharbor.json state reopened@1
node src/cli.js examples/fogharbor.json film shot-reopened
```

第一条命令返回世界事实。

```json
{"service":"open","signal":"blue","key_owner":"clerk","choice":"returned"}
```

第二条命令的 `facts` 与上面一致。`film.at` 指向 `reopened@1`，而“旧站牌”只出现在镜头草稿中。执行 `npm run demo` 还能看到另一条分支 `tide@1`，旅人留下钥匙，信号灯保持熄灭。

这组双结局样例使用兼容读取的旧版世界包。新项目从 [v1.0 世界包](../examples/fogharbor-v1.json) 和[协议正文](../PROTOCOL.md)开始。当前导出的是拍摄清单，画面渲染由制作工具完成。

### 用同一个选择驱动角色对话

在仓库根目录把以下代码保存为 `actor.mjs`，运行 `node actor.mjs`。本地函数模拟一次模型调用。将 `reopened@1` 改成 `tide@1`，阿澄会给出不同的回答。

```js
import { readFileSync } from 'node:fs'
import { loadWorld } from './src/world.js'

const world = loadWorld(JSON.parse(readFileSync('examples/fogharbor.json', 'utf8')))
const result = await world.dialogue({
  capability: 'performance@1', at: 'reopened@1',
  character: 'clerk@1', utterance: '今晚会有车吗？'
}, async ({ facts }) => ({
  line: facts.signal === 'blue' ? '看，灯亮了。' : '再等等。',
  emotion: 'quiet'
}))
console.log(result.output)
```

适配器只收到允许读取的事实、角色引用和当前发言。返回的台词不会改变钥匙的归属。模型超时或输出无效时，宿主使用预写台词。

模型接入范围限于角色对话。下方的生成式世界模型接口仍在设计中。

[世界包规范](../PROTOCOL.md) · [世界包 Schema](../schema/world.schema.json) · [角色对话](../PROTOCOL.md#4-角色对话) · [JavaScript 实现](../src/world.js) · [Rust 适配器](../crates/oasis-core/src/dialogue.rs) · [接入与验收](../V1.md)

## 从动作到多人空间

运行 `npm run backrooms`，用两个浏览器窗口打开[同一间办公室](http://127.0.0.1:4320/?level=4)。在一端按 C 蹲下、空格跳跃，在另一端观察同伴。未构建 Rust 运行时时，默认使用 JavaScript。

[Unified 2.0 预览](UNIFIED.md)规定客户端提交动作、宿主返回可见场景和姿态，画面在客户端渲染。`frame` 标识一次空间访问，`seq` 标识输入顺序，两者都不能当作电影帧号。

浏览器、[Godot](../engine/native/)、[Unity](../engine/unity/) 和 [Unreal Engine](../engine/unreal/OasisEngine/) 各自保留场景、物理和渲染方式。可以使用已有角色控制器，也可以选用官方 [Rust + Bevy ECS 参考运行时](../crates/oasis-core/src/spatial.rs)。引擎内部对象与 ECS 内存布局无需跨网络传输。

启动后室后，读取 [服务能力清单](http://127.0.0.1:4320/.well-known/oasis-unified.json)。向 `POST /v2/spatial` 发送以下 JSON 即可申请进入第 4 层。

```json
{"version":"oasis-unified/2.0.0","op":"enter","level":4}
```

随后用 `step` 提交动作、`use` 请求穿门、`leave` 结束访问。可对照 [JavaScript 客户端](../sdk/unified.js) 和[完整会话记录](../examples/unified/trace.json)实现自己的适配器。

```sh
npm run engine -- certify-unified examples/unified/trace.json
npm run test:backrooms
```

第一条命令验证录制的消息和增量同步，第二条验证后室的空间规则。引擎侧还需要验证实际画面、碰撞和操作。Unity 和 Unreal 提供了组件源码及独立验证程序，仍需在相应编辑器内编译验证。详见 [Engine SDK 验证说明](ENGINE-1.7.md)。

### 按接入任务选工具

| 任务 | 参考与验证 |
| --- | --- |
| 实现独立客户端 | [请求](../schema/unified.schema.json) · [响应](../schema/unified-response.schema.json) · [坐标测试向量](../examples/interop/vectors.json) · [引擎一致性自测](ENGINE-1.7.md#一致性自测) |
| 适配键鼠、手柄和触屏 | [多引擎互操作](ENGINE-INTEROP.md) · [设备样例](../examples/interop/device.json) · [第一人称设置](SETTINGS.md)。世界声明动作，客户端按能力显示设置并绑定按键 |
| 使用 Rust 参考运行时 | 安装仓库指定的 Rust 工具链和链接器，依次执行 `npm run build:runtime`、`npm run unified`。在[状态页](http://127.0.0.1:4321/stats)确认后端为 `rust-bevy`。[Core 手册](../crates/oasis-core/README.md) |
| 用脚本创建两个相连的房间 | 构建 Rust 运行时后，执行 `node examples/unified/gallery.mjs`。连接 4322 端口的 API，检查进入花园后才出现的跳跃能力。[展厅与花园源码](../examples/unified/gallery.mjs) |
| 试验 VR 姿态 | [QUIC 房间](../crates/oasis-net/README.md) · [头部与双手姿态](../crates/oasis-net/src/xr.rs)。目前提供模拟输入和接口，头显渲染由接入方实现 |

## 创作与运营

- **增加一条故事支路**　用 [Creator SDK](../CREATOR.md)制作和预览世界包，再通过[创作者中心](../HUB.md)试投。
- **接入一个完整的游戏世界**　按[星门交接](PORTALS.md)定义入口与返回点，参考 [Godot 工程接入](ENGINE.md)和[独立世界服务](WORLD-RUNTIME.md)。
- **管理玩家与实例**　`npm run play` 提供[本机试玩](http://127.0.0.1:4198/)和[本机运营台](http://127.0.0.1:4199/)。参见[身份与物品](IDENTITY.md)、[运营手册](OPERATIONS.md)和 [ATLAS](ATLAS.md)。

## 摄像机与时间轴

下面是设计目标。当前 Unified 2.0 消息还没有独立机位或电影时间轴字段。每个接入方先声明自己支持的能力，再选择能共同执行的操作。一段预渲染动画可以只支持播放和时间定位。可自由探索的世界还要说明能否移动角色、控制镜头、改变场景或返回结构化状态。

鼠标右移、摇杆偏转和头显转动，都可能表达“向右看”。客户端负责把设备信号转换成观察意图。游戏可以让角色跟随视线转身，导演则可以只移动镜头。

| 双方要约定的事 | 输入 | 输出 |
| --- | --- | --- |
| 世界与时间 | 世界、分支、起始状态，实时推进或指定时间点 | 本次观察对应的世界版本、时间范围和输入序号 |
| 角色与动作 | 谁要移动、交互或使用物品，动作作用于谁 | 动作是否生效、原因、可见的状态变化 |
| 摄像机 | 绑定角色或独立机位、位置、朝向、视场角，或一段运镜轨迹 | 实际采用的视角、镜头对应的时刻，以及可用的画面或场景数据 |
| 观察结果 | 请求画面、声音、深度、可见对象或事件等可用通道 | 返回支持的通道，并标明数据来源与缺失项 |

**同一次观察可以有不同的输出形式。** 本地引擎可以接收可见对象与姿态，在设备上渲染。远程渲染器可以交付带时间戳的音视频。对于 Genie 这类交互式世界模型，我们希望先支持输入动作和已有画面，输出接下来几秒的画面。精确机位、碰撞几何和可回放状态都需要单独声明。

**画面与世界事实分开记录。** 如果模型在下一帧画出了一块旧站牌，它可以成为导演的创意。要让玩家下次进站还能捡起它，需要掌管该世界状态的服务或作者采纳这次变化。雾港站现有的拍摄清单已经把这两类信息分开。

### 下一步实验 · 换机位，重看同一次交接

让玩家在同一次会话里从第一人称切到第三人称，再由独立摄像机回看刚才的交接。切换时不移动角色、不重复交还钥匙，回看时不改写正在运行的世界。若接入方只支持固定视角，应明确告诉调用者哪些镜头无法提供。

随后，把同一段动作记录交给生成式模型。让旅人转头再看回来，检查钥匙是否仍在阿澄手里、信号灯是否仍亮着。不同引擎和模型可以有不同的画风，测试关注的是事件能否对得上。

四种内容可以用同一次交接来检验。

| 内容 | 创作者或玩家给出什么 | 希望得到什么 |
| --- | --- | --- |
| 第一人称游戏 | 走向窗口，抬头看阿澄，交还钥匙 | 从旅人眼前看到阿澄接过钥匙，听见列车进站 |
| 第三人称游戏 | 让旅人停在原地，把摄像机绕到他身后 | 从肩后看到亮起的蓝灯，旅人的位置和朝向保持不变 |
| 动画电影 | 回到交接那一刻，从铜钥匙的特写切到站台全景 | 两个镜头沿用同一份道具归属、角色外观和灯光状态 |
| 第一人称世界模型 | 提供上一段画面、获准使用的场景信息和向左转头的动作 | 生成接下来的一段观察画面，标明对应的时间与输入 |

[回到项目首页](../README.md) · [提交接口需求](https://github.com/Titanium-dioxides/oasis-protocol/issues/new?template=platform.md)
