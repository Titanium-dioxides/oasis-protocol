# OASIS Protocol · 绿洲协议

**[Hybrid 公网试玩](http://39.107.55.140:4173/hybrid/)** · [浏览器与 Unity 联机](docs/HYBRID.md) · [原生引擎优先准则](docs/ARCHITECTURE.md)

绿洲想让不同创作者用各自熟悉的引擎造世界，再通过共同的协议，把一个人的出口接到另一个人的入口。后室是这个想法的一次空间实验。

**[后室 Level 0–10 源码、启动与测试](series/backrooms/)** · [后室代码采用 MIT](series/backrooms/LICENSE) · [参与共创](CONTRIBUTING.md) · [层级出处与作者](series/backrooms/CREDITS.md)

| 我想参与 | 从这里开始 |
| --- | --- |
| 完善后室 | [层级与路线](series/backrooms/atlas.js) · [场景生成](series/backrooms/scene.js) · [提交线索或问题](https://github.com/Titanium-dioxides/oasis-protocol/issues/new?template=backrooms.md) |
| 共建绿洲平台 | [跨引擎协议](docs/UNIFIED.md) · [设备与动作](docs/SETTINGS.md) · [提出兼容性问题](https://github.com/Titanium-dioxides/oasis-protocol/issues/new?template=platform.md) |
| 在绿洲创造别的世界 | [开始制作世界包](CREATOR.md) · [创作者中心](HUB.md) · [分享世界构想](https://github.com/Titanium-dioxides/oasis-protocol/issues/new?template=world.md) |

[OASIS Unified 2.0 空间协议预览](docs/UNIFIED.md) 允许不同引擎共享世界、动作和传送门。官方参考实现使用 Rust + Bevy ECS，创作者可以直接编写[普通脚本世界](examples/unified/gallery.mjs)。安装依赖后执行 `npm run build:runtime` 和 `npm run unified`，打开 [Level 4](http://127.0.0.1:4321/?level=4)。[接入自检样本](examples/unified/trace.json)

[第一人称设置协议 0.1.0 草案](docs/SETTINGS.md) 定义基础设置与可选世界组件。创作者可对照[步行展厅声明](examples/interop/settings.json)和[设置 SDK](sdk/settings.js)，在后室 Level 4 与 Level 7 体验同一玩家切换动作能力。

本机运行后室需要 Node.js 22.13+。在仓库根目录依次执行 `npm ci --ignore-scripts`、`npm run backrooms`，访问 [127.0.0.1:4320](http://127.0.0.1:4320/)。

## [OASIS v1.9.1 · 玩家体验与本机运营](docs/OPERATIONS.md)

使用 Node.js 22.13+，在源码目录执行 `npm ci --ignore-scripts` 和 `npm run play`。Windows 试玩包已包含依赖，解压后直接运行 `Start-World.cmd`，保留终端窗口。

[进入余晖档案馆](http://127.0.0.1:4198/) · [查看运行状态](http://127.0.0.1:4198/atlas) · [打开本机运营台](http://127.0.0.1:4199/)

点屏幕上方的目的地，选择「步行引导」，到门前按 E 穿越。运营者可查看近 24 个小时的进入和穿越次数，处理反馈，发布限时公告，暂停或恢复指定实例入场。运营台仅供可信本机使用。新端口和新数据目录不会自动继承旧身份。

## [OASIS v1.9.0 · Universal Identity 统一身份](docs/IDENTITY.md)

使用 Node.js 22.13 或更新版本，在源码目录执行 `npm ci --ignore-scripts` 和 `npm run identity`。打开[本机试玩](http://127.0.0.1:4187/)，点右上角「旅客身份」，自行决定向每个世界展示的昵称、外观和物品。到访无潮庭院领取「潮汐琉璃」，回到档案馆试试携带授权。浏览器本机密钥暂不支持找回。

[身份与背包开发手册](docs/IDENTITY.md) · [玩家 SDK](sdk/identity.js) · [ATLAS 实例状态](http://127.0.0.1:4187/atlas)

## [OASIS v1.8.0 · World Runtime](docs/WORLD-RUNTIME.md)

在源码目录执行 `npm ci --ignore-scripts` 和 `npm run runtime`，访问[独立世界试玩](http://127.0.0.1:4186/)和 [ATLAS 实例状态](http://127.0.0.1:4186/atlas)。本地示例为余晖档案馆、无潮庭院两个世界，共三个独立进程。沿中轴向前走到门前，按 E 穿越。跨引擎交接、实例配置和资产授权见[开发手册](docs/WORLD-RUNTIME.md)。

## [OASIS Engine SDK v1.7.0](docs/ENGINE-1.7.md)

[Godot 原生客户端](engine/native/) · [Unity UPM 组件](engine/unity/) · [Unreal C++ 与蓝图插件](engine/unreal/OasisEngine/) · [一致性自测](docs/ENGINE-1.7.md#一致性自测)

在源码目录执行 `npm ci --ignore-scripts`。设置 GODOT 指向 Godot 4.5.1 后用 `npm run play:native` 启动独立本地游戏。其他引擎请用 `npm start` 启动共享宿主。运行 `npm run test:engine17` 检查跨引擎接入。

**[多引擎接入规范 · 草案 0.1](docs/ENGINE-INTEROP.md)**　[清单 Schema](schema/interop.schema.json) · [客户端和设备示例](examples/interop/) · [坐标验收向量](examples/interop/vectors.json)

运行 `npm run test:interop` 验证发现、能力选择、坐标换算和连续区域切换。运行 `npm run test:interop:godot` 验证浏览器与 Godot 无界面客户端在本机交汇层双向移动。

**[ATLAS 1.5.0 · 私有管理台](docs/ATLAS.md)** ｜ [OASIS Engine SDK 1.4.0](docs/ENGINE.md) ｜ [跨引擎星门](docs/PORTALS.md) ｜ [Creator Hub 1.4.0 · 创作者中心](HUB.md) ｜ [Creator SDK 1.1.0](CREATOR.md) ｜ 世界协议 v1.0.0 ｜ [协议正文](PROTOCOL.md) · [系统接入](V1.md) · [世界包格式](schema/world.schema.json) · [参与共创](CONTRIBUTING.md)

让一部电影的结尾成为游戏的起点，再让游戏中的一次选择成为下一部电影的开场。

## [v1.6.1 · Spatial Genesis 空间创生](docs/SPATIAL.md)

使用 Node.js 22.13 或更新版本运行 `npm ci --ignore-scripts` 和 `npm start`，进入[初始空间](http://127.0.0.1:4173/)。WASD 或摇杆行走，拖动转身，在门前按 E 或点提示。入口采用 Three.js，需要 WebGL 2。无需构建 Godot 即可体验新空间。

- Level 0 可以持续行走，向任意方向探索。附近九块区域随移动更新，远离后原路可能改变。两人可在探索途中相遇。失散后没有定位或重连入口。
- Level 1 是[固定的交汇层](http://127.0.0.1:4173/#concourse)。可从 Level 0 的绿门或右上角菜单进入。正门通往 Level 2 静水浴场。右门前往创作者中心，本地需另行运行 `npm run hub`。
- 运行 `npm test` 和 `npm run test:spatial` 验证规则与双人交互。详见[空间协议和限制](docs/SPATIAL.md)。

## 旧版旅程 · v1.5.1

雾港站与原有存档迁至 `/journey`。以下旧版示例使用这个路径。

电脑按住 **WASD 或方向键**，手机按住圆形摇杆往想去的方向拖。拖动画面转身，松开按键或摇杆停步。雾港站等网页场景可点「重置视角」回到起点。输入对话时不会走动。位置属于本次浏览，刷新后会回到当前世界的入口，旅程记录仍然保留。

在雾港站按 E 或点星门选择目的地。星潮殿和极昼花园也支持键盘与触屏摇杆，点底部入口可以返回。进入 Godot 世界需要 WebGL 2。使用源码运行前先按[构建说明](docs/PORTALS.md)准备 Godot Web 资源，然后运行 `npm run test:movement` 验证键盘、触屏、跨引擎和聊天交互。另运行 `npm run test:creator` 验证星帆台。

## ATLAS · 管理者

解压完整发行包后使用 Node.js 22.13 或更新版本运行 `npm run atlas:demo`。访问[管理台](http://127.0.0.1:4192/)和[演示游戏](http://127.0.0.1:4174/)，试试「生成值班简报」「云汀站离线会影响哪些世界」「从雾港站怎么去星帆台」。本地演示与已部署的测试服相互独立。连接已有宿主、授权与故障恢复详见 [ATLAS 手册](docs/ATLAS.md)。

## Engine SDK · 极昼花园

解压 SDK，安装 Node.js 22.13 或更新版本，执行 `npm run engine:demo`。打开 [4180 预览](http://127.0.0.1:4180/journey)，点击穿越星门，选择极昼花园。用 Godot 4.5.1 导入 `engine/starter/project.godot` 可查看入口和出口标记。插件、打包、独立托管与申请流程见[开发手册](docs/ENGINE.md)。

## 穿越星门

离线体验包解压后运行 `npm start`，访问 [雾港站](http://127.0.0.1:4173/journey)，点击发光圆环或按 E。选择星光门前往星潮殿观星台，或走暗潮门进入侧廊。青色归航门回东码头，金色月台门回站台。若原旅程已在云汀站或其下游，可用隐私窗口体验新路线，原窗口保留旧旅程。

从源码运行前请先安装依赖。Godot Web 运行时随 1.4.0 体验包分发，源码仓库不跟踪 Godot WebAssembly 运行时。构建方式与协议见[星门手册](docs/PORTALS.md)。

## 通过网页提交世界

在游戏宿主运行时，用第二个终端执行 `npm run hub`，打开[创作者中心](http://127.0.0.1:4188/creator/)。可上传 .oasis、套用模板、旋转查看模型、提交入口申请及查询审核进度。运营端单独监听本机 4189。详细步骤见[创作者中心手册](HUB.md)。

## 创建自己的层级

运行 `node sdk/cli.js init icebay`，然后运行 `node sdk/cli.js preview icebay`。在 http://127.0.0.1:4180/ 抵达云汀站，选择 icebay。也可以用 `node sdk/cli.js preview layers/starport` 体验纸船与星环。详见[打包、独立托管与模型接入](CREATOR.md)。

## 先体验 3D 失物线

使用 Node.js 22.13 或更新版本，在源码根目录运行。Windows 体验包已附前端和服务依赖，安装好 Node.js 后可直接双击 `Start-Oasis.cmd`。

```sh
npm ci --ignore-scripts
npm start
```

打开 [本机雾港站](http://127.0.0.1:4173/journey)。交还铜钥匙，登车去云汀站，灯塔亮起后选择「下潜至回声井」。向听澜打听钟声，解开谜题。三站的世界包和拍摄清单都可独立导出。新层级的接口与限制见[独立创作示例](layers/echowell/README.md)。旧版 v1.0.0 压缩包仍是两站版。

雾港站、云汀站、回声井、角色模型分别运行在四个本机进程中。节点各自保管密钥和数据，使用显式配置的可信列表。关闭终端前按 Ctrl+C 退出。不要分发 `.oasis` 运行目录。3D 浏览器体验和 Rust QUIC 多人房间是两个独立入口。

![雾港站列车到站预览](docs/harbor.png)

## OASIS Network v1.0.0 · 联机房间与 VR 接口

[启动房间与接入指南](crates/oasis-net/README.md) · [历史同步](crates/oasis-net/src/replica.rs) · [头显与双手姿态](crates/oasis-net/src/xr.rs)

运行下面的命令，在本机创建一间临时 QUIC 房间。主机采纳归还钥匙事件，观察端会看到蓝灯亮起，并收到另一位参与者的模拟头部和双手姿态。无需头显或外部服务器。

```sh
cargo run --locked --release -p oasis-net -- demo
```

每个房间由创建者独立托管。历史使用可靠事件流，VR 姿态可选且不写入存档。当前提供引擎接入接口与模拟输入，尚未包含头显驱动、立体渲染或跨主机共识。协议、核心、网络三个组件分别版本化。

## OASIS Core v1.0.0 · Rust 无图形运行时

[核心开发指南与基准报告](crates/oasis-core/README.md) · [分支历史](crates/oasis-core/src/timeline.rs) · [实体模拟](crates/oasis-core/src/simulation.rs) · [模型适配](crates/oasis-core/src/dialogue.rs)

Core 可读取 1.0.0 与旧版 0.1.0 世界包。使用 Rust 1.89.0，在仓库根目录运行以下命令即可观察旧版两个结局如何改变列车的运动和阿澄的台词。

```sh
cargo run --release --locked --example fogharbor
```

## 第一站 · 雾港

凌晨 04:17，停运七年的雾港站出现了一张明天的到站通知。值班员阿澄把一枚铜钥匙递给旅人。故事从这里交给下一位作者。

| 剧情节点 | 持钥匙的人 | 车站与信号灯 | 导演可以接拍的第一镜 |
| --- | --- | --- | --- |
| `common@0` | 旅人 | 停运，灯灭 | 旅人看向售票窗 |
| `reopened@1` | 阿澄 | 通车，蓝灯亮 | 空车运来一块旧站牌 |
| `tide@1` | 旅人 | 停运，灯灭 | 旅人听见钥匙里的潮声 |

两个结局共用角色和初始设定。换一个模型演阿澄，台词可以变化。钥匙的归属只由已采纳的事件决定。旧站牌和潮声仍是待拍的创意。

## 快速运行 · Quick start

在仓库根目录使用 Node.js 22.13 或更高版本和 npm。

```sh
npm ci --ignore-scripts
npm test
npm run demo
node src/cli.js examples/fogharbor.json state reopened@1
node src/cli.js examples/fogharbor.json film shot-tide
```

第四条命令应输出以下事实。第五条命令会导出另一条线的拍摄清单，包含镜头草稿、角色外观、引用版本、贡献者和使用条件。

```json
{"service":"open","signal":"blue","key_owner":"clerk","choice":"returned"}
```

用你自己的包替换文件路径即可进行检查。失败时命令行程序返回非零退出码并显示错误类别。演示无需 API 密钥或付费服务。

## 接入自己的模型

在仓库根目录创建一个 `.mjs` 文件，用宿主提供的适配函数连接自己的推理服务。下面的函数是一个可以直接运行的本地替身。

```js
import { readFileSync } from 'node:fs';
import { loadWorld } from './src/world.js';

const world = loadWorld(JSON.parse(readFileSync('examples/fogharbor.json', 'utf8')));
const result = await world.dialogue({
  capability: 'performance@1',
  at: 'reopened@1',
  character: 'clerk@1',
  utterance: '今晚会有车吗？'
}, async ({ character, facts, utterance }, signal) => {
  // 接入真实服务时，把 signal 传给异步请求，并返回同样的两个字符串字段。
  return { line: facts.signal === 'blue' ? '看，灯亮了。' : '再等等。', emotion: 'quiet' };
});
console.log(result);
```

适配函数只收到选定角色的版本标识、获准读取的事实和当前发言。宿主负责选择模型和控制外发数据。模型输出多余字段、调用失败或超时时，程序使用预写台词。完整行为见[协议第 4 节](PROTOCOL.md#4-角色对话)。

## 谁可以参与

- **世界观作者**可以在样例的基础上设计另一座车站，留下一个有两种后果的选择。
- **游戏开发者**可以在自己的引擎中读取世界包，重放事件并核对[测试向量](examples/vectors.json)。
- **模型开发者**可以用同一个角色、两条时间线试演，检查是否错误地读到了另一条线的事实。
- **导演**可以从指定节点拿到拍摄清单，指出还需要哪些素材标识和连续性信息。

世界模型内部状态互换、视频渲染、全网共识和授权结算不在本版范围内。后室的[代码与改编内容许可说明](series/backrooms/LICENSING.md)单独列明。仓库其余部分没有统一的开源许可证，示例内的使用声明只演示协议字段。
