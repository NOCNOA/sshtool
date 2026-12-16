<div align="center">

# LiteTerm

**一款轻量、现代、可扩展的桌面端 SSH 客户端（参考 XTerminal 设计）**

基于 Electron + React + TypeScript + xterm.js + ssh2 构建  
集成按服务器归类的多标签终端、SFTP（含图像预览与在线编辑）、实时监控、端口映射、主机笔记、历史命令与 **内置 MCP Server**

[![Electron](https://img.shields.io/badge/Electron-35-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![MCP](https://img.shields.io/badge/MCP-Ready-10B981)](https://modelcontextprotocol.io/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](#license)

</div>

---

## 核心特性

### 1. 按服务器归类的多标签终端 & 分屏广播
- **两级标签结构**：顶部一级标签按服务器归类（同台主机开再多窗口也只占一个服务器标签，并带窗口数量角标与记忆上次停留的子终端）；二级子终端栏支持同主机一键新开窗口与**双击原地重命名**（如 `train`、`nvidia-smi`、`logs`）。
- **分屏与广播输入**：支持左右/上下分屏（单窗口最多 4 窗格），一键开启**广播模式**将键盘输入和快捷指令同步发送至当前全部分屏窗格。
- **本地终端**：一键启动本地 PowerShell / CMD（优先原生 `node-pty` ConPTY，缺失编译环境时自动降级兼容模式）。
- **终端体验**：支持终端内搜索（`Ctrl+F`）、可点击 URL、选中自动复制、右键快捷粘贴、断线一键重连。

### 2. 主机管理、实时延迟与 `ssh/config` 导入
- **可视化主机栏**：支持分组折叠、实时搜索、颜色标签、**主机跨分组拖拽移动与排序**、以及左侧栏 / 右侧栏 / 底部 SFTP 面板边缘自由拖动调尺寸（双击分隔线恢复默认并自动记忆）。
- **实时端口延迟**：通过 TCP 端口直连握手测算每台主机的真实 RTT（不受服务器禁 Ping 或自定义转发端口影响），以绿/黄/橙/红状态胶囊展示，支持定时与手动刷新。
- **SSH Config 一键导入**：自动解析本机 `~/.ssh/config` 或任意自定义配置文件（支持 `Host *` 全局继承、`Include`、`IdentityFile`、`ProxyJump` 识别与重复项检测），勾选即可批量导入。
- **安全加密存储**：密码与私钥口令采用 Electron `safeStorage`（Windows DPAPI）加密保存（带 AES-256-GCM 降级保护），明文不跨 IPC 暴露。

### 3. 一体化 SFTP 文件管理（含图像预览与在线编辑）
- 与当前激活的 SSH 会话自动联动，支持路径跳转、隐藏文件切换、目录内搜索过滤、新建目录/文件、重命名、递归删除、复制路径。
- 支持按钮上传、**从系统资源管理器直接拖拽上传**、下载及实时进度条。
- **内置在线文本编辑器**：双击配置文件/脚本即可编辑，按 `Ctrl+S` 直接保存回远程服务器。
- **内置远程图像预览器**：支持 `.png / .jpg / .jpeg / .gif / .webp / .svg / .bmp / .ico / .avif`（最高 15 MB），支持滚轮缩放、拖拽平移、90° 旋转、透明棋盘格背景、左右切换同目录图片、真实像素分辨率展示与一键下载。

### 4. 单功能右侧边栏套件
右侧边栏每次专注展示一个工具，简洁不杂乱：
- **服务器状态监控**（`Ctrl+Shift+M`）：按需单命令采集 Linux CPU 折线图、内存与 Swap、实时网络 RX/TX 吞吐、磁盘分区、系统版本与平均负载，关闭即停零冗余开销。
- **快捷指令**（`Ctrl+Shift+S`）：支持分类管理、自定义增删改、一键执行或仅填入命令行，并与广播模式联动。
- **历史命令**（`Ctrl+Shift+H`）：聚合远程 Shell 历史（自动解析 `.zsh_history` / `.bash_history` / `.ash_history`）与本机执行记录，支持搜索、一键执行/填入，以及**一键将历史命令加入快捷指令**。
- **主机笔记**（`Ctrl+Shift+N`）：按不同 SSH 主机严格隔离的多笔记系统，支持自动防抖保存、置顶、搜索、以及将选中文本一键填入当前终端。
- **端口映射 / SSH 隧道**（`Ctrl+Shift+P`）：原生支持 **本地转发（`-L`）**、**远程转发（`-R`）**、**动态代理（`-D` SOCKS5）**，按主机持久化规则，支持连接主机时自动启动与实时活跃连接数监控。

### 5. 14 套全界面 + 终端联动主题
在统一「设置」窗口内提供 **14 套精选皮肤**的可视化实时预览（11 套暗色 + 3 套浅色），包括 *黑曜极简 Obsidian Frost*、*摩卡拿铁 Catppuccin Mocha*、*玫瑰松 Rosé Pine*、*东京夜幕 Tokyo Night*、*经典暗黑 One Dark Pro*、*神奈川墨蓝 Kanagawa*、*复古暖棕 Gruvbox*、*德古拉 Dracula*、*北欧极光 Nord*、*莫奈暗金 Monokai Pro*、*翡翠黑客 Emerald Matrix* 以及 *清新拿铁 Catppuccin Latte*、*极简雪白 Snow Minimal*、*暖纸护眼 Solarized Paper*。支持界面与终端联动换肤，也可独立混搭。

### 6. 内置 MCP Server（让 AI 直接安全运维你的服务器）
LiteTerm 主进程内嵌标准 **MCP（Model Context Protocol）Server**（默认仅监听本机 `127.0.0.1:38472`），让 Antigravity、Cursor、Claude Desktop 等 AI 客户端直接复用 LiteTerm 已加密保存的 SSH 主机，**无需向 AI 暴露任何明文密码或私钥**。

- **暴露 10 个标准工具**：`list_hosts`、`list_snippets`、`ssh_exec`、`server_metrics`、`sftp_list`、`sftp_read`、`sftp_write`、`sftp_upload`、`sftp_download`、`sftp_delete`
- **多层安全防护**：只读巡检模式（Read-Only）、高危命令防火墙（拦截 `rm -rf /`、`mkfs`、`dd`、`shutdown/reboot` 等）、可选 Bearer Token 鉴权、主机白名单控制、实时调用审计日志

---

## 快速开始

### 环境要求
- Node.js `>= 20`（推荐 22/24 LTS）
- npm `>= 10`

### 安装与运行

```bash
# 1. 克隆仓库
git clone <your-repo-url>
cd sshtool

# 2. 安装依赖（国内网络建议配置 Electron 镜像加速）
# Windows PowerShell:
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
npm install

# 3. 构建并启动桌面应用
npm start

# 或以开发热更新模式启动
npm run dev
```

### 打包为 Windows `.exe`

```powershell
# 国内镜像加速（可选）
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
$env:ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"

# 同时打包单文件便携版（Portable）+ 标准安装包（Setup）
npm run dist:win

# 仅打包单文件绿色便携版
npm run dist:portable
```

打包产物位于 `release/` 目录：
- `LiteTerm-<version>-Portable.exe` — 绿色免安装单文件版
- `LiteTerm-<version>-Setup.exe` — NSIS 安装向导版

---

## MCP 客户端接入指南

在 LiteTerm 右上角点击 **MCP（芯片图标）** 启动服务后，可在面板内直接一键复制对应配置：

### 方式一：Streamable HTTP 直连（推荐 · Antigravity / Cursor 等）

```json
{
  "mcpServers": {
    "liteterm": {
      "url": "http://127.0.0.1:38472/mcp"
    }
  }
}
```

### 方式二：Stdio 桥接模式（通用 · Claude Desktop 等）

```json
{
  "mcpServers": {
    "liteterm": {
      "command": "node",
      "args": ["/absolute/path/to/sshtool/mcp/stdio-bridge.js"],
      "env": {
        "LITETERM_MCP_URL": "http://127.0.0.1:38472/mcp"
      }
    }
  }
}
```

> 若开启了 Bearer Token 鉴权，在 HTTP 配置中添加 `headers.Authorization: "Bearer <token>"`，或在 Stdio 配置的 `env` 中添加 `LITETERM_MCP_TOKEN`。

---

## 常用快捷键

| 快捷键 | 功能 |
| --- | --- |
| `Ctrl + T` | 新建本地终端 |
| `Ctrl + W` | 关闭当前子终端窗口 |
| `Ctrl + F` | 终端内搜索 |
| `Ctrl + Shift + B` | 显示 / 隐藏左侧主机栏 |
| `Ctrl + Shift + F` | 显示 / 隐藏底部 SFTP 面板 |
| `Ctrl + Shift + M` | 打开 / 关闭服务器状态监控 |
| `Ctrl + Shift + S` | 打开 / 关闭快捷指令 |
| `Ctrl + Shift + H` | 打开 / 关闭历史命令 |
| `Ctrl + Shift + N` | 打开 / 关闭主机笔记 |
| `Ctrl + Shift + P` | 打开 / 关闭端口映射 |

---

## 项目结构

```text
sshtool/
├── electron/
│   ├── main.ts                     # Electron 主进程与 IPC 注册
│   ├── preload.ts                  # 安全 contextBridge API
│   ├── types.ts                    # 主进程共享类型定义
│   └── services/
│       ├── store.ts                # 主机/笔记/隧道/历史/MCP 配置与加密存储
│       ├── sshManager.ts           # SSH2 会话与远程命令执行
│       ├── sftpManager.ts          # SFTP 文件传输、文本读写与图像读取
│       ├── monitorManager.ts       # Linux 实时指标采集
│       ├── tunnelManager.ts        # 本地 (-L) / 远程 (-R) / SOCKS5 (-D) 端口映射引擎
│       ├── localPtyManager.ts      # 本地 PowerShell / CMD 终端管理
│       ├── sshConfigParser.ts      # OpenSSH config 解析器
│       └── mcpServer.ts            # 内嵌 MCP Server、安全防护与审计日志
├── mcp/
│   └── stdio-bridge.js             # 通用 MCP Stdio-to-HTTP 桥接脚本
├── src/
│   ├── App.tsx                     # 工作台主布局、两级标签与面板拖拽调尺寸
│   ├── themes/themes.ts            # 14 套全界面 + 终端联动主题定义
│   ├── styles/global.css           # 全局样式与 CSS 变量主题体系
│   └── components/                 # TitleBar / ServerSubTabBar / Sidebar / TerminalPane /
│                                   # SplitContainer / SftpPanel / FileEditorModal /
│                                   # ImagePreviewModal / MonitorPanel / SnippetsPanel /
│                                   # HistoryPanel / NotesPanel / TunnelsPanel /
│                                   # McpModal / SettingsModal / SshConfigImportModal
└── build/                          # 应用图标资源（icon.ico / icon.png）
```

---

## License

[MIT](./package.json)
