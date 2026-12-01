# 学习板块 1.2.0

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
