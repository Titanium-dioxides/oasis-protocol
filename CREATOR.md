# OASIS Creator SDK 1.1.0

用一个数据包为云汀站添加独立目的地。世界包与节点签名仍兼容 `oasis/1.0.0` 和 `oasis-link/1.0.0`。SDK 的发布版本、世界内容版本、协议版本分别管理。

## 从空目录到可玩世界

需要 Node.js 22.13 或更高版本。离线 ZIP 解压后进入目录，直接使用下面的命令。安装包内已有运行依赖，不含 Node.js 本身。

```sh
node sdk/cli.js init icebay
node sdk/cli.js check icebay
node sdk/cli.js pack icebay --out icebay.oasis
node sdk/cli.js preview icebay.oasis
```

打开 [预览](http://127.0.0.1:4180/)，交还铜钥匙，登车去云汀站，等灯塔亮起，点击「前往 icebay」。预览使用临时存档，Ctrl+C 退出。修改源文件后可直接执行 `node sdk/cli.js preview icebay` 验证。打包命令保留既有文件，更新包请指定新的输出文件名。

如果拿到的是 npm 安装包，在空项目中执行 `npm install ./oasis-creator-sdk-1.1.0.tgz`。下文的 `oasis` 可用 `npx oasis` 或源码根目录下的 `node sdk/cli.js` 代替。无需从 npm 搜索同名包。

## 包里的四份文件

| 文件 | 创作者可修改的内容 |
| --- | --- |
| creator.json | sdk 固定为 oasis-creator/1.1.0。id 与 world 相同，以小写字母开头，最多 48 位，允许小写字母、数字、下划线与连字符。version 为内容版本，entryLabel 为入口按钮。palette 的三个颜色依次控制天空、冷光、暖光。 |
| world.json | 署名、用途、角色、初始状态、分支、事件规则和对话能力。使用原世界包 Schema，每条玩家规则读取并设置 phase。 |
| experience.json | title、subtitle、role、动作标签、可选音高、对话与分镜。screens 的键是入站后可达的 phase。actions 按按钮顺序列出当前状态可执行的动作，空数组代表结局。 |
| model.obj | Y 轴向上的 OBJ 网格。读取 v 和 f，支持正负顶点索引，面按扇形三角化，建议导出时先三角化。忽略法线、UV、材质库和贴图引用。上限 512 KiB、12,000 顶点、20,000 三角形。 |

可从 `layers/starport` 复制示例。改剧情时同步修改 world 的动作、experience 的 policy.choices、screens 和 labels。只填 data，不提供浏览器脚本。外部文件、模型端点和私钥不随项目自动打包。单包上限约 1 MiB，SHA-256 覆盖解析后紧凑 JSON 的 data 对象。哈希用于校验一致性，创作者身份由运营者另行审核。

本版接入点固定为 skypier 的 main 分支。入口必须匹配 traveler@1 和 ticket@1，角色能力需能读取 phase。层级是单入口、无下一跳的目的地，采用玩家驱动的状态转换，未开放创作者定时器、通用场景脚本或任意拓扑。宿主保留 fogharbor、skypier、voice 和 echowell。每段旅程只选择一条线路，另一目的地需新开旅程。

## 运营者安装

```sh
oasis install icebay.oasis --data ./operator
oasis list --data ./operator
oasis host --data ./operator --port 4173
```

宿主启动时读取 `operator/registry/*.oasis`、生成入口、分配节点与调用权限。已有进程需重启。默认数据目录为当前目录的 `.oasis`，可设置 OASIS_DATA。若设置 OASIS_REGISTRY_ROOT，宿主从该根目录下的 registry 读取安装记录。不要把任意下载文件直接放进 registry。安装前请核对创作者、内容与授权范围，公开试玩时尤其要确认授权。

同名安装会停止并保留旧记录。更新前请备份整个数据目录，先在副本上测试旧旅程的状态兼容性，再离线替换注册记录。不要删除仍有玩家存档的节点。SDK 不自动迁移旧剧情状态。

## 创作者独立托管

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

## 接入对话模型

默认按状态和角色使用预写台词。独立 serve 进程通过环境变量 OASIS_MODEL_URL 指定自有 HTTP 对话适配器。多世界宿主也可用 `OASIS_MODEL_icebay` 为单个本地层级设置地址，优先于全局配置。端点由运行者设置。模型只接收角色引用、允许读取的事实和玩家这次输入，不获得世界写入接口。

请求示例 `{"character":"sailor@1","facts":{"phase":"ready"},"utterance":"往哪走？"}`。

响应示例 `{"line":"往东走，把日出送给那颗小行星。","emotion":"warm"}`。适配器异常或输出非法时使用世界包里的 fallback。配置外部服务前请确认玩家输入的数据使用范围。

## JavaScript 接口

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
