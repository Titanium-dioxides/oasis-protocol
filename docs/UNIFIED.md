# OASIS Unified 2.0 · 跨引擎空间协议预览

已有游戏只需交换公共事件时，可单独使用[原生事件接口](NATIVE-EVENTS.md)，无需创建空间会话。

协议标识为 `oasis-unified/2.0.0`。这个版本覆盖多人空间、人物动作、世界入口和可见状态同步。世界包、身份、联邦与 ATLAS 各自沿用原版本。此预览宿主在本机运行，使用临时会话，尚未接通生产身份及跨主机迁移。

## 五分钟体验

从源码仓库根目录运行。需要 Node.js 22.13+、Rust 工具链与平台链接器。

```sh
npm ci --ignore-scripts
npm run build:runtime
npm run unified
```

打开 [Level 4](http://127.0.0.1:4321/?level=4)，在第二个窗口进入同一层。移动、蹲下、跳跃，观察另一个窗口。打开 [运行状态](http://127.0.0.1:4321/stats) 检查 `runtime.backend` 为 `rust-bevy` 且 `healthy` 为真。Windows 演示包已带可执行文件和网页依赖，解压后执行 `npm run unified` 即可。开发示例、编译与认证工具使用完整仓库。

| 接入方 | 使用方式 | 同步方式 |
| --- | --- | --- |
| 浏览器 | [JS 客户端](../sdk/unified.js) 的 `replica()` | 场景缓存与组件增量 |
| Godot | `godot --path engine/native -- --server=http://127.0.0.1:4321 --unified --level=4` | Node 脚本，完整姿态 |
| Unity | 导入 `engine/unity`，在 `OasisClient` 上启用 `unified`，设置服务器与 `startLevel`。用 `Supports("action.jump")` 查询能力 | MonoBehaviour，完整姿态 |
| Unreal | 启用 `UOasisSpatialComponent.bUnified`，设置入口，蓝图使用 `SetMotion`、`SetActions` 和 `Capabilities` | ActorComponent，完整姿态 |
| 自研引擎 | 按下文实现 JSON 消息，回放会话自检 | 可从完整姿态开始 |

各引擎保留自己的场景树、渲染、输入映射和对象模型。任何实现都可以按相同约定收发状态。网络里没有 Bevy Entity、内存布局或引擎对象引用。

## 从普通脚本到独立服务端

执行 `node examples/unified/gallery.mjs` 启动[双房间示例](../examples/unified/gallery.mjs)，再用 Godot 连接 `http://127.0.0.1:4322` 并指定 `--unified --level=0`。沿负 Z 走向花园入口。展厅只开放移动和交互，穿门以后才有跳跃。此端口只提供 API。

- **世界作者**提供 `levels` 和确定性的 `layout(level,seed)`。`serveUnified({series,backend:'rust'})` 管理会话和人物。有限地图采用中心原点，作者传入的 `width/depth` 是半尺寸，线上区域的 `w/d` 是完整尺寸。`bounded` 决定边界。无限地图使用滚动窗口，位置只在当前窗口内有意义。
- **已有角色控制器**可通过 `serveUnified({series,authority})` 提供 `step({frame,dt,input,x,z,map,capabilities})`、`remove(frame)` 和 `stats()`，可选 `close()`。首次和换地形时才有 `map`。返回 `{x,z,depth,y,vy,air,low,run,speed,pitch,forward,side}`。宿主负责换门、玩家可见性和会话过期。
- **已有完整游戏服务器**可以自行实现线协议。Node 项目还可以直接调用 `gateway(dispatch)` 的 `handle(request)`，由网关验证请求并计算增量。`dispatch` 自行验证会话、顺序和动作，交回与完整响应相同的独立快照，可省略版本和修订号。快照交出后不可原地修改。会话被动失效时调用 `drop(session)` 释放缓存。每个会话串行处理。网关不能代替权威逻辑。

## 线协议

`GET /.well-known/oasis-unified.json` 返回版本、端点、坐标约定、支持的组件和可直接进入的世界。`POST /v2/spatial` 每次发送一个 [JSON 请求](../schema/unified.schema.json)，读取一个 [成功响应](../schema/unified-response.schema.json)。参考服务只监听 `127.0.0.1`，请求体使用 `Content-Type: application/json` 和明确的长度，最多 65536 字节。失败返回 HTTP 409 和 `{"error":"原因代码"}`。

```json
{"version":"oasis-unified/2.0.0","op":"enter","level":4}
```

1. `enter` 返回临时 `session`、本次访问标识 `frame`、`seq=0`、场景标识 `sceneId`、`regions`、[设置声明](SETTINGS.md)、自身 `self`、可见玩家 `peers`。`frame` 不是渲染帧序号。玩家标识只在当前相遇中使用。
2. `step` 发送 `session`、`frame`、递增正整数 `seq` 和 `actions`。坐标以米为单位，Y 向上，零朝向为 −Z。水平输入 `x,z` 是世界方向，各轴在 [-1,1] 内，服务端限制向量长度。`yaw` 和可选 `pitch` 使用弧度。可选布尔量有 `sprint,crouch,jump,dive,stop`。跳跃只发按下沿。客户端不提交最终坐标、高度、速度、地图或时间差。
3. `use` 具有相同字段，并附上当前 `near` 所指的 `door`。宿主校验距离、深度、能力和容量。穿门后更换 `frame`，清理上个世界的动作与预测，按新能力生成设置，`seq` 继续递增。
4. `leave` 只需版本、操作和 `session`。回复 `left:true` 后清空本地状态。会话空闲超时默认 30 秒。收到 `SPACE_EXPIRED` 需要重新进入。`SPACE_BUSY` 表示上次更新仍在处理。重复序号或过期 `frame` 不会再次执行动作，应以返回的权威快照为准。

```js
import {replica} from './sdk/unified.js'
const stream = replica()
async function exchange(op, fields) {
  const res = await fetch('http://127.0.0.1:4321/v2/spatial', {
    method: 'POST', headers: {'Content-Type':'application/json'},
    body: JSON.stringify(stream.command(op, fields))
  })
  const reply = await res.json()
  if (!res.ok) throw Error(reply.error)
  return stream.apply(reply)
}
const {session} = await exchange('enter', {level:4})
try {
  await exchange('step', {session, seq:1, actions:{x:0,z:-1,yaw:0}})
} finally {
  await exchange('leave', {session})
}
```

### 场景和增量

- `known` 表示已缓存的 `sceneId`。省略或不匹配时重发 `settings` 和 `regions`。有限空间返回 1 块，滚动空间返回 3×3 块，换窗时应重新解释本地坐标。区域原点偏移为 `x,z`，障碍物与门位于区域局部空间。
- `revision` 为该会话的响应序号，和输入 `seq` 独立。`ack` 只确认已成功应用的上一版。省略、丢包、场景变化或换门会得到 `base=0` 的完整姿态。此时整体替换 `self,peers`。场景缓存与姿态缓存彼此独立。
- `base>0` 时必须匹配本地版本、场景和访问标识。先删除 `removed` 中的角色，再按 `patch[].id` 合并。`self` 是保留标识。`transform` 包含 `x,z,yaw`，`motion` 表示动作，`depth` 表示潜水深度。未提及的组件保持不变，`null` 清除可选组件。新增角色必须有完整变换。其他自定义字段暂不支持差量。
- 丢弃过时响应。缺失基线时保留当前 `session,frame,seq`，下一次请求省略 `ack,known`，用完整响应恢复。`replica.reset()` 会清除缓存，随后需显式传入 `frame`。只有 `enter` 返回会话标识，调用方负责保留。

## 验证和性能

```sh
npm run test:unified
npm run engine -- certify-unified examples/unified/trace.json
npm run test:unified:native
npm run bench:unified
```

[会话样本](../examples/unified/trace.json) 是按顺序排列的 `{request,response}` 数组。离线认证需一段连续成功的进入、至少一次移动或用门、离开记录。先将真实会话标识统一替换为占位值。工具验证消息、设置、序列、基线和换门，失败时给出从 0 开始的记录索引，退出码为 2。它不检查画面、碰撞手感或编辑器构建。跨端测试需要 Godot 4.5.1 和 .NET 8，可用 `GODOT` 指定可执行文件。第三方 JS 观察端核对 Godot 和 C# 客户端的跳跃及下蹲。

参考宿主负责地图、可见性和入口。Rust 常驻进程通过私有标准流批量接收输入，用 Bevy ECS 保存人物、能力和碰撞状态。在线路径按请求推进，单次最多补算 350 ms，积分子步不大于 1/90 秒。`npm run unified` 要求 Rust 可用。`npm run backrooms` 在 4320 启动，`OASIS_BACKEND=auto` 仅在启动时找不到二进制才使用 JS。可显式设为 `js` 或 `rust`。运行中不会切换物理实现。

一次 Windows 本机测量使用 Ryzen 7 8845H、Node 24.4.1、release 构建。Level 4 有 16 个并发客户端，每组预热 10 轮后记录 100 轮，均使用场景缓存。字节数只计响应体。

| 运行时 | 姿态 | 请求/秒 | P50 | P95 | 平均字节 |
| --- | --- | ---: | ---: | ---: | ---: |
| JS | 完整 | 2252 | 5.24 ms | 8.54 ms | 2753 |
| JS | 增量 | 2344 | 5.29 ms | 8.85 ms | 1831 |
| Rust | 完整 | 2896 | 4.10 ms | 7.70 ms | 2758 |
| Rust | 增量 | 2871 | 4.21 ms | 7.94 ms | 1924 |

本轮 Rust 增量响应体减少约 30%，延迟没有改善。独立 ECS 基准用 1 万个模拟实体、16 个碰撞体，执行 45 次 30 Hz 的固定步进，每步包含 3 个子步，P50 为 1.50 ms，P95 为 3.01 ms。该基准排除了 HTTP、序列化、进程通信、可见性和渲染，不能据此推算在线人数。参考宿主默认最多 160 个会话，各世界另有容量限制。
