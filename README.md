# 听万物

在浏览器工具栏里听抖音和 B 站。保留视频标签页，切回正在做的事，就能在小播放器里搜索、切歌、调速，或者把另一平台的视频排到下一条。

## 安装

| 我在用 | 下载 1.2.0 | 解压后在哪里加载 |
| --- | --- | --- |
| Microsoft Edge | **[下载 Edge 版 ZIP](https://raw.githubusercontent.com/littlewindy123/ting-wanwu/v1.2.0/downloads/ting-wanwu-edge-1.2.0.zip)** | 地址栏输入 `edge://extensions/` |
| Google Chrome | **[下载 Chrome 版 ZIP](https://raw.githubusercontent.com/littlewindy123/ting-wanwu/v1.2.0/downloads/ting-wanwu-chrome-1.2.0.zip)** | 地址栏输入 `chrome://extensions/` |

### 普通用户：下载、解压、固定

1. 下载上表对应的 ZIP，**先解压**到一个准备长期保留的文件夹。这是开发者模式安装包，不是浏览器商店安装链接。
2. 进入上表中的扩展管理页。Edge 打开「开发人员模式」→「加载解压缩的扩展」；Chrome 打开「开发者模式」→「加载未打包的扩展程序」。不同版本也可能叫「加载已解压的扩展程序」。
3. **选含有 `manifest.json` 的那一层文件夹**，不是 ZIP。看到「听万物」出现在扩展列表里后，从右上角拼图菜单把它固定到工具栏。
4. 打开一条抖音或 B 站视频，切到同一窗口的其他标签页，再点「听万物」图标，即可在小播放器里控制它。

### Agent：一行命令安装（Windows）

有用户授权和交互式桌面的 Agent，可在 **PowerShell** 里运行下面对应的一行。命令下载固定版本的[安装脚本](install.ps1)，脚本校验 ZIP 的 SHA-256，把文件放到 `%LOCALAPPDATA%\TingWanwu\<浏览器>\extension`，再通过浏览器自己的扩展管理页开启开发者模式并加载。无需管理员权限。

**Edge：**
```powershell
$p = Join-Path $env:TEMP 'ting-wanwu-v1.2.0.ps1'; Invoke-WebRequest -UseBasicParsing -ErrorAction Stop 'https://raw.githubusercontent.com/littlewindy123/ting-wanwu/v1.2.0/install.ps1' -OutFile $p; & $p -Browser Edge
```

**Chrome：**
```powershell
$p = Join-Path $env:TEMP 'ting-wanwu-v1.2.0.ps1'; Invoke-WebRequest -UseBasicParsing -ErrorAction Stop 'https://raw.githubusercontent.com/littlewindy123/ting-wanwu/v1.2.0/install.ps1' -OutFile $p; & $p -Browser Chrome
```

- 默认安装到该浏览器通常打开的用户配置。要指定配置，可以追加 `-ProfileDirectory 'Profile 1'`（实际目录名可在 `edge://version` 或 `chrome://version` 的「个人资料路径」末尾查看）。
- 已发现「听万物」时会提示已存在，不重复加载。**退出码 `0`** 表示已在管理页发现扩展，或在 `-PrepareOnly` 模式下已准备好文件；**`2`** 表示文件就绪，但还需按终端提示手动加载；下载或校验失败则是错误。
- 当前自动点击适配 Windows 的中英文管理页面。没有交互桌面的 Agent 可追加 `-PrepareOnly`，将输出目录交给用户完成安装。若系统不允许执行下载的脚本，直接使用上方手动安装方式；若浏览器受组织策略管理，请联系管理员。
- 两个浏览器分别运行各自的命令即可。macOS 和 Linux 可使用上方 ZIP 手动加载；PowerShell 自动安装器仅支持 Windows。

## 从第一条视频开始

<img src="docs/player.png" width="360" alt="听万物播放器：B 站视频正在播放，下方是抖音与 B 站共用的待听列表">

- **直接接上正在听的视频**：在同一个浏览器窗口播放抖音或 B 站视频，再打开插件，可暂停、继续、拖动进度或调音量。倍速从 0.5× 到 3×；插件主动播放时，未设过的音量默认为 10%。
- **边听边选**：选择平台并搜索。「排到下一条」只调整队列，不打断当前视频，也不会自动开启连续播放。两边的搜索历史分开保存在本机，可单条删除或清空。
- **按队列听**：开启「连续播放」后，播放结束会切到下一条，队尾不循环。「播完即停」只对当前视频生效一次。
- **接着听长视频**：关闭弹窗不影响后台播放。下次打开浏览器时，点「接着听」可恢复上次记录的视频、进度和队列。

## 网站与数据

插件读取抖音和 B 站网页上可用的搜索结果、媒体状态和互动数字，通过网页播放器控制播放。搜索沿用当前浏览器的登录状态；遇到登录、验证或首次自动播放限制时，需要在相应网站完成操作。网页未提供的数字显示为 `—`。

搜索关键词会发往所选平台。插件没有独立后端；搜索历史、音量、倍速和续听记录使用扩展的本地存储。站点访问范围见 [`manifest.json`](extension/manifest.json)。

## 本地开发

克隆仓库后，直接将 [`extension/`](extension/) 作为已解压扩展加载，不需要 Node.js、构建工具或 API 密钥。修改文件后，在扩展管理页点击「重新加载」，再打开工具栏弹窗。

| 文件 | 用途 |
| --- | --- |
| `extension/panel.html`、`panel.css`、`panel.js` | 弹窗、侧栏和播放控件 |
| `extension/worker.js` | 后台命令、队列与续听记录 |
| `extension/douyin.js` | 抖音和 B 站的网页读取与媒体控制 |
| `extension/queue.js` | 队列数据及视频地址处理 |

## 许可证

[MIT](LICENSE)。本项目是独立的第三方浏览器扩展，与抖音、哔哩哔哩没有官方关联。
