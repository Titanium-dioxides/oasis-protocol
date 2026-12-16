# 原生事件接入 · oasis-events/0.1.0

[架构准则](ARCHITECTURE.md) · [执行方案](EXECUTION.md) · [Unity 构建](../engine/unity/README.md)

适用于独立模拟的作品共享少量公共事实。例如两名玩家分别在自己的存档中行走，任意一人点亮公共灯，另一人可以查询灯的状态。两人不共享坐标、角色姿态或碰撞。需要玩家互相看见、统一判定距离时，应选择[多人空间](UNIFIED.md)或作品原有的多人服务器。

## 试玩

在已构建的 Ramps 工程上运行 `npm run unity:play -- <工程目录>`。原游戏默认离线运行。按 F8 开启事件模式，在出生点按 E 点亮左前方的灯，再到前方门框附近按 E 申请访问展厅。只有事件服务确认入口、玩家仍在门边且展厅返回有效快照后，展厅才接管角色和镜头。按 F7 返回。单独按 F7 仍可直接访问公开展厅。

灯和门是原场景的本地标记，不增加碰撞。F8 开启时读取一次，按 E 时交换意图，不轮询。另一端点灯后，重新开启 F8 或在门边交互即可读取新状态。服务离线时可以继续原游戏，重新按 F8 关闭或开启。F6 的共享地图与这盏灯相互独立。

## 最小交换

运行 `npm run worlds:events` 即可单独启动 [Node 示例服务](../examples/native-worlds/events.mjs)，不需要地图、Rust 或 Unity。回环地址为 `http://127.0.0.1:4337/events`。GET 查询版本、世界和方案。POST 使用 `application/json`。按顺序试发以下三条独立请求。

```jsonl
{"version":"oasis-events/0.1.0","world":"ramps","op":"read"}
{"version":"oasis-events/0.1.0","world":"ramps","op":"emit","signal":"light"}
{"version":"oasis-events/0.1.0","world":"ramps","op":"emit","signal":"pass"}
```

点灯后的通行回复如下。

```json
{"version":"oasis-events/0.1.0","world":"ramps","revision":1,"facts":["beacon-lit"],"portal":"gallery"}
```

- [消息结构](../schema/events.schema.json)禁止附带位置、输入、会话和客户端指定的结果。示例只接受登记的版本、世界和信号。无效请求返回 HTTP 409。
- [事件服务](../sdk/events.js)维护只增不减的事实集合。同一事实重复写入不增加修订号。修订号等于当前事实数，仅在本次服务实例中有效。服务重启后清空。
- 读取、点灯和锁定时申请通行，均返回空的 `portal`。已点亮时申请通行才返回目标 ID。接入方仅在对应的本地交互仍然有效时，使用预先配置的目标映射。取消会忽略未完成的回复，已确认的共享事实不回滚。
- 本机示例允许任何参与者点灯，距离由原游戏决定，不提供身份、访问授权或持久化。此接口不应用于判定奖励、交易、受限入口和共享碰撞。

## 接入自己的作品

[执行声明示例](../examples/native-worlds/ramps.execution.json)将纯本机方案排在首位。需要共享时才显式选择 `beacon`。执行层的 `authority: device` 描述作品模拟，公共灯单独由事件服务裁决。Unity 示例通过 F8 显式开启，使用固定的本机绑定，无需在播放器中解析 JS 执行声明。

Unity 直接挂载 [OasisEvents](../engine/unity/Runtime/OasisEvents.cs)，配置 `world` 和 `server`，订阅 `Confirmed` 与 `Failed`。在需要时调用 `Read()` 或 `Emit("light")`。同一组件一次只允许一个在途请求。发送返回值表示是否接受调用，只有回调可以确认事实。离开场景时调用 `Cancel()` 或禁用组件。示例的交互距离、模型和目标映射见 [RampsEvents](../scripts/unity/RampsEvents.cs)。

原生事件不会创建空间会话。切换到其他模式后，目标世界自行决定是否启用服务器模拟。该接口不改变 F6 实时同步的更新频率。
