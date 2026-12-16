# OASIS 1.3.0 · 传送门和 Godot Web 实验

世界包继续使用 oasis/1.0.0，创作者包继续使用 SDK 1.1.0，Creator Hub 沿用 1.2.0。新增扩展标识为 oasis-portals/1.3.0。实验范围为雾港与星潮殿之间的多入口往返。原列车线路照常运行。

## 第一次穿越

使用 Node.js 22.13 或更新版本。当前源码版先按[构建说明](#从源码构建)准备 Godot Web 资源，执行 `npm start` 后打开[雾港站](http://127.0.0.1:4173/journey)。使用原版 1.3 体验包时，在解压目录运行 `npm start`，从[旧版首页](http://127.0.0.1:4173/)进入。点击车站左侧光环、页面的「穿越星门」或按 E。首次进入需加载约 9 MB 的压缩引擎。建议在桌面浏览器使用硬件加速。另一个终端执行 `npm run hub` 可开启本地创作者中心。

| 出发世界 | 出口 ID | 入口 ID | 抵达位置 |
| --- | --- | --- | --- |
| 雾港站 | starlight 星光门 | deck | 星潮殿观星台 |
| 雾港站 | undertow 暗潮门 | gallery | 星潮殿侧廊 |
| 星潮殿 | home 归航门 | dock | 雾港东码头 |
| 星潮殿 | station 月台门 | platform | 雾港站台 |

在殿内可用 WASD、方向键或屏幕摇杆移动，拖动画面转身。点击圆环、点底部按钮或按 E 进入当前左右半区对应的门。场景含手柄左摇杆和 A 键映射。手柄和实体头显尚未验收。公网 HTTP 下星潮殿使用静音驱动。刷新会回到本次访问的入口，不保存逐帧位置。设备不支持 Godot 时，已进入的旅人可用页面上的返程按钮离开。

## 实现边界

- [关系图](../examples/portals.json)由宿主载入。出口在来源世界内唯一，入口归目的地定义。每个方向单独配置。客户端仅提交出口名。图中的 engine 由宿主匹配内置适配器，不能填写可执行 URL。
- [雾港宿主](../src/portals.js)拥有访问记录。星潮殿是同机独立 Node.js 子进程，持有独立签名密钥，经原有签名 RPC 校验入口并返回无副作用的准入证明。Godot 负责本地三维场景、输入和渲染。服务端无法凭首帧消息证明玩家真实位置。本版没有可跨服消耗的资产。
- [Godot 工程](../godot/project.godot)通过同源 iframe 接入，只有预先审核的本地代码可使用这个通道。宿主验证消息来源、窗口和入口。初次穿越等待 GDScript 在 frame_post_draw 后发出 ready，加载期间暂停原场景渲染。返程释放 iframe。浏览器只在访问时下载引擎。
- 旧旅程表及列车回执保留。星门单独使用雾港 SQLite 中的 portal_visits。列车时钟正常推进，若准备期间车站修订发生变化，可从新修订重新申请。星门目前只开在雾港，已上车的玩家可在隐私窗口体验新路线。
- 创作者中心仍审核数据包，暂不接受上传 Godot 可执行模块。接入新引擎还需实现宿主路由、世界准入和客户端加载器。此版本没有跨运营商结算、外部原生应用切换、多引擎同房间同步或 XR 跨场景接续。

## 消息与恢复

同源 POST /api，Content-Type 为 application/json，run 是当前浏览器的 32 位十六进制旅程编号。以下示例封装在同一个浏览器会话中。准备请求不会移动玩家。

```js
const run = localStorage.getItem('oasis-v1');
async function api(op, fields = {}) {
  const response = await fetch('/api', {
    method:'POST', headers:{'content-type':'application/json'},
    body:JSON.stringify({run, op, ...fields})
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  return data;
}
const {world:from, visit, at, portals} = await api('view');
const ticket = await api('portal', {
  phase:'prepare', from, visit, at, exit:portals[0].exit,
  capabilities:['wasm','webgl2']
});
// 适配器应先加载 ticket.target.entrance 并等待场景就绪。
const receipt = await api('portal', {phase:'commit', offer:ticket.offer});
const visits = await api('history', {after:0});
```

1. view 包含当前 visit、entrance、anchor、portals。原有 at 表示当前世界内的修订。visit 只在星门提交成功后递增。
2. prepare 检查来源、设备能力、修订和出口。签名 offer 有效期 180 秒，绑定旅程摘要、图版本、源访问、目的入口和唯一 transfer。用户取消时直接丢弃 offer。
3. commit 重新检查来源和许可。进入星潮殿时额外校验目的世界签名 grant。雾港以单行插入同时保存本次访问和签名 proof，最新一行决定当前位置。并发请求按旅程排队。相同 offer 重试返回已保存的回执，旧回执不能移动玩家。连接中断时先查询 view，再核对 history，必要时重试原 offer。
4. history 使用 after 作为不含起点的访问游标，单页最多 50 条。雾港的「导出」可下载完整穿越回执。历史记录与原有世界包、拍摄清单分开保存。

## 从源码构建

运行 `npm ci`。从 [Godot 4.5.1 官方归档](https://godotengine.org/download/archive/4.5.1-stable/) 获取标准版编辑器及导出模板，模板文件解压后选取 templates/web_nothreads_release.zip。另下载对应版本的 [LICENSE.txt](https://github.com/godotengine/godot/blob/4.5.1-stable/LICENSE.txt) 和 [COPYRIGHT.txt](https://github.com/godotengine/godot/blob/4.5.1-stable/COPYRIGHT.txt)。在 Windows PowerShell 中运行以下命令，替换示例路径。

```powershell
./scripts/build-godot.ps1 -Editor C:/godot/Godot_v4.5.1-stable_win64_console.exe -Template C:/godot/templates/web_nothreads_release.zip -LicenseDir C:/godot
npm start
```

构建脚本校验模板哈希，用 PCKPacker 打包纯脚本与程序生成的场景，生成 gzip 文件，再用无界面模式加载 PCK。素材改为需要导入的资源时应同步调整打包步骤。生成物位于 godot/web，含引擎授权文件。参考 [Godot Web 导出](https://docs.godotengine.org/en/4.5/tutorials/export/exporting_for_web.html) 和 [JavaScriptBridge](https://docs.godotengine.org/en/4.5/tutorials/scripting/javascript_bridge.html)。

在源码目录执行 `npm test` 检查协议与兼容性。安装 Edge 和开发依赖后运行 `npm run test:portals` 检查实际引擎、两个落点、刷新、两条回程和访问记录。执行 `./scripts/creator-release.ps1` 生成离线包。
