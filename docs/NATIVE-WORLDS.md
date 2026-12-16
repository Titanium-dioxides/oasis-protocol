# OASIS Native Worlds · L2 与 L3

[浏览器试玩](http://127.0.0.1:4336/) · [世界目录](http://127.0.0.1:4336/native/registry) · [当前会话](http://127.0.0.1:4336/stats) · [引擎副本准备](FPS-ADAPTER.md)

## 试玩

点击进入世界，出生点左前方有一个悬浮的引路人。按 E 对话，门亮起后沿过道前进，靠近门再按 E。到达方庭后与回声交谈，打开回程灯。可以打开两个浏览器窗口，或用 Godot 作为第二端。键鼠使用 WASD、鼠标、空格与 Esc，触屏使用方向按钮、滑动环视和交互提示。

工程副本使用 F6 进入这两个世界，F7 仍可进入旧展厅。访问期间按 F6 返回原游戏。F6 从折面平台开始，两端使用同一个出生分配器。Unity 在匹配的 Ramps 场景里保留原场景画面，Unreal 在匹配的 FirstPersonMap 中把共享姿态映射回 UE 坐标。其余地图使用方块代理。原引擎角色不再同时控制访问镜头。原场景部分脚本仍可能继续运行。

## L2 · 从原工程注册地图

本次使用 [Ramps](https://github.com/ey6es/ramps/tree/cee224a368cf09105c49d71e9b6478549be2185d) 与 [Crypt Raider](https://github.com/Mattia92/crypt-raider/tree/81c53a98438e4d3c62a957d2d1752518c717f8ab)。出于工程依赖限制，后者选用随仓库提供的 FirstPersonMap，未使用缺少 MedievalDungeon 资源的 Dungeon。参见[许可与工程来源](FPS-ADAPTER.md)。

| 来源 | 读取内容 | 近似与限制 |
| --- | --- | --- |
| Unity 2021.3.14f1 SampleScene | 变换层级、出生点、10 个碰撞体，生成 7 块地面和 3 个障碍 | 3 段连接面投影到平面，另一个曲面近似成包围盒。未迁移缩放、分裂与曲面重力脚本 |
| Unreal 5.0 FirstPersonMap | 扫描 60 个外部 Actor 描述，读取 PlayerStart、地面和 46 个障碍物 | 32 个曲面或斜坡使用轴对齐包围盒。灯光、非静态物件等不作为碰撞导入 |

[读取器](../scripts/import-native.mjs) 只支持上述两份场景的序列化子集。源文件指纹、坐标原点、几何及忽略项保存在导出 JSON。不要把这两套读取规则直接套用到任意工程。其他引擎可按[地图格式](../schema/native-map.schema.json)生成数据，交给 [nativeSeries](../sdk/native-world.js) 生成可由 serveUnified 加载的有限世界。地图以出生点为相对原点，米制、Y 向上、−Z 向前。原生锚点也用这一坐标基准表示。Unreal PlayerStart 的地面位置为 (900,850,0) cm，对应协议 (8.5,0,−9) m。

地板以 deck 表示。宿主将可行走区域外部切分为 void 碰撞块，客户端不渲染这些边界。出生点、交互点和出口都需要通过净空检查。保留共享地图的结构，未提取美术资产。

## L3 · 同一房间与共享事实

[路线表](../examples/native-worlds/routes.json) 额外创作了两名 NPC、两次开灯事件和双向入口。每个世界一个引路人，一次可重复确认的解锁。当前不转换原游戏的任意行为树或蓝图。自定义服务端逻辑可通过 createRoom 扩展。事件按房间存于内存，用户离场后保留，进程重启后复位。

沿用 Unified 的 enter、step、use、leave。服务器根据位置决定 near。客户端不能提交开门结果。native 字段在完整和增量回包中均存在，包含导引员、门、锚点、事件及状态修订号。不同步引擎对象指针。sceneId 包含地图和路线的修订信息，frame 标记一次访问。只有宿主确认穿门才替换场景。

## 复现实验

Unity Windows 接入可直接按 [Ramps 工程、构建和播放器测试](../engine/unity/README.md) 执行。下列双端探针可独立运行。

仓库根目录使用 Node.js 22.13+，安装依赖后执行。独立工具包使用 npm ci --ignore-scripts。两个上游工程需单独获取。输出副本目录需未存在。

```sh
npm run worlds:import -- sources/ramps sources/crypt-raider target/native-worlds
npm run fps:prepare -- --project sources/ramps --sample ramps --out target/ramps-client
npm run fps:prepare -- --project sources/crypt-raider --sample crypt --out target/crypt-client
npm run test:worlds
npm run fps:verify -- --unity target/ramps-client --unreal target/crypt-client --worlds target/native-worlds --report target/paired.json
npm run worlds:cross
npm run worlds:host
```

前两类联测需要 .NET 8 SDK、C++17 编译器，Windows 直接联网测试需要 MSVC 和带 C++/WinRT 的 Windows SDK。跨引擎联测使用 Playwright、Edge 和 Godot 4.5.1，环境变量 GODOT 可指定可执行文件。默认使用 JavaScript 或检测到的运行时，指定 OASIS_RUNTIME_BIN 并给 fps:verify 传 --backend rust 可测试 Rust。

用 Godot 手动加入本机宿主时，另开一个进程执行以下命令。

```sh
godot --path engine/native -- --server=http://127.0.0.1:4336 --unified --level=0
```

## 已验证与未验证

- 规则测试覆盖无效几何、阻挡、共享事件、远距离操作拒绝、重复确认、旧访问失效和离场。
- 协议回放使用 C# 编解码、C++ 输入和 Node HTTP。Windows 额外用两个独立进程通过 HttpClient 与 WinHTTP 实时连接，双向确认不同玩家触发的事件。
- Three.js 浏览器与 Godot 真实进程已在同一个 Rust 宿主完成往返。Godot 使用无窗口模式，截图来自浏览器。
- Unity 2022.3.62f2c1 已构建 Windows Mono 开发版。两份独立的 Unity 播放器通过 Rust 宿主验证了双向解锁和往返，使用 Direct3D 11 捕获了开门前后的相机画面。无图形测试另行覆盖了原控制器与相机恢复、跳跃、断线和会话清理。
- 自动测试直接调用适配器。实体键鼠、Unreal Header Tool、Unreal 播放器与 Unity 的实际联机、代理地图与原关卡的逐点精度仍待验证。
