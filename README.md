# cmux-mobile

> Unofficial open-source iOS companion & Mac bridge for [cmux](https://cmux.com). Not affiliated with Manaflow.

把 macOS 上的 `cmux` 所有工作区（Workspace / Pane / Surface）实时同步到原生 SwiftUI iPhone App，支持 **Session 卡片视图 / 原生极速终端视图双模式**、双向文本与快捷键输入、以及 **局域网 / Tailscale / 自有 VPS WSS 中继** 远程访问。

---

## 架构总览

```text
┌─────────────────────────┐        WebSocket (WS / WSS + Token)        ┌──────────────────────────┐        cmux CLI / Unix Socket        ┌──────────────┐
│   iPhone (SwiftUI App)  │ ◀────────────────────────────────────────▶ │ Mac Bridge (Node.js/TS)  │ ◀──────────────────────────────────▶ │   cmux.app   │
│  - Workspace/Pane 列表  │   LAN / Tailscale / VPS Nginx + SSH 隧道   │  - tree & events 同步    │   ~/.local/state/cmux/cmux.sock      │  (macOS)     │
│  - Session 卡片视图     │                                            │  - screen 哈希去重推送   │                                      │              │
│  - 原生 UITextView 终端 │                                            │  - paste / send-key 执行 │                                      │              │
│  - 智能粘底 & 快捷按键  │                                            │  - Bearer/Query 鉴权     │                                      │              │
└─────────────────────────┘                                            └──────────────────────────┘                                      └──────────────┘
```

---

## 给 AI Agent 的分端任务说明（Agent Playbook）

如果你把本仓库交给 AI Agent（如 Claude Code / Codex / Antigravity / Cursor）来帮你**一键部署、真机运行或二次开发**，Mac 端和 iOS 端分别需要完成以下职责与步骤：

### 1. Mac 端（`bridge/`）需要做什么

**核心职责**：
- 作为本地 `cmux.app` 与手机之间的轻量网关，**只负责**协议转换、状态/屏幕同步、命令下发和鉴权，不侵入 `cmux` 源码。
- 所有与 `cmux` 的交互统一封装在 `bridge/src/cmux-client.ts`，通过官方 `cmux` CLI 契约调用：
  - 拓扑与通知：`tree --all --json --id-format both`、`list-notifications --json`
  - 实时事件流：`events --reconnect`
  - 屏幕读取：`read-screen --workspace <id> --surface <id> --scrollback --lines <n>`
  - 双向输入：`paste --workspace <id> --surface <id> [--submit] [--force] -`（通过 `stdin` 传入，避免 shell 转义问题）与 `send-key`
  - 窗口控制：`select-workspace`、`focus-panel`、`new-workspace`
- 在 `bridge/src/server.ts` 中维护：
  - HTTP `/health`、`/api/tree` 与 WebSocket `/ws`
  - Token 鉴权（默认持久化到 `~/.config/cmux-mobile/token`，支持 `Authorization: Bearer <token>` 或 `?token=<token>`）
  - 活跃订阅 Surface 的定时拉屏（默认 `450ms`），**先清理尾部空白并计算 SHA-1 哈希，仅内容变化时推送**，避免手机端无效重绘。

**Agent 在 Mac 端部署/验收步骤**：
1. 确认 `cmux` 已安装且运行（`cmux ping` 返回 `PONG`）。
   - 注意：`cmux` 默认 socket 权限为 `cmuxOnly`，建议**直接在 `cmux` 终端内启动 Bridge**；若在外部启动，需在 cmux 设置里开启 `allowAll` 或配置 `CMUX_SOCKET_PASSWORD`。
2. 安装依赖并编译启动：
   ```bash
   cd bridge
   npm install
   npm run build
   npm run start   # 或 npm run dev
   ```
3. 记录启动日志中打印的局域网 IP（`ws://<LAN-IP>:8787/ws`）与 `Auth Token`。
4. （可选，需要 4G/5G 外网访问时）配置中继：
   - 复制 `bridge/.env.example` 为 `bridge/.env.local` 并填写自己的 VPS SSH 别名（`CMUX_TUNNEL_HOST`）；
   - 将 `deploy/nginx-cmux.conf.example` 加入 VPS 的 HTTPS（443）Nginx 配置并 `nginx -t && nginx -s reload`；
   - 运行 `npm run tunnel` 启动自动重连的 SSH 反向隧道，并用 `curl https://<your-domain>/cmux/health` 验证连通性。

---

### 2. iOS 端（`ios/`）需要做什么

**核心职责**：
- 原生 SwiftUI 客户端（iOS 17+），通过 `xcodegen`（`ios/project.yml`）管理工程，零第三方重量级依赖。
- 关键模块职责：
  - `Models/CmuxModels.swift`：与 `bridge/src/types.ts` 一一对应的 Codable 模型（Window / Workspace / Pane / Surface / Notification / ServerEnvelope）。
  - `Models/SessionParser.swift`：将 `read-screen` 原始文本解析为结构化 `SessionBlock`（用户输入气泡、可折叠工具/命令日志、代码/Diff 高亮块、Agent 回复卡片），并过滤宽屏 ASCII 边框噪音。
  - `Network/BridgeClient.swift`：`URLSessionWebSocketTask` 长连接、心跳（20s）、断线自动重连（3s）、按 `hash` 去重更新屏幕状态。
  - `Views/WorkspaceListView.swift`：全部 Workspace 列表、搜索、未读通知红点、下拉刷新、新建 Workspace。
  - `Views/SurfaceDetailView.swift`：顶部 **「Session ⇄ 终端」双模式切换**、多 Pane/Surface 切换栏、快捷终端按键栏（`Enter`/`Esc`/`Ctrl+C`/`Tab`/`↑`/`↓`/`y`/`n`/`Ctrl+D`）、多行输入栏与发送等待状态提示。
  - `Views/SessionCardListView.swift`：`LazyVStack` 卡片流 + 工具日志默认折叠 + **智能粘底**（用户向上滑动看历史时立即解除自动滚底，浮出「回到底部」按钮）。
  - `Views/FastTerminalTextView.swift`：UIKit 原生 `UITextView` 封装 + 轻量语法着色 + 自动换行切换 + 严格保留用户手动滚动位置（绝不抢手势）。
  - `Views/ConnectionSettingsSheet.swift`：配置 Bridge 地址（`ws://` 或 `wss://`）与 Auth Token。

**Agent 在 iOS 端构建/真机运行步骤**：
1. 每次增删 Swift 文件后，先用 `xcodegen` 重新生成 `.xcodeproj`：
   ```bash
   cd ios
   xcodegen generate
   ```
2. 模拟器编译验收（无需签名）：
   ```bash
   xcodebuild -project CmuxMobile.xcodeproj \
     -scheme CmuxMobile \
     -destination 'generic/platform=iOS Simulator' \
     CODE_SIGNING_ALLOWED=NO build
   ```
3. 真机签名安装并启动（Agent 可通过 `xcrun devicectl list devices`、`xcrun xctrace list devices` 和 `defaults read com.apple.dt.Xcode IDEProvisioningTeamByIdentifier` 自动获取用户的真机 ID 与个人 Apple Developer Team ID）：
   ```bash
   xcodebuild -project CmuxMobile.xcodeproj \
     -scheme CmuxMobile \
     -configuration Debug \
     -destination 'id=<DEVICE_UDID>' \
     -derivedDataPath /tmp/cmux-mobile-dd \
     -allowProvisioningUpdates \
     DEVELOPMENT_TEAM=<YOUR_TEAM_ID> \
     PRODUCT_BUNDLE_IDENTIFIER=<YOUR_BUNDLE_ID> \
     build

   xcrun devicectl device install app --device <COREDEVICE_ID> \
     /tmp/cmux-mobile-dd/Build/Products/Debug-iphoneos/CmuxMobile.app

   xcrun devicectl device process launch --device <COREDEVICE_ID> <YOUR_BUNDLE_ID>
   ```
4. 在 App 左上角点击齿轮图标，填入 Bridge 地址与 Auth Token 即可连接。

---

### 3. 跨端协同约定（Agent 开发必读）

- **协议变更必须双端同步**：修改 WebSocket 消息字段时，必须同步更新 `bridge/src/types.ts` 和 `ios/CmuxMobile/Models/CmuxModels.swift`。
- **禁止提交个人配置**：VPS 域名、局域网 IP、Auth Token、Apple `DEVELOPMENT_TEAM` 严禁写死在 tracked 文件中，分别通过 `bridge/.env.local` 和命令行参数 / Xcode 本地签名配置注入。
- **性能红线（iOS 端）**：禁止把长终端文本直接塞进单个 SwiftUI `Text` 做高频重排；禁止在用户手动向上滑动时强制 `scrollTo` 抢夺手势。

---

## WebSocket 协议速览

连接地址：`ws://<host>:8787/ws?token=<TOKEN>` 或 `wss://<your-domain>/cmux/ws?token=<TOKEN>`（同样支持请求头 `Authorization: Bearer <TOKEN>`）。

| 方向 | `type` | 说明 |
| :--- | :--- | :--- |
| Server → Client | `hello` | 握手信息（`bridgeVersion`, `cmuxVersion`, `hostName`） |
| Server → Client | `tree` | 全量 `windows/workspaces/panes/surfaces` 与 `notifications` |
| Server → Client | `screen` | 订阅 Surface 的屏幕内容（`content`, `lineCount`, `hash`, `updatedAt`） |
| Server → Client | `event` | 来自 `cmux events --reconnect` 的实时事件 |
| Server → Client | `ack` / `error` | 操作回执与错误提示 |
| Client → Server | `surface.subscribe` / `surface.unsubscribe` | 订阅/取消订阅目标 Surface 屏幕推送 |
| Client → Server | `input.paste` | 向目标 Surface 粘贴文本（支持 `submit`, `force`） |
| Client → Server | `input.key` | 发送单个按键（如 `enter`, `escape`, `ctrl+c`, `tab`） |
| Client → Server | `workspace.select` / `surface.focus` / `workspace.create` | 工作区切换、聚焦与新建 |
| Client → Server | `tree.refresh` / `ping` | 手动刷新树结构 / 心跳保活 |

---

## 仓库目录

```text
cmux-mobile/
├── bridge/                      # Mac 侧 Node.js + TypeScript 桥接服务
│   ├── src/
│   │   ├── types.ts             # 共享协议与 cmux 数据结构
│   │   ├── cmux-client.ts       # cmux CLI 封装
│   │   └── server.ts            # HTTP + WebSocket 服务与增量推屏
│   ├── scripts/tunnel.sh        # 自动重连 SSH 反向隧道脚本
│   └── .env.example             # 环境变量模板
├── deploy/
│   └── nginx-cmux.conf.example  # VPS Nginx WSS 反代配置模板
├── ios/                         # 原生 SwiftUI iPhone 工程
│   ├── project.yml              # XcodeGen 配置
│   └── CmuxMobile/
│       ├── Models/              # CmuxModels.swift, SessionParser.swift
│       ├── Network/             # BridgeClient.swift
│       └── Views/               # WorkspaceList, SurfaceDetail, SessionCardList, FastTerminal, Settings
├── LICENSE                      # MIT License
└── README.md
```

---

## Roadmap

- [x] 全量 Workspace / Pane / Surface 实时同步与双向文本/按键输入
- [x] 局域网 / Tailscale / VPS Nginx + SSH 反向隧道远程中继
- [x] Session 对话卡片视图 + 原生 `UITextView` 极速终端双模式 + 智能粘底
- [ ] **Mic 语音交互**：按住说话（PTT）/ 免提 VAD 语音输入 + 口语指令路由 + 输出摘要 TTS 播报与随时打断（Barge-in）
- [ ] **APNs / 灵动岛通知**：Agent 等待审批或任务完成时锁屏提醒

## License

MIT
