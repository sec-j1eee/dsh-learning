# dsh-learning-board

学习板块插件：左侧加一个「学习」入口，主区域是一整个学习面板——课程管理、章节进度、掌握度、薄弱点、笔记、资料库、复习与测验，以及一个独立的课堂页面（对话 + 大纲 + 公式 + 练习卡片 + 代码对照 + 教学可视化）。

## 安装

```bash
plugin_manager action=install_bundle target=<repo>/plugin
```

装完重启 DSH。它依赖同仓库的 `preset/`（学习模式预设）来注入教学人设；不装预设也能用，只是老师不会带上你的人设，也没有 teaching-visual 技能。

## 它注册了什么

- 一条左侧面板入口（`sidebar.panellist`）和一个主区域页面（`main`）；
- 一条同源只读路由 `/dsh-learning-board/*`：读写 `$DSH_HOME/data/learning-board/` 下的名单与人设、课程的 `学习档案/`，以及内置的 KaTeX / FSRS 静态资源；
- 两个只在学习模式会话里可见的 Agent 工具：
  - `learning_read`：按标题/段号/页码取原文块，返回 `packetId` 凭据；PDF 文本为空的页会渲染成图片交给 `read_image`；
  - `learning_record`：记录本轮真正讲解/检查的单元、知识点、真实作答与帮助程度，写 `evidence.json`；带 `packetId` 时同时更新 `coverage.json` 的原文覆盖。

## 文件

| 文件 | 作用 |
|:--|:--|
| `client.js` | 页面、课堂、Markdown / KaTeX / quiz / walkthrough / visual 渲染 |
| `index.js` | Host 路由：roster、archive、notes、library、persona、updates、evidence、coverage、生成任务，以及两个 Agent 工具 |
| `cordis.patch.yml` | 一条 bundle 行，id 为 `dsh-learning-board:learning` |
| `pdf_text.py` / `pdf_preview.py` | PyMuPDF 取页文本与页图 |
| `assets/katex/` | 内置 KaTeX（js + css + 字体），离线可用 |
| `assets/srs/fsrs.mjs` | FSRS-6 复习调度纯函数 |

## 数据

页面的写入都走同一条写队列，避免并发覆盖。数据不进数据库，全部是文件：

```
$DSH_HOME/data/learning-board/roster.json   课程名单（课程、工作区、资料库根、补充设定、老师人设索引）
$DSH_HOME/data/learning-board/base.md       通用教学规范（所有老师共享）
$DSH_HOME/data/learning-board/personas/*.md 每位老师的人设
<工作区>/学习档案/progress.json             进度、掌握度、薄弱点、卡片、断点
<工作区>/学习档案/evidence.json             教学证据（learning_record 写入）
<工作区>/学习档案/coverage.json             原文覆盖（learning_read + learning_record 写入）
<工作区>/学习档案/*.md                      笔记
<工作区>/学习档案/updates/*.json            老师回写（合并后移到 done/）
<工作区>/学习档案/generated/                后台生成的闪卡/测验、任务记录
```

`progress.json` 带 `rev`，页面写入走乐观锁：冲突返回 409，客户端重放一次。

## 界面要点

- 页面跟随宿主主题；壁纸插件存在时背景透明，卡片用半透明玻璃表面；
- 课堂阅读列 1000px，右侧 200px 大纲（可点跳转、当前小节高亮），窄于 1180px 自动收起；
- 练习卡片支持单选、多选、填空、简答，提交后把答案作为一条消息发给老师并锁定；
- 代码逐行对照：左边行号 + 代码，右边同一水平线的讲解；
- **教学可视化**：`visual` 围栏渲染成沙箱 iframe。静态结构用 `visual svg`，有步骤的过程用 `visual html`（自带播放/单步/重置）。围栏正文是裸源码而不是 JSON；超限、带外链、流式中或解析失败都会退回普通代码块。颜色注入宿主主题变量（`--fg`、`--muted`、`--line`、`--surface`、`--accent` 等），深色浅色都跟主题走；
- 章节以「章」为单位，章内由老师自己分段；一章太长时可「新会话」带断点续讲；
- 资料页支持 Markdown 预览、PDF 内嵌预览、按资料生成概述；复习页用 FSRS-6 排期，测验页可作答、自评并回写薄弱点。

## 已知限制

- 需要 Web 端（桌面或 `dsh web`）；路由要求已认证，只服务本机单用户。
- KaTeX 资源（约 1.7MB）随包内置，离线可用；加载失败时公式退回纯文本。
- PDF 纯图页依赖 `officeKit.renderImages`，没有 Office 转换服务时该页只会被标记为缺口。
- `visual` iframe 用 `sandbox="allow-scripts"`（不给 `allow-same-origin`），脚本碰不到应用 DOM 与存储；外链只做正则拦截，不是网络级隔离。
