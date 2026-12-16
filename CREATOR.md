# 做出你的第一个世界

已有游戏可以保留自己的角色、镜头、物理和联机系统。先决定需要让其他世界知道什么，再选择[只共享事件](docs/NATIVE-EVENTS.md)或[共享多人空间](docs/NATIVE-WORLDS.md)。参阅[原生引擎优先准则](docs/ARCHITECTURE.md)。

如果你想先设计空间、影片、多人沙盒或世界模型，打开[世界组件](http://127.0.0.1:4188/creator/#components)选择模板。[组件指南](docs/COMPOSITION.md)介绍了如何导出清单和接入引擎。下面的故事教程可以直接制作能试玩的世界包。

把星帆台改成一座「海上邮局」。纸船、航线和两个结局已经准备好，你来写入口和向导台词。完成后可以下载作品，不用申请上线。

**[打开本机创作者中心](http://127.0.0.1:4188/creator/)**　选择「用模板创作」。

<details>
<summary>本机页面打不开？先启动创作者中心</summary>

在仓库根目录使用 Node.js 22.13 或更新版本。首次使用安装依赖，然后启动中心。

```sh
npm ci --ignore-scripts
npm run hub
```

保持终端打开。只做模板和下载时，游戏服务可以离线。需要停止时按 Ctrl+C。自己的电脑和其他人的测试服分别保存申请。

</details>

## 改写台词和入口

试试下面这组内容，把署名换成自己的笔名。

| 在哪里填 | 可以这样写 |
| --- | --- |
| 世界名称 | 海上邮局 |
| 云汀站入口按钮 | 乘纸船去寄信 |
| 世界 ID | `sea_post` |
| 公开署名 | 你的笔名或工作室名 |
| 自我介绍 | 我是迟星。海上邮局今晚还收最后一封信。 |
| 解谜提示 | 把车票折成帆，信就能出发。 |

点「预览作品」，检查入口文字和台词，拖动纸船查看模型。需要修改就点「返回编辑」。

## 决定世界里需要哪些角色

打开「编排角色与剧情」→「角色 NPC」，顶部会列出玩家可以做什么、哪些角色能行动或交谈。

| 想做的世界 | 怎样设置 |
| --- | --- |
| 没有 NPC 的空间 | 点「移除角色」，直到名单为空。原台词转为旁白，可在场景中修改描述。 |
| 只行动的守门人 | 将对话方式改为「只行动」。在「场景与事件」选择只有一条出路的场景，改为定时触发，执行者选守门人，填写等待秒数和事件名称。 |
| 可以交谈的角色 | 选择预设台词或 AI 对话。场景的「说话角色」和事件的「执行者」分别设置。 |

移除或关闭对话会清除该角色的场景专属回答。已分配定时任务的角色要先更换执行者才能移除。剧情模板自动生成玩家选择和交谈组件。开发实时空间时，可独立配置移动、跳跃、冲刺、蹲下、下潜和交互，见[世界组件指南](docs/COMPONENTS.md)。

## 给海上邮局加一条支线

在作品表单点 **编排角色与剧情**。这里可以先试演，不需要填写世界 ID。

1. 打开「角色 NPC」，添加小满，身份填「海上邮差」。自我介绍写「我是小满，负责这里的夜班。」，默认提示写「看看信封上的邮戳。」
2. 回到「场景与事件」，在「无风港 · 等待启航」把触发方式改为定时，等待 2 秒。旅人抵达后，纸船会自动启航。
3. 进入「风已抵达」，点「新建分支与结局」。新场景取名「最后一封信」，让小满说「这封信终于等到了你。」展开「专属回答与镜头」，把回答改成「信里藏着一枚日出。」
4. 从顶部场景列表返回「风已抵达」。把指向新结局的选项改成「领取信件」。要在两个场景之间补一段情节，点该选项旁的「插入一幕」，原来的下一幕会接在新场景后面。
5. 点「试演剧情」，快进 2 秒，领取信件，再点「给我提示」。你可以退回上一幕走别的路线，或点「修改这一幕」直接改台词。点「完成编辑」把修改带回当前作品，最后预览并下载。

**事件怎么触发**　当前场景决定可用的事件。一个场景有 1 到 6 个玩家选项，或一个定时事件。没有事件就是结局。定时按服务器时间计算，范围为 1 到 86400 秒。试演可以快进，游戏中会真实等待。每个场景都要能从开场到达，并且至少有一条通往结局的路线。

**谁来回答**　每个世界最多 8 名 NPC、48 幕。每幕指定一名说话角色。多角色作品中，玩家在「与角色交谈」里选择对象。预设模式下，询问姓名时使用自我介绍，其他问题优先使用当前说话角色的本幕专属回答，其余情况使用对应角色的默认提示。对话本身不会推进剧情。

## 让小满用 AI 回答

1. 进入「编排角色与剧情」→「角色 NPC」，选小满。把「对话方式」切换为「AI 对话」。迟星可以继续使用预设台词。
2. 在「角色设定与说话风格」填写「你是夜班邮差。喜欢用潮汐打比方，只用短句，绝不透露信件内容。」设定最多 600 字，随世界包分享。保留自我介绍和默认提示，模型不可用时会用到它们。
3. 在「试演剧情」检查备用台词。点「完成编辑」→「预览作品」→「下载世界包」。模型由运行游戏的节点配置，创作者中心不会代为调用模型。
4. 在已接入模型的游戏里选「与角色交谈」→「小满」，试问「今天有我的信吗？」再问「是谁寄的？」。回答下方的角色信息会标出 AI 对话或预设台词。

### 给运行节点配置模型

使用兼容 Chat Completions 的服务。下面演示如何在 PowerShell 中启动 `sea_post`。先启动自己的模型服务，按实际情况替换完整请求地址、模型名和文件路径。

```powershell
$env:OASIS_CHAT_URL = "http://127.0.0.1:8000/v1/chat/completions"
$env:OASIS_CHAT_MODEL_sea_post = "本地服务已加载的模型名"
node sdk/cli.js preview .\sea_post.oasis --port 4180
```

打开 [本机游戏](http://127.0.0.1:4180/journey)。云端服务使用 HTTPS，需鉴权时由运行者在进程环境中设置 `OASIS_CHAT_API_KEY`。本机回环服务也支持 HTTP。不要把地址、访问凭据或私密资料填进角色设定。更换世界时，把环境变量名中的 `sea_post` 换成实际世界 ID。一个节点可为不同世界指定模型名，共用服务地址。多世界宿主和独立节点同样支持这组配置。

**传给模型的内容**包括角色姓名、身份、设定、自我介绍、当前场景名称与台词、适用提示、玩家问题及同一旅程同一幕同一角色最近 3 轮成功对话。短期记录只在节点内存中使用，15 分钟未成功对话后不再沿用，切换场景或重启也会重置。运行者需要单独确认外部服务如何处理输入。模型只返回台词，不能改变剧情状态。

**无法得到 AI 回答时**，检查角色模式、世界 ID、模型名及请求地址，并确认更改配置后已重启节点。请求使用 `stream: false`，读取 `choices[0].message.content`。模型请求超过 8 秒、返回空内容或超过 600 字时会回退。世界包中更短的角色能力时限也会提前中止对话。

在源码根目录运行 `npm run test:npc` 可用本机模拟服务验证全流程，无需外部模型或密钥。

## 保存作品

点「下载世界包」得到 `sea_post.oasis`。**先下载再关闭页面。** 要继续修改，把文件重新导入，原作者署名会保留。

<details>
<summary>我想亲自走进作品，听到刚写的台词</summary>

把下载的文件放到仓库根目录，另开终端运行下面的命令。文件名不同就替换为实际文件名。

```sh
node sdk/cli.js preview sea_post.oasis
```

打开[雾港站](http://127.0.0.1:4180/journey)，交还铜钥匙，登车去云汀站。等灯塔亮起，点「乘纸船去寄信」。进入海上邮局后点「询问迟星」，输入「你是谁？」并发送。看到自己写的回答，说明修改已经生效。

这个预览使用临时存档。Ctrl+C 退出后世界包仍在。

</details>

<details>
<summary>我想申请公开试玩</summary>

在预览页展开「申请公开试玩」，填写申请简介，核对内容与授权后再提交。提交给哪个中心就在哪个中心查询。本机申请只在本机流转。请保留回执，在「我的申请」查看进度。[申请与审核说明](HUB.md#提交世界)

</details>

## 用自己的文件

- **已经有 `.oasis`**　点「导入世界包」，选择或拖入文件，最大 1 MiB。可以先预览、下载修改后的副本。
- **想改剧情、结局**　用模板或导入世界包后，点「编排角色与剧情」。独立节点的已绑定版本只读，修改时选平台托管并下载副本。
- **想换 3D 模型**　用下面的 Creator SDK 在本地生成工程。
- **已有完整引擎场景**　Godot 项目走[独立世界接入](docs/ENGINE.md)，提供世界清单和节点描述。用 Unity、Unreal 或自研引擎显示同一个房间，请看[多人空间接入](docs/README.md#从动作到多人空间)。

### Creator SDK

在仓库根目录创建 `icebay`，编辑下方列出的文件，校验后直接试玩。入口在[雾港站预览](http://127.0.0.1:4180/journey)的下一站「云汀站」。如果上一个预览仍在运行，请先关闭它。

```sh
node sdk/cli.js init icebay
node sdk/cli.js check icebay
node sdk/cli.js preview icebay
```

试玩完成后按 Ctrl+C，执行 `node sdk/cli.js pack icebay --out icebay.oasis`。已有的同名文件会保留，更新包请另取文件名。

<details>
<summary>修改故事、入口、配色与模型</summary>

| 文件 | 创作者可修改的内容 |
| --- | --- |
| creator.json | sdk 固定为 oasis-creator/1.1.0。id 与 world 相同，以小写字母开头，最多 48 位，允许小写字母、数字、下划线与连字符。version 为内容版本，entryLabel 为入口按钮。palette 的三个颜色依次控制天空、冷光、暖光。 |
| world.json | 署名、用途、角色、初始状态、分支、事件规则和对话能力。使用原世界包 Schema，每条玩家规则读取并设置 phase。 |
| experience.json | title、subtitle、role、动作标签、可选音高、对话与分镜。npcs 关联角色引用，screens 的键是可达的 phase。speaker 指定说话角色，reply 是本幕回答。actions 按按钮顺序列出玩家动作，无动作且无 auto 才是结局。 |
| model.obj | Y 轴向上的 OBJ 网格。读取 v 和 f，支持正负顶点索引，面按扇形三角化，建议导出时先三角化。忽略法线、UV、材质库和贴图引用。上限 512 KiB、12,000 顶点、20,000 三角形。 |

可从 `layers/starport` 复制示例。改剧情时同步修改 world 的动作、experience 的 policy.choices、screens 和 labels。只填 data，不提供浏览器脚本。外部文件、模型端点和私钥不随项目自动打包。单包上限约 1 MiB，SHA-256 覆盖解析后紧凑 JSON 的 data 对象。哈希用于校验一致性，创作者身份由运营者另行审核。

可通过 SDK 的 `readStory(data)` 获取角色与场景，修改后用 `validate(writeStory(data, story))` 生成并检查新数据。带 `delay` 的事件以秒为单位，编译时自动生成 `screens[phase].auto` 和所有入站动作对应的 `policy.after`，宿主以毫秒计时。剧情只包含数据。原来的单向导包仍可加载，多角色或定时作品需要使用已支持这些功能的新版宿主。

本版接入点固定为 skypier 的 main 分支。入口必须匹配 traveler@1 和 ticket@1，角色能力需能读取 phase。层级是单入口、无下一跳的目的地。宿主保留 fogharbor、skypier、voice 和 echowell。每段旅程只选择一条线路，另一目的地需新开旅程。

</details>

<details>
<summary>接入自己的角色对话模型</summary>

除上面的 Chat Completions 方式外，已有 HTTP 适配器可以继续使用 `character.dialogue/1`。独立 serve 进程通过环境变量 OASIS_MODEL_URL 指定适配器。多世界宿主也可用 `OASIS_MODEL_icebay` 为单个本地层级设置地址，优先于全局配置。明确选择「预设台词」的 NPC 跳过模型。明确选择「AI 对话」时优先使用该世界指定的 Chat Completions 模型，未指定时尝试既有适配器。

请求示例 `{"character":"sailor@1","facts":{"phase":"ready"},"utterance":"往哪走？"}`。

旧版角色保持上述请求格式。开启 AI 后额外携带 `context` 对象，其中有 `name`、`role`、`persona`、`intro`、`hint`、`scene`、`line` 和 `history`。历史为按时间排列的 `{question, answer}` 数组。

响应示例 `{"line":"往东走，把日出送给那颗小行星。","emotion":"warm"}`。不接受附加动作。适配器异常或输出非法时使用预设台词。配置外部服务前请确认玩家输入的数据使用范围。

</details>

<details>
<summary>在 JavaScript 中调用 SDK</summary>

```js
import { create, pack, install, launch } from 'oasis-creator-sdk';
create('./bay', 'bay');
pack('./bay', './bay.oasis');
await install('./bay.oasis', './data');
const host = await launch('./data', 4181);
console.log(host.url);
process.once('SIGINT', () => host.close());
```

其余导出包括 SDK、project、validate、bundle、mesh、registry、hostIdentity 和 serve。源码仓库可执行 `npm test`、`npm run test:creator` 和 `node scripts/echowell.mjs` 复验。

</details>

### 独立托管与安装

仅在需要自行运行节点或管理本机宿主时使用。下方的 `oasis` 在源码目录可换成 `node sdk/cli.js`。离线 npm 包可通过 `npm install ./oasis-creator-sdk-1.1.0.tgz` 安装，使用 `npx oasis` 调用。

<details>
<summary>创作者独立托管</summary>

1. 运营者执行 `oasis identity --data ./operator --out host.json`，向创作者交付这份云汀站公钥。复用现有数据目录以保留身份。不要传递 PEM 文件。
2. 创作者执行以下命令并保持运行。默认绑定本机回环地址，节点拥有独立数据库和密钥。

   ```sh
   oasis serve icebay.oasis --host host.json --data ./creator --port 4190 --out peer.json
   ```
3. 运营者核验来源并收取同一份 icebay.oasis、peer.json。在尚未安装 icebay 的宿主上执行以下命令。

   ```sh
   oasis install icebay.oasis --peer peer.json --data ./operator
   oasis host --data ./operator
   ```

同机演示直接使用回环地址。跨机器时，创作者需准备 HTTPS 反向代理，在 serve 阶段通过 `--url https://world.example.org` 声明不含路径及尾斜杠的公开源。代理应保留 Host，仅转发发现接口和签名 RPC 到该进程。若使用端口隧道，两侧使用相同回环地址和端口。远端实际负责存档、规则和对话，运营者本地保留审核过的模型与入口。注册时验证节点名、地址、公钥和包摘要。独立托管要求上游与创作者能持续互通。跨公网 HTTPS 与第三方云服务需要单独运维和验收。

</details>

<details>
<summary>运营者安装与更新</summary>

```sh
oasis install icebay.oasis --data ./operator
oasis list --data ./operator
oasis host --data ./operator --port 4173
```

宿主启动时读取 `operator/registry/*.oasis`、生成入口、分配节点与调用权限。已有进程需重启。默认数据目录为当前目录的 `.oasis`，可设置 OASIS_DATA。若设置 OASIS_REGISTRY_ROOT，宿主从该根目录下的 registry 读取安装记录。不要把任意下载文件直接放进 registry。安装前请核对创作者、内容与授权范围，公开试玩时尤其要确认授权。

同名安装会停止并保留旧记录。更新前请备份整个数据目录，先在副本上测试旧旅程的状态兼容性，再离线替换注册记录。不要删除仍有玩家存档的节点。SDK 不自动迁移旧剧情状态。

</details>

世界包格式 `oasis/1.0.0`、节点签名 `oasis-link/1.0.0` 与 Creator SDK 包格式 `oasis-creator/1.1.0` 分别管理版本。

[项目首页](README.md) · [看现有作品](examples/README.md) · [用故事做分镜](docs/README.md#从剧情到分镜) · [给后室补充设定](CONTRIBUTING.md#三种共创方式)
