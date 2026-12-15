# OASIS Engine Plugin · 1.8.0

目标为 UE 5.4+ C++ 桌面工程。把整个 OasisEngine 目录放入项目 Plugins 下，重新生成工程文件、编译 Editor 目标并启用模块。在 SDK 根目录运行 npm start。参考 [Unreal 插件](https://dev.epicgames.com/documentation/en-us/unreal-engine/plugins-in-unreal-engine) 和 [HTTP](https://dev.epicgames.com/documentation/en-us/unreal-engine/API/Runtime/HTTP/FHttpModule)。

连接 World Runtime 时使用 npm run runtime 并将 Server 设为 http://127.0.0.1:4186 。On Snapshot 读取 WorldId、WorldTitle、InstanceId、TravellerId 和 PortableAssets。跨世界使用 Use Door。

## 蓝图

1. 在 Pawn 上添加 Oasis Spatial Component。BeginPlay 先绑定 On Regions Changed、On Snapshot、On Error，再调用 Connect，Server 填 http://127.0.0.1:4173 ，Start Level 选 0 或 1。
2. On Regions Changed 读取 Regions。以 Origin 为父物体位置，Size 为房间完整尺寸。Blocks.Center、Doors.Position 相对父物体，单位厘米。用默认 100 cm Cube 时，缩放取 Block.Size / 100。按 bBounded 构造外墙。FrameId 改变时清空旧物体，即使两个房间的 Key 都为 0。换区时按同 Key 的 Origin 差平移视觉缓存。
3. On Snapshot 用 Player Pose 驱动位置和偏航，眼高另加 163 cm。Peers 用 Id 关联，消失时移除。Enhanced Input 的移动事件调用 Set Motion，传入世界移动向量、相机前向。Completed 和 Canceled 将移动向量置零。Near Door 非空时显示 Hint，交互键调用 Use Door，辅助键调用 Assist。Creator Route 由游戏 UI 自行处理。
4. 离场调用 Disconnect，EndPlay 自动执行。失败由 On Error 回调，切换场景不要重放门操作。该组件提供场景数据，网格生成、输入绑定和 XR 相机由宿主工程决定。

## C++

将 OasisEngine 加入游戏模块 Build.cs 的依赖，包含 OasisSpatialComponent.h。在 Actor 构造函数创建组件，在 BeginPlay 建立连接。以下代码演示已有组件的调用。

```cpp
void AMyPawn::BeginPlay()
{
    Super::BeginPlay();
    Spatial->OnSnapshot.AddDynamic(this, &AMyPawn::ApplyPose);
    Spatial->Connect(TEXT("http://127.0.0.1:4173"), 0);
}
// 在 AMyPawn 的头文件将 ApplyPose 声明为 UFUNCTION()
void AMyPawn::ApplyPose()
{
    SetActorLocation(Spatial->PlayerPose.Position);
}
```

本版验证了独立 C++ 坐标库。完整插件需在 Unreal Editor 中执行 UHT、构建和 PIE 验证。
