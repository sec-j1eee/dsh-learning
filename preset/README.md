# dsh-learning-mode

「学习模式」agent 预设。它做四件事：

1. 把**三层人设**注入系统提示（不是用户消息），只对用这个预设创建的会话生效；
2. 每轮追加一段「当前学习状态」：课程、当前单元、断点、知识点、薄弱点、最近证据、资料覆盖、到期卡片；
3. 随包提供两套 skill：教学法（`learning-mode`）与教学可视化（`teaching-visual`）；
4. 固定「学习档案接口」：老师往哪写、怎么写、什么算讲完。

## 安装

```bash
plugin_manager action=install_bundle target=<repo>/preset
```

装完在「新建会话」的预设选择器里会出现「学习模式」。学习板块（`../plugin`）创建课堂会话时会自动用它。

## 三层人设

| 层 | 文件 | 作用 | 改动后何时生效 |
|:--|:--|:--|:--|
| 通用教学规范 | `$DSH_HOME/data/learning-board/base.md` | 所有老师共享：一次只推进一个单元、末尾要有检查点、资料与事实纪律、学习档案接口 | 下一轮对话 |
| 老师人设 | `$DSH_HOME/data/learning-board/personas/<id>.md` | 这位老师是谁、目标、教学法、评分标准 | 下一轮对话 |
| 课程补充设定 | `roster.json` 里每门课的 `addendum` | 这门课的教材、范围、顺序、资料位置 | 下一轮对话 |

拼装顺序：

```
# 你的老师人设：<name>        ← personas/<id>.md
# 通用教学规范（所有老师共享）  ← base.md
# 本课程补充设定               ← 课程的 addendum
# 参考资料
# 当前学习状态（系统固定，按学习档案实时读取）
# 学习档案接口
```

没有 `personas/` 目录时退回旧行为：只注入 `persona.md` + 课程补充，照常工作。

## 随包 skill

`skills/` 下两个目录，preset 的 `skill-filesystem.customSkillDirs` 指向本包的 `skills`：

| skill | 什么时候加载 |
|:--|:--|
| `learning-mode` | 诊断卡点、分级提示、检查与复习、材料精读（细则在 `references/`，按需读） |
| `teaching-visual` | 讲结构、层次、流程或状态变化，要配 SVG 静态图或可步进动画时 |

张数按**知识点**算（每个知识点最多 1 张，一条回复最多 2 张），不按章节算。

## 为什么用 subpath 导出而不是子包

本地 bundle 以 `link:` 依赖装进 profile，pnpm 不会安装它 `file:` 声明的子依赖，所以 persona 插件以**本包的子路径导出**（`dsh-learning-mode/persona`）供预设引用——这样一次安装即可解析，不需要第二个包。

## 行为

- 每次组装提示时读人设文件，按 mtime + size 缓存；
- 按 `session.header.cwd` 匹配课程的 `workspace`（前缀匹配），命中则追加 `# 本课程补充设定`；
- 读 `<工作区>/学习档案/progress.json` 生成「当前学习状态」，单元优先按会话 id 匹配，其次回退到最近活跃单元，并明确标注「本会话未登记」；
- 文件缺失、读取失败、JSON 损坏 → 返回空串，会话照常启动，绝不因为人设读不到而起不来。

## 改人设

直接改 `$DSH_HOME/data/learning-board/base.md` 或 `personas/<id>.md`，或者在「学习板块 → 课程 → 老师人设」里编辑。**下一轮对话**生效，不用重启、不用重装。
