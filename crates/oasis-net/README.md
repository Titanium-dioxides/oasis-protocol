# OASIS Network v1.0.0

房间通信沿用 `oasis-net/0.3.3` 与 XR1。Core 1.0.0 可校验两种世界包版本，同一房间仍需相同的初始定义。开启 `--features openxr` 后，[原生适配器](src/openxr_bridge.rs) 可以从宿主的 OpenXR 会话采样。下文保留原始 0.3.3 房间演示与历史说明。

在同一条故事线上，可以让游戏客户端、导演观察端和 VR 玩家共享已经发生的事实，同时各自选择如何呈现角色。每个房间管理一个世界包的一条分支，创建者可以独立托管。运行不依赖公共目录。房主是本房间唯一的事件写入者，其他节点可保存副本并另行开房。

## 立即运行

在仓库根目录使用 Rust 1.89.0 构建。Windows 可使用打包的程序，直接在解压后的目录运行第二条命令。示例中以 Windows PowerShell 为例，其他系统将可执行文件替换为 `./target/release/oasis-net`。

```powershell
cargo build --locked --release -p oasis-net
.\target\release\oasis-net.exe demo
```

使用 Windows 压缩包时命令为 `.\oasis-net.exe demo`。演示在回环地址创建房间和两个真实的 QUIC 连接。列车由停运变成通车，钥匙从旅人转到阿澄手中。程序还会核对一帧模拟头部和双手数据，结束后自动关闭房间。

## 分开运行三个进程

在同一个仓库根目录分别打开三个终端。下方示例用 `127.0.0.1`，只在当前电脑上联机。源文件为 [雾港站起点](../../examples/fogharbor-start.json)。房间从 reopened@0 开始，另一条 tide 时间线不会被同步。

**终端 A · 主机**

```powershell
.\target\release\oasis-net.exe serve examples/fogharbor-start.json reopened 127.0.0.1:7443 room-1.der
```

看到 ready 后启动 B 和 C。每次启动产生新的临时证书和私钥。只有公开证书保存为 DER 文件，已有文件不会覆盖。再次运行时请改用新文件名，所有客户端使用相同的地址和对应证书。

**终端 B · 观察端**　监听 30 秒，退出时保存自己的世界包。

```powershell
.\target\release\oasis-net.exe join examples/fogharbor-start.json reopened 127.0.0.1:7443 room-1.der 30 observe room-copy.json
```

**终端 C · 模拟 VR 玩家**　发布 10 秒模拟姿态，不读取实际设备。

```powershell
.\target\release\oasis-net.exe join examples/fogharbor-start.json reopened 127.0.0.1:7443 room-1.der 10 sim-xr
```

回到主机，在 B 仍连接时输入下面这行 [已采纳事件](../../examples/return-key.json)。在线端会收到 update，后加入的端会补齐这条事件。

```json
{"id":"e1","base":0,"actor":"traveler","action":"return_key","rule":"key-choice@1","status":"accepted","accepted_by":"a"}
```

在主机输入 `save room-host.json` 可以显式保存，`quit` 结束房间。主机关闭前，等待 B 正常结束，再执行以下命令验证断线后的副本。省略秒数会在完成一次同步后退出，默认使用 desktop 模式。不会自动写回源文件。

```powershell
.\target\release\oasis-net.exe join room-copy.json reopened 127.0.0.1:7443 room-1.der
```

**局域网试验**　仅在可信网络中使用。房主绑定本机局域网 IP，参与者使用该地址、对应的公开证书和相同的世界定义。当前没有玩家身份验证、私有房间权限、自动发现、NAT 穿透或公网运营支持。任何能连到主机、满足加入条件的参与者均可选择观察姿态。只使用可共享的数据和获得同意的输入。

## 可靠事件与增量同步

1. [Replica](src/replica.rs) 使用 Core v0.2.0 验证 v0.1.0 世界包。为目标分支建立 SHA-256 摘要链。初始摘要覆盖网络版本、分支名和清除 films 及所有 events 后的定义。每条新记录以先前摘要和已验证事件的序列化字节计算下一摘要。摘要用于比对历史，作者身份仍由宿主核验。
2. [Peer](src/room.rs) 使用房间证书建立 QUIC 连接并在双向流提交版本、分支、已知修订号、摘要和订阅模式。双方要使用相同的初始定义，包括条目与数组顺序。历史分叉、客户端超前或分支不符都会被拒绝。当前摘要使用 Rust 实现的 JSON 序列化规则，跨语言实现需先对照测试。
3. 主机在可靠流中依次发回缺失事件，然后持续发送新增事件。每条消息以 4 字节大端长度开头，后接不超过 4096 字节的 JSON。客户端检查连续性、摘要和 Core 规则。SDK 中使用 `next_event().await` 消费后续改动，`replica().export()` 获取可重新载入的完整包。进程退出前应主动保存，连接中断时由宿主使用最近的副本重连。
4. 当前每个房间限制 32 条连接，客户端事件接收队列为 64 项，队列满时可靠流施加背压。慢连接不会持有主机的历史锁等待网络写入。这里只同步已采纳事件，未同步完整 ECS、模型权重、电影素材或其他分支日志。

## VR 接入约定

| 客户端模式 | 接收事件 | 接收远端姿态 | 发布姿态 |
| --- | --- | --- | --- |
| desktop，默认 | 是 | 否 | 否 |
| observe，导演或旁观者 | 是 | 是 | 否 |
| sim-xr，SDK 中为 Mode::Xr | 是 | 是 | 是，命令行仅生成模拟姿态 |

**本地渲染**　头显的相机和控制器使用本机运行时提供的预测姿态。帧率由设备和渲染器决定，不能等待 Core 的 30 Hz 模拟步或网络回包。远端化身才应用下列插值。桌面玩家不需要提供任何追踪数据。

**坐标与校准**　参考 [Khronos OpenXR 空间定义](https://github.com/KhronosGroup/OpenXR-Docs/blob/main/specification/sources/chapters/spaces.adoc)，采用米、右手系、+X 向右、+Y 向上、−Z 向前，单位四元数按 XYZW 排列。宿主先将头部与左右手位姿变换到同一房间坐标，调用 `Pose::to_room` 应用平移和旋转。与 Core 的毫米坐标交换时，每米换算为 1000 毫米。坐姿、站姿、房间尺度和各引擎轴向由接入方处理。

**发布端**　取得 `peer.poses()` 独立句柄，按需要向 `send_pose` 传入 [Frame](src/xr.rs)。授权丢失或追踪无效时将对应槽位置为 None，可发送全空帧以立即隐藏化身。每个连接使用递增的 seq，重新定位后增加 epoch，保持 seq 继续增长。建议只把当前最新样本交给发送任务。头部为中心姿态，左右手为握持点。当前没有眼动、手指骨骼、语音或设备标识字段。

**接收端**　按主机分配的连接 ID 分别维护 Track。通过 `receive_pose` 获取帧，用接收端单调时钟调用 `push`，在渲染时调用 `sample(now, delay)`。例如先用 33 ms 插值延迟试验，位置线性插值，旋转使用球面插值。序号回退时丢弃，重新定位或追踪丢失时停止跨帧混合，250 ms 未更新后隐藏。时间以本地到达时刻为准，未进行设备时钟同步。重新连接后清空旧轨迹。

**行为与事实**　伸手拿钥匙的姿态只驱动化身。交还钥匙由房主通过规则核验后写入可靠流。即使姿态包丢失，剧情也不会回滚。姿态不写进世界包或摘要链。暂未提供真实 OpenXR 设备驱动、双目画面、抓取物理和手柄反馈。

### XR1 数据报

采用 [QUIC DATAGRAM](https://www.rfc-editor.org/rfc/rfc9221.html)，多字节字段为小端。每个参与者的发送序号独立，主机按约 30 Hz 转发每个发布端的最新有效样本。同一房间内有订阅权的其他连接可接收，发送者不接收自己的回声。

| 偏移 | 编码 | 内容 |
| --- | --- | --- |
| 0 | 3 字节 | ASCII XR1 |
| 3 | u8 | 位 0、1、2 依次标记头、左手、右手是否有效，其他位为零 |
| 4 | u64 | 发布端填 0，转发端填本次连接的非零编号 |
| 12 | u64 | seq |
| 20 | u32 | epoch |
| 24 起 | 每个有效槽 7 个 f32 | 按头、左、右依次存放 XYZ 和 XYZW，无效槽不占空间 |

三点完整帧为 108 字节。按每秒 30 帧计算，单路为 3240 字节/秒，仅计应用载荷。此速率不包含 QUIC、UDP、IP 开销或多个接收端的转发成本。数据报容许丢失，不承载所有权或其他必须送达的动作。

## 验证

```sh
cargo fmt --all -- --check
cargo clippy --release --locked --workspace --all-targets -- -D warnings
cargo test --release --locked --workspace --all-targets
cargo build --release --locked -p oasis-net
node crates/oasis-net/tests/processes.mjs
```

[网络与姿态测试](tests/rooms.rs) 覆盖历史冲突、补齐、重试、513 条连续事件、姿态长度和有效位、丢帧、重定位、插值与过期。[独立进程测试](tests/processes.mjs) 用一个主机、观察端、模拟 VR 端和重连端检查真实回环链路。当前实测环境为单台 Windows x64 电脑，未进行跨设备、头显或公网延迟测试。
