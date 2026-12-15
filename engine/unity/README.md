# OASIS Engine SDK · Unity 1.9.0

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

网络使用 [UnityWebRequest](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/Networking.UnityWebRequest.html)。如项目禁止明文 HTTP，请使用 HTTPS 测试宿主。WebGL、移动端和编辑器构建尚未验证。
