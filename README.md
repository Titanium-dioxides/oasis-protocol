# OASIS Protocol · 绿洲协议

**v0.1.0 · 实验版** ｜ [协议正文](PROTOCOL.md) · [世界包格式](schema/world.schema.json) · [雾港站示例](examples/fogharbor.json) · [参与共创](CONTRIBUTING.md)

让一部电影的结尾成为游戏的起点，再让游戏中的一次选择成为下一部电影的开场。

OASIS is an experimental JSON interchange protocol for shared fictional worlds. Replay accepted events, bind a dialogue model and hand a precise story revision to a filmmaker. The demo runs offline after installation.

## 第一站 · 雾港

凌晨 04:17，停运七年的雾港站出现了一张明天的到站通知。值班员阿澄把一枚铜钥匙递给旅人。故事从这里交给下一位作者。

| 剧情节点 | 持钥匙的人 | 车站与信号灯 | 导演可以接拍的第一镜 |
| --- | --- | --- | --- |
| `common@0` | 旅人 | 停运，灯灭 | 旅人看向售票窗 |
| `reopened@1` | 阿澄 | 通车，蓝灯亮 | 空车运来一块旧站牌 |
| `tide@1` | 旅人 | 停运，灯灭 | 旅人听见钥匙里的潮声 |

两个结局共用角色和初始设定。换一个模型演阿澄，台词可以变化。钥匙的归属只由已采纳的事件决定。旧站牌和潮声仍是待拍的创意。

## 快速运行 · Quick start

在仓库根目录使用 Node.js 22 或更高版本和 npm。

```sh
npm ci --ignore-scripts
npm test
npm run demo
node src/cli.js examples/fogharbor.json state reopened@1
node src/cli.js examples/fogharbor.json film shot-tide
```

第四条命令应输出以下事实。第五条命令会导出另一条线的拍摄清单，包含镜头草稿、角色外观、引用版本、贡献者和使用条件。

```json
{"service":"open","signal":"blue","key_owner":"clerk","choice":"returned"}
```

用你自己的包替换文件路径即可进行检查。失败时命令行程序返回非零退出码并显示错误类别。演示无需 API 密钥或付费服务。

## 接入自己的模型

在仓库根目录创建一个 `.mjs` 文件，用宿主提供的适配函数连接自己的推理服务。下面的函数是一个可以直接运行的本地替身。

```js
import { readFileSync } from 'node:fs';
import { loadWorld } from './src/world.js';

const world = loadWorld(JSON.parse(readFileSync('examples/fogharbor.json', 'utf8')));
const result = await world.dialogue({
  capability: 'performance@1',
  at: 'reopened@1',
  character: 'clerk@1',
  utterance: '今晚会有车吗？'
}, async ({ character, facts, utterance }, signal) => {
  // 接入真实服务时，把 signal 传给异步请求，并返回同样的两个字符串字段。
  return { line: facts.signal === 'blue' ? '看，灯亮了。' : '再等等。', emotion: 'quiet' };
});
console.log(result);
```

适配函数只收到选定角色的版本标识、获准读取的事实和当前发言。宿主负责选择模型和控制外发数据。模型输出多余字段、调用失败或超时时，程序使用预写台词。完整行为见[协议第 4 节](PROTOCOL.md#4-角色对话)。

## 谁可以参与

- **世界观作者**可以在样例的基础上设计另一座车站，留下一个有两种后果的选择。
- **游戏开发者**可以在自己的引擎中读取世界包，重放事件并核对[测试向量](examples/vectors.json)。
- **模型开发者**可以用同一个角色、两条时间线试演，检查是否错误地读到了另一条线的事实。
- **导演**可以从指定节点拿到拍摄清单，指出还需要哪些素材标识和连续性信息。

首版覆盖离线文件交换、单一起点的多分支回放、只读角色对话和镜头草稿导出。实时联机、世界模型内部状态互换、视频渲染、身份认证和授权结算留待后续讨论。当前仓库未指定开源许可证，示例内的使用声明只演示协议字段。
