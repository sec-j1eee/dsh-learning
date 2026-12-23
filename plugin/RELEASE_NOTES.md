# 学习板块 1.2.0

## 1.3.4

修「速刷卡片正反面都只显示答案、没有题目」。

- **原因**：`type:"cloze"` 的卡片只能识别 `cloze` 字段里的 Anki 标记 `{{c1::答案}}`；
  但「出卡」提示词与教学规范只说了字段名，没写格式，老师和后台生成器就把纯答案（如 `"r + 1"`、`"1"`）写进了 `cloze`。
  渲染时没有标记 → 整段文字当成题干 → 正面显示答案，背面也显示同一段答案。排查到共 33 张：
  「算法设计与分析 · 刷题」31 张全部、"算法设计与分析" 2 张；其余课程是 basic 卡不受影响；
- **渲染兜底**：`cloze` 里没有 `{{cN::…}}` 标记的卡不再走挖空渲染，退回普通双面卡（正面 `front` 的题干，背面 `back` 的答案与解析）；
  带标记的 cloze 卡照旧渲染为挖空。现有 33 张卡无需改数据即可正常显示；
- **提示词**：后台出卡提示词（`generationPrompt`）与 `base.md` 速刷卡片规范都写明 `cloze` 必须写 `{{c1::答案}}` 完整句，
  不要把纯答案写进 `cloze`；不想写标记就用 `basic` 卡；
- 同时并入 12-21 留在本地/仓库未提交的改动：开场/复习提示词改为以课程补充设定为准、走查注释栏默认 440px、当前讲解行高亮；
  单元测试 27 项通过；
- 版本 `1.3.4`。

## 1.3.3

继续修 0.3 的接口迁移，这次是「开新会话失败」和「模型列表不可用」两条。

- **不能在浏览器里创建会话**：`agents` 是宿主服务，客户端直接读 `ctx.agents` 会抛
  `cannot get property "agents" without inject`。改为 Host 新增 `POST /classroom/create`，
  由宿主 `ctx.get("agents").create({ meta: { cwd, agentPreset } })` 创建，句柄存在宿主 Map 里，
  关闭课堂时 `POST /classroom/release` 释放；客户端只在老版本上回退到 `ctx.sessions.create`；
- **模型目录搬家**：0.3 的 `sessionController.modelCatalog()` 已删除，模特目录改由 llm 服务提供
  （`listProviders` / `listModels` / `resolveModelInfo`）。Host 新增 `readModelCatalog(ctx)`，
  `/models` 与 `/select-model` 都改用它，0.2 仍回退到 controller 方法；
- `ensureWorkspace` 在 `ctx.workspaces.create` 不存在时不再报错（0.3 用 cwd 直接建会话）；
- 新增 5 条 Host 路由的实测：`/models`、`/classroom/create`、`/prompt`、`/select-model`、`/classroom/release`
  用模拟的 0.3 服务跑通，返回与调用顺序都正确；
- 版本 `1.3.3`。

## 1.3.2

- 修 0.3 下新建课堂的两处问题：
  - `agents.create` 返回的 Session 暴露的是 `id` 而不是 `sessionId`，之前取到 `undefined`，
    于是 `openSession(undefined)` 没导航，页面停在 DSH 的新会话首页（选着工作区与「学习模式」）；
    现在两种字段都认，并把 Session 包成引用需要的形状（`id` / `sessionId` / `projections` / `prompt`）；
  - 开场指令与交卷代发消息在 0.3 上原来走 `session.prompt`（已移除）。Host 新增 `POST /prompt`，
    通过 `sessionController.prompt({ requestId, sessionId, mode: "queue", content })` 发送；
    客户端在 `session.prompt` 不存在时改走这个路由，旧版本仍走原路径。
- 版本 `1.3.2`。

## 1.3.1

- 学习模式预设适配 DSH 0.3：`@deepseek-ai/dsh-tool-office` 已在 0.2.3-alpha.2 改名为 `@deepseek-ai/dsh-tool-document`
  （行 id 也从 `tool-office` 改为 `tool-document`），否则开新会话时报
  `agent-preset/invalid: tool-office: never started`；
- 预设里其余 29 个 `@deepseek-ai/*` 插件逐一核对过，0.3.0-rc.2 里都存在；
- 预设版本 1.1.0 → 1.1.1；
- 版本 `1.3.1`。
## 1.3.0

适配 DSH 0.3（`0.3.0-rc.2`）。这次是**必须升级**的版本：0.3 的兼容检查会直接拒绝旧声明。

- `engines.dsh` 从 `^0.2.3-alpha.2` 放宽到 `>=0.2.3-alpha.2 <0.4.0-0`，两个大版本共用一个代码库；
- 0.3 移除了 `SessionStore.create` / `SessionStore.retain`（见升级指南 session-construction-data、
  session-data-package），插件原来靠它们创建和挂载课堂会话。现在改为**能力探测**：
  - 有旧接口：行为与之前完全一致；
  - 只有新接口：新建课堂改用 `ctx.agents.create({ meta: { cwd, agentPreset } })`，把返回的 agent
    句柄包成会话引用（`binding.session` + `release()`），其余流程不变；
  - 两者都没有：给出明确提示，而不是抛异常；
- 原生课堂里「交卷」「修复为卡片」这类**由插件代发消息**的动作，在缺少 `retain` 的版本上会提示
  “当前 DSH 版本不支持插件代发消息，请在输入框直接作答”，答案草稿仍然保存；
- 其余功能（课程、档案、笔记、资料、测验、图片、工具）不依赖被移除的接口，直接可用；
- 单测 27 项通过。

## 1.2.36

- 收回 1.2.35 里我加的那段 `@media (max-width:1100px)`：它和文件里**已有**的窄屏规则打架，
  把主区从 grid 强行改成 flex，四个评分按钮失去高度、塌成 2px 的细线；
- 真正的原因：窄屏下评分栏从「160px 一列」变成横排时，按钮仍是 `height:100%`，而父级高度是 auto，
  于是塌陷。现在窄屏下把评分栏改成一行、按钮固定 44px 高；
- 保留的只有一条安全的：`.dsh-lb-flash-stage{overflow:auto}` —— 窗口矮时舞台内滚动，内容不再被裁掉；
- 实测：1024×814 下按钮 134×44（横排四个），1440×900 下仍是 160×92 的竖排；
- 版本 `1.2.36`。

## 1.2.35

- 速刷卡在小窗口里不再被裁掉：`stage` 改成可滚动容器，卡片、翻面按钮、撤销/删除和评分按钮
  都能滚到，不会压在页面底边上；
- 窗口矮（≤880px）时卡片高度收到 `min(300px, 40vh)`，不再用固定的 46vh 撑出画面；
- 窗口窄（≤1100px）时主区改成竖排：卡片在上、四个评分按钮在下一行，不再是「卡片 560 + 评分 160」
  硬挤在一行；
- 这三条规则追加在样式表**最末尾**，覆盖前面同名的旧规则（该文件前面有大量重复选择器）；
- 版本 `1.2.35`。

## 1.2.34

- 图的上限提高：svg 8 KB → **32 KB**，html 20 KB → **64 KB**。一张 4×4 矩阵图（每格一个 `rect`+`text`）
  实测 9.8 KB，原来直接被判超限、退回源码显示；
- 超限时不再默默显示源码：代码块下面补一行说明「这张图 9.8 KB，超过 8 KB 上限…」，
  读者不用猜为什么没渲染；
- `base.md` 与 `teaching-visual/SKILL.md` 同步上限，并写明压缩写法（填充/描边放父级 `<g>`、重复图形用 `<use>`）；
- 测试：10 KB 的 SVG 必须解析成功、超限的必须拒绝；
- 版本 `1.2.34`。

## 1.2.33

- 窄窗口下首页改成**单一滚动容器**：`main` 和 `aside` 不再各自 `overflow:auto`，页面只滚一次，
  课程列表和概览不会再叠在一起；
- 堆叠时两列都 `align-items:stretch` + `width:100%`：概览原来因为 `align-self:start` 缩成内容宽度，
  现在与课程列同宽；
- 窄窗口下课程卡高度 140 → 92px，不再是一排排空洞的大条；
- Playwright 用例补一条断言：堆叠后概览宽度必须与主列一致；
- 版本 `1.2.33`。

## 1.2.32

- 首页窄窗口不再丢掉「学习概览」：原来 `@media (max-width:1180px)` 直接把右侧栏 `display:none`，
  现在改成**单列堆叠**，概览排到课程列表下面；
- 顺带修掉一个真实的横向溢出：`.dsh-lb-home-body` 是 `width:100%` + `padding:0 24px` 且没有 `border-box`，
  页面比视口宽 48px，右侧内容被推出屏幕——这就是「看不见右边」的另一半原因；
- 新增 Playwright 用例：1000px 宽下概览必须可见、排在主列之下、且页面无横向滚动；
- 版本 `1.2.32`。

## 1.2.31

- 检查点的输入框改成**非受控**：填空和简答不再把每个字符写进 React state，因此打字**不触发整张卡片重渲染**
  （原来每敲一个字都会重跑题干/选项的行内解析和所有公式组件）；
- 答案存在 ref 里，草稿写入**防抖 250ms**，卸载前补写一次；提交、清空仍按原逻辑工作，
  清空会重建输入框并把默认值置空；
- 慢按键埋点保留：单次输入处理超过 30ms 仍会记一条 `quiz-keystroke`；
- 新增测试：简答必须是 textarea + defaultValue 且没有 value，填空同理；
- 版本 `1.2.31`。

## 1.2.30

- 图里的公式有**真正的上下标**了：`$x^{\Phi(n)} 不再摊成 `x^Φ(n)`，而是转成 SVG 的
  `<tspan baseline-shift="super" font-size="70%">`，下标同理；`\equiv` → ≡、`\Rightarrow` → ⇒、
  `\pmod n` → (mod n)、`\sqrt{}` 与 `\frac{}{}` 一并处理；
- 只改写**标签之间**的文字：属性里的 `$... 原样保留；已有的 `&lt;` 不会被二次转义成 `&amp;lt;`；
- 新增测试覆盖上标、下标、`\pmod`、实体、属性不动；
- 版本 `1.2.30`。

## 1.2.29

- 关闭课堂时不再 `await reference.ready`：只有**还要发东西**（新建会话、带附件开场）才等会话加载，
  继续已有课堂时只拿会话 id，加载交给原生视图。`client-trace.log` 里这一步原来占 1.1–4.6 秒，
  是 `workspace` 之后剩下的大头；
- 没有 binding 时跳过"模型选择"镜像（那只是我们页面上的提示，原生视图自己有）；
- 版本 `1.2.29`。

## 1.2.28

- 检查点打字卡顿：每次按键的草稿写入原来都会**遍历整个 localStorage**（`length` + `key(i)`）来淘汰旧草稿，
  现在改为**每 25 次写入才扫一次**，单次写入回到 O(1)；
- 新增慢按键埋点：某次按键的处理超过 30ms 就记一条 `quiz-keystroke` 到
  `client-trace.log`（含耗时、槽位、草稿数、storage 键数，最多每秒一条），用来判断卡顿是否在插件这一侧；
- 新增测试：连续 10 次写入不得触发一次 storage 枚举；
- 版本 `1.2.28`。

## 1.2.27

- 1.2.26 的纯文本兜底把**原始源码**（含 ` 与反斜杠）显示了出来，修成拍平后的
  Unicode 形式：`$\alpha^{____} → `α^____`；
- 测试同时断言渲染出来的文本，而不只看标记位；
- 版本 `1.2.27`。

## 1.2.26

- 公式里带填空下划线时不再变红：`$\alpha^{____} 里的 `_` 在 TeX 里是上下标，
  KaTeX 解析失败会把整段原样刷成红色。现在**含两个以上连续下划线的公式走纯文本路径**，
  显示成 `α^____`，颜色正常；
- `base.md` 补一条：填空的 `____` 不要写进 `$...，把空格放在公式外；
- 新增测试：带空格的公式走 plain 路径、普通公式仍走 KaTeX；
- 版本 `1.2.26`。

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
