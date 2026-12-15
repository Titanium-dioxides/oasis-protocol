# OASIS v1.9.0 · Universal Identity

玩家可用自己控制的 Ed25519 密钥证明身份。每个运营者独立维护昵称、配色、背包权益和授权记录。签名者的公钥决定 UID，不需要统一注册服务器。房间仍由 ATLAS 调度，运营者能看到该 UID 及其档案。这是本机开发版，暂不适合保存有经济价值的道具。

## 试玩

使用 Node.js 22.13+。源码初次运行先执行 `npm ci --ignore-scripts`，离线包已包含运行依赖。下文以 `npm run identity` 为例。v1.9.1 Windows 包的 `Start-World.cmd` 和 `npm run play` 使用独立的 4198 端口，文内 4187 请对应换成 4198，详见[运营手册](OPERATIONS.md)。进入[档案馆](http://127.0.0.1:4187/)，[ATLAS 看板](http://127.0.0.1:4187/atlas)仍仅显示实例状态。

1. 默认以访客进入。点击右上角「旅客身份」，选择昵称和配色。每个世界有独立的勾选项。初始授权全部关闭。创建后，回到同一浏览器和站点会尝试自动登录。
2. 为余晖档案馆勾选「昵称与外观」和「指南针」，无潮庭院保持空白。按 W 沿中轴前进，在门前按 E。庭院收到匿名外观和空物品列表。不同世界依然能看到本次访问的位置和局部化身。
3. 首次到访庭院时，调度者为该身份签发「潮汐琉璃」。打开旅客证查看背包，再勾选档案馆下的「潮汐琉璃」。保存后走回档案馆。菜单里能查看本世界实际接收的物品。
4. 在门前打开菜单，选择切换到 Godot。在 Windows 包的 `Godot-Handover.cmd` 窗口粘贴交接码，或用下方命令启动。交接码只给自己使用，20 秒内有效。成功后 Godot 沿用该旅程的授权，无法读取完整档案或修改授权。
5. 「切换为访客」会刷新页面并关闭本机自动登录。以后可选「使用本机身份」回来。它保留本机签名能力，不能作为共用电脑上的账户锁。旧版访客获得运营者提供的通用体验道具，不保留个人背包。

```sh
godot --path engine/native -- --server=http://127.0.0.1:4187 --claim
```

## 数据归属与恢复边界

| 位置 | 保存内容 |
| --- | --- |
| 浏览器 IndexedDB | 不可导出的私钥对象、公开密钥、首次连接的调度者公钥和自动登录偏好 |
| 调度者数据目录 | players.sqlite 中的 UID、档案版本、分享策略、签发凭据和运营者身份文件 |
| 世界实例 | 短期访问标识、位置、该世界获准的昵称、配色及物品标识 |
| 附近玩家 | 局部化身标识、姿态和获准的外观。不能读取个人背包或统一编号 |

请保持浏览器用户、站点来源和服务数据目录一致。清除站点数据、隐私模式结束或更换浏览器可能失去原身份。当前不提供密钥备份、找回、设备配对或密钥轮换。打开同一网站的其他本机用户可以使用这个浏览器档案，务必使用自己的浏览器用户。运营者应单独保管整个数据目录，不要提交到 Git。

`npm run identity` 的数据位置是工作目录内的 `.oasis-runtime/identity19`。Windows 启动脚本以解压目录为工作目录。不要同时使用两个不同的数据目录提供同一地址。调度者公钥发生变化时，前端暂停自动登录。独立的 `npm run runtime` 沿用 4186 和原数据目录。旧版 4173 空间和公网入口均不依赖身份服务。

浏览器使用 [Web Crypto generateKey](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/generateKey) 和 [sign](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/sign)。本机测试使用回环地址。浏览器需要支持 Ed25519 与 IndexedDB。新版身份功能需要新的调度者和支持 present 的世界实例，旧访客接口保持兼容。

## 接入约定

身份层 `oasis-identity/1.9.0` 叠加在原来的 POST /spatial 上，沿用 `oasis-spatial/1.6.1` 和 `oasis-engine-view/1.7.0`。玩家签名沿用 Ed25519 和 `oasis-link/1.0.0` 封装。网页不把私钥或一次性交接码放入 URL。

- enter 仍创建一次旅程。challenge 绑定当前旅程与运营者公钥，返回随机 nonce、有效期、可选外观和世界目录。有效期 60 秒，同一旅程的新挑战替换旧挑战。
- identify 携带 proof。签名原文为带 version、kind、audience、nonce、expires、action 的 UTF-8 JSON。save 还须签入 revision 和 profile。proof 由 publicKey 和 envelope 组成。publicKey 是 SPKI DER 的 base64url，envelope 的 data 和 signature 为无填充 base64url。
- UID 等于 `oasis:uid:` 加 SPKI DER 的 SHA-256 小写十六进制摘要。昵称允许重名，也可以改名。首次 save 使用 revision 0，以后使用最近读取的版本。保存新版本时旧控制端需要按新授权重新进入。旧版本授权不会覆盖新版本。
- wallet 只允许已登录的原控制端读取。背包由运营者默认物品和按策略签发的个人奖励组成。持久化凭据包含发行者签名、玩家 UID、来源世界、资产 ID 和时间，不要将原始凭据发给其他世界。此版本只支持同一运营者认可的物品，不支持跨运营者通兑、交易或模型文件分发。
- 进入世界时取实际拥有、用户允许、目标接受三组资产的交集。只有勾选「昵称与外观」时，self 和 peers 中才有 name、tint。网页使用配色与名字标签，Godot 显示授权后的本机昵称及其他玩家的标签与配色。Unity 数据模型读取对应字段，Unreal 通过 FOasisPose.DisplayName 和 Tint 暴露给蓝图。Unity、Unreal 编辑器尚未验证。
- 访客通过已有 grants 体验世界。配置文件 [fleet.json](../examples/runtime/fleet.json) 的 rewards 指定来源 world 和奖励 asset。把可携带的资产加入目的世界的 accept。相同资产对每位玩家只签发一次。删除奖励策略会停止承认该条权益。

## Node.js SDK

下例在自己的本地实例运行，send 为向同一 /spatial 提交 JSON 并返回成功响应的函数。expectedDirectorKey 来自运营者事先提供的公开描述。生产接入应使用应用自己的密钥保管方式，示例中的临时签名者只活在当前进程。

```js
import {playerSigner} from 'oasis-creator-sdk';

const signer=playerSigner();
const first=await signer.connect(send,session,expectedDirectorKey,{
  revision:0,
  profile:{
    name:'远汐',tint:'#627cc2',
    sharing:[{world:'oasis/afterglow',appearance:true,assets:['oasis/compass']}]
  }
});
// 下次旅程复用原签名者，省略更新对象即可登录
const next=await signer.connect(send,nextSession,expectedDirectorKey);
for(const receipt of next.wallet.receipts)signer.verifyAward(receipt,expectedDirectorKey);
```

可向 playerSigner 传入实现 publicKey 和 pack(payload) 的签名器，接口参考 [federation.js](../src/federation.js)。同一个签名器连接不同调度者会产生同一 UID，各自的档案和奖励独立维护。普通网页按站点来源隔离存储，暂不能在不同站点间自动共享浏览器身份。

## 验证

```sh
npm run test:identity
npm run test:identity:web
npm run test:identity:godot
npm test
```

浏览器与交接测试使用临时数据目录，需要源码开发依赖、可用浏览器及 Godot 4.5.1。可设置 GODOT 指向可执行文件。测试结果不会写入真实玩家档案。
