# OASIS Engine SDK 1.4.0

新版 [Engine SDK 1.7.0](ENGINE-1.7.md) 支持共享空间原生客户端。本文保留 Godot PCK 世界的构建和接入流程。

多引擎开发请从[接入规范草案](ENGINE-INTEROP.md)开始。本页介绍 Godot 构建与星门交接。

这个版本提供 Godot 4.5.1 插件、项目模板、命令行工具和准入服务。宿主可连接多个独立引擎世界。原有 Creator SDK 1.1.0 的故事包和星潮殿继续使用原格式。

## 五分钟体验

使用 Node.js 22.13 或更新版本。解压完整 SDK 后直接运行 `npm run engine:demo`，访问 [本地预览](http://127.0.0.1:4180/journey)。点击「穿越星门」，选择「极昼花园 → 晨光桥」或「极昼花园 → 花树下」。点击金环或按 E 从渡口回雾港东码头。默认 `npm start` 使用 4173 加载已登记世界。引擎示例可通过 OASIS_ENGINE_PROJECT 指定单个本地构建目录启用。

源代码检出后先运行 `npm ci`，再按[星门手册](PORTALS.md)生成 godot/web 的单线程运行时。完整 SDK 已包含运行时和极昼花园构建。仅下载 Godot 示例工程时可以在编辑器运行场景和测试标记，联机需要完整 SDK。

## 创建世界

在 SDK 根目录执行。若 godot 不在 PATH 中，可传入 --editor 指定控制台程序的完整路径，或设置 GODOT 环境变量。

```powershell
node sdk/engine-cli.js init garden
node sdk/engine-cli.js build garden --out garden-build --editor C:/Godot/Godot_v4.5.1-stable_win64_console.exe
node sdk/engine-cli.js check garden-build
node sdk/engine-cli.js preview garden-build
```

构建前可先用 Godot 导入 garden/project.godot。编辑 engine.json 的 id、title、author、version，并在主场景中移动、复制、配置节点。示例 ID aurora 已由公网示例占用，投稿时使用自己的 ID。ID 限小写英文字母、数字和下划线，首字符为字母，最多 32 位。

| 编辑器节点 | 关键属性 | 用途 |
|---|---|---|
| OasisEntrance | entrance_id、label、accept_from | Marker3D 的全局变换决定玩家落点和朝向。列表中写可进入的来源世界 ID |
| OasisExit | exit_id、label、target_world、target_entrance | 声明目的世界与入口。交互发生时调用该节点的 activate() |
| Oasis 自动加载 | enter(root, rig)、request_exit(id) | 绑定玩家或相机，首帧后通知宿主，发送离散穿越请求 |

主场景须保留至少一个接收 fogharbor 的入口与一个回雾港的出口，雾港可落在 dock 或 platform。入口和出口同类 ID 各自唯一。用原生编辑器试玩时，未指定入口会选中第一个标记。出口通过输出面板打印请求。

### 接入已有 Godot 工程

1. 复制 engine/starter/addons/oasis 到项目的 addons 目录。在项目设置启用 OASIS Engine SDK 插件，并将 addons/oasis/oasis.gd 注册为名为 Oasis 的自动加载脚本。
2. 参考模板添加 engine.json 及名为 Web 的单线程导出预设。保留原工程其他预设。使用兼容渲染器，主场景设置正确。
3. 添加标记。在主场景准备完成后调用 `Oasis.enter(self, player_rig)`。把实际门、交互键、触屏或手柄动作连接到 `gate.activate()`。可监听 arrived 和 exit_requested 信号。不要在调用 activate 后自行删除场景。
4. 将输出目录放在项目外。命令行调用编辑器导入资源、导出 Web PCK，再启动导出包读取标记。构建会运行工程代码，仅对自己信任的工程执行。扫描时应在主场景就绪前完成标记初始化。修改落点、脚本或资源后重新构建。

```gdscript
extends Node3D

func _ready():
    Oasis.enter(self, $Player)

func _on_gate_activated():
    $Ferry.activate()
```

构建产物为 world.pck 与 manifest.json。[清单结构](../schema/engine.schema.json)定义允许的字段，sha256 绑定 PCK 文件，release 取规范化清单的 SHA-256。校验在加载构建时执行。发布时固定目录内容和运行版本。引擎代码由各自运营者维护，签名准入并不验证远程浏览器实际执行的每一行代码。

## 独立服务与审核

以下命令用于同一台开发机的独立进程联调。正式部署时双方只交换公开文件。传输给创作者的 host.json 仅含雾港节点名称和公钥。

```powershell
node sdk/engine-cli.js identity --data .oasis --out host.json
node sdk/engine-cli.js serve garden-build --host host.json --out peer.json --data .oasis-engine/garden --port 4191 --parent http://127.0.0.1:4173
```

保持服务开启。开发机运营者可在另一终端执行以下命令，直接登记已审查的构建。

```powershell
node sdk/engine-cli.js install garden-build/manifest.json --peer peer.json --data .oasis
npm start
```

也可以走创作者中心流程。二选一，同名世界不会覆盖。

1. 启动 `npm run hub`，打开 [本地创作者中心](http://127.0.0.1:4188/creator/)。点击「接入 Godot」，选择 manifest.json 和 peer.json，确认公开试玩授权，保留回执。无需提交工程、PCK 或私钥。
2. 运营者复核清单、署名、节点地址、公钥和 release。通过独立渠道核准 peer.json 后，将该公开描述存入 Hub 数据目录的 trusted/世界ID.json。默认本机目录为 .oasis/hub/trusted。不要自动信任投稿中的地址。
3. 在[本机运营端](http://127.0.0.1:4189/creator/#review)审核并确认发布。Hub 核实节点签名、版本和 admit 能力后，写入 registry/世界ID.engine.json。重启游戏宿主与网关加载新关系图及客户端来源。
4. 跨主机部署时，服务默认监听回环。使用独立 HTTPS 源反代到 4191，保留公开 Host 并转发 /.well-known/oasis.json、/rpc、/godot/。给 serve 指定 --url 公开源及 --parent 游戏页面的精确源，均不加路径及尾部斜杠。运营者须确认宿主和 Hub 均能访问所核准的服务。公网演示服目前限制回环通信，外部互联网主机上线需要单独配置网络许可。不要把访客浏览器指向开发机回环地址。

## 两个世界直接互通

例如 east 有一个出口，target_world 为 west，target_entrance 为 sunrise。west 必须在 sunrise 的 accept_from 加入 east。双方独立登记并通过审核后，宿主才显示这条连接。反方向需单独配置。每个世界保留雾港返程。若世界被撤下，刷新时可通过备用返程离开。

宿主按[传送门协议](PORTALS.md)签发短期预约。浏览器只向已登记的客户端加载场景，并检查窗口、来源及入口 ID。远端服务用固定的雾港公钥认证准入请求，核对来源、落点和 release 后签名。宿主确认回执并保存一次访问。未获准时保留原位置。世界服务可以分开运行，雾港仍是访问记录的协调者。

## 验收范围

- 从仓库运行 `npm test`、`npm run test:engine` 和 `node scripts/engine-hub.mjs`。浏览器测试使用 Playwright 与 Edge，需先安装开发依赖。离线发行包只带运行依赖。
- 本次包含真实 Godot Web 渲染、跨源进程对接、双向授权、原有旅程恢复和 Hub 审核。公网花园为同机运行的独立示例进程。
- 目前只提供 Godot Web 适配器。输入、物理及每帧渲染留在项目内。多人状态同步、原生应用跳转、Unity、Unreal、VR 跨世界接续尚未实现。公网 HTTP 下 Web 引擎使用静音驱动。
