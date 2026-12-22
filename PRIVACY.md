# Drak 暗色模式隐私政策

最后更新：2026-11-22

Drak 暗色模式（下称“本扩展”）是一个把网页重新配色为暗色的浏览器扩展，也提供可选的网页翻译功能。

## 我们不收集任何数据

本扩展没有服务器，不收集、不出售你的个人信息、浏览记录或网页内容。本扩展不含统计、广告或跟踪代码，也不加载远程代码。唯一会把内容发出设备的是你主动使用的网页翻译，见下一节；你在 GitHub 上点“⚡ 加速”下载时，下载地址会经过你选的加速节点，见“GitHub 加速下载”一节；另外非商店安装的版本会向 GitHub 查询有没有新版本，见“检查更新”一节。

## 网页翻译

只有在你点击“翻译此页面”、按快捷键、使用右键菜单，或把某个网站加入“总是翻译”之后，本扩展才会翻译该页面。翻译时：

输入框翻译只在你在输入框里连按三次空格时，把这个输入框里你自己写的内容发给翻译服务（密码框除外）。YouTube 双语字幕只在你打开开关后，把播放器当前显示的字幕文字发给翻译服务。

划词翻译只在你选中文字后点开“译”图标（或设置成松开鼠标即翻译、或用右键“翻译选中的文字”）时，把选中的这段文字发给同一个翻译服务。

- **发送什么**：当前页面上可见区域附近需要翻译的文字（含链接、加粗等格式标记），以及目标语言。不发送网址、Cookie、表单输入框和可编辑区域里的内容。
- **发给谁**：只发给你在设置里选择的翻译服务：Google 翻译（`translate.googleapis.com`，默认）、微软翻译（`edge.microsoft.com`、`api-edge.cognitive.microsofttranslator.com`）、DeepL（`api.deepl.com` / `api-free.deepl.com`），或你自己填写的 AI 大模型接口地址。默认引擎不可用时，可能自动改用 Google 或微软中的另一个（可在设置里关闭）。这些服务按各自的隐私政策处理收到的文字。
- **密钥**：你填写的 DeepL 或 AI 大模型 API 密钥只保存在本机的 `chrome.storage.local`，只在请求对应服务时发送给该服务。
- **缓存**：译文缓存在扩展自己的本地数据库里（见下面“翻译缓存”），不发送到任何地方。
- **悬停翻译段落**：鼠标停在一段文字上按下修饰键（默认 Ctrl）时，只把这一段的文字发给你选的翻译服务，和划词翻译一样。

不使用翻译功能时，本扩展不会向任何翻译服务发送任何内容。

## GitHub 加速下载

在 github.com 上，本扩展会在源码 ZIP、Release 附件、Raw 文件和 clone 地址旁加一个“⚡ 加速”按钮（也可以在设置里改成直接替换原下载链接，或整个关闭）。

- **什么时候发请求**：只在你点“⚡ 加速”、“复制加速 clone 地址”或在设置页点“测速”时。只是打开 GitHub 页面不会访问任何节点。
- **发送什么**：你要下载的那个文件的公开 GitHub 地址（例如 `https://github.com/owner/repo/releases/download/v1.0/app.zip`）拼在节点地址后面，由浏览器直接去下载。不发送 GitHub 的 Cookie、登录状态或任何设置；带 `token` 等查询参数的链接不加速；私有仓库默认不显示加速按钮。开启“节点不可用时自动回退”时，点击前会先向节点地址发一个不带内容的 HEAD 请求，判断它是否在线。测速时经每个节点下载一个公开的小文件（GitHub 上 `github/gitignore` 仓库的 README）并记录耗时，结果只存在本机。
- **发给谁**：你在设置里选的节点。默认是 `v6.gh-proxy.org`，内置可选 `gh-proxy.org`、`cdn.gh-proxy.org`、`edgeone.gh-proxy.org`，也可以填自建的地址。这些节点由第三方运营，按它们自己的政策处理请求；它们能看到你下载了哪个文件，并负责转发文件内容。下载可执行文件后，建议对照 Release 页面上的 sha256 校验。

## 检查更新

不是从应用商店安装的版本（例如解压安装），每天会、以及你点“检查更新”时，向 GitHub 的公开接口（`api.github.com`）请求一次本项目的发布列表，用来判断有没有新版本、显示改动说明。这个请求不带任何你的设置、浏览记录或网页内容；GitHub 能看到的只有普通网络请求都有的 IP 地址等信息。点“下载”时会在新标签页打开 GitHub 上的安装包地址。从应用商店安装的版本不包含这个功能，不会访问 GitHub，由浏览器向商店检查更新。

## 资源嗅探

资源嗅探默认关闭。开启后，也只有在你点了页面右侧的“嗅探”按钮（或弹窗里的“开始嗅探”）的标签页上，本扩展才会查看该标签页发出的网络请求的地址、类型和大小，用来列出可下载的视频和音频。这个列表只保存在浏览器的会话存储里，停止嗅探或关闭标签页即清空，不会上传。

你点“下载”时，本扩展只向媒体原本所在的服务器请求文件（必要时带上原页面地址作为 Referer，并带上你在该网站的登录状态，和网页播放时一样），在本机合并后保存到下载文件夹。本扩展不支持也不会尝试下载 DRM 加密的内容。

在 B 站视频页面点了“嗅探”后，本扩展会在该页面里调用 B 站自己的接口（视频信息、播放地址、字幕列表）来列出清晰度，请求和网页播放器发出的一样，带的是你在 B 站的登录状态；拿到的信息只用来显示和下载，不保存、不上传。大会员专享、付费和加密的内容不会下载。

“边播边录”只在 GitHub 上发布的完整版里有（应用商店版没有）。你点“开始录制”后，本扩展会在该网站的页面里放一段脚本，复制播放器加载的音视频数据；数据只保存在这个标签页的内存里，停止后在本机合成文件保存到下载文件夹，不经过任何服务器。录完或关闭页面后脚本即撤掉。加密（DRM）内容一检测到就停止。

## 本扩展在你的设备上处理什么

为了给网页重新配色，本扩展需要在你的浏览器里读取并改写页面的样式。所有处理都在本机完成：

- **网页样式和图片**：读取页面的 CSS 和图片的颜色信息来计算暗色配色。个别跨域的样式表或图片无法在页面内直接读取时，扩展会在浏览器内再向它原本的地址请求一次。这个请求只发给该资源原来的服务器，结果只在本机用于配色，不会发给其他任何地方。
- **设置**：全局开关、各网站的模式、亮度与对比度、你写的站点规则、翻译设置、阅读增强设置（字体、滤镜、阅读模式偏好、按网站的屏蔽规则和自定义 CSS，全部在本地处理）、Markdown 文件设置，保存在浏览器本地存储（`chrome.storage.local`）。
- **Markdown 文件**：在浏览器里打开 .md 文件时，扩展在本机把它渲染成排版好的页面。你编辑后还没保存的内容会作为草稿暂存在本地存储里（最多保留最近 30 份，保存或丢弃后删除）；保存时只写入你在浏览器文件对话框里选择的文件。文件内容不会发送到任何地方。
- **跨设备同步（默认关闭）**：你在设置页打开后，上面这些设置（不含翻译服务的密钥）会存进浏览器账号自带的同步存储（`chrome.storage.sync`），由浏览器同步到你登录同一账号的其他电脑。数据只经过浏览器厂商的同步服务，不经过本扩展的任何服务器。关掉后不再上传。
- **截图**：截图在本机完成（浏览器的“截取可见区域”接口，整页截图时自动滚动页面再拼接），结果存在扩展自己的本地数据库里，只保留最近 5 张，不上传。
- **二维码**：生成二维码在本机完成。右键“识别图中二维码”时，扩展在浏览器内向图片原来的地址再取一次图片（取不到时截取当前可见区域），在本机识别，结果只显示在页面上。
- **存为 Markdown**：正文在本机转换，转好的内容临时放在浏览器会话存储里（关闭浏览器即清除），保存时只写入你在文件对话框里选的位置或下载文件夹。
- **样式缓存**：为了避免页面打开时闪白，扩展会把每个网站算好的暗色样式、以及“这个网站自带暗色”之类的判断结果缓存在扩展自己的本地存储里（不写进网站的存储），可以在设置页清除。
- **翻译缓存**：翻过的段落和译文缓存在扩展自己的本地数据库里，回到翻过的页面不用重新请求；只存原文和译文，不存网址，超过 30 天没用到的自动删除，可以在设置页清除。
- **网站的主题 Cookie**：少数网站（例如知乎）用 Cookie 来决定是否显示自带的暗色主题。在这些网站上，扩展可能会写入该网站自己的主题 Cookie 来切换到它的原生暗色；关闭后会恢复为原来的值。扩展不会读取或传出其他 Cookie。

除翻译时发给所选翻译服务的文字外，以上数据都只留在你的设备上。卸载扩展时，浏览器会一并删除扩展的本地数据。

## 权限说明

- **读取和更改所有网站上的数据**：暗色模式需要在你访问的每个网页上运行，才能改写它的颜色。
- **存储（storage、unlimitedStorage）**：保存设置和样式缓存。
- **脚本（scripting）**：按你的设置把配色脚本注入网页，并在你关闭某个网站时不再注入。
- **定时器（alarms）**：在你设定的时间段自动开关暗色模式。
- **右键菜单（contextMenus）**：在页面右键菜单里加入“翻译此页面 / 显示原文”。
- GitHub 加速下载没有新增权限：按钮只在 github.com 上显示，探测和测速使用已有的网站访问权限。
- **网络请求（webRequest）**：资源嗅探时，只在你点了“嗅探”的标签页上查看媒体请求的类型和大小；不拦截、不修改。
- **离屏文档（offscreen）**：资源嗅探下载时，在后台合并视频分片。
- **修改请求头（declarativeNetRequestWithHostAccess）**：资源嗅探下载分片时补上原页面的 Referer，只作用于扩展自己发出的请求。
- **管理下载内容（downloads，可选）**：资源嗅探把文件保存到下载文件夹；开启资源嗅探时才会申请。

## 变更

如果以后的版本增加了其他会把数据发送到设备之外的功能，我们会先更新本政策和商店页面上的数据披露，再发布该版本。

## 联系方式

有问题请在 GitHub 提 issue：<https://github.com/fixcode-h/DarkWeb/issues>

---

# Privacy Policy for Drak Dark Mode

Last updated: 2026-11-22

Drak Dark Mode ("the extension") recolors web pages into a dark theme and offers optional page translation.

**The extension does not collect or sell any personal data, browsing history or page content.** It has no backend server, contains no analytics, advertising or tracking code, and loads no remote code. The only content that leaves your device is page text you explicitly ask to translate.

**Page translation** runs only when you click "Translate this page", use the shortcut or context menu, or add a site to "Always translate". The visible text near the viewport (with link and emphasis markup) and the target language are sent only to the translation service you select: Google Translate (`translate.googleapis.com`, default), Microsoft Translator (`edge.microsoft.com`, `api-edge.cognitive.microsofttranslator.com`), DeepL (`api.deepl.com` / `api-free.deepl.com`), or an AI model endpoint you configure. If the selected engine fails, the other of Google or Microsoft may be used as a fallback (can be turned off). URLs, cookies, form inputs and editable areas are not sent. API keys you enter are stored only in `chrome.storage.local` and sent only to the matching service. Translations are cached in memory only.

**GitHub download acceleration**: on github.com the extension adds a "⚡ 加速" (accelerate) button next to source ZIPs, release assets, raw files and the clone URL (it can instead rewrite the original links, or be turned off). Only when you click it, copy the accelerated clone URL, or run a speed test in settings, the public GitHub URL of that file is prefixed with the node you chose (default `v6.gh-proxy.org`; also `gh-proxy.org`, `cdn.gh-proxy.org`, `edgeone.gh-proxy.org`, or your own) and downloaded through it. No GitHub cookies, login state or settings are sent; links carrying query parameters such as `token` are never accelerated, and private repositories are skipped by default. With fallback enabled, a HEAD request is sent to the node before downloading to check that it is online. These nodes are run by third parties, can see which file you download and relay its content; verify executables against the sha256 shown on the release page.

Everything is processed locally in your browser:

- **Page styles and images** are read to compute dark colors. When a cross-origin stylesheet or image cannot be read from the page, the extension requests it again from its original URL inside the browser. The request goes only to that resource's original server, and the result is used only on your device.
- **Settings** (global switch, per-site mode, brightness, contrast, your custom site rules, translation settings, Markdown file settings) are stored in `chrome.storage.local`.
- **Markdown files** you open in the browser are rendered locally. Unsaved edits are kept as local drafts (at most the 30 most recent, deleted when saved or discarded); saving writes only to the file you pick in the browser's file dialog. File contents are never sent anywhere.
- **A style cache** per site is stored locally to avoid a white flash on page load. You can clear it on the options page.
- **Site theme cookies**: on a few sites that select their built-in dark theme by cookie (for example zhihu.com), the extension may set that site's own theme cookie and restores the original value when turned off. It does not read or transmit any other cookie.

Permissions: access to all websites is needed so dark mode can run on every page you visit; `storage` and `unlimitedStorage` hold settings and the style cache; `scripting` injects the recoloring script according to your settings; `alarms` switches dark mode on and off on the schedule you set; `contextMenus` adds "Translate this page / Show original" to the page context menu; `webRequest`, `offscreen`, `declarativeNetRequestWithHostAccess` and the optional `downloads` permission are used only by the media sniffer (off by default). The sniffer looks at request types and sizes only in a tab where you clicked "Sniff", keeps the list in session storage until the tab closes, and downloads files only from the server they came from. It never downloads DRM-protected content.

If a future version adds another feature that sends data off your device, this policy and the store listing's data disclosure will be updated before that version is released.

Contact: <https://github.com/fixcode-h/DarkWeb/issues>
