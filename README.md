# AGY Sidebar

**Antigravity 2.0 桌面端无侵入增强侧栏** —— 通过本地 Chrome DevTools Protocol (CDP) 在运行时接管左侧栏中间的 `Pinned` + `Projects` 滚动列表区域，完整保留原生顶部（窗口按钮、`New Conversation`、`Automations`、`Plugins`）与底部 `Settings`，**不修改 `.app` 安装包与系统签名，零第三方依赖**。

## 核心特性

- **注意力三区投影 + 树枝状态轨**：顶部按状态确定性投影 `待处理`（解除待处理态后先原地停留 8 秒再移出）、`运行中`（有运行任务时自动激活原生 2×2 四点呼吸动画，支持后台终端 `status-task-running` 识别）与 `待验收`（聚焦查看期间始终保留，失焦离开 10 秒后再自动移出）；项目树内原位置收敛为单行「L 形树枝状态轨」（每种状态图标至多 1 枚：琥珀星 / 呼吸四点 / 青绿对勾，多条附数字；悬停在图标正下方柔滑弹出列表浮层，点击列表项或直接点图标直达最上方一条并柔和淡出，点顶部不联动展开），彻底消除双处高亮重复。
- **12 小时毛玻璃降噪**：超过 12 小时无活动的会话自动收紧行高并轻度模糊（`0.7px`）退居次席（急件与当前选中项始终保持清晰），与清晰锐利的树枝微点轨一眼区隔；顶栏右侧可静默一键开关。
- **待归档夹 `📎` 缓冲区**：左滑、按 `H` 或拖拽可将普通会话暂存进项目级待归档夹；悬停 `📎` 浮层预览，支持批量归档与 `7` 天自动本地归档（均可撤销）。
- **项目自动搁置**：项目主区为空且超过 `3` 天无动静时自动收入底部 `搁置中` 抽屉；有新活动自动回到主列表。
- **原生视觉、几何与右键菜单对齐**：自动采样 Antigravity 浅色 / 深色背景、字体、原生哑光选中态与状态动画；支持项目行悬停 `+` 原生新建对话，右键菜单直接调用 macOS 原生菜单并完整整合重命名、置顶、复制、派生、分屏、归档、删除等原版操作与侧栏整理操作，顶栏右上角可一键临时切回原版侧栏。
- **触控板横扫挡板**：两端硬停 + 中间软挡板 + 触控板惯性过滤，滑开露出胶囊按钮后点击或按 `↵` 确认，防误触。
- **零侵入与安全防误注**：
  - 默认调试端口为 `9333`（避开 Codex / Chrome 常用的 `9222`），内置非 Antigravity 目标拦截守卫。
  - 所有夹子、归档、搁置、置顶偏好仅保存在本地 `localStorage`（键名 `agy-as-state-v1`），**绝不修改或删除 Antigravity 云端数据**。

## 环境要求

- macOS + Antigravity 2.0 桌面客户端
- Node.js `>= 22.0.0`（使用内置 `fetch`、`WebSocket` 与 `node:test`，无需 `npm install`）

## 快速开始

### 1. 启动带调试端口的 Antigravity 并自动注入

先完全退出正在运行的 Antigravity（`⌘Q`），然后运行：

```bash
node cli.mjs launch --inject
```

该命令通过系统 `open -a /Applications/Antigravity.app --args --remote-debugging-port=9333` 启动客户端，等待主窗口侧栏渲染就绪后自动注入。

### 2. 日常热注入 / 监听开发

如果 Antigravity 已经带调试端口运行：

```bash
# 单次注入
node cli.mjs inject

# 监听 src/runtime 与 src/styles 变更并自动热重载（Ctrl+C 退出）
node cli.mjs watch
```

### 3. 临时切回原版 / 彻底卸载

- **临时切回原版**：点击顶栏右上角「眼睛」图标按钮即可恢复显示原生侧栏，点击顶部条「回到增强侧栏」随时切回。
- **彻底卸载还原**：

```bash
node cli.mjs remove
```

### 4. 只读 DOM 诊断

若 Antigravity 客户端升级导致 DOM 结构变化，可运行诊断命令查看当前目标与抓取结果：

```bash
node cli.mjs inspect
```

可通过 `--port <端口号>` 或环境变量 `AGY_CDP_PORT`、`AGY_APP_PATH` 自定义端口与应用路径。

## 快捷键与交互

| 操作 / 快捷键 | 作用域 | 效果 |
| --- | --- | --- |
| `⌘⇧K` | 全局 | 展开并聚焦顶部筛选框 |
| `Esc` | 侧栏 / 浮层 | 依次关闭右键菜单、已滑开按钮、待归档浮层或筛选框 |
| `↑` / `↓` | 仅侧栏聚焦 | 键盘上下导航（仅键盘操作时显示焦点描边） |
| `←` / `→` | 仅侧栏聚焦 | 收起 / 展开项目、分组、抽屉或打开待归档夹 |
| `↵` | 仅侧栏聚焦 | 打开对话 / 切换折叠 / 确认已滑开的横扫操作 |
| `Space` | 仅侧栏聚焦 | 切入待处理任务或将待验收会话标为已阅 |
| `P` | 仅侧栏聚焦 | 本地置顶 / 取消置顶 |
| `H` | 仅侧栏聚焦 | 会话进出待归档夹 / 项目搁置与唤醒 |
| `E` / `⌫` | 仅侧栏聚焦 | 本地隐藏归档（可撤销） |
| 左右横扫 / 拖拽 | 侧栏行 | 滑出快捷操作胶囊；拖拽会话进出项目 `📎` 待归档夹 |

> 单键快捷键严格限定在侧栏聚焦且未在输入框打字时生效，绝不干扰主聊天输入框。

## 目录结构

```text
.
├── cli.mjs                  # CLI 入口（launch / inject / watch / remove / inspect）
├── src/
│   ├── cli/
│   │   ├── config.mjs       # CLI 顶层配置与运行时模块拓扑清单
│   │   ├── cdp.mjs          # 零依赖 CDP HTTP/WebSocket 客户端
│   │   ├── guard.mjs        # 非 Antigravity 目标防误注守卫
│   │   ├── bundle.mjs       # 确定性内存模块组装器（ESM → 单 IIFE）
│   │   └── commands.mjs     # 子命令与热重载监听实现
│   ├── runtime/
│   │   ├── config.js        # 运行时阈值配置 CFG 与纯工具函数
│   │   ├── adapter.js       # 原生 DOM 定位、主题采样与 AGY 2.0 虚拟列表抓取
│   │   ├── state.js         # localStorage 持久化、快照撤销与确定性状态选择器
│   │   ├── icons.js         # SVG 图标与原生动态状态指示器
│   │   ├── render.js        # 视图模板渲染（三区、项目树、筛选结果、抽屉、浮层）
│   │   ├── swipe.js         # 横扫手势与触控板惯性状态机
│   │   ├── drag.js          # 拖拽进出待归档夹控制器
│   │   ├── overlays.js      # Tooltip / 右键菜单 / Toast 浮层管理
│   │   └── index.js         # 生命周期主控与 window.__agySidebar API
│   └── styles/
│       └── sidebar.css      # 严格限定在 #agy-as-* 的隔离样式
├── scripts/
│   └── build-demo.mjs       # 从实时运行时与样式生成独立离线 demo/prototype.html
├── test/
│   ├── unit.test.mjs        # Node 内置 node:test 单元测试
│   └── harness.html         # 离线高保真模拟侧栏测试页
└── demo/
    └── prototype.html       # 独立离线交互演示页（内嵌真实运行时，双击即可体验）
```

## 开发与测试

```bash
# 运行全部单元测试
npm test

# 重新生成独立交互演示页 demo/prototype.html
npm run build:demo

# 离线调试测试页（任选本地静态服务器）
python3 -m http.server 8787
# 浏览器打开 http://127.0.0.1:8787/test/harness.html
# 或直接打开独立交互原型 http://127.0.0.1:8787/demo/prototype.html
```

所有业务阈值（`HOT_HOURS`、`STALE_DAYS`、`CLIP_AUTO_ARCHIVE_DAYS`、横扫挡板与惯性参数）均收敛在 [`src/runtime/config.js`](src/runtime/config.js) 的 `CFG` 中，CLI 参数收敛在 [`src/cli/config.mjs`](src/cli/config.mjs) 的 `CLI_CFG` 中。

## License

[MIT](LICENSE)
