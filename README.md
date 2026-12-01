# DSH 学习板块 · Learning Board for DeepSeek Harness

> 版本：`1.1.1` · 资料级概述、Markdown 预览、learning_read/Office 修正

把 DSH 变成一个**按章教学**的私人课程老师：老师在课堂页面里按知识单元讲解、出卡片练习、逐题批改，并把薄弱点与笔记回写到你的学习档案。

> A study-mode plugin for DeepSeek Harness: chapter-based tutoring with in-page chat, KaTeX formulas, quiz cards, code walkthroughs, and progress write-back.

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
2. **公式和代码没法排**，讲义变成一坨文本；
3. **进度和错题留不下来**，下次得重新交代。

这个板块把这三件事拆开：**人设进系统提示**（不是用户消息，约束强）、**讲解在课堂页面**（720–1000px 阅读列、KaTeX、代码左右对照）、**进度落在文件里**（掌握度、薄弱点、笔记、交接卡）。

## 组成

仓库里有两个可以独立安装的包：

```
plugin/   学习板块本体（左侧「学习」入口 + 课堂页面 + 档案读写）
preset/   「学习模式」agent 预设（把 persona.md 注入系统提示，并按课程追加补充设定）
```

为什么拆成两个：预设是**静态配置**，插件是**动态页面**。人设要在页面上随时改，所以放在插件管理的 `persona.md` 里，由预设里的一个小插件在每次组装提示时读取——改完下一轮生效，不用重装。

## 安装

需要 DSH `^0.2.3-alpha.2`（见 `package.json` 的 `engines.dsh`）。

把仓库克隆到本地任意目录，然后分别安装两个包（绝对路径）：

```
plugin_manager action=install_bundle target=<repo>/preset
plugin_manager action=install_bundle target=<repo>/plugin
```

装完**重启 DSH**。左侧会出现「学习」入口。

## 快速开始

1. **写全局人设**：学习页 →「学习人设」→ 粘贴你的教学规范。仓库 `examples/persona.template.md` 是一份模板（不含任何个人资料），复制后按需删改。
2. **建课程**：新建课程 → 课程名、工作区（一门课一个工作区）、1–4 个资料库根目录。
3. **写课程补充**：编辑课程 →「课程补充设定」，写这门课考什么、资料怎么用。`examples/course-addendum.template.md` 是这份设定的模板。
4. **开始一章**：章节树 → 新建章 →「开始这一章」。老师会在课堂页面里开讲。

## 工作原理

### 数据位置

| 数据 | 位置 |
|:--|:--|
| 课程名单（课程名、工作区、资料库根、补充设定） | `$DSH_HOME/data/learning-board/roster.json` |
| 全局人设 | `$DSH_HOME/data/learning-board/persona.md` |
| 学习进度（章节、断点、知识点掌握度、薄弱点、笔记索引） | `<工作区>/学习档案/progress.json` |
| 笔记 | `<工作区>/学习档案/*.md` |
| 老师回写 | `<工作区>/学习档案/updates/*.json` |

### 会话与预设

课堂里点「开始这一章」时，插件用 `sessions.create({ workspaceId, agentPreset: 'learning' })` 建会话——**只有用这个预设创建的会话**才会拿到教学人设，同一工作区里别的工作会话完全不受影响。

### 系统提示注入

`preset/persona/index.js` 在每次组装提示时做两件事：

1. 读 `persona.md` → 作为系统提示的一个 section（order 取 `DEPLOYMENT_PERSONA_PREFIX`）；
2. 按会话工作区匹配 `roster.json` 里的课程，把该课程的 `addendum` 追加在后面。

文件读取按 mtime 缓存；文件缺失或损坏时返回空串，不会让会话起不来。

### 输出契约

老师在回复里使用三种围栏，页面分别渲染成不同组件：

**练习卡片**（`quiz`）：

```json
{"title":"本单元练习","questions":[
  {"id":"Q1","type":"single_choice","stem":"题干","options":[{"label":"A","text":"…"},{"label":"B","text":"…"}]},
  {"id":"Q2","type":"fill_blank","stem":"空用 ____ 表示"}
]}
```

题型：`single_choice` / `multiple_choice` / `fill_blank` / `short_answer`。解析失败会退回普通代码块，不会白屏。

**逐行代码**（`walkthrough`）：左侧行号 + 代码，右侧同一行对齐的讲解。

```json
{"lang":"cpp","code":"…","notes":[{"line":2,"explanation":"…"}]}
```

**回写更新**（`updates/*.json`）：老师批改后写入，页面下次打开时自动合并进档案（按标题去重、按章归档），成功后才把文件移到 `updates/done/`。

## 兼容性与已知限制

- 需要 Web 端（桌面或 `dsh web`）；插件通过同源路由读写本机文件，路由要求已认证。
- KaTeX 资源（约 1.7MB）随包内置，离线可用；加载失败时公式退回纯文本。
- 「一章一个会话」；一章讲很多节后建议用「新会话」按钮带断点续讲。
- 资料库只做索引（递归列出文档类文件），从不复制或修改你的文件。

## 目录结构

```
plugin/            # 学习板块（client.js 是页面与课堂，index.js 是文件路由）
  assets/katex/    # 内置 KaTeX
  locale/          # 中英文案
preset/            # 学习模式预设
  persona/index.js # 系统提示注入
docs/              # 截图
examples/          # 人设与课程补充示例
```

## License

MIT
