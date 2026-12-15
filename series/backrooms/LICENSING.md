# 后室调查 01 · 源码和改编内容

## 程序源码 · MIT

后室原创代码采用 [MIT 许可证](LICENSE)。可以使用、修改、分发和商用。分发代码副本或实质性部分时，请保留版权和许可声明。Windows 离线包的根目录也包含这份许可证。

以下路径均相对于仓库根目录。MIT 适用于下列范围内的原创程序代码，包括客户端、服务端、运行时和自动化测试。参见[源码地图](README.md#源码地图)。

| 范围 | 路径 |
| --- | --- |
| 后室客户端、服务端和测试 | `series/backrooms/` 内的 JS、MJS、HTML 和 CSS |
| 共享客户端 | `client/movement.js`、`client/spatial.js` |
| 运行时 | `src/runtime-http.js`、`src/spatial.js`、`src/engine-view.js`、`src/ecs-worker.js` |
| SDK | `sdk/motion.js`、`sdk/settings.js`、`sdk/gateway.js`、`sdk/unified.js`、`sdk/unified-host.js` |
| 消息与设置 | `schema/settings.schema.json`、`schema/unified.schema.json`、`schema/unified-response.schema.json`、`examples/interop/settings.json` |
| Rust 空间模拟 | `crates/oasis-core/src/spatial.rs`、`crates/oasis-core/src/bin/oasis-runtime.rs`、`crates/oasis-core/tests/spatial.rs` |
| 网关、启动和打包 | `deploy/unified-gateway.mjs`、`deploy/check-unified.mjs`、`scripts/unified.mjs`、`scripts/unified-bench.mjs`、`scripts/backrooms-release.ps1` |

这份授权仅覆盖表中列出的原创程序部分。仓库中其余绿洲平台模块、第三方依赖及下述改编内容各自保留其许可条件。

## 层级设定、场景与空间设计

本系列基于 The Backrooms Wiki 的 Level 0–10 条目改编。层级文字、空间设计与改编画面按 [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) 共享，包括写在程序中的相应设定和布局。请保留[逐层标题、原作者与来源](CREDITS.md)，注明 OASIS 的改编、你的修改以及许可链接，按相同许可分享改编内容。另见[原站授权指南](https://backrooms-wiki.wikidot.com/licensing-guide)。

## 第三方依赖

Three.js、Ajv、Bevy ECS 等依赖沿用各自许可。完整依赖版本见仓库根目录的 [package-lock.json](../../package-lock.json) 和 [Cargo.lock](../../Cargo.lock)。发布包含第三方代码的版本时，请保留对应许可与声明。
