<p align="center">
  <img src="extension/icons/128.png" width="88" alt="听万物图标">
</p>

<h1 align="center">听万物</h1>

<p align="center">
  <strong>把抖音和 B 站，变成你的后台电台。</strong>
</p>

<p align="center">
  不必守着视频页面。搜索、排队、倍速、续听，都在浏览器工具栏的小播放器里完成。
</p>

<p align="center">
  <img alt="版本 1.3.0" src="https://img.shields.io/badge/version-1.3.0-5C48A0?style=flat-square">
  <img alt="Chrome" src="https://img.shields.io/badge/Chrome-支持-26252D?style=flat-square&logo=googlechrome&logoColor=white">
  <img alt="Edge" src="https://img.shields.io/badge/Edge-支持-26252D?style=flat-square&logo=microsoftedge&logoColor=white">
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-26252D?style=flat-square"></a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/littlewindy123/ting-wanwu/v1.3.0/downloads/ting-wanwu-edge-1.3.0.zip"><strong>下载 Edge 版</strong></a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="https://raw.githubusercontent.com/littlewindy123/ting-wanwu/v1.3.0/downloads/ting-wanwu-chrome-1.3.0.zip"><strong>下载 Chrome 版</strong></a>
</p>

<p align="center">
  <img src="docs/player.png" width="360" alt="听万物播放器：B 站视频正在播放，下方是抖音与 B 站共用的待听列表">
</p>

## 为什么是「听万物」？

| 🎧 离开页面，声音继续 | 🧭 两个平台，一个队列 | ⏱️ 长视频从上次继续 |
| :--- | :--- | :--- |
| 把抖音或 B 站留在后台，回去工作、写代码、逛网页。 | 搜到喜欢的视频，点「排到下一条」，抖音和 B 站可以接着听。 | 自动记住视频、进度、队列、音量和倍速；下次点「接着听」。 |

### 你还可以

- 在工具栏里暂停、快进、调节音量，并选择 **0.5×–3×** 倍速
- 开启连续播放，让当前视频结束后自动播放待听列表的下一条
- 用「播完即停」只听完这一条，不被推荐流继续带走
- 按综合、最新、高赞或播放量排序；抖音还可只看精选
- 抖音普通视频搜索支持继续加载、去重，并可选择网页实际提供的发布时间、视频时长和搜索范围；网页不再追加时，可手动按更细的原生条件补充一批，不会改动待听队列。遇到安全验证时会暂停，等待手动处理。
- 查看页面提供的点赞、评论、收藏和转发数据
- 分开保存抖音与 B 站的最近搜索，可单条删除或一键清空

## 30 秒装好

> 听万物目前使用浏览器的开发者模式安装。下载后只需解压一次，不需要管理员权限。

### 1. 下载

| 浏览器 | 安装包 |
| :--- | :--- |
| **Microsoft Edge** | [下载 `ting-wanwu-edge-1.3.0.zip`](https://raw.githubusercontent.com/littlewindy123/ting-wanwu/v1.3.0/downloads/ting-wanwu-edge-1.3.0.zip) |
| **Google Chrome** | [下载 `ting-wanwu-chrome-1.3.0.zip`](https://raw.githubusercontent.com/littlewindy123/ting-wanwu/v1.3.0/downloads/ting-wanwu-chrome-1.3.0.zip) |

### 2. 解压并加载

| Edge | Chrome |
| :--- | :--- |
| 地址栏打开 `edge://extensions/` | 地址栏打开 `chrome://extensions/` |
| 开启「开发人员模式」 | 开启「开发者模式」 |
| 点击「加载解压缩的扩展」 | 点击「加载未打包的扩展程序」 |

选择**包含 `manifest.json` 的文件夹**。看到「听万物」后，从浏览器右上角的拼图菜单把它固定到工具栏。

已经加载过旧版？将新版 ZIP 的内容解压到原扩展目录，再到管理页点「重新加载」即可，无需删除旧扩展。

### 3. 开始听

打开一条抖音或 B 站视频，切到同一窗口的其他标签页，再点工具栏里的「听万物」。首次播放若被浏览器拦截，只需回视频页手动点一次播放。

## 发给 Agent，让它帮你装

把下面整句话复制给 **Codex、豆包、Claude Code、Cursor**，或任何能操作电脑的 Agent：

```text
请帮我在这台 Windows 电脑上安装「听万物」浏览器扩展：https://github.com/littlewindy123/ting-wanwu 。先问我要安装到 Edge 还是 Chrome，再阅读仓库 README 和 v1.3.0 的 install.ps1，使用官方一行安装方式完成安装。不要关闭我现有的浏览器窗口，不要读取、导出或上传任何登录凭据；如需浏览器确认，请让我操作。安装后把「听万物」固定到工具栏，并告诉我如何开始使用。如果自动加载受系统或组织策略限制，请准备好经过校验的扩展目录，再只告诉我剩余的最少手动步骤。
```

> Agent 应该先确认目标浏览器，再执行安装；不需要你复制 PowerShell 命令。

<details>
<summary><strong>给 Agent 开发者：查看实际 PowerShell 命令与退出码</strong></summary>

<br>

适合有用户授权、能操作桌面的 Agent。脚本会校验安装包，放入本机固定目录，再通过浏览器自己的扩展管理页加载；不需要管理员权限。

**Edge**

```powershell
$p = Join-Path $env:TEMP 'ting-wanwu-v1.3.0.ps1'; Invoke-WebRequest -UseBasicParsing -ErrorAction Stop 'https://raw.githubusercontent.com/littlewindy123/ting-wanwu/v1.3.0/install.ps1' -OutFile $p; & $p -Browser Edge
```

**Chrome**

```powershell
$p = Join-Path $env:TEMP 'ting-wanwu-v1.3.0.ps1'; Invoke-WebRequest -UseBasicParsing -ErrorAction Stop 'https://raw.githubusercontent.com/littlewindy123/ting-wanwu/v1.3.0/install.ps1' -OutFile $p; & $p -Browser Chrome
```

没有交互桌面的 Agent 可以追加 `-PrepareOnly`，再把脚本输出的扩展目录交给用户加载。指定浏览器配置可追加 `-ProfileDirectory 'Profile 1'`。

- 退出码 `0`：扩展已出现在管理页，或 `-PrepareOnly` 已准备好文件
- 退出码 `2`：文件已准备好，但受浏览器状态或组织策略影响，需要按终端提示手动加载
- 重复运行不会重复安装，也不会覆盖内容不同的现有目录

</details>

## 隐私与权限

<details>
<summary>听万物会读取什么？数据保存在哪里？</summary>

<br>

- 插件读取抖音和 B 站页面上的搜索结果、媒体状态和互动数字，并控制网页播放器。
- 搜索关键词会发送给你选择的平台；插件没有独立后端，也不上传播放记录。
- 搜索历史、音量、倍速和续听记录保存在浏览器的扩展本地存储中。
- 搜索沿用当前浏览器的登录状态。网页没有提供的数据会显示为 `—`。
- 完整站点访问范围可在 [`manifest.json`](extension/manifest.json) 中查看。

</details>

## 开发

<details>
<summary>本地加载源码</summary>

<br>

克隆仓库后，直接把 [`extension/`](extension/) 作为已解压扩展加载。项目不需要 Node.js、构建工具或 API 密钥。修改文件后，在扩展管理页点击「重新加载」。

| 文件 | 用途 |
| :--- | :--- |
| `extension/panel.html`、`panel.css`、`panel.js` | 弹窗、侧栏和播放控件 |
| `extension/worker.js` | 后台命令、队列与续听记录 |
| `extension/douyin.js` | 抖音和 B 站的网页读取与媒体控制 |
| `extension/queue.js` | 队列数据及视频地址处理 |

</details>

## 许可证

[MIT](LICENSE) © 2026 littlewindy123

听万物是独立的第三方浏览器扩展，与抖音、哔哩哔哩没有官方关联。
