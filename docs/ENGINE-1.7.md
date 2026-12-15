# OASIS Engine SDK 1.7.0

跨引擎动作、组件增量与可替换运行时见 [Unified 2.0 预览](UNIFIED.md)。本页 1.7 客户端仍可通过 `/spatial` 接入兼容宿主。

本版在现有 Spatial Genesis 宿主上增加原生视图。Godot、Unity、Unreal 和旧网页能加入同一交汇层。原生视图提供几何、门、玩家姿态和交互状态，由各引擎自行渲染。原来的 Godot PCK 发布流程仍见 [Engine SDK 1.4](ENGINE.md)。设备能力协商见 [互操作草案](ENGINE-INTEROP.md)。

## 启动

使用 Node.js 22.13+。Windows 试玩包解压后双击 `Start-OASIS.cmd`。包内提供 Godot 4.5.1 Win64 运行程序、工程和宿主依赖，需本机有 Node.js。它在本机随机端口新建宿主并启动游戏，退出时关闭宿主。重复启动会得到各自独立的世界。

在源码目录先执行 `npm ci --ignore-scripts`，离线 SDK 压缩包已带运行依赖，可跳过此步。`npm start` 启动共享宿主，默认入口为 http://127.0.0.1:4173 。按需另开终端，godot 为 Godot 4.5.1 可执行文件。通过环境变量 GODOT 指定程序路径后也可用 `npm run play:native` 一起启动临时宿主和原生客户端。

```sh
godot --path engine/native -- --server=http://127.0.0.1:4173
godot --headless --path engine/native -- --server=http://127.0.0.1:4173 --verify
```

Godot 使用 [HTTPRequest](https://docs.godotengine.org/en/4.5/classes/class_httprequest.html)。WASD 移动，按住鼠标左键拖动环视。初始空间向左约 6 米，再向前走到绿色门前按 E。交汇层正中直走进入静水浴场，再通过浴场正门返回。M 辅助穿越，Esc 或手柄 Start 打开和关闭探索菜单。菜单内可以继续探索或离开世界。`--concourse` 从 Level 1 出生。Level 2 只允许经门进入。`--verify` 会自动走完 0 → 1 → 2 → 1 → 0，再验证连续换区和离开，不与 `--concourse` 混用。

[Unity 工程接入](../engine/unity/README.md) · [UE 插件和蓝图流程](../engine/unreal/OasisEngine/README.md)

Unity 将 org.oasis.engine-1.7.0.tgz 导入 Package Manager，添加 OasisWorld。在 Unreal C++ 项目 Plugins/ 下解压 OasisEngine，编译并添加 Oasis Spatial Component。两者都需要 1.7.0 宿主。C# 数据模型、C++ 数学库有独立验证程序，尚需 Unity Editor、Unreal Editor 实机编译。XR 可以将手柄和相机方向映射到 SetMotion，当前没有头显渲染样例或全身追踪。

## 设置与动作

支持 [第一人称设置协议](SETTINGS.md) 的宿主随完整区域发送 `settings`。引擎先提供本地必选设置，再按世界声明和适配器能力启用可选组件。旧引擎可以忽略新增字段。

## 原生视图

以 JSON 向宿主同源 POST `/spatial`，Content-Type 设为 `application/json`，Origin 与宿主一致。SDK 版本、空间报文版本、世界包版本独立演进。省略 sdk 使用旧网页格式。仅连接自己选择的宿主，HTTP 仅供测试。

```json
{"version":"oasis-spatial/1.6.1","sdk":"oasis-engine-view/1.7.0","op":"enter","level":0}
```

- enter 支持 level 0、1。首次响应包含 session，后续保存在网络层。不要写入日志、蓝图、截图、认证文件或转交其他世界。
- 每个会话同时只发一个请求。约 100 ms 发一次 step。携带 version、sdk、session、frame、递增整数 seq、known、x、z、yaw。x 和 z 是世界坐标下的水平输入分量，范围为 -1 到 1，松开归零。yaw 是弧度。宿主按前一输入积分并裁决碰撞和位置。切换 frame 后清理输入，seq 继续递增。
- use 携带当前 near 对应的 door，assist 不需要 door。过远会返回 TOO_FAR。丢包后用 step 同步真实状态，禁止自动重放交互。SPACE_EXPIRED 后重新 enter 并重置 seq 和缓存。leave 只需版本、操作和 session。
- 首帧与换区响应携带 regions。确认安装完成后，下次请求回传 known 等于 sceneId。相同时服务端省略 regions。缓存损坏时清空 known 请求重传。self、peers 的坐标属于当前窗口，区域 x,z 是中心，blocks 和 doors 相对于区域，w,d,h 是完整尺寸。key 必须作为字符串保存。
- Level 0 只保留 3×3 个 24 米区块。用重叠 key 的新旧中心差平移相机与插值缓存。离开窗口的区域卸载。切换 frame 或没有重叠时重建，禁止将 key 当作全局地址。Level 1、2 是有限空间，共享编号 0。换层务必清空旧几何。旧 frame 的延迟输入不产生移动。

| 引擎 | 位置转换 | 前向 | 单位 |
| --- | --- | --- | --- |
| Godot | x, y, z | −Z | 米 |
| Unity | x, y, −z | +Z | 米 |
| Unreal | −100z, 100x, 100y | +X | 厘米 |

方向向量只换轴，不能乘 100。玩家姿态是脚底位置，样例眼高 1.63 米。OASIS 偏航为 0 时看向 −Z，正 π/2 时看向 −X。

## 一致性自测

在完整 SDK 根目录运行命令，安装包也提供 `oasis-engine` 同名命令。`--out` 只写新文件。自测报告按 math、scene 和 host 分开，结果只覆盖所执行的项目。报告哈希供本地比对，不提供官方签名或运行时身份保证。

```sh
npm run test:engine17
node sdk/engine-cli.js probe http://127.0.0.1:4173
node sdk/engine-cli.js challenge y-up-pos-z-m --out input.json
node sdk/engine-cli.js reference y-up-pos-z-m --out example.json
node sdk/engine-cli.js certify observed.json --out report.json
```

1. probe 对运行中的宿主发起短会话，检查进入、确认缓存、移动补发、往返和离开。请使用测试宿主。离线换算与场景检验无需联网。
2. challenge 选择 y-up-neg-z-m、y-up-pos-z-m 或 z-up-pos-x-cm。把 input.json 提供给自己的引擎。reference 输出的是文件格式和参考答案。observed.json 应由引擎实测导出，直接复制参考答案只能验证工具本身。
3. math 报告包含 suite、basis、profile 为 math，以及 position、forward、shift、input。前三个向量由 OASIS 转到本机，input 将本机 motion 和 look 还原为 x、z、yaw。scene 还需输出 frames，逐帧包括 reset、shift、load、unload、position、forward、peers、doors。顺序采用输入窗口顺序，键用字符串。重复和过时帧输出 null。doors 为每个新加载区域的 [key, id, 区域内门底坐标]。换层时 reset 为 true，卸载列表留空。
4. certify 按字段比较，绝对误差上限 0.0001。退出码 0 通过，2 为字段不一致，1 为命令、输入或网络错误。失败列表给出字段路径。自测不会加载第三方可执行文件。

### 用 Godot 工程生成真实场景报告

以下命令把带有 regions 的测试帧送进原生客户端的快照处理函数，再读取加载的区块、门、相机偏移和玩家。示例使用 PowerShell，输出路径使用绝对路径。

```powershell
node sdk/engine-cli.js challenge y-up-neg-z-m --out godot-input.json
godot --headless --path engine/native --script res://Certify.gd -- "$PWD/godot-input.json" "$PWD/godot-output.json"
node sdk/engine-cli.js certify godot-output.json
```

### 独立编译验证

以下命令在 Windows PowerShell 运行，分别需要 .NET 8 SDK 和配置好 MSVC 的开发者终端。最后两条命令检查两种数学库。C# 探针指定宿主时还会验证协议序列化、移动和换层。

```powershell
dotnet build scripts/engine17/UnityProbe.csproj -o target/probe
dotnet target/probe/UnityProbe.dll http://127.0.0.1:4173 | Set-Content -Encoding ascii unity.json
cl.exe /nologo /std:c++17 /EHsc /Fe:UnrealProbe.exe scripts/engine17/UnrealProbe.cpp
.\UnrealProbe.exe | Set-Content -Encoding ascii unreal.json
node sdk/engine-cli.js certify unity.json
node sdk/engine-cli.js certify unreal.json
```
