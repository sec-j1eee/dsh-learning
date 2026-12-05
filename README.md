# DSH 学习板块 · Learning Board for DeepSeek Harness

把 DSH 变成一个**按章教学**的私人课程老师：老师在课堂页面里按知识单元讲解、出题批改、配图讲解，并把薄弱点、掌握度、卡片和笔记回写到你的学习档案。

> A study-mode plugin for DeepSeek Harness: chapter-based tutoring with in-page chat, KaTeX formulas, quiz cards, code walkthroughs, sandboxed SVG/animation visuals, and progress write-back.

## 截图

| 学习页（课程 / 进行中 / 掌握度） | 课堂（右侧大纲 + 检查点） | 练习卡片（单选 / 判断 / 填空 / 简答） |
|:--|:--|:--|
| ![page](docs/page.jpg) | ![classroom](docs/classroom.jpg) | ![quiz](docs/quiz.png) |

| 笔记预览（Markdown 渲染） | 侧栏入口 |
|:--|:--|
| ![notes](docs/notes.png) | ![sidebar](docs/sidebar.png) |

## 它解决什么问题

在通用对话里学一门课，会遇到三件事：

1. **一讲就是一大段**，没有分段、没有当堂检查；
2. **公式和代码没法排**，抽象结构只能靠想象；
3. **进度和错题留不下来**，下次得重新交代。

这个板块把这三件事拆开：**人设进系统提示**（不是用户消息，约束强）、**讲解在课堂页面**（1000px 阅读列、KaTeX、代码左右对照、图解）、**进度落在文件里**（掌握度、薄弱点、卡片、笔记、原文覆盖）。

## 组成

仓库里有两个可以独立安装的包：

```
plugin/   学习板块本体（左侧「学习」入口 + 课堂页面 + 档案读写 + learning_read / learning_record 工具）
preset/   「学习模式」agent 预设（三层人设进系统提示，随包带教学法与教学可视化 skill）
```

为什么拆成两个：预设是**静态配置**，插件是**动态页面**。人设要在页面上随时改，所以放在 `$DSH_HOME/data/learning-board/` 里，由预设里的一个小插件在每次组装提示时读取——改完下一轮生效，不用重装。

## 安装

需要 DSH `^0.2.3-alpha.2`（见 `package.json` 的 `engines.dsh`）。

把仓库克隆到本地任意目录，然后分别安装两个包（绝对路径）：

```
plugin_manager action=install_bundle target=<repo>/preset
plugin_manager action=install_bundle target=<repo>/plugin
```

装完**重启 DSH**。左侧会出现「学习」入口。

## 快速开始

1. **写通用规范**：学习页 → 老师人设 → 粘贴你的教学规范。仓库 `examples/persona.template.md` 是一份模板（不含任何个人资料），复制后按需删改。
2. **建课程**：新建课程 → 课程名、工作区（一门课一个工作区）、1–4 个资料库根目录。
3. **写课程补充**：编辑课程 →「课程补充设定」，写这门课考什么、资料怎么用。`examples/course-addendum.template.md` 是这份设定的模板。
4. **开始一章**：章节树 → 新建章 →「开始这一章」。老师会在课堂页面里开讲。

## 工作原理

### 数据位置

| 数据 | 位置 |
|:--|:--|
| 课程名单（课程、工作区、资料库根、补充设定） | `$DSH_HOME/data/learning-board/roster.json` |
| 通用教学规范 / 老师人设 | `$DSH_HOME/data/learning-board/base.md`、`personas/*.md` |
| 学习进度（章节、断点、知识点掌握度、薄弱点、卡片） | `<工作区>/学习档案/progress.json` |
| 教学证据 | `<工作区>/学习档案/evidence.json` |
| 原文覆盖 | `<工作区>/学习档案/coverage.json` |
| 笔记 | `<工作区>/学习档案/*.md` |
| 老师回写 | `<工作区>/学习档案/updates/*.json` |

### 会话与预设

课堂里点「开始这一章」时，插件建一个 `agentPreset: 'learning'` 的会话——**只有用这个预设创建的会话**才会拿到教学人设，同一工作区里别的工作会话完全不受影响。

### 系统提示注入

`preset/persona/index.js` 在每次组装提示时做三件事：

1. 读 `personas/<id>.md` + `base.md` → 作为系统提示的 section（order 取 `DEPLOYMENT_PERSONA_PREFIX`）；
2. 按会话工作区匹配 `roster.json` 里的课程，把该课程的 `addendum` 追加在后面；
3. 读 `progress.json` / `evidence.json` / `coverage.json`，追加一段「当前学习状态」——每轮重建，所以断点和掌握度不会随着对话变长而失真。

文件读取按 mtime 缓存；文件缺失或损坏时返回空串，不会让会话起不来。

### 教学证据与原文覆盖

两个 Agent 工具只在学习模式会话里可见：

- `learning_read`：按标题/段号/页码取原文块（PDF 按页），返回 `packetId`；纯图页渲染成图片交给 `read_image`；
- `learning_record`：记 `explained` / `check` / `needs-review`，要求 `answer` 必须出现在最近一条真实用户消息里（禁止模型代答）；带 `packetId` 时才更新原文覆盖。

`packetId` 是一次读取的凭据，只存在内存里（30 分钟、最多 100 条），插件重载就会失效——失效时记录仍会落盘，只是覆盖跳过。

### 输出契约

老师在回复里使用四种围栏，页面分别渲染成不同组件：

**练习卡片**（`quiz`）：

```json
{"title":"本单元练习","questions":[
  {"id":"Q1","type":"single_choice","stem":"题干","options":[{"label":"A","text":"…"},{"label":"B","text":"…"}]},
  {"id":"Q2","type":"fill_blank","stem":"空用 ____ 表示"}
]}
```

题型：`single_choice` / `multiple_choice` / `fill_blank` / `short_answer`。题干、选项和标题里的公式写 `$...$`；围栏内容是 JSON，TeX 反斜杠写两个最稳，解析器也会兜底未转义的反斜杠。解析失败会退回普通代码块，不会白屏。

**逐行代码**（`walkthrough`）：左侧行号 + 代码，右侧同一行对齐的讲解。

```json
{"lang":"cpp","code":"…","notes":[{"line":2,"explanation":"…"}]}
```

**教学可视化**（`visual`）：正文是裸源码，不是 JSON。

````
```visual svg
<svg viewBox="0 0 760 400" role="img" aria-label="…">…</svg>
```
````

````
```visual html
<style>…</style>
<div>…</div>
<script>…</script>
```
````

渲染成 `sandbox="allow-scripts"` 的 iframe（不给 `allow-same-origin`），宿主主题变量注入进去，高度按内容自适应，工具栏可「新窗口打开」。超过 8 KB（svg）/ 20 KB（html）、带外链、流式中或解析失败都会退回普通代码块。

**回写更新**（`updates/*.json`）：老师批改后写入，页面下次打开时自动合并进档案（按标题去重、按章归档），成功后才把文件移到 `updates/done/`。

## 兼容性与已知限制

- 需要 Web 端（桌面或 `dsh web`）；插件通过同源路由读写本机文件，路由要求已认证。
- KaTeX 资源（约 1.7MB）随包内置，离线可用；加载失败时公式退回纯文本。
- 「一章一个会话」；一章讲很多节后建议用「新会话」按钮带断点续讲。
- 资料库只做索引（递归列出文档类文件），从不复制或修改你的文件。
- `visual` iframe 的外链拦截是正则，不是网络级隔离。

## 目录结构

```
plugin/              # 学习板块（client.js 是页面与课堂，index.js 是文件路由与两个工具）
  assets/katex/      # 内置 KaTeX
  assets/srs/        # FSRS-6 复习调度
  locale/            # 中英文案
preset/              # 学习模式预设
  persona/index.js   # 系统提示注入
  skills/            # learning-mode（教学法）、teaching-visual（教学可视化）
docs/                # 截图
examples/            # 人设与课程补充示例
```

## License

MIT
