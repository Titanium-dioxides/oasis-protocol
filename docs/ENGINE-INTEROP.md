# OASIS 多引擎接入规范

**草案 0.1.0-draft.1**　协议标识 `oasis-interop/0.1.0-draft.1`

本规范面向世界作者、引擎插件开发者和运营者。以“两个客户端从不同设备进入交汇层”为例，运营者决定谁可以进入，世界服务决定角色能走到哪里，引擎决定墙面材质、脚步声和角色动画。两端可以看起来不同，但对同一扇门的位置、是否能走过去和穿越结果必须一致。

本版提供离线发现清单、能力选择、空间快照转换及验收样例。发现清单尚未进入公网注册流程。已有的 [Godot 构建格式](ENGINE.md)、[星门](PORTALS.md)和[连续空间](SPATIAL.md)按各自版本运行。本文的“必须”表示符合相应接入模式的要求，“建议”表示可替代的参考实现。

## 1. 先选接入模式

| 作者目标 | profile | 必须实现 | 独立验收 |
| --- | --- | --- | --- |
| 制作一整个可穿越的独立世界 | `oasis-portals/1.3.0` | 入口、出口、加载就绪、失败恢复、交接回执 | 玩家可在两个世界往返，失败不丢失来源访问 |
| 为现有共享空间制作另一种客户端 | `oasis-spatial/1.6.1` | 行动输入、权威快照、空间基准、场景更新、离线清理 | 同一实例内双向可见、移动一致、碰撞和门一致 |

例如，Unity 制作的独立画廊可以只做星门接入。要让 Unity 游客在同一交汇层中看见浏览器游客，则需要实现共享空间模式。每份清单只描述一个 profile。两个模式应分别提交验收证据。VR 是输入输出能力组合，AI 观察者可以是无界面客户端。两者都没有绕过世界授权的特权。

## 2. 十分钟运行参考工具

源码目录使用 Node.js 22.13 或更高版本，先执行 `npm ci --ignore-scripts`。在项目根目录运行下列命令。工具只读取本地 JSON，无需上传工程或执行引擎构建。

```sh
node sdk/engine-cli.js validate-adapter examples/interop/world.json
node sdk/engine-cli.js validate-adapter examples/interop/aurora.json
node sdk/engine-cli.js negotiate examples/interop/world.json --device examples/interop/device.json --entrance empty
node sdk/engine-cli.js project examples/interop/frames.json --basis z-up-pos-x-cm
npm run test:interop
```

第三条命令应选择 `web`。把设备能力中的 `input.touch` 换成 `input.gamepad`，会选中 `desktop`。第四条的第二个结果应卸载三个区域、加载三个区域，原点平移为 `[-2400,0,0]` 厘米。CLI 成功返回 0，输入错误返回 1，协商完成但无可用客户端返回 2。单个输入文件上限 1 MiB。

## 3. 发现与选择

[JSON Schema](../schema/interop.schema.json) 定义 `world` 与 `device` 两种文档。[世界示例](../examples/interop/world.json)列出五种实现，[设备示例](../examples/interop/device.json)给出本机已启用能力。[SDK](../sdk/interop.js) 还检查唯一标识、同世界入口和修订一致性。

| 字段 | 约定 |
| --- | --- |
| `world` | `owner/name`。由运营方目录将 owner 绑定到已核验的身份。显示名称、引擎名和地图编号均不充当身份 |
| `revision` | 世界规则、碰撞和入口契约的 64 位小写十六进制摘要。共享空间作者应为发行的同一份规则文件计算 SHA-256。不同客户端必须声明相同修订 |
| `entrances` / `exits` | 目的地解释入口。出口包含本地 id、目标世界 to 与目标 entrance。外部入口存在性和授权由目标服务复核。双向门分别声明 |
| `clients[]` | 每个实现有唯一 id、可扩展 engine 名、坐标预设 basis、交付方式 delivery、构建摘要 build、revision、requires 与 supports |
| `device.profiles` / `approved` | 本机接受的精确协议版本和本地运营者已审核的构建摘要。示例重复数字摘要只用于离线测试 |
| `device.capabilities` / `prefer` | 本机当前实际启用的能力，以及客户端 id 偏好顺序。不得将未获用户同意的传感器列为可用 |
| `needs` / `optional` | 必要能力为二维数组，组间全部满足，组内按顺序择一。可选能力仅在双方都支持时启用 |

**选择算法**。先验证结构和标识，再核对入口与 profile。按 prefer 顺序检查客户端，未列出的按清单原顺序。构建必须出现在本地 approved 中。所有 requires 必须由设备满足，且必须包含与自身交付方式一致的 `delivery.embedded`、`delivery.native` 或 `delivery.headless`。每个 needs 分组至少一项同时出现在 supports 与设备能力中。返回首个可用项和前序拒绝原因。未知的必需能力不得默认可用。未知可选能力可以忽略。没有候选项时保留原世界。

**信任边界**。设备文件用于本地决策。清单不包含启动命令或任意可执行 URL。协商成功只表明声明兼容。宿主仍需检查实际构建字节与摘要、发行者、许可、世界修订和目标服务授权。客户端自报的 approved 不能授予准入。凭据、会话和临时票据不得写入清单、导出包或渲染日志。

## 4. 输入、渲染与头显

| 语义 | 输入举例 | 适配器行为 |
| --- | --- | --- |
| `action.move` | 键盘、触屏、手柄、授权自动角色 | 转成世界水平移动向量，保留模拟量，长度最大为 1。焦点丢失、聊天和菜单打开时归零 |
| `action.activate` | E、点按、手柄确认、VR 扳机 | 只提交目的门的 id，由宿主按实际位置和规则裁决 |
| `output.visual` / `output.semantic` | 画面或结构化观察 | 作者明确允许二选一时可替代。观察者只接收获准的实体和事实 |
| `output.audio` / `output.haptics` | 声场、触觉 | 可选。缺少时用可辨认的图形、文字或其他可用反馈替代 |
| `pose.head` / `pose.hands` | 头显和手部跟踪 | 当前只做能力声明。跟踪原点、预测和重投影保留在客户端，不发原始姿态到现有 /spatial |

方向向量按玩家朝向在本机旋转一次。`intent(basis,motion,forward)` 接收引擎空间内的世界方向，返回 x、z、yaw。不要重复叠加相机朝向。竖直望向天空时保留上一有效水平朝向。身体根节点、眼高和手部锚点应分开。眼高不可写成角色脚底位置。

## 5. 坐标与单位

OASIS 使用米、右手系、+Y 向上、+X 向右、相机朝 −Z。位置数组按 XYZ 排列。当前共享空间以脚底为根，只有水平位置和绕 +Y 的弧度 yaw。零朝向为 `[0,0,-1]`，正 π/2 朝左，单位前向为 `[-sin(yaw),0,-cos(yaw)]`。

| 预设 | 参考引擎 | OASIS (x,y,z) 转引擎位置 | 转引擎单位方向 |
| --- | --- | --- | --- |
| `y-up-neg-z-m` | Three.js、Godot | (x,y,z) | (x,y,z) |
| `y-up-pos-z-m` | Unity | (x,y,−z) | (x,y,−z) |
| `z-up-pos-x-cm` | Unreal Engine | (−100z,100x,100y) | (−z,x,y) |

引擎应根据项目实际约定选择预设。资产正面方向可能与相机不同，应在模型子节点上校正。自定义引擎可在边界先换算到任一预设。旋转扩展如采用基底矩阵 B，应按 `B R B⁻¹` 转换旋转矩阵，先排除单位比例。当前协议没有任意四元数或骨骼传输字段。

引擎坐标依据可查阅 [Three.js 相机](https://threejs.org/docs/pages/Camera.html)、[Godot 3D 坐标约定](https://docs.godotengine.org/en/stable/tutorials/assets_pipeline/importing_3d_scenes/model_export_considerations.html)、[Unity 坐标和旋转](https://docs.unity3d.com/6000.0/Documentation/Manual/QuaternionAndEulerRotationsInUnity.html)、[Unreal 坐标](https://dev.epicgames.com/documentation/en-us/unreal-engine/coordinate-system-and-spaces-in-unreal-engine)及[默认单位](https://dev.epicgames.com/documentation/en-us/unreal-engine/units-of-measurement-in-unreal-engine)。

## 6. 共享空间的生命周期

`enter → snapshot → step / use / assist → leave`。现有 JSON 报文及回收规则见[空间协议](SPATIAL.md)。在示例宿主中 empty 对应 0，concourse 对应 1，静水浴场通过门进入。外部世界不继承这些数字映射。

1. 每个会话创建新的 `projector(basis)`。宿主保留 session 和 frame，在发出意图时附上当前 frame、递增 seq。服务端决定出生点和有效位置，客户端可预测和插值。
2. 同一会话只应用比已接受 seq 更大的快照。旧帧或重复快照在转换器中返回 null。重连成功后创建新转换器，不能混用上一次会话的序号。
3. 当 frame 改变或没有共同区域时，`reset=true`，丢弃旧场景和插值历史。连续行走跨块时 frame 保持不变。
4. 非重置时先按 `unload` 删除离场区域，再将 `shift` 加到保留区域和旧插值位置，最后按 `load` 添加新区域。shift 只应用一次。self 与 peers 已在新基准中，不能再加 shift。
5. 按完整 peers 集合更新角色。移除消失的临时 id，不将它当成跨世界身份。leave 或会话失效时释放区域、角色、输入和会话信息。

`projector` 返回的 load 条目给出 key、origin、size、bounded、blocks 和 doors。地块原点是地面中心。block.base 和 door.base 相对于该地块原点，footprint 是水平碰撞范围的完整边长，竖直分量为零。有限地图设置外墙，无边界区域不能给每块加外墙。内置布局由 [spatial.js](../client/spatial.js) 计算，使用 [frames.json](../examples/interop/frames.json) 离线重放。其他语言可消费转换结果或等价实现布局算法。区域种子需保留整数精度，使用 int64 或可精确表示这些整数的双精度类型。

**Level 0 的关键例子**。向前走过 24 米区块的北侧边界时，连续窗口保留六块，坐标原点平移使保留物体的 Z 增加 24 米。旧位置 −11.8 应先对齐为 12.2，再与新位置 11.9 比较，玩家实际向前走了 0.3 米。Unity 应平移 −24 米 Z，Unreal 应平移 −2400 厘米 X。不能把跨界当成瞬移、死亡或新访问。

## 7. 独立世界的星门交接

已有 Godot 包可通过 `describeGodot(manifest,owner,destinations)` 转为发现清单，示例见 [aurora.json](../examples/interop/aurora.json)。适配器按已有 manifest 的 releaseOf 生成修订，build 取 PCK 摘要。该兼容映射面向遵循现有 Web 模板交互的工程。非模板工程须复核实际输入能力。目的世界命名空间需要显式映射，不能根据本地短名推断归属。旧包仍使用原准入规则。

| 状态 | 事件和宿主责任 |
| --- | --- |
| 当前世界 | 完成协商，调用原有 portal prepare，取得临时 offer。目标不可用则留在原地 |
| 加载中 | 只使用已核验的目标和入口。确认加载者身份、首帧就绪和入口匹配。取消或失败时卸载候选客户端 |
| 提交中 | 复用同一 offer 提交。等待宿主确认，网络中断时查询当前访问，避免重复提交带来副作用 |
| 已抵达 | 根据权威 view 绑定访问并卸载来源。返程使用新的交接。始终提供退出会话的途径 |

现有网页桥接使用 `oasis.ready`、`oasis.exit`、`oasis.failed` 和 `oasis.move`。原生加载器需要另行实现对应生命周期。清单自身不会安装 Unity 或 Unreal 工程，也不会改变线上入口或既有签名逻辑。

## 8. 交付与验收

1. 提交经过校验的清单、每个构建的摘要和可运行的测试工程。标明使用哪个 profile、宿主版本、平台和已验证设备。
2. 对照[四引擎向量](../examples/interop/vectors.json)校验位置、正前方、左转、厘米换算和区域平移。参考 [C#](../examples/interop/OasisUnityBasis.cs) 与 [C++](../examples/interop/OasisUnrealBasis.h) 只覆盖数学转换。
3. 共享空间实现须检查重复快照、跨区连续性、断线清理和双向移动。`npm run test:interop:godot` 使用 [Godot 无界面程序](../examples/interop/ConcourseProbe.gd) 和真实浏览器连接临时本地宿主。设置环境变量 GODOT 指向 Godot 4.5.1 控制台程序，Windows 需要 Edge，其他平台需 Playwright Chromium。该测试只覆盖 Level 1 的双向状态，不验证 Godot 画面、Level 0 原生渲染或真实头显。
4. 独立世界还须验证目标拒绝、加载失败、重复确认和返回。设备声明仅在实际完成对应输入输出测试后才能列为已验证。

当前工具不认证第三方构建，不执行未知引擎工程，不提供自动跨进程启动、XR 姿态网络同步或公网新协议部署。
