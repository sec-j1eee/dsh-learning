# dsh-learning-board

学习板块插件：左侧加一个「学习」入口，主区域是一整个学习面板——课程管理、章节进度、掌握度、薄弱点、笔记、资料库，以及一个独立的课堂页面（对话 + 大纲 + 公式 + 练习卡片 + 代码对照）。

## 安装

```bash
plugin_manager action=install_bundle target=<repo>/plugin
```

装完重启 DSH。它依赖同仓库的 `preset/`（学习模式预设）来注入教学人设；不装预设也能用，只是老师不会带上你的人设。

## 它注册了什么

- 一条左侧面板入口（`sidebar.panellist`）和一个主区域页面（`main`）；
- 一条同源只读路由 `/dsh-learning-board/*`：读写 `$DSH_HOME/data/learning-board/` 下的名单与人设、课程的 `学习档案/`，以及内置的 KaTeX 静态资源；
- 不注册任何 Agent 工具，不修改系统提示（那是预设的事）。

## 文件

| 文件 | 作用 |
|:--|:--|
| `client.js` | 页面、课堂、Markdown / KaTeX / quiz / walkthrough 渲染 |
| `index.js` | Host 路由：roster、archive、notes、library、persona、updates |
| `cordis.patch.yml` | 一条 bundle 行，id 为 `dsh-learning-board:learning` |
| `assets/katex/` | 内置 KaTeX（js + css + 字体），离线可用 |

## 数据

页面的写入都走同一条写队列，避免并发覆盖。数据不进数据库，全部是文件：

```
$DSH_HOME/data/learning-board/roster.json   课程名单
$DSH_HOME/data/learning-board/persona.md    全局人设
<工作区>/学习档案/progress.json             进度、掌握度、薄弱点
<工作区>/学习档案/*.md                      笔记
<工作区>/学习档案/updates/*.json            老师回写（合并后移到 done/）
```

## 界面要点

- 页面跟随宿主主题；壁纸插件存在时背景透明，卡片用半透明玻璃表面；
- 课堂阅读列 1000px，右侧 200px 大纲（可点跳转、当前小节高亮），窄于 1180px 自动收起；
- 练习卡片支持单选、多选、填空、简答，提交后把答案作为一条消息发给老师并锁定；
- 代码逐行对照：左边行号 + 代码，右边同一水平线的讲解；
- 章节以「章」为单位，章内由老师自己分段；一章太长时可「新会话」带断点续讲。
