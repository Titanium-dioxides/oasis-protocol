# Unity 与 Unreal 第一人称接入实验

先按[架构准则](ARCHITECTURE.md)选定交接范围。Unity 工程仅需事件时可直接挂载 [OasisEvents](NATIVE-EVENTS.md)，无需接管控制器。下文 F6、F7 是主动访问共享模拟的方案。

本文保留 F7 展厅的 L1 验收记录。F6 的原生地图接入与双端共享事件见 [L2 与 L3](NATIVE-WORLDS.md)。

目标是从两个已有游戏进入同一间 OASIS 展厅，再返回各自的游戏。原关卡和游戏进度仍由原引擎管理。展厅和花园由统一协议的宿主管理。此次没有把原地图、谜题或存档转换成多人世界。

## 两个公开工程

| 工程 | 核对的版本 | 副本的接入点 |
| --- | --- | --- |
| [ey6es/ramps](https://github.com/ey6es/ramps/tree/cee224a368cf09105c49d71e9b6478549be2185d) | Unity 2021.3.14f1，第一人称谜题原型 | SampleScene 中的 PlayerController.Start，角色头部摄像机。SDK 目标为 2022.3，请用副本测试升级 |
| [Mattia92/crypt-raider](https://github.com/Mattia92/crypt-raider/tree/81c53a98438e4d3c62a957d2d1752518c717f8ab) | Unreal Engine 5.0，C++ 解谜游戏 | ACryptRaiderCharacter::BeginPlay。仓库忽略了 [MedievalDungeon 目录](https://github.com/Mattia92/crypt-raider/blob/81c53a98438e4d3c62a957d2d1752518c717f8ab/.gitignore)，副本改用自带 FirstPersonMap 与原生 GameMode |

两仓库均附 MIT 文件，分别见 [Ramps 许可](https://github.com/ey6es/ramps/blob/cee224a368cf09105c49d71e9b6478549be2185d/LICENSE) 和 [Crypt Raider 许可](https://github.com/Mattia92/crypt-raider/blob/81c53a98438e4d3c62a957d2d1752518c717f8ab/LICENSE)。保留文件级版权信息。工具包不包含上游游戏源码或美术资源。引擎模板及第三方资源需单独确认使用条件。

## 重现接入

完整仓库或最小联测包根目录需 Node.js 22.13+，安装依赖后运行。下列命令约定两个源工程分别放在 `sources/ramps` 与 `sources/crypt-raider`。输出目录必须尚不存在。

```sh
npm run fps:prepare -- --project sources/ramps --out target/unity --sample ramps
npm run fps:prepare -- --project sources/crypt-raider --out target/unreal --sample crypt
npm run fps:verify -- --unity target/unity --unreal target/unreal --report target/report.json
npm run fps:host
```

通用项目去掉 `--sample`。通用模式复制适配器并声明依赖，还需按[引擎接入说明](../skills/oasis-fps-adapter/references/engines.md)绑定具体的控制器。若已有 OASIS 插件，先检查版本和场景绑定，避免重复装配。帮助其他 AI 复用时可提供[完整 Skill 目录](../skills/oasis-fps-adapter/SKILL.md)，入口名为 `$oasis-fps-adapter`。

## 操作和验收

1. 本机宿主开放 [发现清单](http://127.0.0.1:4322/.well-known/oasis-unified.json) 和 [会话统计](http://127.0.0.1:4322/stats)。两个客户端应连接同一宿主，使用 `oasis-unified/2.0.0` 和 `POST /v2/spatial`。
2. Unity 打开副本的 Assets/Scenes/SampleScene.unity，检查包导入和传统输入支持。Unreal 生成工程并构建 CryptRaiderEditor，确认启动的是 FirstPersonMap 和接入的 Pawn。用 F7 请求进入，首个有效快照到达后才接管输入与镜头。
3. WASD 行走，移动鼠标转向。第二个出生点面前有展台，先向左走到中间过道。靠近门按 E 换区，在花园按空格跳跃。返回展厅后跳跃应不可用。再次按 F7 恢复原游戏输入和视角。检查断开连接时能否释放会话和临时场景。原世界的其他脚本仍可能继续运行。
4. 两个物理设备不能共用 127.0.0.1。这里仅提供同机测试环境。不要将这个临时宿主直接用作公网服务。

## 验证边界

`fps:verify` 需要 .NET 8 SDK 和 C++17 编译器。Windows 使用 MSVC x64 与 Windows SDK。先对 Unity 控制器和 SDK 做 Roslyn 语法检查。C# 真实协议代码负责编码、解析与检查返回快照，C++ 真实方向和坐标函数负责计算输入。Node 负责 HTTP 和 Unreal 消息封装。独立的可控时钟宿主测试双人可见、过门换区、跳跃、离场清理。默认 JavaScript，指定 `--backend rust` 且设置 OASIS_RUNTIME_BIN 可重复验证 Rust 宿主。

这些检查不覆盖 Unity 编辑器编译、Unreal Header Tool、引擎插件 HTTP 生命周期、渲染效果或实际键鼠。只有实际启动两边工程并完成上述操作后，才可记录原生联机验收通过。
