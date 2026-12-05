# 教学可视化（teaching-visual）

> 仓库：**https://github.com/sec-j1eee/dsh-learning** · MIT · DSH `^0.2.3-alpha.2`
> 源码位置：判断层 `preset/skills/teaching-visual/`，渲染层 `plugin/client.js`

DSH 学习板块里"该不该配图、配哪种图、怎么嵌进讲解"的那一层。它不产出图片文件，而是在回复里写 `visual` 围栏，由插件渲染成跟随主题的沙箱图形。

---

## 一、实现思路

分成三层：**提示词管判断，代码管渲染，契约管两边对齐**。

```
┌───────────────────────────────────────────────┐
│ 1. 判断层（纯提示词）                          │
│    该不该画 · 画哪种 · 怎么嵌 · 怎么排版        │
└───────────────────────────────────────────────┘
                      ↓ 输出 ```visual svg / ```visual html
┌───────────────────────────────────────────────┐
│ 2. 渲染层（visual 围栏）                        │
│    解析 → 校验 → 沙箱 iframe → 主题注入        │
│    → 高度回传 → 失败降级成代码块                │
└───────────────────────────────────────────────┘
                      ↓
┌───────────────────────────────────────────────┐
│ 3. 契约层（info string + 裸源码）               │
│    第一行 "visual svg|html"，正文是源码不是 JSON │
└───────────────────────────────────────────────┘
```

### 1.1 判断层：把"要不要画"变成可检查的判据

不是"看图好不好看"，而是先归类知识点，再定形式：

| 知识点性质 | 形式 |
|---|---|
| 静态组成、层次、空间布局 | `visual svg` |
| 状态机、执行顺序、数据流 | `visual html`（5–9 步，可步进） |
| 算法逐轮演进 | 动画或表格 |
| 数值对比 | 表格，不画 |
| 单个定义、一句话对比 | 不画 |

频率按**知识点**算（每个知识点 1 张），不按章节算；一条回复最多 2 张，且必须一张结构图 + 一张过程图。
去重规则是"**不用两张图讲同一件事**"，而不是"整节只画一次"。

`SKILL.md` 只做路由；判定表、SVG 版式预算、动画骨架、自检清单放 `references/`，按需加载。

### 1.2 渲染层：五个关键决策

| 决策 | 做法 | 理由 |
|---|---|---|
| 围栏正文用裸源码还是 JSON | **裸源码** | 图形代码里全是 `<`、`"`、换行，塞进 JSON 要整段转义，模型很容易写坏 |
| 怎么执行脚本 | `sandbox="allow-scripts"` 的 iframe，**不给** `allow-same-origin` | 模型产出的 `<script>` 跑在 opaque origin 里，碰不到应用 DOM、localStorage、Cookie |
| 主题怎么跟随 | 渲染时从 `body` 读 `--dsw-alias-*`，写进 iframe 的 `:root` | iframe 是独立文档，继承不到宿主 CSS 变量；DSH 的调色板挂在 `body` 上而不是 `:root` |
| 高度怎么定 | 内容用 `postMessage` 上报 `scrollHeight`，父页面夹在 200–720 | 跨源拿不到 iframe 内部高度 |
| 失败怎么办 | 超限 / 外链 / 流式中 / 解析失败 → **原样退回代码块** | 渲染失败不能吞掉消息 |

#### 三个踩过的主题坑

1. **强调色不能用 `--brand-primary`**。DSH 的 palette 里它是中性墨色（浅色 `#0f1115` / 深色 `#f9fafb`），拿它画高亮会得到白色，和老师写的"蓝色那段"对不上。真正的蓝是 `--state-business-primary`（浅色 `#4176E6` / 深色 `#7AAAFF`）。
2. **框线不能用 `border-l1`**。只有 4%–6% alpha，深色下几乎看不见；改用 `border-l3`（12%–16%）。
3. **未知变量名会静默回退**。模型常写 `var(--border, #9ca3af)`，而 `--border` 不存在时图就不跟主题走了。所以额外注入 `--text` / `--border` / `--bg` / `--primary` 等别名。

#### 一个测试环境的坑

`srcdoc` + 沙箱 iframe 在 `page.setContent`（about:blank + `document.write`）的页面上会让 Chrome 渲染进程崩掉。Playwright 里要改用 `page.route` 造一个 http 源再 `goto`；真实应用本来就是 http 页面，不受影响。

### 1.3 契约层

````markdown
```visual svg
<svg viewBox="0 0 760 400" role="img" aria-label="…">…</svg>
```
````

````markdown
```visual html
<style>…</style>
<div>…</div>
<script>…</script>
```
````

- info string 取 `svg` 或 `html`，可带 `h=<px>` 固定高度；
- 上限：svg ≤ 8 KB、html ≤ 20 KB，超了退回代码块；
- 颜色只用宿主注入的变量，不写死背景；
- 禁止外链（`http(s)://`、`<link>`、`@import`、外链字体图片）；
- 单个知识点 1 张，一条回复最多 2 张，同一条回复不放两个动画。

### 1.4 交付形状

- 围栏 key 是 `visual`，注册在 `conversation.chat.markdown.fence` 槽，和 `quiz` / `walkthrough` 同级；
- 卡片 = iframe + 类型 chip + 「新窗口打开」（Blob URL，自包含）；
- 同一个渲染器也接进插件自己的 Markdown 预览（笔记、资料 `.md`）。

---

## 二、只提取这一部分的源码

仓库里两层的分布：

```
preset/skills/teaching-visual/     ← 判断层（7 个 md，独立目录）
plugin/client.js                   ← 渲染层（在 14k 行文件的中间）
```

### 方式 A：只取 skill（最干净）

skill 是独立目录，稀疏检出即可：

```powershell
git clone --filter=blob:none --sparse https://github.com/sec-j1eee/dsh-learning.git
cd dsh-learning
git sparse-checkout set preset/skills/teaching-visual
```

结果只有 7 个文件，几 KB。之后拿更新只要 `git pull`。

不用 git 也可以下整包再解压指定路径：

```powershell
curl.exe -L -o repo.tar.gz https://codeload.github.com/sec-j1eee/dsh-learning/tar.gz/refs/heads/master
tar -xzf repo.tar.gz --strip-components=3 "dsh-learning-master/preset/skills/teaching-visual"
```

浏览器里直接看也可以：
<https://github.com/sec-j1eee/dsh-learning/tree/master/preset/skills/teaching-visual>

### 方式 B：skill + 渲染器

渲染器不是独立文件，是 `plugin/client.js` 里的四段。**不要按行号切**（文件会变），按内容标记切：

```powershell
$file  = 'plugin/client.js'
$lines = Get-Content $file -Encoding UTF8

# 常量 + 9 个函数：从 "Upper bounds for one `visual` fence" 到 renderMarkdownBlocks 之前
$start = ($lines | Select-String 'Upper bounds for one' | Select-Object -First 1).LineNumber
$end   = ($lines | Select-String '^    function renderMarkdownBlocks' | Select-Object -First 1).LineNumber
$lines[($start-1)..($end-2)] | Set-Content visual-fence.js -Encoding UTF8
```

另外三段的定位标记：

| 片段 | 定位标记 |
|---|---|
| CSS（6 条） | `'.dsh-cr-visual{` 到 `'.dsh-cr-visual-open:hover` |
| 槽注册 + 包装组件 | `function NativeVisualFence` / `id: 'learning-native-visual'` |
| Markdown 预览分支 | `fenceInfo[0].toLowerCase() === 'visual'` |

这段代码的依赖只有四个：`h`（`React.createElement`）、`asText`、`useState/useEffect/useMemo/useRef`，都是宿主提供的。

---

## 三、接到别的插件里要改什么

1. 把 `visual-fence.js` 的内容贴进你的 `client.js`（或单独模块），确保 `h` / `asText` 可用；
2. 样式表里加那 6 条 `dsh-cr-visual*`；
3. `apply(ctx)` 里注册围栏槽，`t` 换成你的 locale 函数；
4. 要让自己插件的 Markdown 预览也生效，加预览分支那一段；
5. 主题变量名按你的宿主调：宿主也用 `--dsw-alias-*` 就直接可用，否则只改 `visualThemeTokens()` 里那几个名字，其余逻辑不动。

**脱离 DSH 单独用**（比如套在别的聊天前端）：只要能拿到主题色、能给 iframe 设 `srcdoc`，`parseVisual` + `buildVisualDoc` + `VisualFrame` 三个函数就能跑；把 `visualThemeTokens()` 换成自己的取色实现即可。

---

## 四、怎么确认提取正确

```powershell
# 1. 语法
node --check visual-fence.js

# 2. 每个函数在源文件与提取件里都应只出现一次
foreach ($fn in @('clampVisualHeight','visualHasExternalRefs','parseVisual','visualColorLevel',
                  'visualThemeTokens','buildVisualDoc','openVisualWindow','VisualFrame','VisualFence')) {
  "$fn : repo=$((Select-String plugin/client.js -Pattern "function $fn\(").Count) " +
        "extract=$((Select-String visual-fence.js -Pattern "function $fn\(").Count)"
}
```

再跑一次渲染冒烟：用 `parseVisual` 解析一段 SVG，确认 `buildVisualDoc` 的输出里含 `--accent:`。

---

## 五、已知边界

- iframe 的外链拦截是**正则**，不是网络级隔离；要真隔离得在宿主侧断网或用 CSP。
- 一份完整 HTML 文档（带 `<!doctype>`）会原样渲染、固定高度，不注入主题——契约要求写片段。
- 图不落盘，不参与复习/打印；需要就得先把落盘那部分做出来。
- 一条回复最多两张是**提示词约束**，代码不拦；代码能拦的只有尺寸、外链、崩溃三类。
