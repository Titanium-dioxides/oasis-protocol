# OASIS World Runtime 1.8.0

本文保留 v1.8.0 的访客流程。[v1.9.0 统一身份](IDENTITY.md) 叠加了个人背包、外观和玩家授权。新版 Windows 试玩包默认使用 4187，命令行 `npm run runtime` 仍使用 4186。

一台机器可以运行一个 ATLAS 调度进程和多个独立世界进程。第三方也可以自己启动实例，向调度者提供公开描述文件。演示目录使用明确登记的实例，每两秒轮询在线状态和容量。进入某个世界时再次校验其签名清单、版本、可用席位和客户端能力。

## 第一趟旅程

需要 Node.js 22.13 或更新版本。源码首次使用先执行 `npm ci --ignore-scripts`。离线 SDK 已带运行依赖。执行 `npm run runtime`，打开[余晖档案馆](http://127.0.0.1:4186/) 和 [ATLAS 实例状态](http://127.0.0.1:4186/atlas)。旧的 `npm start` 仍在 4173 提供 Level 0 至 Level 2 和旧旅程。这两个宿主使用独立的临时空间，不共享存档。

1. 游戏里按 W，沿长椅中间走向正前方的门，出现提示后按 E 进入无潮庭院。再次向前走到门前即可返回。可以开两个窗口观察分流结果。
2. 想把控制权交给 Godot 时，先打开原生交接窗口，保留网页。在门前打开网页右上角菜单，点“切换到 Godot 原生客户端”。复制一次性交接码，在原生窗口粘贴并回车。20 秒内有效。任何拿到此码并能连接该宿主的人都可能接收这次旅程，请勿转发。
3. 成功后浏览器停止控制，Godot 从目标世界入口继续。切换前关闭菜单会取消交接。目标未接收时，原玩家仍可继续活动。刷新网页会新建旅程。
4. Windows 试玩包先双击 `Start-World.cmd`，保持终端打开。`Godot-Handover.cmd` 打开交接窗口，`Godot-World.cmd` 直接作为新玩家加入。`Start-OASIS.cmd` 保留上一版三层原生玩法。结束演示时在运行宿主的终端按 Ctrl+C。

在源码或完整 SDK 中可以用 Godot 4.5.1 启动交接窗口。去掉 `--claim` 即可直接进入。

```sh
godot --path engine/native -- --server=http://127.0.0.1:4186 --claim
```

Unity 和 Unreal 接入同一个 4186 地址，使用各自的空间组件。两种组件保留世界标识、实例、旅客标识和资产标识。当前交接界面实现了浏览器到 Godot 的方向。Unity 和 Unreal 的项目构建、控制器交接界面需要另行验证。

## 自建独立世界

参考 [余晖档案馆](../examples/runtime/afterglow.json)、[无潮庭院](../examples/runtime/stillwater.json) 和 [实例配置](../examples/runtime/fleet.json)。在自己的工程中复制这三个文件，从下面的字段开始修改。

| 字段 | 约束与含义 |
| --- | --- |
| world | 小写的作者命名空间与世界名，例如 studio/archive |
| theme | 1 为厅堂，2 为水庭。当前模板是 26 × 26 米的有界房间，净高 9 米 |
| spawn | entry 出生点，x、z 使用米，yaw 使用弧度，0 朝向 −Z |
| blocks | 柱、长椅和墙片。x、z 表示中心，w、d 表示完整尺寸 |
| doors | 北墙上的出口。x 为横向位置，id 为本地出口名，to 绑定目标世界的 entry 入口 |
| clients | three、godot、unity、unreal 的子集。每个客户端用同一份几何和碰撞规则 |
| accept | 目标世界接受的资产标识。实际收到的资产为运营者 grants 和 accept 的交集 |

地图由受限 JSON 数据描述。世界服务不加载第三方上传的脚本。新增世界时，修改相邻世界的 doors 使它们互通，再把实例加入 fleet。世界清单、地图、门和策略变更会生成新的 revision。同一世界的实例必须使用相同版本。模板会检查门距、碰撞范围及出生点，实际路线仍需作者走通。

```sh
node sdk/runtime-cli.js validate examples/runtime/afterglow.json
node sdk/runtime-cli.js run examples/runtime/fleet.json --port 4186
```

### 由创作者单独运行实例

以下步骤在同一台机器上演示两个独立数据目录。运营者生成 ATLAS 公开身份，只把 director.json 提供给创作者。创作者保存自己的数据目录，并提供 peer.json。两边目录中的私钥始终留在本地。

```sh
node sdk/runtime-cli.js identity --data .oasis-runtime/atlas --out director.json
node sdk/runtime-cli.js serve examples/runtime/stillwater.json --node court-external --director director.json --data .oasis-runtime/provider --port 4210 --capacity 8 --budget 12 --cost 2 --out peer.json
```

保留服务进程。在仓库根目录创建 local-fleet.json，文件路径相对配置文件所在目录解析。

```json
{
  "start":"oasis/afterglow",
  "grants":["oasis/compass","oasis/archive-pass"],
  "instances":[
    {"node":"archive","spec":"examples/runtime/afterglow.json","capacity":16,"budget":16,"cost":1},
    {"peer":"peer.json"}
  ]
}
```

运营者核对 peer.json 的版本、公钥及地址，再在另一个终端运行 `node sdk/runtime-cli.js run local-fleet.json --data .oasis-runtime/atlas --port 4186`。同配置重启沿用原身份。实例地址、版本或公钥改变时请创建新描述文件并重新登记。当前实现绑定本机回环地址，跨机器实验可用相同端口的 SSH 隧道。没有向公网开放实例或管理入口。

## ATLAS 的调度规则

- 通过签名发现读取实例状态，过滤离线、版本不匹配、缺少客户端能力和满员实例。正常移动直接复用短期有效的发现结果。
- 席位上限等于 min(capacity, floor(budget / cost))。排序先看已占和待分配席位的比例，再看单人成本和实例名。实际入场由目标进程再次检查，避免并发超卖。
- 示例中两个庭院分别有 4 和 6 个可用席位。budget 是配置配额，当前没有硬件计量、自动增加机器或在线搬迁故障实例中的玩家。
- 调度看板位于 /atlas，/runtime 返回同一份只读状态。只展示实例、容量和最近调度事件。原 ATLAS 管理台的审批、暂停和审计功能仍独立运行。
- 进程重启后旅客、临时资产授权和交接记录会重置。只有实例密钥持久保留。离线实例停止接收新玩家。源实例失联时未实现复制恢复。

## 接口与验证范围

沿用 POST /spatial 和 oasis-spatial/1.6.1，原生视图使用 oasis-engine-view/1.7.0。世界运行时使用 oasis-runtime/1.8.0。旧版客户端可继续访问原宿主。新宿主只从配置的 start 进入，不接受玩家自行指定世界、旅客或授权资产。

- enter 提供 engine 或互操作 device。示例内置客户端用适配器标识的摘要协商，尚未验证引擎安装包或作者身份。收到的 session 仅供当前控制端保存。traveller 在本次旅程中跨世界保持稳定。其他玩家只能看到局部化身标识。
- step 提供 session、frame、递增 seq、x、z、yaw 和可选 known。use 额外提供 door。世界根据服务器端实际位置验证门距。换层会返回新的 frame 和 regions。旧帧输入不会再次穿门。
- handoff 采用与 use 相同的参数并指定 targetEngine。目标客户端用 redeem、code 和 engine 领取，成功后获得新 session，seq 从 0 重新开始。旧控制端可用 watch 读取交接状态。移动、取消或过期会使未领取的交接码失效。源端用 cancel 取消，leave 正常离开。会话闲置 30 秒回收。
- 资产只传 namespace/id 标识，例子中的指南针两地都能用，档案馆通行证只在原世界可用。当前没有传输模型文件、永久背包或经济资产。授权由运营者统一配置，未实现个人账户。
- 目标入场成功后调度进程切换控制权，再释放旧席位。原实例未响应时等待租约过期。该内存流程不具备跨进程崩溃事务保证，交接成功但目标未收到响应时需要重新入场。

```sh
npm run test:runtime
npm run test:handover
npm test
```

test:runtime 验证签名发现、世界配置、租约、并发容量、离线、资产和交接。test:handover 需要源码开发依赖、浏览器及 Godot，可用 GODOT 指定可执行文件。它在临时实例上操作网页走门，再由 Godot 领取、移动并离场。完整回归 npm test 请在源码目录运行。
