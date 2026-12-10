# 学习板块 1.2.0

## 1.2.25

- 进课堂不再调用 `workspaces.create`：只有**新建会话**才需要工作区 id，继续已有课堂直接跳过。
  `client-trace.log` 里这一步实测 0.5–7.3 秒；
- `unarchiveSession` 改为后台执行，不再排在交接链里（实测 0.4–1.6 秒）；
- 现在的打开耗时（同一台机器实测）：`view` **6–28 ms**，之后的工作全部在后台继续；
- 版本 `1.2.25`。

## 1.2.24

- 检查点的**填写内容会缓存**：切到别的工作区、再点回课堂，选择题、填空、简答都还在，不用重填。
  每个 quiz 一条 localStorage（键 = 会话 id + 题干哈希），已提交的卡片回来时仍显示为已提交；
- 点「清空」或提交成功时删除该条缓存；缓存上限 60 条，超出自动淘汰最旧的；
- 三个入口都接上了：原生课堂的 quiz 围栏、学习板块自己的 quiz、以及「修复为卡片」弹窗；
- 新增测试：键稳定且按作用域区分、写入/读回、提交态保留、清空后不留空条目；
- 版本 `1.2.24`。

## 1.2.23

- 进课堂不再等一串宿主往返：**只要知道 Session id 就先切到原生视图**，之后再做 retain / 解除归档 /
  写档案 / 设模型 / 发开场指令，最后不再重复切一次；
- 新增 `POST /client-trace`：客户端把一次「打开课堂」的分段耗时（view / workspace / session /
  unarchive / model / prompt / total）追加到 `$DSH_HOME/data/learning-board/client-trace.log`，
  文件上限 300 行，用于定位慢在哪一步；
- 版本 `1.2.23`。

## 1.2.22

- 图形卡片不再固定高度：生成文档时先量一次 `svg.getBBox()`，把 viewBox 的**下边界收到实际画到的位置**
  （只改 `y` 和 `height`，`x`/`width` 不动，所以横向缩放和字号完全不变），卡片高度随之贴合画面；
- 实测：一个 `viewBox="0 0 760 460"` 但只画到 y≈220 的图，卡片从 **605px** 降到 **275px**；
- 内容撑满 viewBox 的图不受影响（算出高度不小于原值就跳过）；
- 新增测试：文档必须测量、必须只重写 y/height、必须继续上报高度；
- 版本 `1.2.22`。

## 1.2.21

- 修掉「SVG 图里的公式不渲染」：图形在**独立沙箱文档**里渲染，那里没有 KaTeX，`$... 只能原样露出。
  现在生成图形文档时会把图内的 `$… / `\(…\)` **拍平成 Unicode 纯文本**：
  `\to` → →、`\le` → ≤、`\sqrt{2}` → √(2)、`\text{…}` 去壳、`{ }` 去掉，图外正文照旧渲染真公式；
- `teaching-visual` 的 `references/svg.md` 与 `base.md` 都补了一条硬规则：**图里不写 `$...**，
  坐标/区间/变量直接写 Unicode，完整公式放到图下方正文；
- 新增测试：图内不得残留 ` 与反斜杠，图外 `$r+1 仍是 MathSpan；
- 版本 `1.2.21`。

## 1.2.20

- 修掉「quiz 卡片里的公式不渲染」：填空题干里的 `____` 被当成 Markdown 斜体标记，
  从最后一个下划线开始吞掉后面的文字，连 `$... 也被一起包进 `<em>`，公式因此退化成原始代码。
  现在**连续两个及以上的下划线一律按字面量处理**，斜体仍然只认孤立的下划线；
- 新增回归测试：用真实的 5.10 圆排列题干断言「三个空格保持原样 + 两段公式正确切出」，
  并确认 `_斜体_` 与 `**粗体**` 没有被改坏；
- 版本 `1.2.20`。

## 1.2.19

- 删掉内嵌的「学习板块课堂页」——原生会话已经是唯一的课堂界面，这个页面只会在交接期闪一下，
  还带着一条常驻大纲；
- 删除内容：`ClassroomPage` / `ClassroomComposer` / `ClassroomOutline` / `ClassroomMessage` /
  `ClassroomMessageList` / `ClassroomTrace`，以及 `deriveMessages`（自己再推导一遍消息）、`deriveOutline`、
  `scrollToHeading`、`sendClassroom` / `stopClassroom`；
- 进入课堂不再**预加载整段历史**（原来 `loadOlder()` 最多循环 40 次并逐事件推导消息，随后原生会话还要再加载一遍）。
  这就是进课堂卡顿的来源之一，现在只做：建/复用会话 → 写档案 → 设模型 → 发开场指令 → 打开原生会话；
- 错误状态保留一个极简提示（重试 / 返回），不再拉起整页聊天；
- 清掉随之失效的 22 条 CSS 规则和 27 个中英文案键；
- `client.js` 从 775 KB 降到 729 KB；
- 版本 `1.2.19`。

## 1.2.18

- 图形的 iframe 文档改为**真正要显示时才生成**：原来即使卡片还在视口外，也会读一次宿主调色板
  （强制样式计算）并拼出整份文档，历史里每张图都要付一次这个成本；
- 版本 `1.2.18`。

## 1.2.17

- 讲解栏与分隔线之间留出 23px 间距（原来只有 8px，字贴着线）；
- 分隔条左右外边距收到 7px，讲解列左内边距 24px，两者相加才是真正的视觉间距；
- 版本 `1.2.17`。

## 1.2.16

- walkthrough 的讲解栏可以**拖动调宽**：代码列与讲解列之间有一条竖线，按住左右拖即可，
  范围 240–640px，松手后宽度写进 localStorage，下次打开沿用；
- 键盘也能调：聚焦分隔线后 ←/→ 微调 16px，按住 Shift 一次 48px（可读屏、可不用鼠标）；
- 宽度存在 CSS 变量 `--walk-note` 上，拖动时只改样式不触发 React 重渲染，长代码块逐行高亮不会跟着重算；
- 行号列补回 12px 间距（重排列宽后行号曾贴住代码），分隔线不透明度提到 0.75；
- 新增单测：宽度夹取（240/640/非法值/小数）、每行都带分隔线；
- 版本 `1.2.16`。

## 1.2.15

- 课堂里的图形改成**懒加载**：滚动到附近才真正挂 iframe，离得远只显示占位块（点一下也能立刻加载）。
  一节课的历史里可能堆着几十张图，每张都要解析一份文档并跑脚本，进课堂/退出课堂时会连续卡几秒；
- 右上角课堂工具条不再订阅整个聊天状态：只在打开大纲弹窗时才读聊天内容，避免每个流式 token 都重渲染；
- 消息修复按钮（裸 quiz 修复）改成按需要取文本并共用一份索引，长会话里不再每条消息各扫一遍全部节点；
- 新增 i18n 文案「点击显示图形 / Show figure」；
- 测试随实现更新：占位状态、iframe 沙箱契约分别断言；
- 版本 `1.2.15`。

## 1.2.14

- 内置老师目录里「二外」从只指日语改成通用语种轨道：`persona-japanese` → `persona-language`，
  说明改成「日语 / 法语 / 德语 / 西班牙语 / 俄语 / 韩语…：学哪门由课程决定」；
- 只影响新档案的初始目录与旧档案迁移的兜底；已有 `roster.json` 里的老师不受影响（不会被改名或清空）；
- 版本 `1.2.14`。

## 1.2.13

- 伪代码围栏有了配色：注册 `pseudo` / `algorithm` 两个围栏层，用 walkthrough 同一套分词器着色；
  流式输出时仍显示宿主的代码块，避免两种形态来回跳；
- 插件自己的 Markdown 预览（笔记、资料）里的 `pseudo` / `algorithm` 代码块同样着色；
- walkthrough 的代码列与讲解列之间加了分隔线和 14px 内边距，长行被裁切时不再和讲解文字贴在一起；
- 讲解列最小宽度从 300px 降到 280px，给代码列多留一点横向空间；
- `base.md` 与 `ARCHIVE_PROTOCOL` 补两条格式要求：代码围栏必须带语言名（伪代码用 `pseudo`）；
  `walkthrough` 的 `code` 一行一条语句，不要把 `if (…) { a; b; }` 压成一行；
- 版本 `1.2.13`。

## 1.2.12

- walkthrough 的代码列加上轻量语法高亮：注释、字符串、数字、关键字、函数调用、运算符分别着色，
  普通标识符保持原色（不把每一行都涂成花花绿绿）；
- 覆盖 C 系与伪代码（`←`、`≤`、`≠` 这类也算运算符），Python 系按 `#` 认注释；
- 颜色走两套值：浅色主题与深色主题各一组，靠 `body[data-ds-dark-theme]` 切换，
  且都比正文淡一档，只做引导不抢注意力；
- 窄屏降级版（`<pre>` + 笔记列表）复用同一套着色；
- 新增单测：关键字/注释/字符串/数字/运算符/函数调用分类，以及"字符串里的 `//` 不当注释"；
- 版本 `1.2.12`。

## 1.2.11

- 修 `--accent` 取色：原来映射到 `--dsw-alias-brand-primary`，而它在 DSH 调色板里是**中性墨色**
  （浅色 #0f1115 / 深色 #f9fafb），所以"高亮"画出来是白色，和老师写的"蓝色那段"对不上；
  改映射到 `--dsw-alias-state-business-primary`（浅色 #4176E6 / 深色 #7AAAFF，真正的蓝）；
- `--line` 从 `border-l1`（4–6% 透明，深色下几乎看不见）改到 `border-l3`（12–16%）；
- 新增别名变量 `--text` / `--border` / `--bg` / `--primary`（以及 `--danger` / `--warn` / `--ok`），
  避免模型猜错变量名时静默回退到硬编码灰、导致图不跟主题；
- skill 侧：变量表列出每个变量的真实颜色；读图指令要求用结构词指代元素（"实线框那段"），
  不只用颜色；自检加两条（结构词、只用户文档列出的变量名）。

## 1.2.10

- `learning_read` 单次读取量收紧：`count` 默认 3 → **2**，上限 4 → **3**，文本块同规则；
  参数说明改成「默认 2，最多 3；内容密集时传 1」；
- `learning-mode/references/materials.md` 同步：相邻 1–2 页一轮讲，讲完再读下一页段；
- 测试补一条：`count: 99` 时返回不超过 3 块。

## 1.2.9

- `learning_record` 记录知识点：`pointIds` 改成宽松解析，档案里还没建的知识点按标题记进 `pointTitles`，不再整条报错；解析到的写进 `pointIds`，对不上的进 `unmatchedPoints` 返回给老师；
- `/evidence` 返回时按 `pointIds` 反查标题，老记录也能显示知识点；
- 进度页「老师记录」每行显示知识点（最多 3 个）；
- 系统提示的「最近证据」加「知识点：…」；
- `ARCHIVE_PROTOCOL` 第 7 条、base.md 第七节第 4 条要求讲解/批改时带 `pointIds`；
- 测试：`learning_record` 的未知知识点不报错、`pointTitles` 落盘、`/evidence` 反查、persona 证据行。

## 1.2.8

- 修正开场指令里过时的一句：原来要求「每个阶段结束输出《学习进度交接卡》，我会把它贴回「学习」页的笔记」，现在改为直接落盘学习档案（updates JSON + 章节笔记），并明确不要在回复里输出交接卡；
- `SEED_PERSONA`（新建课程的默认人设）同步去掉交接卡说法；
- 点课堂顶部「离开」时改为先刷新再回学习页，避免老师刚写的 updates / 笔记看不到；
- 新增单测：开场指令不得出现「贴回」，且要包含 updates JSON 与笔记；主线 / 复习 / 断点续讲三种分支都覆盖。

## 1.2.7

- 修主题取色：ui-theme 把调色板放在 `body` 上（`data-ds-dark-theme` 标记深色），之前读 `documentElement` 拿不到值，落到浅色兜底，所以深色主题下画出白底图；
- 卡片和 iframe 画布统一用 `--dsw-alias-bg-layer-1` 实色，跟聊天背景属于同一层，不再出现灰色玻璃块；
- 方框底色改用 `--dsw-alias-bg-layer-2`，与画布拉开一层；高亮底色从 16% 提到 22%，深色下能看出来；
- 高度上报增加 400ms 重试，并忽略小于 120px 的早期测量（避免渲染前把卡片压到 200px）；
- 新增单测：给 `body` 挂 `data-ds-dark-theme` + 调色板，断言生成的文档带 `color-scheme:dark`、`--fg`、`--canvas`、`--surface`；
- 教学可视化 skill 侧同步补版式预算（见 `skills/teaching-visual/references/svg.md` 第七节）。

## 1.2.6

- 新增 `visual` 围栏：把模型产出的 SVG 静态图 / HTML 动画渲染成沙箱 iframe，样式跟随主题，高度按内容自适应；
- 围栏正文是裸源码（不是 JSON），info string 取 `svg` / `html`，可带 `h=<px>`；
- 超限、外链、空内容、流式中一律退回普通代码块；完整 HTML 文档按固定高度渲染；
- 工具栏显示类型并提供「新窗口打开」；学习板块自己的 Markdown 预览（笔记/资料）也认这个围栏；
- 沙箱 `allow-scripts` 不给 `allow-same-origin`，模型产出的脚本碰不到 App 的 DOM 和存储；
- 测试：`parseVisual` / `buildVisualDoc` / 沙箱属性 / 流式降级，以及 Playwright 下的卡片与 iframe 布局。

## 1.2.5

- walkthrough 注释列从固定 240px 改为 300–480px 自适应并左移，减少折行。

## 1.2.4

- 修复 `learning_record` 的 answer 校验：忽略 `time-context` / `runtime-context` 等合成 user 消息，只认真实用户消息；
- 解决旧 quiz 卡片答题后反复报“answer 必须引用最近一条真实用户回答”的循环。

## 1.2.3

- 资料概述复用后台生成的模型选择；
- 模型选择本地持久化，两处共用。

## 1.2.2

- 测验页新增「删除测验」，只删除 quiz 文件，历史 attempt 保留。

## 1.2.1

- 移除首页「继续学习」大卡及其文案/CSS；
- 保留课程卡片、概览统计和最近会话。

## 内容与学习闭环

- `learning_read` 支持 Office（DOCX/PPTX/DOC/PPT），统一走 `officeKit.convertTo(txt)`；
- PDF 文本页返回页内 `paragraphs` 定位；
- PDF 空白/图页自动渲染 PNG，返回 `imagePath` 供 `read_image`；
- PDF 页码做 1–total 校验，`complete` 按真实 block 覆盖计算；
- 资料概述改为后台 job，可取消、可恢复，支持页码范围；
- 资料概述显示 coverage（已讲/总数/待补），资料版本变化时提示过期；
- 简答题支持「记为掌握 / 记为需巩固」，自评写入 attempt；
- 需巩固自评回写 weak/points。

## 界面

- Markdown 资料预览按标题、列表、代码、公式、表格渲染；
- 资料树根/目录默认最多 80 个文件，支持「显示更多」；
- 预览/概述使用 tablist/tab + aria-selected；
- 资料滚动区、当前文件、focus-visible、aria-label 补齐；
- coverage 的下一块可打开资料并带 location/page。

## 数据与可靠性

- `writeCoverage` 支持 expectedRev，冲突 409；
- `source-overviews.json` 上限 200；
- 旧 `generated/overview-*.json` 归档到 `legacy-overviews/`；
- `source-overview/save` 校验资料在课程根内，支持 rev；
- 生成 job 超过 15 分钟或 Host 重启标记 error；
- 概述 job localStorage 恢复。

## 工程

- `src/format.js` + `src/library-tree.js` + `scripts/build-client.mjs`：源文件拆分并生成单一 ModuleLoader bundle；
- `test:all` = Node + Playwright + native-check；
- CI 使用 Playwright chromium；
- Node 13 条、native 1 条、Playwright 2 条测试。

## 已知边界

- `client.js` 仍是单一运行时 bundle，本轮只抽出了 format 块；
- native-check 在 CI 无 DSH 工具入口时会跳过；
- 图页仍需模型调用 `read_image`；
- 没有真实登录态下的 DSH 页面级 E2E。
