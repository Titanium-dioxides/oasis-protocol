# OASIS Engine SDK · Unity 1.9.0

**优先保留原生控制。** 只需共享点灯和开放入口时，在原场景挂载 `OasisEvents` 即可，无需添加 `OasisClient` 或 `OasisWorld`。参考[原生事件接口](../../docs/NATIVE-EVENTS.md)。

## 运行已接入的第一人称示例

从仓库根目录执行以下命令。需要 Node.js 22.13+、已激活的 Unity 2022.3 Windows 编辑器和 Windows Mono 构建支持。使用[指定版本的 Ramps 与 Crypt Raider](../../docs/FPS-ADAPTER.md)。如果已有对应的 `target/native-worlds/unity.json` 和 `unreal.json`，可跳过地图导入。请为工程副本选择新目录。

```powershell
npm run worlds:import -- sources/ramps sources/crypt-raider target/native-worlds
npm run unity:stage -- sources/ramps D:\OASIS\Ramps-Unity
npm run unity:compile -- D:\OASIS\Ramps-Unity D:\Unity\Editor\Unity.exe
npm run unity:check -- D:\OASIS\Ramps-Unity D:\Unity\Editor\Unity.exe
npm run unity:events -- D:\OASIS\Ramps-Unity
npm run unity:pair -- D:\OASIS\Ramps-Unity
npm run unity:hybrid -- D:\OASIS\Ramps-Unity
npm run unity:play -- D:\OASIS\Ramps-Unity
```

- `unity:stage` 校验原场景的文件摘要，生成带 SDK、访问组件和测试脚本的副本。副本仅使用内置模块与 uGUI。2021.3 工程的首次升级发生在副本中。
- `unity:compile` 使用编辑器附带的 Roslyn 和真实程序集检查 SDK 的两种输入编译配置，以及使用旧输入管理器的示例和编辑器工具。结果写入 `target/unity-compile-*`。此步骤不启动编辑器，也不验证实际的设备输入。
- `unity:check` 要求先关闭该副本。它会构建 Windows 开发版，启动独立的回环宿主，在同一个无窗口播放器中建立两个 Unity 客户端。测试覆盖首次快照、相机接管、共享事件、暂停、跳跃、往返、离场和断线恢复。成功后在副本的 `OasisCheck-*` 中写入报告。该流程不检查画面质量和实体按键。
- `unity:pair` 需要 Direct3D 11。它启动两个独立播放器，各自连接临时宿主，轮流解锁两扇门并往返。第一端还会进入展厅和花园，验证跳跃权限切换。两个进程的日志、相机截图及报告保存在工程的 `OasisPair-*` 目录。自动脚本直接调用适配器，画面截图不含菜单层。
- 只测试原生事件时，无需 Crypt Raider 或地图导入。将 `--build-only` 加到上面 `unity:check` 命令末尾，再运行 `unity:events`。跳过 `unity:pair`，在 `unity:play` 的工程路径后加 `--skip-maps`，只启动事件服务和展厅。
- `unity:events` 检查原生、等待回包、点灯后和离线四种状态，每组执行 32 次起步。测试记录实际意图，确认展厅访问结束后会话清零。
- `unity:play` 复用或启动本机 4337 事件服务、4336 共享地图和 4322 展厅，打开已构建的窗口版。追加 `--check-only` 可以验证三个入口。也可在编辑器通过 **OASIS → Open Ramps** 打开场景，分别运行 `npm run worlds:events`、`npm run worlds:host` 和 `npm run fps:host` 后按 Play。
- **F8 原生事件模式**。在原游戏出生点按 E 点灯，沿正前方走向门框，靠近后按 E 申请进入展厅。确认前保留原控制器和镜头。进入展厅后按 F7 返回。再次使用原生事件需要重新按 F8。只开启事件模式时再次按 F8 即可关闭。
- **[F9 混合运行](../../docs/HYBRID.md)**。在原游戏中按 F9，进入共享地图后使用原生角色碰撞体和摄像机。再次按 F9 恢复原游戏。用 `unity:hybrid` 运行双人延迟、同步、纠偏和恢复测试。已有工程需要用新版 `unity:stage` 从源工程重新生成副本。
- F6 访问折面平台，F7 访问展厅。访问时再按 F6 或 F7 返回原游戏。先在 Ramps 中合并分屏。进入 OASIS 后用 WASD 行走，鼠标环视，E 对话或过门，空格在允许时跳跃，Esc 打开菜单。原游戏中的 Esc 会退出播放器。橙色门需要先同向导互动，门框亮青色后靠近按 E。折面平台保留原地图，方庭显示代理几何。碰撞与事件以共享宿主为准。
- 开发版用于本机 HTTP 联调。正式服务请使用 HTTPS。测试脚本仅在指定 `-oasisSmoke` 或 `-oasisEvents` 及相应本地端口时启动。

## 接入自己的项目

支持目标为 Unity 2022.3 及以上桌面工程。在 Package Manager 的 + 菜单选择 Add package from tarball 导入 org.oasis.engine-1.9.0.tgz，或从磁盘选择本目录 package.json。参考 [Unity 包清单](https://docs.unity3d.com/6000.0/Documentation/Manual/upm-manifestPkg.html)。

连接 World Runtime 时使用 npm run runtime 并将 Server 设为 http://127.0.0.1:4186 。Current.world、title、instance、traveller 和 assets 提供当前世界和玩家授权信息，E 走门，运行时没有 M 快捷传送。

1. 在 SDK 根目录用 Node.js 22.13+ 运行 npm start。将场景中的空物体保持在原点，缩放为 1，添加 OasisWorld，自动带入 OasisClient。默认连接 http://127.0.0.1:4173 ，可在 Inspector 更改 Server 和 Start Level。
2. 样例使用 Main Camera 和工程灯光。可指定材质 Surface 以匹配 URP。Active Input Handling 设为 Both 或 Input Manager。按 WASD 移动，按住左键环视，E 进门，M 辅助穿越。Esc 或手柄第 7 号按钮切换探索菜单。触屏设备点右上角暂停按钮。使用自定义输入时调用 `OasisWorld.SetMenuOpen(bool)` 控制菜单，并在菜单打开时暂停输入。
3. 使用 Input System 或 XR 时关闭 Keyboard。每帧调用 SetMotion，传入世界坐标下的输入方向和视线方向，松开摇杆时传零。调用 Activate 和 Assist 触发交互。服务端决定位置，避免再用刚体推动视点。具体头显渲染、定位、手柄绑定由工程完成。
4. 自定义渲染时只挂 OasisClient。订阅 Updated 和 Failed。Current.self 是米制 OASIS 坐标，Unity 位置取 (x, 0, -z)，朝向角为 -yaw * Mathf.Rad2Deg。使用客户端缓存的 Regions，每区块和门相对区中心。换 frame 清理所有场景，换 sceneId 用重叠区域移动相机。离场调用 Disconnect。

```csharp
using Oasis;
using UnityEngine;

public class OasisInput : MonoBehaviour {
    public OasisClient client;
    public Transform head;
    public void Move(Vector2 stick) {
        var yaw = Quaternion.Euler(0, head.eulerAngles.y, 0);
        client.SetMotion(yaw * new Vector3(stick.x, 0, stick.y), head.forward);
    }
    public void Use() => client.Activate();
}
```

网络使用 [UnityWebRequest](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/Networking.UnityWebRequest.html)。如项目禁止明文 HTTP，请使用 HTTPS 测试宿主。WebGL 和移动端尚未验证。使用自己的输入系统时将 `OasisVisit.keyboard` 设为 false，通过 `ToggleNative()` 或 `Toggle()` 进入，通过 `Client` 提交动作，`Visiting` 表示已接管镜头。该组件由仓库的 `fps:prepare` 复制到工程 Assets 下。
