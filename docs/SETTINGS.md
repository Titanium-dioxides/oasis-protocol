# OASIS 第一人称设置协议 0.1.0

协议标识为 `oasis-settings/0.1.0`。这是适用于第一人称画面客户端的扩展草案。它与 [Engine View](ENGINE-1.7.md)、[引擎互操作](ENGINE-INTEROP.md) 和世界包版本分别演进。纯观察者、非第一人称和头显的专用舒适性要求不在这版的认证范围内。

**客户端保留基础设置，世界声明可选组件，服务端决定动作结果。** 创作者可以制作步行展厅、可跳跃的办公室或只能游动的海域。世界切换不应重写玩家的偏好。世界不得下发脚本、菜单 HTML、物理按键、硬件标识或玩家的设置值。

## 1. 接入一个步行世界

完整的 [JSON Schema](../schema/settings.schema.json) 和 [展厅示例](../examples/interop/settings.json) 随 SDK 分发。以下是一个最简声明。

```json
{
  "format": "oasis-settings/0.1.0",
  "world": "demo/gallery",
  "capabilities": ["action.move", "action.activate"]
}
```

给同一个世界加跳跃只需声明 `action.jump` 并在该世界的角色控制器、碰撞和服务端实现跳跃。蹲下、冲刺不随跳跃自动开启。玩家可以选择按住或切换蹲伏，但不能通过本地设置增加跳高、改变碰撞体或绕过世界规则。

一个具备跳跃能力的客户端进入步行展厅，仍然不能跳。以下示例从代码仓库根目录用 Node.js 模块模式运行。

```js
import {settings} from './sdk/index.js';
import room from './examples/interop/settings.json' with {type:'json'};
const local = settings.resolve(room, {
  inputs: ['mouse'],
  supported: ['action.move', 'action.activate', 'action.jump', 'audio.ambient']
});
console.log(local.actions, local.fields.map(f => f.id));
```

`inputs` 是适配器能配置的设备类别，可为 mouse、touch、gamepad。mouse 包含键盘。切换当前输入设备只切换操作提示和初始分类。适配器用 `supported` 声明自己真正实现的可选能力。用 `fields` 进一步限定已实现的设置 ID，省略表示实现了目录中的全部对应字段。缺少适用的基础字段时抛出 `MISSING_CORE_SETTING`。开发者应补齐适配器。未知可选能力没有本地处理器就忽略。校验失败时不要延用前一个世界的可选动作。

## 2. 必选与可选

下表是本版对第一人称客户端的规范要求。基础设置由 SDK 补齐，世界不必重复声明。空的 capabilities 仍然保留设置入口、退回、重置、改键、环视、音量和舒适性选项。基础设置按适配器支持的设备分类，纯触屏适配器无需提供物理键盘。无论是否有可配置动作，都必须能退出设置。

| 基础能力 | 必须提供的行为 |
| --- | --- |
| action.settings、input.rebind | 随时打开和关闭设置。物理按键可录入、取消、提示冲突、确认交换和恢复默认。保留可用的返回路径 |
| action.look | 每类输入分别设置基础灵敏度、纵向倍率和双轴反转。支持手柄时提供视角死区与响应曲线 |
| camera.fov、camera.motion | 垂直视野、镜头动态总量、移动侧倾。动态为零时关闭额外镜头运动，保留角色真实位移 |
| video.scale | 渲染比例上限和动态分辨率 |
| hud.tips、hud.contrast、audio.master | 操作提示、高对比界面、主音量。主音量为零时静音 |

可选设置取世界声明、适配器支持和本地字段三者的交集。只为已启用动作生成绑定、操作提示和触屏按钮。控制器采集与服务端处理必须执行相同的能力限制。字幕不依赖声音是否播放。某个组件被禁用时，相关设置保留在本机，下次进入支持它的世界再生效。

| 可选组件 | 启用的设置或动作 |
| --- | --- |
| action.move | 移动。移动摇杆死区、左右摇杆交换、触屏摇杆大小、透明度、换手 |
| action.activate、action.cycle | 穿越、切换目标，各自独立 |
| action.crouch | 蹲下、起身，按住或切换。上方有障碍时保持低姿态 |
| action.jump | 地面起跳、落地缓冲 |
| action.sprint | 快速移动、按住或切换、自动加速、冲刺变焦 |
| action.dive | 下潜、上浮、入水翻转。后室海域与陆地互斥，潜浮复用跳跃键位 |
| action.outline | 轮廓辅助开关和绑定 |
| video.luminance | 场景亮度 |
| hud.reticle、hud.compass、hud.stats | 中心点开关与直径、方向、性能与人数 |
| audio.ambient、audio.steps、audio.captions | 环境音量、脚步音量、声音字幕 |

[SDK 设置目录](../sdk/settings.js) 是本版实现中字段名、默认值、范围、步长和单位的对应表。当前 48 个字段按设备分别计数。三种设备合计 22 个基础字段，另有 26 个可选字段。键位映射独立计数。数值由 `normalize` 按步长取整并限制到合法范围。布尔字段只接受布尔值。玩家偏好仅存本机，后室示例按站点共享。默认键位、所在分类、帮助文案和界面绘制由适配器负责。

## 3. 传输和执行

1. 世界作者在层级的 `settings` 指定声明。空间宿主在完整 Engine View 快照中随 `regions` 返回 `settings`。场景缓存标识包含能力配置，客户端确认 `known` 后可省略，清空 known 可重取。旧引擎可以忽略此字段。不要把省略的增量误判为空列表。
2. 新 frame 先释放按住状态、取消录入、清除旧动作，再安装新声明。新世界没有声明时采用受信任的本地兼容配置，或仅保留基础设置。未支持新版本的客户端不得猜测能力。相同世界内滚动换区复用相同配置。
3. 后室示例只发送移动向量、方向与可用动作意图。`motion.crouch` 和 `motion.sprint` 是持续状态，`motion.jump` 是一次按下，`dive` 是请求的水下状态。客户端不提交高度或速度。服务端忽略未开放的移动组件，未启用的穿越请求会被拒绝。
4. 服务端模拟发布 `motion.y`、`vy`、`air`、`low`、`run` 等状态。y 是脚底高度，单位米。air 表示是否离地，站在矮台上也能再次起跳。方块 base 默认 0，h 表示高度，单位米。低梁约束站立净空。示例采用分步长方体碰撞，不包含任意网格、攀爬和斜坡求解。
5. 联邦 Runtime 1.8 的固定房间要求 `action.move` 和 `action.activate`。当前该房型只实现平面运动，声明跳跃等未实现动作会在创建时被拒绝。ATLAS 验证世界标识并缓存声明，按场景确认规则转发。后室的高度控制器是单独的适配实现。Godot、Unity、Unreal 的原生菜单尚未绑定本扩展。

## 4. 验收

- 执行 `node --test series/backrooms/space.test.js` 对照 Schema 与 SDK，验证空列表、独立组件、禁用动作、落地、净空和多人姿态。执行 `node --test test/runtime18.test.js` 检查联邦转发。
- 执行 `npm run test:backrooms:input` 验证设备切换、改键、页面重置、输入过滤和偏好恢复。执行 `npm run test:backrooms:web` 检查跨层切换和海域。
- 手工对照 Level 4 的低梁与矮台、Level 7 步行房、海域和 Level 6 无光区。退出世界后确认旧动作不能残留。引擎需要使用自己的输入和渲染实现重复这些检查。

## 5. 设计参考

基础与可选的边界由 OASIS 定义。按住和切换参考 [Apex Legends 的按键设置](https://help.ea.com/en/articles/apex-legends/pc-and-controller-settings/) 及 [Black Ops 6 的移动辅助](https://www.callofduty.com/blog/2024/09/call-of-duty-black-ops-6-mp-road-to-launch)。输入与视觉舒适性参考 [Xbox 107](https://learn.microsoft.com/en-us/xbox/accessibility/xbox-accessibility-guidelines/107) 和 [Xbox 117](https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/117)。声音字幕和菜单导航分别参考 [Far Cry 6](https://news.ubisoft.com/en-us/article/43Uvc8MM55rAsvq8JgaVXU/accessibility-spotlight-far-cry-6) 与 [Halo Infinite](https://support.halowaypoint.com/hc/en-us/articles/4408122295444-Accessibility-Features-in-Halo-Infinite)。动作与输入上下文的分离可参考 [Unreal Engine 输入概览](https://dev.epicgames.com/documentation/unreal-engine/input-overview-in-unreal-engine?lang=en-US)。
