# OASIS 测试服务器

## Hybrid 多人试玩

公网沿用 4173，`/hybrid/` 提供[浏览器与 Unity 联机](../docs/HYBRID.md)。后室仍使用原有的 `/v2/spatial`。混合模式独立使用 `/hybrid/v2/spatial`，只支持访客进入、移动、交互和离开。浏览器使用同源 JSON，独立客户端可以不带 Origin。世界发现地址为 `/hybrid/.well-known/oasis-unified.json`。管理服务和统计接口不通过该入口发布。

1. 基于下文 Unified 预览目录建立独立副本，更新 `deploy`、`src`、`sdk`、`schema`、`client/spatial.js` 和 `examples/native-worlds`。补齐相同版本的 Three.js 的 `three.module.js`、`three.core.js`，按[地图接入说明](../docs/NATIVE-WORLDS.md)生成 `target/native-worlds/{unity,unreal}.json`。构建 Linux Rust 运行时放在 `target/release/oasis-runtime`。保留原有 Node 依赖、网页与 Godot 资源。
2. 使用回环宿主 4336 和 4297 网关预演。按下节启用 Unified 并设置 `OASIS_HYBRID=1`。执行 `node deploy/check-hybrid.mjs http://127.0.0.1:4297 --cross`。过门测试会点亮两扇门，仅在隔离预演上执行。
3. 将 `/opt/oasis-hybrid-current` 指向副本，安装 [oasis-hybrid.service](oasis-hybrid.service) 和 [99-hybrid.conf](99-hybrid.conf) 到对应 systemd 单元和公网服务覆盖目录，保留 97、98 配置。重载单元，启用并启动 Hybrid，检查回环 4336 的 `/stats`，再重启公网网关。旧首页临时访客可能需要刷新。
4. 执行 `node deploy/check-hybrid.mjs <公网源地址>` 和 `npm run unity:public -- <Windows 工程目录> <公网源地址>`。回退时移出 99 覆盖文件、重载单元并重启网关，确认旧首页及后室正常，再停用 Hybrid。无需修改旅程和创作者数据。

## Unified 2.0 预览与沉浸式界面

同一公网 4173 入口保留访客首页、`/level0`、`/journey` 和 `/creator/`。从首页按 Esc 或点触屏暂停按钮，选择「后室调查」。也可以直接打开 `/backrooms/` 或 `/backrooms/?level=4`。后室服务仅在本机 4321 运行，使用独立的临时会话。公网网关只提供列明的静态文件、`GET /.well-known/oasis-unified.json` 和同源 `POST /v2/spatial`。运营台继续使用原 SSH 隧道。

部署基于下文的 1.9.1。独立版本目录中应包含 `deploy/` 的网关脚本、网页资源、`series/backrooms`、`sdk`、`src`、`schema`、`examples`、Node 依赖、`scripts/unified.mjs`、`package.json` 及原有 Godot 资源。将 Linux x86_64 版 `oasis-runtime` 安装到该目录下的 `target/release/`。在 Windows 上可用 Rust 的 `x86_64-unknown-linux-musl` 目标和 `rust-lld` 链接器交叉编译。

1. 让 `/opt/oasis-unified-current` 指向已验证的版本目录。安装 [oasis-unified.service](oasis-unified.service) 并重载 systemd。启动服务，确认本机 `http://127.0.0.1:4321/stats` 的 Rust 后端健康。
2. 使用 1.9.1 网关预演配置并增加 `OASIS_UNIFIED=1`，在本机 4297 或 SSH 隧道中运行 `node deploy/check-unified.mjs`。该测试需要 Playwright 和 WebGL 2，使用两个临时访客验证同房间同步。
3. 将 [98-unified.conf](98-unified.conf) 安装为 `/etc/systemd/system/oasis-public.service.d/98-unified.conf`，保留 97-play.conf。重载 systemd 并重启 oasis-public，启用 oasis-unified 开机启动。原有首页的访客会话会失效。使用 `node deploy/check-unified.mjs http://服务器地址:4173` 验证公网。
4. 回退时仅撤下 98-unified.conf，重载 systemd 并重启 oasis-public。确认旧入口恢复后可停用 oasis-unified。不要改动原有世界的存档目录。

## 当前测试服 · OASIS 1.9.1

`oasis-public.service` 通过 [97-play.conf](97-play.conf) 使用新版网关。公网 HTTP 4173 的首页提供访客试玩，`/play/` 下仅转发指定静态资源、精简的世界容量与公告、访客移动和反馈。访客会话随网关重启失效。个人身份、原生交接和运营操作仅在本机或隧道内可用。保留旧入口 `/level0`、`/journey` 和 `/creator/`。旧版的 96-stream.conf 和存档目录保持原位。

[oasis-play.service](oasis-play.service) 在 127.0.0.1:4298 提供完整游戏，在 127.0.0.1:4299 提供运营台。状态目录为 `/var/lib/oasis-play`。Windows 可执行 `./deploy/play-connect.ps1 -Server 服务器地址`，保持 SSH 窗口打开，访问 [完整游戏](http://127.0.0.1:4298/) 和 [ATLAS](http://127.0.0.1:4299/)。请勿将这两个端口对公网开放。浏览器身份与本地 4198 试玩环境分开存储。

此升级依赖现有 1.6.1 网关、原 Node 运行环境、Hub 与 Godot。部署目录为 `/opt/oasis-play-1.9.1`，包含 Linux 包中的 atlas、node_modules、client、sdk、schema、src、examples、layers、package.json，以及原有 godot 资源。需同步本提交的 client 代码和 deploy 下的 public.mjs、play-gateway.mjs、oasis-play.service、97-play.conf。独立安装脚本 install.sh 仅适用于旧版初装。

先启动 oasis-play，确认三台实例在线，再安装网关覆盖文件并重载 systemd、重启 oasis-public。预演模式需要 OASIS_PLAY=1、OASIS_PLAY_PREVIEW=1，OASIS_BIND 和 OASIS_PUBLIC_IP 同为 127.0.0.1，使用 4297 端口。若需回退，撤下 97-play.conf 后执行 `systemctl daemon-reload` 和 `systemctl restart oasis-public`，确认旧首页可访问。保留新旧数据目录。

## 上一版本 · OASIS Spatial Genesis 1.6.1

游戏、网关和管理台通过 96-stream.conf 使用 /opt/oasis-stream-1.6.1。升级时同步更新入口脚本、空间协议和宿主，已有浏览器需刷新。移除三个 96-stream.conf 并重载单元后，按游戏、管理台、网关顺序重启即可退回上一版。

## 上一版本 · OASIS Spatial Genesis 1.6.0

游戏、网关和管理台使用各自的 95-genesis.conf，指向 /opt/oasis-genesis-1.6.0。网关提供新首页、/spatial、/journey 和 /creator/，管理台仍仅在本机。空间状态驻留内存，重启宿主会结束临时会话。切换前备份游戏和管理台数据。要回退到前版，撤下三个 95-genesis.conf，重新加载 systemd，先重启游戏再重启管理台和网关。见[空间协议](../docs/SPATIAL.md)。

## 上一版本 · OASIS 1.5.1

游戏与公网网关分别使用 90-movement.conf 指向 /opt/oasis-motion-1.5.1 和其中的 deploy 目录。同步更新网页脚本、Godot 运行桥接和两个世界包后，先重启游戏，再重启缓存前端资源的网关。回退此补丁时撤下这两个覆盖文件，执行 systemctl daemon-reload，按同样顺序重启。管理台、创作者中心和存档目录维持原配置。

## 上一版本 · OASIS ATLAS 1.5.0

游戏由 80-atlas.conf 指向 /opt/oasis-atlas-1.5.0。网关与创作者中心保持 1.4.0。独立的 oasis-atlas.service 仅监听 127.0.0.1:4192，使用 /var/lib/oasis-atlas 存储运维记忆、审计和签名身份。/etc/oasis-atlas-host.env 保存授权公钥。网关没有管理路由。见 [ATLAS 手册](../docs/ATLAS.md)。

回退前检查并恢复所有暂停的入场，备份 /var/lib/oasis-test 与 /var/lib/oasis-atlas。停止 ATLAS，撤下游戏单元的 80-atlas.conf，重新加载 systemd，先重启游戏再重启网关。旧版本不会读取 ATLAS 入场策略。独立安装包 deploy/install.sh 仍只安装游戏，管理台须单独配置身份和服务。

## 上一版本 · OASIS Engine SDK 1.4.0

游戏、网关和 Hub 使用各自 70-engine.conf 指向 /opt/oasis-engine-1.4.0。游戏与网关设置 OASIS_ENGINE_PROJECT 为该版本 engine/demo 的绝对路径。极昼花园作为已审核的同机示例运行，有独立签名进程。旧版注册表挂载、存档和 4173 入口保留，4189 仍仅本机可用。提交第三方引擎清单的流程见[开发手册](../docs/ENGINE.md)。

回退前备份游戏与 Hub 数据。撤销三个 70-engine.conf 并重新加载 systemd，依次重启 Hub、宿主、网关。旧版不认识新世界，回退前应让访客先返回雾港。初装脚本只安装全新的本机游戏宿主。

## 旧版本 · OASIS 1.3.0

游戏宿主和公网网关经 60-portal.conf 切换到 /opt/oasis-portals-1.3.0。沿用原 4173 入口、数据目录、只读注册表和独立 Hub 1.2.0 服务。星潮殿使用宿主派生的回环服务。WebAssembly 由网关按需流式返回。公网 HTTP 使用静音模式。见[传送门手册](../docs/PORTALS.md)。

部署前应备份游戏和 Hub 数据。回退时仅撤销游戏与网关的 60-portal.conf，重新加载 systemd，先重启游戏并检查就绪，再重启网关。旧版忽略星门表。初装脚本仅用于全新回环部署，不能直接覆盖现有服务。

## 创作者中心 · Creator Hub 1.2.0

创作者中心由 `oasis-hub.service` 独立运行，程序位于 `/opt/oasis-hub-1.2.0`，使用 SDK 1.1.0 的运行时与世界包。网页网关通过 `50-hub.conf` 将 /creator/ 转到本机 4188，并限制可转发的操作。运营端只监听回环地址 4189。使用本机 SSH 本地转发访问运营端时请保持两侧端口一致，访问 http://127.0.0.1:4189/creator/#review 。

Hub 状态位于 `/var/lib/oasis-hub`，包含 hub.sqlite、trusted 与 registry。游戏宿主通过 systemd 只读绑定该 registry 到旧 SDK 注册表位置。当前发布流程为审核、确认注册、维护时重启 oasis-test、刷新验证。请同时备份 Hub 状态和各游戏节点数据。不要把运营服务暴露至公网。

## 底层宿主 · Creator SDK 1.1.0

历史运行路径为 `/opt/oasis-sdk-1.1.0`。宿主和网页网关通过 `40-creator.conf` 切换启动路径，之前的 `30-echowell.conf` 保留作回退。以下双站、回声井部署说明为历史基线。初装脚本不会自动升级已有服务。

| 服务 | 数据与职责 |
| --- | --- |
| oasis-test | 雾港站、云汀站、回声井和本机角色服务继续使用 /var/lib/oasis-test |
| oasis-public | 通过已有的 TCP 4173 提供匿名 HTTP 试玩 |
| oasis-starport | 独立运行星帆台，使用 /var/lib/oasis-starport，签名节点监听 127.0.0.1 的 14175 端口 |

宿主注册根目录为 `/opt/oasis-sdk-1.1.0/operator`。安装记录位于其 registry 子目录。备份范围包括两个服务的数据目录、来源公钥、注册记录、世界包和服务配置。切换宿主前请确认旧存档可读。请勿将运行目录打入分发包。

在项目根目录运行 `node deploy/check.mjs http://127.0.0.1:4173/ starport` 检查隧道和节点，运行 `node scripts/creator.mjs` 启动隔离浏览器验收。后者可附加公网游戏地址以验证线上路线，会创建一趟新旅程。

## 基础服务器

适用于 Linux x86_64、glibc、systemd。服务器需要 Bash、tar、gzip、sha256sum 和 ss。应用使用自带的 Node.js 24.24.0 及离线对话模型。无需安装 Docker 或在服务器上运行 npm。部署者通过 SSH 使用 root 安装，应用由 systemd 使用动态低权限用户运行。

## 部署

在 Windows 项目根目录运行。服务器主机指纹应已独立核对并保存在当前用户的 known_hosts 中。SSH 优先使用当前用户的 id_ed25519，需要时会在本机提示认证。

```powershell
.\deploy\build.ps1
$server = Read-Host '服务器 IPv4'
.\deploy\connect.ps1 -Server $server
```

构建读取本地 Git 标签 v1.0.0，叠加回声井世界包与当前接入代码，按锁文件安装生产依赖，只打包运行所需文件。首次部署校验压缩包 SHA-256，检查已有目录、服务、端口和运行环境。通过入口、资源、节点发现和对话测试后设置开机启动。再次执行相同安装包会复用现有服务。校验值不同则拒绝覆盖。

看到 `OASIS_READY` 后，在这台电脑打开 [绿洲](http://127.0.0.1:4173/)。保留终端窗口。应用严格检查 Host 与 Origin，请使用 127.0.0.1 和端口 4173。关闭窗口只会断开隧道。重新连接时执行以下命令。

```powershell
.\deploy\connect.ps1 -Server $server -TunnelOnly
```

隧道和服务器入口均只绑定 127.0.0.1。服务器本机进程也能访问此入口。无需在安全组开放 4173 或 UDP 端口。此配置运行浏览器版和四个本机节点，未启用公网联邦和外部模型。

## 运维

在服务器终端使用以下命令查看运行状态和最近日志，最后一条命令用于停止服务并取消开机启动。

```sh
systemctl status oasis-test.service --no-pager
journalctl -u oasis-test.service -n 50 --no-pager
systemctl disable --now oasis-test.service
```

程序位于 `/opt/oasis-test`。世界进度、SQLite 数据库和节点密钥保存在 `/var/lib/oasis-test`。停止服务后再备份该目录，并保护好备份中的密钥。请勿将数据目录提交到仓库。

## 可选的公网试玩入口

公网服务与 SSH 入口可以同时运行。独立的 `oasis-public.service` 绑定服务器网卡的私有 IPv4 地址和 TCP 4173。云平台将公网流量转到这个地址。云防火墙只需为游戏放行 TCP 4173。此模式通过明文 HTTP 提供匿名试玩，请勿提交敏感信息。

公网服务从 `/etc/oasis-public.env` 读取 `OASIS_BIND`（网卡私有 IPv4）和 `OASIS_PUBLIC_IP`（浏览器访问的公网 IPv4）。`/opt/oasis-public/` 包含 `deploy/public.mjs` 和当前版本的 `client/app.js`。服务启动时从本机节点加载其余静态资源，只转发玩家 API。更新客户端后需重启公网服务。公网和 SSH 入口使用独立的旅程编号空间。

在外部电脑执行 `node deploy/check.mjs http://公网IPv4:4173/` 检查公网资源、节点发现和角色对话。省略网址可检查本机 SSH 入口。

如需恢复仅 SSH 访问，在服务器执行 `systemctl disable --now oasis-public.service` 并移除云防火墙对应的 4173 入站规则。此操作保留两个世界的存档。

## 回声井实验部署

此前的三站版以 `/opt/oasis-echo` 为运行目录，复用 `/opt/oasis-test` 的 Node.js、依赖、基础模板及 Schema。两个服务均通过各自的 `30-echowell.conf` 覆盖启动路径。公网网关运行于 `/opt/oasis-echo/deploy`，其中 `app.js` 链接到新客户端。更新时请先用 `systemctl cat oasis-test oasis-public` 确认实际路径。

三个世界共用原数据目录但各自使用独立数据库。备份请涵盖整个目录。旧版的两站启动器无法接续已经下潜的旅程，回退时应保留第三站的数据库与密钥。
